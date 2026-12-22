package core

import (
	"context"
	"crypto/subtle"
	"fmt"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// A status page is a public, read-only page for the customer behind a secret link
// (/status/<token>). It shows services the admin composes from devices and folders, with
// their current state, the history of the page's period (statusRanges), the maintenance
// windows marked as public and an optional notice. It names no devices, hosts or checks:
// visitors only see what the admin wrote (service names, notes, window names and notes).
// There can be several pages, each with its own link, services and period.

const (
	keyStatusPages = "status_pages" // settings key: []StatusPage
	keyStatusPage  = "status_page"  // the only page before 0.51; taken over by loadStatusPages
)

// Periods a status page can show.
const (
	StatusHour  = "1h"
	StatusDay24 = "24h"
	StatusMonth = "30d"
)

// statusRange divides a period into the bars of the history: steps of step, or local calendar
// days for step 0. The last bar is the running one.
type statusRange struct {
	bars int
	step time.Duration
}

var statusRanges = map[string]statusRange{
	StatusHour:  {30, 2 * time.Minute},
	StatusDay24: {48, 30 * time.Minute},
	StatusMonth: {statusDays, 0},
}

// edges returns the bounds of the bars at now: bar i lasts from edge i to edge i+1.
func (r statusRange) edges(now time.Time) []time.Time {
	out := make([]time.Time, r.bars+1)
	for i := range out {
		if r.step == 0 {
			out[i] = time.Date(now.Year(), now.Month(), now.Day()-r.bars+1+i, 0, 0, 0, 0, now.Location())
		} else {
			out[i] = now.Truncate(r.step).Add(time.Duration(i-r.bars+1) * r.step)
		}
	}
	return out
}

const (
	maxStatusPages      = 10
	statusDays          = 30                  // bars of StatusMonth
	statusAhead         = 14 * 24 * time.Hour // public maintenance announced this far ahead
	statusCacheTTL      = 30 * time.Second    // the public view is computed at most this often
	statusTokenLen      = 32
	maxStatusComponents = 30
	maxStatusTitle      = 80
	maxStatusText       = 500
	maxComponentName    = 80
	maxComponentNote    = 200
	maxStatusChecks     = 300 // check selections per service
)

// Status page service modes: what makes a service look disturbed.
const (
	// StatusOutage: only outages count (a device unreachable or its agent silent; for a device
	// without a reachability check, e.g. network checks, a critical state); some of several
	// devices down is a partial outage.
	StatusOutage = "outage"
	// StatusAll: every problem counts: critical alerts are a disruption, warnings a limitation.
	StatusAll = "all"
)

// Public states of a service and of the whole page.
const (
	PubOK      = "ok"
	PubWarn    = "warn"  // limited or partial outage
	PubCrit    = "crit"  // disruption
	PubMaint   = "maint" // maintenance
	PubUnknown = "unknown"
	PubNone    = "none" // history: the service had no devices yet
)

// Notice levels.
var noticeLevels = []string{"info", "warn", "crit"}

// StatusPage is the configuration of a status page.
type StatusPage struct {
	ID      string `json:"id"`
	Name    string `json:"name"`  // for the admin only
	Range   string `json:"range"` // period of the history: StatusHour, StatusDay24, StatusMonth
	Enabled bool   `json:"enabled"`
	Token   string `json:"token"` // secret part of the link; set by the server
	Title   string `json:"title"` // "" = the instance name
	Intro   string `json:"intro"`
	// Notice is shown as a banner above the services (e.g. a provider outage), NoticeAt
	// is when it was last changed.
	Notice      string            `json:"notice"`
	NoticeLevel string            `json:"notice_level"` // info, warn, crit
	NoticeAt    int64             `json:"notice_at"`
	Components  []StatusComponent `json:"components"`
	Updated     int64             `json:"updated"`
}

// StatusComponent is one service of the status page.
type StatusComponent struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Note    string   `json:"note"`
	Mode    string   `json:"mode"` // StatusOutage, StatusAll
	Devices []string `json:"devices"`
	Folders []string `json:"folders"` // with subfolders; attached agents always count
	// Checks narrows the service to these checks of its devices (empty = the devices as a
	// whole); a device without a matching check is left out. A device that is unreachable
	// counts as a failure of all its selected checks.
	Checks []StatusCheck `json:"checks"`
}

// StatusCheck selects checks of a service: by key (pattern with *) and/or check group.
type StatusCheck struct {
	Device string `json:"device,omitempty"` // "" = every device of the service
	Key    string `json:"key,omitempty"`    // check key or pattern, e.g. "ad:*", "net:ab12cd"
	Group  string `json:"group,omitempty"`  // check group, e.g. "Active Directory"
}

// matches reports whether the selection takes check cs of device devID.
func (r StatusCheck) matches(devID string, cs model.CheckStatus) bool {
	if r.Device != "" && r.Device != devID {
		return false
	}
	if r.Key != "" && !model.GlobMatch(r.Key, cs.Key) {
		return false
	}
	if r.Group != "" && !strings.EqualFold(r.Group, cs.Group) {
		return false
	}
	return r.Key != "" || r.Group != ""
}

func (p StatusPage) clone() StatusPage {
	p.Components = append([]StatusComponent{}, p.Components...)
	for i := range p.Components {
		p.Components[i].Devices = slices.Clone(p.Components[i].Devices)
		p.Components[i].Folders = slices.Clone(p.Components[i].Folders)
		p.Components[i].Checks = slices.Clone(p.Components[i].Checks)
	}
	return p
}

// PublicStatus is the status page as its visitors get it.
type PublicStatus struct {
	Title       string            `json:"title"`
	Intro       string            `json:"intro,omitempty"`
	Notice      *StatusNotice     `json:"notice,omitempty"`
	State       string            `json:"state"` // worst service state
	Text        string            `json:"text"`
	Components  []PublicComponent `json:"components"`
	Maintenance []PublicMaint     `json:"maintenance"`
	Range       string            `json:"range"`
	Updated     int64             `json:"updated"`
}

// StatusNotice is the notice banner.
type StatusNotice struct {
	Level string `json:"level"`
	Text  string `json:"text"`
	At    int64  `json:"at"`
}

// PublicComponent is a service with its state and history.
type PublicComponent struct {
	Name  string `json:"name"`
	Note  string `json:"note,omitempty"`
	State string `json:"state"`
	Text  string `json:"text"`
	Since int64  `json:"since,omitempty"` // start of the problem
	Until int64  `json:"until,omitempty"` // end of the maintenance
	// Availability is the share of the covered time without a disruption (percent); nil
	// while the service has no devices.
	Availability *float64    `json:"availability"`
	History      []StatusBar `json:"history"` // oldest first, the running bar last
	// Members and Units are the devices and selected checks behind the service (admin
	// preview only; Units is 0 for a service without check selection).
	Members int `json:"members,omitempty"`
	Units   int `json:"units,omitempty"`
}

// StatusBar is one bar of a service's history: a day, or a shorter step of the period.
type StatusBar struct {
	Day     string `json:"day,omitempty"` // "2026-11-14", local time; only for days
	From    int64  `json:"from"`
	To      int64  `json:"to"`
	State   string `json:"state"` // ok, warn, crit, none
	Down    int64  `json:"down"`  // seconds with a disruption
	Limited int64  `json:"limited"`
}

// PublicMaint is a running or announced maintenance.
type PublicMaint struct {
	Name       string   `json:"name"`
	Note       string   `json:"note,omitempty"`
	Start      int64    `json:"start"`
	End        int64    `json:"end"`
	Running    bool     `json:"running"`
	Components []string `json:"components"` // names of the affected services
}

// loadStatusPages reads the pages; the single page of a version before 0.51 becomes the first
// one and keeps its link.
func (c *Core) loadStatusPages() error {
	if err := c.St.GetSetting(keyStatusPages, &c.status); err != nil || c.status != nil {
		return err
	}
	var old StatusPage
	if err := c.St.GetSetting(keyStatusPage, &old); err != nil || old.Token == "" {
		return err
	}
	old.ID, old.Name, old.Range = newID(6), "Statusseite", StatusMonth
	c.status = []StatusPage{old}
	return c.St.SetSetting(keyStatusPages, c.status)
}

// StatusPages returns the configured status pages in the order they were created.
func (c *Core) StatusPages() []StatusPage {
	c.spMu.Lock()
	defer c.spMu.Unlock()
	out := make([]StatusPage, 0, len(c.status))
	for _, p := range c.status {
		out = append(out, p.clone())
	}
	return out
}

// StatusPage returns the status page id; store.ErrNotFound without it.
func (c *Core) StatusPage(id string) (StatusPage, error) {
	c.spMu.Lock()
	defer c.spMu.Unlock()
	i := c.statusIndex(id)
	if i < 0 {
		return StatusPage{}, store.ErrNotFound
	}
	return c.status[i].clone(), nil
}

// statusIndex is the position of page id, -1 without it. Caller holds c.spMu.
func (c *Core) statusIndex(id string) int {
	return slices.IndexFunc(c.status, func(p StatusPage) bool { return p.ID == id })
}

// storeStatusPages saves and takes over the pages and drops the cached view of page id. Caller
// holds c.spMu.
func (c *Core) storeStatusPages(list []StatusPage, id string) error {
	if err := c.St.SetSetting(keyStatusPages, list); err != nil {
		return err
	}
	c.status = list
	delete(c.spCache, id)
	return nil
}

// newStatusToken returns a fresh secret for the link.
func newStatusToken() string {
	return randomString("abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", statusTokenLen)
}

// SaveStatusPage validates and stores a page: a new one without an ID, else the page with that
// ID (store.ErrNotFound without it). The token is set by the server and kept. Field errors are
// keyed like the JSON ("components.0.name").
func (c *Core) SaveStatusPage(p StatusPage) (StatusPage, map[string]string, error) {
	errs := map[string]string{}
	p.Name = strings.Join(strings.Fields(p.Name), " ")
	switch {
	case p.Name == "":
		errs["name"] = "Name fehlt."
	case len([]rune(p.Name)) > maxStatusTitle:
		errs["name"] = fmt.Sprintf("Höchstens %d Zeichen.", maxStatusTitle)
	}
	if p.Range == "" {
		p.Range = StatusMonth
	}
	if _, ok := statusRanges[p.Range]; !ok {
		errs["range"] = "Ungültiger Zeitraum."
	}
	p.Title = strings.Join(strings.Fields(p.Title), " ")
	p.Intro = strings.TrimSpace(p.Intro)
	p.Notice = strings.TrimSpace(p.Notice)
	if len([]rune(p.Title)) > maxStatusTitle {
		errs["title"] = fmt.Sprintf("Höchstens %d Zeichen.", maxStatusTitle)
	}
	if len([]rune(p.Intro)) > maxStatusText {
		errs["intro"] = fmt.Sprintf("Höchstens %d Zeichen.", maxStatusText)
	}
	if len([]rune(p.Notice)) > maxStatusText {
		errs["notice"] = fmt.Sprintf("Höchstens %d Zeichen.", maxStatusText)
	}
	if p.NoticeLevel == "" {
		p.NoticeLevel = "info"
	}
	if !slices.Contains(noticeLevels, p.NoticeLevel) {
		errs["notice_level"] = "Ungültige Art."
	}
	if len(p.Components) > maxStatusComponents {
		errs["components"] = fmt.Sprintf("Höchstens %d Dienste.", maxStatusComponents)
	}
	if p.Components == nil {
		p.Components = []StatusComponent{}
	}
	if p.Enabled && len(p.Components) == 0 {
		errs["components"] = "Mindestens einen Dienst anlegen."
	}
	c.mu.Lock()
	ids := map[string]bool{}
	for i := range p.Components {
		cp := &p.Components[i]
		key := func(f string) string { return fmt.Sprintf("components.%d.%s", i, f) }
		cp.Name = strings.Join(strings.Fields(cp.Name), " ")
		cp.Note = strings.TrimSpace(cp.Note)
		switch {
		case cp.Name == "":
			errs[key("name")] = "Name fehlt."
		case len([]rune(cp.Name)) > maxComponentName:
			errs[key("name")] = fmt.Sprintf("Höchstens %d Zeichen.", maxComponentName)
		}
		if len([]rune(cp.Note)) > maxComponentNote {
			errs[key("note")] = fmt.Sprintf("Höchstens %d Zeichen.", maxComponentNote)
		}
		if cp.Mode == "" {
			cp.Mode = StatusOutage
		}
		if cp.Mode != StatusOutage && cp.Mode != StatusAll {
			errs[key("mode")] = "Ungültige Auswahl."
		}
		devs := []string{}
		for _, id := range cp.Devices {
			if _, ok := c.devices[id]; ok && !slices.Contains(devs, id) {
				devs = append(devs, id)
			}
		}
		cp.Devices = devs
		folders := []string{}
		for _, f := range cp.Folders {
			if f = NormalizeGroup(f); f != "" && !slices.Contains(folders, f) {
				folders = append(folders, f)
			}
		}
		slices.Sort(folders)
		cp.Folders = folders
		if len(cp.Devices)+len(cp.Folders) == 0 {
			errs[key("targets")] = "Mindestens ein Gerät oder einen Ordner wählen."
		}
		refs := []StatusCheck{}
		for _, r := range cp.Checks {
			r.Device, r.Key, r.Group = strings.TrimSpace(r.Device), strings.TrimSpace(r.Key), strings.TrimSpace(r.Group)
			if r.Key == "" && r.Group == "" {
				continue
			}
			if _, ok := c.devices[r.Device]; r.Device != "" && !ok {
				continue // the device is gone
			}
			if len(r.Key) > 300 || len(r.Group) > 100 {
				errs[key("checks")] = "Ungültige Check-Auswahl."
			}
			if !slices.Contains(refs, r) {
				refs = append(refs, r)
			}
		}
		if len(refs) > maxStatusChecks {
			errs[key("checks")] = fmt.Sprintf("Höchstens %d ausgewählte Checks.", maxStatusChecks)
		}
		cp.Checks = refs
		if cp.ID == "" || ids[cp.ID] || len(cp.ID) > 16 {
			cp.ID = newID(6)
		}
		ids[cp.ID] = true
	}
	c.mu.Unlock()

	c.spMu.Lock()
	i := c.statusIndex(p.ID)
	if p.ID != "" && i < 0 {
		c.spMu.Unlock()
		return StatusPage{}, nil, store.ErrNotFound
	}
	if slices.ContainsFunc(c.status, func(x StatusPage) bool { return x.ID != p.ID && strings.EqualFold(x.Name, p.Name) }) {
		errs["name"] = "Eine Statusseite mit diesem Namen gibt es schon."
	}
	if i < 0 && len(c.status) >= maxStatusPages {
		errs["name"] = fmt.Sprintf("Höchstens %d Statusseiten.", maxStatusPages)
	}
	if len(errs) > 0 {
		c.spMu.Unlock()
		return StatusPage{}, errs, nil
	}
	now := c.Now().Unix()
	list := slices.Clone(c.status)
	var old StatusPage
	if i >= 0 {
		old = list[i]
		p.Token = old.Token
	} else {
		p.ID = newID(6)
		if !c.Opt.Public || p.Token == "" { // the public demo keeps its links over restarts
			p.Token = newStatusToken()
		}
	}
	p.NoticeAt = old.NoticeAt
	if p.Notice != old.Notice || p.NoticeLevel != old.NoticeLevel {
		p.NoticeAt = now
	}
	if p.Notice == "" {
		p.NoticeAt = 0
	}
	p.Updated = now
	if i >= 0 {
		list[i] = p.clone()
	} else {
		list = append(list, p.clone())
	}
	err := c.storeStatusPages(list, p.ID)
	c.spMu.Unlock()
	if err != nil {
		return StatusPage{}, nil, err
	}

	switch {
	case p.Enabled && !old.Enabled:
		c.Event("info", "Statusseite", "Statusseite eingeschaltet", fmt.Sprintf("„%s“ ist über ihren Link erreichbar.", p.Name), nil, false)
	case !p.Enabled && old.Enabled:
		c.Event("info", "Statusseite", "Statusseite ausgeschaltet", fmt.Sprintf("Der Link von „%s“ zeigt nichts mehr an.", p.Name), nil, false)
	}
	if p.Notice != old.Notice && p.Notice != "" && p.Enabled {
		c.Event("info", "Statusseite", "Hinweis auf der Statusseite", p.Notice, nil, false)
	}
	return p, nil, nil
}

// DeleteStatusPage removes a page; its link stops working.
func (c *Core) DeleteStatusPage(id string) error {
	c.spMu.Lock()
	i := c.statusIndex(id)
	if i < 0 {
		c.spMu.Unlock()
		return store.ErrNotFound
	}
	name := c.status[i].Name
	// never nil: a stored empty list keeps loadStatusPages from taking over the old page again
	list := append(append([]StatusPage{}, c.status[:i]...), c.status[i+1:]...)
	err := c.storeStatusPages(list, id)
	c.spMu.Unlock()
	if err != nil {
		return err
	}
	c.Event("info", "Statusseite", "Statusseite gelöscht", fmt.Sprintf("Der Link von „%s“ funktioniert nicht mehr.", name), nil, false)
	return nil
}

// RotateStatusToken gives a status page a new link; the old one stops working.
func (c *Core) RotateStatusToken(id string) (StatusPage, error) {
	c.spMu.Lock()
	i := c.statusIndex(id)
	if i < 0 {
		c.spMu.Unlock()
		return StatusPage{}, store.ErrNotFound
	}
	list := slices.Clone(c.status)
	p := list[i].clone()
	p.Token = newStatusToken()
	p.Updated = c.Now().Unix()
	list[i] = p.clone()
	err := c.storeStatusPages(list, id)
	c.spMu.Unlock()
	if err != nil {
		return StatusPage{}, err
	}
	c.Event("info", "Statusseite", "Neuer Link für die Statusseite", fmt.Sprintf("Der bisherige Link von „%s“ funktioniert nicht mehr.", p.Name), nil, false)
	return p, nil
}

// statusByToken returns the page token opens (on and the right token). Caller holds c.spMu.
func (c *Core) statusByToken(token string) (StatusPage, bool) {
	var out StatusPage
	found := false
	for _, p := range c.status { // always all of them: the time tells nothing about the tokens
		if subtle.ConstantTimeCompare([]byte(token), []byte(p.Token)) == 1 && p.Token != "" && p.Enabled {
			out, found = p, true
		}
	}
	return out, found
}

// StatusTokenValid reports whether token opens a status page.
func (c *Core) StatusTokenValid(token string) bool {
	c.spMu.Lock()
	defer c.spMu.Unlock()
	_, ok := c.statusByToken(token)
	return ok
}

// statusView is a computed public view of a page.
type statusView struct {
	out PublicStatus
	at  time.Time
}

// PublicStatus returns the status page for a visitor with token; store.ErrNotFound when the
// page is off or the token is wrong. The result is cached for statusCacheTTL.
func (c *Core) PublicStatus(ctx context.Context, token string) (PublicStatus, error) {
	c.spMu.Lock()
	p, ok := c.statusByToken(token)
	if !ok {
		c.spMu.Unlock()
		return PublicStatus{}, store.ErrNotFound
	}
	now := c.Now()
	if v, ok := c.spCache[p.ID]; ok && now.Sub(v.at) < statusCacheTTL && now.Sub(v.at) >= 0 {
		c.spMu.Unlock()
		return v.out, nil
	}
	p = p.clone()
	c.spMu.Unlock()
	out, err := c.buildStatus(ctx, p, false)
	if err != nil {
		return PublicStatus{}, err
	}
	c.spMu.Lock()
	if i := c.statusIndex(p.ID); i >= 0 && c.status[i].Updated == p.Updated { // not changed meanwhile
		if c.spCache == nil {
			c.spCache = map[string]statusView{}
		}
		c.spCache[p.ID] = statusView{out, now}
	}
	c.spMu.Unlock()
	return out, nil
}

// StatusPreview computes a status page as configured (on or off) for the admin; the services
// also report how many devices they cover.
func (c *Core) StatusPreview(ctx context.Context, p StatusPage) (PublicStatus, error) {
	return c.buildStatus(ctx, p, true)
}

// member is a device behind a service with the alerts of the history period. reach: the
// device has a reachability check (net devices have none: their critical checks are the
// outage). units are the keys of its selected checks (services with a check selection).
type member struct {
	d      model.Device
	alerts []model.Alert
	reach  bool
	units  []string
}

// buildStatus computes the public view of p.
func (c *Core) buildStatus(ctx context.Context, p StatusPage, preview bool) (PublicStatus, error) {
	now := c.Now().Local()
	nowU := now.Unix()
	rng, ok := statusRanges[p.Range]
	if !ok {
		p.Range, rng = StatusMonth, statusRanges[StatusMonth]
	}
	edges := rng.edges(now)
	alerts, err := c.St.AlertsBetween(ctx, edges[0].Unix(), nowU+1)
	if err != nil {
		return PublicStatus{}, err
	}
	byDev := map[string][]model.Alert{}
	for _, a := range alerts {
		byDev[a.DeviceID] = append(byDev[a.DeviceID], a)
	}
	out := PublicStatus{Title: p.Title, Intro: p.Intro, Range: p.Range, Updated: nowU,
		Components: []PublicComponent{}, Maintenance: []PublicMaint{}}
	if out.Title == "" {
		out.Title = c.InstanceName()
	}
	if p.Notice != "" {
		out.Notice = &StatusNotice{Level: p.NoticeLevel, Text: p.Notice, At: p.NoticeAt}
	}

	c.mu.Lock()
	members := make([][]member, len(p.Components))
	for i, cp := range p.Components {
		for _, d := range c.devices {
			if !d.Enabled || !c.targetMatches(cp.Devices, cp.Folders, d) {
				continue
			}
			m := member{d: d, alerts: byDev[d.ID]}
			if rt := c.rt[d.ID]; rt != nil {
				for _, cs := range rt.st.Checks {
					m.reach = m.reach || cs.Key == reachKey
					if slices.ContainsFunc(cp.Checks, func(r StatusCheck) bool { return r.matches(d.ID, cs) }) {
						m.units = append(m.units, cs.Key)
					}
				}
			}
			if len(cp.Checks) > 0 && len(m.units) == 0 {
				continue // none of the selected checks on this device
			}
			members[i] = append(members[i], m)
		}
		pc := c.componentNow(cp, members[i], nowU)
		pc.History, pc.Availability = componentHistory(cp, members[i], edges, rng.step == 0, nowU)
		if preview {
			pc.Members = len(members[i])
			for _, m := range members[i] {
				pc.Units += len(m.units)
			}
		}
		out.Components = append(out.Components, pc)
	}
	out.Maintenance = c.publicWindows(p, members, now)
	c.mu.Unlock()

	out.State, out.Text = overallState(out.Components)
	return out, nil
}

// targetMatches reports whether d is one of devs, in one of folders (or a subfolder) or
// attached to such a device. Caller holds c.mu.
func (c *Core) targetMatches(devs, folders []string, d model.Device) bool {
	match := func(x model.Device) bool {
		if slices.Contains(devs, x.ID) {
			return true
		}
		for _, f := range folders {
			if inGroup(x.Group, f) {
				return true
			}
		}
		return false
	}
	if match(d) {
		return true
	}
	if d.ParentID == "" {
		return false
	}
	p, ok := c.devices[d.ParentID]
	return ok && match(p)
}

// componentNow is the current state of a service. Caller holds c.mu.
func (c *Core) componentNow(cp StatusComponent, ms []member, now int64) PublicComponent {
	pc := PublicComponent{Name: cp.Name, Note: cp.Note}
	var down, limited, okN, maint, known int
	var since, until int64
	earliest := func(ts int64) {
		if ts > 0 && (since == 0 || ts < since) {
			since = ts
		}
	}
	for _, m := range ms {
		if m.d.InMaintenance(now) {
			maint++
			until = max(until, m.d.Maintenance.Until)
			continue
		}
		rt := c.rt[m.d.ID]
		if rt == nil {
			continue
		}
		if len(cp.Checks) > 0 {
			// every selected check counts on its own; an unreachable device fails them all
			reach, _ := rt.check(reachKey)
			for _, k := range m.units {
				cs, _ := rt.check(k)
				if m.reach && reach.State == model.StateCrit {
					cs = reach
				}
				switch devStateOf(cs) {
				case model.StateCrit:
					known++
					down++
					earliest(cs.Since)
				case model.StateWarn:
					known++
					if cp.Mode == StatusAll {
						limited++
						earliest(cs.Since)
					} else {
						okN++
					}
				case model.StateOK:
					known++
					okN++
				}
			}
			continue
		}
		if cp.Mode == StatusOutage {
			if i := slices.IndexFunc(rt.st.Checks, func(cs model.CheckStatus) bool { return cs.Key == reachKey }); i >= 0 {
				cs := rt.st.Checks[i]
				known++
				if cs.State == model.StateCrit {
					down++
					earliest(cs.Since)
				} else {
					okN++
				}
				continue
			}
		}
		state, from := customerState(m.d.Type, rt.st)
		switch state {
		case model.StateCrit:
			known++
			if cp.Mode == StatusAll || !m.reach {
				down++
				earliest(from)
			} else {
				okN++ // a problem that is no outage
			}
		case model.StateWarn:
			known++
			if cp.Mode == StatusAll {
				limited++
				earliest(from)
			} else {
				okN++
			}
		case model.StateOK:
			known++
			okN++
		}
	}
	switch {
	case down > 0 && cp.Mode == StatusOutage && down < known:
		pc.State, pc.Text, pc.Since = PubWarn, "Teilweise gestört", since
	case down > 0:
		pc.State, pc.Text, pc.Since = PubCrit, "Störung", since
	case limited > 0:
		pc.State, pc.Text, pc.Since = PubWarn, "Eingeschränkt", since
	case maint > 0:
		pc.State, pc.Text, pc.Until = PubMaint, "Wartungsarbeiten", until
	case okN > 0:
		pc.State, pc.Text = PubOK, "Betriebsbereit"
	default:
		pc.State, pc.Text = PubUnknown, "Keine aktuellen Daten"
	}
	return pc
}

// customerState is the state of a device on a status page and since when. Updates to install do not
// count: they limit nobody, and that a system lacks some is nothing to publish.
func customerState(typ string, st model.DeviceStatus) (string, int64) {
	isUpdate := func(cs model.CheckStatus) bool { return model.UpdateCheck(cs.Key) }
	if !slices.ContainsFunc(st.Checks, func(cs model.CheckStatus) bool {
		s := devStateOf(cs)
		return isUpdate(cs) && (s == model.StateWarn || s == model.StateCrit)
	}) {
		return st.State, st.Since
	}
	checks := slices.DeleteFunc(slices.Clone(st.Checks), isUpdate)
	state, _ := deviceState(typ, checks)
	since := int64(0) // the device may be in this state longer, because of its updates
	for _, cs := range checks {
		if model.OwnCheck(typ, cs.Key) && devStateOf(cs) == state && cs.Since > 0 && (since == 0 || cs.Since < since) {
			since = cs.Since
		}
	}
	return state, max(since, st.Since)
}

// componentHistory returns the history of a service in the bars between edges (days: calendar
// days) and its availability over all of them. A service consists of units: its devices, or its selected checks. A unit
// fails while its device is unreachable, while its selected check is critical, or – for a
// whole device – while it is critical with StatusAll (or has no reachability check).
// StatusOutage: all units failing at once is a disruption, some of them a limitation
// ("teilweise gestört"). StatusAll: any failing unit is a disruption, warnings limitations.
// Of an alert only the time it was critical fails, the rest is a warning.
// The availability counts the disruptions.
func componentHistory(cp StatusComponent, ms []member, edges []time.Time, days bool, now int64) ([]StatusBar, *float64) {
	hist := make([]StatusBar, len(edges)-1)
	start := int64(0)
	for _, m := range ms {
		if start == 0 || m.d.Created < start {
			start = m.d.Created
		}
	}
	from := max(edges[0].Unix(), start)
	rate := func(a model.Alert) (crit, warn []span) {
		end := a.Ended
		if end == 0 {
			end = now
		}
		for _, x := range alertSpans(a, end) {
			s := span{max(x.From, from), min(x.To, now)}
			switch {
			case s.to <= s.from:
			case x.Crit:
				crit = append(crit, s)
			default:
				warn = append(warn, s)
			}
		}
		return crit, warn
	}
	var units [][]span // failing spans per unit
	var absent []span  // per unit: the time before its device existed (may be empty)
	var limited []span
	for _, m := range ms {
		before := span{from, max(from, min(m.d.Created, now))}
		var reach []span
		for _, a := range m.alerts {
			if a.CheckKey == reachKey {
				crit, warn := rate(a)
				reach = append(append(reach, crit...), warn...)
			}
		}
		if len(cp.Checks) == 0 {
			fail := slices.Clone(reach)
			for _, a := range m.alerts {
				if a.CheckKey == reachKey || !model.OwnCheck(m.d.Type, a.CheckKey) || model.UpdateCheck(a.CheckKey) {
					continue // not part of the state either (updates, event logs, backups), see customerState
				}
				crit, warn := rate(a)
				if cp.Mode == StatusAll || !m.reach {
					fail = append(fail, crit...)
				}
				if cp.Mode == StatusAll {
					limited = append(limited, warn...)
				}
			}
			units, absent = append(units, fail), append(absent, before)
			continue
		}
		for _, k := range m.units {
			fail := slices.Clone(reach)
			for _, a := range m.alerts {
				if a.CheckKey != k {
					continue
				}
				crit, warn := rate(a)
				fail = append(fail, crit...)
				if cp.Mode == StatusAll {
					limited = append(limited, warn...)
				}
			}
			units, absent = append(units, fail), append(absent, before)
		}
	}
	var down []span
	if cp.Mode == StatusAll || len(units) <= 1 {
		for _, u := range units {
			down = append(down, u...)
		}
	} else {
		// A device added later did not keep the service up before: the outages of the others
		// stay outages.
		all := make([][]span, len(units))
		for i, u := range units {
			all[i] = u
			if absent[i].from < absent[i].to {
				all[i] = append(slices.Clone(u), absent[i])
			}
		}
		down = intersectAll(all)
		for _, u := range units {
			limited = append(limited, u...)
		}
	}
	affected := slices.Concat(down, limited)
	for i := range hist {
		bar := StatusBar{From: edges[i].Unix(), To: edges[i+1].Unix(), State: PubNone}
		if days {
			bar.Day = edges[i].Format("2006-01-02")
		}
		if len(ms) > 0 && bar.To > start && bar.From <= now {
			lo, hi := max(bar.From, from), min(bar.To, now)
			bar.Down = overlap(down, lo, hi)
			bar.Limited = overlap(affected, lo, hi) - bar.Down // limited, but not down at the same time
			switch {
			case bar.Down > 0:
				bar.State = PubCrit
			case bar.Limited > 0:
				bar.State = PubWarn
			default:
				bar.State = PubOK
			}
		}
		hist[i] = bar
	}
	if len(ms) == 0 || now <= from {
		return hist, nil
	}
	av := 100 * float64(now-from-overlap(down, from, now)) / float64(now-from)
	return hist, &av
}

// mergeSpans sorts spans and joins overlapping ones.
func mergeSpans(list []span) []span {
	l := slices.Clone(list)
	slices.SortFunc(l, func(a, b span) int { return int(a.from - b.from) })
	var out []span
	for _, s := range l {
		if n := len(out); n > 0 && s.from <= out[n-1].to {
			out[n-1].to = max(out[n-1].to, s.to)
			continue
		}
		out = append(out, s)
	}
	return out
}

// intersectAll returns the times covered by every unit.
func intersectAll(units [][]span) []span {
	if len(units) == 0 {
		return nil
	}
	cur := mergeSpans(units[0])
	for _, u := range units[1:] {
		other := mergeSpans(u)
		var next []span
		for i, j := 0, 0; i < len(cur) && j < len(other); {
			lo, hi := max(cur[i].from, other[j].from), min(cur[i].to, other[j].to)
			if lo < hi {
				next = append(next, span{lo, hi})
			}
			if cur[i].to < other[j].to {
				i++
			} else {
				j++
			}
		}
		cur = next
	}
	return cur
}

// overlap is the length of the union of spans within [lo, hi).
func overlap(list []span, lo, hi int64) int64 {
	if hi <= lo {
		return 0
	}
	cut := make([]span, 0, len(list))
	for _, s := range list {
		if s.from < hi && s.to > lo {
			cut = append(cut, span{max(s.from, lo), min(s.to, hi)})
		}
	}
	return unionLen(cut)
}

// publicWindows lists the public maintenance windows that run now or start within
// statusAhead, with the services they affect. Caller holds c.mu.
func (c *Core) publicWindows(p StatusPage, members [][]member, now time.Time) []PublicMaint {
	out := []PublicMaint{}
	for _, w := range c.windows {
		if !w.Enabled || !w.Public {
			continue
		}
		pm := PublicMaint{Name: w.Name, Note: w.Note, Components: []string{}}
		if s, e, ok := w.occurrence(now); ok {
			pm.Start, pm.End, pm.Running = s.Unix(), e.Unix(), true
		} else if s, ok := w.next(now); ok && s.Before(now.Add(statusAhead)) {
			pm.Start, pm.End = s.Unix(), s.Add(time.Duration(w.Minutes)*time.Minute).Unix()
		} else {
			continue
		}
		for i, cp := range p.Components {
			if slices.ContainsFunc(members[i], func(m member) bool { return c.windowMatches(w, m.d) }) {
				pm.Components = append(pm.Components, cp.Name)
			}
		}
		out = append(out, pm)
	}
	slices.SortFunc(out, func(a, b PublicMaint) int {
		if a.Start != b.Start {
			return int(a.Start - b.Start)
		}
		return strings.Compare(a.Name, b.Name)
	})
	return out
}

// overallState is the state of the page: the worst service state (unknown services count
// only when nothing else is known).
func overallState(list []PublicComponent) (string, string) {
	if len(list) == 0 {
		return PubUnknown, "Noch keine Dienste eingerichtet"
	}
	var crit, warn, maint, ok int
	for _, pc := range list {
		switch pc.State {
		case PubCrit:
			crit++
		case PubWarn:
			warn++
		case PubMaint:
			maint++
		case PubOK:
			ok++
		}
	}
	switch {
	case crit > 0 && crit == len(list):
		return PubCrit, "Größere Störung"
	case crit > 0:
		return PubCrit, "Störung bei einzelnen Diensten"
	case warn > 0:
		return PubWarn, "Einzelne Dienste eingeschränkt"
	case maint > 0:
		return PubMaint, "Wartungsarbeiten laufen"
	case ok > 0:
		return PubOK, "Alle Dienste betriebsbereit"
	}
	return PubUnknown, "Keine aktuellen Daten"
}

// check returns the status of check key.
func (rt *devState) check(key string) (model.CheckStatus, bool) {
	for _, cs := range rt.st.Checks {
		if cs.Key == key {
			return cs, true
		}
	}
	return model.CheckStatus{}, false
}
