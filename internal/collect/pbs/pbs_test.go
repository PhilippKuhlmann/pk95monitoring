package pbs

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/model"
)

func setup(t *testing.T) (*fakepbs.Server, *Collector, model.Device) {
	t.Helper()
	srv := fakepbs.New()
	t.Cleanup(srv.Close)
	cfg := srv.Config()
	return srv, New(), model.Device{ID: "p1", Name: "PBS", Type: model.TypePBS, Host: srv.Host(), PBS: &cfg}
}

func byKey(list []model.Check) map[string]model.Check {
	m := map[string]model.Check{}
	for _, c := range list {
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

// A host backup that is much smaller than the ones before is judged, a VM group only says so.
func TestGroupSmaller(t *testing.T) {
	now := time.Now()
	snaps := func(typ string) (out []snapshot) {
		for i, gib := range []float64{40, 200, 210, 205} {
			s := snapshot{Type: typ, ID: "x", Time: num(now.Add(-time.Duration(i) * 24 * time.Hour).Unix()), Size: num(gib * (1 << 30))}
			out = append([]snapshot{s}, out...) // any order
		}
		return out
	}
	host := groupChecks("backup", snaps("host"), now)[0]
	if v, ok := metric(host, "backup.shrink"); !ok || v < 80 || v > 81 || !strings.Contains(host.Message, " · nur 40,0 GiB statt üblich 205 GiB") || host.Facts["Sicherungen"] != "4" {
		t.Errorf("host %+v", host)
	}
	vm := groupChecks("backup", snaps("vm"), now)[0]
	if _, ok := metric(vm, "backup.shrink"); ok || !strings.Contains(vm.Message, "statt üblich") {
		t.Errorf("vm %+v", vm)
	}
}

func TestCollect(t *testing.T) {
	srv, c, d := setup(t)
	checks, err := c.Collect(context.Background(), d)
	if err != nil {
		t.Fatal(err)
	}
	m := byKey(checks)
	if s := m["pbs:server"]; s.State != model.StateOK || s.Facts["Version"] != "3.4.2" {
		t.Errorf("server %+v", s)
	}
	ds := m["pbs:ds:backup"]
	if u, ok := metric(ds, "storage.usage"); ds.State != model.StateOK || !ok || u < 68 || u > 69 || ds.Facts["Sicherungsgruppen"] != "5" || ds.Facts["Sicherungen"] != "56" {
		t.Errorf("datastore backup %+v", ds)
	}
	// PBS's own "estimated-full-date" (18 days for offsite) is ignored: the core forecasts
	if off := m["pbs:ds:offsite"]; off.State != model.StateOK || strings.Contains(off.Message, "voll") || off.Facts["Voll voraussichtlich"] != "" {
		t.Errorf("datastore offsite %+v", off)
	}
	if v := m["pbs:verify:backup"]; v.State != model.StateCrit || !strings.Contains(v.Message, "vm/101") || v.Facts["Nicht verifiziert"] != "1" {
		t.Errorf("verify backup %+v", v)
	}
	if v := m["pbs:verify:offsite"]; v.State != model.StateOK || !strings.Contains(v.Message, "1 noch ausstehend") {
		t.Errorf("verify offsite %+v", v)
	}
	vm := m["pbs:group:backup:/vm/100"]
	if a, ok := metric(vm, "group.age"); vm.Name != "vm/100 dc01" || !ok || a < 2.9 || a > 4.1 || vm.Facts["Sicherungen"] != "14" || vm.Facts["Ziel"] != "backup" {
		t.Errorf("group vm/100 %+v", vm)
	}
	if _, ok := metric(vm, "backup.age"); ok {
		t.Error("VM groups must not carry backup.age (Proxmox VE judges guests)")
	}
	host := m["pbs:group:offsite:/host/laptop-gf"]
	if a, ok := metric(host, "backup.age"); !ok || a < 216 {
		t.Errorf("host group %+v", host)
	}
	if ns := m["pbs:group:backup:kunde-a/vm/100"]; ns.Name != "kunde-a: vm/100 app01" || ns.Facts["Namespace"] != "kunde-a" {
		t.Errorf("namespace group %+v", ns)
	}
	// the runs of the last 7 days, oldest first: a failure 4 nights ago and the last one
	if r := m["pbs:task:syncjob:backup:offsite:s-nightly"].Runs; len(r) != 7 || r[2].State != model.StateCrit || r[6].State != model.StateCrit ||
		r[5].State != model.StateOK || !strings.HasPrefix(r[6].Message, "Fehlgeschlagen: connection error") || r[6].End-r[6].Start != 600 {
		t.Errorf("sync runs %+v", r)
	}
	if r := m["pbs:task:garbage_collection:offsite"].Runs; len(r) != 1 { // the running one is no run yet
		t.Errorf("gc runs %+v", r)
	}
	if s := m["pbs:task:syncjob:backup:offsite:s-nightly"]; s.State != model.StateCrit || !strings.Contains(s.Message, "Connection timed out") {
		t.Errorf("sync %+v", s)
	}
	if p := m["pbs:task:prunejob:backup:p-daily"]; p.State != model.StateWarn {
		t.Errorf("prune %+v", p)
	}
	if g := m["pbs:task:garbage_collection:offsite"]; g.State != model.StateOK || !strings.HasPrefix(g.Message, "Läuft gerade") {
		t.Errorf("gc %+v", g)
	}
	if _, ok := m["pbs:task:backup:backup:vm/100"]; ok {
		t.Error("backup tasks are judged per group, not as tasks")
	}
	for _, ch := range checks {
		if !model.BackupCheck(ch.Key) {
			t.Errorf("%s is not a backup check", ch.Key)
		}
	}

	// a removable datastore whose disk is not attached: absent, no snapshot checks
	if u := m["pbs:ds:usb-wechsel"]; !u.Removable || !u.Absent || u.State != model.StateOK || len(u.Metrics) != 0 || !strings.HasPrefix(u.Message, "Nicht angesteckt") {
		t.Errorf("unplugged datastore %+v", u)
	}
	if _, ok := m["pbs:verify:usb-wechsel"]; ok {
		t.Error("an unplugged datastore has no verification check")
	}
	if b := m["pbs:ds:backup"]; b.Removable || b.Absent {
		t.Errorf("fixed datastore %+v", b)
	}

	// a second poll sees a changed task; snapshots come from the cache
	srv.SetTaskStatus("syncjob", "backup:offsite:s-nightly", "OK")
	srv.SetPlugged("usb-wechsel", true)
	checks, err = c.Collect(context.Background(), d)
	if err != nil || byKey(checks)["pbs:task:syncjob:backup:offsite:s-nightly"].State != model.StateOK {
		t.Fatalf("second poll: %v", err)
	}
	if u := byKey(checks)["pbs:ds:usb-wechsel"]; !u.Removable || u.Absent || u.Facts["Wechseldatenträger"] != "ja" {
		t.Errorf("plugged datastore %+v", u)
	} else if v, ok := metric(u, "storage.usage"); !ok || v < 34 || v > 35 {
		t.Errorf("plugged datastore usage %+v", u)
	}
}

func TestDatastoreCheck(t *testing.T) {
	ch := datastoreCheck(dsUsage{Store: "s", Total: 100 * 1 << 30, Used: 42 * 1 << 30, Avail: 58 * 1 << 30}, nil)
	if u, ok := metric(ch, "storage.usage"); ch.State != model.StateOK || !ok || u != 42 || ch.Message != "42 % belegt · 58,0 GiB frei von 100 GiB" {
		t.Errorf("usage %+v", ch)
	}
	if ch := datastoreCheck(dsUsage{Store: "s", Error: "not mounted"}, nil); ch.State != model.StateUnknown {
		t.Errorf("error %+v", ch)
	}
}

func TestErrors(t *testing.T) {
	srv, c, d := setup(t)
	bad := *d.PBS
	bad.Secret = "falsch"
	d.PBS = &bad
	if _, err := c.Collect(context.Background(), d); err == nil || !strings.Contains(err.Error(), "Token abgelehnt") {
		t.Errorf("wrong secret: %v", err)
	}
	wrongFP := srv.Config()
	wrongFP.Fingerprint = strings.Repeat("ab", 32)
	if _, err := Test(context.Background(), srv.Host(), wrongFP); err == nil || !strings.Contains(err.Error(), "Fingerabdruck") {
		t.Errorf("fingerprint: %v", err)
	}
	res, err := Test(context.Background(), srv.Host(), srv.Config())
	if err != nil || res.Version != "3.4.2" || strings.Join(res.Datastores, ",") != "backup,offsite,usb-wechsel" {
		t.Errorf("test %+v %v", res, err)
	}
}
