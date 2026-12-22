package core

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/backup"
)

func backupEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t, Options{DataDir: t.TempDir()})
	if _, err := e.st.CreateUser("admin", "x"); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) backupTick(t *testing.T) int {
	t.Helper()
	e.c.serverBackupTick(context.Background())
	e.c.running.Wait()
	list, err := backup.List(e.c.Opt.DataDir)
	if err != nil {
		t.Fatal(err)
	}
	return len(list)
}

func TestPlannedBackup(t *testing.T) {
	e := backupEnv(t) // 10:00, never backed up: the time at 03:00 is made up for
	if n := e.backupTick(t); n != 1 {
		t.Fatalf("%d backups after the first tick", n)
	}
	if n := e.backupTick(t); n != 1 {
		t.Fatalf("%d backups: twice for one planned time", n)
	}
	if err, _ := e.c.SetServerBackup(ServerBackupPlan{Enabled: true, Time: "3:30", Keep: 2}); err != nil {
		t.Fatal(err)
	}
	info, err := e.c.ServerBackup()
	if err != nil || info.Time != "03:30" || info.Last == 0 || info.Running || len(info.Files) != 1 ||
		!time.Unix(info.Next, 0).Equal(time.Date(2026, 11, 12, 3, 30, 0, 0, time.Local)) {
		t.Fatalf("info %+v %v", info, err)
	}
	e.clk.Add(17*time.Hour + 29*time.Minute) // 03:29
	if n := e.backupTick(t); n != 1 {
		t.Fatalf("%d backups before the planned time", n)
	}
	for i := range 3 { // two are kept
		e.clk.Add(time.Minute)
		if n := e.backupTick(t); n != 2 {
			t.Fatalf("day %d: %d backups", i, n)
		}
		e.clk.Add(24*time.Hour - time.Minute)
	}
	e.clk.Add(-60 * 24 * time.Hour) // the clock was wrong and is set back
	if e.backupTick(t); e.c.serverBackupDue() {
		t.Error("no backup after the clock was set back")
	}
	if len(e.rec.titles()) != 0 {
		t.Errorf("notifications %v", e.rec.titles())
	}

	e.c.SetServerBackup(ServerBackupPlan{Time: "03:30", Keep: 2})
	e.clk.Add(48 * time.Hour)
	if e.c.serverBackupDue() {
		t.Error("due although switched off")
	}
	if errs, _ := e.c.SetServerBackup(ServerBackupPlan{Time: "x", Keep: 0}); errs["time"] == "" || errs["keep"] == "" {
		t.Errorf("field errors %v", errs)
	}
}

func TestBackupNotBeforeSetupNorInPublicDemo(t *testing.T) {
	e := newEnv(t, Options{DataDir: t.TempDir()})
	if e.c.serverBackupDue() {
		t.Error("backup of an empty server")
	}
	d := newEnv(t, Options{DataDir: t.TempDir(), Public: true})
	d.st.CreateUser("demo", "x")
	if d.c.serverBackupDue() {
		t.Error("backup in the public demo")
	}
}

// A failed backup is notified once per planned time, tried again every hour, and its end is told.
func TestBackupFailureNotifies(t *testing.T) {
	e := backupEnv(t)
	block := backup.Dir(e.c.Opt.DataDir) // a file where the directory belongs
	if err := os.WriteFile(block, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	tick := func() { e.c.serverBackupTick(context.Background()); e.c.running.Wait(); e.c.notifyWG.Wait() }
	tick()
	tick()
	e.clk.Add(2 * time.Hour)
	tick()
	wantTitles(t, "failing", e.rec.titles(), "Sicherung des Monitorings fehlgeschlagen")
	e.clk.Add(24 * time.Hour)
	tick()
	if n := len(e.rec.titles()); n != 2 {
		t.Errorf("next day: %v", e.rec.titles())
	}
	os.Remove(block)
	tick() // within the hour after the failure
	if n := len(e.rec.titles()); n != 2 {
		t.Errorf("tried again too soon: %v", e.rec.titles())
	}
	e.clk.Add(time.Hour)
	tick()
	if l := e.rec.titles(); len(l) != 3 || !strings.Contains(l[2], "funktioniert wieder") {
		t.Errorf("after the repair: %v", l)
	}
	if r := e.c.serverBackupRun(); r.Error != "" || r.Warned != 0 {
		t.Errorf("run %+v", r)
	}
}

func TestRestoreBackup(t *testing.T) {
	e := backupEnv(t)
	f, err := e.c.BackupNow(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	open := func() *os.File {
		h, _, err := backup.Open(e.c.Opt.DataDir, f.Name)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { h.Close() })
		return h
	}
	e.c.lockBackup()
	if _, err := e.c.BackupNow(context.Background()); !errors.Is(err, ErrBackupBusy) {
		t.Errorf("second backup: %v", err)
	}
	if err := e.c.RestoreBackup(context.Background(), open(), "", true, "x"); !errors.Is(err, ErrBackupBusy) {
		t.Errorf("restore during a backup: %v", err)
	}
	e.c.unlockBackup()
	pending := filepath.Join(e.c.Opt.DataDir, "restore")
	if err := e.c.RestoreBackup(context.Background(), strings.NewReader("hello"), "", true, "x"); err == nil {
		t.Error("garbage restored")
	}
	if _, err := os.Stat(pending); err == nil {
		t.Error("refused restore prepared")
	}
	for range 5 {
		if err := e.c.RestoreBackup(context.Background(), open(), "", true, "x"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := os.Stat(pending); err != nil {
		t.Error("restore not prepared")
	}
	n := 0
	list, _ := backup.List(e.c.Opt.DataDir)
	for _, f := range list {
		if f.Kind == backup.KindRestore {
			n++
		}
	}
	if n != keepBeforeRestore {
		t.Errorf("%d backups of the state before", n)
	}
}
