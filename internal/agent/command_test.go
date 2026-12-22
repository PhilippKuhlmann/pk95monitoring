package agent

import (
	"context"
	"os/exec"
	"runtime"
	"testing"
	"time"
)

// TestRunCappedDoesNotWaitForChildren: a command's child that keeps the output open must not
// block the caller beyond the timeout.
func TestRunCappedDoesNotWaitForChildren(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("needs sh")
	}
	defer func(d time.Duration) { commandWaitDelay = d }(commandWaitDelay)
	commandWaitDelay = 100 * time.Millisecond

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	if _, _, err := runCapped(exec.CommandContext(ctx, "sh", "-c", "sleep 5 & echo x; sleep 5"), 100); err == nil {
		t.Error("killed command without error")
	}
	// The command itself ends well: its output counts, whatever the child does.
	out, _, err := runCapped(exec.Command("sh", "-c", "sleep 5 & echo done"), 100)
	if err != nil || out != "done\n" {
		t.Errorf("out=%q err=%v", out, err)
	}
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("waited %v for a child of the command", d)
	}
	if out, _, _ := runCapped(exec.Command("sh", "-c", "echo 123456789"), 4); out != "1234" {
		t.Errorf("output not capped: %q", out)
	}
}

func TestPowershellPath(t *testing.T) {
	const want = `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`
	for _, sys := range []string{`C:\Windows\System32`, `C:\Windows\System32\`} {
		if got := powershellPath(sys); got != want {
			t.Errorf("%s: %s", sys, got)
		}
	}
}
