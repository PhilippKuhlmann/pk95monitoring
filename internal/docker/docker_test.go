package docker

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakedocker"
	"pk95monitoring/internal/model"
)

func demoContainers(now time.Time) []fakedocker.Container {
	return []fakedocker.Container{
		{ID: "a1b2c3d4e5f60001", Name: "nextcloud-app-1", Image: "nextcloud:30-apache", State: "running", Health: "healthy",
			Policy: "unless-stopped", Project: "nextcloud", Started: now.Add(-72 * time.Hour), PublicPort: 8080, PrivatePort: 80,
			CPUPct: 12.5, MemUsed: 512 << 20, NetRate: 6000},
		{ID: "a1b2c3d4e5f60002", Name: "nextcloud-db-1", Image: "mariadb:11", State: "running", Health: "unhealthy",
			HealthOut: "mysqladmin: connect to server failed", Failing: 4, Policy: "unless-stopped", Project: "nextcloud",
			Started: now.Add(-72 * time.Hour), CPUPct: 3, MemUsed: 300 << 20, MemLimit: 1 << 30},
		{ID: "a1b2c3d4e5f60003", Name: "traefik", Image: "traefik:v3.2", State: "exited", ExitCode: 1, Policy: "always",
			Finished: now.Add(-20 * time.Minute)},
		{ID: "a1b2c3d4e5f60004", Name: "backup-once", Image: "alpine", State: "exited", ExitCode: 0, Policy: "no",
			Finished: now.Add(-50 * time.Hour)},
		{ID: "a1b2c3d4e5f60005", Name: "worker", Image: "app/worker:2", State: "restarting", ExitCode: 137, Policy: "always", Restarts: 4,
			Finished: now.Add(-1 * time.Minute)},
	}
}

func client(s *fakedocker.Server) *Client { return &Client{HTTP: s.Client(), Base: s.URL} }

func byKey(cs []model.Check) map[string]model.Check {
	m := map[string]model.Check{}
	for _, c := range cs {
		m[c.Key] = c
	}
	return m
}

func metric(c model.Check, name string) (float64, bool) {
	for _, m := range c.Metrics {
		if m.Name == name {
			return m.Value, true
		}
	}
	return 0, false
}

func TestQueryAndChecks(t *testing.T) {
	now := time.Now()
	srv := fakedocker.New()
	defer srv.Close()
	srv.Set(demoContainers(now)...)

	r, err := client(srv).Query(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !r.Available || r.Engine != "Docker" || r.Version != "27.3.1" || r.Images != 9 || len(r.Cts) != 5 {
		t.Fatalf("report = %+v", r)
	}
	if srv.Calls("/containers/a1b2c3d4e5f60003/stats") != 0 {
		t.Error("stats were read for a stopped container")
	}
	var app Container
	for _, c := range r.Cts {
		if c.Name == "nextcloud-app-1" {
			app = c
		}
	}
	if app.Project != "nextcloud" || app.Policy != "unless-stopped" || app.Health != "healthy" || app.Ports != "8080→80/tcp" ||
		!app.HasStats || app.CPU != 12.5 || app.MemUsed != 512<<20 || app.MemLimit != fakedocker.MemTotal {
		t.Fatalf("app = %+v", app)
	}

	cs := byKey(Checks(r, nil, now))
	host := cs[KeyHost]
	if host.State != model.StateOK || host.Message != "Docker 27.3.1 · 2 von 5 Containern laufen" {
		t.Errorf("host = %+v", host)
	}
	want := map[string]string{
		"docker:ct:nextcloud-app-1": model.StateOK,
		"docker:ct:nextcloud-db-1":  model.StateCrit,
		"docker:ct:traefik":         model.StateCrit,
		"docker:ct:backup-once":     model.StateOK,
		"docker:ct:worker":          model.StateCrit,
	}
	for k, st := range want {
		if cs[k].State != st {
			t.Errorf("%s: state %s, want %s (%s)", k, cs[k].State, st, cs[k].Message)
		}
	}
	if m := cs["docker:ct:nextcloud-app-1"].Message; m != "läuft seit 3 Tagen (gesund) · CPU 12 % · RAM 512 MiB" {
		t.Errorf("app message %q", m)
	}
	if m := cs["docker:ct:nextcloud-db-1"].Message; !strings.HasPrefix(m, "Healthcheck schlägt fehl (4× in Folge): mysqladmin: connect to server failed · läuft") {
		t.Errorf("db message %q", m)
	}
	if v, _ := metric(cs["docker:ct:nextcloud-db-1"], "guest.mem"); v < 29 || v > 30 {
		t.Errorf("db guest.mem = %v (300 MiB of 1 GiB)", v)
	}
	if m := cs["docker:ct:traefik"].Message; m != "läuft nicht – beendet mit Code 1 vor 20 Min." {
		t.Errorf("traefik message %q", m)
	}
	if m := cs["docker:ct:backup-once"].Message; m != "beendet mit Code 0 vor 2 Tagen" {
		t.Errorf("backup message %q", m)
	}
	if f := cs["docker:ct:nextcloud-app-1"].Facts; f["Compose-Projekt"] != "nextcloud" || f["Neustart-Richtlinie"] != "außer manuell gestoppt" || f["Image"] != "nextcloud:30-apache" {
		t.Errorf("facts %v", f)
	}
}

func TestTrackerRestartsAndRates(t *testing.T) {
	now := time.Now()
	srv := fakedocker.New()
	defer srv.Close()
	srv.Set(demoContainers(now)...)
	cl := client(srv)
	var tr Tracker

	r1, err := cl.Query(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	tr.Update(&r1, now)
	srv.Update("worker", func(c *fakedocker.Container) { c.Restarts = 7; c.State = "running"; c.Started = now })
	r2, _ := cl.Query(context.Background())
	tr.Update(&r2, now.Add(time.Minute))
	cs := byKey(Checks(r2, nil, now.Add(time.Minute)))
	w := cs["docker:ct:worker"]
	if v, _ := metric(w, "docker.restarts"); v != 3 {
		t.Errorf("worker restarts in the last hour = %v, want 3", v)
	}
	if !strings.Contains(w.Message, "3× neu gestartet in der letzten Stunde") {
		t.Errorf("worker message %q", w.Message)
	}
	app := cs["docker:ct:nextcloud-app-1"]
	if v, ok := metric(app, "guest.netin"); !ok || v != 100 { // 6000 bytes per minute
		t.Errorf("app guest.netin = %v %v", v, ok)
	}
	// an hour later the restarts are forgotten
	r3, _ := cl.Query(context.Background())
	tr.Update(&r3, now.Add(62*time.Minute))
	for _, c := range r3.Cts {
		if c.Name == "worker" && c.Restarts1h != 0 {
			t.Errorf("worker Restarts1h after an hour = %d", c.Restarts1h)
		}
	}
	// a re-created container (new ID) does not count as restarted
	srv.Update("worker", func(c *fakedocker.Container) { c.ID = "ffff00000000aaaa"; c.Restarts = 0 })
	srv.Update("traefik", func(c *fakedocker.Container) { c.Restarts = 9 })
	r4, _ := cl.Query(context.Background())
	tr.Update(&r4, now.Add(63*time.Minute))
	for _, c := range r4.Cts {
		if (c.Name == "worker" && c.Restarts1h != 0) || (c.Name == "traefik" && c.Restarts1h != 9) {
			t.Errorf("%s Restarts1h = %d", c.Name, c.Restarts1h)
		}
	}
	if len(tr.Good().Cts) != 5 {
		t.Error("tracker did not keep the last good report")
	}
}

func TestDownAndUnreadable(t *testing.T) {
	cl := NewSocket(filepath.Join(t.TempDir(), "docker.sock"))
	defer cl.Close()
	_, err := cl.Query(context.Background())
	if !errors.Is(err, ErrDown) {
		t.Fatalf("err = %v, want ErrDown", err)
	}
	last := Report{Available: true, Engine: "Docker", Cts: []Container{{Name: "web", State: "running"}}}
	cs := byKey(Checks(last, err, time.Now()))
	if cs[KeyHost].State != model.StateCrit || cs["docker:ct:web"].State != model.StateUnknown {
		t.Errorf("checks %+v", cs)
	}
	cs = byKey(Checks(Report{}, errors.New("permission denied"), time.Now()))
	if cs[KeyHost].State != model.StateUnknown || len(cs) != 1 {
		t.Errorf("checks %+v", cs)
	}
	if len(Checks(Report{}, nil, time.Now())) != 0 {
		t.Error("a host without Docker has checks")
	}
}

func TestPodmanAndStates(t *testing.T) {
	now := time.Now()
	srv := fakedocker.New()
	defer srv.Close()
	srv.SetPodman(true)
	srv.Set(fakedocker.Container{ID: "p1", Name: "db", Image: "postgres:17", State: "paused", Policy: "always"},
		fakedocker.Container{ID: "p2", Name: "migrate", Image: "app", State: "exited", ExitCode: 0, Policy: "no", Project: "app"},
		fakedocker.Container{ID: "p3", Name: "app-web-1", Image: "app", State: "exited", ExitCode: 2, Policy: "no", Project: "app"},
		fakedocker.Container{ID: "p4", Name: "oom", Image: "app", State: "exited", ExitCode: 137, OOM: true, Policy: "on-failure"},
		fakedocker.Container{ID: "p5", Name: "fresh", Image: "app", State: "created", Policy: "no"})
	r, err := client(srv).Query(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	cs := byKey(Checks(r, nil, now))
	if cs[KeyHost].Name != "Podman" || !strings.HasPrefix(cs[KeyHost].Message, "Podman 27.3.1 · 0 von 5") {
		t.Errorf("host %+v", cs[KeyHost])
	}
	want := map[string]string{"db": model.StateWarn, "migrate": model.StateOK, "app-web-1": model.StateCrit, "oom": model.StateCrit, "fresh": model.StateOK}
	for n, st := range want {
		if c := cs[KeyCt+n]; c.State != st {
			t.Errorf("%s: %s (%s), want %s", n, c.State, c.Message, st)
		}
	}
	if m := cs[KeyCt+"oom"].Message; !strings.Contains(m, "Arbeitsspeicher voll") {
		t.Errorf("oom message %q", m)
	}
}

// TestInspectFailure: a container whose details the engine does not tell is unknown, not "ok",
// and the next good reading does not count its old restarts as new ones.
func TestInspectFailure(t *testing.T) {
	now := time.Now()
	srv := fakedocker.New()
	defer srv.Close()
	srv.Set(fakedocker.Container{ID: "w1", Name: "web", Image: "nginx", State: "running", Policy: "always", Restarts: 7, Started: now.Add(-time.Hour), NetRate: 6000},
		fakedocker.Container{ID: "d1", Name: "db", Image: "postgres", State: "exited", ExitCode: 1, Policy: "always", Finished: now},
		fakedocker.Container{ID: "g1", Name: "gone", Image: "app", State: "running", Policy: "no"})
	var broken atomic.Int32 // status for the details of the containers
	inner := srv.Config.Handler
	front := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c := int(broken.Load()); c != 0 && strings.HasSuffix(r.URL.Path, "1/json") {
			if strings.Contains(r.URL.Path, "g1") {
				c = http.StatusNotFound // removed between the list and the details
			}
			w.WriteHeader(c)
			return
		}
		inner.ServeHTTP(w, r)
	}))
	defer front.Close()
	cl := &Client{HTTP: front.Client(), Base: front.URL}
	var tr Tracker
	read := func(at time.Time) map[string]model.Check {
		t.Helper()
		r, err := cl.Query(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		tr.Update(&r, at)
		return byKey(Checks(r, nil, at))
	}
	if m := read(now); m["docker:ct:web"].State != model.StateOK || m["docker:ct:db"].State != model.StateCrit || len(m) != 4 {
		t.Fatalf("before: %+v", m)
	}
	broken.Store(http.StatusInternalServerError)
	m := read(now.Add(time.Minute))
	for _, k := range []string{"docker:ct:web", "docker:ct:db"} {
		if m[k].State != model.StateUnknown || len(m[k].Metrics) != 0 || !strings.Contains(m[k].Message, "HTTP 500") {
			t.Errorf("%s: %+v", k, m[k])
		}
	}
	if _, ok := m["docker:ct:gone"]; ok || len(m) != 3 {
		t.Errorf("removed container still reported: %+v", m)
	}
	broken.Store(0)
	m = read(now.Add(2 * time.Minute))
	if v, ok := metric(m["docker:ct:web"], "docker.restarts"); !ok || v != 0 || m["docker:ct:web"].State != model.StateOK {
		t.Errorf("old restarts counted as new: %+v", m["docker:ct:web"])
	}
	if m["docker:ct:db"].State != model.StateCrit {
		t.Errorf("db: %+v", m["docker:ct:db"])
	}
}

// TestQueryEndsWithContext: an engine too slow for the details is an error, not a report
// without details; missing stats only cost the stats.
func TestQueryEndsWithContext(t *testing.T) {
	srv := fakedocker.New()
	defer srv.Close()
	srv.Set(fakedocker.Container{ID: "w1", Name: "web", State: "running", Policy: "always"})
	inner := srv.Config.Handler
	for _, slow := range []string{"/json", "/stats"} {
		front := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, "/containers/w1") && strings.HasSuffix(r.URL.Path, slow) {
				<-r.Context().Done()
				return
			}
			inner.ServeHTTP(w, r)
		}))
		ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
		r, err := (&Client{HTTP: front.Client(), Base: front.URL}).Query(ctx)
		cancel()
		front.Close()
		switch slow {
		case "/json":
			if !errors.Is(err, context.DeadlineExceeded) {
				t.Errorf("details: %v %+v", err, r)
			}
		case "/stats":
			if err != nil || len(r.Cts) != 1 || r.Cts[0].Policy != "always" || r.Cts[0].HasStats {
				t.Errorf("stats: %v %+v", err, r)
			}
		}
	}
}

// TestCreatedStartFailed: a container the engine could not start stays "created".
func TestCreatedStartFailed(t *testing.T) {
	const portErr = "driver failed programming external connectivity: port is already allocated"
	for _, tc := range []struct {
		c     Container
		state string
	}{
		{Container{Policy: "always", Error: portErr, ExitCode: 128}, model.StateCrit},
		{Container{Policy: "on-failure", ExitCode: 127}, model.StateCrit},
		{Container{Policy: "no", Project: "shop", Error: portErr}, model.StateCrit},
		{Container{Policy: "no", Project: "shop", OneOff: true, Error: portErr}, model.StateOK},
		{Container{Policy: "no", Error: portErr}, model.StateOK},
		{Container{Policy: "always"}, model.StateOK}, // docker create, or waiting for a dependency
	} {
		tc.c.Name, tc.c.State = "x", "created"
		ch := ctCheck(tc.c, time.Now())
		if ch.State != tc.state {
			t.Errorf("%+v: %s (%s)", tc.c, ch.State, ch.Message)
		}
		if tc.state == model.StateCrit && tc.c.Error != "" && !strings.Contains(ch.Message, "port is already allocated") {
			t.Errorf("message without the reason: %q", ch.Message)
		}
	}
}
