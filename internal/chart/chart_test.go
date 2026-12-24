package chart

import (
	"bytes"
	"errors"
	"image/color"
	"image/png"
	"math"
	"strings"
	"testing"
	"time"
)

func line(from int64, n int, f func(i int) float64) Line {
	l := Line{}
	for i := range n {
		v := f(i)
		l.Points = append(l.Points, Point{TS: from + int64(i)*60, Avg: v, Min: v, Max: v})
	}
	return l
}

func TestPNG(t *testing.T) {
	from := time.Date(2026, 12, 10, 1, 0, 0, 0, time.Local).Unix()
	ch := Chart{Unit: "%", From: from, To: from + 6*3600, Lines: []Line{line(from, 360, func(i int) float64 { return float64(i % 30) })},
		Limits: []Limit{{Value: 10, Label: "Warnung ≥ 10 %"}, {Value: 25, Label: "Kritisch ≥ 25 %", Crit: true}},
		Spans:  []Span{{From: from + 3600, To: from + 7200}, {From: from - 900, To: from - 600}}}
	b, err := ch.PNG()
	if err != nil {
		t.Fatal(err)
	}
	img, err := png.Decode(bytes.NewReader(b))
	if err != nil || img.Bounds().Dx() != Width*scale || img.Bounds().Dy() != Height*scale {
		t.Fatalf("picture: %v %v", img.Bounds(), err)
	}
	seen := map[color.NRGBA]bool{}
	for y := range img.Bounds().Dy() {
		for x := range img.Bounds().Dx() {
			seen[color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)] = true
		}
	}
	for _, c := range []color.NRGBA{lineCol[0], warnCol, critCol, gridCol} {
		if !seen[c] {
			t.Errorf("colour %v not drawn", c)
		}
	}
}

// The mark of the latest value is drawn in the colour of its state, with its label beside the chart.
func TestMark(t *testing.T) {
	from := time.Date(2026, 12, 24, 5, 0, 0, 0, time.Local).Unix()
	fall := line(from, 361, func(i int) float64 { // back to normal with the very last value
		if i < 300 || i == 360 {
			return 0
		}
		return 32
	})
	count := func(l Line, m *Mark, col color.NRGBA) (inside, beside int) {
		t.Helper()
		b, err := Chart{Unit: "%", From: from, To: from + 6*3600, Lines: []Line{l}, Mark: m}.PNG()
		if err != nil {
			t.Fatal(err)
		}
		img, err := png.Decode(bytes.NewReader(b))
		if err != nil {
			t.Fatal(err)
		}
		for y := range img.Bounds().Dy() {
			for x := range img.Bounds().Dx() {
				if color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA) != col {
					continue
				}
				if x < (Width-60)*scale {
					inside++
				} else {
					beside++
				}
			}
		}
		return inside, beside
	}
	for level, col := range map[Level]color.NRGBA{OK: okCol, Warn: warnCol, Crit: critCol} {
		if in, out := count(fall, &Mark{Label: "0 %", Note: "wieder OK", Level: level}, col); in < 50 || out < 100 {
			t.Errorf("level %d: %d pixels in the chart, %d beside it", level, in, out)
		}
	}
	if in, out := count(fall, nil, okCol); in+out != 0 {
		t.Errorf("no mark: %d pixels", in+out)
	}
	// a line that ends hours before the chart does not show the value of now
	old := Line{Points: fall.Points[:200]}
	if in, out := count(old, &Mark{Label: "0 %", Level: OK}, okCol); in+out != 0 {
		t.Errorf("old value: %d pixels", in+out)
	}
}

// Odd input gives a picture or ErrNoData, never a panic or an endless loop.
func TestPNGOddInput(t *testing.T) {
	from := time.Date(2026, 3, 28, 12, 0, 0, 0, time.Local).Unix() // summer time begins the next day
	one := Line{Points: []Point{{TS: from + 5, Avg: 1, Min: 1, Max: 1}}}
	for name, c := range map[string]struct {
		ch   Chart
		none bool
	}{
		"empty":     {Chart{From: from, To: from + 60}, true},
		"no period": {Chart{From: from, To: from, Lines: []Line{one}}, true},
		"outside":   {Chart{From: from + 100, To: from + 200, Lines: []Line{one}}, true},
		"nan":       {Chart{From: from, To: from + 60, Lines: []Line{{Points: []Point{{TS: from + 5, Avg: math.NaN()}, {TS: from + 6, Avg: 1, Max: math.Inf(1)}}}}}, true},
		"one":       {Chart{From: from, To: from + 60, Lines: []Line{one}}, false},
		"zero":      {Chart{From: from, To: from + 3600, Lines: []Line{line(from, 60, func(int) float64 { return 0 })}}, false},
		"negative":  {Chart{Unit: "°C", From: from, To: from + 3600, Lines: []Line{line(from, 60, func(i int) float64 { return float64(-i) })}}, false},
		"constant":  {Chart{Unit: "V", From: from, To: from + 3600, Lines: []Line{line(from, 60, func(int) float64 { return 230 })}}, false},
		"tiny":      {Chart{Unit: "ms", From: from, To: from + 3600, Lines: []Line{line(from, 60, func(int) float64 { return 1e-9 })}}, false},
		"huge":      {Chart{Unit: "B", From: from, To: from + 35*86400, Lines: []Line{line(from, 60, func(int) float64 { return 1e30 })}}, false},
		"mark":      {Chart{From: from, To: from + 60, Lines: []Line{{Points: []Point{{TS: from + 60, Avg: 1, Min: 1, Max: 1}}}}, Mark: &Mark{Label: strings.Repeat("0", 300)}}, false},
		"two":       {Chart{Unit: "B/s", From: from, To: from + 2*86400, Lines: []Line{one, one}}, false},
	} {
		b, err := c.ch.PNG()
		if c.none != errors.Is(err, ErrNoData) || !c.none && (err != nil || len(b) == 0) {
			t.Errorf("%s: %d bytes, %v", name, len(b), err)
		}
	}
}

func TestAxes(t *testing.T) {
	labels := func(lo, hi float64, unit string) (out []string) {
		ticks := niceTicks(lo, hi, 4, unit)
		for _, v := range ticks {
			out = append(out, axisLabel(v, unit, ticks[1]-ticks[0], ticks[len(ticks)-1]))
		}
		return out
	}
	for _, c := range []struct {
		hi    float64
		unit  string
		first string
		last  string
	}{{100, "%", "0 %", "100 %"}, {1.5 * 1024 * 1024, "B/s", "0 MiB/s", "1,5 MiB/s"}, {0.8, "", "0", "0,8"}, {1000 * 1024, "B", "0 KiB", "1000 KiB"}} {
		l := labels(0, c.hi, c.unit)
		if l[0] != c.first || l[len(l)-1] != c.last {
			t.Errorf("%v %s: %v", c.hi, c.unit, l)
		}
	}
	from := time.Date(2026, 12, 9, 21, 30, 0, 0, time.Local).Unix()
	ticks, step := timeTicks(from, from+10*3600, 7)
	if len(ticks) < 4 || timeLabel(ticks[0], step, 10*3600) != "22:00" || timeLabel(ticks[1], step, 10*3600) != "10.12." {
		t.Errorf("time: %v %d", ticks, step)
	}
}

func TestSegments(t *testing.T) {
	ps := append(line(0, 10, func(int) float64 { return 1 }).Points, line(3600, 10, func(int) float64 { return 1 }).Points...)
	if s := segments(ps); len(s) != 2 || len(s[0]) != 10 || len(s[1]) != 10 {
		t.Fatalf("segments: %v", s)
	}
}
