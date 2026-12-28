package api

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"pk95monitoring/internal/store"
)

// TestScreenAccess: the link of a screen opens its dashboards and nothing else.
func TestScreenAccess(t *testing.T) {
	e := rolesEnv(t)
	admin := e.loginAs(t, DemoUser, DemoPassword)
	boards, err := e.s.C.Boards()
	if err != nil || len(boards) == 0 {
		t.Fatalf("no dashboards: %v", err)
	}
	shown := boards[0]
	other := shown
	other.ID, other.Name = "", "Nicht auf dem Fernseher"
	other, errs, err := e.s.C.SaveBoard(other)
	if err != nil || len(errs) > 0 {
		t.Fatalf("%v %v", errs, err)
	}
	type reply struct {
		Screens []store.Screen `json:"screens"`
		Path    string         `json:"path"`
	}
	call := func(method, path, body string, code int) reply {
		t.Helper()
		w := e.as(admin, method, path, body)
		if w.Code != code {
			t.Fatalf("%s %s: %d %s", method, path, w.Code, w.Body)
		}
		var out reply
		json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	tv := func(method, path, token string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader("{}"))
		r.RemoteAddr = "192.0.2.77:4000"
		r.Header.Set("X-PK95", "1")
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		e.s.ServeHTTP(w, r)
		return w
	}
	call("POST", "/api/screens", `{"name":"","boards":[],"seconds":5,"theme":"x"}`, 422)
	call("POST", "/api/screens", `{"name":"TV","boards":["missing"],"seconds":30,"theme":"dark"}`, 422)
	body := fmt.Sprintf(`{"name":"Büro","boards":[%q],"seconds":30,"theme":"dark"}`, shown.ID)
	got := call("POST", "/api/screens", body, 200)
	tok, ok := strings.CutPrefix(got.Path, "/screen#")
	if !ok || len(tok) != 24 || len(got.Screens) != 1 {
		t.Fatalf("created: %+v", got)
	}
	if again := e.as(admin, "GET", "/api/screens", ""); strings.Contains(again.Body.String(), tok) {
		t.Error("the link is shown again")
	}
	id := got.Screens[0].ID
	e.s.Opt.Pinned, e.s.Opt.PubKeyPin = true, "cGlu"
	if w := e.as(admin, "POST", fmt.Sprintf("/api/screens/%d/link", id), `{}`); !strings.Contains(w.Body.String(), `"pin":"cGlu"`) {
		t.Errorf("pin of the self-signed certificate missing: %s", w.Body)
	} else {
		var out reply
		json.Unmarshal(w.Body.Bytes(), &out)
		tok = strings.TrimPrefix(out.Path, "/screen#")
	}

	w := tv("GET", "/api/screen", tok)
	if w.Code != 200 || !strings.Contains(w.Body.String(), shown.ID) || strings.Contains(w.Body.String(), other.ID) {
		t.Errorf("screen: %d %.200s", w.Code, w.Body)
	}
	var cfg screenOut
	json.Unmarshal(w.Body.Bytes(), &cfg)
	crit, warn := 0, 0
	active, _ := e.s.C.St.ActiveAlerts()
	for _, a := range active {
		if a.AckedBy == "" && a.Severity == "crit" {
			crit++
		} else if a.AckedBy == "" {
			warn++
		}
	}
	if cfg.Crit != crit || cfg.Warn != warn || crit+warn == 0 {
		t.Errorf("alerts %d/%d, want %d/%d", cfg.Crit, cfg.Warn, crit, warn)
	}
	if w := tv("GET", "/api/screen/boards/"+shown.ID, tok); w.Code != 200 || !strings.Contains(w.Body.String(), `"items"`) {
		t.Errorf("data: %d %.200s", w.Code, w.Body)
	}
	if w := tv("GET", "/api/screen/boards/"+other.ID, tok); w.Code != 404 {
		t.Errorf("a dashboard that was not chosen: %d", w.Code)
	}
	// the secret is no sign-in: no other route accepts it
	for _, rt := range e.s.routeList {
		if rt.access != "session" && rt.access != "token" && rt.access != "agent" && rt.access != "addon" {
			continue
		}
		method, path, _ := strings.Cut(rt.pattern, " ")
		if w := tv(method, strings.ReplaceAll(path, "{id}", "x1"), tok); w.Code != 401 && w.Code != 429 {
			t.Errorf("%s with the link of a screen: %d", rt.pattern, w.Code)
		}
	}
	// neither the session of an account nor nothing opens the screen
	if w := e.as(admin, "GET", "/api/screen", ""); w.Code != 401 {
		t.Errorf("screen with a session: %d", w.Code)
	}

	// a new link and deleting end the old one at once, a deleted dashboard disappears
	rot := call("POST", fmt.Sprintf("/api/screens/%d/link", id), `{}`, 200)
	tok2 := strings.TrimPrefix(rot.Path, "/screen#")
	if w := tv("GET", "/api/screen", tok); w.Code != 401 {
		t.Errorf("old link: %d", w.Code)
	}
	if err := e.s.C.DeleteBoard(shown.ID); err != nil {
		t.Fatal(err)
	}
	if w := tv("GET", "/api/screen", tok2); w.Code != 200 || !strings.Contains(w.Body.String(), `"boards":[]`) {
		t.Errorf("deleted dashboard: %d %.200s", w.Code, w.Body)
	}
	call("PUT", fmt.Sprintf("/api/screens/%d", id), fmt.Sprintf(`{"name":"Flur","boards":[%q],"seconds":60,"theme":"light"}`, other.ID), 200)
	if w := tv("GET", "/api/screen", tok2); !strings.Contains(w.Body.String(), other.ID) || !strings.Contains(w.Body.String(), `"theme":"light"`) {
		t.Errorf("changed screen: %.200s", w.Body)
	}
	call("DELETE", fmt.Sprintf("/api/screens/%d", id), "", 200)
	if w := tv("GET", "/api/screen", tok2); w.Code != 401 {
		t.Errorf("deleted screen: %d", w.Code)
	}
	call("DELETE", fmt.Sprintf("/api/screens/%d", id), "", 404)
}
