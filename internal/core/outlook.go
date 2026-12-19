package core

import (
	"slices"

	"pk95monitoring/internal/model"
)

// Outlook is the row of small fields on the dashboard: whether the backups ran and what becomes
// a problem soon. The numbers are those of the pages "Sicherungen", "Ablaufdaten" and "Updates".
// A field is nil when no device reports anything for it.
type Outlook struct {
	Backups *OutlookBackups `json:"backups"`
	Storage *OutlookDue     `json:"storage"`
	Expiry  *OutlookDue     `json:"expiry"`
	Updates *OutlookUpdates `json:"updates"`
}

// OutlookBackups counts the backups by their current state (the last result of each, however
// long ago); Warn and Crit without acknowledged and quiet ones.
type OutlookBackups struct {
	Total int    `json:"total"`
	OK    int    `json:"ok"`
	Warn  int    `json:"warn"`
	Crit  int    `json:"crit"`
	State string `json:"state"` // ok, warn, crit
}

// OutlookDue is the most urgent of the things that run out: storage that fills up, or a
// certificate, domain, app secret or subscription that expires.
type OutlookDue struct {
	Total int        `json:"total"` // monitored (Next may still be nil)
	Next  *ExpiryRow `json:"next"`  // worst level first, then soonest; not acknowledged or quiet
	More  int        `json:"more"`  // others at warn or crit
	// Handled: rows left out because they are acknowledged or quiet.
	Handled int    `json:"handled"`
	State   string `json:"state"` // level of Next
}

// OutlookUpdates counts the systems with pending updates.
type OutlookUpdates struct {
	Total    int    `json:"total"`
	Pending  int    `json:"pending"`  // systems with pending updates
	Security int    `json:"security"` // of these: with security updates
	State    string `json:"state"`    // worst update check, not acknowledged or quiet
}

// problemState is a state as a level of the outlook: only warn and crit stand out.
func problemState(state string) string {
	if state == model.StateWarn || state == model.StateCrit {
		return state
	}
	return model.StateOK
}

// due picks the most urgent row.
func due(total int, rows []ExpiryRow) *OutlookDue {
	if total == 0 {
		return nil
	}
	o := &OutlookDue{Total: total, State: model.StateOK}
	bad := 0
	for i, r := range rows { // soonest first
		if r.Days == nil {
			continue
		}
		if r.Acked || r.Mode != "" {
			o.Handled++
			continue
		}
		if r.Level != model.StateOK {
			bad++
		}
		if o.Next == nil || model.Rank(r.Level) > model.Rank(o.State) {
			o.Next, o.State = &rows[i], r.Level
		}
	}
	o.More = max(0, bad-1)
	return o
}

// storages counts the checks with a fill level (the ones a forecast is made for); ids: see outlook.
func (c *Core) storages(ids map[string]bool) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := 0
	for id, d := range c.devices {
		rt := c.rt[id]
		if rt == nil || !d.Enabled || (ids != nil && !ids[id]) {
			continue
		}
		for _, cs := range rt.st.Checks {
			if slices.ContainsFunc(cs.Metrics, func(m model.Metric) bool { return slices.Contains(forecastSources, m.Name) }) {
				n++
			}
		}
	}
	return n
}

// outlook collects the fields for the devices ids (nil = all).
func (c *Core) outlook(ids map[string]bool) Outlook {
	var o Outlook
	other := func(id string) bool { return ids != nil && !ids[id] }
	if rows := slices.DeleteFunc(c.Backups().Rows, func(r BackupRow) bool { return other(r.DeviceID) }); len(rows) > 0 {
		b := &OutlookBackups{Total: len(rows), State: model.StateOK}
		for _, r := range rows {
			live := !r.Acked && r.Mode == ""
			switch {
			case r.State == model.StateOK:
				b.OK++
			case r.State == model.StateWarn && live:
				b.Warn++
			case r.State == model.StateCrit && live:
				b.Crit++
			}
			if live {
				b.State = model.Worst(b.State, problemState(r.State))
			}
		}
		o.Backups = b
	}
	var storage, expiry []ExpiryRow
	for _, r := range c.Expiry() {
		switch {
		case other(r.DeviceID):
		case r.Kind == "storage":
			storage = append(storage, r)
		default:
			expiry = append(expiry, r)
		}
	}
	o.Storage, o.Expiry = due(c.storages(ids), storage), due(len(expiry), expiry)
	if rows := slices.DeleteFunc(c.Updates(), func(r UpdateRow) bool { return other(r.DeviceID) }); len(rows) > 0 {
		u := &OutlookUpdates{Total: len(rows), State: model.StateOK}
		for _, r := range rows {
			security := r.Security != nil && *r.Security > 0
			if security {
				u.Security++
			}
			if security || r.Pending != nil && *r.Pending > 0 {
				u.Pending++
			}
			if !r.Acked && r.Mode == "" {
				u.State = model.Worst(u.State, problemState(r.State))
			}
		}
		o.Updates = u
	}
	return o
}
