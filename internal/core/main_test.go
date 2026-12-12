package core

import (
	"os"
	"testing"
)

func TestMain(m *testing.M) {
	// Most tests send several reports at the same simulated time; TestReportRateGate checks
	// the gap itself.
	minEvalGap = 0
	os.Exit(m.Run())
}
