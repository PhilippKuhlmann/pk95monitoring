package core

import (
	"cmp"
	"log"
	"math"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/store"
)

// Anomalies: once an hour the hourly averages of the last days are compared with what is usual for
// the series – the same time of day on the same weekday in the weeks before, or, with less history,
// on comparable days. Plain statistics (median and spread), no AI. What stands out is listed on the
// page "Auffälligkeiten"; it raises no alert and changes no state, because unusual is not broken.
// Only values that are too high are looked for: too low is mostly a holiday, and what is really
// gone is reported by its check.
const (
	anomalyEvery   = time.Hour
	anomalyWeeks   = 6  // history that is compared
	anomalyFirst   = 7  // days looked at by the first run
	anomalyBack    = 2  // days looked at by every other run (late reports of agents)
	anomalySpread  = 5  // times the usual spread a value has to be away
	anomalyMargin  = .2 // share of the deviation that has to be above the highest comparable value
	anomalyMinDay  = 20 // hours a day needs for its total
	anomalyPerRun  = 200
	anomalyChunk   = 100 // series read at once
	keyAnomalyRun  = "anomaly_run"
	anomalyMaxList = 1000
)

// anomalyRule says when a deviation of a metric is worth mentioning.
type anomalyRule struct {
	min   float64 // least difference from the usual value, in the unit of the metric
	ratio float64 // least multiple of the usual value
	day   float64 // rates: least additional amount of a whole day (B); 0 = no totals
}

const gib = 1 << 30

var trafficRule = anomalyRule{min: 1 << 20, ratio: 3, day: 5 * gib}

var anomalyRules = map[string]anomalyRule{
	"net.rx": trafficRule, "net.tx": trafficRule, "if.rx": trafficRule, "if.tx": trafficRule,
	"guest.netin": trafficRule, "guest.netout": trafficRule, "guest.diskread": trafficRule, "guest.diskwrite": trafficRule,
	"cpu.usage": {min: 25, ratio: 1.8}, "guest.cpu": {min: 25, ratio: 1.8},
	"mem.usage": {min: 15, ratio: 1.15}, "guest.mem": {min: 15, ratio: 1.15},
	"cpu.iowait": {min: 10, ratio: 3},
	"temp":       {min: 8, ratio: 1.15}, "disk.temp": {min: 8, ratio: 1.15},
	"ping.rtt": {min: 20, ratio: 3}, "gw.latency": {min: 20, ratio: 3}, "unifi.latency": {min: 20, ratio: 3},
	"http.time": {min: 500, ratio: 3}, "tcp.time": {min: 100, ratio: 3}, "dns.time": {min: 100, ratio: 3},
	"power.watts": {min: 50, ratio: 1.3}, "procs": {min: 100, ratio: 1.5}, "conntrack.count": {min: 5000, ratio: 2},
}

// anomalyRun is the state of the last run, for the page.
type anomalyRun struct {
	Last   int64 `json:"last"`   // unix seconds, 0 = none yet
	Series int   `json:"series"` // series with enough history to be judged
	Total  int   `json:"total"`  // series that are watched
}

// anomalyTick starts a run when one is due (called by the Run loop).
func (c *Core) anomalyTick() {
	now := c.Now()
	if now.Before(c.anNext) || !c.anRunning.CompareAndSwap(false, true) {
		return
	}
	// A few minutes past the hour: the last hour is rolled up then.
	c.anNext = now.Truncate(time.Hour).Add(anomalyEvery + 5*time.Minute)
	c.running.Go(func() {
		defer c.anRunning.Store(false)
		if err := c.FindAnomalies(); err != nil {
			log.Printf("anomalies: %v", err)
		}
	})
}

// anomalySource is a series with the names of its device and check.
type anomalySource struct {
	store.Series
	device, check string
}

// anomalySources lists the series of enabled devices that have a rule and got values since oldest.
func (c *Core) anomalySources(oldest int64) (map[int64]anomalySource, []int64, error) {
	names := make([]string, 0, len(anomalyRules))
	for n := range anomalyRules {
		names = append(names, n)
	}
	list, err := c.St.LatestSeries(names...)
	if err != nil {
		return nil, nil, err
	}
	byID := map[int64]anomalySource{}
	var ids []int64
	c.mu.Lock()
	defer c.mu.Unlock()
	checks := map[string]string{} // name of a check by alertKey
	for id, rt := range c.rt {
		for _, cs := range rt.st.Checks {
			checks[alertKey(id, cs.Key)] = cs.Name
		}
	}
	for _, s := range list {
		d, ok := c.devices[s.DeviceID]
		if !ok || s.CheckKey == "" || !d.Enabled || s.LastTS < oldest {
			continue
		}
		byID[s.ID] = anomalySource{Series: s, device: c.displayName(d), check: cmp.Or(checks[alertKey(s.DeviceID, s.CheckKey)], s.CheckKey)}
		ids = append(ids, s.ID)
	}
	return byID, ids, nil
}

// FindAnomalies looks through the history of all series that have a rule.
func (c *Core) FindAnomalies() error {
	now := c.Now()
	var run anomalyRun
	if err := c.St.GetSetting(keyAnomalyRun, &run); err != nil {
		return err
	}
	back := anomalyBack
	if run.Last == 0 {
		back = anomalyFirst
	} else { // more when the server was off
		back = min(anomalyFirst, max(back, int(now.Unix()-run.Last)/86400+anomalyBack))
	}
	byID, ids, err := c.anomalySources(now.Unix() - int64(back+1)*86400)
	if err != nil {
		return err
	}
	// Whole hours only; more than 35 days, so the store answers from its hourly values.
	end := now.Truncate(time.Hour).Unix()
	since := end - int64(back)*86400
	from := since - anomalyWeeks*7*86400
	type found struct {
		store.Anomaly
		score float64
	}
	var all []found
	run = anomalyRun{Last: now.Unix(), Total: len(ids)}
	for chunk := range slices.Chunk(ids, anomalyChunk) {
		pts, err := c.St.Query(chunk, from, end-1, 3600)
		if err != nil {
			return err
		}
		for _, id := range chunk {
			s := byID[id]
			hits, judged := unusual(pts[id], anomalyRules[s.Name], since, now.Location())
			if judged {
				run.Series++
			}
			for _, h := range hits {
				unit := s.Unit
				if h.kind == store.AnomalyDay {
					unit = "B"
				}
				all = append(all, found{store.Anomaly{DeviceID: s.DeviceID, DeviceName: s.device, CheckKey: s.CheckKey, CheckName: s.check, Metric: s.Name,
					Instance: s.Instance, Unit: unit, Kind: h.kind, Started: h.from, Ended: h.to, Value: h.value, Usual: h.usual, High: h.high, Created: now.Unix()}, h.score})
			}
		}
	}
	if len(all) > anomalyPerRun {
		log.Printf("anomalies: %d found, keeping the %d strongest", len(all), anomalyPerRun)
		slices.SortFunc(all, func(a, b found) int { return cmp.Compare(b.score, a.score) })
		all = all[:anomalyPerRun]
	}
	slices.SortFunc(all, func(a, b found) int { return cmp.Compare(a.Started, b.Started) })
	out := make([]store.Anomaly, len(all))
	for i, a := range all {
		out[i] = a.Anomaly
	}
	if _, err := c.St.SaveAnomalies(out); err != nil {
		return err
	}
	return c.St.SetSetting(keyAnomalyRun, run)
}

// hit is one stretch of unusual values of a series.
type hit struct {
	kind               string
	from, to           int64
	value, usual, high float64
	score              float64
}

// dayGrid holds hourly values by local day number and hour (NaN = none).
type dayGrid map[int64]*[24]float64

func newDayGrid(pts []store.Point, loc *time.Location) dayGrid {
	g := dayGrid{}
	for _, p := range pts {
		if math.IsNaN(p.Avg) || math.IsInf(p.Avg, 0) {
			continue
		}
		t := time.Unix(p.TS, 0).In(loc)
		d := dayNumber(t)
		if g[d] == nil {
			g[d] = new([24]float64)
			for h := range g[d] {
				g[d][h] = math.NaN()
			}
		}
		g[d][t.Hour()] = p.Avg
	}
	return g
}

func dayNumber(t time.Time) int64 {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix() / 86400
}

func weekdayOf(day int64) int { return int((day + 4) % 7) } // 1970-01-01 was a Thursday

func weekend(day int64) bool { w := weekdayOf(day); return w == 0 || w == 6 }

// unusual finds the hours from since on that are far above the usual value of their time of day, and
// for rates the days whose total is. judged is false while there is too little history to compare with.
func unusual(pts []store.Point, r anomalyRule, since int64, loc *time.Location) (hits []hit, judged bool) {
	grid := newDayGrid(pts, loc)
	for _, p := range pts {
		if p.TS < since || math.IsNaN(p.Avg) || math.IsInf(p.Avg, 0) {
			continue
		}
		t := time.Unix(p.TS, 0).In(loc)
		ref := grid.sameHours(dayNumber(t), t.Hour())
		judged = judged || ref != nil
		b, ok := deviates(p.Avg, ref, r.min, r.ratio)
		if !ok {
			continue
		}
		b.kind, b.from, b.to = store.AnomalyHours, p.TS, p.TS+3600
		if n := len(hits); n > 0 && b.from-hits[n-1].to <= 3600 { // one normal hour in between is the same stretch
			l := &hits[n-1]
			l.to = b.to
			if b.value > l.value {
				l.value, l.usual, l.high = b.value, b.usual, b.high
			}
			l.score = max(l.score, b.score)
			continue
		}
		hits = append(hits, b)
	}
	if r.day == 0 || len(pts) == 0 {
		return hits, judged
	}
	list := make([]int64, 0, len(grid))
	for d := range grid {
		list = append(list, d)
	}
	slices.Sort(list)
	for _, d := range list {
		u := time.Unix(d*86400, 0).UTC()
		from := time.Date(u.Year(), u.Month(), u.Day(), 0, 0, 0, 0, loc)
		to := from.AddDate(0, 0, 1)
		total, ok := grid.total(d)
		if !ok || from.Unix() < since || pts[len(pts)-1].TS+3600 < to.Unix() { // the day is not over yet
			continue
		}
		b, ok := deviates(total, grid.sameDays(d), r.day, 2.5)
		if !ok {
			continue
		}
		b.kind, b.from, b.to = store.AnomalyDay, from.Unix(), to.Unix()-1
		hits = append(hits, b)
	}
	return hits, judged
}

// sameHours returns per comparable day the values around the hour; nil = too little history.
func (g dayGrid) sameHours(day int64, hour int) [][]float64 {
	return similarDays(day, func(d int64) []float64 {
		v := g[d]
		if v == nil {
			return nil
		}
		var out []float64
		for h := max(hour-1, 0); h <= min(hour+1, 23); h++ {
			if !math.IsNaN(v[h]) {
				out = append(out, v[h])
			}
		}
		return out
	})
}

// sameDays returns the totals of comparable days.
func (g dayGrid) sameDays(day int64) [][]float64 {
	return similarDays(day, func(d int64) []float64 {
		if t, ok := g.total(d); ok {
			return []float64{t}
		}
		return nil
	})
}

// similarDays collects the values of the days that day is compared with: the same weekday of the
// weeks before (at least three), else the working days or weekends (four), else any day (five) of
// the last four weeks.
func similarDays(day int64, values func(day int64) []float64) [][]float64 {
	collect := func(back int, fits func(d int64) bool) (out [][]float64) {
		for d := day - 1; d >= day-int64(back); d-- {
			if !fits(d) {
				continue
			}
			if v := values(d); len(v) > 0 {
				out = append(out, v)
			}
		}
		return out
	}
	if l := collect(anomalyWeeks*7, func(d int64) bool { return weekdayOf(d) == weekdayOf(day) }); len(l) >= 3 {
		return l
	}
	if l := collect(28, func(d int64) bool { return weekend(d) == weekend(day) }); len(l) >= 4 {
		return l
	}
	if l := collect(28, func(int64) bool { return true }); len(l) >= 5 {
		return l
	}
	return nil
}

// total is the amount of a day (B) of a rate (B/s); hours without a value count like the others.
func (g dayGrid) total(day int64) (float64, bool) {
	v := g[day]
	if v == nil {
		return 0, false
	}
	sum, n := 0.0, 0
	for _, x := range v {
		if !math.IsNaN(x) {
			sum += x
			n++
		}
	}
	return sum / float64(max(n, 1)) * 86400, n >= anomalyMinDay
}

// deviates reports whether x is far above the values of the comparable days: by least and ratio
// from their median, by several times their spread, and clearly above the highest of them. With five
// days or more the highest day is left out of that: an anomaly must not make the next one normal.
func deviates(x float64, ref [][]float64, least, ratio float64) (hit, bool) {
	if len(ref) == 0 {
		return hit{}, false
	}
	var all, tops []float64
	for _, d := range ref {
		all = append(all, d...)
		tops = append(tops, slices.Max(d))
	}
	slices.Sort(tops)
	if len(tops) >= 5 {
		tops = tops[:len(tops)-1]
	}
	usual, high := median(all), tops[len(tops)-1]
	for i, v := range all {
		all[i] = math.Abs(v - usual)
	}
	spread := max(1.4826*median(all), 0.05*math.Abs(usual), least/20)
	diff := x - usual
	if diff < least || x < ratio*usual || diff < anomalySpread*spread || x-high < anomalyMargin*diff {
		return hit{}, false
	}
	return hit{value: x, usual: usual, high: high, score: diff / spread}, true
}

// median sorts list.
func median(list []float64) float64 {
	slices.Sort(list)
	n := len(list)
	if n%2 == 1 {
		return list[n/2]
	}
	return (list[n/2-1] + list[n/2]) / 2
}

// AnomalyView is an anomaly as the page shows it.
type AnomalyView struct {
	store.Anomaly
	Label string `json:"label"` // German name of the metric
	Gone  bool   `json:"gone,omitempty"`
	// Analysis is the latest request to an AI about it.
	Analysis *AIBrief `json:"analysis,omitempty"`
}

// AnomalyList is the page "Auffälligkeiten".
type AnomalyList struct {
	anomalyRun
	Anomalies []AnomalyView `json:"anomalies"`
	Capped    bool          `json:"capped,omitempty"`
	// AI: an analysis can be started now (button "Erklären").
	AI bool `json:"ai"`
}

// Anomalies lists the anomalies that touch from..to, newest first.
func (c *Core) Anomalies(from, to int64) (AnomalyList, error) {
	out := AnomalyList{Anomalies: []AnomalyView{}, AI: c.aiReady() == nil}
	if err := c.St.GetSetting(keyAnomalyRun, &out.anomalyRun); err != nil {
		return out, err
	}
	list, err := c.St.Anomalies(from, to, anomalyMaxList)
	if err != nil {
		return out, err
	}
	out.Capped = len(list) == anomalyMaxList
	asked := map[int64]store.AIAnalysis{}
	if len(list) > 0 {
		if asked, err = c.St.LastAIAnalyses(from); err != nil {
			return out, err
		}
	}
	for _, a := range list {
		v := c.anomalyView(a)
		if an, ok := asked[a.ID]; ok {
			b := aiBrief(an)
			v.Analysis = &b
		}
		out.Anomalies = append(out.Anomalies, v)
	}
	return out, nil
}

// anomalyView adds what is known now: the current names of device and check, or that the device is gone.
func (c *Core) anomalyView(a store.Anomaly) AnomalyView {
	v := AnomalyView{Anomaly: a, Label: anomalyLabel(a), Gone: true}
	c.mu.Lock()
	defer c.mu.Unlock()
	if d, ok := c.devices[a.DeviceID]; ok {
		v.DeviceName, v.Gone = c.displayName(d), false
		if rt := c.rt[a.DeviceID]; rt != nil {
			for _, cs := range rt.st.Checks {
				if cs.Key == a.CheckKey && cs.Name != "" {
					v.CheckName = cs.Name
				}
			}
		}
	}
	return v
}

// anomalyLabel names the metric of an anomaly.
func anomalyLabel(a store.Anomaly) string {
	l := strings.TrimPrefix(MetricLabel(a.Metric), "Gast-")
	if a.Kind == store.AnomalyDay {
		l += ", ganzer Tag"
	}
	return l
}
