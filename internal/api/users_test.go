package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pk95monitoring/internal/fake/fakegraph"
	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/fake/fakeredfish"
	"pk95monitoring/internal/store"
)

// TestRouteRoles: every route of the web UI refuses the roles below the one it needs, and needs
// an administrator unless routeRole says otherwise.
func TestRouteRoles(t *testing.T) {
	s := testServer()
	s.routes()
	// The refused calls go through the server as it is. The handlers need a core, which the test
	// server has not: whether a role gets through is asked with another handler behind auth.
	do := func(h http.Handler, pattern, role string) int {
		method, path, _ := strings.Cut(pattern, " ")
		r := httptest.NewRequest(method, strings.ReplaceAll(path, "{id}", "x1"), strings.NewReader("{}"))
		r.Header.Set("X-PK95", "1")
		r.AddCookie(&http.Cookie{Name: cookieName, Value: role})
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	known, n := map[string]bool{}, map[string]int{}
	const added = "GET /api/brand-new" // a route nobody thought of in routeRole
	s.mux.Handle(added, s.auth(added, func(w http.ResponseWriter, r *http.Request) { ok(w) }))
	list := []string{added}
	for _, rt := range s.routeList {
		if rt.access == "session" {
			list = append(list, rt.pattern)
			known[rt.pattern] = true
		}
	}
	for _, p := range list {
		need := routeRole[p]
		if need == "" {
			need = store.RoleAdmin
		}
		for role, rank := range roleRank {
			if rank < roleRank[need] {
				n[role]++
				if code := do(s, p, role); code != http.StatusForbidden {
					t.Errorf("%s as %s: %d, needs %s", p, role, code, need)
				}
			} else if code := do(s.auth(p, func(w http.ResponseWriter, r *http.Request) { ok(w) }), p, role); code != http.StatusOK {
				t.Errorf("%s as %s: %d", p, role, code)
			}
		}
		method, path, _ := strings.Cut(p, " ")
		own := strings.HasPrefix(path, "/api/passkeys") || strings.HasPrefix(path, "/api/account/") // the own account
		if need == store.RoleViewer && method != "GET" && !own {
			t.Errorf("%s changes something but is open to viewers", p)
		}
	}
	if n[store.RoleViewer] < 70 || n[store.RoleOperator] < 60 || n[store.RoleAdmin] != 0 {
		t.Errorf("refused: %v", n)
	}
	for p := range routeRole {
		if !known[p] {
			t.Errorf("routeRole lists the unknown route %q", p)
		}
	}
	if allowed(store.User{}, "GET /api/overview") || allowed(store.User{Role: "other"}, "GET /api/overview") {
		t.Error("an unknown role may read")
	}
}

// rolesEnv is the demo data behind a server that is not locked as the public demo.
func rolesEnv(t *testing.T) *demoEnv {
	e := newDemo(t)
	e.s = New(e.s.C, e.s.Web, Options{})
	e.s.slowDown = 0
	return e
}

const testPass = "a-long-password"

func (e *demoEnv) loginAs(t *testing.T, name, pass string) string {
	t.Helper()
	e.sess = ""
	w := e.do("POST", "/api/login", fmt.Sprintf(`{"username":%q,"password":%q}`, name, pass), "")
	if w.Code != 200 || len(w.Result().Cookies()) != 1 {
		t.Fatalf("login %s: %d %s", name, w.Code, w.Body)
	}
	return w.Result().Cookies()[0].Value
}

func (e *demoEnv) as(sess, method, path, body string) *httptest.ResponseRecorder {
	e.sess = sess
	return e.do(method, path, body, "")
}

// TestViewerReads: the pages of a viewer get their data, without secrets and without how the
// devices are reached.
func TestViewerReads(t *testing.T) {
	e := rolesEnv(t)
	hash, _ := hashPassword(testPass)
	e.s.C.St.CreateUserRole("leser", hash, store.RoleViewer)
	sess := e.loginAs(t, "leser", testPass)
	secrets := []string{e.s.C.EnrollKey(), fakegraph.Secret, fakepbs.Secret, fakeredfish.Password, "has_secret", "has_password",
		"token_id", "smtp_host", "public_url", "client_id"}
	for _, p := range e.s.C.StatusPages() {
		secrets = append(secrets, p.Token)
	}
	devices := e.s.C.Devices()
	paths := []string{}
	for _, d := range devices {
		paths = append(paths, "/api/devices/"+d.ID)
	}
	for p, role := range routeRole {
		method, path := demoPath(e.s, p)
		if method != "GET" || role != store.RoleViewer || p == "GET /api/devices/{id}/series" || p == "GET /api/devices/{id}/metrics" {
			continue
		}
		paths = append(paths, path)
	}
	if len(paths) < 25 {
		t.Fatalf("only %d paths", len(paths))
	}
	for _, p := range paths {
		w := e.as(sess, "GET", p, "")
		if w.Code != 200 {
			t.Errorf("%s: %d %s", p, w.Code, w.Body)
		}
		for _, x := range secrets {
			if len(x) > 4 && strings.Contains(w.Body.String(), x) {
				t.Errorf("%s shows %q to a viewer", p, x)
			}
		}
	}
	var set map[string]any
	json.Unmarshal(e.as(sess, "GET", "/api/settings", "").Body.Bytes(), &set)
	if len(set) != 5 || set["defaults"] == nil || set["updates"] == nil || set["central_thresholds"] == nil {
		t.Errorf("settings for a viewer: %v", set)
	}
	if w := e.as(sess, "GET", "/api/session", ""); !strings.Contains(w.Body.String(), `"role":"viewer"`) {
		t.Errorf("session: %s", w.Body)
	}
}

// TestUsersAPI: accounts are created, changed and deleted, changed ones are signed out.
func TestUsersAPI(t *testing.T) {
	e := rolesEnv(t)
	admin := e.loginAs(t, DemoUser, DemoPassword)
	want := func(w *httptest.ResponseRecorder, code int, text string) {
		t.Helper()
		if w.Code != code || !strings.Contains(w.Body.String(), text) {
			t.Errorf("%d %s, want %d %q", w.Code, w.Body, code, text)
		}
	}
	add := func(name, role string) int64 {
		t.Helper()
		want(e.as(admin, "POST", "/api/users", fmt.Sprintf(`{"username":%q,"password":%q,"role":%q}`, name, testPass, role)), 200, name)
		u, err := e.s.C.St.UserByName(name)
		if err != nil || u.Role != role {
			t.Fatalf("%s: %+v %v", name, u, err)
		}
		return u.ID
	}
	path := func(id int64, rest string) string { return fmt.Sprintf("/api/users/%d%s", id, rest) }

	id := add("m.muster", store.RoleOperator)
	want(e.as(admin, "POST", "/api/users", `{"username":"M.Muster","password":"`+testPass+`","role":"viewer"}`), 422, "gibt es schon")
	want(e.as(admin, "POST", "/api/users", `{"username":"a b","password":"short","role":"root"}`), 422, "Rolle wählen")

	// an operator works with alerts and maintenance, but not with settings and accounts
	op := e.loginAs(t, "m.muster", testPass)
	want(e.as(op, "POST", "/api/maintenance", `{}`), 422, "")
	want(e.as(op, "GET", "/api/users", ""), 403, "Administrator")
	want(e.as(op, "PUT", path(id, ""), `{"role":"admin"}`), 403, "Administrator")
	want(e.as(op, "POST", "/api/alerts/1/ack", `{"note":"x"}`), 200, "")

	// the same role again keeps the session, another one ends it
	want(e.as(admin, "PUT", path(id, ""), `{"role":"operator"}`), 200, "")
	want(e.as(op, "GET", "/api/overview", ""), 200, "")
	want(e.as(admin, "PUT", path(id, ""), `{"role":"viewer"}`), 200, `"viewer"`)
	want(e.as(op, "GET", "/api/overview", ""), 401, "")
	op = e.loginAs(t, "m.muster", testPass)
	want(e.as(op, "POST", "/api/maintenance", `{}`), 403, "Bediener")

	// own password: every role; the other session of the account ends
	other := e.loginAs(t, "m.muster", testPass)
	want(e.as(op, "POST", "/api/account/password", `{"old":"`+testPass+`","new":"another-password"}`), 200, "")
	want(e.as(other, "GET", "/api/overview", ""), 401, "")
	want(e.as(op, "GET", "/api/overview", ""), 200, "")

	// reset by an administrator
	want(e.as(admin, "POST", path(id, "/password"), `{"password":"short"}`), 422, "password")
	want(e.as(admin, "POST", path(id, "/password"), `{"password":"`+testPass+`"}`), 200, "")
	want(e.as(op, "GET", "/api/overview", ""), 401, "")
	op = e.loginAs(t, "m.muster", testPass)
	want(e.as(admin, "DELETE", path(id, "/passkeys"), ""), 200, "")
	want(e.as(op, "GET", "/api/overview", ""), 401, "")

	// the own account only through another administrator
	me, _ := e.s.C.St.UserByName(DemoUser)
	for _, c := range [][3]string{{"PUT", path(me.ID, ""), `{"role":"viewer"}`}, {"DELETE", path(me.ID, ""), ""}, {"POST", path(me.ID, "/password"), `{"password":"` + testPass + `"}`}} {
		want(e.as(admin, c[0], c[1], c[2]), 409, "eigenes Konto")
	}
	chef := add("chef", store.RoleAdmin)
	second := e.loginAs(t, "chef", testPass)
	want(e.as(second, "DELETE", path(me.ID, ""), ""), 200, "")
	want(e.as(admin, "GET", "/api/overview", ""), 401, "")

	want(e.as(second, "DELETE", path(id, ""), ""), 200, "")
	want(e.as(second, "DELETE", path(id, ""), ""), 404, "")
	want(e.as(second, "DELETE", path(chef, ""), ""), 409, "eigenes Konto")
	want(e.as(second, "GET", "/api/events", ""), 200, "Benutzer „m.muster“ gelöscht")
	want(e.as(second, "GET", "/api/events", ""), 200, "Geändert von chef")
}
