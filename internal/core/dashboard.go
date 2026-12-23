package core

import (
	"context"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Dashboard parts of the overview: totals, unreachable devices, checks with a problem and
// the events of the last hours.

// recentHours is how far back the dashboard lists events; recentMax bounds the list.
const (
	recentHours = 12
	recentMax   = 300
)

// Totals are the general numbers of the dashboard. Devices counts what the device list shows
// (attached agents belong to their device): online, offline, in maintenance or without data yet.
// Checks count every device's checks except the reachability and the inventory, quiet ones
// included; those of an unreachable device are stale and not counted.
type Totals struct {
	Devices       int `json:"devices"`         // enabled devices
	Online        int `json:"online"`          // of these: reachable, not in maintenance
	DevOffline    int `json:"devices_offline"` // of these: unreachable, not in maintenance
	Agents        int `json:"agents"`          // enabled agents (attached ones included)
	Disabled      int `json:"disabled"`        // switched off
	Checks        int `json:"checks"`
	ChecksOK      int `json:"checks_ok"`
	ChecksWarn    int `json:"checks_warn"`
	ChecksCrit    int `json:"checks_crit"`
	ChecksUnknown int `json:"checks_unknown"`
	Offline       int `json:"offline"`     // DevOffline and unreachable attached devices
	Maintenance   int `json:"maintenance"` // devices in maintenance
}

// DashCheck is a line of the dashboard: an unreachable device or a check with a problem.
type DashCheck struct {
	DeviceID   string `json:"device_id"`
	Device     string `json:"device"` // "<parent> / <agent>" for an attached agent
	DeviceType string `json:"device_type"`
	Icon       string `json:"icon"` // symbol of the device
	Folder     string `json:"folder,omitempty"`
	Key        string `json:"key"`
	Name       string `json:"name"`
	Group      string `json:"group,omitempty"`
	State      string `json:"state"`
	Message    string `json:"message"`
	Since      int64  `json:"since"`
	LastOK     int64  `json:"last_ok,omitempty"` // offline: last successful contact
	Acked      bool   `json:"acked,omitempty"`
	// Cause: unreachable only because of the device it depends on (named in Message)
	Cause string `json:"cause,omitempty"` // its ID
}

// dashboard collects totals, offline devices and problem checks. Devices that are disabled
// or in maintenance are counted but not listed; quiet and new checks are never problems.
// infos are the checks with a mere information (updates to install), by device.
// keep chooses the devices (nil = all); it is called with c.mu held.
func (c *Core) dashboard(now int64, keep func(model.Device) bool) (t Totals, offline, problems, infos []DashCheck) {
	c.mu.Lock()
	defer c.mu.Unlock()
	offline, problems, infos = []DashCheck{}, []DashCheck{}, []DashCheck{}
	kids := c.childMap()
	for _, d := range c.devices {
		if keep != nil && !keep(d) {
			continue
		}
		top := !c.attached(d)
		if !d.Enabled {
			if top {
				t.Disabled++
			}
			continue
		}
		if top {
			t.Devices++
		}
		if d.Type == model.TypeAgent {
			t.Agents++
		}
		maint := d.InMaintenance(now)
		if maint && top {
			t.Maintenance++
		}
		rt := c.rt[d.ID]
		if rt == nil {
			continue
		}
		folder := d.Group
		if p, ok := c.parentOf(d); ok {
			folder = p.Group
		}
		line := func(cs model.CheckStatus) DashCheck {
			msg := cs.Reason
			if msg == "" {
				msg = cs.Message
			}
			l := DashCheck{DeviceID: d.ID, Device: c.displayName(d), DeviceType: d.Type, Icon: c.iconOf(d, kids), Folder: folder, Key: cs.Key,
				Name: cs.Name, Group: cs.Group, State: cs.State, Message: msg, Since: cs.Since, Acked: cs.Acked}
			if connectivity(cs.Key) && cs.State == model.StateCrit {
				if u, ok := c.causeOf(d); ok {
					l.Cause, l.Message = u.ID, c.causeText(d)
				}
			}
			return l
		}
		bad := func(cs model.CheckStatus) bool {
			return !maint && cs.Mode == "" && (cs.State == model.StateWarn || cs.State == model.StateCrit)
		}
		reach, hasReach := rt.check(reachKey)
		if hasReach && reach.State == model.StateCrit && !maint {
			// the checks of an unreachable device are stale: its offline line says it all
			t.Offline++
			if top {
				t.DevOffline++
			}
			l := line(reach)
			l.LastOK = rt.st.LastOK
			offline = append(offline, l)
			continue
		}
		known := len(rt.st.Checks) > 0 // network checks have no reachability of their own
		if hasReach {
			known = reach.State == model.StateOK || reach.State == model.StateWarn
		}
		if top && !maint && known {
			t.Online++
		}
		for _, cs := range rt.st.Checks {
			switch cs.Key {
			case reachKey:
				continue
			case model.DiscoveryKey:
				if bad(cs) {
					problems = append(problems, line(cs))
				}
				continue
			}
			t.Checks++
			switch cs.State {
			case model.StateOK, model.StateInfo:
				t.ChecksOK++
			case model.StateWarn:
				t.ChecksWarn++
			case model.StateCrit:
				t.ChecksCrit++
			default:
				t.ChecksUnknown++
			}
			switch {
			case bad(cs):
				problems = append(problems, line(cs))
			case cs.State == model.StateInfo && !maint && cs.Mode == "":
				infos = append(infos, line(cs))
			}
		}
	}
	slices.SortFunc(offline, func(a, b DashCheck) int { // open before acknowledged, causes first, longest outage first
		if a.Acked != b.Acked {
			if a.Acked {
				return 1
			}
			return -1
		}
		if (a.Cause == "") != (b.Cause == "") {
			if a.Cause == "" {
				return -1
			}
			return 1
		}
		if a.Since != b.Since {
			return cmpInt(a.Since, b.Since)
		}
		return strings.Compare(strings.ToLower(a.Device), strings.ToLower(b.Device))
	})
	slices.SortFunc(problems, func(a, b DashCheck) int {
		// open before acknowledged, crit before warn, newest first
		if a.Acked != b.Acked {
			if a.Acked {
				return 1
			}
			return -1
		}
		if r := model.Rank(b.State) - model.Rank(a.State); r != 0 {
			return r
		}
		if a.Since != b.Since {
			return cmpInt(b.Since, a.Since)
		}
		return strings.Compare(strings.ToLower(a.Device+" "+a.Name), strings.ToLower(b.Device+" "+b.Name))
	})
	slices.SortFunc(infos, func(a, b DashCheck) int {
		return strings.Compare(strings.ToLower(a.Device+" "+a.Name), strings.ToLower(b.Device+" "+b.Name))
	})
	return t, offline, problems, infos
}

func cmpInt(a, b int64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// recentEvents returns the events of the last recentHours hours (at most recentMax), newest first.
func (c *Core) recentEvents(ctx context.Context, now int64) ([]store.Event, error) {
	evs, err := c.St.Events(ctx, "", 0, recentMax)
	if err != nil {
		return nil, err
	}
	cut := now - recentHours*3600
	out := evs[:0]
	for _, e := range evs {
		if e.TS >= cut {
			out = append(out, e)
		}
	}
	return out, nil
}
