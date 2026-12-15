package api

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"

	"pk95monitoring/internal/store"
)

// Passkeys (WebAuthn): discoverable credentials with user verification, so a sign-in needs the
// device and its PIN or biometrics but no user name. Registration and sign-in are ceremonies of
// two requests: "begin" hands out a challenge, the second request brings the signed answer.

const (
	ceremonyTTL     = 5 * time.Minute // also the browser's timeout (default of the library)
	maxCeremonies   = 5000            // open ceremonies; anybody can begin a sign-in
	maxCeremoniesIP = 30
	maxPasskeys     = 20 // per account
	maxPasskeyName  = 64

	passkeyExpired  = "Der Vorgang ist abgelaufen. Bitte noch einmal versuchen."
	passkeyUnknown  = "Dieser Passkey gehört nicht zu dieser Instanz oder wurde entfernt. Bitte einen anderen wählen oder mit dem Passwort anmelden."
	passkeyRejected = "Die Anmeldung mit dem Passkey hat nicht geklappt. Bitte noch einmal versuchen oder mit dem Passwort anmelden."
	passkeyInvalid  = "Der Passkey konnte nicht geprüft werden. Bitte noch einmal versuchen."
)

// ceremony is an open registration or sign-in.
type ceremony struct {
	userID  int64 // account that registers a passkey, 0 for a sign-in
	name    string
	origin  string
	data    webauthn.SessionData // challenge, host name (RP ID), user handle
	ip      string
	expires time.Time
}

// ceremonies holds the open ceremonies in memory. The zero value is ready to use.
type ceremonies struct {
	mu   sync.Mutex
	open map[string]ceremony
	now  func() time.Time // nil = time.Now (tests)
}

func (c *ceremonies) time() time.Time {
	if c.now != nil {
		return c.now()
	}
	return time.Now()
}

// add stores a ceremony and returns its ID. Expired ones are dropped; above the limits the oldest
// ones go, first those of the same client, so one client cannot push out everybody else's.
func (c *ceremonies) add(v ceremony) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.time()
	if c.open == nil {
		c.open = map[string]ceremony{}
	}
	var oldest, oldestIP string
	perIP := 0
	for id, o := range c.open {
		if !now.Before(o.expires) {
			delete(c.open, id)
			continue
		}
		if oldest == "" || o.expires.Before(c.open[oldest].expires) {
			oldest = id
		}
		if o.ip == v.ip {
			perIP++
			if oldestIP == "" || o.expires.Before(c.open[oldestIP].expires) {
				oldestIP = id
			}
		}
	}
	switch {
	case perIP >= maxCeremoniesIP:
		delete(c.open, oldestIP)
	case len(c.open) >= maxCeremonies:
		delete(c.open, oldest)
	}
	v.expires = now.Add(ceremonyTTL)
	id := randomToken(24)
	c.open[id] = v
	return id
}

// take returns and removes a ceremony, so a challenge works only once, whatever the outcome.
func (c *ceremonies) take(id string, userID int64) (ceremony, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	v, ok := c.open[id]
	delete(c.open, id)
	return v, ok && v.userID == userID && c.time().Before(v.expires)
}

// passkeyUser implements webauthn.User.
type passkeyUser struct {
	handle []byte
	name   string
	creds  []webauthn.Credential
}

func (u passkeyUser) WebAuthnID() []byte                         { return u.handle }
func (u passkeyUser) WebAuthnName() string                       { return u.name }
func (u passkeyUser) WebAuthnDisplayName() string                { return u.name }
func (u passkeyUser) WebAuthnCredentials() []webauthn.Credential { return u.creds }

// normOrigin is scheme://host[:port] in lower case without the default port ("" if invalid).
func normOrigin(raw string) string {
	u, err := url.Parse(strings.ToLower(strings.TrimSpace(raw)))
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return ""
	}
	host := u.Host
	if (u.Scheme == "https" && u.Port() == "443") || (u.Scheme == "http" && u.Port() == "80") {
		host = strings.TrimSuffix(host, ":"+u.Port())
	}
	return u.Scheme + "://" + host
}

// passkeyOrigin returns the origin the browser shows the UI on and its host name (the RP ID), or
// a German explanation why passkeys cannot work there.
//
// The Origin header must match the address this request was sent to, or the configured public URL
// (for a reverse proxy that does not pass on the Host header). The host is therefore not fixed by
// the configuration, whose public URL is meant for the agents; that is safe because a passkey is
// bound to the host name it was registered for and the browser signs the origin.
func (s *Server) passkeyOrigin(r *http.Request) (origin, host, problem string) {
	origin = normOrigin(r.Header.Get("Origin"))
	u, err := url.Parse(origin)
	if origin == "" || err != nil {
		return "", "", "Der Browser hat die Adresse der Seite nicht mitgeschickt. Passkeys sind so nicht möglich."
	}
	host = u.Hostname()
	switch {
	case net.ParseIP(host) != nil:
		return "", "", "Passkeys brauchen einen Hostnamen, zum Beispiel https://monitoring.example.de. Über eine IP-Adresse funktionieren sie nicht."
	case u.Scheme != "https" && host != "localhost" && !strings.HasSuffix(host, ".localhost"):
		return "", "", "Passkeys funktionieren nur über HTTPS."
	}
	sentTo := r.Host
	if s.fromProxy(r) {
		if h := firstValue(r.Header.Get("X-Forwarded-Host")); validHost(h) {
			sentTo = h
		}
	}
	// The scheme comes from the browser: behind a proxy the request itself arrives over HTTP.
	if origin != normOrigin(u.Scheme+"://"+sentTo) && origin != normOrigin(s.C.PublicURL()) {
		return "", "", "Der Browser nutzt " + origin + ", beim Server kommt aber eine andere Adresse an. Der Reverse Proxy muss den Hostnamen weiterreichen, oder die öffentliche Adresse (Einstellungen → Allgemein bzw. PK95MON_PUBLIC_URL) muss " + origin + " sein."
	}
	return origin, host, ""
}

// relyingParty configures the WebAuthn library for one origin.
func (s *Server) relyingParty(origin, host string) (*webauthn.WebAuthn, error) {
	name := "PK95 Monitoring"
	if i := s.C.InstanceName(); i != "" {
		name += " – " + i
	}
	resident := true
	return webauthn.New(&webauthn.Config{
		RPID: host, RPDisplayName: name, RPOrigins: []string{origin},
		AttestationPreference: protocol.PreferNoAttestation,
		AuthenticatorSelection: protocol.AuthenticatorSelection{
			RequireResidentKey: &resident,
			ResidentKey:        protocol.ResidentKeyRequirementRequired,
			UserVerification:   protocol.VerificationRequired,
		},
		// Password managers add outputs nobody asked for; none are used here.
		ExtensionsUnsolicitedOutputPolicy: protocol.UnsolicitedOutputPolicyIgnore,
	})
}

// passkeyErr describes an error of the WebAuthn library for the log (its Error leaves out the
// cause). It is clipped: the text can repeat what the client sent.
func passkeyErr(err error) string {
	msg := err.Error()
	var pe *protocol.Error
	if errors.As(err, &pe) && pe.DevInfo != "" {
		msg = pe.Details + ": " + pe.DevInfo
	}
	return clipText(msg, 300)
}

// ---- sign-in ----

// loginPasskeyBegin hands out a challenge for a sign-in without user name.
func (s *Server) loginPasskeyBegin(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("X-PK95") != "1" {
		writeErr(w, http.StatusForbidden, "Anfrage abgelehnt.")
		return
	}
	ip := s.limitKey(r)
	if s.limited(ip) {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return
	}
	origin, host, problem := s.passkeyOrigin(r)
	if problem != "" {
		writeErr(w, http.StatusConflict, problem)
		return
	}
	has, err := s.C.St.HasPasskeys(host)
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	if !has {
		writeErr(w, http.StatusConflict, "Für die Adresse "+host+" ist kein Passkey eingerichtet. Bitte mit dem Passwort anmelden.")
		return
	}
	rp, err := s.relyingParty(origin, host)
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	options, data, err := rp.BeginDiscoverableLogin()
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	id := s.ceremonies.add(ceremony{origin: origin, data: *data, ip: ip})
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "options": options.Response})
}

// loginPasskey checks the signed challenge and starts a session.
func (s *Server) loginPasskey(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("X-PK95") != "1" {
		writeErr(w, http.StatusForbidden, "Anfrage abgelehnt.")
		return
	}
	ip := s.limitKey(r)
	if s.limited(ip) {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return
	}
	var req struct {
		ID         string          `json:"id"`
		Credential json.RawMessage `json:"credential"`
	}
	if !decode(w, r, &req) {
		return
	}
	refuse := func(msg, reason string) {
		s.failed(ip)
		log.Printf("passkey login from %s refused: %q", ip, reason)
		writeErr(w, http.StatusUnauthorized, msg)
	}
	cer, found := s.ceremonies.take(req.ID, 0)
	if !found {
		refuse(passkeyExpired, "unknown, used or expired challenge")
		return
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(req.Credential)
	if err != nil {
		refuse(passkeyRejected, passkeyErr(err))
		return
	}
	pk, err := s.C.St.PasskeyByCredential(parsed.RawID)
	if err == nil && pk.RPID != cer.data.RelyingPartyID {
		err = store.ErrNotFound
	}
	if errors.Is(err, store.ErrNotFound) {
		refuse(passkeyUnknown, "unknown passkey")
		return
	}
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	u, pu, err := s.passkeyOwner(pk)
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	rp, err := s.relyingParty(cer.origin, cer.data.RelyingPartyID)
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	// Checks challenge, origin, host name, signature, user presence and verification, user handle.
	cred, err := rp.ValidateDiscoverableLogin(func(_, _ []byte) (webauthn.User, error) { return pu, nil }, cer.data, parsed)
	if err != nil {
		refuse(passkeyRejected, passkeyErr(err))
		return
	}
	if cred.Authenticator.CloneWarning {
		// The counter of the authenticator did not go up: somebody may use a copy of the key.
		// (Synced passkeys always report 0 and never get here.)
		s.C.Event("warning", "System", "Passkey „"+pk.Name+"“ abgelehnt",
			"Der Signaturzähler ist nicht gestiegen, der Passkey wurde möglicherweise kopiert. Konto „"+u.Username+"“, Adresse "+ip+". Im Zweifel den Passkey entfernen und neu einrichten.", nil, false)
		refuse("Der Passkey wurde aus Sicherheitsgründen abgelehnt. Bitte mit dem Passwort anmelden und den Passkey neu einrichten.", "sign counter did not increase")
		return
	}
	data, err := json.Marshal(cred)
	if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	if err := s.C.St.UsePasskey(pk, data, cred.Authenticator.SignCount); errors.Is(err, store.ErrNotFound) {
		refuse(passkeyUnknown, "passkey removed or used at the same time")
		return
	} else if err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	if err := s.startSession(w, r, u.ID, pk.ID); err != nil {
		internalErr(w, "passkey login", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u.Username})
}

// passkeyOwner loads the account of a passkey, with this passkey as its only credential.
func (s *Server) passkeyOwner(pk store.Passkey) (store.User, passkeyUser, error) {
	u, err := s.C.St.UserByID(pk.UserID)
	if err != nil {
		return u, passkeyUser{}, err
	}
	handle, err := s.C.St.PasskeyHandle(u.ID)
	if err != nil {
		return u, passkeyUser{}, err
	}
	var cred webauthn.Credential
	if err := json.Unmarshal(pk.Data, &cred); err != nil {
		return u, passkeyUser{}, err
	}
	return u, passkeyUser{handle: handle, name: u.Username, creds: []webauthn.Credential{cred}}, nil
}

// ---- management ----

func (s *Server) listPasskeys(w http.ResponseWriter, r *http.Request) {
	list, err := s.C.St.Passkeys(currentUser(r).ID)
	if err != nil {
		internalErr(w, "passkeys", err)
		return
	}
	// self_signed: browsers refuse passkeys on pages whose certificate they do not trust.
	writeJSON(w, http.StatusOK, map[string]any{"passkeys": list, "self_signed": s.Opt.Pinned})
}

// addPasskeyBegin hands out a challenge for a new passkey. It asks for the password, like changing
// the password does: otherwise a stolen session could be turned into permanent access.
func (s *Server) addPasskeyBegin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name     string `json:"name"`
		Password string `json:"password"`
	}
	if !decode(w, r, &req) {
		return
	}
	origin, host, problem := s.passkeyOrigin(r)
	if problem != "" {
		writeErr(w, http.StatusConflict, problem)
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || len([]rune(req.Name)) > maxPasskeyName {
		fieldErrs(w, map[string]string{"name": "Name mit 1 bis 64 Zeichen angeben."})
		return
	}
	u := currentUser(r)
	ip := s.limitKey(r)
	done := s.attempt(ip, acctKey(u.Username))
	if done == nil {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return
	}
	if !checkPassword(u.Hash, req.Password) {
		fieldErrs(w, map[string]string{"password": "Passwort stimmt nicht."})
		return
	}
	done(true)
	list, err := s.C.St.Passkeys(u.ID)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	if len(list) >= maxPasskeys {
		writeErr(w, http.StatusConflict, "Mehr als "+strconv.Itoa(maxPasskeys)+" Passkeys sind nicht möglich. Bitte zuerst einen entfernen.")
		return
	}
	// An authenticator that already has a passkey for this account refuses to create another one.
	exclude := []protocol.CredentialDescriptor{}
	for _, pk := range list {
		var cred webauthn.Credential
		if pk.RPID == host && json.Unmarshal(pk.Data, &cred) == nil {
			exclude = append(exclude, cred.Descriptor())
		}
	}
	pu, err := s.newPasskeyUser(u)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	rp, err := s.relyingParty(origin, host)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	options, data, err := rp.BeginRegistration(pu, webauthn.WithExclusions(exclude))
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	id := s.ceremonies.add(ceremony{userID: u.ID, name: req.Name, origin: origin, data: *data, ip: ip})
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "options": options.Response})
}

// newPasskeyUser describes the account to the authenticator. The instance is part of the name:
// browsers show only host name and account, and several instances can share a host name.
func (s *Server) newPasskeyUser(u store.User) (passkeyUser, error) {
	handle, err := s.C.St.PasskeyHandle(u.ID)
	name := u.Username
	if i := s.C.InstanceName(); i != "" {
		name += " (" + i + ")"
	}
	return passkeyUser{handle: handle, name: name}, err
}

// addPasskey checks the answer of the authenticator and stores the passkey.
func (s *Server) addPasskey(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID         string          `json:"id"`
		Credential json.RawMessage `json:"credential"`
	}
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	cer, found := s.ceremonies.take(req.ID, u.ID)
	if !found {
		writeErr(w, http.StatusConflict, passkeyExpired)
		return
	}
	refuse := func(err error) {
		log.Printf("new passkey from %s refused: %q", s.clientIP(r), passkeyErr(err))
		writeErr(w, http.StatusBadRequest, passkeyInvalid)
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(req.Credential)
	if err != nil {
		refuse(err)
		return
	}
	pu, err := s.newPasskeyUser(u)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	rp, err := s.relyingParty(cer.origin, cer.data.RelyingPartyID)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	cred, err := rp.CreateCredential(pu, cer.data, parsed)
	if err != nil {
		refuse(err)
		return
	}
	if _, err := s.C.St.PasskeyByCredential(cred.ID); err == nil {
		writeErr(w, http.StatusConflict, "Dieser Passkey ist schon eingerichtet.")
		return
	}
	cred.Attestation = webauthn.CredentialAttestation{} // verified, not needed again
	data, err := json.Marshal(cred)
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	pk, err := s.C.St.AddPasskey(store.Passkey{UserID: u.ID, Name: cer.name, RPID: cer.data.RelyingPartyID,
		CredentialID: cred.ID, Data: data, SignCount: cred.Authenticator.SignCount})
	if err != nil {
		internalErr(w, "new passkey", err)
		return
	}
	s.C.Event("info", "System", "Passkey „"+pk.Name+"“ eingerichtet", "Konto „"+u.Username+"“, gilt für "+pk.RPID+".", nil, false)
	writeJSON(w, http.StatusOK, pk)
}

func (s *Server) deletePasskey(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	u := currentUser(r)
	keep := ""
	if c, err := r.Cookie(cookieName); err == nil {
		keep = c.Value
	}
	pk, err := s.C.St.DeletePasskey(u.ID, id, keep)
	if err != nil {
		fail(w, err)
		return
	}
	s.C.Event("info", "System", "Passkey „"+pk.Name+"“ entfernt", "Entfernt von "+u.Username+".", nil, false)
	ok(w)
}
