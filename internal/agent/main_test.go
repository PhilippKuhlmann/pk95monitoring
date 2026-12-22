package agent

import (
	"os"
	"testing"

	"pk95monitoring/internal/release"
)

// The tests offer versions of their own, which nobody signed with the vendor's key; those about
// signatures set a key themselves.
func TestMain(m *testing.M) {
	release.Keys = ""
	os.Exit(m.Run())
}
