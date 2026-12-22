package store

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"pk95monitoring/internal/model"
)

// A schema change keeps the state before it: the rollback of an update restores only the image.
func TestBackupBeforeMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	old := len(migrations) - 1
	for _, m := range append(migrations[:old:old], fmt.Sprintf("PRAGMA user_version = %d", old),
		"INSERT INTO settings (key, value) VALUES ('x', '7')") {
		if _, err := db.Exec(m); err != nil {
			t.Fatal(err)
		}
	}
	db.Close()
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	fi, err := os.Stat(backupPath(path))
	if err != nil {
		t.Fatal(err)
	}
	if fi.Mode().Perm() != 0o600 {
		t.Errorf("backup mode = %v", fi.Mode().Perm())
	}
	b, err := sql.Open("sqlite", "file:"+backupPath(path))
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	var v int
	var x string
	if err := b.QueryRow("PRAGMA user_version").Scan(&v); err != nil || v != old {
		t.Fatalf("backup schema = %d, %v, want %d", v, err, old)
	}
	if err := b.QueryRow("SELECT value FROM settings WHERE key = 'x'").Scan(&x); err != nil || x != "7" {
		t.Fatalf("backup data = %q, %v", x, err)
	}

	// without a schema change there is no new backup
	if err := os.Remove(backupPath(path)); err != nil {
		t.Fatal(err)
	}
	if s, err = Open(path); err != nil {
		t.Fatal(err)
	}
	// a database of a newer server still opens: the previous image must run after a rollback
	if _, err := s.db.Exec(fmt.Sprintf("PRAGMA user_version = %d", len(migrations)+1)); err != nil {
		t.Fatal(err)
	}
	s.Close()
	if s, err = Open(path); err != nil {
		t.Fatalf("newer database: %v", err)
	}
	s.Close()
	if _, err := os.Stat(backupPath(path)); !os.IsNotExist(err) {
		t.Fatalf("backup without a schema change: %v", err)
	}
}

func TestAlertProgress(t *testing.T) {
	s := newStore(t)
	id, err := s.OpenAlert(model.Alert{DeviceID: "a", CheckKey: "cpu", Severity: model.StateWarn, Started: 100})
	if err != nil {
		t.Fatal(err)
	}
	list, err := s.ActiveAlerts()
	if err != nil || len(list) != 1 || list[0].Progress.Known {
		t.Fatalf("new alert: %+v %v", list, err)
	}
	p := model.AlertProgress{Known: true, Notified: 5, Peak: model.StateCrit, Rules: map[string]model.RuleProgress{"r": {Sent: true, Held: true, First: 3}}}
	if err := s.SetAlertProgress(id, p); err != nil {
		t.Fatal(err)
	}
	if list, err = s.ActiveAlerts(); err != nil || len(list) != 1 || !list[0].Progress.Known || list[0].Progress.Rules["r"] != p.Rules["r"] {
		t.Fatalf("stored progress: %+v %v", list, err)
	}
	if err := s.SetAlertProgress(99, p); err != ErrNotFound {
		t.Fatalf("unknown alert: %v", err)
	}
}
