package api

import (
	"database/sql"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"pk95monitoring/internal/core"
	"pk95monitoring/web"
)

// TestSessionEnds: a sign-in ends without use, background requests do not count as use, and an
// ended one does not come back.
func TestSessionEnds(t *testing.T) {
	dir := t.TempDir()
	c := newTestCore(t, dir)
	os.WriteFile(SetupCodePath(dir), []byte("ABCD-EFGH\n"), 0o600)
	srv := httptest.NewServer(New(c, web.FS, Options{}))
	defer srv.Close()
	jar, _ := cookiejar.New(nil)
	ui := &client{t: t, base: srv.URL, hc: &http.Client{Jar: jar}}
	ui.must("POST", "/api/setup", map[string]string{"code": "abcd-efgh", "username": "admin", "password": "geheim-geheim"}, nil)

	db, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "test.db")+"?_pragma=busy_timeout(5000)")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	unused := func(d time.Duration) {
		t.Helper()
		if _, err := db.Exec("UPDATE sessions SET last_seen = ?", time.Now().Add(-d).Unix()); err != nil {
			t.Fatal(err)
		}
	}
	type session struct {
		User    string
		Session *struct {
			Left        int64
			Max         bool
			IdleMinutes int `json:"idle_minutes"`
		}
	}
	// get reads path like the page does, in the background or while the person uses it.
	get := func(path string, active bool) int {
		t.Helper()
		req, _ := http.NewRequest("GET", srv.URL+path, nil)
		if active {
			req.Header.Set("X-PK95-Active", "1")
		}
		resp, err := ui.hc.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	left := func() int64 {
		t.Helper()
		var s session // asked without the header: does not renew
		ui.must("GET", "/api/session", nil, &s)
		if s.User == "" || s.Session == nil {
			return 0
		}
		return s.Session.Left
	}

	var set struct{ Sessions core.SessionSettings }
	ui.must("GET", "/api/settings", nil, &set)
	if set.Sessions != (core.SessionSettings{IdleMinutes: 60, MaxHours: 12}) {
		t.Fatalf("defaults %+v", set.Sessions)
	}

	unused(50 * time.Minute)
	if code := get("/api/overview", false); code != 200 || left() > 601 {
		t.Errorf("background request: %d, %d s left", code, left())
	}
	if code := get("/api/overview", true); code != 200 || left() < 3590 {
		t.Errorf("request in use: %d, %d s left", code, left())
	}

	var fe struct{ Fields map[string]string }
	for _, bad := range []map[string]int{{"idle_minutes": 480, "max_hours": 8}, {"idle_minutes": 1}, {"idle_minutes": -1}, {"max_hours": -1}, {"max_hours": 10000}} {
		fe.Fields = nil
		if code := ui.do("PUT", "/api/settings", map[string]any{"sessions": bad}, &fe); code != 422 || len(fe.Fields) != 1 {
			t.Errorf("%v: %d %v", bad, code, fe.Fields)
		}
	}
	ui.must("PUT", "/api/settings", map[string]any{"sessions": map[string]int{"idle_minutes": 0, "max_hours": 0}}, nil)
	unused(30 * 24 * time.Hour)
	if left() < 399*24*3600 {
		t.Errorf("never: %d s left", left())
	}
	ui.must("PUT", "/api/settings", map[string]any{"sessions": map[string]int{"idle_minutes": 60, "max_hours": 12}}, nil)

	// the first click after a night
	unused(61 * time.Minute)
	if code := get("/api/session", true); code != 200 || left() != 0 {
		t.Errorf("ended session is back: %d, %d s left", code, left())
	}
	if code := get("/api/overview", true); code != 401 {
		t.Errorf("ended session: %d", code)
	}
	// lifting the limits afterwards does not revive it either
	s := c.Settings()
	s.Sessions = core.SessionSettings{}
	if errs, err := c.SaveSettings(s); len(errs) > 0 || err != nil {
		t.Fatal(errs, err)
	}
	if left() != 0 {
		t.Error("ended session is back with longer limits")
	}
}
