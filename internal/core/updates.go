package core

import (
	"slices"
	"strings"

	"pk95monitoring/internal/model"
)

// UpdateRow is the update state of one system: an agent's "updates" check or a Proxmox
// node's "pve:updates:<node>" check.
type UpdateRow struct {
	DeviceID string `json:"device_id"`
	Device   string `json:"device"` // display name ("<parent> / <node>" for an attached agent)
	Name     string `json:"name"`   // check name
	CheckKey string `json:"check_key"`
	Group    string `json:"group,omitempty"`
	Type     string `json:"type"`
	OS       string `json:"os,omitempty"`
	Platform string `json:"platform,omitempty"`
	State    string `json:"state"`
	Acked    bool   `json:"acked,omitempty"`
	Mode     string `json:"mode,omitempty"`
	Message  string `json:"message"`
	// Pending, Security, Age (days since the last installation) and Failed are nil when the
	// system does not report them.
	Pending     *float64 `json:"pending"`
	Security    *float64 `json:"security"`
	Age         *float64 `json:"age"`
	Failed      *float64 `json:"failed"`
	Reboot      bool     `json:"reboot"`
	LastInstall string   `json:"last_install,omitempty"`
	Titles      string   `json:"titles,omitempty"`
	Updated     int64    `json:"updated"` // last poll or report
}

// isUpdateCheck reports whether a check key is an update check.
func isUpdateCheck(key string) bool {
	return key == "updates" || strings.HasPrefix(key, "pve:updates:")
}

// updatesPending reports whether ch is an update check with updates to install. Security updates
// warn on top of that by the threshold of updates.security.
func updatesPending(ch model.Check) bool {
	return isUpdateCheck(ch.Key) && slices.ContainsFunc(ch.Metrics, func(m model.Metric) bool {
		return m.Name == "updates.pending" && m.Value > 0
	})
}

// agentOS is the operating system of an agent device, "" for others.
func agentOS(d model.Device) string {
	if d.Agent == nil {
		return ""
	}
	return d.Agent.OS
}

// dropUpdateChecks removes the update checks u does not watch from all devices at once and ends
// their alerts silently. Checks that are wanted again return with the next report or poll.
func (c *Core) dropUpdateChecks(u UpdateSettings) {
	now := c.Now().Unix()
	c.mu.Lock()
	defer c.mu.Unlock()
	for id, d := range c.devices {
		rt := c.rt[id]
		if rt == nil {
			continue
		}
		rt.st.Hidden = slices.DeleteFunc(slices.Clone(rt.st.Hidden), func(h model.HiddenCheck) bool { return !u.watches(d.Type, agentOS(d), h.Key) })
		checks := slices.DeleteFunc(slices.Clone(rt.st.Checks), func(cs model.CheckStatus) bool { return !u.watches(d.Type, agentOS(d), cs.Key) })
		if len(checks) != len(rt.st.Checks) {
			c.finish(d, rt, checks, now)
		}
		rt.dirty = true
	}
}

// Updates lists the update state of every enabled device that reports one, worst first.
func (c *Core) Updates() []UpdateRow {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := []UpdateRow{}
	for id, d := range c.devices {
		rt := c.rt[id]
		if rt == nil || !d.Enabled {
			continue
		}
		for _, cs := range rt.st.Checks {
			if !isUpdateCheck(cs.Key) {
				continue
			}
			r := UpdateRow{DeviceID: id, Device: c.displayName(d), Name: cs.Name, CheckKey: cs.Key, Group: d.Group, Type: d.Type,
				State: cs.State, Acked: cs.Acked, Mode: cs.Mode, Message: cs.Message, Updated: rt.st.LastPoll,
				Reboot:      strings.HasPrefix(cs.Message, "Neustart erforderlich"),
				LastInstall: cs.Facts["Letzte Installation"], Titles: cs.Facts["Ausstehend"]}
			if p, ok := c.parentOf(d); ok && r.Group == "" {
				r.Group = p.Group
			}
			if d.Agent != nil {
				r.OS, r.Platform = d.Agent.OS, platformText(*d.Agent)
			}
			if d.Type == model.TypeOPNsense && cs.Facts["Installiert"] != "" {
				r.Platform = "OPNsense " + cs.Facts["Installiert"]
			}
			for _, m := range cs.Metrics {
				v := m.Value
				switch m.Name {
				case "updates.pending":
					r.Pending = &v
				case "updates.security":
					r.Security = &v
				case "updates.age":
					r.Age = &v
				case "updates.failed":
					r.Failed = &v
				}
			}
			out = append(out, r)
		}
	}
	slices.SortFunc(out, func(a, b UpdateRow) int {
		ra, rb := model.Rank(a.State), model.Rank(b.State)
		if a.Acked {
			ra = 0
		}
		if b.Acked {
			rb = 0
		}
		if ra != rb {
			return rb - ra
		}
		if r := strings.Compare(strings.ToLower(a.Device), strings.ToLower(b.Device)); r != 0 {
			return r
		}
		return strings.Compare(a.CheckKey, b.CheckKey)
	})
	return out
}

// ExpiryRow is a certificate or domain with its expiry: a check with the metric cert.days
// (HTTPS and TLS checks) or domain.days, or a domain check whose registry publishes no date.
type ExpiryRow struct {
	DeviceID string   `json:"device_id"`
	Device   string   `json:"device"`
	Group    string   `json:"group,omitempty"`
	CheckKey string   `json:"check_key"`
	Name     string   `json:"name"`
	Kind     string   `json:"kind"` // cert, domain, storage (full within forecastListDays), app (Entra app secret), license (Microsoft 365, firewall subscription)
	Days     *float64 `json:"days"` // nil = no expiry date known
	Until    string   `json:"until,omitempty"`
	Detail   string   `json:"detail,omitempty"` // issuer, registrar or growth
	State    string   `json:"state"`
	// Level judges the days alone (ok, warn, crit): the state of a web check is also crit when
	// the site is down, however long its certificate is valid.
	Level   string `json:"level"`
	Acked   bool   `json:"acked,omitempty"`
	Mode    string `json:"mode,omitempty"`
	Message string `json:"message"`
}

// forecastListDays: storage that is full within this many days is listed on "Ablaufdaten".
const forecastListDays = 90

// Expiry lists the certificates and domains of all enabled devices and the storage that is
// full within forecastListDays (forecast.go), soonest first (unknown dates last).
func (c *Core) Expiry() []ExpiryRow {
	set := c.Settings()
	c.mu.Lock()
	defer c.mu.Unlock()
	out := []ExpiryRow{}
	for id, d := range c.devices {
		rt := c.rt[id]
		if rt == nil || !d.Enabled {
			continue
		}
		for _, cs := range rt.st.Checks {
			r := ExpiryRow{DeviceID: id, Device: c.displayName(d), Group: d.Group, CheckKey: cs.Key, Name: cs.Name,
				State: cs.State, Level: model.StateOK, Acked: cs.Acked, Mode: cs.Mode, Message: cs.Message}
			var days model.Metric // the metric behind r.Days
			fwLicense := false    // a firewall subscription (license.days), not Microsoft 365
			for _, m := range cs.Metrics {
				switch {
				case m.Name == "cert.days" || m.Name == "domain.days":
					v := m.Value
					r.Days, r.Kind, days = &v, strings.TrimSuffix(m.Name, ".days"), m
				case m.Name == "m365.cred_days":
					v := m.Value
					r.Days, r.Kind, days = &v, "app", m
				case m.Name == "m365.sub_days" || m.Name == "license.days":
					v := m.Value
					r.Days, r.Kind, days = &v, "license", m
					fwLicense = m.Name == "license.days"
				case m.Name == forecastMetric && m.Value <= forecastListDays && (r.Days == nil || m.Value < *r.Days):
					v := m.Value
					r.Days, r.Kind, days = &v, "storage", m
				}
			}
			if _, ok := cs.Facts["RDAP-Server"]; ok {
				r.Kind = "domain"
			}
			switch r.Kind {
			case "cert":
				r.Until, r.Detail = cs.Facts["Zertifikat gültig bis"], cs.Facts["Aussteller"]
				if r.Until == "" {
					r.Until = cs.Facts["Gültig bis"] // Proxmox node certificates
				}
			case "domain":
				r.Until, r.Detail = cs.Facts["Läuft ab"], cs.Facts["Registrar"]
			case "app":
				r.Until, r.Detail = cs.Facts["Gültig bis"], "App-Registrierung"
			case "license":
				r.Until, r.Detail = cs.Facts["Endet ohne Verlängerung"], "Microsoft-365-Abonnement"
				if cs.Facts["Testversion"] != "" {
					r.Detail += " (Testversion)"
				}
				if fwLicense {
					r.Until, r.Detail = cs.Facts["Läuft ab"], cs.Facts["Produkt"]
				}
			case "storage":
				r.Until = cs.Facts[factFull]
				r.Detail = "Zuwachs " + cs.Facts["Zuwachs"]
				for _, m := range cs.Metrics {
					if slices.Contains(forecastSources, m.Name) {
						r.Detail = fmtValue(m.Value, "%") + " belegt · " + r.Detail
						break
					}
				}
			default:
				continue
			}
			if r.Days != nil {
				lists := append(append([][]model.Threshold{d.Thresholds}, set.SharedThresholds(d)...), model.DefaultThresholds())
				if t, ok := findThreshold(days, lists...); ok {
					r.Level, _ = judge(t, days.Value)
				}
			}
			out = append(out, r)
		}
	}
	slices.SortFunc(out, func(a, b ExpiryRow) int {
		switch {
		case a.Days != nil && b.Days != nil && *a.Days != *b.Days:
			if *a.Days < *b.Days {
				return -1
			}
			return 1
		case (a.Days == nil) != (b.Days == nil):
			if a.Days == nil {
				return 1
			}
			return -1
		}
		return strings.Compare(strings.ToLower(a.Device+a.Name), strings.ToLower(b.Device+b.Name))
	})
	return out
}
