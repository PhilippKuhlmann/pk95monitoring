package store

import (
	"fmt"
	"testing"

	"pk95monitoring/internal/model"
)

// TestSeriesCapPerDevice: new series beyond MaxSeriesPerDevice are dropped, existing ones and
// other devices go on.
func TestSeriesCapPerDevice(t *testing.T) {
	s := newStore(t)
	write := func(dev, prefix string, n int, ts int64) {
		t.Helper()
		ms := make([]model.Metric, 0, n)
		for i := range n {
			ms = append(ms, met(fmt.Sprintf("%s%d", prefix, i), "", 1, ""))
		}
		var checks []model.Check
		for len(ms) > 0 {
			k := min(len(ms), 64)
			checks = append(checks, chk(fmt.Sprintf("c%d", len(checks)), ms[:k]...))
			ms = ms[k:]
		}
		if err := s.WriteMetrics(dev, ts, checks); err != nil {
			t.Fatal(err)
		}
	}
	count := func(dev string) int {
		list, err := s.SeriesList(dev)
		if err != nil {
			t.Fatal(err)
		}
		return len(list)
	}
	write("a", "m", MaxSeriesPerDevice-10, base)
	write("a", "n", 50, base+60)
	if got := count("a"); got != MaxSeriesPerDevice {
		t.Fatalf("series of a: %d, want %d", got, MaxSeriesPerDevice)
	}
	// Existing series still get samples.
	write("a", "m", 1, base+120)
	list, _ := s.SeriesList("a")
	for _, x := range list {
		if x.Name == "m0" && x.LastTS != base+120 {
			t.Errorf("existing series not updated: %+v", x)
		}
	}
	// Another device is not affected.
	write("b", "m", 5, base)
	if got := count("b"); got != 5 {
		t.Errorf("series of b: %d", got)
	}
	// After deleting the device's data it starts from zero.
	if err := s.DeleteDeviceData("a"); err != nil {
		t.Fatal(err)
	}
	write("a", "x", 3, base+180)
	if got := count("a"); got != 3 {
		t.Errorf("after delete: %d", got)
	}
}

// TestDirtyMarkClampedToRetention: a sample older than the raw retention does not move the
// rollup back over the whole history.
func TestDirtyMarkClampedToRetention(t *testing.T) {
	s := newStore(t)
	now := base + 10*86400
	writeOne(t, s, "a", "cpu.usage", now-600, 1)
	rolledUpTo(s, now)
	if err := s.PruneMetrics(now, 2, 0, 0); err != nil {
		t.Fatal(err)
	}
	if err := s.WriteMetrics("a", 1, []model.Check{chk("cpu", met("cpu.usage", "", 5, "%"))}); err != nil {
		t.Fatal(err)
	}
	s.rmu.Lock()
	dirty, rawCut := s.roll.Dirty, s.roll.RawCut
	s.rmu.Unlock()
	if rawCut == 0 || dirty < rawCut {
		t.Fatalf("dirty %d below raw cut %d", dirty, rawCut)
	}
}
