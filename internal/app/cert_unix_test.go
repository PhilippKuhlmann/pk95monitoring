//go:build unix

package app

import (
	"os/signal"
	"syscall"
	"testing"
)

// A disk that was full at the first start leaves no half pair: it would stop every later start.
func TestCertAfterFullDisk(t *testing.T) {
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
