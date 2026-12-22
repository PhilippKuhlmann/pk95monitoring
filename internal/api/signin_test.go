package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
	"pk95monitoring/web"
)

func signInServer(t *testing.T, opt Options) (*Server, *core.Core) {
	t.Helper()
	c := newTestCore(t, t.TempDir())
	s := New(c, web.FS, opt)
	s.slowDown = 0
	return s, c
}

// from sends a request of the web UI from an address.
func from(s *Server, ip, method, path, body string, hdr map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.RemoteAddr = ip + ":999"
	r.Header.Set("X-PK95", "1")
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func loginFrom(s *Server, ip, name, pw string) *httptest.ResponseRecorder {
	return from(s, ip, "POST", "/api/login", fmt.Sprintf(`{"username":%q,"password":%q}`, name, pw), nil)
}

func cookieOf(w *httptest.ResponseRecorder) map[string]string {
	return map[string]string{"Cookie": cookieName + "=" + w.Result().Cookies()[0].Value}
}

// signIn creates the account "admin" and returns its session.
func signIn(t *testing.T, s *Server) map[string]string {
	t.Helper()
	h, _ := hashPassword(testPassword)
	if _, err := s.C.St.CreateUser("admin", h); err != nil {
		t.Fatal(err)
	}
	w := loginFrom(s, "192.0.2.1", "admin", testPassword)
	if w.Code != http.StatusOK {
		t.Fatalf("login: %d %s", w.Code, w.Body)
	}
	return cookieOf(w)
}

func eventsWith(t *testing.T, c *core.Core, title string) []store.Event {
	t.Helper()
	list, err := c.St.Events(t.Context(), "", 0, 5000)
	if err != nil {
		t.Fatal(err)
	}
	return slices.DeleteFunc(list, func(e store.Event) bool { return !strings.Contains(e.Title, title) })
}

const newPassword = "ein-anderes-passwort"

func changeBody(old string) string {
	return fmt.Sprintf(`{"old":%q,"new":%q}`, old, newPassword)
}

// Somebody who knows the old password and signs in all the time keeps no session when the owner
// changes it.
func TestPasswordChangeEndsRacingLogins(t *testing.T) {
	old := hashIter
	hashIter = 300_000 // checking has to take a while, as in reality
	defer func() { hashIter = old }()
	s, _ := signInServer(t, Options{})
	auth := signIn(t, s)
	stop := make(chan struct{})
	var mu sync.Mutex
	var wg sync.WaitGroup
	var got []map[string]string
	for i := range 3 {
		wg.Go(func() {
			for {
				select {
				case <-stop:
					return
				default:
				}
				if w := loginFrom(s, fmt.Sprintf("198.51.100.%d", i), "admin", testPassword); w.Code == http.StatusOK {
					mu.Lock()
					got = append(got, cookieOf(w))
					mu.Unlock()
				}
			}
		})
	}
	time.Sleep(300 * time.Millisecond)
	w := from(s, "192.0.2.1", "POST", "/api/account/password", changeBody(testPassword), auth)
	time.Sleep(700 * time.Millisecond)
	close(stop)
	wg.Wait()
	if w.Code != http.StatusOK || len(got) == 0 {
		t.Fatalf("change: %d %s, %d sign-ins before", w.Code, w.Body, len(got))
	}
	for _, c := range got {
		if w := from(s, "198.51.100.1", "GET", "/api/overview", "", c); w.Code != http.StatusUnauthorized {
			t.Fatalf("a session of the old password is still valid: %d", w.Code)
		}
	}
	if w := from(s, "192.0.2.1", "GET", "/api/overview", "", auth); w.Code != http.StatusOK {
		t.Errorf("own session: %d", w.Code)
	}
}

// A sign-in that waits for its second factor ends when the password is changed or reset meanwhile.
func TestPasswordChangeEndsTOTPWait(t *testing.T) {
	s, c := signInServer(t, Options{})
	auth := signIn(t, s)
	u, _ := c.St.UserByName("admin")
	secret := newTOTPSecret()
	if err := c.St.SetTOTP(u.ID, secret, 0, nil); err != nil {
		t.Fatal(err)
	}
	key, _ := totpB32.DecodeString(secret)
	finish := func(change func()) int {
		t.Helper()
		var a struct{ Ticket string }
		w := loginFrom(s, "198.51.100.7", "admin", testPassword)
		if _ = json.Unmarshal(w.Body.Bytes(), &a); a.Ticket == "" {
			t.Fatalf("login: %d %s", w.Code, w.Body)
		}
		change()
		return from(s, "198.51.100.7", "POST", "/api/login/totp",
			fmt.Sprintf(`{"ticket":%q,"code":%q}`, a.Ticket, totpCode(key, time.Now().Unix()/totpPeriod)), nil).Code
	}
	code := finish(func() {
		if w := from(s, "192.0.2.1", "POST", "/api/account/password", changeBody(testPassword), auth); w.Code != http.StatusOK {
			t.Fatalf("change: %d %s", w.Code, w.Body)
		}
	})
	if code != http.StatusUnauthorized {
		t.Errorf("signed in with the old password: %d", code)
	}
	h, _ := hashPassword(testPassword)
	if err := c.St.SetPassword(u.ID, "", h, ""); err != nil {
		t.Fatal(err)
	}
	if code := finish(func() {}); code != http.StatusOK {
		t.Errorf("without a change: %d", code)
	}
}

// Failed sign-ins of strangers do not keep the owner, who is signed in, from changing the password.
func TestOwnLimiterKey(t *testing.T) {
	s, c := signInServer(t, Options{})
	auth := signIn(t, s)
	for range maxFails {
		s.failed(acctKey("admin"))
		s.failed("192.0.2.1")
	}
	if w := loginFrom(s, "192.0.2.1", "admin", testPassword); w.Code != http.StatusTooManyRequests {
		t.Errorf("login from a blocked address: %d", w.Code)
	}
	if w := from(s, "192.0.2.1", "POST", "/api/account/totp/begin", `{"password":"`+testPassword+`"}`, auth); w.Code != http.StatusOK {
		t.Errorf("two-factor set-up: %d %s", w.Code, w.Body)
	}
	if w := from(s, "192.0.2.1", "POST", "/api/account/password", changeBody(testPassword), auth); w.Code != http.StatusOK {
		t.Errorf("password change: %d %s", w.Code, w.Body)
	}
	if ev := eventsWith(t, c, "hat das Passwort geändert"); len(ev) != 1 || !strings.Contains(ev[0].Body, "192.0.2.1") || strings.Contains(ev[0].Body, newPassword) {
		t.Errorf("events = %+v", ev)
	}
	// guessing with a session is limited all the same
	codes := map[int]int{}
	for range maxFails + 2 {
		codes[from(s, "192.0.2.1", "POST", "/api/account/password", changeBody("wrong"), auth).Code]++
	}
	if codes[http.StatusUnprocessableEntity] != maxFails || codes[http.StatusTooManyRequests] != 2 {
		t.Errorf("guessing: %v", codes)
	}
}

// One event per address and hour, without what was typed.
func TestFailedLoginEvent(t *testing.T) {
	s, c := signInServer(t, Options{})
	signIn(t, s)
	loginFrom(s, "198.51.100.7", "admin", "secret-typo")
	loginFrom(s, "198.51.100.7", "admin", "secret-typo")
	loginFrom(s, "198.51.100.8", "secret-as-name", "x")
	ev := eventsWith(t, c, "Anmeldung fehlgeschlagen")
	bodies := ""
	for _, e := range ev {
		bodies += e.Body + "\n"
	}
	if len(ev) != 2 || !strings.Contains(bodies, "198.51.100.7, Konto „admin“") || !strings.Contains(bodies, "198.51.100.8, unbekannter Benutzername") || strings.Contains(bodies, "secret") {
		t.Errorf("events = %+v", ev)
	}
	d, dc := signInServer(t, Options{PublicDemo: true})
	loginFrom(d, "198.51.100.7", "demo", "wrong")
	if ev := eventsWith(t, dc, "Anmeldung fehlgeschlagen"); len(ev) != 0 {
		t.Errorf("the public demo shows addresses of visitors: %+v", ev)
	}
}

// A wrong code after the right password means that somebody knows the password: the event comes
// also when the address failed before.
func TestWrongCodeEvent(t *testing.T) {
	s, c := signInServer(t, Options{})
	signIn(t, s)
	u, _ := c.St.UserByName("admin")
	if err := c.St.SetTOTP(u.ID, newTOTPSecret(), 0, nil); err != nil {
		t.Fatal(err)
	}
	loginFrom(s, "198.51.100.7", "admin", "wrong")
	for range 2 {
		var a struct{ Ticket string }
		_ = json.Unmarshal(loginFrom(s, "198.51.100.7", "admin", testPassword).Body.Bytes(), &a)
		if w := from(s, "198.51.100.7", "POST", "/api/login/totp", fmt.Sprintf(`{"ticket":%q,"code":"abcdef"}`, a.Ticket), nil); w.Code == http.StatusOK {
			t.Fatal("signed in with a wrong code")
		}
	}
	ev := eventsWith(t, c, "Anmeldung fehlgeschlagen")
	known := slices.DeleteFunc(slices.Clone(ev), func(e store.Event) bool { return !strings.Contains(e.Body, "Passwort richtig") })
	if len(ev) != 2 || len(known) != 1 {
		t.Errorf("events = %+v", ev)
	}
}

func TestRegisterLimit(t *testing.T) {
	s, c := signInServer(t, Options{})
	reg := func(ip, agent, token string) (int, string) {
		w := from(s, ip, "POST", "/agent/v1/register", fmt.Sprintf(`{"key":%q,"agent_id":%q,"hostname":%q,"token":%q}`, c.EnrollKey(), agent, agent, token), nil)
		var r model.AgentRegistered
		_ = json.Unmarshal(w.Body.Bytes(), &r)
		return w.Code, r.Token
	}
	_, tok := reg("192.0.2.1", "m", "")
	for i := 2; i <= regPerAgent; i++ {
		code, next := reg("192.0.2.1", "m", tok)
		if code != http.StatusOK {
			t.Fatalf("registration %d: %d", i, code)
		}
		tok = next
	}
	if code, _ := reg("192.0.2.2", "m", tok); code != http.StatusTooManyRequests {
		t.Errorf("same machine over the limit: %d", code)
	}
	for i := range 3 { // refused ones do not use up the limit
		if code, _ := reg("192.0.2.9", "n", ""); (code == http.StatusOK) != (i == 0) {
			t.Fatalf("known machine without its token: %d", code)
		}
	}
	// a rollout behind one address fits in, a flood does not
	for range regPerIP {
		s.regs.take(time.Now(), quotaKey{"ip:198.51.100.7", regPerIP})
	}
	if code, _ := reg("198.51.100.7", "x", ""); code != http.StatusTooManyRequests {
		t.Errorf("over the limit of the address: %d", code)
	}
	if code, _ := reg("198.51.100.8", "other", ""); code != http.StatusOK {
		t.Errorf("another address: %d", code)
	}
}

func TestQuota(t *testing.T) {
	q := quota{window: time.Hour, total: 3}
	now := time.Now()
	take := func(at time.Time, key string) bool { _, ok := q.take(at, quotaKey{key, 2}); return ok }
	undo, ok := q.take(now, quotaKey{"a", 2})
	if !ok || !take(now, "a") || take(now, "a") {
		t.Fatal("limit per key")
	}
	undo()
	if !take(now, "a") || !take(now, "b") || take(now, "c") {
		t.Error("undo or total")
	}
	if !take(now.Add(time.Hour), "a") || len(q.used) != 1 {
		t.Error("window")
	}
}

// A database that does not answer is no wrong password or token: the page would sign out (or offer
// the setup), a program would give up its token.
func TestDatabaseErrorIsNo401(t *testing.T) {
	s, c := signInServer(t, Options{})
	auth := signIn(t, s)
	c.St.Close()
	for _, r := range []struct {
		method, path string
		hdr          map[string]string
	}{
		{"GET", "/api/overview", auth}, {"GET", "/api/session", auth}, {"GET", "/api/session", nil}, {"POST", "/api/login", nil},
		{"GET", "/api/v1/summary", map[string]string{"Authorization": "Bearer " + store.APITokenPrefix + "x"}},
	} {
		if w := from(s, "192.0.2.9", r.method, r.path, "{}", r.hdr); w.Code != http.StatusServiceUnavailable {
			t.Errorf("%s: %d %s", r.path, w.Code, w.Body)
		}
	}
}

// Everybody knows the password of the demo: signing in is cheap and limited per address.
func TestDemoLoginQuota(t *testing.T) {
	s, c := signInServer(t, Options{PublicDemo: true})
	if err := AddDemoUser(c.St); err != nil {
		t.Fatal(err)
	}
	if u, _ := c.St.UserByName(DemoUser); !strings.HasPrefix(u.Hash, hashScheme+"$1000$") {
		t.Error("expensive hash for a public password")
	}
	for i := range demoLoginMax {
		if w := loginFrom(s, "198.51.100.7", DemoUser, DemoPassword); w.Code != http.StatusOK {
			t.Fatalf("login %d: %d", i+1, w.Code)
		}
	}
	if w := loginFrom(s, "198.51.100.7", DemoUser, DemoPassword); w.Code != http.StatusTooManyRequests {
		t.Errorf("over the limit: %d", w.Code)
	}
	if w := loginFrom(s, "198.51.100.8", DemoUser, DemoPassword); w.Code != http.StatusOK {
		t.Errorf("another visitor: %d", w.Code)
	}
}
