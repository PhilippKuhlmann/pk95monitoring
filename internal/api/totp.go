package api

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"rsc.io/qr"

	"pk95monitoring/internal/store"
)

// Two-factor sign-in with an authenticator app (TOTP, RFC 6238): HMAC-SHA1, 30-second steps, six
// digits – what every app uses by default. After the right password an account with TOTP gets a
// ticket instead of a session; POST /api/login/totp brings the ticket and a code from the app or a
// recovery code. A passkey sign-in needs no code: the passkey is already two factors (device and
// its PIN or biometrics).

const (
	totpPeriod     = 30
	totpDigits     = 6
	totpSkew       = 1               // steps before and after the current one (clocks drift)
	totpTTL        = 5 * time.Minute // how long a sign-in waits for its code, and a set-up for its confirmation
	totpTries      = 5               // wrong codes per ticket before the sign-in starts over
	maxTOTPWaits   = 5000
	recoveryCount  = 10
	recoveryLength = 10
	// recoveryAlphabet leaves out what is easily confused (0/o, 1/l/i).
	recoveryAlphabet = "abcdefghjkmnpqrstuvwxyz23456789"

	totpExpired  = "Die Anmeldung ist abgelaufen. Bitte noch einmal mit dem Passwort anmelden."
	totpWrong    = "Der Code stimmt nicht."
	totpTooMany  = "Zu viele falsche Codes. Bitte noch einmal mit dem Passwort anmelden."
	totpSetupOld = "Die Einrichtung ist abgelaufen. Bitte noch einmal beginnen."
	totpIsOn     = "Die Zwei-Faktor-Anmeldung ist schon eingerichtet."
)

var totpB32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// newTOTPSecret returns 160 random bits, base32 (the size RFC 4226 recommends).
func newTOTPSecret() string {
	b := make([]byte, 20)
	rand.Read(b)
	return totpB32.EncodeToString(b)
}

// totpCode is the code of a time step (HOTP, RFC 4226).
func totpCode(key []byte, step int64) string {
	m := hmac.New(sha1.New, key)
	binary.Write(m, binary.BigEndian, step)
	sum := m.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", totpDigits, v%1_000_000)
}

// totpMatch returns the time step whose code is code, within totpSkew of now; 0 = none.
func totpMatch(secret, code string, now time.Time) int64 {
	key, err := totpB32.DecodeString(secret)
	if err != nil || len(code) != totpDigits {
		return 0
	}
	cur := now.Unix() / totpPeriod
	for d := int64(-totpSkew); d <= totpSkew; d++ {
		if hmac.Equal([]byte(totpCode(key, cur+d)), []byte(code)) {
			return cur + d
		}
	}
	return 0
}

// codeInput keeps the letters and digits of what was typed, lower case: "123 456" and
// "ABCDE-FGHJK" work as well.
func codeInput(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r >= '0' && r <= '9', r >= 'a' && r <= 'z':
			return r
		case r >= 'A' && r <= 'Z':
			return r + 'a' - 'A'
		}
		return -1
	}, s)
}

func isDigits(s string) bool {
	return s != "" && strings.Trim(s, "0123456789") == ""
}

// newRecoveryCodes returns the codes as shown ("abcde-fghjk") and as stored (without the dash).
func newRecoveryCodes() (shown, stored []string) {
	b := make([]byte, recoveryLength)
	for range recoveryCount {
		rand.Read(b)
		c := make([]byte, recoveryLength)
		for i, x := range b {
			c[i] = recoveryAlphabet[int(x)%len(recoveryAlphabet)] // 256 % 31 leaves a bias of under 4 %
		}
		stored = append(stored, string(c))
		shown = append(shown, string(c[:5])+"-"+string(c[5:]))
	}
	return shown, stored
}

// totpURI is the otpauth link the app reads from the QR code. The label names the instance, so
// the codes of several customers stay apart in the app.
func totpURI(instance, user, secret string) string {
	const issuer = "PK95 Monitoring"
	account := user
	if instance = strings.TrimSpace(strings.ReplaceAll(instance, ":", " ")); instance != "" {
		account += " (" + instance + ")"
	}
	q := url.Values{"secret": {secret}, "issuer": {issuer}, "algorithm": {"SHA1"}, "digits": {"6"}, "period": {"30"}}
	return "otpauth://totp/" + url.PathEscape(issuer+":"+account) + "?" + q.Encode()
}

// qrDataURL draws text as a QR code, a PNG data URL (the page's CSP allows data: images).
func qrDataURL(text string) (string, error) {
	c, err := qr.Encode(text, qr.M)
	if err != nil {
		return "", err
	}
	c.Scale = 6
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(c.PNG()), nil
}

// totpWait is a sign-in waiting for its code (secret "") or a set-up waiting for its confirmation.
type totpWait struct {
	userID  int64
	hash    string // sign-in: the password hash that was checked
	secret  string
	tries   int
	expires time.Time
}

// totpWaits holds them in memory. The zero value is ready to use.
type totpWaits struct {
	mu   sync.Mutex
	open map[string]totpWait
	now  func() time.Time // nil = time.Now (tests)
}

func (t *totpWaits) time() time.Time {
	if t.now != nil {
		return t.now()
	}
	return time.Now()
}

// add stores a wait and returns its ID. Expired ones go; a new set-up replaces an open one of the
// same account; above the limit the oldest goes (only a right password or a session adds one).
func (t *totpWaits) add(v totpWait) string {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := t.time()
	if t.open == nil {
		t.open = map[string]totpWait{}
	}
	var oldest string
	for id, o := range t.open {
		if !now.Before(o.expires) || (v.secret != "" && o.secret != "" && o.userID == v.userID) {
			delete(t.open, id)
			continue
		}
		if oldest == "" || o.expires.Before(t.open[oldest].expires) {
			oldest = id
		}
	}
	if len(t.open) >= maxTOTPWaits {
		delete(t.open, oldest)
	}
	v.expires = now.Add(totpTTL)
	id := randomToken(24)
	t.open[id] = v
	return id
}

// get returns an open wait of the kind asked for (setup: a set-up, else a sign-in).
func (t *totpWaits) get(id string, setup bool) (totpWait, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	v, ok := t.open[id]
	return v, ok && (v.secret != "") == setup && t.time().Before(v.expires)
}

// miss counts a wrong code; after totpTries the wait is gone (true).
func (t *totpWaits) miss(id string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	v, ok := t.open[id]
	if !ok {
		return true
	}
	if v.tries++; v.tries >= totpTries {
		delete(t.open, id)
		return true
	}
	t.open[id] = v
	return false
}

func (t *totpWaits) drop(id string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.open, id)
}

// totpKey limits the codes of an account from every address: a stolen password with many
// addresses must not try all million codes. It also locks the owner out for 15 minutes, who
// still has the passkeys. A new password (another administrator, reset-password) starts anew: the
// stolen one is worth nothing any more.
func totpKey(u store.User) string {
	h := sha256.Sum256([]byte(u.Hash))
	return "totp:" + strconv.FormatInt(u.ID, 10) + ":" + hex.EncodeToString(h[:8])
}

// secondFactor checks a code from the app or a recovery code of u and uses it up.
func (s *Server) secondFactor(u store.User, input string) (ok, recovery bool, err error) {
	c := codeInput(input)
	switch {
	case isDigits(c):
		step := totpMatch(u.TOTP, c, time.Now())
		if step == 0 {
			return false, false, nil
		}
		ok, err = s.C.St.UseTOTPStep(u.ID, step)
		return ok, false, err
	case len(c) == recoveryLength:
		ok, err = s.C.St.UseRecoveryCode(u.ID, c)
		return ok, true, err
	}
	return false, false, nil
}

// loginTOTP finishes a password sign-in: {ticket, code}.
func (s *Server) loginTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Ticket, Code string }
	if !decode(w, r, &req) {
		return
	}
	wait, ok := s.totp.get(req.Ticket, false)
	var u store.User
	var err error
	if ok {
		u, err = s.C.St.UserByID(wait.userID)
	}
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		unavailable(w, "totp login", err)
		return
	}
	// also when it was reset or the password changed in the meantime
	if !ok || err != nil || u.TOTP == "" || u.Hash != wait.hash {
		s.totp.drop(req.Ticket)
		writeErr(w, http.StatusUnauthorized, totpExpired)
		return
	}
	done := s.attempt(s.limitKey(r), totpKey(u))
	if done == nil {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return
	}
	ok, recovery, err := s.secondFactor(u, req.Code)
	if err != nil {
		internalErr(w, "totp login", err)
		return
	}
	if !ok {
		s.loginFailed(r, &s.codeEvents, "wrong two-factor code for "+strconv.Quote(u.Username), "Konto „"+u.Username+"“: Passwort richtig, Zwei-Faktor-Code falsch")
		time.Sleep(400 * time.Millisecond)
		if s.totp.miss(req.Ticket) {
			writeErr(w, http.StatusUnauthorized, totpTooMany)
			return
		}
		fieldErrs(w, map[string]string{"code": totpWrong})
		return
	}
	done(true)
	s.totp.drop(req.Ticket)
	if err := s.startSession(w, r, u, 0); errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusUnauthorized, totpExpired)
		return
	} else if err != nil {
		internalErr(w, "totp login", err)
		return
	}
	resp := sessionUser(u)
	if recovery {
		left, _ := s.C.St.RecoveryCodesLeft(u.ID)
		resp["recovery_left"] = left
		s.C.Event("warning", "System", "Benutzer „"+u.Username+"“ hat sich mit einem Wiederherstellungscode angemeldet",
			fmt.Sprintf("Noch %d Wiederherstellungscodes übrig.", left), nil, false)
	}
	writeJSON(w, http.StatusOK, resp)
}

// ownPassword checks the password of the signed-in account before a change of its sign-in; it
// has answered when false.
func (s *Server) ownPassword(w http.ResponseWriter, r *http.Request, u store.User, pw string) bool {
	done := s.attempt(ownKey(r))
	if done == nil {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return false
	}
	if !checkPassword(u.Hash, pw) {
		fieldErrs(w, map[string]string{"password": "Passwort stimmt nicht."})
		return false
	}
	done(true)
	return true
}

func (s *Server) totpState(w http.ResponseWriter, u store.User) {
	left, err := s.C.St.RecoveryCodesLeft(u.ID)
	if err != nil {
		internalErr(w, "totp state", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"enabled": u.TOTP != "", "recovery_left": left})
}

// getTOTP: is the two-factor sign-in of the own account on, and how many recovery codes are left.
func (s *Server) getTOTP(w http.ResponseWriter, r *http.Request) {
	s.totpState(w, currentUser(r))
}

// beginTOTP starts the set-up: {password}. Answers a new secret as QR code and as text; it counts
// only once a code from the app confirms it (enableTOTP).
func (s *Server) beginTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.ownPassword(w, r, u, req.Password) {
		return
	}
	if u.TOTP != "" {
		writeErr(w, http.StatusConflict, totpIsOn)
		return
	}
	secret := newTOTPSecret()
	uri := totpURI(s.C.InstanceName(), u.Username, secret)
	img, err := qrDataURL(uri)
	if err != nil {
		internalErr(w, "totp qr", err)
		return
	}
	id := s.totp.add(totpWait{userID: u.ID, secret: secret})
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "secret": secret, "uri": uri, "qr": img})
}

// enableTOTP confirms the set-up with a code from the app: {id, code}. Answers the recovery
// codes – shown this once, stored only as hashes.
func (s *Server) enableTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ ID, Code string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	wait, ok := s.totp.get(req.ID, true)
	if !ok || wait.userID != u.ID {
		writeErr(w, http.StatusConflict, totpSetupOld)
		return
	}
	if u.TOTP != "" {
		writeErr(w, http.StatusConflict, totpIsOn)
		return
	}
	done := s.attempt(s.limitKey(r), totpKey(u))
	if done == nil {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return
	}
	step := totpMatch(wait.secret, codeInput(req.Code), time.Now())
	if step == 0 {
		if s.totp.miss(req.ID) {
			writeErr(w, http.StatusConflict, "Zu viele falsche Codes. Bitte die Einrichtung noch einmal beginnen.")
			return
		}
		fieldErrs(w, map[string]string{"code": totpWrong + " Stimmt die Uhrzeit des Telefons?"})
		return
	}
	done(true)
	s.totp.drop(req.ID)
	shown, stored := newRecoveryCodes()
	if err := s.C.St.SetTOTP(u.ID, wait.secret, step, stored); err != nil {
		internalErr(w, "enable totp", err)
		return
	}
	s.C.Event("info", "System", "Benutzer „"+u.Username+"“ hat die Zwei-Faktor-Anmeldung eingerichtet", "", nil, false)
	writeJSON(w, http.StatusOK, map[string]any{"codes": shown})
}

// disableTOTP turns the two-factor sign-in of the own account off: {password}. The sessions stay.
func (s *Server) disableTOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.ownPassword(w, r, u, req.Password) {
		return
	}
	if err := s.C.St.DeleteTOTP(u.ID, false); err != nil {
		internalErr(w, "disable totp", err)
		return
	}
	s.C.Event("warning", "System", "Benutzer „"+u.Username+"“ hat die Zwei-Faktor-Anmeldung abgeschaltet", "", nil, false)
	u.TOTP = ""
	s.totpState(w, u)
}

// newRecovery replaces the recovery codes of the own account: {password}. Answers the new ones.
func (s *Server) newRecovery(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	u := currentUser(r)
	if !s.ownPassword(w, r, u, req.Password) {
		return
	}
	shown, stored := newRecoveryCodes()
	if err := s.C.St.SetRecoveryCodes(u.ID, stored); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusConflict, "Die Zwei-Faktor-Anmeldung ist nicht eingerichtet.")
			return
		}
		internalErr(w, "recovery codes", err)
		return
	}
	s.C.Event("info", "System", "Benutzer „"+u.Username+"“ hat neue Wiederherstellungscodes", "Die bisherigen gelten nicht mehr.", nil, false)
	writeJSON(w, http.StatusOK, map[string]any{"codes": shown})
}

// resetUserTOTP turns the two-factor sign-in of another account off (a lost phone) and ends its
// sessions.
func (s *Server) resetUserTOTP(w http.ResponseWriter, r *http.Request) {
	if u, ok := s.otherUser(w, r); ok {
		s.userChanged(w, r, s.C.St.DeleteTOTP(u.ID, true), u, "hat keine Zwei-Faktor-Anmeldung mehr", "")
	}
}
