package core

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"

	"pk95monitoring/internal/fake/fakeredirect"
	"pk95monitoring/internal/model"
)

// Events are shown to every signed-in user: a secret in the query of the address stays out.
func TestCentralErrorHidesURL(t *testing.T) {
	e := newEnv(t, Options{})
	err := e.c.postSummary(context.Background(), CentralSettings{URL: "http://127.0.0.1:1/push?key=geheim"})
	if err == nil || strings.Contains(err.Error(), "geheim") || !strings.HasPrefix(err.Error(), "Zentrale nicht erreichbar: ") {
		t.Fatalf("not reachable: %v", err)
	}
	err = e.c.postSummary(context.Background(), CentralSettings{URL: "http://x/%zz?key=geheim"})
	if err == nil || strings.Contains(err.Error(), "geheim") {
		t.Fatalf("invalid: %v", err)
	}
	if got := redactedURL("https://u:geheim@zentrale.example/push?key=geheim"); strings.Contains(got, "geheim") || !strings.Contains(got, "zentrale.example/push") {
		t.Fatalf("redacted %q", got)
	}
}

// The answer to a push brings the thresholds of the Zentrale: they apply below everything set
// here, are reported back and go away with the connection.
func TestCentralThresholds(t *testing.T) {
	var mu sync.Mutex
	var got model.Summary
	answer := `{"ok":true}`
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		got = model.Summary{}
		_ = json.NewDecoder(r.Body).Decode(&got)
		fmt.Fprint(w, answer)
	}))
	defer srv.Close()
	e := newEnv(t, Options{})
	e.c.settings.Central = CentralSettings{Enabled: true, URL: srv.URL + "/api/v1/push", Token: "tok", Interval: 5, Thresholds: true}
	push := func(a string) *model.CentralReport {
		t.Helper()
		mu.Lock()
		answer = a
		mu.Unlock()
		e.c.pushCentral(context.Background())
		e.wait() // new thresholds may raise an alert, whose message reads the settings changed below
		mu.Lock()
		defer mu.Unlock()
		return got.Central
	}
	warn := func(m model.Metric) float64 {
		t.Helper()
		th, ok := findThreshold(m, append(e.c.Settings().SharedThresholds(model.Device{}), model.DefaultThresholds())...)
		if !ok || th.Warn == nil {
			t.Fatalf("no threshold for %+v", m)
		}
		return *th.Warn
	}
	events := func(title string) int {
		evs, _ := e.st.Events(context.Background(), "", 0, 100)
		n := 0
		for _, ev := range evs {
			if ev.Title == title {
				n++
			}
		}
		return n
	}
	disk, mem := model.Metric{Name: "disk.usage", Instance: "/"}, model.Metric{Name: "mem.usage"}
	const list = `{"thresholds":{"rev":"r1","list":[{"metric":"disk.usage","warn":70,"crit":80},{"metric":"mem.usage","warn":60}]}}`

	if rep := push(`no json`); rep == nil || !rep.Accept || rep.Rev != "" || warn(disk) != 85 {
		t.Fatalf("other receiver: %+v", rep)
	}
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, diskCheck(75))
	push(list)
	if warn(disk) != 70 || warn(mem) != 60 || !e.c.centralReset.Load() {
		t.Fatalf("not used: %v %v", warn(disk), warn(mem))
	}
	if cs := mustCheck(t, e.c.Status(id), "disk:/"); cs.State != model.StateWarn {
		t.Errorf("not applied at once: %+v", cs)
	}
	fifty := 50.0
	e.c.settings.Thresholds = []model.Threshold{{Metric: "mem.usage", Warn: &fifty}}
	if rep := push(list); rep.Rev != "r1" || !slices.Equal(rep.Local, []string{"mem.usage"}) || warn(mem) != 50 || warn(disk) != 70 {
		t.Fatalf("own thresholds must win: %+v %v", rep, warn(mem))
	}
	if n := events("Schwellwerte der Zentrale übernommen"); n != 1 {
		t.Fatalf("%d events", n)
	}
	// an unusable list changes nothing and warns once
	const bad = `{"thresholds":{"rev":"r2","list":[{"metric":"disk.usage","warn":90,"crit":80}]}}`
	push(bad)
	if rep := push(bad); rep.Rev != "r1" || warn(disk) != 70 || events("Schwellwerte der Zentrale nicht übernommen") != 1 {
		t.Fatalf("bad list: %+v", rep)
	}
	// they survive a restart
	c2, err := New(e.st, e.c.Opt)
	if err != nil || c2.centralThr.Rev != "r1" || len(c2.centralThr.List) != 2 {
		t.Fatalf("restart: %+v %v", c2.centralThr, err)
	}
	// switched off here, another central instance, or no push at all
	for name, change := range map[string]func(*CentralSettings){
		"refused":  func(s *CentralSettings) { s.Thresholds = false },
		"moved":    func(s *CentralSettings) { s.URL = "https://andere.example/push" },
		"disabled": func(s *CentralSettings) { s.Enabled = false },
	} {
		keep := e.c.settings.Central
		change(&e.c.settings.Central)
		if warn(disk) != 85 || e.c.Settings().CentralThresholds() != nil {
			t.Errorf("%s: still used", name)
		}
		if name == "refused" {
			if rep := push(list); rep.Accept || rep.Rev != "" {
				t.Errorf("refused: %+v", rep)
			}
		}
		e.c.settings.Central = keep
	}
	// an empty list takes them back
	push(`{"thresholds":{"rev":"r0","list":[]}}`)
	if warn(disk) != 85 || events("Schwellwerte der Zentrale entfernt") != 1 {
		t.Fatalf("not taken back: %v", warn(disk))
	}
	if cs := mustCheck(t, e.c.Status(id), "disk:/"); cs.State != model.StateOK {
		t.Errorf("not taken back at once: %+v", cs)
	}
	if b, _ := json.Marshal(e.c.Summary()); strings.Contains(string(b), `"central"`) {
		t.Error("the read-only API must not carry the report")
	}
}

// Settings saved before the option existed accept the thresholds.
func TestCentralThresholdsDefault(t *testing.T) {
	e := newEnv(t, Options{})
	if err := e.st.SetSetting(keySettings, map[string]any{"central": map[string]any{"enabled": true, "url": "https://z.example", "interval": 5}}); err != nil {
		t.Fatal(err)
	}
	c, err := New(e.st, e.c.Opt)
	if err != nil || !c.Settings().Central.Thresholds || !c.Settings().Central.Enabled {
		t.Fatalf("%+v %v", c.settings.Central, err)
	}
}

// The template for a web site must not build its service on a device that is switched off.
func TestWebsiteTemplateSkipsDisabled(t *testing.T) {
	e := newEnv(t, Options{})
	d, errs, err := e.c.SaveDevice(model.Device{Name: "Alt", Type: model.TypeNet,
		Checks: []model.NetCheck{{Type: model.NetHTTP, Name: "Startseite", Target: "https://muster.example/"}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	page, errs, err := e.c.SaveStatusPage(StatusPage{Name: "Kunde"})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	p, _, errs, err := e.c.ApplyStatusTemplate(page.ID, TplWebsite, "muster.example")
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	id := p.Components[0].Devices[0]
	if got, err := e.c.Device(id); err != nil || id == d.ID || !got.Enabled {
		t.Fatalf("service uses %+v: %v", got, err)
	}
}

// Details go only to a central instance that asked for them, compressed, and never keep the
// state from arriving.
func TestCentralDetails(t *testing.T) {
	type req struct {
		gz  bool
		sum model.Summary
	}
	var mu sync.Mutex
	var got []req
	answer, refuse := `{"ok":true}`, 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		q, body := req{gz: r.Header.Get("Content-Encoding") == "gzip"}, io.Reader(r.Body)
		if q.gz {
			zr, err := gzip.NewReader(r.Body)
			if err != nil {
				t.Error(err)
				return
			}
			body = zr
		}
		if err := json.NewDecoder(body).Decode(&q.sum); err != nil {
			t.Error(err)
		}
		got = append(got, q)
		if q.sum.Details != nil && refuse != 0 {
			w.WriteHeader(refuse)
			return
		}
		fmt.Fprint(w, answer)
	}))
	defer srv.Close()
	e := newEnv(t, Options{})
	d, errs, err := e.c.SaveDevice(model.Device{Name: "srv", Type: model.TypeNet, Host: "192.0.2.1", Enabled: true,
		Checks: []model.NetCheck{{Type: model.NetPing, Name: "Ping", Target: "192.0.2.1"}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	now := e.clk.Now().Unix()
	checks := []model.Check{{Key: "cpu", Name: "CPU", Group: "System", State: model.StateOK, Message: "Text", Facts: map[string]string{"Modell": "X"},
		Metrics: []model.Metric{{Name: "cpu.usage", Value: 12.5, Unit: "%"}}},
		{Key: "net:web1", Name: "Shop", State: model.StateOK, Metrics: []model.Metric{{Name: "http.time", Value: 7, Unit: "ms"}}}}
	if err := e.st.WriteMetrics(d.ID, now-30, checks); err != nil {
		t.Fatal(err)
	}
	e.c.mu.Lock()
	e.c.rt[d.ID].st.Checks = []model.CheckStatus{{Check: checks[0], Reason: "Grund", Mode: "quiet", Muted: "warn", Since: now - 600}, {Check: checks[1]}}
	// a forecast is not stored
	e.c.rt[d.ID].st.Checks[1].Metrics = append([]model.Metric{}, append(checks[1].Metrics, model.Metric{Name: "forecast.days", Value: 9})...)
	e.c.mu.Unlock()
	e.c.settings.Central = CentralSettings{Enabled: true, URL: srv.URL + "/api/v1/push", Token: "tok", Interval: 5, Details: true}
	push := func(want int) req {
		t.Helper()
		mu.Lock()
		got = nil
		mu.Unlock()
		e.c.pushCentral(context.Background())
		mu.Lock()
		defer mu.Unlock()
		if len(got) != want {
			t.Fatalf("%d requests, want %d", len(got), want)
		}
		return got[len(got)-1]
	}
	set := func(a string, status int) { mu.Lock(); answer, refuse = a, status; mu.Unlock() }

	if q := push(1); q.gz || q.sum.Details != nil || !q.sum.Central.Details {
		t.Fatalf("not asked: %+v", q)
	}
	e.c.centralReset.Store(false)
	set(`{"ok":true,"details":true}`, 0)
	if q := push(1); q.sum.Details != nil || !e.c.centralReset.Load() {
		t.Fatalf("asked now: %+v", q)
	}
	e.c.centralReset.Store(false)
	q := push(1)
	if !q.gz || len(q.sum.Details) != 1 || len(q.sum.Details[0].Checks) != 2 || len(q.sum.Devices) != 1 || e.c.centralReset.Load() {
		t.Fatalf("details: %+v", q)
	}
	want := model.CheckDetail{Key: "cpu", Name: "CPU", Group: "System", State: "ok", Message: "Text", Reason: "Grund", Mode: "quiet", Muted: "warn", Since: now - 600,
		Facts: map[string]string{"Modell": "X"}, Values: []model.Value{{Name: "cpu.usage", Unit: "%", Value: 12.5, Time: now - 30}}}
	if c := q.sum.Details[0].Checks[0]; !reflect.DeepEqual(c, want) {
		t.Fatalf("check: %+v", c)
	}
	if v := q.sum.Details[0].Checks[1].Values; !reflect.DeepEqual(v, []model.Value{{Name: "http.time", Series: "web1", Unit: "ms", Value: 7, Time: now - 30}, {Name: "forecast.days", Series: "web1", Value: 9}}) {
		t.Fatalf("values of a website: %+v", v)
	}

	set(`{"ok":true,"details":true}`, http.StatusRequestEntityTooLarge)
	if q := push(2); q.gz || q.sum.Details != nil || len(q.sum.Devices) != 1 || e.c.centralFail.Load() {
		t.Fatalf("refused: %+v", q)
	}
	set(`{"ok":true,"details":true}`, 0)
	e.c.settings.Central.Details = false
	if q := push(1); q.sum.Details != nil || q.sum.Central.Details {
		t.Fatalf("switched off: %+v", q)
	}
	// another address did not ask
	e.c.settings.Central.Details, e.c.settings.Central.URL = true, srv.URL+"/other"
	if q := push(1); q.sum.Details != nil {
		t.Fatalf("other address: %+v", q)
	}
	// an older Zentrale takes over
	set(`{"ok":true}`, 0)
	push(1)
	if q := push(1); q.sum.Details != nil {
		t.Fatalf("no longer asked: %+v", q)
	}
}

func TestLimitsOf(t *testing.T) {
	f := func(v float64) *float64 { return &v }
	d := model.Device{ThresholdProfile: "p", Thresholds: []model.Threshold{{Metric: "disk.usage:/var", Warn: f(50)}, {Metric: "mem.usage", Disabled: true}}}
	set := Settings{Profiles: []ThresholdProfile{{ID: "p", Name: "Server", Thresholds: []model.Threshold{{Metric: "cpu.usage", Crit: f(99)}}}},
		Thresholds: []model.Threshold{{Metric: "disk.usage", Warn: f(70)}}}
	got := map[string]string{}
	for _, l := range limitsOf(d, set, []model.CheckStatus{{Check: model.Check{Metrics: []model.Metric{{Name: "cpu.usage"}, {Name: "mem.usage"}, {Name: "swap.usage"},
		{Name: "disk.usage", Instance: "/"}, {Name: "disk.usage", Instance: "/var"}, {Name: "nothing"}}}}}) {
		got[l.Metric] = l.Source
	}
	want := map[string]string{"cpu.usage": "profile:Server", "mem.usage": "device", "disk.usage": "global", "disk.usage:/var": "device"}
	for _, x := range model.DefaultThresholds() {
		if x.Metric == "swap.usage" {
			want["swap.usage"] = "default"
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

// Token, summary and details go only to the configured Zentrale, and only that one answers.
func TestCentralRedirect(t *testing.T) {
	keep := centralClient
	t.Cleanup(func() { centralClient = keep })
	fakeredirect.Run(t, `{"details":true}`, func(from string, tr *http.Transport) error {
		c := *keep
		c.Transport = tr
		centralClient = &c
		e := newEnv(t, Options{})
		cs := CentralSettings{Enabled: true, URL: from + "/api/v1/push", Token: "push-token", Interval: 5, Details: true}
		err := e.c.postSummary(context.Background(), cs)
		if asks, _ := e.c.centralAsks.Load().(string); (asks == cs.URL) != (err == nil) {
			t.Errorf("answer used: %q, %v", asks, err)
		}
		return err
	}, func(t *testing.T, r fakeredirect.Request) {
		if r.Auth != "Bearer push-token" || !strings.Contains(r.Body, `"generated"`) && !strings.Contains(r.Body, `"instance"`) {
			t.Errorf("%+v", r)
		}
	})
}
