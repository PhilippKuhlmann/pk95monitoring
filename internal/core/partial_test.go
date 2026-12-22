package core

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakepve"
	"pk95monitoring/internal/model"
)

func (e *env) pbs(t *testing.T) string {
	t.Helper()
	if err := e.c.ImportDevice(model.Device{ID: "pbs", Name: "pbs", Type: model.TypePBS, Host: "192.0.2.5", Enabled: true}); err != nil {
		t.Fatal(err)
	}
	return "pbs"
}

func (e *env) poll(id string, err error, checks ...model.Check) model.DeviceStatus {
	e.clk.Add(time.Minute)
	e.c.applyPoll(id, checks, err, nil, e.clk.Now().Unix())
	e.wait()
	return e.c.Status(id)
}

func partial(prefix string) error {
	p := &model.Partial{}
	p.Add(errors.New("HTTP 500"), prefix)
	return p.Err()
}

func chk(key, state string) model.Check {
	return model.Check{Key: key, Name: key, Group: "Sicherung", State: state, Message: state}
}

// An area that could not be read must not end its alerts nor count as gone.
func TestPartialPollKeepsAlerts(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.pbs(t)
	all := []model.Check{chk("pbs:store:a", model.StateOK), chk("pbs:verify:a", model.StateCrit), chk("pbs:verify:b", model.StateOK)}
	e.poll(id, nil, all...)
	wantTitles(t, "first poll", e.rec.titles(), "Kritisch: pbs")
	e.rec.reset()

	for i := range 4 {
		st := e.poll(id, partial("pbs:verify:"), all[0])
		if reach, _ := findCheck(st, reachKey); reach.State != model.StateOK {
			t.Fatalf("poll %d: not reachable: %+v", i, reach)
		}
		for _, k := range []string{"pbs:verify:a", "pbs:verify:b"} {
			if v, ok := findCheck(st, k); !ok || v.State != model.StateUnknown || !strings.Contains(v.Message, "HTTP 500") {
				t.Fatalf("poll %d: %s: %v %+v", i, k, ok, v)
			}
		}
		if d, _ := findCheck(st, model.DiscoveryKey); d.State == model.StateWarn || d.State == model.StateCrit {
			t.Fatalf("poll %d: reported as missing: %+v", i, d)
		}
		want := model.StateOK
		if i >= partialWarn-1 {
			want = model.StateWarn
		}
		if p, _ := findCheck(st, partialKey); p.State != want {
			t.Fatalf("poll %d: %+v", i, p)
		}
	}
	wantTitles(t, "while unread", e.rec.titles(), "Warnung: pbs – Abfrage")
	if active, _ := e.st.ActiveAlerts(); len(active) != 2 {
		t.Fatalf("alerts: %+v", active)
	}
	e.rec.reset()

	// readable again: the same alert goes on, the one about the poll ends
	st := e.poll(id, nil, all...)
	wantTitles(t, "read again", e.rec.titles(), "Wieder OK: pbs – Abfrage")
	if v, _ := findCheck(st, "pbs:verify:a"); v.State != model.StateCrit {
		t.Fatalf("verify: %+v", v)
	}
	if _, ok := findCheck(e.poll(id, nil, all...), partialKey); ok {
		t.Fatal("check of the poll stays")
	}
	// really gone: reported as missing by the inventory
	e.rec.reset()
	st = e.poll(id, nil, all[0])
	if _, ok := findCheck(st, "pbs:verify:b"); ok {
		t.Fatalf("gone check stays: %+v", st.Checks)
	}
}

// The first inventory was incomplete: what appears once everything is readable is not "new".
func TestPartialFirstInventory(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.pbs(t)
	e.poll(id, partial("pbs:verify:"), chk("pbs:store:a", model.StateOK))
	st := e.poll(id, nil, chk("pbs:store:a", model.StateOK), chk("pbs:verify:a", model.StateOK))
	if d, _ := findCheck(st, model.DiscoveryKey); d.State != model.StateOK && d.State != "" {
		t.Fatalf("discovery: %+v", d)
	}
	if got := e.rec.titles(); len(got) != 0 {
		t.Fatalf("notified: %q", got)
	}
}

// A collector that returns without an error after its deadline did not see everything.
func TestExpiredPoll(t *testing.T) {
	if err := expired(nil, context.DeadlineExceeded); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("complete looking result: %v", err)
	}
	areas, ok := model.FailedPart(expired(partial("pbs:verify:"), context.DeadlineExceeded))
	if !ok {
		t.Fatal("not partial any more")
	}
	for _, k := range []string{"pbs:verify:a", "pbs:store:a"} {
		if _, miss := unread(areas, k); !miss {
			t.Errorf("%s counts as read", k)
		}
	}
	for _, k := range []string{reachKey, "net:x", partialKey, model.DiscoveryKey} {
		if _, miss := unread(areas, k); miss {
			t.Errorf("%s counts as unread", k)
		}
	}
	if err := errors.New("401"); expired(err, context.DeadlineExceeded) != err {
		t.Error("the cause of a failed poll is lost")
	}
}

// ---- maintenance ----

func (e *env) window(t *testing.T, w MaintWindow) MaintWindow {
	t.Helper()
	w.Name, w.Enabled, w.Repeat, w.Start = "W", true, RepeatDaily, "09:30"
	v, errs, err := e.c.SaveWindow(w)
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	return v.MaintWindow
}

func (e *env) muted(t *testing.T, id string) bool {
	t.Helper()
	d, err := e.c.Device(id)
	if err != nil {
		t.Fatal(err)
	}
	return d.InMaintenance(e.clk.Now().Unix())
}

// Editing a running window must not let its alerts out.
func TestWindowEditWhileRunning(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, svcState(model.StateOK))
	w := e.window(t, MaintWindow{Minutes: 60, Devices: []string{id}})
	e.clk.Add(time.Minute)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	w.Minutes = 120
	if _, errs, err := e.c.SaveWindow(w); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	e.tick()
	wantTitles(t, "extended", sentTitles(s))
	if !e.muted(t, id) {
		t.Fatal("not in maintenance any more")
	}
}

// A maintenance ended by hand stays ended, whatever windows are running.
func TestMaintenanceEndedByHand(t *testing.T) {
	for _, manual := range []bool{false, true} {
		e, _ := notifyEnv(t)
		id := e.agentDevice(t, "srv", nil)
		e.window(t, MaintWindow{Minutes: 120, Devices: []string{id}})
		e.window(t, MaintWindow{Minutes: 90, Devices: []string{id}})
		e.tick()
		if manual {
			if _, err := e.c.SetMaintenance(id, e.clk.Now().Unix()+5*3600, "länger"); err != nil {
				t.Fatal(err)
			}
		}
		if !e.muted(t, id) {
			t.Fatal("not in maintenance")
		}
		if _, err := e.c.SetMaintenance(id, 0, ""); err != nil {
			t.Fatal(err)
		}
		for range 3 {
			e.clk.Add(30 * time.Second)
			e.tick()
			if e.muted(t, id) {
				t.Fatalf("manual %v: maintenance started again", manual)
			}
		}
		e.clk.Add(24 * time.Hour) // the next day it runs as planned
		e.tick()
		if !e.muted(t, id) {
			t.Fatalf("manual %v: next occurrence skipped", manual)
		}
	}
}

// An acknowledgement that runs out during a maintenance lasts until its end.
func TestAckExpiresAfterMaintenance(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, svcState(model.StateCrit))
	e.wait()
	sentTitles(s)
	active, _ := e.st.ActiveAlerts()
	now := e.clk.Now().Unix()
	if err := e.c.AckAlert(active[0].ID, "it", AckOptions{Until: now + 1800}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.SetMaintenance(id, now+3600, ""); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(45 * time.Minute)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	wantTitles(t, "in maintenance", sentTitles(s))
	e.clk.Add(20 * time.Minute)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	if got := sentTitles(s); len(got) != 1 {
		t.Fatalf("after the maintenance: %q", got)
	}
}

// ---- clock, poll slots ----

func TestClockSetBack(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.c.start()
	e.c.checkSilence()
	e.report(t, id, svcState(model.StateOK))
	e.clk.Add(-time.Hour)
	e.tick()
	for range 3 {
		e.clk.Add(time.Minute)
		e.report(t, id, svcState(model.StateCrit))
		e.tick()
	}
	wantTitles(t, "report after the step", sentTitles(s), "Kritisch: srv – App")
	for range 20 { // the agent falls silent
		e.clk.Add(30 * time.Second)
		e.tick()
	}
	if got := sentTitles(s); len(got) != 1 || !strings.Contains(got[0], "Erreichbarkeit") {
		t.Fatalf("silent agent: %q", got)
	}
}

func TestDeviceNotPolled(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.pbs(t)
	e.c.start()
	e.c.checkSilence()
	e.poll(id, nil, chk("pbs:store:a", model.StateOK))
	for range 14 {
		e.clk.Add(time.Minute)
		e.tick()
	}
	wantTitles(t, "14 minutes", e.rec.titles())
	for range 3 {
		e.clk.Add(time.Minute)
		e.tick()
	}
	wantTitles(t, "17 minutes", e.rec.titles(), "Kritisch: pbs – Erreichbarkeit")
	e.poll(id, nil, chk("pbs:store:a", model.StateOK))
	wantTitles(t, "polled again", e.rec.titles(), "Kritisch: pbs – Erreichbarkeit", "Wieder OK: pbs – Erreichbarkeit")
}

// ---- devices ----

// What a device had when it was switched off raises no alert when it is switched on again.
func TestReenabledDeviceIsStale(t *testing.T) {
	e := newEnv(t, Options{})
	d := model.Device{ID: "sw", Name: "sw", Type: model.TypeNet, Host: "192.0.2.1", Enabled: true}
	if err := e.c.ImportDevice(d); err != nil {
		t.Fatal(err)
	}
	ping := model.Check{Key: netChecksOf(d)[0].Key(), Name: "Ping", State: model.StateCrit, Message: "x"}
	e.c.applyPoll("sw", nil, nil, []model.Check{ping}, e.clk.Now().Unix())
	save := func(on bool) {
		t.Helper()
		d, _ := e.c.Device("sw")
		d.Enabled = on
		if _, errs, err := e.c.SaveDevice(d); err != nil || len(errs) > 0 {
			t.Fatal(errs, err)
		}
		e.wait()
	}
	save(false)
	e.rec.reset()
	e.clk.Add(30 * 24 * time.Hour)
	save(true)
	wantTitles(t, "not polled yet", e.rec.titles())
	if cs, ok := findCheck(e.c.Status("sw"), ping.Key); ok && cs.State != model.StateUnknown {
		t.Fatalf("old state shown as current: %+v", cs)
	}
}

func TestSaveDeviceConflict(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	a, _ := e.c.Device(id)
	b := a.Clone()
	a.Name = "erster"
	saved, errs, err := e.c.SaveDevice(a)
	if err != nil || len(errs) > 0 || saved.Rev != a.Rev+1 {
		t.Fatal(saved.Rev, errs, err)
	}
	b.Name = "zweiter"
	if _, _, err := e.c.SaveDevice(b); !errors.Is(err, ErrDeviceChanged) {
		t.Fatalf("overwritten: %v", err)
	}
	if d, _ := e.c.Device(id); d.Name != "erster" {
		t.Fatalf("name %q", d.Name)
	}
	b.Rev = 0 // API clients that do not know revisions
	if _, errs, err := e.c.SaveDevice(b); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
}

func TestRenameFolder(t *testing.T) {
	e, _ := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	other := e.agentDevice(t, "srv2", nil)
	set := func(id, g string) {
		e.c.mu.Lock()
		d := e.c.devices[id]
		d.Group = g
		e.c.devices[id] = d
		e.c.mu.Unlock()
	}
	set(id, "Kunde/Server")
	set(other, "Kundendienst")
	rule := e.rule(t, NotifyRule{Folders: []string{"Kunde/Server"}})
	win := e.window(t, MaintWindow{Minutes: 60, Folders: []string{"Kunde"}})

	n, errs, err := e.c.RenameFolder("Kunde", "Muster GmbH")
	if err != nil || len(errs) > 0 || n.Devices != 1 || n.Rules != 1 || n.Windows != 1 {
		t.Fatal(n, errs, err)
	}
	if d, _ := e.c.Device(id); d.Group != "Muster GmbH/Server" {
		t.Errorf("device in %q", d.Group)
	}
	if d, _ := e.c.Device(other); d.Group != "Kundendienst" {
		t.Errorf("other folder changed: %q", d.Group)
	}
	e.c.mu.Lock()
	r, w := e.c.nrules[rule.ID], e.c.windows[win.ID]
	e.c.mu.Unlock()
	if r.Folders[0] != "Muster GmbH/Server" || w.Folders[0] != "Muster GmbH" {
		t.Errorf("rule %v, window %v", r.Folders, w.Folders)
	}
	if _, _, err := e.c.RenameFolder("Kunde", "X"); err == nil {
		t.Error("unknown folder accepted")
	}
	for _, to := range []string{"", "Muster GmbH/Neu", strings.Repeat("x", 60)} {
		if _, errs, _ := e.c.RenameFolder("Muster GmbH", to); errs["to"] == "" {
			t.Errorf("%q accepted", to)
		}
	}
}

// The same with a real collector: one HTTP 500 for the task list of a node ended the alert about
// its failed backup and sent "Wieder OK".
func TestProxmoxPartialPoll(t *testing.T) {
	e := newEnv(t, Options{})
	pve := fakepve.New()
	t.Cleanup(pve.Close)
	cfg := pve.Config()
	if err := e.c.ImportDevice(model.Device{ID: "pve", Name: "pve", Type: model.TypeProxmox, Host: pve.Host(), Enabled: true, Proxmox: &cfg}); err != nil {
		t.Fatal(err)
	}
	poll := func() model.DeviceStatus {
		t.Helper()
		e.clk.Add(time.Minute)
		if _, err := e.c.PollNow(context.Background(), "pve"); err != nil {
			t.Fatal(err)
		}
		e.wait()
		return e.c.Status("pve")
	}
	backup := func(want string) {
		t.Helper()
		if !slices.ContainsFunc(e.rec.titles(), func(s string) bool { return strings.HasPrefix(s, want) && strings.Contains(s, "Sicherungen") }) {
			t.Fatalf("no %q about the backups: %q", want, e.rec.titles())
		}
	}
	poll()
	backup("Kritisch")
	open, _ := e.st.ActiveAlerts()
	e.rec.reset()

	pve.Fail(http.StatusInternalServerError, "/nodes/pve2/tasks")
	st := poll()
	if b, _ := findCheck(st, "pve:backup"); b.State != model.StateUnknown {
		t.Fatalf("backups: %+v", b)
	}
	if titles := e.rec.titles(); len(titles) > 0 {
		t.Fatalf("sent %q", titles)
	}
	if now, _ := e.st.ActiveAlerts(); len(now) != len(open) {
		t.Fatalf("%d alerts, had %d", len(now), len(open))
	}
	pve.SetHook(nil)
	poll()

	// A node that is offline has its own alert: no second one about the incomplete poll.
	e.rec.reset()
	pve.SetNodeOnline("pve2", false)
	for range partialWarn + 1 {
		st = poll()
	}
	if p, ok := findCheck(st, partialKey); ok && p.State != model.StateOK {
		t.Fatalf("second alert for the offline node: %+v", p)
	}
	offline := 0
	for _, s := range e.rec.titles() {
		if strings.Contains(s, "Abfrage") || strings.HasPrefix(s, "Wieder OK") && strings.Contains(s, "Sicherungen") {
			t.Errorf("unexpected message %q", s)
		}
		if strings.HasPrefix(s, "Kritisch") && strings.Contains(s, "pve2") {
			offline++
		}
	}
	if offline != 1 {
		t.Errorf("messages about the offline node: %q", e.rec.titles())
	}
	kept := 0
	for _, cs := range st.Checks {
		if strings.HasPrefix(cs.Key, "pve:zfs:pve2:") || strings.HasPrefix(cs.Key, "pve:disk:pve2:") {
			kept++
			if cs.State != model.StateUnknown {
				t.Errorf("%s of the offline node: %s", cs.Key, cs.State)
			}
		}
	}
	if kept == 0 {
		t.Error("disks and pools of the offline node are gone")
	}
}
