package agent

// diskRemovable tells whether the block device of a mounted file system is a removable
// medium: "USB" for a disk on a USB bus, "ja" for one the kernel marks removable, "" else.
func diskRemovable(device, _ string) string {
	return sysRemovable("/sys/class/block", device)
}
