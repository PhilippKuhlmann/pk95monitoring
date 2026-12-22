package core

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/release"
)

// fleet is a server with version 1.2.0 and agents that still run 1.1.0.
type fleet struct {
	*env
	t   *testing.T
	ids map[string]string // name → device ID
}

func newFleet(t *testing.T, linux, windows int) *fleet {
	t.Helper()
	dir := t.TempDir()
	for _, n := range []string{"pk95agent-linux-amd64", "pk95agent-windows-amd64.exe", release.ManifestFile, release.SigFile} {
		if err := os.WriteFile(filepath.Join(dir, n), []byte("content of "+n), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	f := &fleet{env: newEnv(t, Options{AgentDir: dir}), t: t, ids: map[string]string{}}
	add := func(os string, n int) {
		for i := range n {
			name := fmt.Sprintf("%s%d", os[:3], i+1)
			r, err := f.c.RegisterAgent(t.Context(), model.AgentRegister{Key: f.c.EnrollKey(), AgentID: name, Hostname: name, OS: os, Arch: "amd64", Version: "1.1.0"}, "192.0.2.1")
			if err != nil {
				t.Fatal(err)
			}
			f.ids[name] = r.DeviceID
		}
	}
	add("linux", linux)
	add("windows", windows)
	return f
}

// report sends a live report and says whether the agent got the update.
func (f *fleet) report(name, version string, failed *model.AgentUpdateFailure) bool {
	f.t.Helper()
	os := "linux"
	if strings.HasPrefix(name, "win") {
		os = "windows"
	}
	reply, err := f.c.IngestReport(f.ids[name], model.AgentReport{Hostname: name, OS: os, Arch: "amd64", Version: version,
		Time: f.clk.Now().Unix(), UpdateFailed: failed})
	if err != nil {
		f.t.Fatal(err)
	}
	if u := reply.Update; u != nil && (u.Manifest != "content of "+release.ManifestFile || u.Signature != "content of "+release.SigFile) {
		f.t.Errorf("signature not passed on: %+v", u)
	}
	return reply.Update != nil
}

func (f *fleet) offered(version string, names ...string) string {
	f.t.Helper()
	var got []string
	for _, n := range names {
		if f.report(n, version, nil) {
			got = append(got, n)
		}
	}
	return strings.Join(got, " ")
}

func (f *fleet) texts() string {
	var out []string
	for _, r := range f.c.AgentRollouts() {
		out = append(out, fmt.Sprintf("%v %s", r.Stopped, r.Text))
	}
	return strings.Join(out, "\n")
}

func (f *fleet) events(title string) int {
	f.t.Helper()
	evs, err := f.st.Events(f.t.Context(), "", 0, 100)
	if err != nil {
		f.t.Fatal(err)
	}
	n := 0
	for _, e := range evs {
		if strings.Contains(e.Title, title) {
			n++
		}
	}
	return n
}

func TestRolloutPilotsFirst(t *testing.T) {
	f := newFleet(t, 4, 1)
	if got := f.offered("1.1.0", "lin1", "lin2", "lin3", "lin4", "win1"); got != "lin1 lin2 win1" {
		t.Fatalf("first: %q", got)
	}
	if s := f.texts(); !strings.Contains(s, "lin1, lin2") || !strings.Contains(s, "Windows: Zuerst") {
		t.Errorf("page: %q", s)
	}
	// The pilots run the new version, the others wait until it has lasted 30 minutes on both.
	f.clk.Add(2 * time.Minute)
	f.report("lin1", "1.2.0", nil)
	f.report("lin2", "1.2.0", nil)
	f.clk.Add(29 * time.Minute)
	f.report("lin1", "1.2.0", nil)
	f.report("lin2", "1.2.0", nil)
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "" {
		t.Fatalf("too early: %q", got)
	}
	f.clk.Add(2 * time.Minute)
	f.report("lin1", "1.2.0", nil)
	if got := f.offered("1.1.0", "lin3"); got != "" {
		t.Fatalf("with one of two pilots: %q", got)
	}
	f.report("lin2", "1.2.0", nil)

	// The state survives a restart of the server.
	f.c.rollout = nil
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "lin3 lin4" {
		t.Fatalf("all: %q", got)
	}
	if s := f.texts(); strings.Contains(s, "Linux") {
		t.Errorf("page after the pilots: %q", s)
	}
}

func TestRolloutStopsWhenPilotFails(t *testing.T) {
	f := newFleet(t, 4, 1)
	f.offered("1.1.0", "lin1", "lin2", "win1")
	f.clk.Add(3 * time.Minute)
	f.report("lin1", "1.1.0", &model.AgentUpdateFailure{Version: "1.2.0", Error: "3-mal gestartet", RolledBack: true})
	f.report("lin2", "1.2.0", nil)
	f.clk.Add(time.Hour)
	f.report("lin2", "1.2.0", nil)
	f.clk.Add(7 * time.Hour)
	if got := f.offered("1.1.0", "lin1", "lin3", "lin4"); got != "" {
		t.Fatalf("offered after a failure: %q", got)
	}
	if n := f.events("für Linux angehalten"); n != 1 {
		t.Errorf("%d events", n)
	}
	if s := f.texts(); !strings.Contains(s, "true Linux: angehalten") || !strings.Contains(s, "lin1") {
		t.Errorf("page: %q", s)
	}
	// Windows is not affected.
	f.report("win1", "1.2.0", nil)
	if s := f.texts(); strings.Contains(s, "Windows") {
		t.Errorf("windows: %q", s)
	}

	// Switched off and on again, the version gets another chance.
	s := f.c.Settings()
	for _, on := range []bool{false, true} {
		s.Agent.AutoUpdate = on
		if errs, err := f.c.SaveSettings(s); err != nil || len(errs) > 0 {
			t.Fatal(errs, err)
		}
	}
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "lin3 lin4" {
		t.Errorf("after switching on again: %q", got)
	}
}

// TestRolloutPilotThatCannotUpdate: an agent that does not install the version (http://, no
// signature …) must not hold a place for ever, and its repeated attempts are one event.
func TestRolloutPilotThatCannotUpdate(t *testing.T) {
	f := newFleet(t, 4, 0)
	f.offered("1.1.0", "lin1", "lin2")
	f.clk.Add(time.Minute)
	why := &model.AgentUpdateFailure{Version: "1.2.0", Error: "nur über HTTPS"}
	f.report("lin1", "1.1.0", why)
	f.report("lin1", "1.1.0", why)
	if n := f.events("nicht aktualisiert"); n != 1 {
		t.Errorf("%d events", n)
	}
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "lin3" {
		t.Errorf("place of lin1: %q", got)
	}
	f.clk.Add(20 * time.Minute) // lin2 says nothing about it and still runs the old version
	if got := f.offered("1.1.0", "lin2", "lin4"); got != "lin4" {
		t.Errorf("place of lin2: %q", got)
	}
}

// TestRolloutVanishedPilot: agents before 1.0 cannot go back. When a pilot does not come back,
// the others wait; the second pilot alone is enough after a day, a deleted one makes room.
func TestRolloutVanishedPilot(t *testing.T) {
	f := newFleet(t, 4, 0)
	f.offered("1.1.0", "lin1", "lin2")
	f.clk.Add(12 * time.Hour)
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "" {
		t.Fatalf("both pilots gone: %q", got)
	}
	f.report("lin2", "1.2.0", nil)
	f.clk.Add(23 * time.Hour)
	f.report("lin2", "1.2.0", nil)
	if got := f.offered("1.1.0", "lin3"); got != "" {
		t.Fatalf("before a day: %q", got)
	}
	f.clk.Add(2 * time.Hour)
	f.report("lin2", "1.2.0", nil)
	if got := f.offered("1.1.0", "lin3", "lin4"); got != "lin3 lin4" {
		t.Errorf("after a day: %q", got)
	}
}

func TestRolloutStopsAfterPilots(t *testing.T) {
	f := newFleet(t, 7, 0)
	f.offered("1.1.0", "lin1", "lin2")
	for range 2 {
		f.report("lin1", "1.2.0", nil)
		f.report("lin2", "1.2.0", nil)
		f.clk.Add(31 * time.Minute)
	}
	f.offered("1.1.0", "lin3", "lin4", "lin5")
	back := &model.AgentUpdateFailure{Version: "1.2.0", Error: "keine Meldung", RolledBack: true}
	f.report("lin3", "1.1.0", back)
	f.report("lin4", "1.1.0", back)
	if got := f.offered("1.1.0", "lin6"); got != "lin6" {
		t.Error("two of many end the distribution")
	}
	f.report("lin5", "1.1.0", back)
	if got := f.offered("1.1.0", "lin7"); got != "" {
		t.Error("goes on after three failures")
	}
}
