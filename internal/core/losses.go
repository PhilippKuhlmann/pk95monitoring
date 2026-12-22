package core

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
)

// Two things a state alone does not show: values that stopped arriving although their check is
// still there, and error counters that keep rising under an alert somebody acknowledged.

const (
	lostGrace   = 2 * 3600 // seconds an unreadable check keeps its last values
	growthPause = 3600     // seconds between two reports of rising counters of one alert
)

// keepLost handles a check whose values could not be read (model.Check.Unreadable): for
// lostGrace it keeps the values p had, so a single failed reading neither closes an alert nor
// raises one; then it warns, or stays critical if it was: a disk that failed and then falls
// silent has not become better. A check that never had them stays as it is (unknown: a disk behind a RAID
// controller). It returns the check and the time since which values are missing (0 = none).
func (c *Core) keepLost(ch model.Check, p model.CheckStatus, now int64) (model.Check, int64) {
	if !ch.Unreadable {
		return ch, 0
	}
	var missing []model.Metric
	for _, m := range p.Metrics {
		if !strings.HasPrefix(m.Name, "forecast.") && !slices.ContainsFunc(ch.Metrics, func(x model.Metric) bool { return x.Name == m.Name && x.Instance == m.Instance }) {
			missing = append(missing, m)
		}
	}
	since := p.LostSince
	if since == 0 {
		if len(missing) == 0 {
			return ch, 0
		}
		since = now
	}
	silent := ch.State == model.StateUnknown
	if silent {
		ch.State = model.StateOK
		if p.Native == model.StateWarn || p.Native == model.StateCrit {
			ch.State = p.Native
		}
	}
	if now-since < lostGrace {
		ch.Metrics = append(slices.Clip(ch.Metrics), missing...)
		if silent && ch.State != model.StateOK && p.Message != "" {
			ch.Message = p.Message
		}
		return ch, since
	}
	ch.State = model.Worst(ch.State, model.StateWarn)
	ch.Message = strings.TrimSuffix("Werte seit "+c.fmtTime(since)+" nicht mehr lesbar · "+ch.Message, " · ")
	return ch, since
}

// errorCounters only rise while something gets worse. Their thresholds warn at the first
// error, so the state alone would never tell that there are more.
var errorCounters = map[string]bool{"disk.reallocated": true, "disk.pending": true, "disk.uncorrectable": true, "disk.media_errors": true, "zfs.errors": true}

// counter is an error counter above its threshold.
type counter struct {
	key, label string
	value      float64
}

func counterKey(m model.Metric) string { return m.Name + "\x00" + m.Instance }

// risen describes the counters that are higher than last reported ("" = none).
func (oa *openAlert) risen(list []counter) string {
	if oa.a.Counters == nil {
		return ""
	}
	var out []string
	for _, x := range list {
		old, ok := oa.a.Counters[x.key]
		switch {
		case !ok:
			out = append(out, x.label+": jetzt "+fmtNum(x.value))
		case x.value > old:
			out = append(out, fmt.Sprintf("%s von %s auf %s gestiegen", x.label, fmtNum(old), fmtNum(x.value)))
		}
	}
	return strings.Join(out, ", ")
}

// noteCounters remembers the counters as reported; they never go down, so that a count that
// goes up and down does not report again and again. Caller holds c.mu.
func (c *Core) noteCounters(oa *openAlert, list []counter) error {
	next := maps.Clone(oa.a.Counters)
	if next == nil {
		next = map[string]float64{}
	}
	for _, x := range list {
		next[x.key] = max(next[x.key], x.value)
	}
	if oa.a.Counters != nil && maps.Equal(next, oa.a.Counters) {
		return nil
	}
	if oa.a.ID != 0 { // 0 = not stored, the database cannot be written
		if err := c.St.SetAlertCounters(oa.a.ID, next); err != nil {
			return err
		}
	}
	oa.a.Counters = next
	return nil
}
