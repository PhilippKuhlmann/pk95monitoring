package core

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fakeGitHub(t *testing.T, tag string) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/repos/"+UpdateRepo+"/releases/latest" || !strings.HasPrefix(r.UserAgent(), "pk95monitoring/") {
			http.NotFound(w, r)
			return
		}
		fmt.Fprintf(w, `{"tag_name":%q,"body":"## Neu\n- Aktualisierung","html_url":"https://example.org/r","published_at":"2026-11-14T10:00:00Z"}`, tag)
	}))
	t.Cleanup(srv.Close)
	old := GitHubAPI
	GitHubAPI = srv.URL
	t.Cleanup(func() { GitHubAPI = old })
}

func TestSelfUpdate(t *testing.T) {
	dir := t.TempDir()
	e := newEnv(t, Options{DataDir: dir}) // version 1.2.0
	fakeGitHub(t, "v1.3.0")
	info, err := e.c.CheckUpdate(context.Background())
	if err != nil || !info.Available || info.Latest != "1.3.0" || info.Tag != "v1.3.0" || info.Notes == "" || info.Helper || info.CanInstall || !info.AutoCheck {
		t.Fatalf("check: %+v %v", info, err)
	}
	if err := e.c.InstallUpdate(); err == nil || !strings.Contains(err.Error(), "Update-Helfer") {
		t.Fatalf("install without helper: %v", err)
	}
	// the host helper is installed
	upd := filepath.Join(dir, "update")
	if err := os.MkdirAll(upd, 0o755); err != nil {
		t.Fatal(err)
	}
	write := func(name, s string) {
		if err := os.WriteFile(filepath.Join(upd, name), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("helper.json", `{"version":1,"mode":"compose","installed":1}`)
	if info := e.c.Update(); !info.CanInstall || info.HelperMode != "compose" {
		t.Fatalf("with helper: %+v", info)
	}
	if err := e.c.InstallUpdate(); err != nil {
		t.Fatal(err)
	}
	var req struct{ Tag string }
	b, _ := os.ReadFile(filepath.Join(upd, "request.json"))
	if json.Unmarshal(b, &req) != nil || req.Tag != "v1.3.0" {
		t.Fatalf("request %s", b)
	}
	if info := e.c.Update(); info.Phase != "requested" || info.CanInstall {
		t.Fatalf("requested: %+v", info)
	}
	if err := e.c.InstallUpdate(); err == nil {
		t.Fatal("second request accepted")
	}
	// the helper took it and failed
	os.Remove(filepath.Join(upd, "request.json"))
	write("status.json", `{"state":"failed","tag":"v1.3.0","started":10,"finished":20,"code":1}`)
	write("update.log", "pulling …\nError: manifest unknown")
	info = e.c.Update()
	if info.Phase != "failed" || !strings.Contains(info.Log, "manifest unknown") || !info.CanInstall {
		t.Fatalf("failed: %+v", info)
	}
	e.c.updateTick(context.Background())
	e.c.updateTick(context.Background()) // reported once
	titles := eventTitleList(t, e)
	if n := strings.Count(strings.Join(titles, "|"), "Update auf 1.3.0 fehlgeschlagen"); n != 1 {
		t.Fatalf("failure events %d: %v", n, titles)
	}
	// done into the running version
	write("status.json", `{"state":"done","tag":"v1.2.0","started":30,"finished":40,"code":0}`)
	e.c.updateTick(context.Background())
	if titles := eventTitleList(t, e); !strings.Contains(strings.Join(titles, "|"), "Auf Version 1.2.0 aktualisiert") {
		t.Fatalf("done: %v", titles)
	}
	if err := e.c.SetUpdateAutoCheck(false); err != nil || e.c.Update().AutoCheck {
		t.Fatal("auto check not off")
	}
	if !strings.Contains(strings.Join(eventTitleList(t, e), "|"), "Version 1.3.0 verfügbar") {
		t.Fatal("no 'available' event")
	}
}

// A release candidate is offered its release, but no older version.
func TestSelfUpdateReleaseCandidate(t *testing.T) {
	for _, c := range []struct {
		installed, latest string
		want              bool
	}{{"1.0.0-rc.1", "v1.0.0", true}, {"1.0.0-rc.1", "v0.69.1", false}, {"1.0.0", "v1.0.0", false}} {
		e := newEnv(t, Options{DataDir: t.TempDir(), Version: c.installed})
		fakeGitHub(t, c.latest)
		if info, err := e.c.CheckUpdate(context.Background()); err != nil || info.Available != c.want {
			t.Errorf("%s with %s published: available %v, %v", c.installed, c.latest, info.Available, err)
		}
	}
}

func TestAutoUpdate(t *testing.T) {
	dir := t.TempDir()
	e := newEnv(t, Options{DataDir: dir}) // version 1.2.0
	upd := filepath.Join(dir, "update")
	write := func(name, s string) {
		t.Helper()
		if err := os.MkdirAll(upd, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(upd, name), []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	take := func() bool { // the helper takes the request
		return os.Remove(filepath.Join(upd, "request.json")) == nil
	}
	tick := func() { e.c.updateTick(context.Background()); e.c.running.Wait() }
	daily := AutoUpdatePlan{Enabled: true, Weekdays: []int{0, 1, 2, 3, 4, 5, 6}, Time: "4:00"}
	begin := e.clk.Now().Local()
	at := func(days, h, m int) { // local time, days after the start
		d := begin.AddDate(0, 0, days)
		e.clk.Add(time.Date(d.Year(), d.Month(), d.Day(), h, m, 0, 0, time.Local).Sub(e.clk.Now()))
	}
	at(0, 4, 30)
	fakeGitHub(t, "v1.3.0")
	if a := e.c.Update().Auto; a.Enabled || a.Time != "04:00" || len(a.Weekdays) != 7 || a.Next != 0 {
		t.Fatalf("default %+v", a)
	}
	if errs, _ := e.c.SetAutoUpdate(daily); errs["enabled"] == "" {
		t.Fatal("accepted without helper")
	}
	write("helper.json", `{"version":1,"mode":"compose"}`)
	if !e.c.Update().HelperOld {
		t.Fatal("old helper not seen")
	}
	if errs, _ := e.c.SetAutoUpdate(AutoUpdatePlan{Enabled: true, Time: "25:00"}); errs["time"] == "" || errs["weekdays"] == "" {
		t.Fatalf("errors %v", errs)
	}
	if errs, err := e.c.SetAutoUpdate(daily); len(errs) > 0 || err != nil {
		t.Fatal(errs, err)
	}
	if tick(); take() {
		t.Fatal("saving within the window started an update")
	}
	at(1, 3, 59)
	if a := e.c.Update().Auto; a.Time != "04:00" || a.Next != e.clk.Now().Unix()+60 {
		t.Fatalf("next %+v at %d", a, e.clk.Now().Unix())
	}
	if tick(); take() {
		t.Fatal("too early")
	}
	// GitHub does not answer: again after half an hour
	ok := GitHubAPI
	GitHubAPI = "http://127.0.0.1:1"
	at(1, 4, 0)
	tick()
	GitHubAPI = ok
	at(1, 4, 10)
	if tick(); take() {
		t.Fatal("asked again too soon")
	}
	at(1, 4, 31)
	if tick(); !take() {
		t.Fatal("not requested")
	}
	write("status.json", fmt.Sprintf(`{"state":"failed","tag":"v1.3.0","finished":%d,"code":1}`, e.clk.Now().Unix()))
	if tick(); take() {
		t.Fatal("twice in one night")
	}
	// a failed download is tried again the next two nights, then no more
	for _, day := range []int{2, 3} {
		at(day, 4, 1)
		if tick(); !take() {
			t.Fatalf("day %d", day)
		}
	}
	at(4, 4, 1)
	if tick(); take() || !strings.Contains(e.c.Update().Auto.Note, "3-mal") {
		t.Fatalf("after three tries: %+v", e.c.Update().Auto)
	}
	at(5, 4, 1)
	tick()
	if n := strings.Count(strings.Join(eventTitleList(t, e), "|"), "Version 1.3.0 nicht automatisch installiert"); n != 1 {
		t.Fatalf("warnings %d", n)
	}
	// a version that did not start, and one without effect, are not tried again
	fakeGitHub(t, "v1.4.0")
	write("status.json", `{"state":"failed","tag":"v1.4.0","finished":50,"code":3}`)
	at(6, 4, 1)
	if tick(); take() || !strings.Contains(e.c.Update().Auto.Note, "nicht gestartet") {
		t.Fatalf("rolled back: %+v", e.c.Update().Auto)
	}
	write("status.json", `{"state":"done","tag":"v1.4.0","finished":60}`)
	at(7, 4, 1)
	if tick(); take() || !strings.Contains(e.c.Update().Auto.Note, ":latest") {
		t.Fatalf("no effect: %+v", e.c.Update().Auto)
	}
	// nothing new: no note
	fakeGitHub(t, "v1.2.0")
	at(8, 4, 1)
	if tick(); take() || e.c.Update().Auto.Note != "" {
		t.Fatalf("current: %+v", e.c.Update().Auto)
	}
	// GitHub silent for the whole window
	GitHubAPI = "http://127.0.0.1:1"
	at(9, 4, 1)
	tick()
	at(9, 7, 1)
	if tick(); !strings.Contains(e.c.Update().Auto.Note, "GitHub") {
		t.Fatalf("unreachable: %+v", e.c.Update().Auto)
	}
	// a helper that does not take the request, or never reports
	os.Remove(filepath.Join(upd, "status.json"))
	write("request.json", fmt.Sprintf(`{"tag":"v1.4.0","requested":%d}`, e.clk.Now().Unix()-3600))
	fakeGitHub(t, "v1.4.0")
	at(10, 4, 1)
	if tick(); !strings.Contains(e.c.Update().Auto.Note, "reagiert nicht") {
		t.Fatalf("silent helper: %+v", e.c.Update().Auto)
	}
	take()
	write("status.json", `{"state":"running","tag":"v1.4.0","started":10}`)
	if info := e.c.Update(); info.Phase != "failed" || !info.CanInstall {
		t.Fatalf("lost run: %+v", info)
	}
}

func eventTitleList(t *testing.T, e *env) []string {
	t.Helper()
	evs, err := e.st.Events(context.Background(), "info", 0, 100)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, ev := range evs {
		out = append(out, ev.Title)
	}
	return out
}
