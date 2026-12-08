//go:build !linux && !windows

package agent

// diskRemovable is not implemented on other systems.
func diskRemovable(_, _ string) string { return "" }
