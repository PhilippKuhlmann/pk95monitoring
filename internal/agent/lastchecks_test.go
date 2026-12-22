package agent

import (
	"errors"
	"testing"
	"time"

	"github.com/shirou/gopsutil/v4/disk"

	"pk95monitoring/internal/addc"
	"pk95monitoring/internal/hyperv"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/mssql"
	"pk95monitoring/internal/smart"
)

func states(cs []model.Check) map[string]string {
	m := map[string]string{}
	for _, c := range cs {
		m[c.Key] = c.State
	}
	return m
}

func wantStates(t *testing.T, name string, cs []model.Check, want map[string]string) {
	t.Helper()
	got := states(cs)
	if len(got) != len(want) || len(cs) != len(want) {
		t.Errorf("%s: %v, want %v", name, got, want)
		return
	}
	for k, st := range want {
		if got[k] != st {
			t.Errorf("%s: %s is %q, want %q", name, k, got[k], st)
		}
	}
}

// TestFailedProbeKeepsChecksUnknown: the server closes the alert of a missing check, so a
// failed probe reports all its former checks as unknown.
func TestFailedProbeKeepsChecksUnknown(t *testing.T) {
	now := time.Now()
	boom := errors.New("Zeitüberschreitung")
	var l lastChecks
	wantStates(t, "first error", l.update(hyperv.Checks(hyperv.Report{}, boom, now), boom), map[string]string{"hv:host": "unknown"})

	r := hyperv.Report{Available: true, VMs: []hyperv.VM{{ID: "a", Name: "a", State: "Running", Mem: 1}, {ID: "b", Name: "b", State: "Off", AutoStart: "Start"}}}
	good := map[string]string{"hv:host": "ok", "hv:vm:a": "ok", "hv:vm:b": "crit"}
	wantStates(t, "good", l.update(hyperv.Checks(r, nil, now), nil), good)
	for range 3 {
		out := l.update(hyperv.Checks(r, boom, now), boom)
		wantStates(t, "failed", out, map[string]string{"hv:host": "unknown", "hv:vm:a": "unknown", "hv:vm:b": "unknown"})
		for _, c := range out {
			if len(c.Metrics) > 0 || c.Message == "" || c.Name == "" {
				t.Errorf("stale values sent: %+v", c)
			}
		}
	}
	wantStates(t, "good again", l.update(hyperv.Checks(r, nil, now), nil), good)
	// a check that is really gone disappears with the next good result
	r.VMs = r.VMs[:1]
	wantStates(t, "VM deleted", l.update(hyperv.Checks(r, nil, now), nil), map[string]string{"hv:host": "ok", "hv:vm:a": "ok"})

	// A failing query on a host without the role adds nothing.
	var none lastChecks
	none.update(hyperv.Checks(hyperv.Report{}, nil, now), nil)
	wantStates(t, "no Hyper-V", none.update(hyperv.Checks(hyperv.Report{}, boom, now), boom), nil)

	// The error-only key "mssql" does not appear next to the known instances.
	var sql lastChecks
	sr := mssql.Report{Available: true, Instances: []mssql.Instance{{Name: "ERP", Service: &mssql.Service{Status: "Running"}, Version: "16.0.1", Engine: 2}}}
	sql.update(mssql.Checks(sr, nil, now), nil, sr.Unread()...)
	wantStates(t, "mssql", sql.update(mssql.Checks(sr, boom, now), boom), map[string]string{"mssql:erp": "unknown"})
}

// TestPartlyReadProbeKeepsChecksUnknown: the same when a probe works but cannot read a part.
func TestPartlyReadProbeKeepsChecksUnknown(t *testing.T) {
	now := time.Now()
	run := &mssql.Service{Status: "Running", Start: "Automatic"}
	inst := func(name string) mssql.Instance {
		return mssql.Instance{Name: name, Service: run, Agent: run, Version: "16.0.1", Engine: 2,
			Databases: []mssql.Database{{Name: "db", State: "SUSPECT", Recovery: "SIMPLE", LastFull: now.Unix()}},
			Jobs:      []mssql.Job{{Name: "job", Enabled: true, Status: 0}}}
	}
	var l lastChecks
	report := func(in ...mssql.Instance) []model.Check {
		r := mssql.Report{Available: true, Instances: in}
		return l.update(mssql.Checks(r, nil, now), nil, r.Unread()...)
	}
	report(inst("ERP"), inst("CRM"))
	denied := inst("ERP")
	denied.Error, denied.Databases, denied.Jobs = "Login failed", nil, nil
	for range 2 {
		wantStates(t, "login denied", report(denied, inst("CRM")), map[string]string{
			"mssql:erp": "warn", "mssql:db:erp/db": "unknown", "mssql:job:erp/job": "unknown",
			"mssql:crm": "ok", "mssql:db:crm/db": "crit", "mssql:job:crm/job": "crit"})
	}
	noJobs := inst("ERP")
	noJobs.JobsError, noJobs.Jobs = "permission was denied", nil
	wantStates(t, "jobs denied", report(noJobs), map[string]string{
		"mssql:erp": "ok", "mssql:db:erp/db": "crit", "mssql:job:erp": "warn", "mssql:job:erp/job": "unknown"})
	stopped := inst("ERP")
	stopped.Service = &mssql.Service{Status: "Stopped", Start: "Automatic"}
	wantStates(t, "stopped", report(stopped), map[string]string{
		"mssql:erp": "crit", "mssql:db:erp/db": "unknown", "mssql:job:erp/job": "unknown"})
	wantStates(t, "uninstalled", report(), nil)

	var ad lastChecks
	dc := addc.Report{Available: true, Domain: "a.b", Hostname: "DC1", PDC: "DC1",
		Replication: []addc.Link{{Partner: "CN=NTDS Settings,CN=DC02", Partition: "DC=a", Result: 1722, Failures: 3, LastSuccess: now.Unix()}}}
	ad.update(addc.Checks(dc, nil, now), nil, dc.Unread()...)
	dc.Replication, dc.Errors = nil, []string{"Der Server ist nicht funktionstüchtig"}
	for _, domain := range []string{"a.b", ""} { // only the replication query failed / the module did not load
		dc.Domain = domain
		got := states(ad.update(addc.Checks(dc, nil, now), nil, dc.Unread()...))
		if got["ad:repl:dc02"] != model.StateUnknown || got["ad:dc"] != model.StateUnknown {
			t.Errorf("domain %q: %v", domain, got)
		}
		if _, ok := got["ad:repl:-"]; ok {
			t.Errorf("domain %q: failed query reported as the only DC", domain)
		}
	}
}

func TestUnreadDisks(t *testing.T) {
	known := map[smart.Device]knownDisk{{Path: "/dev/sda"}: {label: "sda", disk: smart.Disk{Serial: "S1", Health: "PASSED", Values: smart.Values{V: map[string]float64{"smart.hours": 5}}}}}
	if ch := diskHealthChecks(known); len(ch) != 1 || ch[0].Unreadable {
		t.Fatalf("read disk %+v", ch)
	}
	if ch := diskHealthChecks(unreadDisks(known)); len(ch) != 1 || ch[0].Key != "smart:S1" || !ch[0].Unreadable {
		t.Errorf("unread disk %+v", ch)
	}
	if known[smart.Device{Path: "/dev/sda"}].unread {
		t.Error("cached value changed")
	}
}

// TestUnreadableMountStays: a disk that is still mounted but does not answer any more is
// reported as unreadable instead of being left out.
func TestUnreadableMountStays(t *testing.T) {
	part := func(mount string) disk.PartitionStat {
		return disk.PartitionStat{Device: "/dev" + mount, Mountpoint: mount, Fstype: "xfs", Opts: []string{"rw"}}
	}
	dead := map[string]error{}
	usage := func(mount string) (*disk.UsageStat, error) {
		if err := dead[mount]; err != nil {
			return nil, err
		}
		return &disk.UsageStat{Total: 100, Used: 98, Free: 2, UsedPercent: 98}, nil
	}
	var c Collector
	dead["/cd"] = errors.New("no medium found")
	parts := []disk.PartitionStat{part("/"), part("/cd"), part("/data")}
	good := map[string]string{"disk:/": "ok", "disk:/data": "ok"}
	wantStates(t, "good", c.mountChecks(parts, usage), good)
	dead["/data"] = errors.New("input/output error")
	for range 3 { // also when the last report had no values already
		out := c.mountChecks(parts, usage)
		wantStates(t, "dead", out, map[string]string{"disk:/": "ok", "disk:/data": "unknown"})
		if ch := out[1]; !ch.Unreadable || len(ch.Metrics) != 0 || ch.Name != "Festplatte /data" || ch.Message != "Nicht lesbar: input/output error" {
			t.Errorf("dead disk: %+v", ch)
		}
	}
	delete(dead, "/data")
	if out := c.mountChecks(parts, usage); out[1].Unreadable || len(out[1].Metrics) == 0 {
		t.Errorf("back: %+v", out[1])
	}
	// Unmounted is not dead, and a medium that was taken out is not either.
	wantStates(t, "unmounted", c.mountChecks(parts[:2], usage), map[string]string{"disk:/": "ok"})
	c.disks.checks[0].Removable = true
	dead["/"] = errors.New("no medium found")
	wantStates(t, "removed", c.mountChecks(parts[:1], usage), nil)
}
