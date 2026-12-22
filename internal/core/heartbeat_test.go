package core

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"pk95monitoring/internal/store"
)

func heartbeatEvents(t *testing.T, e *env) []store.Event {
	t.Helper()
	evs, err := e.st.Events(context.Background(), "", 0, 50)
	if err != nil {
		t.Fatal(err)
	}
	var out []store.Event
	for _, ev := range evs {
		if ev.Source == "Lebenszeichen" {
			out = append(out, ev)
		}
	}
	return out
}

func TestHeartbeat(t *testing.T) {
	var calls, code atomic.Int64
	code.Store(200)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/push/geheim" {
			t.Errorf("%s %s", r.Method, r.URL)
		}
		calls.Add(1)
		w.WriteHeader(int(code.Load()))
	}))
	defer srv.Close()
	e := newEnv(t, Options{})
	tick := func(after time.Duration, want int64) {
		t.Helper()
		calls.Store(0)
		e.clk.Add(after)
		e.c.scheduleAt.Store(e.c.Now().Unix())
		e.c.heartbeatTick(context.Background())
		e.c.running.Wait()
		if got := calls.Load(); got != want {
			t.Errorf("after %v: %d calls, want %d", after, got, want)
		}
	}
	tick(time.Hour, 0) // off by default

	s := e.c.Settings()
	s.Heartbeat = HeartbeatSettings{Enabled: true, URL: "ftp://x", Interval: 61}
	if errs, err := e.c.SaveSettings(s); err != nil || errs["heartbeat.url"] == "" || errs["heartbeat.interval"] == "" {
		t.Fatalf("validation: %v %v", errs, err)
	}
	s.Heartbeat = HeartbeatSettings{Enabled: true, URL: " " + srv.URL + "/api/push/geheim ", Interval: 5}
	if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	tick(0, 1) // at once after a change
	if hb := e.c.Heartbeat(); hb.LastOK != e.c.Now().Unix() || hb.Error != "" {
		t.Errorf("status %+v", hb)
	}
	tick(4*time.Minute, 0)
	tick(time.Minute, 1)

	// one lost call is retried and no event, a second one is – once, without the token
	code.Store(500)
	tick(5*time.Minute, 1)
	if evs := heartbeatEvents(t, e); len(evs) != 0 {
		t.Errorf("event after one call: %+v", evs)
	}
	tick(30*time.Second, 1)
	tick(30*time.Second, 1)
	evs := heartbeatEvents(t, e)
	if len(evs) != 1 || evs[0].Severity != "warning" || strings.Contains(evs[0].Body, "geheim") || !strings.Contains(evs[0].Body, "HTTP 500") {
		t.Errorf("events: %+v", evs)
	}
	if hb := e.c.Heartbeat(); hb.Error == "" || hb.LastOK == 0 {
		t.Errorf("status %+v", hb)
	}
	code.Store(204)
	tick(30*time.Second, 1)
	if evs := heartbeatEvents(t, e); len(evs) != 2 || evs[0].Severity != "info" {
		t.Errorf("events: %+v", evs)
	}
}

// The outside service has to raise the alarm when the monitoring only looks alive.
func TestHeartbeatStops(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { calls.Add(1) }))
	defer srv.Close()
	e := newEnv(t, Options{})
	s := e.c.Settings()
	s.Heartbeat = HeartbeatSettings{Enabled: true, URL: srv.URL, Interval: 1}
	if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	e.c.scheduleAt.Store(e.c.Now().Add(-10 * time.Minute).Unix())
	e.c.heartbeatTick(context.Background())
	e.c.running.Wait()
	if calls.Load() != 0 || !strings.Contains(e.c.Heartbeat().Error, "still") {
		t.Errorf("scheduler dead: %d calls, %+v", calls.Load(), e.c.Heartbeat())
	}
	e.c.scheduleAt.Store(e.c.Now().Unix())
	e.st.Close()
	e.clk.Add(2 * time.Minute)
	e.c.scheduleAt.Store(e.c.Now().Unix())
	e.c.heartbeatTick(context.Background())
	e.c.running.Wait()
	if calls.Load() != 0 || !strings.Contains(e.c.Heartbeat().Error, "Datenbank") {
		t.Errorf("database gone: %d calls, %+v", calls.Load(), e.c.Heartbeat())
	}
}

// The token in the address stays with its server, and only its own answer counts.
func TestHeartbeatRedirect(t *testing.T) {
	var leaked atomic.Value
	other := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		leaked.Store("called, referrer " + r.Referer())
	}))
	defer other.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/away/geheim":
			http.Redirect(w, r, other.URL+"/login?next=geheim", http.StatusFound)
		case "/same/geheim":
			http.Redirect(w, r, "/ok", http.StatusMovedPermanently)
		case "/loop/geheim":
			http.Redirect(w, r, "/loop/geheim", http.StatusFound)
		}
	}))
	defer srv.Close()
	if err := sendHeartbeat(context.Background(), srv.URL+"/same/geheim", "test"); err != nil {
		t.Errorf("same server: %v", err)
	}
	for _, p := range []string{"/away/geheim", "/loop/geheim"} {
		err := sendHeartbeat(context.Background(), srv.URL+p, "test")
		if err == nil || strings.Contains(err.Error(), "geheim") || strings.Contains(err.Error(), "login") || !strings.Contains(err.Error(), "leitet weiter auf http://127.0.0.1:") {
			t.Errorf("%s: %v", p, err)
		}
	}
	if l := leaked.Load(); l != nil {
		t.Errorf("other server %v", l)
	}
	for _, c := range []struct {
		from, to string
		follow   bool
	}{
		{"http://up.example/x", "https://up.example/x", true},
		{"http://up.example:8080/x", "https://up.example/x", true},
		{"https://up.example/x", "http://up.example/x", false},
		{"https://up.example/x", "https://up.example:8443/x", false},
		{"https://up.example/x", "https://login.example/x", false},
	} {
		from, _ := http.NewRequest("GET", c.from, nil)
		to, _ := http.NewRequest("GET", c.to, nil)
		if got := heartbeatRedirect(to, []*http.Request{from}) == nil; got != c.follow {
			t.Errorf("%s to %s: followed %v", c.from, c.to, got)
		}
	}
}
