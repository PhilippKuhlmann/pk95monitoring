package core

import (
	"context"
	"fmt"
	"log"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// maxValueAge is how old a cpu/mem/disk value may be to be shown in lists (seconds).
const maxValueAge = 600

// Status returns the runtime status of a device (State "unknown" when never polled).
func (c *Core) Status(id string) model.DeviceStatus {
	c.mu.Lock()
	defer c.mu.Unlock()
	if rt := c.rt[id]; rt != nil {
		st := cloneStatus(rt.st)
		st.Inventory = nil // internal; new checks are in Checks (mode "new"), vanished ones in Vanished
		c.agentFacts(c.devices[id], &st)
		if t := c.causeText(c.devices[id]); t != "" {
			st.Message = t
		}
		return st
	}
	return model.DeviceStatus{DeviceID: id, State: model.StateUnknown, Checks: []model.CheckStatus{}}
}

func countChecks(typ string, checks []model.CheckStatus) CheckCounts {
	var n CheckCounts
	for _, cs := range checks {
		if !model.OwnCheck(typ, cs.Key) {
			continue // counted on their own pages
		}
		switch {
		case cs.Acked:
			n.Acked++
		case cs.State == model.StateInfo:
			n.Info++
		}
		switch devStateOf(cs) {
		case model.StateOK:
			n.OK++
		case model.StateWarn:
			n.Warn++
		case model.StateCrit:
			n.Crit++
		default:
			n.Unknown++
		}
	}
	return n
}

// latestValues returns the newest value per device of a metric (max over instances),
// ignoring values older than maxValueAge.
func (c *Core) latestValues() map[string]map[string]float64 {
	out := map[string]map[string]float64{}
	list, err := c.St.LatestSeries("cpu.usage", "mem.usage", "disk.usage")
	if err != nil {
		log.Printf("latest series: %v", err)
		return out
	}
	limit := c.Now().Unix() - maxValueAge
	for _, s := range list {
		if s.LastTS < limit {
			continue
		}
		m := out[s.DeviceID]
		if m == nil {
			m = map[string]float64{}
			out[s.DeviceID] = m
		}
		if v, ok := m[s.Name]; !ok || s.LastValue > v {
			m[s.Name] = s.LastValue
		}
	}
	return out
}

func valuePtr(m map[string]float64, name string) *float64 {
	if v, ok := m[name]; ok {
		return &v
	}
	return nil
}

// Rows returns the list view of the top-level devices: agents attached to another device
// are left out, their parent's state, message and check counts include them.
func (c *Core) Rows() []DeviceRow { return c.rows(false) }

// AllRows returns the list view of every device, attached agents included (with ParentID and
// ParentName and their own state).
func (c *Core) AllRows() []DeviceRow { return c.rows(true) }

func (c *Core) rows(all bool) []DeviceRow {
	vals := c.latestValues()
	devs := c.Devices()
	now := c.Now().Unix()
	rows := make([]DeviceRow, 0, len(devs))
	c.mu.Lock()
	defer c.mu.Unlock()
	kids := c.childMap()
	for _, d := range devs {
		if !all && c.attached(d) {
			continue
		}
		rows = append(rows, c.row(d, vals, kids[d.ID], now))
	}
	return rows
}

// row builds the list entry of a device (with its attached agents kids). vals are the latest
// cpu/mem/disk values per device. Caller holds c.mu.
func (c *Core) row(d model.Device, vals map[string]map[string]float64, kids []model.Device, now int64) DeviceRow {
	r := DeviceRow{ID: d.ID, Name: d.Name, Type: d.Type, Icon: c.iconOf(d, map[string][]model.Device{d.ID: kids}), Host: d.Host, Group: d.Group, Enabled: d.Enabled,
		NoAlerts: d.NoAlerts, State: model.StateUnknown, Attached: len(kids)}
	r.CPU, r.Mem, r.Disk = loadOf(d, vals, kids)
	if d.Maintenance != nil {
		r.MaintenanceUntil = d.Maintenance.Until
	}
	for _, k := range kids {
		if !slices.Contains(r.AttachedTypes, k.Type) {
			r.AttachedTypes = append(r.AttachedTypes, k.Type)
		}
	}
	if p, ok := c.parentOf(d); ok {
		r.ParentID, r.ParentName = p.ID, p.Name
	}
	cb := c.combine(d, kids, now)
	r.State, r.Message, r.Since, r.LastPoll, r.Checks = cb.state, cb.message, cb.since, cb.lastPoll, cb.checks
	if d.Agent != nil {
		r.OS, r.Platform, r.AgentVersion = d.Agent.OS, platformText(*d.Agent), d.Agent.Version
	}
	return r
}

// loadOf returns the latest cpu, mem and disk values of a device. A parent without values of
// its own (SNMP, net) shows the highest value of its agents.
func loadOf(d model.Device, vals map[string]map[string]float64, kids []model.Device) (cpu, mem, disk *float64) {
	own := vals[d.ID]
	cpu, mem, disk = valuePtr(own, "cpu.usage"), valuePtr(own, "mem.usage"), valuePtr(own, "disk.usage")
	if own == nil {
		for _, k := range kids {
			cpu = maxPtr(cpu, vals[k.ID], "cpu.usage")
			mem = maxPtr(mem, vals[k.ID], "mem.usage")
			disk = maxPtr(disk, vals[k.ID], "disk.usage")
		}
	}
	return cpu, mem, disk
}

// maxPtr returns the larger of cur and m[name].
func maxPtr(cur *float64, m map[string]float64, name string) *float64 {
	v := valuePtr(m, name)
	if v == nil || (cur != nil && *cur >= *v) {
		return cur
	}
	return v
}

// Groups returns the distinct, non-empty groups of the top-level devices, sorted.
func (c *Core) Groups() []string {
	c.mu.Lock()
	seen := map[string]bool{}
	out := []string{}
	for _, d := range c.devices {
		if d.Group != "" && !seen[d.Group] && !c.attached(d) {
			seen[d.Group] = true
			out = append(out, d.Group)
		}
	}
	c.mu.Unlock()
	slices.SortFunc(out, func(a, b string) int { return strings.Compare(strings.ToLower(a), strings.ToLower(b)) })
	return out
}

// countRow adds a device to the counts: disabled > maintenance > state.
func (n *Counts) add(r DeviceRow, now int64) {
	switch {
	case !r.Enabled:
		n.Disabled++
	case r.MaintenanceUntil > now:
		n.Maintenance++
	default:
		switch r.State {
		case model.StateOK:
			n.OK++
		case model.StateWarn:
			n.Warn++
		case model.StateCrit:
			n.Crit++
		default:
			n.Unknown++
		}
	}
}

// Overview returns the dashboard data.
func (c *Core) Overview(ctx context.Context) (Overview, error) {
	rows := c.Rows()
	now := c.Now().Unix()
	var n Counts
	for _, r := range rows {
		n.add(r, now)
	}
	alerts, err := c.St.ActiveAlerts()
	if err != nil {
		return Overview{}, err
	}
	events, err := c.St.Events(ctx, "", 0, 10)
	if err != nil {
		return Overview{}, err
	}
	alerts = c.ExplainAlerts(c.withoutHeld(alerts, now))
	if events == nil {
		events = []store.Event{}
	}
	recent, err := c.recentEvents(ctx, now)
	if err != nil {
		return Overview{}, err
	}
	t, offline, problems, infos := c.dashboard(now, nil)
	keyEnds, _, _ := c.GraphKeyEnds()
	return Overview{Counts: n, Totals: t, Offline: offline, Problems: problems, Infos: infos, Devices: rows, Alerts: alerts,
		Events: events, Recent: recent, Groups: c.Groups(), Outlook: c.outlook(nil), NotifyFailed: c.NotifyFailures(), MailKeyEnds: keyEnds}, nil
}

// deviceSummary is a device of the external API; a parent includes its attached agents
// (kids) like in the lists. Caller holds c.mu.
func (c *Core) deviceSummary(d model.Device, vals map[string]map[string]float64, kids []model.Device, now int64) model.DeviceSummary {
	s := model.DeviceSummary{ID: d.ID, Name: d.Name, Type: d.Type, Group: d.Group, Host: d.Host, Enabled: d.Enabled,
		Maintenance: d.InMaintenance(now), State: model.StateUnknown, Checks: map[string]int{}}
	if rt := c.rt[d.ID]; rt != nil {
		cb := c.combine(d, kids, now)
		s.State, s.Message, s.LastSeen = cb.state, cb.message, rt.st.LastOK
		n := cb.checks
		s.Checks = map[string]int{"ok": n.OK, "warn": n.Warn, "crit": n.Crit, "unknown": n.Unknown}
	}
	if d.Agent != nil && d.Agent.LastSeen > 0 {
		s.LastSeen = d.Agent.LastSeen
	}
	s.CPU, s.Mem, s.Disk = loadOf(d, vals, kids)
	return s
}

// Summary returns the summary for the external API and the central push. It lists the
// top-level devices (attached agents are part of their parent), each counted once.
func (c *Core) Summary() model.Summary {
	now := c.Now().Unix()
	devs := c.Devices()
	var n Counts
	sum := model.Summary{Instance: c.InstanceName(), Version: c.Opt.Version, URL: c.PublicURL(), Time: now,
		Devices: make([]model.DeviceSummary, 0, len(devs))}
	worst := ""
	vals := c.latestValues()
	c.mu.Lock()
	kids := c.childMap()
	for _, d := range devs {
		if c.attached(d) {
			continue
		}
		ds := c.deviceSummary(d, vals, kids[d.ID], now)
		sum.Devices = append(sum.Devices, ds)
		n.add(c.row(d, nil, kids[d.ID], now), now)
		if d.Enabled && !ds.Maintenance && ds.State != model.StateUnknown {
			worst = model.Worst(worst, ds.State)
		}
	}
	c.mu.Unlock()
	switch {
	case worst != "":
		sum.State = worst
	case n.Unknown > 0:
		sum.State = model.StateUnknown
	default:
		sum.State = model.StateOK
	}
	sum.Counts = map[string]int{"ok": n.OK, "warn": n.Warn, "crit": n.Crit, "unknown": n.Unknown,
		"maintenance": n.Maintenance, "disabled": n.Disabled}
	alerts, err := c.St.ActiveAlerts()
	if err != nil {
		log.Printf("summary alerts: %v", err)
	}
	sum.Alerts = c.ExplainAlerts(c.withoutHeld(alerts, c.Now().Unix()))
	return sum
}

// withoutHeld drops the alerts of devices in maintenance: they go on (with their
// acknowledgement) after the maintenance but are not shown as open problems meanwhile.
func (c *Core) withoutHeld(alerts []model.Alert, now int64) []model.Alert {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]model.Alert, 0, len(alerts))
	for _, a := range alerts {
		if d, ok := c.devices[a.DeviceID]; ok && d.InMaintenance(now) {
			continue
		}
		out = append(out, a)
	}
	return out
}

// DeviceSummary returns one device of the external API, or store.ErrNotFound.
func (c *Core) DeviceSummary(id string) (model.DeviceSummary, error) {
	vals := c.latestValues()
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[id]
	if !ok {
		return model.DeviceSummary{}, store.ErrNotFound
	}
	return c.deviceSummary(d, vals, c.childrenOf(d.ID), c.Now().Unix()), nil
}

// AckOptions are the period and the note of an acknowledgement.
type AckOptions struct {
	Until int64  // end of the acknowledgement (unix seconds); 0 = until the alert gets worse
	Note  string // free text, shown with the alert
}

// AckAlert acknowledges an alert: no reminders, the check counts as ok for its device until
// the alert gets worse or, with o.Until, until that time (whichever comes first).
func (c *Core) AckAlert(id int64, user string, o AckOptions) error {
	now := c.Now().Unix()
	o.Note = strings.TrimSpace(o.Note)
	// Store and memory change under one lock: a sync in between would write the open
	// alert back without the acknowledgement.
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.St.AckAlert(id, user, now, o.Until, o.Note); err != nil {
		return err
	}
	c.setAckLocked(id, user, now, o, user)
	return nil
}

// UnackAlert removes the acknowledgement of an alert (store.ErrNotFound when unknown).
func (c *Core) UnackAlert(id int64, user string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.St.UnackAlert(id); err != nil {
		return err
	}
	c.setAckLocked(id, "", 0, AckOptions{}, user)
	return nil
}

// ackText describes an acknowledgement for events and notifications.
func (c *Core) ackText(actor string, o AckOptions) string {
	t := "Quittiert von " + actor + ". Keine Erinnerungen, bis es schlimmer wird."
	if o.Until > 0 {
		t = "Quittiert von " + actor + " bis " + c.fmtTime(o.Until) + " Uhr. Keine Erinnerungen bis dahin, außer es wird schlimmer."
	}
	if o.Note != "" {
		t += "\nNotiz: " + o.Note
	}
	return t
}

// setAckLocked (c.mu held) updates an open alert in memory, re-derives its device state (an acknowledged
// problem counts as ok) and logs the change.
func (c *Core) setAckLocked(id int64, ackedBy string, at int64, o AckOptions, actor string) {
	now := c.Now().Unix()
	for _, oa := range c.open {
		if oa.a.ID != id {
			continue
		}
		oa.a.AckedBy, oa.a.AckedAt, oa.a.AckUntil, oa.a.AckNote = ackedBy, at, o.Until, o.Note
		d, ok := c.devices[oa.a.DeviceID]
		if !ok || c.rt[d.ID] == nil {
			break
		}
		rt := c.rt[d.ID]
		// from now on only more errors than these count as worse (not evaluated since the start:
		// the stored ones)
		if list, ok := rt.errs[oa.a.CheckKey]; ok && ackedBy != "" {
			if err := c.noteCounters(oa, list); err != nil {
				log.Printf("alert counters: %v", err)
			}
		}
		c.finish(d, rt, rt.st.Checks, now)
		name := c.displayName(d)
		if ackedBy != "" {
			c.Event("info", name, fmt.Sprintf("Alarm quittiert: %s – %s", name, oa.a.CheckName), c.ackText(actor, o), nil, false)
		} else {
			c.Event("info", name, fmt.Sprintf("Quittierung aufgehoben: %s – %s", name, oa.a.CheckName), "Aufgehoben von "+actor+". Der Alarm zählt wieder als offen.", nil, false)
		}
		break
	}
}
