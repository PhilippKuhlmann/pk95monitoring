package core

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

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
	push(list)
	if warn(disk) != 70 || warn(mem) != 60 || !e.c.centralReset.Load() {
		t.Fatalf("not used: %v %v", warn(disk), warn(mem))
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
