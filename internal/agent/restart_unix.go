//go:build !windows

package agent

import (
	"io"
	"os"
	"syscall"
)

// RestartSelf replaces the running process with exe (same arguments and PID), so systemd
// keeps tracking the service and nothing has to restart it.
func RestartSelf(exe string) error {
	return syscall.Exec(exe, os.Args, os.Environ())
}

// ConfigureRecovery is a no-op: systemd restarts the unit (Restart=always).
func ConfigureRecovery(string) error { return nil }

// replaceBinary moves the verified new binary over the running one. Renaming within the same
// directory is atomic, exe exists all the time. The old binary stays as <exe>.old until the new
// one has proven itself (Trial).
func replaceBinary(newPath, exe string) error {
	if err := os.Chmod(newPath, 0o755); err != nil {
		return err
	}
	old := oldBinary(exe)
	_ = os.Remove(old)
	if err := os.Link(exe, old); err != nil { // file system without hard links
		if err := copyBinary(exe, old); err != nil {
			return err
		}
	}
	return os.Rename(newPath, exe)
}

func copyBinary(from, to string) error {
	src, err := os.Open(from)
	if err != nil {
		return err
	}
	defer src.Close()
	dst, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o755)
	if err != nil {
		return err
	}
	_, err = io.Copy(dst, src)
	if err == nil {
		err = syncFile(dst)
	}
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(to)
	}
	return err
}

// restoreBinary puts the old binary back in place of a new one that failed.
func restoreBinary(exe string) error { return os.Rename(oldBinary(exe), exe) }

// removeOldBinary deletes the binary the last update kept.
func removeOldBinary(exe string) { _ = os.Remove(oldBinary(exe)) }
