// Package chart draws line charts as PNG for notifications: mail programs do not show SVG. The
// look follows drawChart in web/charts.js (light theme).
package chart

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

// Point is one value of a line (average, minimum and maximum of its time bucket).
type Point struct {
	TS            int64
	Avg, Min, Max float64
}

// Line is one series, its points sorted by time.
type Line struct {
	Label  string // shown in the legend when there are several lines
	Points []Point
}

// Limit is a threshold, drawn as a dashed line.
type Limit struct {
	Value float64
	Label string // e.g. "Warnung ≥ 10 %"
	Crit  bool
}

// Span marks a period (an alert).
type Span struct {
	From, To int64
	Crit     bool
}

// Level colours the mark of the latest value.
type Level int

const (
	Neutral Level = iota // the colour of the line
	OK
	Warn
	Crit
)

// Mark labels the latest value of the first line: where the value stands now is hard to see in a
// line that jumps at the very edge of the chart.
type Mark struct {
	Label string // the value, e.g. "0 %"
	Note  string // below it, e.g. "wieder OK"
	Level Level
}

// Chart describes one chart. Times are unix seconds, labelled in the local time zone.
type Chart struct {
	Unit     string // %, B, B/s, ms, s, min, V, °C, W, "" …
	From, To int64
	Lines    []Line
	Limits   []Limit
	Spans    []Span
	Mark     *Mark // nil = none; left out when the line ends long before To
}

// ErrNoData is returned when no line has a value within the period.
var ErrNoData = errors.New("chart: no data")

// Width and Height are the size the chart is meant to be shown at; the picture has twice the
// resolution to be sharp on high-density screens.
const (
	Width  = 630
	Height = 210
	scale  = 2

	padL, padR, padT, padB = 66, 14, 12, 26
	legendH                = 20
	markR                  = 4.5 // radius of the mark
	markMax                = 110 // widest label of a mark
)

var (
	white   = color.NRGBA{0xff, 0xff, 0xff, 0xff}
	gridCol = color.NRGBA{0xe5, 0xe7, 0xeb, 0xff}
	textCol = color.NRGBA{0x6b, 0x72, 0x80, 0xff}
	warnCol = color.NRGBA{0xd9, 0x77, 0x06, 0xff}
	critCol = color.NRGBA{0xdc, 0x26, 0x26, 0xff}
	okCol   = color.NRGBA{0x15, 0x80, 0x3d, 0xff}
	lineCol = []color.NRGBA{{0x1f, 0x73, 0xd6, 0xff}, {0x16, 0xa3, 0x4a, 0xff}, {0x1b, 0x4d, 0x8e, 0xff}, {0x59, 0xb0, 0xff, 0xff}}
)

var parseFont = sync.OnceValues(func() (*opentype.Font, error) { return opentype.Parse(goregular.TTF) })

type pt struct{ x, y float64 }

// canvas draws in chart units (Width × Height), scaled up to the picture.
type canvas struct {
	img  *image.RGBA
	face font.Face
}

func (c *canvas) fill(col color.NRGBA, shapes ...[]pt) {
	b := c.img.Bounds()
	z := vector.NewRasterizer(b.Dx(), b.Dy())
	for _, s := range shapes {
		for i, p := range s {
			x, y := float32(p.x*scale), float32(p.y*scale)
			if i == 0 {
				z.MoveTo(x, y)
			} else {
				z.LineTo(x, y)
			}
		}
		z.ClosePath()
	}
	z.Draw(c.img, b, image.NewUniform(col), image.Point{})
}

// rect fills a rectangle on whole pixels.
func (c *canvas) rect(x0, y0, x1, y1 float64, col color.NRGBA) {
	px := func(v float64) int { return int(math.Round(v * scale)) }
	draw.Draw(c.img, image.Rect(px(x0), px(y0), max(px(x1), px(x0)+1), max(px(y1), px(y0)+1)), image.NewUniform(col), image.Point{}, draw.Over)
}

// stroke draws a line through ps with round joins. All parts have the same winding, so
// overlaps do not cancel each other out.
func (c *canvas) stroke(ps []pt, w float64, col color.NRGBA) {
	var shapes [][]pt
	const n = 12
	for i, p := range ps {
		dot := make([]pt, n)
		for k := range dot {
			s, co := math.Sincos(-2 * math.Pi * float64(k) / n)
			dot[k] = pt{p.x + co*w/2, p.y + s*w/2}
		}
		shapes = append(shapes, dot)
		if i == 0 {
			continue
		}
		q := ps[i-1]
		l := math.Hypot(p.x-q.x, p.y-q.y)
		if l == 0 {
			continue
		}
		nx, ny := -(p.y-q.y)/l*w/2, (p.x-q.x)/l*w/2
		shapes = append(shapes, []pt{{q.x + nx, q.y + ny}, {p.x + nx, p.y + ny}, {p.x - nx, p.y - ny}, {q.x - nx, q.y - ny}})
	}
	c.fill(col, shapes...)
}

func (c *canvas) textWidth(s string) float64 {
	return float64(font.MeasureString(c.face, s)) / 64 / scale
}

// text writes s with its baseline at y; align 0 = from x, 0.5 = centred, 1 = up to x.
func (c *canvas) text(x, y, align float64, s string, col color.NRGBA) {
	x -= c.textWidth(s) * align
	d := font.Drawer{Dst: c.img, Src: image.NewUniform(col), Face: c.face,
		Dot: fixed.Point26_6{X: fixed.Int26_6(x * scale * 64), Y: fixed.Int26_6(y * scale * 64)}}
	d.DrawString(s)
}

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

// valueRange is the range of the y-axis before it is rounded to ticks.
func (ch Chart) valueRange() (lo, hi float64, ok bool) {
	lo, hi = math.Inf(1), math.Inf(-1)
	for _, l := range ch.Lines {
		for _, p := range l.Points {
			lo, hi = min(lo, p.Min), max(hi, p.Max)
		}
	}
	if !finite(lo) || !finite(hi) {
		return 0, 0, false
	}
	// limits far above the values would press the line flat against the axis
	top := hi
	for _, l := range ch.Limits {
		if !l.Crit {
			top = max(top, l.Value)
		}
	}
	for _, l := range ch.Limits {
		if l.Value <= 2*top || !l.Crit {
			lo, hi = min(lo, l.Value), max(hi, l.Value)
		}
	}
	pad := (hi - lo) * 0.1
	switch {
	case lo >= 0 && ch.Unit != "V" && ch.Unit != "°C":
		lo = 0
		pad = hi * 0.1
	default:
		lo -= pad
	}
	if ch.Unit == "%" && hi <= 100 {
		if hi = min(hi+pad, 100); hi > 60 {
			hi = 100
		}
	} else {
		hi += pad
	}
	if hi <= lo {
		hi = lo + 1
	}
	return lo, hi, true
}

// PNG renders the chart.
func (ch Chart) PNG() ([]byte, error) {
	if ch.To <= ch.From {
		return nil, ErrNoData
	}
	for i, l := range ch.Lines {
		ch.Lines[i].Points = slices.DeleteFunc(slices.Clone(l.Points), func(p Point) bool {
			return p.TS < ch.From || p.TS > ch.To || !finite(p.Avg) || !finite(p.Min) || !finite(p.Max)
		})
	}
	lo, hi, ok := ch.valueRange()
	if !ok {
		return nil, ErrNoData
	}
	f, err := parseFont()
	if err != nil {
		return nil, err
	}
	face, err := opentype.NewFace(f, &opentype.FaceOptions{Size: 11 * scale, DPI: 72, Hinting: font.HintingNone})
	if err != nil {
		return nil, err
	}
	defer face.Close()
	height, top := Height, float64(padT)
	if len(ch.Lines) > 1 {
		height, top = height+legendH, top+legendH
	}
	c := &canvas{img: image.NewRGBA(image.Rect(0, 0, Width*scale, height*scale)), face: face}
	draw.Draw(c.img, c.img.Bounds(), image.NewUniform(white), image.Point{}, draw.Src)

	mark := ch.Mark
	if mark != nil && !ch.current() {
		mark = nil
	}
	left, right := float64(padL), float64(Width-padR)
	if mark != nil { // room for its label beside the chart
		w := max(c.textWidth(mark.Label), c.textWidth(mark.Note))
		right = min(right, Width-min(w, markMax)-markR-8)
	}
	bottom := float64(height - padB)
	ticks := niceTicks(lo, hi, 4, ch.Unit)
	y0, y1 := ticks[0], ticks[len(ticks)-1]
	X := func(t int64) float64 { return left + float64(t-ch.From)/float64(ch.To-ch.From)*(right-left) }
	Y := func(v float64) float64 { return bottom - (min(max(v, y0), y1)-y0)/(y1-y0)*(bottom-top) }

	// alert periods: lightly shaded with a bar on the time axis
	for _, s := range ch.Spans {
		a, b := max(s.From, ch.From), min(s.To, ch.To)
		if b < a {
			continue
		}
		col := warnCol
		if s.Crit {
			col = critCol
		}
		xa, xb := X(a), max(X(b), X(a)+2)
		shade := col
		shade.A = 0x1c
		c.rect(xa, top, xb, bottom, shade)
		c.rect(xa, bottom, xb, bottom+3, col)
	}
	step := ticks[1] - ticks[0]
	for _, v := range ticks {
		y := Y(v)
		c.rect(left, y, right, y+0.5, gridCol)
		c.text(left-7, y+4, 1, axisLabel(v, ch.Unit, step, max(math.Abs(y0), math.Abs(y1))), textCol)
	}
	times, tstep := timeTicks(ch.From, ch.To, 7)
	for _, t := range times {
		c.rect(X(t), top, X(t)+0.5, bottom, gridCol)
		c.text(min(max(X(t), left+14), right-14), float64(height)-7, 0.5, timeLabel(t, tstep, ch.To-ch.From), textCol)
	}
	var drawn [][]pt
	for i, l := range ch.Lines {
		col := lineCol[i%len(lineCol)]
		for _, seg := range segments(l.Points) {
			line, up, down := make([]pt, 0, len(seg)), make([]pt, 0, 2*len(seg)), make([]pt, 0, len(seg))
			band := false
			for _, p := range seg {
				x := X(p.TS)
				line, up, down = append(line, pt{x, Y(p.Avg)}), append(up, pt{x, Y(p.Max)}), append(down, pt{x, Y(p.Min)})
				band = band || p.Min != p.Max
			}
			if band && len(seg) > 1 {
				slices.Reverse(down)
				light := col
				light.A = 0x24
				c.fill(light, append(up, down...))
			}
			w := 1.75
			if len(seg) == 1 {
				w = 4
			}
			c.stroke(line, w, col)
			drawn = append(drawn, line)
		}
	}
	for _, l := range ch.Limits {
		if l.Value < y0 || l.Value > y1 {
			continue
		}
		col := warnCol
		if l.Crit {
			col = critCol
		}
		y := Y(l.Value)
		for x := left; x < right; x += 8 {
			c.rect(x, y-0.5, min(x+5, right), y+0.5, col)
		}
		x, base := labelPlace(drawn, left+6, right-6, y, top, bottom, c.textWidth(l.Label))
		halo := white
		halo.A = 0xb0
		c.rect(x-2, base-10, x+2+c.textWidth(l.Label), base+3, halo)
		c.text(x, base, 0, l.Label, col)
	}
	if mark != nil {
		c.mark(*mark, ch.Lines[0].Points, X, Y, right, top, bottom)
	}
	if len(ch.Lines) > 1 {
		x := left
		for i, l := range ch.Lines {
			c.rect(x, padT+1, x+12, padT+4, lineCol[i%len(lineCol)])
			c.text(x+17, padT+6, 0, l.Label, textCol)
			x += 17 + c.textWidth(l.Label) + 18
		}
	}
	var b bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestCompression}).Encode(&b, c.img); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

// current tells whether the first line reaches up to the end of the chart.
func (ch Chart) current() bool {
	ps := ch.Lines[0].Points
	return len(ps) > 0 && ch.To-ps[len(ps)-1].TS <= max((ch.To-ch.From)/40, 60)
}

// mark draws a dot on the last of ps and its label right of the chart.
func (c *canvas) mark(m Mark, ps []Point, X func(int64) float64, Y func(float64) float64, right, top, bottom float64) {
	col := map[Level]color.NRGBA{Neutral: lineCol[0], OK: okCol, Warn: warnCol, Crit: critCol}[m.Level]
	last := ps[len(ps)-1]
	p := pt{X(last.TS), Y(last.Avg)}
	c.stroke([]pt{p}, 2*markR+3, white) // a ring sets it off from the line and the limits
	c.stroke([]pt{p}, 2*markR, col)
	x, base := right+markR+5, min(max(p.y+4, top+10), bottom+4)
	if m.Note != "" {
		base = min(max(p.y-2, top+10), bottom-9)
		c.text(x, base+13, 0, m.Note, col)
	}
	c.text(x, base, 0, m.Label, col)
}

// labelPlace finds the place for the label of a limit at height y where it covers the lines
// least: above or below the limit, as far left as possible. It returns x and the baseline.
func labelPlace(lines [][]pt, left, right, y, top, bottom, w float64) (bestX, bestBase float64) {
	best := math.MaxInt
	for _, base := range []float64{y - 5, y + 13} {
		if base-10 < top || base+3 > bottom {
			continue
		}
		for x := left; x+w <= right; x += 12 {
			hits := 0
			for _, l := range lines {
				for i, p := range l {
					q := l[max(i-1, 0)]
					if max(p.x, q.x) >= x-2 && min(p.x, q.x) <= x+w+2 && max(p.y, q.y) >= base-10 && min(p.y, q.y) <= base+3 {
						hits++
					}
				}
			}
			if hits < best {
				best, bestX, bestBase = hits, x, base
			}
		}
	}
	if best == math.MaxInt {
		return left, y - 5
	}
	return bestX, bestBase
}

// segments splits points where values are missing: a step in time much longer than usual.
func segments(ps []Point) [][]Point {
	if len(ps) < 2 {
		if len(ps) == 0 {
			return nil
		}
		return [][]Point{ps}
	}
	gaps := make([]int64, 0, len(ps)-1)
	for i := 1; i < len(ps); i++ {
		gaps = append(gaps, ps[i].TS-ps[i-1].TS)
	}
	slices.Sort(gaps)
	limit := max(gaps[len(gaps)/2]*5/2, 150)
	var out [][]Point
	start := 0
	for i := 1; i < len(ps); i++ {
		if ps[i].TS-ps[i-1].TS > limit {
			out = append(out, ps[start:i])
			start = i
		}
	}
	return append(out, ps[start:])
}

// ---- axes (like niceTicks, fmtAxis, timeTicks and timeLabel in web/charts.js) ----

func niceTicks(lo, hi float64, n int, unit string) []float64 {
	return ticksFrom(lo, hi, n, unit, 1)
}

func ticksFrom(lo, hi float64, n int, unit string, base float64) []float64 {
	const maxBase = 1 << 50
	bytes := unit == "B" || unit == "B/s"
	for bytes && hi/base >= 1024 && base < maxBase {
		base *= 1024
	}
	l, h := lo/base, hi/base
	raw := (h - l) / float64(n)
	mag := math.Pow(10, math.Floor(math.Log10(raw)))
	step := 10 * mag
	for _, f := range []float64{1, 2, 2.5, 5} {
		if raw/mag <= f {
			step = f * mag
			break
		}
	}
	first, last := math.Floor(l/step+1e-9), math.Ceil(h/step-1e-9)
	var out []float64
	for i := first; i <= max(last, first+1) && len(out) < 20; i++ {
		out = append(out, i*step*base)
	}
	// rounding up can reach the next byte unit: choose round numbers of that unit instead
	if bytes && out[len(out)-1]/base >= 1024 && base < maxBase {
		return ticksFrom(lo, hi, n, unit, base*1024)
	}
	return out
}

// axisLabel labels a tick; all ticks share one byte unit and the decimals the step needs.
func axisLabel(v float64, unit string, step, top float64) string {
	num := func(div float64) string {
		dec := 0
		for x := step / div; dec < 4 && math.Abs(x-math.Round(x)) > 1e-6*max(1, x); dec++ {
			x *= 10
		}
		s := strconv.FormatFloat(v/div, 'f', dec, 64)
		if dec > 0 {
			s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
		}
		return strings.Replace(s, ".", ",", 1)
	}
	switch unit {
	case "":
		return num(1)
	case "B", "B/s":
		units := []string{"B", "KiB", "MiB", "GiB", "TiB", "PiB"}
		i, div := 0, 1.0
		for top/div >= 1024 && i < len(units)-1 {
			div *= 1024
			i++
		}
		return num(div) + " " + units[i] + strings.TrimPrefix(unit, "B")
	case "min":
		return num(1) + " Min."
	case "rpm":
		return num(1) + " U/min"
	case "1/s":
		return num(1) + "/s"
	}
	return num(1) + " " + unit
}

var timeSteps = []int64{60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 2 * 86400, 7 * 86400}

func timeTicks(from, to int64, n int64) (out []int64, step int64) {
	step = timeSteps[len(timeSteps)-1]
	for _, s := range timeSteps {
		if (to-from)/s <= n {
			step = s
			break
		}
	}
	// steps count from local midnight, also across a change to or from summer time
	y, m, d := time.Unix(from, 0).Date()
	for day := 0; len(out) < 60; day++ {
		start := time.Date(y, m, d+day, 0, 0, 0, 0, time.Local)
		if start.Unix() > to {
			break
		}
		if step >= 86400 {
			if int64(day)%(step/86400) == 0 && start.Unix() >= from {
				out = append(out, start.Unix())
			}
			continue
		}
		for s := int64(0); s < 86400; s += step {
			t := time.Date(y, m, d+day, 0, 0, int(s), 0, time.Local).Unix()
			if t >= from && t <= to && (len(out) == 0 || t > out[len(out)-1]) {
				out = append(out, t)
			}
		}
	}
	return out, step
}

func timeLabel(ts, step, span int64) string {
	t := time.Unix(ts, 0)
	if step >= 86400 || (t.Hour() == 0 && t.Minute() == 0 && span > 6*3600) {
		return t.Format("02.01.")
	}
	return t.Format("15:04")
}
