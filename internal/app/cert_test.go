package app

import (
	"os"
	"path/filepath"
	"testing"
)

// Files the user put there are never replaced, also when only one of them has the right name.
func TestCertKeepsUserFiles(t *testing.T) {
	for _, name := range []string{"key.pem", "cert.pem"} {
		d := t.TempDir()
		p := filepath.Join(d, name)
		if err := os.WriteFile(p, []byte("my own"), 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := loadOrCreateCert(d, ""); err == nil {
			t.Errorf("lone %s: no error", name)
		}
		if b, _ := os.ReadFile(p); string(b) != "my own" {
			t.Errorf("%s was overwritten", name)
		}
	}
	d := t.TempDir()
	for range 2 { // created, then loaded
		if _, err := loadOrCreateCert(d, "mon.example"); err != nil {
			t.Fatal(err)
		}
	}
}
