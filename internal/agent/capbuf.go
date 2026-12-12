package agent

import "bytes"

// cappedBuffer collects command output up to max bytes and drops the rest, so a command
// whose output a local user can inflate (journal entries) cannot make the agent, which runs
// as root, use unbounded memory. Writes never fail: the command runs to its end.
type cappedBuffer struct {
	buf       bytes.Buffer
	max       int
	truncated bool
}

func newCappedBuffer(max int) *cappedBuffer { return &cappedBuffer{max: max} }

func (c *cappedBuffer) Write(p []byte) (int, error) {
	if left := c.max - c.buf.Len(); left < len(p) {
		c.truncated = true
		if left > 0 {
			c.buf.Write(p[:left])
		}
		return len(p), nil
	}
	return c.buf.Write(p)
}

func (c *cappedBuffer) String() string { return c.buf.String() }

// Output limits of commands the agent runs.
const (
	maxCommandOutput = 16 << 20
	maxJournalOutput = 32 << 20
	maxCommandStderr = 64 << 10
)
