package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

// TestTOTPCode: the test values of RFC 6238 (SHA-1), cut to six digits.
func TestTOTPCode(t *testing.T) {
	key := []byte("12345678901234567890")
	for ts, want := range map[int64]string{59: "287082", 1111111109: "081804", 1234567890: "005924", 2000000000: "279037"} {
		if got := totpCode(key, ts/totpPeriod); got != want {
			t.Errorf("T=%d: %s, want %s", ts, got, want)
		}
	}
	secret := totpB32.EncodeToString(key)
	now := time.Unix(1234567890, 0)
	if step := totpMatch(secret, "005924", now); step != 1234567890/30 {
		t.Errorf("match: %d", step)
	}
	if step := totpMatch(secret, "005924", now.Add(31*time.Second)); step != 1234567890/30 {
		t.Errorf("one step later: %d", step)
	}
	if step := totpMatch(secret, "005924", now.Add(61*time.Second)); step != 0 {
		t.Errorf("two steps later: %d", step)
	}
	for _, c := range []string{"", "00592", "0059245", "abcdef"} {
		if totpMatch(secret, c, now) != 0 {
			t.Errorf("%q matches", c)
		}
	}
	if codeInput(" 005 924 ") != "005924" || codeInput("ABCDE-fghjk") != "abcdefghjk" {
		t.Error("codeInput")
	}
	shown, stored := newRecoveryCodes()
	if len(shown) != recoveryCount || !regexp.MustCompile(`^[a-z2-9]{5}-[a-z2-9]{5}$`).MatchString(shown[0]) || codeInput(shown[0]) != stored[0] {
		t.Errorf("recovery codes %v %v", shown, stored)
	}
	uri := totpURI("Muster: GmbH", "anna", "ABC")
	if !strings.HasPrefix(uri, "otpauth://totp/PK95%20Monitoring:anna%20%28Muster%20%20GmbH%29?") || !strings.Contains(uri, "secret=ABC") || !strings.Contains(uri, "issuer=PK95+Monitoring") {
		t.Errorf("uri %s", uri)
	}
}

// totpAnswer is what the TOTP routes answer.
type totpAnswer struct {
	code         int
	Error        string            `json:"error"`
	Fields       map[string]string `json:"fields"`
	User         string            `json:"user"`
	TOTP         bool              `json:"totp"`
	Ticket       string            `json:"ticket"`
	ID           string            `json:"id"`
	Secret       string            `json:"secret"`
	URI          string            `json:"uri"`
	QR           string            `json:"qr"`
	Codes        []string          `json:"codes"`
	Enabled      bool              `json:"enabled"`
	RecoveryLeft *int              `json:"recovery_left"`
	Users        []userView        `json:"users"`
}

func (b *browser) totp(method, path string, body any) totpAnswer {
	b.env.t.Helper()
	return b.totpFrom("", method, path, body)
}

// totpFrom sends the request as from address ip (X-Forwarded-For, trusted from loopback).
func (b *browser) totpFrom(ip, method, path string, body any) totpAnswer {
	b.env.t.Helper()
	raw, _ := json.Marshal(body)
	req, _ := http.NewRequest(method, b.env.srv.URL+path, bytes.NewReader(raw))
	req.Header.Set("X-PK95", "1")
	if method != "GET" {
		req.Header.Set("Origin", b.origin)
	}
	_, req.Host, _ = strings.Cut(b.origin, "://")
	if ip != "" {
		req.Header.Set("X-Forwarded-For", ip)
	}
	resp, err := b.hc.Do(req)
	if err != nil {
		b.env.t.Fatal(err)
	}
	defer resp.Body.Close()
	a := totpAnswer{code: resp.StatusCode}
	json.NewDecoder(resp.Body).Decode(&a)
	return a
}

// TestTOTPFlow: set up, sign in with a code and with a recovery code, wrong and repeated codes,
// new recovery codes, turning it off and the reset by another administrator.
func TestTOTPFlow(t *testing.T) {
	e := newPasskeyEnv(t)
	e.s.slowDown = 0
	admin := e.browser()
	admin.password()

	if a := admin.totp("POST", "/api/account/totp/begin", map[string]string{"password": "falsch"}); a.code != 422 || a.Fields["password"] == "" {
		t.Fatalf("begin with a wrong password: %+v", a)
	}
	beg := admin.totp("POST", "/api/account/totp/begin", map[string]string{"password": testPassword})
	if beg.code != 200 || beg.ID == "" || len(beg.Secret) != 32 || !strings.HasPrefix(beg.QR, "data:image/png;base64,") || !strings.Contains(beg.URI, beg.Secret) {
		t.Fatalf("begin: %+v", beg)
	}
	key, _ := totpB32.DecodeString(beg.Secret)
	cur := time.Now().Unix() / totpPeriod
	if a := admin.totp("POST", "/api/account/totp", map[string]string{"id": beg.ID, "code": "000000"}); a.code != 422 || a.Fields["code"] == "" {
		t.Fatalf("enable with a wrong code: %+v", a)
	}
	if a := admin.totp("POST", "/api/account/totp", map[string]string{"id": "nope", "code": totpCode(key, cur)}); a.code != 409 {
		t.Fatalf("enable with an unknown set-up: %+v", a)
	}
	en := admin.totp("POST", "/api/account/totp", map[string]string{"id": beg.ID, "code": totpCode(key, cur)})
	if en.code != 200 || len(en.Codes) != recoveryCount {
		t.Fatalf("enable: %+v", en)
	}
	if a := admin.totp("POST", "/api/account/totp/begin", map[string]string{"password": testPassword}); a.code != 409 {
		t.Errorf("second set-up: %+v", a)
	}
	if !admin.signedIn() {
		t.Error("the session that set it up ended")
	}

	// password alone: a ticket, no session
	login := func() (*browser, string) {
		t.Helper()
		b := e.browser()
		a := b.totp("POST", "/api/login", map[string]string{"username": "admin", "password": testPassword})
		if a.code != 200 || !a.TOTP || a.Ticket == "" || a.User != "" {
			t.Fatalf("password login: %+v", a)
		}
		if b.signedIn() {
			t.Fatal("signed in with the password alone")
		}
		return b, a.Ticket
	}
	b, ticket := login()
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": totpCode(key, cur)}); a.code != 422 {
		t.Errorf("the code of the set-up works again: %+v", a)
	}
	next := totpCode(key, cur+1)
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": next[:3] + " " + next[3:]}); a.code != 200 || a.User != "admin" || a.RecoveryLeft != nil {
		t.Fatalf("code: %+v", a)
	}
	if !b.signedIn() {
		t.Error("not signed in after the code")
	}
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": next}); a.code != 401 {
		t.Errorf("ticket works twice: %+v", a)
	}

	// a recovery code works once, also in capitals
	b, ticket = login()
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": strings.ToUpper(en.Codes[0])}); a.code != 200 || a.RecoveryLeft == nil || *a.RecoveryLeft != recoveryCount-1 {
		t.Fatalf("recovery code: %+v", a)
	}
	b, ticket = login()
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": en.Codes[0]}); a.code != 422 {
		t.Errorf("recovery code works twice: %+v", a)
	}

	// wrong codes: after totpTries the ticket is gone
	b, ticket = login()
	for i := 1; i <= totpTries; i++ {
		a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": "123456"})
		if want := map[bool]int{true: 401, false: 422}[i == totpTries]; a.code != want {
			t.Errorf("wrong code %d: %+v, want %d", i, a, want)
		}
	}
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": en.Codes[1]}); a.code != 401 {
		t.Errorf("ticket after too many codes: %+v", a)
	}
	e.s.limMu.Lock()
	clear(e.s.fails) // near the limit of the account by now; the limit is tested in TestTOTPLimit
	e.s.limMu.Unlock()

	// an expired ticket
	b, ticket = login()
	e.s.totp.now = func() time.Time { return time.Now().Add(totpTTL + time.Second) }
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": en.Codes[1]}); a.code != 401 || a.Error != totpExpired {
		t.Errorf("expired ticket: %+v", a)
	}
	e.s.totp.now = nil

	if a := admin.totp("GET", "/api/account/totp", nil); !a.Enabled || a.RecoveryLeft == nil || *a.RecoveryLeft != recoveryCount-1 {
		t.Errorf("state: %+v", a)
	}
	if a := admin.totp("GET", "/api/users", nil); len(a.Users) != 1 || !a.Users[0].TOTP {
		t.Errorf("users: %+v", a)
	}

	// new recovery codes replace the old ones
	rc := admin.totp("POST", "/api/account/totp/recovery", map[string]string{"password": testPassword})
	if rc.code != 200 || len(rc.Codes) != recoveryCount || rc.Codes[0] == en.Codes[0] {
		t.Fatalf("new recovery codes: %+v", rc)
	}
	b, ticket = login()
	if a := b.totp("POST", "/api/login/totp", map[string]string{"ticket": ticket, "code": en.Codes[2]}); a.code != 422 {
		t.Errorf("an old recovery code works: %+v", a)
	}

	// off: the password is enough again, the session stays
	if a := admin.totp("POST", "/api/account/totp/disable", map[string]string{"password": "falsch"}); a.code != 422 {
		t.Errorf("disable with a wrong password: %+v", a)
	}
	if a := admin.totp("POST", "/api/account/totp/disable", map[string]string{"password": testPassword}); a.code != 200 || a.Enabled {
		t.Fatalf("disable: %+v", a)
	}
	if !admin.signedIn() {
		t.Error("disabling ended the own session")
	}
	b = e.browser()
	if a := b.totp("POST", "/api/login", map[string]string{"username": "admin", "password": testPassword}); a.code != 200 || a.TOTP || a.User != "admin" {
		t.Errorf("login after disabling: %+v", a)
	}
	if a := admin.totp("POST", "/api/account/totp/recovery", map[string]string{"password": testPassword}); a.code != 409 {
		t.Errorf("recovery codes without TOTP: %+v", a)
	}

	// another administrator resets it: the sessions of that account end
	hash, _ := hashPassword(testPassword)
	id, err := e.c.St.CreateUser("chef", hash)
	if err != nil {
		t.Fatal(err)
	}
	chef := e.browser()
	if a := chef.totp("POST", "/api/login", map[string]string{"username": "chef", "password": testPassword}); a.code != 200 || !chef.signedIn() {
		t.Fatalf("chef login: %+v", a)
	}
	if err := e.c.St.SetTOTP(id, beg.Secret, 0, nil); err != nil {
		t.Fatal(err)
	}
	if a := admin.totp("DELETE", "/api/users/"+strconv.FormatInt(id, 10)+"/totp", nil); a.code != 200 {
		t.Fatalf("reset: %+v", a)
	}
	if u, _ := e.c.St.UserByID(id); u.TOTP != "" || chef.signedIn() {
		t.Errorf("after the reset: totp %q, chef signed in %v", u.TOTP, chef.signedIn())
	}
	if a := admin.totp("DELETE", "/api/users/1/totp", nil); a.code != 409 {
		t.Errorf("reset of the own account: %+v", a)
	}
}

// TestTOTPLimit: the codes of an account are limited from every address together.
func TestTOTPLimit(t *testing.T) {
	e := newPasskeyEnv(t)
	e.s.slowDown = 0
	u, _ := e.c.St.UserByName("admin")
	secret := newTOTPSecret()
	if err := e.c.St.SetTOTP(u.ID, secret, 0, nil); err != nil {
		t.Fatal(err)
	}
	// two wrong codes from each address: no address reaches its own limit
	wrong := 0
	for n := 1; wrong < maxFails; n++ {
		ip := "198.51.100." + strconv.Itoa(n)
		b := e.browser()
		a := b.totpFrom(ip, "POST", "/api/login", map[string]string{"username": "admin", "password": testPassword})
		for i := 0; i < 2 && wrong < maxFails; i++ {
			if r := b.totpFrom(ip, "POST", "/api/login/totp", map[string]string{"ticket": a.Ticket, "code": "123456"}); r.code != 422 {
				t.Fatalf("wrong code %d: %+v", wrong, r)
			}
			wrong++
		}
	}
	b := e.browser()
	a := b.totpFrom("203.0.113.9", "POST", "/api/login", map[string]string{"username": "admin", "password": testPassword})
	if a.code != 200 || a.Ticket == "" {
		t.Fatalf("the password from a new address: %+v", a)
	}
	key, _ := totpB32.DecodeString(secret)
	if r := b.totpFrom("203.0.113.9", "POST", "/api/login/totp", map[string]string{"ticket": a.Ticket, "code": totpCode(key, time.Now().Unix()/totpPeriod)}); r.code != http.StatusTooManyRequests {
		t.Errorf("right code after %d wrong ones: %+v", wrong, r)
	}
}

// TestTOTPWaits: a new set-up replaces the open one of the same account, sign-ins stay apart.
func TestTOTPWaits(t *testing.T) {
	var w totpWaits
	a := w.add(totpWait{userID: 1, secret: "A"})
	b := w.add(totpWait{userID: 1, secret: "B"})
	l := w.add(totpWait{userID: 1})
	if _, ok := w.get(a, true); ok {
		t.Error("the first set-up is still open")
	}
	if v, ok := w.get(b, true); !ok || v.secret != "B" {
		t.Error("the second set-up is gone")
	}
	if _, ok := w.get(l, true); ok {
		t.Error("a sign-in counts as a set-up")
	}
	if _, ok := w.get(b, false); ok {
		t.Error("a set-up counts as a sign-in")
	}
	if _, ok := w.get(l, false); !ok {
		t.Error("the sign-in is gone")
	}
}
