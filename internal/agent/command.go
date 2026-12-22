package agent

import (
	"errors"
	"os/exec"
	"strings"
	"time"
)

// commandWaitDelay is how long a finished or killed command may keep its output open through
// a child it left behind; without it such a child would block the caller for as long as it runs.
var commandWaitDelay = 5 * time.Second

// powershellPath is Windows PowerShell in the system directory.
func powershellPath(systemDir string) string {
	return strings.TrimRight(systemDir, `\`) + `\WindowsPowerShell\v1.0\powershell.exe`
}

// runCapped runs cmd and returns its standard output (at most maxOut bytes) and error output.
func runCapped(cmd *exec.Cmd, maxOut int) (string, string, error) {
	cmd.WaitDelay = commandWaitDelay
	stdout, stderr := newCappedBuffer(maxOut), newCappedBuffer(maxCommandStderr)
	cmd.Stdout, cmd.Stderr = stdout, stderr
	err := cmd.Run()
	if errors.Is(err, exec.ErrWaitDelay) {
		err = nil // the command itself succeeded, only a child still held the output
	}
	return stdout.String(), stderr.String(), err
}
