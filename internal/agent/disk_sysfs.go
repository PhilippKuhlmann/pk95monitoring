package agent

import (
	"os"
	"path/filepath"
	"strings"
)

// sysRemovable looks the device up below class (the sysfs block class, a test directory in
// tests). The sysfs entry of a partition is a directory of its disk, which carries the flag.
func sysRemovable(class, device string) string {
	if !strings.HasPrefix(device, "/dev/") {
		return "" // ZFS datasets, network and pseudo file systems
	}
	if r, err := filepath.EvalSymlinks(device); err == nil {
		device = r // /dev/disk/by-uuid/…, /dev/mapper/… links
	}
	sys, err := filepath.EvalSymlinks(filepath.Join(class, filepath.Base(device)))
	if err != nil {
		return ""
	}
	if strings.Contains(sys, "/usb") {
		return "USB"
	}
	for _, dir := range []string{sys, filepath.Dir(sys)} {
		if b, err := os.ReadFile(filepath.Join(dir, "removable")); err == nil && strings.TrimSpace(string(b)) == "1" {
			return "ja"
		}
	}
	return ""
}
