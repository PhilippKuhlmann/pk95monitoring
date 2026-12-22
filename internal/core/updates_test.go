package core

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

// Update checks of a system can be switched off centrally: they vanish with their alerts, the
// agent is told not to search, and they return when switched on again.
func TestUpdateSettings(t *testing.T) {
	e := newEnv(t, Options{})
	win := e.agentDevice(t, "dc01", func(d *model.Device) { d.Agent.OS = "windows" })
	lin := e.agentDevice(t, "db01", nil)
	up := model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: model.StateWarn, Message: "Neustart erforderlich"}
	e.winReport(t, win, diskCheck(40), up)
	if r := e.report(t, lin, diskCheck(40), up); r.SkipUpdates || len(e.c.Updates()) != 2 || e.c.open[alertKey(win, "updates")] == nil {
		t.Fatalf("default: %+v, %d rows", r, len(e.c.Updates()))
	}
	e.wait()
	e.rec.reset()

	save := func(u UpdateSettings) {
		t.Helper()
		s := e.c.Settings()
		s.Updates = u
		if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
			t.Fatal(errs, err)
		}
	}
	save(UpdateSettings{Linux: true, Proxmox: true})
	rows := e.c.Updates()
	if len(rows) != 1 || rows[0].DeviceID != lin || e.c.open[alertKey(win, "updates")] != nil || e.c.open[alertKey(lin, "updates")] == nil {
		t.Fatalf("Windows off: %+v", rows)
	}
	if st := e.c.Status(win); st.State != model.StateOK {
		t.Errorf("state %s", st.State)
	}
	// an older agent still reports the check
	if r := e.winReport(t, win, diskCheck(40), up); !r.SkipUpdates || len(e.c.Updates()) != 1 {
		t.Errorf("report while off: %+v", r)
	}
	e.wait()
	if l := e.rec.msgs; len(l) != 0 {
		t.Errorf("notifications for the switch: %+v", l)
	}
	save(UpdateSettings{Windows: true, Linux: true, Proxmox: true})
	if r := e.winReport(t, win, diskCheck(40), up); r.SkipUpdates || len(e.c.Updates()) != 2 {
		t.Errorf("on again: %+v", r)
	}
}

func TestUpdateSettingsWatches(t *testing.T) {
	off := UpdateSettings{}
	for _, tc := range []struct {
		typ, os, key string
		want         bool
	}{
		{model.TypeAgent, "windows", "updates", false},
		{model.TypeAgent, "linux", "updates", false},
		{model.TypeAgent, "linux", "disk:/", true},
		{model.TypeProxmox, "", "pve:updates:pve1", false},
		{model.TypeProxmox, "", "pve:node:pve1", true},
		{model.TypeOPNsense, "", "updates", true}, // firmware
	} {
		if got := off.watches(tc.typ, tc.os, tc.key); got != tc.want {
			t.Errorf("%s %s %s: %v", tc.typ, tc.os, tc.key, got)
		}
		if !DefaultSettings().Updates.watches(tc.typ, tc.os, tc.key) {
			t.Errorf("default %s %s %s is off", tc.typ, tc.os, tc.key)
		}
	}
}

// Updates to install are an information: no alert, no message, the device stays ok. Security
// updates and a pending reboot are warnings as before.
func TestPendingUpdatesAreInfo(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	report := func(state string, pending, security float64) model.CheckStatus {
		t.Helper()
		e.clk.Add(time.Minute)
		e.report(t, id, diskCheck(10), model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: state, Message: "Text",
			Metrics: []model.Metric{{Name: "updates.pending", Value: pending}, {Name: "updates.security", Value: security}}})
		e.wait()
		return mustCheck(t, e.c.Status(id), "updates")
	}
	quiet := func(what string, sent int) {
		t.Helper()
		if got := e.rec.titles(); len(e.c.open) != 0 || len(got) != sent || e.c.Status(id).State != model.StateOK {
			t.Errorf("%s: open %v, sent %v, device %s", what, activeKeys(e), got, e.c.Status(id).State)
		}
	}
	if cs := report(model.StateOK, 0, 0); cs.State != model.StateOK {
		t.Errorf("up to date: %+v", cs)
	}
	if cs := report(model.StateOK, 4, 0); cs.State != model.StateInfo || cs.Reason != "" {
		t.Errorf("pending: %+v", cs)
	}
	quiet("pending", 0)
	if r, _ := rowOf(e.c.Rows(), id); r.Checks.Info != 1 || r.Checks.OK != 4 || r.Checks.Warn != 0 { // disk, reach, inventory, updates
		t.Errorf("counts %+v", r.Checks)
	}
	ov, err := e.c.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if ov.Totals.ChecksWarn != 0 || ov.Totals.ChecksUnknown != 0 || ov.Outlook.Updates.State != model.StateOK || ov.Outlook.Updates.Pending != 1 {
		t.Errorf("overview %+v, %+v", ov.Totals, ov.Outlook.Updates)
	}
	if cs := report(model.StateOK, 4, 1); cs.State != model.StateWarn {
		t.Errorf("security: %+v", cs)
	}
	if len(e.c.open) != 1 {
		t.Errorf("security: open %v", activeKeys(e))
	}
	// Only the others are left: the alert ends, and its message does not claim all is done.
	if cs := report(model.StateOK, 3, 0); cs.State != model.StateInfo {
		t.Errorf("rest: %+v", cs)
	}
	quiet("rest", 2)
	if got := e.rec.titles(); !strings.HasPrefix(got[len(got)-1], "Nur noch Info: srv") {
		t.Errorf("titles %v", got)
	}
	if cs := report(model.StateWarn, 3, 0); cs.State != model.StateWarn {
		t.Errorf("reboot: %+v", cs)
	}
	// Who wants to be warned about every update sets a threshold.
	report(model.StateOK, 0, 0)
	d, _ := e.c.Device(id)
	d.Thresholds = []model.Threshold{{Metric: "updates.pending", Warn: ptr(1)}}
	if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
		t.Fatal(err, fields)
	}
	if cs := report(model.StateOK, 1, 0); cs.State != model.StateWarn || e.c.Status(id).State != model.StateWarn {
		t.Errorf("threshold: %+v", cs)
	}
}

// Whether updates to install are an information or a warning is chosen for all devices and can
// differ for one of them. Security updates have a threshold of their own: they warn until it is off.
func TestPendingUpdatesWarnOrInfo(t *testing.T) {
	e := newEnv(t, Options{})
	a, b := e.agentDevice(t, "a", nil), e.agentDevice(t, "b", func(d *model.Device) {
		d.Thresholds = []model.Threshold{{Metric: "updates.pending", Disabled: true}}
	})
	set := e.c.Settings()
	set.Thresholds = []model.Threshold{{Metric: "updates.pending", Warn: ptr(1)}}
	if errs, err := e.c.SaveSettings(set); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	state := func(id string, security float64) string {
		t.Helper()
		e.clk.Add(time.Minute)
		e.report(t, id, model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: model.StateOK, Message: "Text",
			Metrics: []model.Metric{{Name: "updates.pending", Value: 2}, {Name: "updates.security", Value: security}}})
		return mustCheck(t, e.c.Status(id), "updates").State
	}
	if got := state(a, 0); got != model.StateWarn {
		t.Errorf("warning for all: %s", got)
	}
	if got := state(b, 0); got != model.StateInfo {
		t.Errorf("information for one device: %s", got)
	}
	if got := state(b, 1); got != model.StateWarn {
		t.Errorf("security updates: %s", got)
	}
	e.wait()
	open := len(e.c.open)
	d, _ := e.c.Device(b)
	d.Thresholds = append(d.Thresholds, model.Threshold{Metric: "updates.security", Disabled: true})
	if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
		t.Fatal(err, fields)
	}
	if got := state(b, 1); got != model.StateInfo {
		t.Errorf("security updates as information: %s", got)
	}
	e.wait()
	if len(e.c.open) != open-1 || e.c.Status(b).State != model.StateOK {
		t.Errorf("the alert stays: %v, device %s", activeKeys(e), e.c.Status(b).State)
	}
}

// A status page never tells customers that a system lacks updates, neither now nor in its history.
func TestStatusPageLeavesOutUpdates(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	p, errs, err := e.c.SaveStatusPage(StatusPage{Name: "Kunde", Enabled: true,
		Components: []StatusComponent{{Name: "Server", Mode: StatusAll, Devices: []string{id}}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	upd := model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: model.StateWarn, Message: "Neustart erforderlich"}
	public := func(want string) PublicComponent {
		t.Helper()
		pub, err := e.c.PublicStatus(context.Background(), p.Token)
		if err != nil || len(pub.Components) != 1 {
			t.Fatalf("%v %+v", err, pub)
		}
		if pub.Components[0].State != want {
			t.Errorf("state %s, want %s", pub.Components[0].State, want)
		}
		return pub.Components[0]
	}
	e.report(t, id, diskCheck(10), upd)
	e.clk.Add(30 * time.Hour)
	e.report(t, id, diskCheck(10), upd)
	if st := e.c.Status(id).State; st != model.StateWarn {
		t.Fatalf("device %s", st)
	}
	for _, b := range public(PubOK).History {
		if b.State == PubWarn || b.State == PubCrit {
			t.Errorf("history %+v", b)
		}
	}
	// any other problem still shows, since it began itself
	e.report(t, id, diskCheck(90), upd)
	began := e.clk.Now().Unix()
	e.clk.Add(time.Minute) // the page is cached for a moment
	if pc := public(PubWarn); pc.Since != began {
		t.Errorf("since %d, want %d", pc.Since, began)
	}
}
