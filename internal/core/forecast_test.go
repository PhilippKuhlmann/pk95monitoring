package core

import (
	"math"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// levels are hourly fill levels over days with a daily swing.
func levels(days int, start, perDay float64) []store.Point {
	var pts []store.Point
	for h := 0; h <= days*24; h++ {
		v := start + perDay*float64(h)/24 + 0.8*math.Sin(float64(h)/24*2*math.Pi)
		pts = append(pts, store.Point{TS: int64(1_700_000_000 + h*3600), Avg: v})
	}
	return pts
}

func TestGrowthRate(t *testing.T) {
	if r, ok := growthRate(levels(7, 60, 1.5)); !ok || math.Abs(r-1.5) > 0.1 {
		t.Errorf("growing: %v %v", r, ok)
	}
	if _, ok := growthRate(levels(7, 60, 0)); ok {
		t.Error("stable disk has a forecast")
	}
	if _, ok := growthRate(levels(7, 60, -0.5)); ok {
		t.Error("shrinking disk has a forecast")
	}
	if _, ok := growthRate(levels(1, 60, 3)); ok {
		t.Error("one day of history is too little")
	}
	// a cleanup restarts the trend: only the growth after it counts
	shift := func(pts []store.Point, by int) []store.Point {
		for i := range pts {
			pts[i].TS += int64(by) * 3600
		}
		return pts
	}
	before := levels(5, 80, 2)
	if r, ok := growthRate(append(before, shift(levels(4, 50, 0.5), len(before))...)); !ok || math.Abs(r-0.5) > 0.1 {
		t.Errorf("after cleanup: %v %v", r, ok)
	}
	before = levels(5, 80, 2)
	if _, ok := growthRate(append(before, shift(levels(1, 50, 0.5), len(before))...)); ok {
		t.Error("too little history after the cleanup")
	}
	// regular cleanups (garbage collection of a backup datastore): rising 1.5 points a day, every
	// week back by 10.5 (net flat) or by 7 (net +0.5 a day) – the last rising edge is no growth
	if _, ok := growthRate(sawtooth(28, 55, 1.5, 10.5)); ok {
		t.Error("sawtooth without net growth has a forecast")
	}
	if r, ok := growthRate(sawtooth(28, 40, 1.5, 7)); !ok || math.Abs(r-0.5) > 0.2 {
		t.Errorf("sawtooth with net growth: %v %v", r, ok)
	}
	// a removable datastore: some days reported every hour, others once – each day counts alike
	var usb []store.Point
	for d := 0; d < 14; d++ {
		n := 1
		if d%4 == 0 {
			n = 18
		}
		for h := range n {
			usb = append(usb, store.Point{TS: int64(1_700_000_000 + d*86400 + h*3600), Avg: 60 + 0.5*float64(d)})
		}
	}
	if r, ok := growthRate(usb); !ok || math.Abs(r-0.5) > 0.05 {
		t.Errorf("uneven days: %v %v", r, ok)
	}
}

// sawtooth: hourly fill levels over days rising perDay, every 7 days back by drop.
func sawtooth(days int, start, perDay, drop float64) []store.Point {
	var pts []store.Point
	v := start
	for h := 0; h <= days*24; h++ {
		if h > 0 && h%(7*24) == 0 {
			v -= drop
		}
		pts = append(pts, store.Point{TS: int64(1_700_000_000 + h*3600), Avg: v})
		v += perDay / 24
	}
	return pts
}

// End to end: stored history → growth → forecast.days with the default threshold.
func TestForecast(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "fs", nil)
	now := e.clk.Now().Unix()
	disk := func(mount string, pct float64) model.Check {
		return model.Check{Key: "disk:" + mount, Name: "Festplatte " + mount, Group: "Festplatten", State: model.StateOK,
			Metrics: []model.Metric{{Name: "disk.usage", Instance: mount, Value: pct, Unit: "%"}}}
	}
	// 7 days: E: grows 2 % per day up to 80 %, C: stays at 40 %
	for ts := now - 7*86400; ts < now; ts += 1800 {
		age := float64(now-ts) / 86400
		if err := e.st.WriteMetrics(id, ts, []model.Check{disk("E:", 80-2*age), disk("C:", 40)}); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.c.UpdateForecasts(); err != nil {
		t.Fatal(err)
	}
	e.report(t, id, disk("E:", 80), disk("C:", 40))
	st := e.c.Status(id)
	cs, _ := findCheck(st, "disk:E:")
	days := math.NaN()
	for _, m := range cs.Metrics {
		if m.Name == "forecast.days" {
			days = m.Value
		}
	}
	if math.Abs(days-10) > 0.5 {
		t.Fatalf("forecast %v (%+v)", days, cs.Metrics)
	}
	if cs.State != model.StateWarn || !strings.Contains(cs.Reason, "Voll in") || cs.Facts["Zuwachs"] != "2 % pro Tag" || cs.Facts["Voll voraussichtlich"] == "" {
		t.Errorf("E: %+v", cs)
	}
	if c, _ := findCheck(st, "disk:C:"); len(c.Metrics) != 1 || c.State != model.StateOK {
		t.Errorf("C: %+v", c)
	}
	rows := e.c.Expiry()
	if len(rows) != 1 || rows[0].Kind != "storage" || rows[0].CheckKey != "disk:E:" || math.Abs(*rows[0].Days-10) > 0.5 ||
		rows[0].Until == "" || !strings.Contains(rows[0].Detail, "2 % pro Tag") {
		t.Fatalf("expiry %+v", rows)
	}
}

// After a restart the first report already has the forecast: its alert is not resolved and raised again.
func TestForecastAfterRestart(t *testing.T) {
	e := newEnv(t, Options{})
	e.clk.t = time.Now() // New uses the real time
	id := e.agentDevice(t, "fs", nil)
	now := e.clk.Now().Unix()
	disk := func(pct float64) model.Check {
		return model.Check{Key: "disk:E:", Name: "Festplatte E:", Group: "Festplatten", State: model.StateOK,
			Metrics: []model.Metric{{Name: "disk.usage", Instance: "E:", Value: pct, Unit: "%"}}}
	}
	for ts := now - 7*86400; ts < now; ts += 1800 {
		if err := e.st.WriteMetrics(id, ts, []model.Check{disk(80 - 2*float64(now-ts)/86400)}); err != nil {
			t.Fatal(err)
		}
	}
	c2, err := New(e.st, Options{AgentDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	c2.Now, c2.Notify = e.clk.Now, e.rec.send
	e.c = c2
	e.report(t, id, disk(80))
	if cs, _ := findCheck(c2.Status(id), "disk:E:"); cs.State != model.StateWarn {
		t.Fatalf("first report after the restart: %+v", cs)
	}
}

// Proxmox Backup Server datastores get the same forecast (PBS's own estimate is not used).
func TestForecastPBSDatastore(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "pbs", nil)
	now := e.clk.Now().Unix()
	ds := func(pct float64) model.Check {
		return model.Check{Key: "pbs:ds:offsite", Name: "Datastore offsite", Group: "Datastores", State: model.StateOK,
			Metrics: []model.Metric{{Name: "storage.usage", Instance: "offsite", Value: pct, Unit: "%"}}}
	}
	// 10 days: grows 0.5 % per day up to 91 %
	for ts := now - 10*86400; ts < now; ts += 1800 {
		if err := e.st.WriteMetrics(id, ts, []model.Check{ds(91 - 0.5*float64(now-ts)/86400)}); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.c.UpdateForecasts(); err != nil {
		t.Fatal(err)
	}
	e.report(t, id, ds(91))
	cs, _ := findCheck(e.c.Status(id), "pbs:ds:offsite")
	days := math.NaN()
	for _, m := range cs.Metrics {
		if m.Name == "forecast.days" {
			days = m.Value
		}
	}
	if math.Abs(days-18) > 0.5 || cs.State != model.StateWarn || cs.Facts["Zuwachs"] != "0,5 % pro Tag" || cs.Facts["Voll voraussichtlich"] == "" {
		t.Fatalf("forecast %v: %+v", days, cs)
	}
	if rows := e.c.Expiry(); len(rows) != 1 || rows[0].CheckKey != "pbs:ds:offsite" || rows[0].Kind != "storage" {
		t.Fatalf("expiry %+v", rows)
	}
}

// The USB datastore of a PBS (garbage collection every few days, offline for hours): the last
// rising edge (54 → 59 % in four days) gave "voll in 21 Tagen"; before each cleanup it was at 63 %.
func TestGrowthRateGarbageCollection(t *testing.T) {
	var pts []store.Point
	at := func(day, hour int, v float64, hours int) {
		for h := range hours {
			pts = append(pts, store.Point{TS: int64(1_763_740_800 + day*86400 + (hour+h)*3600), Avg: v})
		}
	}
	at(0, 19, 57.38, 18) // 21.11. 19:00 … 22.11. 12:00
	at(1, 13, 59.36, 1)
	at(2, 13, 63.05, 1)
	at(3, 13, 57.44, 1)
	at(4, 13, 59.19, 1)
	at(5, 13, 61.1, 1)
	at(9, 12, 61.6, 1)
	at(9, 13, 62.97, 1)
	at(12, 17, 53.85, 20) // 03.12. 17:00 … 04.12. 12:00
	at(13, 13, 55.37, 1)
	at(13, 19, 57.63, 18)
	at(14, 13, 58.3, 1)
	at(16, 17, 59.05, 2)
	if r, ok := growthRate(pts); ok {
		t.Errorf("forecast %v %% a day from the rising edge after garbage collection", r)
	}
}

// Two temporary files within hours are no regular cleanup: extrapolated to a day they would look
// like a disk that is full in three days.
func TestForecastTemporaryPeaks(t *testing.T) {
	hours := func(days int, peaks map[int]float64) []store.Point {
		var pts []store.Point
		for h := range days * 24 {
			v := 50.0
			if p, ok := peaks[h]; ok {
				v = p
			}
			pts = append(pts, store.Point{TS: int64(1_700_000_000 + h*3600), Avg: v})
		}
		return pts
	}
	for name, peaks := range map[string]map[int]float64{
		"two within hours":   {200: 60, 203: 62},
		"three within hours": {200: 60, 203: 62, 206: 65},
		"two far apart":      {10: 60, 220: 75},
	} {
		if r, ok := growthRate(hours(10, peaks)); ok {
			t.Errorf("%s: %v %% a day", name, r)
		}
	}
}
