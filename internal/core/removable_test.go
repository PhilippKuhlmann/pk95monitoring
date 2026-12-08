package core

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/model"
)

func usbDisk(pct float64) model.Check {
	ch := diskAt("/mnt/usb", pct)
	ch.Removable = true
	return ch
}

// setRemovable stores the removable rules of a device.
func (e *env) setRemovable(t *testing.T, id string, rules ...model.RemovableRule) {
	t.Helper()
	d, err := e.c.Device(id)
	if err != nil {
		t.Fatal(err)
	}
	d.Removable = rules
	if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
		t.Fatalf("save: %v %v", fields, err)
	}
}

// A USB disk that is not attached stays as an ok check ("nicht angesteckt") instead of
// vanishing; set to "warn" its absence alerts until it is back.
func TestRemovableDiskAbsent(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.discoveryAgent(t, "backup01")
	e.report(t, id, diskCheck(40), usbDisk(30))
	if cs := mustCheck(t, e.c.Status(id), "disk:/mnt/usb"); cs.State != model.StateOK || cs.Absent || !cs.Removable {
		t.Fatalf("attached: %+v", cs)
	}

	for range 3 {
		e.clk.Add(time.Minute)
		e.report(t, id, diskCheck(40))
	}
	e.wait()
	st := e.c.Status(id)
	cs := mustCheck(t, st, "disk:/mnt/usb")
	if cs.State != model.StateOK || !cs.Absent || !strings.HasPrefix(cs.Message, "Nicht angesteckt – zuletzt gesehen ") || len(cs.Metrics) != 0 || cs.Name != "Festplatte /mnt/usb" {
		t.Fatalf("absent: %+v", cs)
	}
	if len(st.Vanished) != 0 || mustCheck(t, st, model.DiscoveryKey).State != model.StateOK || st.State != model.StateOK {
		t.Fatalf("absent disk counts as vanished: %+v %s", st.Vanished, st.State)
	}
	if got := activeKeys(e); len(got) != 0 {
		t.Fatalf("alerts: %v", got)
	}

	// "Fehlen melden": warn at once, and with the next report
	e.setRemovable(t, id, model.RemovableRule{Match: "disk:/mnt/*", Absent: model.AbsentWarn})
	if cs := mustCheck(t, e.c.Status(id), "disk:/mnt/usb"); cs.State != model.StateWarn || cs.Reason == "" {
		t.Fatalf("warn after save: %+v", cs)
	}
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(40))
	e.wait()
	if cs := mustCheck(t, e.c.Status(id), "disk:/mnt/usb"); cs.State != model.StateWarn || !cs.Absent {
		t.Fatalf("warn: %+v", cs)
	}
	if got := activeKeys(e); !slices.Equal(got, []string{"disk:/mnt/usb"}) {
		t.Fatalf("alerts: %v", got)
	}

	// attached again: monitored as before, the alert ends
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(40), usbDisk(31))
	e.wait()
	if cs := mustCheck(t, e.c.Status(id), "disk:/mnt/usb"); cs.State != model.StateOK || cs.Absent || len(cs.Metrics) != 1 {
		t.Fatalf("back: %+v", cs)
	}
	if got := activeKeys(e); len(got) != 0 {
		t.Fatalf("alerts after it is back: %v", got)
	}
}

// A disk the agent does not recognise as removable vanishes as before, until it is marked as
// a removable medium: then it stays as absent.
func TestRemovableByRule(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.discoveryAgent(t, "backup02")
	e.report(t, id, diskCheck(40), diskAt("/backup", 10))
	for range 2 {
		e.clk.Add(time.Minute)
		e.report(t, id, diskCheck(40))
	}
	if st := e.c.Status(id); len(st.Vanished) != 1 || mustCheck(t, st, model.DiscoveryKey).State != model.StateWarn {
		t.Fatalf("not vanished: %+v", st.Vanished)
	}

	e.setRemovable(t, id, model.RemovableRule{Match: "disk:/backup"})
	st := e.c.Status(id)
	if len(st.Vanished) != 0 || mustCheck(t, st, model.DiscoveryKey).State != model.StateOK {
		t.Fatalf("still vanished after marking it removable: %+v", st.Vanished)
	}
	if d, _ := e.c.Device(id); d.Removable[0].Absent != model.AbsentOK {
		t.Fatalf("default absence: %+v", d.Removable)
	}
	// a vanished check cannot be removed while it counts as removable
	if _, rm, _ := e.c.Discovery(id, nil, []string{"disk:/backup"}); rm != 0 {
		t.Fatal("removed a removable check")
	}
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(40))
	if cs := mustCheck(t, e.c.Status(id), "disk:/backup"); cs.State != model.StateOK || !cs.Absent {
		t.Fatalf("absent: %+v", cs)
	}

	// invalid settings
	d, _ := e.c.Device(id)
	d.Removable = []model.RemovableRule{{Match: " "}, {Match: "disk:/a", Absent: "crit"}, {Match: "disk:/a"}}
	if _, fields, _ := e.c.SaveDevice(d); fields["removable.0.match"] == "" || fields["removable.1.absent"] == "" || fields["removable.2.match"] == "" {
		t.Fatalf("validation: %v", fields)
	}
}

// A removable PBS datastore whose disk is not attached is ok (or a warning when set so), and
// marked absent on the backup page.
func TestRemovableDatastore(t *testing.T) {
	e := newEnv(t, Options{})
	srv := fakepbs.New()
	t.Cleanup(srv.Close)
	cfg := srv.Config()
	d := model.Device{ID: "pbs", Name: "PBS", Type: model.TypePBS, Host: srv.Host(), Enabled: true, PBS: &cfg}
	if err := e.c.ImportDevice(d); err != nil {
		t.Fatal(err)
	}
	poll := func() model.CheckStatus {
		t.Helper()
		e.clk.Add(time.Minute)
		if _, err := e.c.PollNow(context.Background(), d.ID); err != nil {
			t.Fatal(err)
		}
		e.wait()
		return mustCheck(t, e.c.Status(d.ID), "pbs:ds:usb-wechsel")
	}
	if cs := poll(); cs.State != model.StateOK || !cs.Absent {
		t.Fatalf("unplugged: %+v", cs)
	}
	ov := e.c.Backups()
	i := slices.IndexFunc(ov.Storages, func(s BackupStorage) bool { return s.Name == "usb-wechsel" })
	if i < 0 || !ov.Storages[i].Absent || ov.Storages[i].Usage != nil {
		t.Fatalf("storages: %+v", ov.Storages)
	}

	e.setRemovable(t, d.ID, model.RemovableRule{Match: "pbs:ds:usb-wechsel", Absent: model.AbsentWarn})
	if cs := poll(); cs.State != model.StateWarn {
		t.Fatalf("warn: %+v", cs)
	}
	if !slices.Contains(activeKeys(e), "pbs:ds:usb-wechsel") {
		t.Fatalf("alerts: %v", activeKeys(e))
	}
	srv.SetPlugged("usb-wechsel", true)
	if cs := poll(); cs.State != model.StateOK || cs.Absent {
		t.Fatalf("plugged: %+v", cs)
	}
	if slices.Contains(activeKeys(e), "pbs:ds:usb-wechsel") {
		t.Fatal("the alert did not end")
	}
}
