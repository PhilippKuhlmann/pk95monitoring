package core

import (
	"cmp"
	"errors"
	"fmt"
	"log"
	"runtime/debug"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/chart"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

// Notifications about a measured value show its course as a picture: the metric that broke its
// threshold with the limits and the time of the alert.

const (
	chartSpan         = 6 * 3600   // values that change by the minute (CPU, memory, network)
	chartSpanSlow     = 7 * 86400  // fill levels, wear, toner
	chartSpanForecast = 30 * 86400 // "full in 12 days"
	chartSpanMax      = 35 * 86400
	maxAlertCharts    = 3
	maxDigestCharts   = 8
)

// slowMetrics hardly change within hours.
var slowMetrics = append([]string{"printer.toner", "disk.wearout", "disk.spare", "disk.reallocated", "disk.pending", "disk.uncorrectable",
	"disk.media_errors", "disk.crc_errors", "zfs.errors", "zfs.frag", "unifi.storage_usage", "mssql.data_size", "mssql.express_usage"}, forecastSources...)

// chartPairs are drawn together, whichever of the two broke its threshold.
var chartPairs = [][2]string{{"if.rx", "if.tx"}, {"net.rx", "net.tx"}, {"guest.netin", "guest.netout"}}

// nativeCharts are the metrics shown for an alert without a threshold (port down, no answer).
var nativeCharts = []string{"if.rx", "net.rx", "ping.rtt", "http.time", "tcp.time", "dns.time"}

// chartable: ages, remaining days and numbers of updates are straight lines that say nothing.
func chartable(m model.AlertMetric) bool {
	if m.Name == forecastMetric {
		return true
	}
	return m.Unit != "d" && m.Unit != "h" && m.Name != "repl.age" && !strings.HasPrefix(m.Name, "updates.")
}

// chartJob is one chart to draw.
type chartJob struct {
	device, check, checkName string
	prefix                   string            // put before the title, e.g. the device name
	metric                   model.AlertMetric // Name "" = no threshold: see nativeCharts
	from, to                 int64             // at least this period (0 = by the kind of the metric)
	spans                    []chart.Span
	ended                    bool           // the alert is over (of several: all)
	current                  []model.Metric // values of the check at time at, maybe not stored yet
	at                       int64
}

func (j chartJob) key() string {
	return strings.Join([]string{j.device, j.check, j.metric.Name, j.metric.Instance}, "\x00")
}

// alertJobs lists the charts of an alert.
func alertJobs(a model.Alert, now int64) []chartJob {
	end := a.Ended
	if end == 0 {
		end = now
	}
	base := chartJob{device: a.DeviceID, check: a.CheckKey, checkName: a.CheckName, to: now,
		spans: alertSpans(a, end), ended: a.Ended > 0}
	if len(a.Metrics) == 0 {
		return []chartJob{base}
	}
	var out []chartJob
	for _, m := range a.Metrics {
		if chartable(m) {
			j := base
			j.metric = m
			out = append(out, j)
		}
	}
	return out
}

// alertSpans marks an alert until end: the time it was critical, and the rest as a warning.
func alertSpans(a model.Alert, end int64) []chart.Span {
	from, to := a.CritSpan(end)
	if from == 0 {
		return []chart.Span{{From: a.Started, To: end}}
	}
	var out []chart.Span
	if a.Started < from {
		out = append(out, chart.Span{From: a.Started, To: from})
	}
	if to < end {
		out = append(out, chart.Span{From: to, To: end})
	}
	return append(out, chart.Span{From: from, To: to, Crit: true})
}

// alertPictures returns the charts of an alert for notify.Message.Pictures. Caller holds c.mu.
func (c *Core) alertPictures(a model.Alert) func() notify.Pictures {
	now := c.Now().Unix()
	jobs := alertJobs(a, now)
	if rt := c.rt[a.DeviceID]; rt != nil {
		for _, cs := range rt.st.Checks {
			if cs.Key != a.CheckKey || cs.State == model.StateUnknown {
				continue
			}
			for i := range jobs {
				// the samples of a poll are stored only after its alerts were raised
				jobs[i].current, jobs[i].at = cs.Metrics, min(rt.st.LastPoll, now)
			}
		}
	}
	return func() notify.Pictures { return c.drawCharts(jobs, maxAlertCharts) }
}

// digestPictures returns the charts of a quiet time summary: one per metric over the whole quiet
// time [from, to) with all its alerts marked, those still open and critical ones first.
func (c *Core) digestPictures(alerts []model.Alert, from, to int64) func() notify.Pictures {
	now := c.Now().Unix()
	var jobs []chartJob
	index := map[string]int{}
	rank := map[string]int{}
	for _, a := range alerts {
		r := model.Rank(a.Worst())
		if a.Ended == 0 {
			r += 100
		}
		for _, j := range alertJobs(a, now) {
			k := j.key()
			rank[k] = max(rank[k], r)
			if i, ok := index[k]; ok {
				jobs[i].spans = append(jobs[i].spans, j.spans...)
				jobs[i].ended = jobs[i].ended && j.ended
				continue
			}
			j.prefix, j.from, j.to = a.DeviceName, from, max(to, now)
			index[k] = len(jobs)
			jobs = append(jobs, j)
		}
	}
	slices.SortStableFunc(jobs, func(a, b chartJob) int { return cmp.Compare(rank[b.key()], rank[a.key()]) })
	return func() notify.Pictures { return c.drawCharts(jobs, maxDigestCharts) }
}

// drawCharts draws up to limit charts. An error only costs the picture, never the notification.
func (c *Core) drawCharts(jobs []chartJob, limit int) (p notify.Pictures) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("notification chart: %v\n%s", r, debug.Stack())
			p = notify.Pictures{}
		}
	}()
	p.Title = "Verlauf"
	series := map[string][]store.Series{}
	for _, j := range jobs {
		if len(p.Images) == limit {
			p.Title = fmt.Sprintf("Verlauf (die wichtigsten %d Diagramme)", limit)
			break
		}
		list, ok := series[j.device]
		if !ok {
			var err error
			if list, err = c.St.SeriesList(j.device); err != nil {
				log.Printf("notification chart: %v", err)
				return p
			}
			series[j.device] = list
		}
		data, caption, err := c.drawChart(j, list)
		if err != nil {
			if !errors.Is(err, chart.ErrNoData) {
				log.Printf("notification chart: %v", err)
			}
			continue
		}
		n := len(p.Images) + 1
		cid := fmt.Sprintf("chart-%d@pk95", n)
		p.Images = append(p.Images, notify.Image{CID: cid, Caption: caption})
		p.Attachments = append(p.Attachments, notify.Attachment{Name: fmt.Sprintf("verlauf-%d.png", n), ContentType: "image/png", Data: data, ContentID: cid})
	}
	return p
}

// chartSeries finds the series of a job; the first one is the metric of the alert.
func chartSeries(j *chartJob, list []store.Series) []store.Series {
	find := func(name, instance string) (store.Series, bool) {
		for _, s := range list {
			if s.CheckKey == j.check && s.Name == name && (s.Instance == instance || s.Instance == store.SeriesInstance(j.check, instance)) {
				return s, true
			}
		}
		return store.Series{}, false
	}
	var first store.Series
	ok := false
	switch j.metric.Name {
	case "":
		for _, n := range nativeCharts {
			i := slices.IndexFunc(list, func(s store.Series) bool { return s.CheckKey == j.check && s.Name == n })
			if i >= 0 {
				first, ok = list[i], true
				break
			}
		}
	case forecastMetric: // the fill level it was calculated from
		for _, n := range forecastSources {
			if first, ok = find(n, j.metric.Instance); ok {
				break
			}
		}
	default:
		first, ok = find(j.metric.Name, j.metric.Instance)
	}
	if !ok {
		return nil
	}
	out := []store.Series{first}
	for _, p := range chartPairs {
		other := ""
		switch first.Name {
		case p[0]:
			other = p[1]
		case p[1]:
			other = p[0]
		}
		if s, ok := find(other, first.Instance); ok && other != "" {
			out = append(out, s)
		}
	}
	return out
}

// drawChart draws one chart and describes it in a sentence.
func (c *Core) drawChart(j chartJob, list []store.Series) ([]byte, string, error) {
	ss := chartSeries(&j, list)
	if len(ss) == 0 {
		return nil, "", chart.ErrNoData
	}
	main := ss[0]
	unit := metricUnit(model.Metric{Name: main.Name, Unit: main.Unit})
	span := int64(chartSpan)
	switch {
	case j.metric.Name == forecastMetric:
		span = chartSpanForecast
	case slices.Contains(slowMetrics, main.Name):
		span = chartSpanSlow
	}
	from := j.to - span
	if j.from > 0 && span == chartSpan {
		from = j.from
	}
	// an older alert is shown from some time before it began
	for _, s := range j.spans {
		if s.From < j.to {
			from = min(from, s.From-max((j.to-s.From)/4, 1800))
		}
	}
	from = max(from, j.to-chartSpanMax)
	ids := make([]int64, len(ss))
	for i, s := range ss {
		ids[i] = s.ID
	}
	step := max((j.to-from)/600/60, 1) * 60
	points, err := c.St.Query(ids, from, j.to, step)
	if err != nil {
		return nil, "", err
	}
	ch := chart.Chart{Unit: unit, From: from, To: j.to, Spans: j.spans}
	for _, s := range ss {
		l := chart.Line{Label: MetricLabel(s.Name)}
		for _, p := range points[s.ID] {
			// a bucket starts before its values, the first one maybe before the chart
			l.Points = append(l.Points, chart.Point{TS: max(p.TS, from), Avg: p.Avg, Min: p.Min, Max: p.Max})
		}
		for _, m := range j.current {
			if m.Name == s.Name && store.SeriesInstance(j.check, m.Instance) == s.Instance && (len(l.Points) == 0 || j.at > l.Points[len(l.Points)-1].TS) {
				l.Points = append(l.Points, chart.Point{TS: j.at, Avg: m.Value, Min: m.Value, Max: m.Value})
			}
		}
		ch.Lines = append(ch.Lines, l)
	}
	if j.metric.Name != forecastMetric {
		op := "≥ "
		if j.metric.Below {
			op = "≤ "
		}
		if v := j.metric.Warn; v != nil {
			ch.Limits = append(ch.Limits, chart.Limit{Value: *v, Label: "Warnung " + op + fmtLimit(*v, unit)})
		}
		if v := j.metric.Crit; v != nil {
			ch.Limits = append(ch.Limits, chart.Limit{Value: *v, Label: "Kritisch " + op + fmtLimit(*v, unit), Crit: true})
		}
	}
	if ps := ch.Lines[0].Points; len(ps) > 0 {
		ch.Mark = j.mark(ps[len(ps)-1].Avg, unit)
	}
	data, err := ch.PNG()
	if err != nil {
		return nil, "", err
	}
	return data, j.caption(main, ch.Lines[0].Points, unit), nil
}

// mark labels the latest value v: "0 %" with "wieder OK" once the alert is over. Within the limits
// of an open alert (one that waits, or that another value keeps open) it says nothing about the state.
func (j chartJob) mark(v float64, unit string) *chart.Mark {
	m := &chart.Mark{Label: fmtValue(v, unit)}
	broken := func(limit *float64) bool {
		return limit != nil && j.metric.Name != forecastMetric && (j.metric.Below && v <= *limit || !j.metric.Below && v >= *limit)
	}
	switch {
	case broken(j.metric.Crit):
		m.Level = chart.Crit
	case broken(j.metric.Warn):
		m.Level = chart.Warn
	case j.ended:
		m.Level, m.Note = chart.OK, "wieder OK"
	}
	return m
}

// caption names the chart and its extreme value: "srv-pve02: IO-Wartezeit – höchster Wert 33 %
// (14:07), zuletzt 8 %". It is also what a mail program shows that blocks pictures.
func (j chartJob) caption(s store.Series, ps []chart.Point, unit string) string {
	inst := s.Instance
	if strings.HasPrefix(j.check, "net:") || redundantInstance(j.checkName, inst) || strings.Contains(strings.ToLower(j.checkName), strings.ToLower(inst)) {
		inst = ""
	}
	title := instanceLabel(MetricLabel(s.Name), inst)
	if inst == "" && j.checkName != "" && j.prefix != "" && !strings.Contains(strings.ToLower(j.checkName), strings.ToLower(j.prefix)) && !strings.Contains(strings.ToLower(title), strings.ToLower(j.checkName)) {
		title = j.checkName + ", " + title
	}
	if j.prefix != "" {
		title = j.prefix + ": " + title
	}
	if len(ps) == 0 {
		return title
	}
	best, word := ps[0], "höchster"
	value := func(p chart.Point) float64 { return p.Max }
	if j.metric.Below && j.metric.Name != forecastMetric {
		word, value = "niedrigster", func(p chart.Point) float64 { return p.Min }
	}
	for _, p := range ps {
		if d := value(p) - value(best); word == "höchster" && d > 0 || word == "niedrigster" && d < 0 {
			best = p
		}
	}
	last := ps[len(ps)-1]
	when := time.Unix(best.TS, 0).Format("15:04")
	if last.TS-best.TS >= 12*3600 {
		when = time.Unix(best.TS, 0).Format("02.01. 15:04")
	}
	return fmt.Sprintf("%s – %s Wert %s (%s), zuletzt %s", title, word, fmtValue(value(best), unit), when, fmtValue(last.Avg, unit))
}

// withPictures adds the pictures of a message that is about to be sent.
func withPictures(m notify.Message) notify.Message {
	if m.Pictures == nil {
		return m
	}
	p := m.Pictures()
	if len(p.Images) == 0 {
		return m
	}
	d := notify.Details{}
	if m.Details != nil {
		d = *m.Details // shared with the event
	}
	d.ImagesTitle, d.Images = p.Title, append(slices.Clip(d.Images), p.Images...)
	m.Details = &d
	m.Attachments = append(slices.Clip(m.Attachments), p.Attachments...)
	return m
}
