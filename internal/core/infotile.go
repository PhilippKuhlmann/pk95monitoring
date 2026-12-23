package core

import (
	"context"
	"slices"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Tiles that show parts of the overview instead of a metric (see dashboard.go and outlook.go):
// how many devices and services are fine, the open problems, what runs out next, the last events. Also
// the network map (netmap.go).

// tileShows are the parts of a tile that can be chosen (Tile.Show).
var tileShows = map[string][]string{
	TileClock:    {"seconds", "date", "live"},
	TileStatus:   {"online", "offline", "ok", "warn", "crit"},
	TileProblems: {"offline", "crit", "warn", "acked"}, // warn: with the infos; acked: acknowledged ones too, at the end
	TileOutlook:  {"backups", "storage", "expiry", "updates"},
	TileEvents:   {"info"}, // without it only warnings and errors
}

// isInfo reports whether the tile shows a part of the overview.
func (t Tile) isInfo() bool {
	return t.Kind == TileStatus || t.Kind == TileProblems || t.Kind == TileOutlook || t.Kind == TileEvents || t.Kind == TileMap
}

// isList reports whether the tile lists lines, up to Limit.
func (t Tile) isList() bool { return t.Kind == TileProblems || t.Kind == TileEvents }

// TileStatusData counts devices and services, only the chosen ones. Warn and Crit are the open
// problems: acknowledged ones are left out, like on the overview.
type TileStatusData struct {
	Online  *int `json:"online,omitempty"`
	Offline *int `json:"offline,omitempty"`
	// OfflineOpen are the unreachable devices nobody has acknowledged.
	OfflineOpen int  `json:"offline_open"`
	OK          *int `json:"ok,omitempty"`
	Warn        *int `json:"warn,omitempty"`
	Crit        *int `json:"crit,omitempty"`
}

// infoTile reads what such a tile shows.
func (c *Core) infoTile(t Tile) (TileData, error) {
	now := c.Now().Unix()
	out := TileData{From: now, To: now, Items: []TileItem{}}
	shows := func(s string) bool { return slices.Contains(t.Show, s) }
	var keep func(model.Device) bool // with c.mu held
	if len(t.Devices)+len(t.Folders) > 0 {
		keep = func(d model.Device) bool { return c.targetMatches(t.Devices, t.Folders, d) }
	}
	switch t.Kind {
	case TileMap:
		m := c.NetworkMap()
		out.Total, m.Unplaced = len(m.Unplaced), []MapNode{}
		out.Map = &m
	case TileStatus, TileProblems:
		n, offline, problems, infos := c.dashboard(now, keep)
		if t.Kind == TileProblems {
			out.Problems = problemLines(offline, problems, infos, shows)
			out.Total = len(out.Problems)
			out.Problems = out.Problems[:min(len(out.Problems), t.Limit)]
			break
		}
		s := &TileStatusData{}
		crit, warn := 0, 0
		for _, p := range problems {
			switch {
			case p.Acked:
			case p.State == model.StateCrit:
				crit++
			default:
				warn++
			}
		}
		for _, p := range offline {
			if !p.Acked {
				s.OfflineOpen++
			}
		}
		for _, x := range []struct {
			show string
			to   **int
			n    int
		}{{"online", &s.Online, n.Online}, {"offline", &s.Offline, n.Offline}, {"ok", &s.OK, n.ChecksOK}, {"warn", &s.Warn, warn}, {"crit", &s.Crit, crit}} {
			if shows(x.show) {
				*x.to = &x.n
			}
		}
		out.Status = s
	case TileOutlook:
		var ids map[string]bool
		if keep != nil {
			ids = map[string]bool{}
			c.mu.Lock()
			for id, d := range c.devices {
				if keep(d) {
					ids[id] = true
				}
			}
			c.mu.Unlock()
		}
		o := c.outlook(ids)
		if !shows("backups") {
			o.Backups = nil
		}
		if !shows("storage") {
			o.Storage = nil
		}
		if !shows("expiry") {
			o.Expiry = nil
		}
		if !shows("updates") {
			o.Updates = nil
		}
		out.Outlook = &o
	case TileEvents:
		evs, err := c.recentEvents(context.Background(), now)
		if err != nil {
			return out, err
		}
		// Only events of devices: sign-ins and changed settings are nothing for a screen on the wall.
		names := map[string]bool{}
		c.mu.Lock()
		for _, d := range c.devices {
			if keep == nil || keep(d) {
				names[d.Name], names[c.displayName(d)] = true, true
			}
		}
		c.mu.Unlock()
		out.From = now - recentHours*3600
		out.Events = []store.Event{}
		for _, e := range evs {
			if !names[e.Source] || (e.Severity == "info" && !shows("info")) {
				continue
			}
			if out.Total++; out.Total <= t.Limit {
				e.Details = nil
				out.Events = append(out.Events, e)
			}
		}
	}
	return out, nil
}

// problemLines are the chosen problems in the order of the overview: unreachable devices, critical,
// warnings with the infos after them, then the acknowledged ones.
func problemLines(offline, problems, infos []DashCheck, shows func(string) bool) []DashCheck {
	open, acked := []DashCheck{}, []DashCheck{}
	add := func(p DashCheck, kind string) {
		switch {
		case !shows(kind):
		case !p.Acked:
			open = append(open, p)
		case shows("acked"):
			acked = append(acked, p)
		}
	}
	for _, p := range offline {
		add(p, "offline")
	}
	for _, p := range problems {
		add(p, p.State) // warn or crit
	}
	for _, p := range infos {
		add(p, model.StateWarn)
	}
	return append(open, acked...)
}
