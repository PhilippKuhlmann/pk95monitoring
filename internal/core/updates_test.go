package core

import (
	"testing"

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
