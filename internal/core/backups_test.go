package core

import (
	"context"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/model"
)

func TestBackupsOverview(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", func(d *model.Device) { d.Group = "Server" })
	e.report(t, id,
		model.Check{Key: "pve:bak:100", Name: "Sicherung VM 100 dc01", Group: "Sicherungen", State: model.StateOK,
			Metrics: []model.Metric{{Name: "backup.age", Instance: "vm/100", Value: 10, Unit: "h"}, {Name: "backup.size", Instance: "vm/100", Value: 5e9, Unit: "B"}},
			Facts:   map[string]string{"Ziel": "pbs01", "Verifiziert": "ja"}},
		model.Check{Key: "veeam:job:x", Name: "Täglich", Group: "Jobs", State: model.StateCrit, Message: "Fehlgeschlagen",
			Metrics: []model.Metric{{Name: "job.age", Instance: "Täglich", Value: 3, Unit: "h"}},
			Facts:   map[string]string{"Ergebnis": "Fehlgeschlagen", "Nächster Lauf": "15.11.2026 22:00", "Typ": "VM-Sicherung"}},
		model.Check{Key: "veeam:repo:r", Name: "Repository NAS", Group: "Repositories", State: model.StateOK,
			Metrics: []model.Metric{{Name: "storage.usage", Instance: "NAS", Value: 71, Unit: "%"}}},
		model.Check{Key: "cpu", Name: "CPU", Group: "System", State: model.StateOK},
	)
	ov := e.c.Backups()
	if len(ov.Rows) != 2 || ov.Rows[0].CheckKey != "veeam:job:x" || ov.Rows[0].Kind != "job" || ov.Rows[0].Result != "Fehlgeschlagen" ||
		ov.Rows[0].Next == "" || ov.Rows[0].JobType != "VM-Sicherung" || *ov.Rows[0].Age != 3 {
		t.Fatalf("rows: %+v", ov.Rows)
	}
	g := ov.Rows[1]
	if g.Kind != "guest" || g.Target != "pbs01" || g.Result != "Verifiziert: ja" || *g.Size != 5e9 || g.Group != "Server" ||
		g.Last != e.clk.Now().Unix()-10*3600 {
		t.Fatalf("guest: %+v", g)
	}
	if len(ov.Storages) != 1 || ov.Storages[0].Name != "NAS" || *ov.Storages[0].Usage != 71 {
		t.Fatalf("storages: %+v", ov.Storages)
	}
}

// Veeam servers are listed under Sicherungen and in the device list; their checks are backup checks.
func TestVeeamServerOnBackupPage(t *testing.T) {
	e := newEnv(t, Options{})
	d := model.Device{ID: "vbr", Name: "Veeam", Type: model.TypeVeeam, Host: "10.0.0.5", Enabled: true,
		Veeam: &model.VeeamConfig{Port: 9419, Username: "m", Password: "p"}}
	if err := e.c.ImportDevice(d); err != nil {
		t.Fatal(err)
	}
	if _, ok := rowOf(e.c.Rows(), "vbr"); !ok {
		t.Fatal("Veeam server not in the device list")
	}
	ov := e.c.Backups()
	if len(ov.Servers) != 1 || ov.Servers[0].ID != "vbr" || ov.Servers[0].Host != "10.0.0.5" {
		t.Fatalf("servers: %+v", ov.Servers)
	}
	for _, k := range []string{"veeam:job:1", "veeam:repo:1", "pve:bak:100", "pve:backup"} {
		if !model.SeparateCheck(k) || alertKind(k) != NotifyBackups {
			t.Errorf("%s not a separate backup check", k)
		}
	}
}

// A Proxmox Backup Server is polled like Veeam: listed under Sicherungen with its datastores,
// groups, jobs and verification. In the device list its backup checks colour it (they are all it has).
func TestPBSOnBackupPage(t *testing.T) {
	e := newEnv(t, Options{})
	srv := fakepbs.New()
	t.Cleanup(srv.Close)
	cfg := srv.Config()
	d := model.Device{ID: "pbs", Name: "PBS", Type: model.TypePBS, Host: srv.Host(), Enabled: true, PBS: &cfg}
	if err := e.c.ImportDevice(d); err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.PollNow(context.Background(), d.ID); err != nil {
		t.Fatal(err)
	}
	if r, ok := rowOf(e.c.Rows(), "pbs"); !ok || r.State != model.StateCrit || r.Checks.Crit == 0 || r.Checks.Warn == 0 || r.Message == "" {
		t.Fatalf("PBS in the device list: %+v", r)
	}
	ov := e.c.Backups()
	if len(ov.Servers) != 1 || ov.Servers[0].Version != "3.4.2" || ov.Servers[0].State != model.StateOK {
		t.Fatalf("servers: %+v", ov.Servers)
	}
	if len(ov.Storages) != 3 || ov.Storages[0].Name != "backup" || ov.Storages[1].State != model.StateWarn || !ov.Storages[2].Absent {
		t.Fatalf("storages: %+v", ov.Storages)
	}
	kinds := map[string]int{}
	for _, r := range ov.Rows {
		kinds[r.Kind]++
		if r.Kind == "group" && r.Age == nil {
			t.Errorf("group without age: %+v", r)
		}
	}
	if kinds["group"] != 8 || kinds["verify"] != 2 || kinds["pbsjob"] != 5 {
		t.Fatalf("kinds %v", kinds)
	}
	if ov.Rows[0].State != model.StateCrit {
		t.Fatalf("worst first: %+v", ov.Rows[0])
	}
	_, errs, _ := e.c.SaveDevice(model.Device{Name: "x", Type: model.TypePBS, Host: "h", PBS: &model.PBSConfig{TokenID: "kaputt", Fingerprint: "zz"}})
	if errs["pbs.token_id"] == "" || errs["pbs.secret"] == "" || errs["pbs.fingerprint"] == "" {
		t.Fatalf("validation %v", errs)
	}
	// an edit without a secret keeps the stored one
	stored, _ := e.c.Device("pbs")
	stored.PBS.Secret = ""
	if _, errs, err := e.c.SaveDevice(stored); err != nil || len(errs) > 0 {
		t.Fatalf("edit: %v %v", errs, err)
	}
	if after, _ := e.c.Device("pbs"); after.PBS.Secret != fakepbs.Secret || after.PBS.Port != srv.Port() {
		t.Fatalf("secret lost: %+v", after.PBS)
	}
}

// Jobs: the Proxmox jobs reported with "pve:backup" (state of their last run) and the Veeam
// and PBS job checks, each with its latest runs; problems first.
func TestBackupJobs(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "pve", nil)
	ok := model.JobRun{Start: 1000, End: 1600, State: model.StateOK, Message: "Erfolgreich"}
	bad := model.JobRun{Start: 90000, End: 90600, State: model.StateCrit, Message: "Fehlgeschlagen: 103 nextcloud"}
	e.report(t, id,
		model.Check{Key: "pve:backup", Name: "Sicherungen", Group: "Sicherungen", State: model.StateCrit, Message: "Sicherung fehlgeschlagen: 103 nextcloud",
			Jobs: []model.BackupJob{
				{ID: "backup-nightly", Name: "Nachtsicherung", Selection: "Alle", Schedule: "01:00", Target: "pbs", Enabled: true, Next: 200000, Runs: []model.JobRun{ok, bad}},
				{ID: "backup-test", Name: "106 testvm", Enabled: false},
				{ID: "backup-new", Name: "Neu", Enabled: true},
			}},
		model.Check{Key: "veeam:job:x", Name: "Täglich", Group: "Jobs", State: model.StateOK, Message: "Erfolgreich · 16.11.2026 22:00 (vor 3 Std.)",
			Facts: map[string]string{"Nächster Lauf": "17.11.2026 22:00", "Typ": "VM-Sicherung", "Ziel": "Repo NAS"}, Runs: []model.JobRun{ok}},
	)
	jobs := e.c.Backups().Jobs
	if len(jobs) != 4 {
		t.Fatalf("jobs %+v", jobs)
	}
	n := jobs[0]
	if n.ID != "backup-nightly" || n.State != model.StateCrit || n.Message != "Fehlgeschlagen: 103 nextcloud" || n.CheckKey != "pve:backup" ||
		n.Last != 90600 || n.NextTS != 200000 || n.Selection != "Alle" || len(n.Runs) != 2 {
		t.Errorf("nightly %+v", n)
	}
	byName := map[string]BackupJob{}
	for _, j := range jobs {
		byName[j.Name] = j
	}
	if j := byName["106 testvm"]; j.Enabled || j.Message != "Deaktiviert" || j.Runs == nil {
		t.Errorf("disabled %+v", j)
	}
	if j := byName["Neu"]; j.State != model.StateUnknown || j.Message != "Kein Lauf in den letzten 35 Tagen" {
		t.Errorf("new %+v", j)
	}
	if j := byName["Täglich"]; j.CheckKey != "veeam:job:x" || j.Next != "17.11.2026 22:00" || j.Target != "Repo NAS" || j.JobType != "VM-Sicherung" ||
		!j.Enabled || len(j.Runs) != 1 || j.Last != 1600 || j.Message != "Erfolgreich" {
		t.Errorf("veeam %+v", j)
	}
}

// A backup of less than half the usual size warns by its default threshold; one that only took longer does not.
func TestSmallBackupWarns(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	bak := func(shrink, longer float64) model.Check {
		return model.Check{Key: "pve:bak:100", Name: "Sicherung VM 100 dc01", Group: "Sicherungen", State: model.StateOK, Message: "Letzte Sicherung",
			Metrics: []model.Metric{{Name: "backup.age", Instance: "vm/100", Value: 10, Unit: "h"}, {Name: "backup.shrink", Instance: "vm/100", Value: shrink, Unit: "%"},
				{Name: "backup.longer", Instance: "vm/100", Value: longer, Unit: "%"}}}
	}
	for _, tc := range []struct {
		shrink, longer float64
		state          string
	}{{0, 0, model.StateOK}, {45, 900, model.StateOK}, {80, 0, model.StateWarn}, {0, 0, model.StateOK}} {
		e.clk.Add(time.Minute)
		e.report(t, id, bak(tc.shrink, tc.longer))
		e.wait()
		if cs := mustCheck(t, e.c.Status(id), "pve:bak:100"); cs.State != tc.state || tc.state == model.StateWarn && !strings.HasPrefix(cs.Reason, "Kleiner als üblich 80 % ≥ 50 %") {
			t.Errorf("%+v: state %s, reason %q", tc, cs.State, cs.Reason)
		}
	}
}
