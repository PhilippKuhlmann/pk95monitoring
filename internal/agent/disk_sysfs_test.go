package agent

import (
	"os"
	"path/filepath"
	"testing"
)

// TestSysRemovable builds a sysfs-like tree: sdb on a USB bus, sdc flagged removable, sda a
// fixed SATA disk, each with a partition below its disk directory.
func TestSysRemovable(t *testing.T) {
	root := t.TempDir()
	class := filepath.Join(root, "class")
	disks := map[string]string{
		"sda": "devices/pci0000:00/0000:00:17.0/ata1/host0/target0:0:0/0:0:0:0/block/sda",
		"sdb": "devices/pci0000:00/0000:00:14.0/usb2/2-1/2-1:1.0/host6/target6:0:0/6:0:0:0/block/sdb",
		"sdc": "devices/platform/mmc0/block/sdc",
	}
	flag := map[string]string{"sda": "0", "sdb": "0", "sdc": "1"}
	for name, dir := range disks {
		part := filepath.Join(root, dir, name+"1")
		if err := os.MkdirAll(part, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, dir, "removable"), []byte(flag[name]+"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(class, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(part, filepath.Join(class, name+"1")); err != nil {
			t.Fatal(err)
		}
	}
	for dev, want := range map[string]string{"/dev/sda1": "", "/dev/sdb1": "USB", "/dev/sdc1": "ja", "/dev/sdx1": "", "rpool/data": "", "tmpfs": ""} {
		if got := sysRemovable(class, dev); got != want {
			t.Errorf("%s: %q, want %q", dev, got, want)
		}
	}
}
