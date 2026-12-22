package core

import (
	"reflect"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
)

// Changed thresholds apply at once: the last values are judged again, without waiting for the next
// poll or report. Until then the page would show a state that does not match its settings.

// thresholdLists are the lists that apply to d with the settings s, the first match decides.
func thresholdLists(d model.Device, s Settings) [][]model.Threshold {
	return append(append([][]model.Threshold{d.Thresholds}, s.SharedThresholds(d)...), model.DefaultThresholds())
}

// sameLimits reports whether m is judged alike by both lists.
func sameLimits(m model.Metric, a, b [][]model.Threshold) bool {
	x, okX := findThreshold(m, a...)
	y, okY := findThreshold(m, b...)
	if !okX || !okY {
		return okX == okY
	}
	return x.Below == y.Below && max(x.Count, 1) == max(y.Count, 1) && reflect.DeepEqual(x.Warn, y.Warn) && reflect.DeepEqual(x.Crit, y.Crit)
}

// rejudge evaluates the checks of d again whose thresholds are no longer those of before. It reports
// whether there were any. Checks without current values wait for the next ones, and a bad value
// counts once, however often the threshold is changed. Caller holds c.mu and calls finish.
func (c *Core) rejudge(d model.Device, rt *devState, checks []model.CheckStatus, before [][]model.Threshold, now int64) ([]model.CheckStatus, bool) {
	if !d.Enabled {
		return checks, false
	}
	s := c.Settings()
	after, shared, changed := thresholdLists(d, s), s.SharedThresholds(d), false
	for i, cs := range checks {
		if cs.Native == model.StateUnknown || cs.Absent || cs.Unreadable || cs.LostSince != 0 ||
			!slices.ContainsFunc(cs.Metrics, func(m model.Metric) bool { return !sameLimits(m, before, after) }) {
			continue
		}
		if !changed {
			checks, changed = slices.Clone(checks), true
		}
		ch := cs.Check
		ch.State = cs.Native
		ch.Metrics = slices.DeleteFunc(slices.Clone(ch.Metrics), func(m model.Metric) bool { return strings.HasPrefix(m.Name, "forecast.") }) // evaluate adds them
		cs.Pending = 0
		checks[i] = c.evaluate(d, rt, map[string]model.CheckStatus{cs.Key: cs}, ch, now, shared)
	}
	return checks, changed
}

// rejudgeAll does it for all devices after the settings changed from old.
func (c *Core) rejudgeAll(old Settings) {
	s := c.Settings()
	if reflect.DeepEqual(s.Thresholds, old.Thresholds) && reflect.DeepEqual(s.Profiles, old.Profiles) && reflect.DeepEqual(s.fromCentral, old.fromCentral) {
		return
	}
	now := c.Now().Unix()
	c.mu.Lock()
	defer c.mu.Unlock()
	for id, d := range c.devices {
		if rt := c.rt[id]; rt != nil {
			if checks, changed := c.rejudge(d, rt, rt.st.Checks, thresholdLists(d, old), now); changed {
				c.finish(d, rt, checks, now)
			}
		}
	}
}
