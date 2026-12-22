package core

import (
	"context"
	"errors"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
)

// Availability reports are derived from the alerts (kept 400 days): a device is down while
// its reach check has an alert (unreachable, agent silent) and impaired while a
// business-critical check (model.Device.Critical) is critical by the device's own report – both
// count against its availability. Warnings, critical values above a threshold (CPU, memory,
// disk: model.Alert.CritThreshold) and checks that are not business-critical are notes: they
// do not lower it. Virtual machines and containers (model.GuestCheck) are rows of their own:
// a business-critical guest is down while its check is critical (stopped, failed), and the
// host does not count it. A problem that begins during a maintenance raises no alert, so it
// counts as available; an alert open when the maintenance starts goes on and keeps counting.
// Devices that are switched off or raise no alerts (model.Device.NoAlerts) are left out: nothing
// says whether they were available, and as 100 % they would raise the total. An alert
// counts as critical from the first to the last time it was (model.Alert.CritSpan).

// MaxReportDays is the longest period a report covers (the default alert retention).
const MaxReportDays = 400

// ReportCheck is one check with alerts in the period.
type ReportCheck struct {
	Key      string `json:"key"`
	Name     string `json:"name"`
	Critical bool   `json:"critical"` // business-critical: its critical time lowers the availability
	Alerts   int    `json:"alerts"`
	// Counted is the critical time that lowered the availability (an outage of a guest, else an
	// impairment): business-critical and reported by the device, not by a threshold.
	Counted int64 `json:"counted"`
	Crit    int64 `json:"crit"`    // seconds with a critical alert
	Warn    int64 `json:"warn"`    // seconds with a warning
	Longest int64 `json:"longest"` // longest alert, seconds
}

// ReportDevice is the availability of one device in the period.
type ReportDevice struct {
	ID       string `json:"id"`
	Name     string `json:"name"` // "<parent> / <node>" for an attached agent
	Type     string `json:"type"`
	Group    string `json:"group,omitempty"`
	ParentID string `json:"parent_id,omitempty"`
	Enabled  bool   `json:"enabled"`
	// Guest is the check key of a virtual machine or container on the device ID (model.GuestCheck);
	// Name is then the check's name and Host the device's.
	Guest string `json:"guest,omitempty"`
	Host  string `json:"host,omitempty"`
	// Test: a test system (model.Device.Test) or a guest that is not business-critical – none of
	// its problems lowers the availability.
	Test bool `json:"test,omitempty"`
	// Covered is the part of the period the device existed (seconds).
	Covered int64 `json:"covered"`
	// Availability is the percentage of Covered without an outage or impairment.
	Availability float64 `json:"availability"`
	Downtime     int64   `json:"downtime"` // seconds unreachable (a guest: stopped or failed)
	Outages      int     `json:"outages"`
	Longest      int64   `json:"longest"` // longest outage, seconds
	// Impaired is the time a business-critical check was critical while the device was
	// reachable (seconds); Impairments counts those alerts.
	Impaired    int64         `json:"impaired"`
	Impairments int           `json:"impairments"`
	Notes       int           `json:"notes"`        // other alerts: warnings, checks that are not business-critical
	Alerts      int           `json:"alerts"`       // alerts of all checks
	ProblemTime int64         `json:"problem_time"` // seconds with at least one alert (reach excluded)
	Checks      []ReportCheck `json:"checks"`       // checks with alerts, impairments first
}

// Report is the availability of all devices in [From, To).
type Report struct {
	From     int64          `json:"from"`
	To       int64          `json:"to"`
	Instance string         `json:"instance"`
	Devices  []ReportDevice `json:"devices"` // least available first
	// Availability is the mean over the devices, weighted by their covered time; nil
	// without devices.
	Availability *float64 `json:"availability"`
	Downtime     int64    `json:"downtime"`
	Outages      int      `json:"outages"`
	Impaired     int64    `json:"impaired"`
	Impairments  int      `json:"impairments"`
	Notes        int      `json:"notes"`
	Alerts       int      `json:"alerts"`
	// LeftOut counts the devices of the period that are not in the report: switched off now or
	// without alerts.
	LeftOut int `json:"left_out"`
}

// ErrReportPeriod is returned for an empty or too long period.
var ErrReportPeriod = errors.New("Zeitraum ungültig: Ende nach Beginn und höchstens 400 Tage")

type span struct{ from, to int64 }

// unionLen is the length of the union of spans.
func unionLen(list []span) int64 {
	if len(list) == 0 {
		return 0
	}
	slices.SortFunc(list, func(a, b span) int { return int(a.from - b.from) })
	var total int64
	cur := list[0]
	for _, s := range list[1:] {
		if s.from <= cur.to {
			cur.to = max(cur.to, s.to)
			continue
		}
		total += cur.to - cur.from
		cur = s
	}
	return total + cur.to - cur.from
}

// Report computes the availability of every device that can alert in [from, to); to is capped at now.
func (c *Core) Report(ctx context.Context, from, to int64) (Report, error) {
	now := c.Now().Unix()
	to = min(to, now)
	if to <= from || to-from > MaxReportDays*86400 {
		return Report{}, ErrReportPeriod
	}
	alerts, err := c.St.AlertsBetween(ctx, from, to)
	if err != nil {
		return Report{}, err
	}
	byDev := map[string][]model.Alert{}
	for _, a := range alerts {
		if !model.SeparateCheck(a.CheckKey) { // updates and event rules have their own pages
			byDev[a.DeviceID] = append(byDev[a.DeviceID], a)
		}
	}

	c.mu.Lock()
	devs := make([]model.Device, 0, len(c.devices))
	names := map[string]string{}
	for _, d := range c.devices {
		devs = append(devs, d)
		names[d.ID] = c.displayName(d)
	}
	c.mu.Unlock()

	rep := Report{From: from, To: to, Instance: c.InstanceName(), Devices: []ReportDevice{}}
	var covSum, upSum int64
	add := func(rd ReportDevice) {
		rep.Devices = append(rep.Devices, rd)
		covSum += rd.Covered
		upSum += rd.Covered - rd.Downtime - rd.Impaired
		rep.Downtime += rd.Downtime
		rep.Outages += rd.Outages
		rep.Impaired += rd.Impaired
		rep.Impairments += rd.Impairments
		rep.Notes += rd.Notes
		rep.Alerts += rd.Alerts
	}
	for _, d := range devs {
		start := max(from, d.Created)
		if start >= to {
			continue // created after the period
		}
		if !d.Enabled || d.NoAlerts {
			rep.LeftOut++
			continue
		}
		// the guests: those the device has now and those with alerts in the period
		guests := map[string][]model.Alert{}
		var guestKeys []string
		guestNames := map[string]string{}
		for _, cs := range c.Status(d.ID).Checks {
			if model.GuestCheck(cs.Key) && guests[cs.Key] == nil {
				guests[cs.Key], guestNames[cs.Key] = []model.Alert{}, cs.Name
				guestKeys = append(guestKeys, cs.Key)
			}
		}
		var own []model.Alert
		for _, a := range byDev[d.ID] {
			if !model.GuestCheck(a.CheckKey) {
				own = append(own, a)
				continue
			}
			if _, ok := guests[a.CheckKey]; !ok {
				guestKeys = append(guestKeys, a.CheckKey)
			}
			guests[a.CheckKey] = append(guests[a.CheckKey], a)
			if guestNames[a.CheckKey] == "" {
				guestNames[a.CheckKey] = a.CheckName
			}
		}
		base := ReportDevice{ID: d.ID, Name: names[d.ID], Type: d.Type, Group: d.Group, ParentID: d.ParentID, Enabled: d.Enabled,
			Covered: to - start, Test: d.Test, Checks: []ReportCheck{}}
		add(reportRow(base, d, own, start, to, now))
		for _, key := range guestKeys {
			g := base
			g.Guest, g.Name, g.Host, g.ParentID, g.Checks = key, guestNames[key], names[d.ID], "", []ReportCheck{}
			g.Test = !d.Critical(key)
			add(reportRow(g, d, guests[key], start, to, now))
		}
	}
	if covSum > 0 {
		av := 100 * float64(upSum) / float64(covSum)
		rep.Availability = &av
	}
	slices.SortFunc(rep.Devices, func(a, b ReportDevice) int {
		switch {
		case a.Availability < b.Availability:
			return -1
		case a.Availability > b.Availability:
			return 1
		case a.ProblemTime != b.ProblemTime:
			return int(b.ProblemTime - a.ProblemTime)
		}
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return rep, nil
}

// reportRow computes one row of the report from the alerts of its checks in [start, to): a
// device (its reach check is the outage, of a test system a note) or a guest (rd.Guest: its
// critical time is the outage).
func reportRow(rd ReportDevice, d model.Device, alerts []model.Alert, start, to, now int64) ReportDevice {
	checks := map[string]*ReportCheck{}
	var down, impaired, problems []span
	for _, a := range alerts {
		end := a.Ended
		if end == 0 {
			end = now
		}
		s := span{max(a.Started, start), min(end, to)}
		if s.to <= s.from {
			continue
		}
		dur := s.to - s.from
		rd.Alerts++
		if a.CheckKey == reachKey && d.Critical(reachKey) {
			down = append(down, s)
			rd.Outages++
			rd.Longest = max(rd.Longest, dur)
			continue
		}
		problems = append(problems, s)
		rc := checks[a.CheckKey]
		if rc == nil {
			rc = &ReportCheck{Key: a.CheckKey, Name: a.CheckName, Critical: d.Critical(a.CheckKey)}
			checks[a.CheckKey] = rc
		}
		rc.Alerts++
		rc.Longest = max(rc.Longest, dur)
		critFrom, critTo := a.CritSpan(end)
		cs := span{max(critFrom, s.from), min(critTo, s.to)}
		crit := max(0, cs.to-cs.from)
		rc.Crit += crit
		rc.Warn += dur - crit
		switch {
		case !rc.Critical || crit == 0 || a.CritThreshold:
			rd.Notes++
		case rd.Guest != "":
			rc.Counted += crit
			down = append(down, cs)
			rd.Outages++
			rd.Longest = max(rd.Longest, crit)
		default:
			rc.Counted += crit
			impaired = append(impaired, cs)
			rd.Impairments++
		}
	}
	rd.Downtime = unionLen(down)
	rd.ProblemTime = unionLen(problems)
	lost := unionLen(append(slices.Clone(down), impaired...))
	rd.Impaired = lost - rd.Downtime // impairments while unreachable count as the outage
	rd.Availability = 100 * float64(rd.Covered-lost) / float64(rd.Covered)
	for _, rc := range checks {
		rd.Checks = append(rd.Checks, *rc)
	}
	slices.SortFunc(rd.Checks, func(a, b ReportCheck) int {
		if ai, bi := a.Counted > 0, b.Counted > 0; ai != bi {
			if ai {
				return -1
			}
			return 1
		}
		if a.Crit != b.Crit {
			return int(b.Crit - a.Crit)
		}
		if a.Warn != b.Warn {
			return int(b.Warn - a.Warn)
		}
		return strings.Compare(a.Name, b.Name)
	})
	return rd
}
