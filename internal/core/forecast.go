package core

import (
	"cmp"
	"log"
	"maps"
	"math"
	"slices"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Storage forecast: once an hour the fill level history of every disk, storage and ZFS pool
// (the last 14 days, hourly averages) gives a growth rate by linear regression. A one-time
// cleanup (or resize) restarts the trend; regular ones (garbage collection and prune of a backup
// datastore, log rotation: a sawtooth) are part of it, so their rising edges are no growth. When a check
// is evaluated, the rate and its current fill level yield "forecast.days" – the days until it
// is full – which thresholds judge like any metric (default: warn below 30, crit below 7
// days) and which the page "Ablaufdaten" lists.
const (
	forecastEvery    = time.Hour
	forecastWindow   = 14 * 86400
	forecastLookback = 28 * 86400 // the history searched for cleanups (two or more = regular ones)
	forecastMinSpan  = 2 * 86400  // at least two days of history after a one-time cleanup
	forecastMinRate  = 0.05       // percentage points per day; slower growth counts as stable
	forecastMaxDays  = 365        // further away is no forecast
	forecastPeaks    = 3          // regular cleanups: at least this many …
	forecastPeakSpan = 7 * 86400  // … over at least this long, else they say nothing about the growth
	forecastDrop     = 3.0        // a drop by more percentage points (cleanup, resize) restarts the trend
	forecastMetric   = "forecast.days"
	factFull         = "Voll voraussichtlich"
)

// forecastSources are the fill level metrics (percent) a forecast is made for.
var forecastSources = []string{"disk.usage", "storage.usage", "zfs.usage"}

func forecastKey(deviceID, checkKey, instance string) string {
	return deviceID + "\x00" + checkKey + "\x00" + instance
}

// forecastTick starts a forecast run when one is due (called by the Run loop).
func (c *Core) forecastTick() {
	now := c.Now()
	if now.Before(c.fcNext) || !c.fcRunning.CompareAndSwap(false, true) {
		return
	}
	c.fcNext = now.Add(forecastEvery)
	c.running.Add(1)
	go func() {
		defer c.running.Done()
		defer c.fcRunning.Store(false)
		if err := c.UpdateForecasts(); err != nil {
			log.Printf("forecast: %v", err)
		}
	}()
}

// UpdateForecasts computes the growth rates from the stored history.
func (c *Core) UpdateForecasts() error {
	now := c.Now().Unix()
	series, err := c.St.LatestSeries(forecastSources...)
	if err != nil {
		return err
	}
	var ids []int64
	byID := map[int64]store.Series{}
	for _, s := range series {
		if s.CheckKey == "" || now-s.LastTS > 86400 {
			continue // stale (device removed, disk gone)
		}
		ids = append(ids, s.ID)
		byID[s.ID] = s
	}
	growth := map[string]float64{}
	for chunk := range slices.Chunk(ids, 200) {
		pts, err := c.St.Query(chunk, now-forecastLookback, now, 3600)
		if err != nil {
			return err
		}
		for id, p := range pts {
			if rate, ok := growthRate(p); ok {
				s := byID[id]
				growth[forecastKey(s.DeviceID, s.CheckKey, s.Instance)] = rate
			}
		}
	}
	c.mu.Lock()
	c.growth = growth
	c.mu.Unlock()
	return nil
}

// growthRate returns the growth in percentage points per day of hourly fill levels (up to
// forecastLookback). Without a big drop it is a least squares line through the last
// forecastWindow, every day weighted alike (a removable datastore reports some days every hour,
// other days once). A single drop is a one-time cleanup or resize: only the points after it
// count. Two or more are regular cleanups (garbage collection, prune, rotation – a sawtooth):
// every rising edge looks like growth, so the line runs through the levels just before each
// cleanup instead – they rise only when the data really grows. That takes forecastPeaks cleanups
// over forecastPeakSpan: two temporary files within hours look like a steep growth. ok is false without a clear
// growth (too little history, stable or shrinking).
func growthRate(pts []store.Point) (float64, bool) {
	var ok []store.Point
	for _, p := range pts {
		if !math.IsNaN(p.Avg) && !math.IsInf(p.Avg, 0) {
			ok = append(ok, p)
		}
	}
	if len(ok) == 0 {
		return 0, false
	}
	var peaks []store.Point // the level before each cleanup (drops in a row are one cleanup)
	last := -2
	for i := 1; i < len(ok); i++ {
		if ok[i].Avg < ok[i-1].Avg-forecastDrop {
			if last != i-1 {
				peaks = append(peaks, ok[i-1])
			}
			last = i
		}
	}
	if len(peaks) >= 2 {
		if len(peaks) < forecastPeaks || peaks[len(peaks)-1].TS-peaks[0].TS < forecastPeakSpan {
			return 0, false
		}
		return positive(fitLine(peaks, false))
	}
	from := ok[len(ok)-1].TS - forecastWindow
	if len(peaks) == 1 {
		from = max(from, ok[last].TS)
	}
	start, _ := slices.BinarySearchFunc(ok, from, func(p store.Point, ts int64) int { return cmp.Compare(p.TS, ts) })
	ok = ok[start:]
	if len(ok) < 24 || ok[len(ok)-1].TS-ok[0].TS < forecastMinSpan {
		return 0, false
	}
	return positive(fitLine(ok, true))
}

// fitLine returns the slope (per day) of the least squares line through pts; perDay weights
// every day alike instead of every point.
func fitLine(pts []store.Point, perDay bool) (float64, bool) {
	t0 := pts[0].TS
	n := map[int64]float64{}
	for _, p := range pts {
		n[(p.TS-t0)/86400]++
	}
	var sw, sx, sy, sxx, sxy float64
	for _, p := range pts {
		w := 1.0
		if perDay {
			w = 1 / n[(p.TS-t0)/86400]
		}
		x := float64(p.TS-t0) / 86400
		sw += w
		sx += w * x
		sy += w * p.Avg
		sxx += w * x * x
		sxy += w * x * p.Avg
	}
	den := sw*sxx - sx*sx
	if den <= 0 {
		return 0, false
	}
	return (sw*sxy - sx*sy) / den, true
}

// positive keeps a growth rate above forecastMinRate.
func positive(rate float64, ok bool) (float64, bool) {
	if !ok || rate < forecastMinRate {
		return 0, false
	}
	return rate, true
}

// withForecast adds forecast.days to the fill level metrics of a check that has a growth rate
// (from its current value) and the facts "Voll voraussichtlich" and "Zuwachs" – also for Proxmox
// Backup Server datastores, whose own estimate is not used. c.mu must be held.
func (c *Core) withForecast(deviceID string, ch model.Check, now int64) model.Check {
	if len(c.growth) == 0 {
		return ch
	}
	var add []model.Metric
	var facts map[string]string
	sources := 0
	for _, m := range ch.Metrics {
		if slices.Contains(forecastSources, m.Name) {
			sources++
		}
	}
	for _, m := range ch.Metrics {
		if !slices.Contains(forecastSources, m.Name) || math.IsNaN(m.Value) {
			continue
		}
		rate, ok := c.growth[forecastKey(deviceID, ch.Key, m.Instance)]
		if !ok {
			continue
		}
		days := max(0, (100-m.Value)/rate)
		if days > forecastMaxDays {
			continue
		}
		add = append(add, model.Metric{Name: forecastMetric, Instance: m.Instance, Value: math.Round(days*10) / 10, Unit: "d"})
		if facts == nil {
			facts = maps.Clone(ch.Facts)
			if facts == nil {
				facts = map[string]string{}
			}
		}
		prefix := ""
		if sources > 1 {
			prefix = m.Instance + ": "
		}
		facts[factFull] = joinFact(facts[factFull], prefix+time.Unix(now+int64(days*86400), 0).Local().Format("02.01.2006"))
		facts["Zuwachs"] = joinFact(facts["Zuwachs"], prefix+fmtNum(rate)+" % pro Tag")
	}
	if len(add) == 0 {
		return ch
	}
	ch.Metrics = append(slices.Clip(ch.Metrics), add...)
	ch.Facts = facts
	return ch
}

func joinFact(old, add string) string {
	if old == "" {
		return add
	}
	return old + " · " + add
}
