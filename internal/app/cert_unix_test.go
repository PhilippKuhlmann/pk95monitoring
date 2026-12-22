//go:build unix

package app

import (
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"
	"testing"
)

// A disk that was full at the first start leaves no half pair: it would stop every later start.
func TestCertAfterFullDisk(t *testing.T) {
	// In a process of its own: the limit counts for the whole process, also for the log "go test"
	// writes for its cache at any time.
	if os.Getenv("PK95MON_TEST_FULL_DISK") == "" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestCertAfterFullDisk$", "-test.v")
		cmd.Env = append(os.Environ(), "PK95MON_TEST_FULL_DISK=1")
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("%v\n%s", err, out)
		}
		if strings.Contains(string(out), "--- SKIP") {
			t.Skip(string(out))
		}
		return
	}
	d := t.TempDir()
	signal.Ignore(syscall.SIGXFSZ)
	defer signal.Reset(syscall.SIGXFSZ)
	var old syscall.Rlimit
	if err := syscall.Getrlimit(syscall.RLIMIT_FSIZE, &old); err != nil {
		t.Skip(err)
	}
	none := old
	none.Cur = 0 // no file may grow, as on a full disk
	if err := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &none); err != nil {
		t.Skip(err)
	}
	_, err := loadOrCreateCert(d, "")
	if e := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &old); e != nil {
		t.Fatal(e)
	}
	if err == nil {
		t.Fatal("created without space")
	}
	if _, err := loadOrCreateCert(d, ""); err != nil {
		t.Errorf("start with space again: %v", err)
	}
}
