package api

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-webauthn/webauthn/protocol/webauthncbor"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/store"
	"pk95monitoring/web"
)

var b64u = base64.RawURLEncoding.EncodeToString

const (
	flagUP = 0x01 // user present
	flagUV = 0x04 // user verified (PIN, biometrics)
	flagAT = 0x40 // attested credential data included
)

// fakeKey is a software authenticator with one passkey.
type fakeKey struct {
	key    *ecdsa.PrivateKey
	id     []byte
	handle string // base64url
	count  uint32
	flags  byte
	origin string // what the browser reports
	rpID   string
}

func newFakeKey(origin, rpID string) *fakeKey {
	k, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	id := make([]byte, 16)
	rand.Read(id)
	return &fakeKey{key: k, id: id, flags: flagUP | flagUV, origin: origin, rpID: rpID}
}

func (k *fakeKey) clientData(typ, challenge string) []byte {
	b, _ := json.Marshal(map[string]any{"type": typ, "challenge": challenge, "origin": k.origin, "crossOrigin": false})
	return b
}

func (k *fakeKey) authData(flags byte) []byte {
	h := sha256.Sum256([]byte(k.rpID))
	return binary.BigEndian.AppendUint32(append(h[:], flags), k.count)
}

// create answers navigator.credentials.create().
func (k *fakeKey) create(t *testing.T, challenge string) map[string]any {
	t.Helper()
	pub, err := k.key.PublicKey.Bytes() // 4 | x | y
	if err != nil {
		t.Fatal(err)
	}
	cose, err := webauthncbor.Marshal(map[int]any{1: 2, 3: -7, -1: 1, -2: pub[1:33], -3: pub[33:]})
	if err != nil {
		t.Fatal(err)
	}
	ad := append(k.authData(k.flags|flagAT), make([]byte, 16)...)
	ad = binary.BigEndian.AppendUint16(ad, uint16(len(k.id)))
	ad = append(append(ad, k.id...), cose...)
	obj, err := webauthncbor.Marshal(map[string]any{"fmt": "none", "attStmt": map[string]any{}, "authData": ad})
	if err != nil {
		t.Fatal(err)
	}
	return map[string]any{"id": b64u(k.id), "rawId": b64u(k.id), "type": "public-key", "clientExtensionResults": map[string]any{},
		"response": map[string]any{"clientDataJSON": b64u(k.clientData("webauthn.create", challenge)), "attestationObject": b64u(obj), "transports": []string{"internal"}}}
}

// get answers navigator.credentials.get().
func (k *fakeKey) get(challenge string) map[string]any {
	ad, cd := k.authData(k.flags), k.clientData("webauthn.get", challenge)
	ch := sha256.Sum256(cd)
	sum := sha256.Sum256(append(bytes.Clone(ad), ch[:]...))
	sig, _ := ecdsa.SignASN1(rand.Reader, k.key, sum[:])
	return map[string]any{"id": b64u(k.id), "rawId": b64u(k.id), "type": "public-key", "clientExtensionResults": map[string]any{},
		"response": map[string]any{"clientDataJSON": b64u(cd), "authenticatorData": b64u(ad), "signature": b64u(sig), "userHandle": k.handle}}
}

// passkeyEnv is a server with the account admin / geheim-geheim, reached as https://mon.example.
type passkeyEnv struct {
	t   *testing.T
	s   *Server
	c   *core.Core
	srv *httptest.Server
}

const (
	testOrigin   = "https://mon.example"
	testPassword = "geheim-geheim"
)

func newPasskeyEnv(t *testing.T) *passkeyEnv {
	t.Helper()
	c := newTestCore(t, t.TempDir())
	hash, _ := hashPassword(testPassword)
	if _, err := c.St.CreateUser("admin", hash); err != nil {
		t.Fatal(err)
	}
	s := New(c, web.FS, Options{})
	srv := httptest.NewServer(s)
	t.Cleanup(srv.Close)
	return &passkeyEnv{t: t, s: s, c: c, srv: srv}
}

// browser is a client with its own cookies that shows the UI on origin.
type browser struct {
	env    *passkeyEnv
	hc     *http.Client
	origin string
	host   string // Host header ("" = from origin)
	noCSRF bool
}

func (e *passkeyEnv) browser() *browser {
	jar, _ := cookiejar.New(nil)
	return &browser{env: e, hc: &http.Client{Jar: jar}, origin: testOrigin}
}

type answer struct {
	code    int
	Error   string            `json:"error"`
	Fields  map[string]string `json:"fields"`
	User    string            `json:"user"`
	ID      any               `json:"id"`
	Options struct {
		Challenge        string `json:"challenge"`
		RPID             string `json:"rpId"`
		UserVerification string `json:"userVerification"`
		AllowCredentials []any  `json:"allowCredentials"`
		RP               struct{ ID, Name string }
		User             struct{ ID, Name string }
		Exclude          []struct{ ID string } `json:"excludeCredentials"`
		Selection        struct {
			ResidentKey      string `json:"residentKey"`
			UserVerification string `json:"userVerification"`
		} `json:"authenticatorSelection"`
	} `json:"options"`
	Passkeys json.RawMessage `json:"passkeys"`
}

func (b *browser) do(method, path string, body any) answer {
	b.env.t.Helper()
	raw, _ := json.Marshal(body)
	req, _ := http.NewRequest(method, b.env.srv.URL+path, bytes.NewReader(raw))
	if !b.noCSRF {
		req.Header.Set("X-PK95", "1")
	}
	if b.origin != "" && method != "GET" {
		req.Header.Set("Origin", b.origin)
	}
	if req.Host = b.host; b.host == "" {
		_, req.Host, _ = strings.Cut(b.origin, "://")
	}
	resp, err := b.hc.Do(req)
	if err != nil {
		b.env.t.Fatal(err)
	}
	defer resp.Body.Close()
	a := answer{code: resp.StatusCode}
	if err := json.NewDecoder(resp.Body).Decode(&a); err != nil {
		b.env.t.Fatalf("%s %s: %v", method, path, err)
	}
	return a
}

func (b *browser) password() {
	b.env.t.Helper()
	if a := b.do("POST", "/api/login", map[string]string{"username": "admin", "password": testPassword}); a.code != 200 {
		b.env.t.Fatalf("password login: %+v", a)
	}
}

func (b *browser) signedIn() bool { return b.do("GET", "/api/tokens", nil).code == 200 }

// register adds a passkey and returns its authenticator and ID.
func (b *browser) register(name string) (*fakeKey, string) {
	b.env.t.Helper()
	beg := b.do("POST", "/api/passkeys/begin", map[string]string{"name": name, "password": testPassword})
	if beg.code != 200 {
		b.env.t.Fatalf("begin: %+v", beg)
	}
	k := newFakeKey(b.origin, beg.Options.RP.ID)
	k.handle, k.count = beg.Options.User.ID, 1
	fin := b.do("POST", "/api/passkeys", map[string]any{"id": beg.ID, "credential": k.create(b.env.t, beg.Options.Challenge)})
	if fin.code != 200 {
		b.env.t.Fatalf("register: %+v", fin)
	}
	return k, fmt.Sprint(fin.ID)
}

// login signs in with k; change may tamper with the answer.
func (b *browser) login(k *fakeKey, change func(cred map[string]any)) answer {
	b.env.t.Helper()
	beg := b.do("POST", "/api/login/passkey/begin", nil)
	if beg.code != 200 {
		b.env.t.Fatalf("begin: %+v", beg)
	}
	k.count++
	cred := k.get(beg.Options.Challenge)
	if change != nil {
		change(cred)
	}
	return b.do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": cred})
}

func (e *passkeyEnv) list(b *browser) []store.Passkey {
	e.t.Helper()
	var list []store.Passkey
	if err := json.Unmarshal(b.do("GET", "/api/passkeys", nil).Passkeys, &list); err != nil {
		e.t.Fatal(err)
	}
	return list
}

func TestPasskeyRegisterAndLogin(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	if a := ui.do("GET", "/api/session", nil); string(a.Passkeys) != "false" {
		t.Errorf("session without passkeys: %s", a.Passkeys)
	}
	if a := ui.do("POST", "/api/login/passkey/begin", nil); a.code != 409 || !strings.Contains(a.Error, "kein Passkey eingerichtet") {
		t.Errorf("login without passkeys: %+v", a)
	}
	ui.password()

	// A new passkey needs a name and the password.
	if a := ui.do("POST", "/api/passkeys/begin", map[string]string{"name": " ", "password": testPassword}); a.code != 422 || a.Fields["name"] == "" {
		t.Errorf("without name: %+v", a)
	}
	if a := ui.do("POST", "/api/passkeys/begin", map[string]string{"name": "Laptop", "password": "falsch"}); a.code != 422 || a.Fields["password"] == "" {
		t.Errorf("wrong password: %+v", a)
	}
	beg := ui.do("POST", "/api/passkeys/begin", map[string]string{"name": "Laptop", "password": testPassword})
	o := beg.Options
	if o.RP.ID != "mon.example" || o.User.Name != "admin (Testkunde)" || o.Selection.ResidentKey != "required" || o.Selection.UserVerification != "required" {
		t.Errorf("creation options %+v", o)
	}

	k, _ := ui.register("Laptop")
	list := e.list(ui)
	if len(list) != 1 || list[0].Name != "Laptop" || list[0].RPID != "mon.example" || list[0].Created == 0 || list[0].LastUsed != 0 {
		t.Errorf("list %+v", list)
	}
	second := ui.do("POST", "/api/passkeys/begin", map[string]string{"name": "Zweiter", "password": testPassword})
	if ex := second.Options.Exclude; len(ex) != 1 || ex[0].ID != b64u(k.id) {
		t.Errorf("excludeCredentials %+v", ex)
	}

	other := e.browser()
	if a := other.do("GET", "/api/session", nil); string(a.Passkeys) != "true" {
		t.Errorf("session with passkeys: %s", a.Passkeys)
	}
	lb := other.do("POST", "/api/login/passkey/begin", nil)
	if lb.Options.RPID != "mon.example" || lb.Options.UserVerification != "required" || len(lb.Options.AllowCredentials) != 0 {
		t.Errorf("request options %+v", lb.Options)
	}
	if a := other.login(k, nil); a.code != 200 || a.User != "admin" || !other.signedIn() {
		t.Errorf("login: %+v", a)
	}
	if l := e.list(ui); l[0].LastUsed == 0 {
		t.Error("last use not recorded")
	}
	// Again (the stored counter moved on), and the password still works.
	if a := e.browser().login(k, nil); a.code != 200 {
		t.Errorf("second login: %+v", a)
	}
	e.browser().password()

	evs, _ := e.c.St.Events(t.Context(), "", 0, 10)
	if len(evs) == 0 || evs[0].Title != "Passkey „Laptop“ eingerichtet" {
		t.Errorf("events %+v", evs)
	}
}

func TestPasskeySyncedCounterZero(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	ui.password()
	k, _ := ui.register("iCloud")
	// Synced passkeys always report 0; here the first login after registration already does.
	list, _ := e.c.St.Passkeys(1)
	data := bytes.Replace(list[0].Data, []byte(`"signCount":1`), []byte(`"signCount":0`), 1)
	if err := e.c.St.UsePasskey(list[0], data, 0); err != nil {
		t.Fatal(err)
	}
	for i := range 3 {
		k.count = ^uint32(0) // login adds 1
		if a := e.browser().login(k, nil); a.code != 200 {
			t.Errorf("login %d: %+v", i, a)
		}
	}
}

func TestPasskeyLoginRefused(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	ui.password()
	k, _ := ui.register("Laptop")

	refused := func(name string, a answer, b *browser) {
		t.Helper()
		if a.code != 401 || a.Error == "" || b.signedIn() {
			t.Errorf("%s: %+v", name, a)
		}
		e.s.limMu.Lock()
		if n := len(e.s.fails["127.0.0.1"]); n != 1 {
			t.Errorf("%s: %d failures counted, want 1", name, n)
		}
		clear(e.s.fails)
		e.s.limMu.Unlock()
	}
	variant := func(name string, set func(k *fakeKey)) {
		t.Helper()
		bad := *k
		set(&bad)
		b := e.browser()
		a := b.login(&bad, nil)
		k.count = bad.count
		refused(name, a, b)
	}
	variant("wrong origin", func(k *fakeKey) { k.origin = "https://evil.example" })
	variant("other port", func(k *fakeKey) { k.origin = "https://mon.example:8444" })
	variant("plain http", func(k *fakeKey) { k.origin = "http://mon.example" })
	variant("wrong host name", func(k *fakeKey) { k.rpID = "evil.example" })
	variant("no user verification", func(k *fakeKey) { k.flags = flagUP })
	variant("no user presence", func(k *fakeKey) { k.flags = flagUV })
	variant("foreign key", func(k *fakeKey) { k.key = newFakeKey("", "").key })
	variant("wrong user handle", func(k *fakeKey) { k.handle = b64u([]byte("somebody else")) })
	variant("no user handle", func(k *fakeKey) { k.handle = "" })
	variant("unknown passkey", func(k *fakeKey) { k.id = []byte("0123456789abcdef") })

	b := e.browser()
	refused("tampered signature", b.login(k, func(c map[string]any) {
		c["response"].(map[string]any)["signature"] = b64u([]byte("no signature"))
	}), b)
	b = e.browser()
	refused("garbage", b.login(k, func(c map[string]any) { clear(c) }), b)

	// Replay: the same answer works once.
	b = e.browser()
	beg := b.do("POST", "/api/login/passkey/begin", nil)
	k.count++
	body := map[string]any{"id": beg.ID, "credential": k.get(beg.Options.Challenge)}
	if a := b.do("POST", "/api/login/passkey", body); a.code != 200 {
		t.Fatalf("login: %+v", a)
	}
	b = e.browser()
	refused("replay", b.do("POST", "/api/login/passkey", body), b)
	// … also with the ID of a fresh challenge.
	body["id"] = b.do("POST", "/api/login/passkey/begin", nil).ID
	refused("replay with another challenge", b.do("POST", "/api/login/passkey", body), b)

	// A failed attempt uses up the challenge as well.
	beg = b.do("POST", "/api/login/passkey/begin", nil)
	k.count++
	good := k.get(beg.Options.Challenge)
	refused("bad answer", b.do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": map[string]any{}}), b)
	refused("good answer after a bad one", b.do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": good}), b)

	// Expired challenge.
	beg = b.do("POST", "/api/login/passkey/begin", nil)
	k.count++
	e.s.ceremonies.mu.Lock()
	e.s.ceremonies.now = func() time.Time { return time.Now().Add(ceremonyTTL + time.Second) }
	e.s.ceremonies.mu.Unlock()
	a := b.do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": k.get(beg.Options.Challenge)})
	refused("expired", a, b)
	if a.Error != passkeyExpired {
		t.Errorf("expired: %q", a.Error)
	}
	e.s.ceremonies.mu.Lock()
	e.s.ceremonies.now = nil
	e.s.ceremonies.mu.Unlock()

	// A copied key: the counter falls back.
	k.count = 0
	refused("counter", b.login(k, nil), b)
	evs, _ := e.c.St.Events(t.Context(), "warning", 0, 10)
	if len(evs) != 1 || evs[0].Title != "Passkey „Laptop“ abgelehnt" {
		t.Errorf("events %+v", evs)
	}
	k.count = 1000
	if a := b.login(k, nil); a.code != 200 {
		t.Errorf("the original key no longer works: %+v", a)
	}
}

func TestPasskeyRemoved(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	ui.password()
	k, id := ui.register("Laptop")
	keep, _ := ui.register("Telefon")

	lost := e.browser()
	if a := lost.login(k, nil); a.code != 200 {
		t.Fatalf("login: %+v", a)
	}
	// A sign-in that is under way when the passkey is removed fails too.
	late := e.browser()
	beg := late.do("POST", "/api/login/passkey/begin", nil)

	if a := ui.do("DELETE", "/api/passkeys/"+id, nil); a.code != 200 {
		t.Fatalf("delete: %+v", a)
	}
	if a := ui.do("DELETE", "/api/passkeys/"+id, nil); a.code != 404 {
		t.Errorf("second delete: %+v", a)
	}
	if lost.signedIn() {
		t.Error("the session started with the removed passkey goes on")
	}
	if !ui.signedIn() {
		t.Error("the session of the user who removed it ended")
	}
	k.count++
	if a := late.do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": k.get(beg.Options.Challenge)}); a.code != 401 || a.Error != passkeyUnknown {
		t.Errorf("login under way: %+v", a)
	}
	if a := lost.login(k, nil); a.code != 401 || a.Error != passkeyUnknown {
		t.Errorf("login with the removed passkey: %+v", a)
	}
	if a := lost.login(keep, nil); a.code != 200 {
		t.Errorf("login with the other passkey: %+v", a)
	}

	// Another account neither sees nor removes it.
	hash, _ := hashPassword(testPassword)
	e.c.St.CreateUser("bob", hash)
	bob := e.browser()
	bob.do("POST", "/api/login", map[string]string{"username": "bob", "password": testPassword})
	if l := e.list(bob); len(l) != 0 {
		t.Errorf("bob sees %+v", l)
	}
	if a := bob.do("DELETE", fmt.Sprintf("/api/passkeys/%d", e.list(ui)[0].ID), nil); a.code != 404 {
		t.Errorf("bob removes it: %+v", a)
	}
}

func TestPasskeyRegistrationRefused(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	ui.password()
	begin := func() answer {
		t.Helper()
		a := ui.do("POST", "/api/passkeys/begin", map[string]string{"name": "Laptop", "password": testPassword})
		if a.code != 200 {
			t.Fatalf("begin: %+v", a)
		}
		return a
	}
	for name, set := range map[string]func(k *fakeKey){
		"wrong origin":         func(k *fakeKey) { k.origin = "https://evil.example" },
		"wrong host name":      func(k *fakeKey) { k.rpID = "evil.example" },
		"no user verification": func(k *fakeKey) { k.flags = flagUP },
	} {
		beg := begin()
		k := newFakeKey(testOrigin, "mon.example")
		set(k)
		if a := ui.do("POST", "/api/passkeys", map[string]any{"id": beg.ID, "credential": k.create(t, beg.Options.Challenge)}); a.code != 400 {
			t.Errorf("%s: %+v", name, a)
		}
	}
	k := newFakeKey(testOrigin, "mon.example")
	beg := begin()
	if a := ui.do("POST", "/api/passkeys", map[string]any{"id": beg.ID, "credential": k.create(t, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")}); a.code != 400 {
		t.Errorf("wrong challenge: %+v", a)
	}

	// Only the account that began it can finish it, and not as a sign-in.
	hash, _ := hashPassword(testPassword)
	e.c.St.CreateUser("bob", hash)
	bob := e.browser()
	bob.do("POST", "/api/login", map[string]string{"username": "bob", "password": testPassword})
	beg = begin()
	if a := bob.do("POST", "/api/passkeys", map[string]any{"id": beg.ID, "credential": k.create(t, beg.Options.Challenge)}); a.code != 409 {
		t.Errorf("finished by bob: %+v", a)
	}
	beg = begin()
	if a := e.browser().do("POST", "/api/login/passkey", map[string]any{"id": beg.ID, "credential": k.get(beg.Options.Challenge)}); a.code != 401 {
		t.Errorf("registration used as sign-in: %+v", a)
	}

	// The same answer does not register twice.
	beg = begin()
	body := map[string]any{"id": beg.ID, "credential": k.create(t, beg.Options.Challenge)}
	if a := ui.do("POST", "/api/passkeys", body); a.code != 200 {
		t.Fatalf("register: %+v", a)
	}
	if a := ui.do("POST", "/api/passkeys", body); a.code != 409 || a.Error != passkeyExpired {
		t.Errorf("replay: %+v", a)
	}
	beg = begin()
	if a := ui.do("POST", "/api/passkeys", map[string]any{"id": beg.ID, "credential": k.create(t, beg.Options.Challenge)}); a.code != 409 {
		t.Errorf("same credential again: %+v", a)
	}
	if l := e.list(ui); len(l) != 1 {
		t.Errorf("list %+v", l)
	}
}

func TestPasskeyRateLimitAndCSRF(t *testing.T) {
	e := newPasskeyEnv(t)
	ui := e.browser()
	ui.password()
	k, _ := ui.register("Laptop")

	x := e.browser()
	x.noCSRF = true
	for _, p := range []string{"/api/login/passkey/begin", "/api/login/passkey"} {
		if a := x.do("POST", p, map[string]any{}); a.code != 403 {
			t.Errorf("%s without X-PK95: %+v", p, a)
		}
	}
	// Ten failures lock passkey and password sign-in alike.
	beg := x.env.browser().do("POST", "/api/login/passkey/begin", nil)
	x.noCSRF = false
	for range 10 {
		if a := x.do("POST", "/api/login/passkey", map[string]any{"id": "nope"}); a.code != 401 {
			t.Fatalf("%+v", a)
		}
	}
	k.count++
	for p, body := range map[string]any{
		"/api/login/passkey/begin": nil,
		"/api/login/passkey":       map[string]any{"id": beg.ID, "credential": k.get(beg.Options.Challenge)},
		"/api/login":               map[string]string{"username": "admin", "password": testPassword},
	} {
		if a := x.do("POST", p, body); a.code != 429 {
			t.Errorf("%s: %+v", p, a)
		}
	}
}

func TestPasskeyOrigin(t *testing.T) {
	e := newPasskeyEnv(t)
	for _, c := range []struct {
		name, origin, host, forwarded, remote, public string
		want                                          string // host name, or part of the explanation after "!"
	}{
		{"direct", "https://mon.example:8443", "mon.example:8443", "", "", "", "mon.example"},
		{"default port and case", "https://mon.example", "Mon.Example:443", "", "", "", "mon.example"},
		{"short name", "https://monitoring", "monitoring", "", "", "", "monitoring"},
		{"localhost over HTTP", "http://localhost:18096", "localhost:18096", "", "", "", "localhost"},
		{"proxy passes the host", "https://mon.example", "127.0.0.1:8080", "mon.example", "127.0.0.1:1", "", "mon.example"},
		{"forwarded host from the internet", "https://mon.example", "10.0.0.5", "mon.example", "203.0.113.5:1", "", "!andere Adresse"},
		{"proxy hides the host", "https://mon.example", "backend:8080", "", "", "", "!andere Adresse"},
		{"… with the public URL", "https://mon.example", "backend:8080", "", "", "https://Mon.example/", "mon.example"},
		{"public URL for the agents differs", "https://mon.example", "mon.example", "", "", "https://10.0.0.5:8443", "mon.example"},
		{"other port", "https://mon.example:8444", "mon.example:8445", "", "", "", "!andere Adresse"},
		{"foreign page", "https://evil.example", "mon.example", "", "", "", "!andere Adresse"},
		{"IPv4", "https://192.168.1.10:8443", "192.168.1.10:8443", "", "", "", "!IP-Adresse"},
		{"IPv6", "https://[fd00::1]:8443", "[fd00::1]:8443", "", "", "", "!IP-Adresse"},
		{"HTTP", "http://mon.example", "mon.example", "", "", "", "!HTTPS"},
		{"no origin", "", "mon.example", "", "", "", "!nicht mitgeschickt"},
		{"opaque origin", "null", "mon.example", "", "", "", "!nicht mitgeschickt"},
	} {
		e.c.Opt.PublicURL = c.public
		r := httptest.NewRequest("POST", "/api/login/passkey/begin", nil)
		r.Host, r.RemoteAddr = c.host, "203.0.113.5:1"
		if c.remote != "" {
			r.RemoteAddr = c.remote
		}
		if c.origin != "" {
			r.Header.Set("Origin", c.origin)
		}
		if c.forwarded != "" {
			r.Header.Set("X-Forwarded-Host", c.forwarded)
		}
		origin, host, problem := e.s.passkeyOrigin(r)
		if part, bad := strings.CutPrefix(c.want, "!"); bad {
			if !strings.Contains(problem, part) || host != "" || origin != "" {
				t.Errorf("%s: %q %q %q", c.name, origin, host, problem)
			}
		} else if problem != "" || host != c.want || origin != c.origin {
			t.Errorf("%s: %q %q %q", c.name, origin, host, problem)
		}
	}
}

func TestCeremoniesBounded(t *testing.T) {
	now := time.Now()
	c := ceremonies{now: func() time.Time { return now }}
	victim := c.add(ceremony{ip: "192.0.2.1"})
	for range 3 * maxCeremoniesIP {
		now = now.Add(time.Millisecond)
		c.add(ceremony{ip: "203.0.113.5"})
	}
	if len(c.open) != maxCeremoniesIP+1 {
		t.Errorf("%d open", len(c.open))
	}
	if _, ok := c.take(victim, 0); !ok {
		t.Error("one client pushed out the sign-in of another")
	}
	for i := len(c.open); i < maxCeremonies; i++ {
		c.open[fmt.Sprint(i)] = ceremony{ip: fmt.Sprint(i), expires: now.Add(time.Minute)}
	}
	if c.add(ceremony{ip: "x"}); len(c.open) != maxCeremonies {
		t.Errorf("%d open", len(c.open))
	}
	now = now.Add(ceremonyTTL)
	if c.add(ceremony{ip: "x"}); len(c.open) != 1 {
		t.Errorf("expired ones kept: %d", len(c.open))
	}
}

// Parallel wrong passwords must not get past the limit, wherever a password or code is checked;
// right ones and calls after the finished setup do not count.
func TestPasswordBurst(t *testing.T) {
	burst := func(name string, b *browser, path string, body any, wrong int) {
		t.Helper()
		var mu sync.Mutex
		var wg sync.WaitGroup
		codes := map[int]int{}
		for range 100 {
			wg.Go(func() {
				a := b.do("POST", path, body)
				mu.Lock()
				codes[a.code]++
				mu.Unlock()
			})
		}
		wg.Wait()
		if codes[wrong] != maxFails || codes[429] != 100-maxFails {
			t.Errorf("%s: answers = %v", name, codes)
		}
	}
	e := newPasskeyEnv(t)
	for range 2 * maxFails {
		e.browser().password()
		if a := e.browser().do("POST", "/api/setup", map[string]string{"code": "x"}); a.code != 409 {
			t.Fatalf("setup again: %+v", a)
		}
	}
	e.s.slowDown = 10 * time.Millisecond
	burst("login", e.browser(), "/api/login", map[string]string{"username": "Admin", "password": "falsch"}, 401)
	// Another address is not locked out of the account (the burst only counts as a slow-down
	// for it): the owner can still sign in.
	delete(e.s.fails, "127.0.0.1")
	delete(e.s.fails, "user:admin@127.0.0.1")
	if !e.s.limited(softKey("user:admin")) {
		t.Error("account-wide failures not counted")
	}
	if a := e.browser().do("POST", "/api/login", map[string]string{"username": "admin", "password": testPassword}); a.code != 200 {
		t.Errorf("owner locked out by another address: %+v", a)
	}
	for path, body := range map[string]any{
		"/api/passkeys/begin":   map[string]string{"name": "x", "password": "falsch"},
		"/api/account/password": map[string]string{"old": "falsch", "new": "neu-neu-neu-neu"},
	} {
		e := newPasskeyEnv(t)
		b := e.browser()
		b.password()
		burst(path, b, path, body, 422)
	}
}
