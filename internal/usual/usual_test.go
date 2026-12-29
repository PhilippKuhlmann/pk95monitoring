package usual

import (
	"math"
	"testing"
)

const gib = 1 << 30

func gibs(v ...float64) []float64 {
	for i := range v {
		v[i] *= gib
	}
	return v
}

func TestSmaller(t *testing.T) {
	for _, tc := range []struct {
		name    string
		size    float64
		earlier []float64
		pct     float64
		ok      bool
	}{
		{"too few", 1, gibs(50), 0, false},
		{"size unknown", 0, gibs(50, 50, 50), 0, false},
		{"as usual", 49, gibs(50, 51, 50, 49), 0, true},
		{"larger", 90, gibs(50, 51, 50, 49), 0, true},
		{"disk missing", 10, gibs(50, 51, 50, 49, 50), 80, true},
		{"two earlier ones", 10, gibs(50, 50), 80, true},
		{"second backup without the disk", 10, gibs(10, 50, 50, 50, 50), 80, true},
		{"the new size has become usual", 10, gibs(10, 10, 10, 50, 50), 0, true},
		{"sizes vary anyway", 10, gibs(50, 12, 90, 20, 60), 0, true},
		{"tiny guest", 0.01, gibs(0.05, 0.05, 0.05), 0, true},
		{"only the latest count", 10, append(gibs(10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10), gibs(50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50)...), 0, true},
	} {
		pct, _, ok := Smaller(tc.size*gib, tc.earlier)
		if ok != tc.ok || math.Abs(pct-tc.pct) > .5 {
			t.Errorf("%s: %.1f %v, want %.1f %v", tc.name, pct, ok, tc.pct, tc.ok)
		}
	}
}

func TestLonger(t *testing.T) {
	const m = 60
	for _, tc := range []struct {
		name    string
		secs    float64
		earlier []float64
		pct     float64
		ok      bool
	}{
		{"too few", 90 * m, []float64{m, m, m, m}, 0, false},
		{"as usual", 11 * m, []float64{10 * m, 9 * m, 10 * m, 12 * m, 10 * m}, 0, true},
		{"six times", 60 * m, []float64{10 * m, 9 * m, 10 * m, 12 * m, 10 * m}, 500, true},
		{"weekly full backup", 180 * m, []float64{10 * m, 9 * m, 10 * m, 12 * m, 10 * m, 170 * m}, 0, true},
		{"a few minutes only", 10 * m, []float64{m, m, m, m, m}, 0, true},
	} {
		pct, _, ok := Longer(tc.secs, tc.earlier)
		if ok != tc.ok || math.Abs(pct-tc.pct) > .5 {
			t.Errorf("%s: %.1f %v, want %.1f %v", tc.name, pct, ok, tc.pct, tc.ok)
		}
	}
}

func TestSpan(t *testing.T) {
	for secs, want := range map[float64]string{45: "45 Sek.", 720: "12 Min.", 3600: "1 Std.", 11400: "3 Std. 10 Min."} {
		if got := Span(secs); got != want {
			t.Errorf("%v: %q, want %q", secs, got, want)
		}
	}
}
