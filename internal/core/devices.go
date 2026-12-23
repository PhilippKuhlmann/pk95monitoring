package core

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/collect/m365"
	"pk95monitoring/internal/collect/netcheck"
	"pk95monitoring/internal/collect/nut"
	"pk95monitoring/internal/collect/opnsense"
	"pk95monitoring/internal/collect/pbs"
	"pk95monitoring/internal/collect/proxmox"
	"pk95monitoring/internal/collect/redfish"
	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/collect/unifi"
	"pk95monitoring/internal/collect/veeam"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// sortDevices orders by group (devices without group last) and name.
func sortDevices(list []model.Device) {
	slices.SortFunc(list, func(a, b model.Device) int {
		ga, gb := strings.ToLower(a.Group), strings.ToLower(b.Group)
		if (ga == "") != (gb == "") {
			if ga == "" {
				return 1
			}
			return -1
		}
		if r := strings.Compare(ga, gb); r != 0 {
			return r
		}
		if r := strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)); r != 0 {
			return r
		}
		return strings.Compare(a.ID, b.ID)
	})
}

// Devices returns all devices sorted by group and name.
func (c *Core) Devices() []model.Device {
	c.mu.Lock()
	list := make([]model.Device, 0, len(c.devices))
	for _, d := range c.devices {
		list = append(list, d.Clone())
	}
	c.mu.Unlock()
	sortDevices(list)
	return list
}

// Device returns one device or store.ErrNotFound.
func (c *Core) Device(id string) (model.Device, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[id]
	if !ok {
		return model.Device{}, store.ErrNotFound
	}
	return d.Clone(), nil
}

var (
	tokenIDRe = regexp.MustCompile(`^[^\s@!]+@[^\s@!]+![^\s@!]+$`)
	oidRe     = regexp.MustCompile(`^\.?[0-9]+(\.[0-9]+)+$`)
	vmidRe    = regexp.MustCompile(`^[0-9]{1,9}$`)
	hostRe    = regexp.MustCompile(`^[^\s/?#@]+$`)
)

// ErrDeviceChanged is returned by SaveDevice when somebody else changed the device meanwhile.
var ErrDeviceChanged = errors.New("Das Gerät wurde inzwischen von jemand anderem geändert. Bitte neu laden und die Änderung noch einmal machen.")

// SaveDevice validates and stores a device (new when ID is empty). Empty secrets keep the
// stored ones; NetCheck IDs are assigned when missing. Field errors are keyed like the JSON
// ("name", "proxmox.token_id", "checks.0.target", "thresholds.1.warn", "rules.0.match").
// Changed check rules apply to the current status at once. A successful save
// schedules an immediate poll. With field errors nothing is stored and the error is nil;
// an unknown ID returns store.ErrNotFound.
func (c *Core) SaveDevice(d model.Device) (model.Device, map[string]string, error) {
	var old *model.Device
	if d.ID != "" {
		o, err := c.Device(d.ID)
		if err != nil {
			return d, nil, err
		}
		old = &o
	}
	if old != nil && d.Rev != 0 && d.Rev != old.Rev {
		return d, nil, ErrDeviceChanged
	}
	errs := c.validateDevice(&d, old)
	if len(errs) > 0 {
		return d, errs, nil
	}
	now := c.Now().Unix()
	if old == nil {
		d.ID, d.Created, d.Maintenance, d.Rev = newID(8), now, nil, 1
	} else {
		d.Created = old.Created
	}
	d.Updated = now

	c.mu.Lock()
	cur, ok := c.devices[d.ID]
	if old != nil && !ok {
		c.mu.Unlock()
		return d, nil, store.ErrNotFound // deleted meanwhile
	}
	if old != nil {
		if cur.Rev != old.Rev {
			c.mu.Unlock()
			return d, nil, ErrDeviceChanged // changed while this one was checked
		}
		d.Maintenance, d.Rev = cur.Maintenance, cur.Rev+1 // the maintenance has its own route
	}
	// ParentID and Node change only through Attach, Detach and RegisterAgent.
	d.ParentID, d.Node = cur.ParentID, cur.Node
	if old != nil && d.Type == model.TypeAgent {
		// Facts and LastSeen may have changed since the device was read.
		if cur := c.devices[d.ID]; cur.Agent != nil && d.Agent != nil {
			svc, auto, ign := d.Agent.Services, d.Agent.WatchAutoServices, d.Agent.IgnoreServices
			a := *cur.Agent
			a.Services, a.WatchAutoServices, a.IgnoreServices = svc, auto, ign
			a.EventOff, a.EventRules, a.EventIgnore = d.Agent.EventOff, d.Agent.EventRules, d.Agent.EventIgnore
			d.Agent = &a
		}
	}
	if err := c.St.Put(KindDevice, d.ID, d); err != nil {
		c.mu.Unlock()
		return d, nil, err
	}
	c.devices[d.ID] = d.Clone()
	rt := c.rt[d.ID]
	if rt == nil {
		rt = newDevState(d.ID)
		c.rt[d.ID] = rt
	}
	rt.next = time.Time{}
	if d.Agent != nil {
		rt.saved = d.Agent.LastSeen
	}
	// Drop the results of removed network checks.
	valid := map[string]bool{}
	for _, nc := range netChecksOf(d) {
		valid[nc.Key()] = true
	}
	checks := make([]model.CheckStatus, 0, len(rt.st.Checks))
	for _, cs := range rt.st.Checks {
		if !strings.HasPrefix(cs.Key, "net:") || valid[cs.Key] {
			checks = append(checks, cs)
		}
	}
	rt.st.Hidden = slices.DeleteFunc(slices.Clone(rt.st.Hidden), func(h model.HiddenCheck) bool {
		return strings.HasPrefix(h.Key, "net:") && !valid[h.Key]
	})
	// Rules apply at once: quiet/alert from the stored verdict, switched-off checks move to
	// Hidden (alerts of both close silently); checks shown again return with the next poll.
	// Inventory: rules decide new checks at once; after a change of what is collected the
	// next collection's unseen checks are expected, not discovered.
	if old != nil && collectChanged(*old, d) {
		rt.acceptUnseen = true
	}
	acceptRuled(d, rt)
	rt.reindex(d) // removable media changed: vanished or absent
	checks = reapplyRules(d, rt, checks, now)
	checks = c.refreshDiscovery(d, rt, checks, now)
	if old != nil {
		checks, _ = c.rejudge(d, rt, checks, thresholdLists(*old, c.Settings()), now)
	}
	if old != nil && !old.Enabled && d.Enabled {
		// Nobody looked at the device while it was off: what it had then raises no alert now.
		// Agents went on reporting, only their network checks are old.
		for i, cs := range checks {
			if cs.Key != model.DiscoveryKey && (d.Type != model.TypeAgent || strings.HasPrefix(cs.Key, "net:")) {
				checks[i] = staleStatus(cs, now)
			}
		}
	}
	if len(rt.st.Checks) > 0 || old != nil {
		c.finish(d, rt, checks, now)
	}
	c.mu.Unlock()

	if old == nil {
		c.Event("info", d.Name, "Gerät angelegt", fmt.Sprintf("%s (%s) wird überwacht.", d.Name, typeLabel(d.Type)), nil, false)
	} else {
		c.forgetCollector(d)
	}
	c.wakeUp()
	return d, nil, nil
}

// collectChanged reports whether the settings that choose the collected checks changed.
// Values are compared as printed, so a nil and an empty list are the same.
func collectChanged(a, b model.Device) bool {
	show := func(d model.Device) string {
		s := fmt.Sprintf("%s|%+v|%+v|%+v|%+v|%+v|%+v|%+v|%+v|%+v", d.Host, deref(d.Proxmox), deref(d.SNMP), deref(d.NUT), deref(d.Veeam), deref(d.PBS), deref(d.Redfish), deref(d.M365), deref(d.UniFi), deref(d.OPNsense))
		if d.Agent != nil {
			s += fmt.Sprintf("|%v|%v|%v", d.Agent.Services, d.Agent.WatchAutoServices, d.Agent.IgnoreServices)
		}
		return s
	}
	return show(a) != show(b)
}

func deref[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

func typeLabel(t string) string {
	switch t {
	case model.TypeProxmox:
		return "Proxmox VE"
	case model.TypeAgent:
		return "Agent"
	case model.TypeSNMP:
		return "SNMP"
	case model.TypeNet:
		return "Netzwerk"
	case model.TypeNUT:
		return "USV (NUT)"
	case model.TypeVeeam:
		return "Veeam"
	case model.TypePBS:
		return "Proxmox Backup Server"
	case model.TypeRedfish:
		return "Hardware (Redfish)"
	case model.TypeM365:
		return "Microsoft 365"
	case model.TypeUniFi:
		return "UniFi-Konsole"
	case model.TypeOPNsense:
		return "OPNsense"
	}
	return t
}

// validateDevice normalizes d and returns the field errors. old is the stored device
// (nil for a new one); its secrets fill empty ones.
func (c *Core) validateDevice(d *model.Device, old *model.Device) map[string]string {
	errs := map[string]string{}
	d.Name, d.Host = strings.TrimSpace(d.Name), strings.TrimSpace(d.Host)
	d.Group, d.Notes = NormalizeGroup(d.Group), strings.TrimSpace(d.Notes)
	switch {
	case d.Name == "":
		errs["name"] = "Name angeben."
	case len([]rune(d.Name)) > 100:
		errs["name"] = "Höchstens 100 Zeichen."
	}
	if len([]rune(d.Group)) > maxGroupLen {
		errs["group"] = fmt.Sprintf("Höchstens %d Zeichen.", maxGroupLen)
	}
	if len([]rune(d.Notes)) > 4000 {
		errs["notes"] = "Höchstens 4000 Zeichen."
	}
	switch d.Type {
	case model.TypeProxmox, model.TypeSNMP, model.TypeNet, model.TypeNUT, model.TypeVeeam, model.TypePBS, model.TypeRedfish, model.TypeM365, model.TypeUniFi, model.TypeOPNsense:
	case model.TypeAgent:
		if old == nil {
			errs["type"] = "Agents werden bei der Installation des Agents automatisch angelegt."
		}
	default:
		errs["type"] = "Typ auswählen."
	}
	if old != nil && old.Type != d.Type {
		errs["type"] = "Der Typ eines Geräts kann nicht geändert werden."
	}
	if d.Host != "" && (len(d.Host) > 253 || !hostRe.MatchString(d.Host)) {
		errs["host"] = "Hostname oder IP-Adresse ohne Protokoll und Pfad angeben."
	} else if d.Host == "" && (d.Type == model.TypeProxmox || d.Type == model.TypeSNMP || d.Type == model.TypeNUT || d.Type == model.TypeRedfish || d.Type == model.TypeUniFi || d.Type == model.TypeOPNsense || model.BackupServer(d.Type)) {
		errs["host"] = "Hostname oder IP-Adresse angeben."
	} else if d.Host == "" && d.Type == model.TypeNet && len(d.Checks) == 0 {
		errs["host"] = "Host oder mindestens einen Check angeben."
	}
	if d.Interval != 0 && (d.Interval < 10 || d.Interval > 3600) {
		errs["interval"] = "0 (Standard) oder 10 bis 3600 Sekunden."
	}

	if d.Type == model.TypeProxmox {
		validateProxmox(d, old, errs)
	} else {
		d.Proxmox = nil
	}
	if d.Type == model.TypeSNMP {
		validateSNMP(d, old, errs)
	} else {
		d.SNMP = nil
	}
	if d.Type == model.TypeNUT {
		validateNUT(d, old, errs)
	} else {
		d.NUT = nil
	}
	if d.Type == model.TypeVeeam {
		validateVeeam(d, old, errs)
	} else {
		d.Veeam = nil
	}
	if d.Type == model.TypePBS {
		validatePBS(d, old, errs)
	} else {
		d.PBS = nil
	}
	if d.Type == model.TypeRedfish {
		validateRedfish(d, old, errs)
	} else {
		d.Redfish = nil
	}
	if d.Type == model.TypeM365 {
		validateM365(d, old, errs)
	} else {
		d.M365 = nil
	}
	if d.Type == model.TypeUniFi {
		validateUniFi(d, old, errs)
	} else {
		d.UniFi = nil
	}
	if d.Type == model.TypeOPNsense {
		validateOPNsense(d, old, errs)
	} else {
		d.OPNsense = nil
	}
	if d.Type == model.TypeAgent && old != nil {
		in := d.Agent
		a := model.AgentConfig{}
		if old.Agent != nil {
			a = *old.Agent
		}
		if in != nil {
			a.Services = cleanList(in.Services)
			a.WatchAutoServices = in.WatchAutoServices
			a.IgnoreServices = cleanList(in.IgnoreServices)
			// event settings missing in the request (null) stay as they are
			if in.EventOff != nil {
				a.EventOff = slices.Clone(in.EventOff)
			}
			if in.EventRules != nil {
				a.EventRules = model.CloneEventRules(in.EventRules)
			}
			if in.EventIgnore != nil {
				a.EventIgnore = model.CloneEventIgnores(in.EventIgnore)
			}
		}
		validateAgentEvents(&a, c.Now().Unix(), errs)
		for i, s := range a.Services {
			if len(s) > 256 || strings.ContainsAny(s, "\n\r") {
				errs["agent.services"] = fmt.Sprintf("Dienst %d ist ungültig.", i+1)
			}
		}
		for i, s := range a.IgnoreServices {
			if len(s) > 256 || strings.ContainsAny(s, "\n\r") {
				errs["agent.ignore_services"] = fmt.Sprintf("Eintrag %d ist ungültig.", i+1)
			}
		}
		if len(a.Services) > maxServiceEntries || len(a.IgnoreServices) > maxServiceEntries {
			errs["agent.services"] = fmt.Sprintf("Höchstens %d Einträge.", maxServiceEntries)
		}
		d.Agent = &a
	} else if d.Type != model.TypeAgent {
		d.Agent = nil
	}

	// Network checks: IDs (6 random characters) unique within the device.
	if d.Checks == nil {
		d.Checks = []model.NetCheck{}
	}
	ids := map[string]bool{}
	for i := range d.Checks {
		nc := &d.Checks[i]
		nc.Name, nc.Target = strings.TrimSpace(nc.Name), strings.TrimSpace(nc.Target)
		if nc.ID == "" || ids[nc.ID] || !idRe.MatchString(nc.ID) {
			nc.ID = newID(6)
			for ids[nc.ID] {
				nc.ID = newID(6)
			}
		}
		ids[nc.ID] = true
		for f, msg := range netcheck.Validate(*nc, d.Host) {
			errs[fmt.Sprintf("checks.%d.%s", i, f)] = msg
		}
	}
	if len(d.Checks) > 50 {
		errs["checks"] = "Höchstens 50 Checks pro Gerät."
	}
	if d.Thresholds == nil {
		d.Thresholds = []model.Threshold{}
	}
	validateThresholds(d.Thresholds, errs)
	d.ThresholdProfile = strings.TrimSpace(d.ThresholdProfile)
	if _, ok := c.Settings().Profile(d.ThresholdProfile); d.ThresholdProfile != "" && !ok {
		errs["threshold_profile"] = "Unbekanntes Schwellwert-Profil."
	}
	if d.Rules == nil {
		d.Rules = []model.CheckRule{}
	}
	validateRules(d.Rules, errs)
	validateRemovable(d.Removable, errs)
	validateImpact(d.Impact, errs)
	c.validateParent(d, old, errs)
	if !validIcon(d.Icon) {
		errs["icon"] = badIcon
	}
	d.DependsOn = strings.TrimSpace(d.DependsOn)
	if old == nil || d.DependsOn != old.DependsOn {
		c.mu.Lock()
		if msg := c.checkDepends([]string{d.ID}, d.DependsOn); msg != "" {
			errs["depends_on"] = msg
		}
		c.mu.Unlock()
	}
	return errs
}

// validateParent rejects a changed ParentID that points to the device itself or to an agent.
// Any other value is ignored: SaveDevice keeps the stored ParentID and Node (they change
// only through Attach, Detach and RegisterAgent).
func (c *Core) validateParent(d *model.Device, old *model.Device, errs map[string]string) {
	d.ParentID = strings.TrimSpace(d.ParentID)
	stored := ""
	if old != nil {
		stored = old.ParentID
	}
	if d.ParentID == "" || d.ParentID == stored {
		return
	}
	if d.ParentID == d.ID {
		errs["parent_id"] = "Ein Gerät kann nicht an sich selbst angehängt werden."
		return
	}
	if p, err := c.Device(d.ParentID); err == nil && p.Type == model.TypeAgent {
		errs["parent_id"] = "Ein Gerät kann nicht an einen Agent angehängt werden."
	}
}

var idRe = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)

// cleanList trims entries and drops empty ones and duplicates.
// maxServiceEntries limits the service lists of a device and of the central setting.
const maxServiceEntries = 200

func cleanList(in []string) []string {
	out := []string{}
	for _, s := range in {
		s = strings.TrimSpace(s)
		if s != "" && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// sameTarget reports whether a save or test addresses the host and port a secret was stored
// for (0 = default port). Only then does an empty secret field mean "keep the stored one":
// otherwise an admin session could send the stored credentials, which the API never shows,
// to a host of its choice and read them there.
func sameTarget(oldHost string, oldPort int, host string, port, def int) bool {
	if oldPort == 0 {
		oldPort = def
	}
	if port == 0 {
		port = def
	}
	return oldPort == port && strings.EqualFold(strings.TrimSpace(oldHost), strings.TrimSpace(host))
}

// sameApp: the Microsoft 365 secret belongs to one app registration in one tenant.
func sameApp(old, cur model.M365Config) bool {
	return strings.EqualFold(strings.TrimSpace(old.TenantID), strings.TrimSpace(cur.TenantID)) &&
		strings.EqualFold(strings.TrimSpace(old.ClientID), strings.TrimSpace(cur.ClientID))
}

func validateProxmox(d *model.Device, old *model.Device, errs map[string]string) {
	if d.Proxmox == nil {
		d.Proxmox = &model.ProxmoxConfig{}
	}
	p := d.Proxmox
	p.TokenID, p.Fingerprint = strings.TrimSpace(p.TokenID), strings.TrimSpace(p.Fingerprint)
	if p.Secret == "" && old != nil && old.Proxmox != nil && sameTarget(old.Host, old.Proxmox.Port, d.Host, p.Port, proxmox.DefaultPort) {
		p.Secret = old.Proxmox.Secret
	}
	p.Secret = strings.TrimSpace(p.Secret)
	switch {
	case p.TokenID == "":
		errs["proxmox.token_id"] = "Token-ID angeben (z. B. pk95mon@pve!monitoring)."
	case !tokenIDRe.MatchString(p.TokenID):
		errs["proxmox.token_id"] = "Format: benutzer@realm!tokenname"
	}
	if p.Secret == "" {
		errs["proxmox.secret"] = "Secret angeben."
	}
	if p.Port == 0 {
		p.Port = proxmox.DefaultPort
	}
	if p.Port < 1 || p.Port > 65535 {
		errs["proxmox.port"] = "Port zwischen 1 und 65535."
	}
	if p.Fingerprint != "" {
		n := proxmox.NormalizeFingerprint(p.Fingerprint)
		if len(n) != 64 || strings.Trim(n, "0123456789abcdef") != "" {
			errs["proxmox.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen) angeben oder leer lassen."
		} else {
			p.Fingerprint = proxmox.FormatFingerprint(n)
		}
	}
	if p.WatchGuests == "" {
		p.WatchGuests = "onboot"
	}
	if !slices.Contains([]string{"onboot", "all", "none"}, p.WatchGuests) {
		errs["proxmox.watch_guests"] = "Ungültige Auswahl."
	}
	p.IgnoreGuests = cleanList(p.IgnoreGuests)
	for _, id := range p.IgnoreGuests {
		if !vmidRe.MatchString(id) {
			errs["proxmox.ignore_guests"] = "Nur VMIDs (Zahlen) angeben."
		}
	}
}

func validateSNMP(d *model.Device, old *model.Device, errs map[string]string) {
	if d.SNMP == nil {
		d.SNMP = &model.SNMPConfig{}
	}
	s := d.SNMP
	var o model.SNMPConfig
	if old != nil && old.SNMP != nil && sameTarget(old.Host, old.SNMP.Port, d.Host, s.Port, 161) {
		o = *old.SNMP
	}
	if s.Community == "" {
		s.Community = o.Community
	}
	if s.AuthPass == "" {
		s.AuthPass = o.AuthPass
	}
	if s.PrivPass == "" {
		s.PrivPass = o.PrivPass
	}
	if s.Version == "" {
		s.Version = "2c"
	}
	if s.Port == 0 {
		s.Port = 161
	}
	if s.Port < 1 || s.Port > 65535 {
		errs["snmp.port"] = "Port zwischen 1 und 65535."
	}
	switch s.Version {
	case "1", "2c":
		s.User, s.SecLevel, s.AuthProto, s.AuthPass, s.PrivProto, s.PrivPass = "", "", "", "", "", ""
		if len(s.Community) > 128 {
			errs["snmp.community"] = "Höchstens 128 Zeichen."
		}
	case "3":
		s.Community = ""
		s.User = strings.TrimSpace(s.User)
		if s.User == "" {
			errs["snmp.user"] = "Benutzername angeben."
		}
		if s.SecLevel == "" {
			s.SecLevel = "authPriv"
		}
		auth, priv := false, false
		switch s.SecLevel {
		case "noAuthNoPriv":
		case "authNoPriv":
			auth = true
		case "authPriv":
			auth, priv = true, true
		default:
			errs["snmp.sec_level"] = "Ungültige Sicherheitsstufe."
		}
		if auth {
			if s.AuthProto == "" {
				s.AuthProto = "SHA"
			}
			if !slices.Contains([]string{"MD5", "SHA", "SHA224", "SHA256", "SHA384", "SHA512"}, s.AuthProto) {
				errs["snmp.auth_proto"] = "Ungültiges Protokoll."
			}
			if len(s.AuthPass) < 8 {
				errs["snmp.auth_pass"] = "Passwort mit mindestens 8 Zeichen angeben."
			}
		} else {
			s.AuthProto, s.AuthPass = "", ""
		}
		if priv {
			if s.PrivProto == "" {
				s.PrivProto = "AES"
			}
			if !slices.Contains([]string{"DES", "AES", "AES192", "AES256"}, s.PrivProto) {
				errs["snmp.priv_proto"] = "Ungültiges Protokoll."
			}
			if len(s.PrivPass) < 8 {
				errs["snmp.priv_pass"] = "Passwort mit mindestens 8 Zeichen angeben."
			}
		} else {
			s.PrivProto, s.PrivPass = "", ""
		}
	default:
		errs["snmp.version"] = "Version 1, 2c oder 3 auswählen."
	}
	if s.Profile == "" {
		s.Profile = snmp.ProfileAuto
	}
	if !slices.Contains([]string{snmp.ProfileAuto, snmp.ProfileGeneric, snmp.ProfileSwitch, snmp.ProfileUniFi,
		snmp.ProfileUPS, snmp.ProfilePrinter, snmp.ProfileNAS}, s.Profile) {
		errs["snmp.profile"] = "Ungültiges Profil."
	}
	s.Interfaces = cleanList(s.Interfaces)
	if s.OIDs == nil {
		s.OIDs = []model.CustomOID{}
	}
	names := map[string]bool{}
	for i := range s.OIDs {
		o := &s.OIDs[i]
		o.OID, o.Name, o.Unit = strings.TrimSpace(o.OID), strings.TrimSpace(o.Name), strings.TrimSpace(o.Unit)
		key := func(f string) string { return "snmp.oids." + strconv.Itoa(i) + "." + f }
		if !oidRe.MatchString(o.OID) {
			errs[key("oid")] = "Numerische OID angeben (z. B. 1.3.6.1.4.1.…)."
		}
		switch {
		case o.Name == "":
			errs[key("name")] = "Name angeben."
		case names[o.Name]:
			errs[key("name")] = "Name doppelt."
		}
		names[o.Name] = true
		if len(o.Unit) > 16 {
			errs[key("unit")] = "Höchstens 16 Zeichen."
		}
	}
}

// forgetCollector drops the cached connection of an API device (changed or deleted).
func (c *Core) forgetCollector(d model.Device) {
	switch d.Type {
	case model.TypeProxmox:
		c.Proxmox.Forget(d.ID)
	case model.TypeVeeam:
		c.Veeam.Forget(d.ID)
	case model.TypePBS:
		c.PBS.Forget(d.ID)
	case model.TypeRedfish:
		c.Redfish.Forget(d.ID)
	case model.TypeM365:
		c.M365.Forget(d.ID)
	case model.TypeUniFi:
		c.UniFi.Forget(d.ID)
	case model.TypeOPNsense:
		c.OPNsense.Forget(d.ID)
	}
}

func validateVeeam(d *model.Device, old *model.Device, errs map[string]string) {
	if d.Veeam == nil {
		d.Veeam = &model.VeeamConfig{}
	}
	v := d.Veeam
	if v.Password == "" && old != nil && old.Veeam != nil && sameTarget(old.Host, old.Veeam.Port, d.Host, v.Port, veeam.DefaultPort) {
		v.Password = old.Veeam.Password
	}
	v.Username, v.Fingerprint = strings.TrimSpace(v.Username), strings.TrimSpace(v.Fingerprint)
	if v.Port == 0 {
		v.Port = veeam.DefaultPort
	}
	if v.Port < 1 || v.Port > 65535 {
		errs["veeam.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case v.Username == "":
		errs["veeam.username"] = "Benutzer angeben, z. B. VEEAM01\\monitoring."
	case len(v.Username) > 128 || strings.ContainsAny(v.Username, "\r\n\x00\t"):
		errs["veeam.username"] = "Ungültiger Benutzername."
	}
	if v.Password == "" {
		errs["veeam.password"] = "Kennwort angeben."
	}
	if len(v.Password) > 256 {
		errs["veeam.password"] = "Höchstens 256 Zeichen."
	}
	if f := strings.ToLower(strings.NewReplacer(":", "", " ", "").Replace(v.Fingerprint)); f != "" && !fpRe.MatchString(f) {
		errs["veeam.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen, Doppelpunkte erlaubt) oder leer lassen."
	}
}

var fpRe = regexp.MustCompile(`^[0-9a-f]{64}$`)

// TestVeeam logs in to a Veeam server and lists its jobs. When cfg.Password is empty and id
// names an existing Veeam device, the stored password is used.
func (c *Core) TestVeeam(ctx context.Context, id, host string, cfg model.VeeamConfig) (veeam.TestResult, error) {
	if cfg.Password == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.Veeam != nil && sameTarget(d.Host, d.Veeam.Port, host, cfg.Port, veeam.DefaultPort) {
			cfg.Password = d.Veeam.Password
		}
	}
	cfg.Username = strings.TrimSpace(cfg.Username)
	return veeam.Test(ctx, strings.TrimSpace(host), cfg)
}

func validatePBS(d *model.Device, old *model.Device, errs map[string]string) {
	if d.PBS == nil {
		d.PBS = &model.PBSConfig{}
	}
	p := d.PBS
	if p.Secret == "" && old != nil && old.PBS != nil && sameTarget(old.Host, old.PBS.Port, d.Host, p.Port, pbs.DefaultPort) {
		p.Secret = old.PBS.Secret
	}
	p.TokenID, p.Secret, p.Fingerprint = strings.TrimSpace(p.TokenID), strings.TrimSpace(p.Secret), strings.TrimSpace(p.Fingerprint)
	if p.Port == 0 {
		p.Port = pbs.DefaultPort
	}
	if p.Port < 1 || p.Port > 65535 {
		errs["pbs.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case p.TokenID == "":
		errs["pbs.token_id"] = "Token-ID angeben, z. B. monitoring@pbs!pk95."
	case len(p.TokenID) > 128 || !tokenIDRe.MatchString(p.TokenID):
		errs["pbs.token_id"] = "Form benutzer@realm!tokenname, z. B. monitoring@pbs!pk95."
	}
	switch {
	case p.Secret == "":
		errs["pbs.secret"] = "Secret des Tokens angeben."
	case len(p.Secret) > 256 || strings.ContainsAny(p.Secret, " \r\n\t\x00"):
		errs["pbs.secret"] = "Ungültiges Secret."
	}
	if f := strings.ToLower(strings.NewReplacer(":", "", " ", "").Replace(p.Fingerprint)); f != "" && !fpRe.MatchString(f) {
		errs["pbs.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen, Doppelpunkte erlaubt) oder leer lassen."
	}
}

func validateRedfish(d *model.Device, old *model.Device, errs map[string]string) {
	if d.Redfish == nil {
		d.Redfish = &model.RedfishConfig{}
	}
	r := d.Redfish
	if r.Password == "" && old != nil && old.Redfish != nil && sameTarget(old.Host, old.Redfish.Port, d.Host, r.Port, redfish.DefaultPort) {
		r.Password = old.Redfish.Password
	}
	r.Username, r.Fingerprint = strings.TrimSpace(r.Username), strings.TrimSpace(r.Fingerprint)
	if r.Port == 0 {
		r.Port = redfish.DefaultPort
	}
	if r.Port < 1 || r.Port > 65535 {
		errs["redfish.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case r.Username == "":
		errs["redfish.username"] = "Benutzer des Controllers angeben (nur Leserechte nötig)."
	case len(r.Username) > 128 || strings.ContainsAny(r.Username, ":\r\n\x00\t"):
		errs["redfish.username"] = "Ungültiger Benutzername."
	}
	switch {
	case r.Password == "":
		errs["redfish.password"] = "Kennwort angeben."
	case len(r.Password) > 256:
		errs["redfish.password"] = "Höchstens 256 Zeichen."
	}
	if f := strings.ToLower(strings.NewReplacer(":", "", " ", "").Replace(r.Fingerprint)); f != "" && !fpRe.MatchString(f) {
		errs["redfish.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen, Doppelpunkte erlaubt) oder leer lassen."
	}
}

func validateUniFi(d *model.Device, old *model.Device, errs map[string]string) {
	if d.UniFi == nil {
		d.UniFi = &model.UniFiConfig{}
	}
	u := d.UniFi
	if u.Password == "" && old != nil && old.UniFi != nil && sameTarget(old.Host, old.UniFi.Port, d.Host, u.Port, unifi.DefaultPort) {
		u.Password = old.UniFi.Password
	}
	u.Username, u.Fingerprint, u.Site = strings.TrimSpace(u.Username), strings.TrimSpace(u.Fingerprint), strings.TrimSpace(u.Site)
	if u.Port == 0 {
		u.Port = unifi.DefaultPort
	}
	if u.Port < 1 || u.Port > 65535 {
		errs["unifi.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case u.Username == "":
		errs["unifi.username"] = "Lokalen Benutzer der Konsole angeben (Rolle „Nur anzeigen“)."
	case len(u.Username) > 128 || strings.ContainsAny(u.Username, "\r\n\x00\t"):
		errs["unifi.username"] = "Ungültiger Benutzername."
	}
	switch {
	case u.Password == "":
		errs["unifi.password"] = "Kennwort angeben."
	case len(u.Password) > 256:
		errs["unifi.password"] = "Höchstens 256 Zeichen."
	}
	if len(u.Site) > 100 {
		errs["unifi.site"] = "Höchstens 100 Zeichen."
	}
	if f := strings.ToLower(strings.NewReplacer(":", "", " ", "").Replace(u.Fingerprint)); f != "" && !fpRe.MatchString(f) {
		errs["unifi.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen, Doppelpunkte erlaubt) oder leer lassen."
	}
}

// TestUniFi logs in to a UniFi OS console and reads Network and Protect. When cfg.Password is
// empty and id names an existing UniFi device, the stored password is used.
func (c *Core) TestUniFi(ctx context.Context, id, host string, cfg model.UniFiConfig) (unifi.TestResult, error) {
	if cfg.Password == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.UniFi != nil && sameTarget(d.Host, d.UniFi.Port, host, cfg.Port, unifi.DefaultPort) {
			cfg.Password = d.UniFi.Password
		}
	}
	cfg.Username = strings.TrimSpace(cfg.Username)
	return unifi.Test(ctx, strings.TrimSpace(host), cfg)
}

func validateOPNsense(d *model.Device, old *model.Device, errs map[string]string) {
	if d.OPNsense == nil {
		d.OPNsense = &model.OPNsenseConfig{}
	}
	o := d.OPNsense
	if o.Secret == "" && old != nil && old.OPNsense != nil && sameTarget(old.Host, old.OPNsense.Port, d.Host, o.Port, opnsense.DefaultPort) {
		o.Secret = old.OPNsense.Secret
	}
	o.Key, o.Secret, o.Fingerprint = strings.TrimSpace(o.Key), strings.TrimSpace(o.Secret), strings.TrimSpace(o.Fingerprint)
	if o.Port == 0 {
		o.Port = opnsense.DefaultPort
	}
	if o.Port < 1 || o.Port > 65535 {
		errs["opnsense.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case o.Key == "":
		errs["opnsense.key"] = "API-Schlüssel angeben (System → Zugang → Benutzer → API-Schlüssel)."
	case len(o.Key) > 256 || strings.ContainsAny(o.Key, "\r\n\x00\t :"):
		errs["opnsense.key"] = "Ungültiger API-Schlüssel."
	}
	switch {
	case o.Secret == "":
		errs["opnsense.secret"] = "API-Geheimnis angeben."
	case len(o.Secret) > 256 || strings.ContainsAny(o.Secret, "\r\n\x00"):
		errs["opnsense.secret"] = "Ungültiges API-Geheimnis."
	}
	if f := strings.ToLower(strings.NewReplacer(":", "", " ", "").Replace(o.Fingerprint)); f != "" && !fpRe.MatchString(f) {
		errs["opnsense.fingerprint"] = "SHA-256-Fingerabdruck (64 Hex-Zeichen, Doppelpunkte erlaubt) oder leer lassen."
	}
}

// TestOPNsense reads an OPNsense firewall once. When cfg.Secret is empty and id names an
// existing OPNsense device, the stored secret is used.
func (c *Core) TestOPNsense(ctx context.Context, id, host string, cfg model.OPNsenseConfig) (opnsense.TestResult, error) {
	if cfg.Secret == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.OPNsense != nil && sameTarget(d.Host, d.OPNsense.Port, host, cfg.Port, opnsense.DefaultPort) {
			cfg.Secret = d.OPNsense.Secret
		}
	}
	cfg.Key, cfg.Secret = strings.TrimSpace(cfg.Key), strings.TrimSpace(cfg.Secret)
	return opnsense.Test(ctx, strings.TrimSpace(host), cfg)
}

// tenantRe matches a tenant given as a domain (contoso.onmicrosoft.com).
var tenantRe = regexp.MustCompile(`^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$`)

func validateM365(d *model.Device, old *model.Device, errs map[string]string) {
	if d.M365 == nil {
		d.M365 = &model.M365Config{}
	}
	m := d.M365
	if m.Secret == "" && old != nil && old.M365 != nil && sameApp(*old.M365, *m) {
		m.Secret = old.M365.Secret
	}
	m.TenantID, m.ClientID, m.Secret = strings.TrimSpace(m.TenantID), strings.TrimSpace(m.ClientID), strings.TrimSpace(m.Secret)
	switch {
	case m.TenantID == "":
		errs["m365.tenant_id"] = "Mandanten-ID (Verzeichnis-ID) angeben."
	case !m365.GUIDRe.MatchString(m.TenantID) && (len(m.TenantID) > 253 || !tenantRe.MatchString(m.TenantID)):
		errs["m365.tenant_id"] = "Mandanten-ID (GUID) oder eine Domain des Mandanten, z. B. kunde.onmicrosoft.com."
	}
	switch {
	case m.ClientID == "":
		errs["m365.client_id"] = "Anwendungs-ID (Client-ID) der App-Registrierung angeben."
	case !m365.GUIDRe.MatchString(m.ClientID):
		errs["m365.client_id"] = "Die Anwendungs-ID ist eine GUID, z. B. 1b2c3d4e-…"
	}
	switch {
	case m.Secret == "":
		errs["m365.secret"] = "Wert des geheimen Clientschlüssels angeben."
	case len(m.Secret) > 256 || strings.ContainsAny(m.Secret, " \r\n\t\x00"):
		errs["m365.secret"] = "Ungültiger geheimer Schlüssel."
	}
}

// TestM365 signs in to a tenant and tries every area. When cfg.Secret is empty and id names
// an existing Microsoft 365 device, the stored secret is used.
func (c *Core) TestM365(ctx context.Context, id string, cfg model.M365Config) (m365.TestResult, error) {
	if cfg.Secret == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.M365 != nil && sameApp(*d.M365, cfg) {
			cfg.Secret = d.M365.Secret
		}
	}
	cfg.TenantID, cfg.ClientID, cfg.Secret = strings.TrimSpace(cfg.TenantID), strings.TrimSpace(cfg.ClientID), strings.TrimSpace(cfg.Secret)
	return c.M365.Test(ctx, cfg)
}

// TestRedfish logs in to a management controller and reads the system. When cfg.Password is
// empty and id names an existing Redfish device, the stored password is used.
func (c *Core) TestRedfish(ctx context.Context, id, host string, cfg model.RedfishConfig) (redfish.TestResult, error) {
	if cfg.Password == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.Redfish != nil && sameTarget(d.Host, d.Redfish.Port, host, cfg.Port, redfish.DefaultPort) {
			cfg.Password = d.Redfish.Password
		}
	}
	cfg.Username = strings.TrimSpace(cfg.Username)
	return redfish.Test(ctx, strings.TrimSpace(host), cfg)
}

// TestPBS checks the token of a Proxmox Backup Server and lists its datastores. When
// cfg.Secret is empty and id names an existing PBS device, the stored secret is used.
func (c *Core) TestPBS(ctx context.Context, id, host string, cfg model.PBSConfig) (pbs.TestResult, error) {
	if cfg.Secret == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.PBS != nil && sameTarget(d.Host, d.PBS.Port, host, cfg.Port, pbs.DefaultPort) {
			cfg.Secret = d.PBS.Secret
		}
	}
	return pbs.Test(ctx, strings.TrimSpace(host), cfg)
}

// upsNameRe is a UPS name as upsd lists it (section name in ups.conf).
var upsNameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$`)

func validateNUT(d *model.Device, old *model.Device, errs map[string]string) {
	if d.NUT == nil {
		d.NUT = &model.NUTConfig{}
	}
	n := d.NUT
	if n.Password == "" && old != nil && old.NUT != nil && sameTarget(old.Host, old.NUT.Port, d.Host, n.Port, nut.DefaultPort) {
		n.Password = old.NUT.Password
	}
	n.UPS, n.Username = strings.TrimSpace(n.UPS), strings.TrimSpace(n.Username)
	if n.Port == 0 {
		n.Port = nut.DefaultPort
	}
	if n.Port < 1 || n.Port > 65535 {
		errs["nut.port"] = "Port zwischen 1 und 65535."
	}
	switch {
	case n.UPS == "":
	case strings.Contains(n.UPS, "@"):
		errs["nut.ups"] = "Nur den UPS-Namen angeben, ohne @Host (der Host steht oben)."
	case !upsNameRe.MatchString(n.UPS):
		errs["nut.ups"] = "Ungültiger UPS-Name (Buchstaben, Ziffern, _ . : -; höchstens 64 Zeichen) – leer lassen für alle USVs."
	}
	switch {
	case len(n.Username) > 64:
		errs["nut.username"] = "Höchstens 64 Zeichen."
	case strings.ContainsAny(n.Username, "\r\n\x00\t "):
		errs["nut.username"] = "Benutzername ohne Leerzeichen und Zeilenumbrüche angeben."
	}
	switch {
	case len(n.Password) > 128:
		errs["nut.password"] = "Höchstens 128 Zeichen."
	case strings.ContainsAny(n.Password, "\r\n\x00"):
		errs["nut.password"] = "Das Passwort darf keinen Zeilenumbruch enthalten."
	case n.Password != "" && n.Username == "":
		errs["nut.username"] = "Benutzername zum Passwort angeben."
	}
}

// DeleteDevice removes a device with its metrics, status and agent token; open alerts are closed.
func (c *Core) DeleteDevice(id string) error {
	c.mu.Lock()
	d, ok := c.devices[id]
	if !ok {
		c.mu.Unlock()
		return store.ErrNotFound
	}
	now := c.Now().Unix()
	c.closeDeviceAlerts(id, now)
	delete(c.devices, id)
	delete(c.rt, id)
	freed := c.detachChildren(id, now) // its attached devices become standalone devices
	loose := c.freeDependents(id, now)
	c.mu.Unlock()
	c.forgetCollector(d)
	// Wait for writes that saw the device before it was removed (metrics of a running poll,
	// a status or LastSeen being persisted), then delete everything.
	c.pmu.Lock()
	err := c.St.DeleteDeviceData(id)
	if err == nil {
		err = c.St.Delete(KindDevice, id)
	}
	c.pmu.Unlock()
	if err != nil {
		return err
	}
	body := fmt.Sprintf("%s (%s) wird nicht mehr überwacht.", d.Name, typeLabel(d.Type))
	if len(freed) > 0 {
		body += " Angehängte Geräte sind jetzt eigenständig: " + strings.Join(freed, ", ") + "."
	}
	if len(loose) > 0 {
		body += " Ohne Abhängigkeit sind jetzt: " + strings.Join(loose, ", ") + "."
	}
	c.Event("info", d.Name, "Gerät gelöscht", body, nil, false)
	return nil
}

// SetMaintenance sets (until > now) or ends (until 0) the maintenance of a device and of those
// attached to it: they are one device to the user.
func (c *Core) SetMaintenance(id string, until int64, note string) (model.Device, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[id]
	if !ok {
		return model.Device{}, store.ErrNotFound
	}
	now := c.Now().Unix()
	d, err := c.setMaintenance(d, until, note, now)
	if err != nil {
		return d, err
	}
	for _, a := range c.childrenOf(id) {
		if until <= now && (a.Maintenance == nil || a.Maintenance.Until <= now) {
			continue
		}
		if _, err := c.setMaintenance(a, until, note, now); err != nil {
			return d, err
		}
	}
	if until > now {
		body := "bis " + c.fmtTime(until)
		if d.Maintenance.Note != "" {
			body += " – " + d.Maintenance.Note
		}
		c.Event("info", d.Name, "Wartung begonnen", body, nil, false)
	} else {
		c.Event("info", d.Name, "Wartung beendet", "Alarme sind wieder aktiv.", nil, false)
	}
	return d, nil
}

// setMaintenance stores the maintenance of one device. Caller holds c.mu.
func (c *Core) setMaintenance(d model.Device, until int64, note string, now int64) (model.Device, error) {
	m := d.Maintenance
	if until > now {
		d.Maintenance = &model.Maintenance{Until: until, Note: strings.TrimSpace(note)}
	} else {
		// Ended by hand: remember every window running now, so none of them starts it again. Several
		// can overlap, and a maintenance set by hand may have covered them.
		runs := c.runningWindows(d)
		d.Maintenance = nil
		if m != nil && m.Window != "" && m.Until > now {
			d.Maintenance = &model.Maintenance{Until: now, Note: m.Note, Window: m.Window, Start: m.Start, Skipped: runs}
		} else if len(runs) > 0 {
			d.Maintenance = &model.Maintenance{Until: now, Skipped: runs}
		}
	}
	d.Updated = now
	if err := c.St.Put(KindDevice, d.ID, d); err != nil {
		return d, err
	}
	c.devices[d.ID] = d.Clone()
	if rt := c.rt[d.ID]; rt != nil {
		c.syncAlerts(d, rt, now)
	}
	return d, nil
}

// maxGroupLen limits a device group (folder path).
const maxGroupLen = 60

// NormalizeGroup cleans a group: "/" separates folders ("Standort A/Server"); spaces around
// the parts and empty parts are dropped.
func NormalizeGroup(g string) string {
	var parts []string
	for _, p := range strings.Split(g, "/") {
		if p = strings.Join(strings.Fields(p), " "); p != "" {
			parts = append(parts, p)
		}
	}
	return strings.Join(parts, "/")
}

// SetGroup moves devices into a group (folder); "" = no group. It changes nothing else (no
// poll) and returns the number of devices changed. Unknown ids are ignored.
func (c *Core) SetGroup(ids []string, group string) (int, map[string]string, error) {
	group = NormalizeGroup(group)
	if len([]rune(group)) > maxGroupLen {
		return 0, map[string]string{"group": fmt.Sprintf("Höchstens %d Zeichen.", maxGroupLen)}, nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	n := 0
	for _, id := range ids {
		d, ok := c.devices[id]
		if !ok || d.Group == group {
			continue
		}
		d.Group, d.Updated, d.Rev = group, now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			return n, nil, err
		}
		c.devices[id] = d.Clone()
		n++
	}
	if n > 0 {
		target := group
		if target == "" {
			target = "ohne Ordner"
		}
		c.Event("info", "Geräte", "Ordner geändert", fmt.Sprintf("%d %s nach „%s“ verschoben.", n, plural1(n, "Gerät", "Geräte"), target), nil, false)
	}
	return n, nil, nil
}

// ---- connection tests (used by the device dialogs) ----

// TestProxmox tests a Proxmox VE connection. When cfg.Secret is empty and id names an existing
// device with the same host and port, the stored secret is used (likewise in the other tests).
func (c *Core) TestProxmox(ctx context.Context, id, host string, cfg model.ProxmoxConfig) (proxmox.TestResult, error) {
	if cfg.Secret == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.Proxmox != nil && sameTarget(d.Host, d.Proxmox.Port, host, cfg.Port, proxmox.DefaultPort) {
			cfg.Secret = d.Proxmox.Secret
		}
	}
	return proxmox.Test(ctx, strings.TrimSpace(host), cfg)
}

// TestSNMP tests an SNMP connection (empty secrets taken from device id, as above).
func (c *Core) TestSNMP(ctx context.Context, id, host string, cfg model.SNMPConfig) (snmp.TestResult, error) {
	if id != "" {
		if d, err := c.Device(id); err == nil && d.SNMP != nil && sameTarget(d.Host, d.SNMP.Port, host, cfg.Port, 161) {
			if cfg.Community == "" {
				cfg.Community = d.SNMP.Community
			}
			if cfg.AuthPass == "" {
				cfg.AuthPass = d.SNMP.AuthPass
			}
			if cfg.PrivPass == "" {
				cfg.PrivPass = d.SNMP.PrivPass
			}
		}
	}
	return c.SNMP.Test(ctx, strings.TrimSpace(host), cfg)
}

// TestNUT tests a NUT server and lists its UPS. When cfg.Password is empty and id names an
// existing NUT device, the stored password is used.
func (c *Core) TestNUT(ctx context.Context, id, host string, cfg model.NUTConfig) (nut.TestResult, error) {
	if cfg.Password == "" && id != "" {
		if d, err := c.Device(id); err == nil && d.NUT != nil && sameTarget(d.Host, d.NUT.Port, host, cfg.Port, nut.DefaultPort) {
			cfg.Password = d.NUT.Password
		}
	}
	cfg.UPS, cfg.Username = strings.TrimSpace(cfg.UPS), strings.TrimSpace(cfg.Username)
	return nut.Test(ctx, strings.TrimSpace(host), cfg)
}

// TestNetCheck runs one network check once.
func (c *Core) TestNetCheck(ctx context.Context, host string, nc model.NetCheck) model.Check {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	if nc.ID == "" {
		nc.ID = "test"
	}
	return netcheck.Run(ctx, nc, strings.TrimSpace(host))
}

// ImportDevice stores a device as it is, without validation, keeping its ID (demo mode,
// migrations). Runtime state of an existing device is kept; it is polled soon.
func (c *Core) ImportDevice(d model.Device) error {
	if d.ID == "" {
		return fmt.Errorf("device without id")
	}
	if d.Checks == nil {
		d.Checks = []model.NetCheck{}
	}
	if d.Thresholds == nil {
		d.Thresholds = []model.Threshold{}
	}
	d = d.Clone() // the caller keeps its pointers
	d.Rev = max(d.Rev, 1)
	c.mu.Lock()
	if err := c.St.Put(KindDevice, d.ID, d); err != nil {
		c.mu.Unlock()
		return err
	}
	c.devices[d.ID] = d
	rt := c.rt[d.ID]
	if rt == nil {
		rt = newDevState(d.ID)
		c.rt[d.ID] = rt
	}
	rt.next = time.Time{}
	if d.Agent != nil {
		rt.saved = d.Agent.LastSeen
	}
	c.mu.Unlock()
	c.forgetCollector(d)
	c.wakeUp()
	return nil
}
