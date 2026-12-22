package model

import (
	"fmt"
	"math"
)

// Limits of the checks one collection (agent report or poll of a device) may deliver. A real
// agent or device stays far below; a broken or hostile one must not create unbounded series
// or store megabytes of text per check. Excess entries are dropped, not rejected: an agent
// would discard the whole report on a 4xx, and a device should still be monitored.
const (
	MaxReportChecks    = 2000
	MaxCheckMetrics    = 64
	MaxReportMetrics   = 8000
	MaxCheckFacts      = 32
	MaxCheckKeyLen     = 200
	MaxCheckNameLen    = 200
	MaxCheckGroupLen   = 64
	MaxCheckMessageLen = 2000
	MaxMetricNameLen   = 64
	MaxMetricInstLen   = 200
	MaxMetricUnitLen   = 16
	MaxFactKeyLen      = 64
	MaxFactValueLen    = 500
	MaxCheckEvents     = 50 // the event rules keep 10
	MaxCheckRuns       = 50 // backup jobs report MaxJobRuns
	MaxCheckJobs       = 500
	MaxEntryTextLen    = 2000 // message of an event, a run or a run item
	MaxEntryNameLen    = 200  // name, source, log or unit of an event, job or run item
)

// ClipText cuts s to at most n runes.
func ClipText(s string, n int) string {
	if len(s) <= n {
		return s
	}
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// tail keeps the last n entries (lists are oldest first).
func tail[T any](list []T, n int) []T {
	if len(list) > n {
		return list[len(list)-n:]
	}
	return list
}

func limitRuns(runs []JobRun) []JobRun {
	runs = tail(runs, MaxCheckRuns)
	for i := range runs {
		r := &runs[i]
		r.State, r.Message = ClipText(r.State, 16), ClipText(r.Message, MaxEntryTextLen)
		if len(r.Items) > MaxRunItems {
			r.Items = r.Items[:MaxRunItems]
		}
		for j := range r.Items {
			it := &r.Items[j]
			it.Name, it.Node, it.State = ClipText(it.Name, MaxEntryNameLen), ClipText(it.Node, MaxEntryNameLen), ClipText(it.State, 16)
			it.Message = ClipText(it.Message, MaxEntryTextLen)
		}
	}
	return runs
}

// uniqueKey returns key, or with a number behind it when it is in used already, and marks it as
// used. Two checks with one key would open and close the same alert with every evaluation.
func uniqueKey(key string, used map[string]bool) string {
	k := key
	for n := 2; k != "" && used[k]; n++ {
		suffix := fmt.Sprintf(" (%d)", n)
		k = ClipText(key, MaxCheckKeyLen-len(suffix)) + suffix
	}
	used[k] = true
	return k
}

// finite reports whether v is a number: "Inf" and "NaN" cannot be stored as JSON.
func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

// LimitChecks applies the limits, drops values that are no numbers and makes the keys unique.
// It changes the entries of checks in place, but not the metrics behind them: collectors may
// return cached ones. It returns the (possibly shortened) list.
func LimitChecks(checks []Check) []Check {
	used := make(map[string]bool, len(checks))
	if len(checks) > MaxReportChecks {
		checks = checks[:MaxReportChecks]
	}
	metrics := 0
	for i := range checks {
		ch := &checks[i]
		ch.Key = uniqueKey(ClipText(ch.Key, MaxCheckKeyLen), used)
		ch.Name = ClipText(ch.Name, MaxCheckNameLen)
		ch.Group = ClipText(ch.Group, MaxCheckGroupLen)
		ch.Message = ClipText(ch.Message, MaxCheckMessageLen)
		if len(ch.Metrics) > MaxCheckMetrics {
			ch.Metrics = ch.Metrics[:MaxCheckMetrics]
		}
		if left := MaxReportMetrics - metrics; len(ch.Metrics) > left {
			ch.Metrics = ch.Metrics[:max(left, 0)]
		}
		if len(ch.Metrics) > 0 {
			list := make([]Metric, 0, len(ch.Metrics))
			for _, m := range ch.Metrics {
				if !finite(m.Value) {
					continue
				}
				m.Name = ClipText(m.Name, MaxMetricNameLen)
				m.Instance = ClipText(m.Instance, MaxMetricInstLen)
				m.Unit = ClipText(m.Unit, MaxMetricUnitLen)
				list = append(list, m)
			}
			ch.Metrics = list
		}
		metrics += len(ch.Metrics)
		if len(ch.Facts) > 0 {
			facts := make(map[string]string, min(len(ch.Facts), MaxCheckFacts))
			for k, v := range ch.Facts {
				if len(facts) >= MaxCheckFacts {
					break
				}
				facts[ClipText(k, MaxFactKeyLen)] = ClipText(v, MaxFactValueLen)
			}
			ch.Facts = facts
		}
		if len(ch.Events) > MaxCheckEvents {
			ch.Events = ch.Events[:MaxCheckEvents] // newest first
		}
		for j := range ch.Events {
			ev := &ch.Events[j]
			ev.Log, ev.Source, ev.Unit = ClipText(ev.Log, MaxEntryNameLen), ClipText(ev.Source, MaxEntryNameLen), ClipText(ev.Unit, MaxEntryNameLen)
			ev.Message = ClipText(ev.Message, MaxEntryTextLen)
		}
		ch.Runs = limitRuns(ch.Runs)
		if len(ch.Jobs) > MaxCheckJobs {
			ch.Jobs = ch.Jobs[:MaxCheckJobs]
		}
		for j := range ch.Jobs {
			jb := &ch.Jobs[j]
			jb.ID, jb.Name = ClipText(jb.ID, MaxEntryNameLen), ClipText(jb.Name, MaxEntryNameLen)
			jb.Schedule, jb.Target = ClipText(jb.Schedule, MaxEntryNameLen), ClipText(jb.Target, MaxEntryNameLen)
			jb.Selection = ClipText(jb.Selection, MaxEntryTextLen)
			jb.Runs = limitRuns(jb.Runs)
		}
	}
	return checks
}
