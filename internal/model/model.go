// Package model holds the types shared by the server, the collectors and the agent:
// devices, check results, thresholds, alerts and the agent protocol. It has no
// dependencies outside the standard library, so the agent binary stays small.
package model

import (
	"slices"
	"strings"
)

// Check and device states, from good to bad.
const (
	StateOK      = "ok"
	StateInfo    = "info"    // fine, but worth knowing (an update is available): only checks, never an alert
	StateUnknown = "unknown" // no data yet, or the value could not be read
	StateWarn    = "warn"
	StateCrit    = "crit"
)

// Rank orders states by severity (higher is worse).
func Rank(state string) int {
	switch state {
	case StateOK:
		return 0
	case StateInfo:
		return 1
	case StateWarn:
		return 3
	case StateCrit:
		return 4
	}
	return 2 // StateUnknown and everything else
}

// Worst returns the more severe of two states.
func Worst(a, b string) string {
	if Rank(b) > Rank(a) {
		return b
	}
	return a
}

// Device types.
const (
	TypeProxmox  = "proxmox"  // Proxmox VE node or cluster, polled over its REST API
	TypeAgent    = "agent"    // Linux or Windows host running pk95agent (push)
	TypeSNMP     = "snmp"     // switch, UPS, printer, NAS … polled over SNMP
	TypeNet      = "net"      // host or service checked only over the network (ping, HTTP, TCP, DNS, TLS)
	TypeNUT      = "nut"      // UPS polled over a NUT server (Network UPS Tools, e.g. UniFi UPS)
	TypeVeeam    = "veeam"    // Veeam Backup & Replication server, polled over its REST API
	TypePBS      = "pbs"      // Proxmox Backup Server, polled over its REST API
	TypeRedfish  = "redfish"  // server hardware over its management controller (iDRAC, iLO, XCC …) via Redfish
	TypeM365     = "m365"     // Microsoft 365 / Entra ID tenant, polled over Microsoft Graph
	TypeUniFi    = "unifi"    // UniFi OS console (Dream Machine, Cloud Key, UNVR …): UniFi Network and Protect
	TypeOPNsense = "opnsense" // OPNsense firewall over its REST API
)

// Device is one monitored thing. Stored as JSON (store kind "device").
type Device struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Type     string `json:"type"`
	Host     string `json:"host"`  // hostname or IP; agents: filled from the first report
	Group    string `json:"group"` // free text for grouping and filtering (e.g. "Server", "Netzwerk")
	Notes    string `json:"notes"`
	Enabled  bool   `json:"enabled"`
	Interval int    `json:"interval"`  // seconds between polls; 0 = default of the type (see PollInterval)
	NoAlerts bool   `json:"no_alerts"` // states are shown, but no alerts/notifications are raised
	// Test marks a test system: none of its checks is business-critical, not even reachability,
	// so reports list its problems as notes (see Critical).
	Test bool `json:"test,omitempty"`
	// AutoAccept monitors checks found after the first inventory at once instead of listing
	// them as new (undecided) checks.
	AutoAccept bool `json:"auto_accept,omitempty"`

	// ParentID attaches an agent device to another device (Proxmox, SNMP, net): the agent's
	// data complements the parent's API/SNMP data. Attached agents are shown inside the parent
	// (one entry in lists, parent state = worst of parent and attached agents).
	ParentID string `json:"parent_id,omitempty"`
	// Node is the part of the parent the agent belongs to, e.g. the Proxmox node name ("pve1");
	// empty for single-host parents.
	Node string `json:"node,omitempty"`
	// DependsOn is the device this one is reached through (switch, firewall, host): while that one
	// is down, only it is notified. Not ParentID, which joins several sources of one device. An
	// attached device without a value uses the one of its parent. See internal/core/depend.go.
	DependsOn string `json:"depends_on,omitempty"`
	// Icon is the symbol users chose for the device, "" = worked out (internal/core/icon.go).
	Icon string `json:"icon,omitempty"`

	Proxmox  *ProxmoxConfig  `json:"proxmox,omitempty"`
	SNMP     *SNMPConfig     `json:"snmp,omitempty"`
	NUT      *NUTConfig      `json:"nut,omitempty"`
	Veeam    *VeeamConfig    `json:"veeam,omitempty"`
	PBS      *PBSConfig      `json:"pbs,omitempty"`
	Redfish  *RedfishConfig  `json:"redfish,omitempty"`
	M365     *M365Config     `json:"m365,omitempty"`
	UniFi    *UniFiConfig    `json:"unifi,omitempty"`
	OPNsense *OPNsenseConfig `json:"opnsense,omitempty"`
	Agent    *AgentConfig    `json:"agent,omitempty"`

	// Checks are additional network checks; they work for every device type.
	Checks []NetCheck `json:"checks"`
	// Thresholds override the global defaults for this device.
	Thresholds []Threshold `json:"thresholds"`
	// ThresholdProfile is the ID of the threshold profile (core.ThresholdProfile) of the device:
	// its thresholds apply between the device's own and the global ones. "" = none.
	ThresholdProfile string `json:"threshold_profile,omitempty"`
	// Rules choose per check what is monitored: alert (default), quiet (shown, no alerts) or off.
	Rules []CheckRule `json:"rules"`
	// Removable marks checks of removable media (USB disks, removable datastores) and says
	// what their absence means (see AbsentMode).
	Removable []RemovableRule `json:"removable,omitempty"`
	// Impact marks checks as business-critical or not, apart from the default by kind (see
	// Critical): only the critical time of business-critical checks counts against the
	// availability in reports.
	Impact []ImpactRule `json:"impact,omitempty"`
	// Maintenance mutes alerts until the given time.
	Maintenance *Maintenance `json:"maintenance,omitempty"`

	Created int64 `json:"created"`
	Updated int64 `json:"updated"`
	// Rev counts the changes of the configuration. A save that sends the Rev it was read with is
	// refused when the device was changed in between; 0 saves without that check.
	Rev int `json:"rev"`
}

// Clone returns a deep copy, so callers can modify the result without touching shared state.
func (d Device) Clone() Device {
	if d.Proxmox != nil {
		p := *d.Proxmox
		p.IgnoreGuests = slices.Clone(p.IgnoreGuests)
		d.Proxmox = &p
	}
	if d.NUT != nil {
		n := *d.NUT
		d.NUT = &n
	}
	if d.Veeam != nil {
		v := *d.Veeam
		d.Veeam = &v
	}
	if d.Redfish != nil {
		r := *d.Redfish
		d.Redfish = &r
	}
	if d.M365 != nil {
		m := *d.M365
		d.M365 = &m
	}
	if d.OPNsense != nil {
		o := *d.OPNsense
		d.OPNsense = &o
	}
	if d.UniFi != nil {
		u := *d.UniFi
		d.UniFi = &u
	}
	if d.PBS != nil {
		p := *d.PBS
		d.PBS = &p
	}
	if d.SNMP != nil {
		s := *d.SNMP
		s.Interfaces, s.OIDs = slices.Clone(s.Interfaces), slices.Clone(s.OIDs)
		d.SNMP = &s
	}
	if d.Agent != nil {
		a := *d.Agent
		a.IPs, a.Services, a.IgnoreServices = slices.Clone(a.IPs), slices.Clone(a.Services), slices.Clone(a.IgnoreServices)
		a.EventOff, a.EventRules, a.EventIgnore = slices.Clone(a.EventOff), CloneEventRules(a.EventRules), CloneEventIgnores(a.EventIgnore)
		d.Agent = &a
	}
	if d.Maintenance != nil {
		m := *d.Maintenance
		m.Skipped = slices.Clone(m.Skipped)
		d.Maintenance = &m
	}
	d.Checks = slices.Clone(d.Checks)
	d.Thresholds = slices.Clone(d.Thresholds) // Warn/Crit pointers are never mutated in place
	d.Rules = slices.Clone(d.Rules)
	d.Removable = slices.Clone(d.Removable)
	d.Impact = slices.Clone(d.Impact)
	return d
}

// Check modes (CheckRule.Mode).
const (
	ModeAlert = "alert" // default: the state counts and raises alerts
	ModeQuiet = "quiet" // collected, stored and shown, but never warn/crit and never alerts
	ModeOff   = "off"   // hidden: no check, no metrics stored
	// ModeNew is not a rule mode: it is the mode of a check found after the device's first
	// inventory that was not decided yet (no rule matches, not accepted). It behaves like
	// ModeQuiet: collected, stored and shown, never warn/crit, never alerts.
	ModeNew = "new"
)

// DiscoveryKey is the check core synthesizes for the inventory: warn while there are new or
// vanished checks.
const DiscoveryKey = "discovery"

// ReachKey is the check core synthesizes for reachability; rules never apply to it.
const ReachKey = "reach"

// CheckRule sets the mode of every check whose key matches.
type CheckRule struct {
	// Match is a check key ("snmp:if:Gi1/0/1") or a pattern where * matches any text
	// ("snmp:if:*", "pve:vm:*", "disk:/boot*", "pve:updates:*").
	Match string `json:"match"`
	Mode  string `json:"mode"` // alert, quiet, off
}

// CheckMode returns the mode for a check key: an exact rule wins over patterns, among
// matching patterns the longest Match wins (the last one on a tie); default ModeAlert.
// The reach check is always ModeAlert.
func (d Device) CheckMode(key string) string {
	if key == ReachKey {
		return ModeAlert
	}
	mode, best := ModeAlert, -1
	for _, r := range d.Rules {
		if r.Match == key {
			return normMode(r.Mode)
		}
		if strings.Contains(r.Match, "*") && len(r.Match) >= best && GlobMatch(r.Match, key) {
			mode, best = normMode(r.Mode), len(r.Match)
		}
	}
	return mode
}

func normMode(m string) string {
	if m == ModeQuiet || m == ModeOff {
		return m
	}
	return ModeAlert
}

// What the absence of a removable medium means (RemovableRule.Absent).
const (
	AbsentOK   = "ok"   // not attached is normal: the check shows ok
	AbsentWarn = "warn" // not attached is a warning
)

// RemovableRule marks the checks matching Match (key or pattern, as CheckRule) as removable
// media and sets what their absence means.
type RemovableRule struct {
	Match  string `json:"match"`
	Absent string `json:"absent"` // AbsentOK or AbsentWarn
}

// AbsentMode returns what the absence of the medium of a check means: AbsentOK, AbsentWarn,
// or "" when it is no removable medium (a missing check then vanishes from the inventory).
// A rule decides like in CheckMode; without one, checks the collector reports as removable
// count as AbsentOK.
func (d Device) AbsentMode(key string, removable bool) string {
	mode, best := "", -1
	for _, r := range d.Removable {
		if r.Match == key {
			return normAbsent(r.Absent)
		}
		if strings.Contains(r.Match, "*") && len(r.Match) >= best && GlobMatch(r.Match, key) {
			mode, best = normAbsent(r.Absent), len(r.Match)
		}
	}
	if mode == "" && removable {
		mode = AbsentOK
	}
	return mode
}

func normAbsent(m string) string {
	if m == AbsentWarn {
		return m
	}
	return AbsentOK
}

// Business impact of a check (ImpactRule.Impact).
const (
	ImpactHigh = "high" // business-critical: its critical time is an impairment in reports
	ImpactLow  = "low"  // not business-critical: shown in reports as a note only
)

// ImpactRule says whether the checks matching Match (key or pattern, as CheckRule) are
// business-critical.
type ImpactRule struct {
	Match  string `json:"match"`
	Impact string `json:"impact"` // ImpactHigh or ImpactLow
}

// criticalKinds are the checks that are business-critical by default: what people notice
// at work when it is critical – reachability, services, databases servers, VMs and
// containers, links, internet and VPN. Resources (disks, memory), updates, backups,
// certificates, hardware sensors and the virus scanner warn ahead and are not.
var criticalKinds = []string{"reach", "if:*", "svc:*", "services", "systemd", "ad:dc", "ad:sysvol", "ad:services", "ad:time",
	"mssql:*", "hv:host", "hv:vm:*", "docker", "docker:ct:*", "pve:cluster", "pve:node:*", "pve:vm:*", "pve:ct:*", "pve:ha",
	"pve:ceph", "rf:vol:*", "unifi:wan:*", "unifi:dev:*", "opn:gw:*", "opn:ipsec:*", "opn:wg:*", "opn:svc:*", "m365:health",
	"snmp:if:*", "snmp:raid:*", "net:*"}

// guestKinds are the checks of virtual machines and containers on a host and of the devices a
// UniFi console manages (switches, access points).
var guestKinds = []string{"pve:vm:", "pve:ct:", "hv:vm:", "docker:ct:", "unifi:dev:"}

// GuestCheck reports whether a check is a virtual machine, a container or a managed device on its
// device: reports list each as its own row, apart from the host.
func GuestCheck(key string) bool {
	for _, p := range guestKinds {
		if strings.HasPrefix(key, p) {
			return true
		}
	}
	return false
}

// uncriticalKinds are exceptions within criticalKinds: SQL Server databases are critical
// mostly for their backup age, agent jobs run at night.
var uncriticalKinds = []string{"mssql:db:*", "mssql:job:*"}

// DefaultCritical reports whether a check is business-critical by its kind; network checks of
// certificates and domains (expiry ahead) are not.
func (d Device) DefaultCritical(key string) bool {
	for _, p := range uncriticalKinds {
		if GlobMatch(p, key) {
			return false
		}
	}
	if id, ok := strings.CutPrefix(key, "net:"); ok {
		for _, n := range d.Checks {
			if n.ID == id {
				return n.Type != NetTLS && n.Type != NetDomain
			}
		}
	}
	for _, p := range criticalKinds {
		if GlobMatch(p, key) {
			return true
		}
	}
	return false
}

// Critical reports whether a check is business-critical: nothing of a test system is, else a
// rule decides like in CheckMode (exact before the longest pattern), else the kind
// (DefaultCritical). Reachability always is (of a device that is no test system).
func (d Device) Critical(key string) bool {
	if d.Test {
		return false
	}
	if key == ReachKey {
		return true
	}
	impact, best := "", -1
	for _, r := range d.Impact {
		if r.Match == key {
			return r.Impact != ImpactLow
		}
		if strings.Contains(r.Match, "*") && len(r.Match) >= best && GlobMatch(r.Match, key) {
			impact, best = r.Impact, len(r.Match)
		}
	}
	if best >= 0 {
		return impact != ImpactLow
	}
	return d.DefaultCritical(key)
}

// HasRule reports whether a rule decides the mode of a check key (exact or pattern).
func (d Device) HasRule(key string) bool {
	for _, r := range d.Rules {
		if r.Match == key || (strings.Contains(r.Match, "*") && GlobMatch(r.Match, key)) {
			return true
		}
	}
	return false
}

// SeparateCheck reports whether a check has its own page instead of belonging to the device:
// update checks ("updates", "pve:updates:<node>"), the system logs ("ev:<rule>"; "eventlog" of
// agents before 0.16) and backups ("pve:backup", "pve:bak:<vmid>", "veeam:…", "pbs:…"). They raise
// alerts and notifications, but the inventory and the availability report leave them out, and most
// neither show on the device page nor colour the device, its folder or the overview (OwnCheck).
func SeparateCheck(key string) bool {
	return UpdateCheck(key) || key == "eventlog" || strings.HasPrefix(key, "ev:") || BackupCheck(key)
}

// OwnCheck reports whether a check belongs to a device of type typ: shown on its page, counted
// and colouring it. Separate checks do not – except updates, which are a service of the device like
// any other, and the backups of a backup server (Veeam, PBS), which are all it has.
func OwnCheck(typ, key string) bool {
	return !SeparateCheck(key) || UpdateCheck(key) || BackupServer(typ) && BackupCheck(key)
}

// UpdateCheck reports whether a check is about updates to install (page "Updates").
func UpdateCheck(key string) bool {
	return key == "updates" || strings.HasPrefix(key, "pve:updates:")
}

// BackupCheck reports whether a check is about backups (page "Sicherungen").
func BackupCheck(key string) bool {
	return key == "pve:backup" || strings.HasPrefix(key, "pve:bak:") || strings.HasPrefix(key, "veeam:") || strings.HasPrefix(key, "pbs:")
}

// CloneEventRules copies rules including their lists.
func CloneEventRules(list []EventRule) []EventRule {
	if list == nil {
		return nil
	}
	out := make([]EventRule, len(list))
	for i, r := range list {
		r.Logs, r.Sources, r.IDs, r.Levels = slices.Clone(r.Logs), slices.Clone(r.Sources), slices.Clone(r.IDs), slices.Clone(r.Levels)
		out[i] = r
	}
	return out
}

// CloneEventIgnores copies exceptions including their ID lists.
func CloneEventIgnores(list []EventIgnore) []EventIgnore {
	if list == nil {
		return nil
	}
	out := slices.Clone(list)
	for i := range out {
		out[i].IDs = slices.Clone(out[i].IDs)
	}
	return out
}

// GlobMatch reports whether s matches pattern, where * matches any sequence (also ":" and "/").
func GlobMatch(pattern, s string) bool {
	parts := strings.Split(pattern, "*")
	if len(parts) == 1 {
		return pattern == s
	}
	if !strings.HasPrefix(s, parts[0]) {
		return false
	}
	s = s[len(parts[0]):]
	for _, p := range parts[1 : len(parts)-1] {
		i := strings.Index(s, p)
		if i < 0 {
			return false
		}
		s = s[i+len(p):]
	}
	return strings.HasSuffix(s, parts[len(parts)-1])
}

// PollInterval returns the poll (or expected report) interval in seconds.
func (d Device) PollInterval() int {
	if d.Interval > 0 {
		return d.Interval
	}
	if d.Type == TypeM365 {
		return 300 // a cloud API: every five minutes is plenty
	}
	return 60
}

// InMaintenance reports whether alerts are muted at time now (unix seconds).
func (d Device) InMaintenance(now int64) bool {
	return d.Maintenance != nil && d.Maintenance.Until > now
}

// Maintenance mutes a device until Until (unix seconds).
type Maintenance struct {
	Until int64  `json:"until"`
	Note  string `json:"note"`
	// Window is the maintenance window that set it and Start the start of its occurrence
	// (empty/0 for a maintenance set by hand).
	Window string `json:"window,omitempty"`
	Start  int64  `json:"start,omitempty"`
	// Skipped are the window occurrences that were running when the maintenance was ended by
	// hand: none of them starts it again.
	Skipped []WindowRun `json:"skipped,omitempty"`
}

// WindowRun is one occurrence of a maintenance window.
type WindowRun struct {
	Window string `json:"window"`
	Start  int64  `json:"start"`
}

// ProxmoxConfig connects to the Proxmox VE API with an API token.
// The certificate is pinned by its SHA-256 fingerprint (empty = system CAs).
type ProxmoxConfig struct {
	Port        int    `json:"port"`     // default 8006
	TokenID     string `json:"token_id"` // e.g. root@pam!pk95mon
	Secret      string `json:"secret,omitempty"`
	Fingerprint string `json:"fingerprint"`
	// WatchGuests selects which guests must be running:
	// "onboot" (default: guests with "Start at boot"), "all", "none".
	WatchGuests string `json:"watch_guests"`
	// IgnoreGuests are VMIDs that never alert (e.g. templates or test VMs).
	IgnoreGuests []string `json:"ignore_guests"`
}

// SNMPConfig polls a device over SNMP v1, v2c or v3.
type SNMPConfig struct {
	Version   string `json:"version"` // "1", "2c" (default), "3"
	Port      int    `json:"port"`    // default 161
	Community string `json:"community,omitempty"`
	// v3 (USM)
	User      string `json:"user,omitempty"`
	SecLevel  string `json:"sec_level,omitempty"`  // noAuthNoPriv, authNoPriv, authPriv
	AuthProto string `json:"auth_proto,omitempty"` // MD5, SHA, SHA224, SHA256, SHA384, SHA512
	AuthPass  string `json:"auth_pass,omitempty"`
	PrivProto string `json:"priv_proto,omitempty"` // DES, AES, AES192, AES256
	PrivPass  string `json:"priv_pass,omitempty"`
	// Profile chooses the extra MIBs: "auto" (default, detected from sysObjectID/sysDescr),
	// "generic", "switch", "unifi" (UniFi switch: switch MIBs plus the Broadcom FASTPATH tree),
	// "ups", "printer", "nas", "sophos" (Sophos Firewall: SFOS-FIREWALL-MIB).
	Profile string `json:"profile"`
	// Interfaces are ifName/ifDescr values whose link must be up (crit when not up,
	// "Alarm bei Link-Ausfall"). Every other non-loopback port is reported too and stays
	// ok without link. Traffic is recorded for ports that are up (at most 512 ports).
	Interfaces []string    `json:"interfaces"`
	OIDs       []CustomOID `json:"oids"`
}

// VeeamConfig polls Veeam Backup & Replication 12 or newer over its REST API (HTTPS, port 9419)
// with a user of the Veeam console (a Windows or Veeam user; the role "Restore Operator" or
// higher can read jobs and repositories).
type VeeamConfig struct {
	Port        int    `json:"port"` // default 9419
	Username    string `json:"username"`
	Password    string `json:"password,omitempty"`
	Fingerprint string `json:"fingerprint"` // SHA-256 of the server certificate (pinning); empty = system CAs
}

// PBSConfig polls a Proxmox Backup Server over its REST API (HTTPS, port 8007) with an API
// token that has the role Audit on / (Sys.Audit and Datastore.Audit).
type PBSConfig struct {
	Port        int    `json:"port"`     // default 8007
	TokenID     string `json:"token_id"` // e.g. pk95mon@pbs!monitoring
	Secret      string `json:"secret,omitempty"`
	Fingerprint string `json:"fingerprint"` // SHA-256 of the server certificate (pinning); empty = system CAs
}

// RedfishConfig polls the management controller of a server (Dell iDRAC, HPE iLO, Lenovo
// XCC, Supermicro BMC …) over the Redfish REST API (HTTPS, port 443) with a read-only user.
type RedfishConfig struct {
	Port        int    `json:"port"` // default 443
	Username    string `json:"username"`
	Password    string `json:"password,omitempty"`
	Fingerprint string `json:"fingerprint"` // SHA-256 of the controller certificate (pinning); empty = system CAs
}

// M365Config polls a Microsoft 365 tenant over Microsoft Graph with an app registration
// (client credentials) that has read-only application permissions.
type M365Config struct {
	TenantID string `json:"tenant_id"` // directory (tenant) ID or a verified domain
	ClientID string `json:"client_id"` // application (client) ID
	Secret   string `json:"secret,omitempty"`
}

// UniFiConfig polls a UniFi OS console with a local user (view-only rights for Network and
// Protect, no two-factor login) over HTTPS.
type UniFiConfig struct {
	Port        int    `json:"port"` // default 443
	Username    string `json:"username"`
	Password    string `json:"password,omitempty"`
	Fingerprint string `json:"fingerprint"` // SHA-256 of the console certificate (pinning); empty = system CAs
	Site        string `json:"site"`        // UniFi Network site (name or description); "" = every site
}

// OPNsenseConfig polls an OPNsense firewall over its REST API with the key and secret of a
// user with read rights.
type OPNsenseConfig struct {
	Port        int    `json:"port"` // default 443
	Key         string `json:"key"`
	Secret      string `json:"secret,omitempty"`
	Fingerprint string `json:"fingerprint"` // SHA-256 of the firewall certificate (pinning); empty = system CAs
}

// BackupServer reports whether a device type is a backup server (managed on the page
// "Sicherungen", not in the device list).
func BackupServer(typ string) bool { return typ == TypeVeeam || typ == TypePBS }

// NUTConfig polls a NUT server (upsd, TCP 3493): LIST UPS, LIST VAR.
type NUTConfig struct {
	Port     int    `json:"port"`     // default 3493
	UPS      string `json:"ups"`      // UPS name on the server; empty = every UPS the server lists
	Username string `json:"username"` // optional (only needed if upsd requires a login for reading)
	Password string `json:"password,omitempty"`
}

// CustomOID is an extra numeric value read by OID. It becomes metric "custom" with instance Name.
type CustomOID struct {
	OID   string  `json:"oid"`
	Name  string  `json:"name"`
	Unit  string  `json:"unit"`
	Scale float64 `json:"scale"` // multiplier, 0 = 1
}

// AgentConfig describes a pk95agent host. The token hash lives in the store, not here.
type AgentConfig struct {
	AgentID         string   `json:"agent_id"` // stable ID sent by the agent (machine ID)
	OS              string   `json:"os"`       // linux, windows, darwin
	Platform        string   `json:"platform"` // debian, ubuntu, Microsoft Windows Server 2022 Standard …
	PlatformVersion string   `json:"platform_version"`
	Kernel          string   `json:"kernel"`
	Arch            string   `json:"arch"`
	Hostname        string   `json:"hostname"`
	Version         string   `json:"version"` // agent version
	IPs             []string `json:"ips"`
	LastSeen        int64    `json:"last_seen"`
	// RebindUntil: until then the host may register again without its token (set by the
	// admin, e.g. after the agent was uninstalled and its configuration is gone).
	RebindUntil int64 `json:"rebind_until,omitempty"`
	// Services that must be running (Windows service names or systemd units). Entries with
	// "*" are patterns ("veeam*"): every matching service that runs or starts automatically.
	Services []string `json:"services"`
	// WatchAutoServices (Windows): every service with start type "automatic" must run.
	WatchAutoServices bool `json:"watch_auto_services"`
	// IgnoreServices are never reported, even if WatchAutoServices is on or a pattern (device or
	// central) matches; names or patterns.
	IgnoreServices []string `json:"ignore_services"`
	// Windows event log: EventOff lists the central rules switched off for this host,
	// EventRules are rules of this host only, EventIgnore drops events of this host.
	EventOff    []string      `json:"event_off"`
	EventRules  []EventRule   `json:"event_rules"`
	EventIgnore []EventIgnore `json:"event_ignore"`
}

// Event levels of the Windows event log (0 = LogAlways, e.g. security audit events).
const (
	EventCritical = 1
	EventError    = 2
	EventWarning  = 3
	EventInfo     = 4
)

// EventRule watches the system log of agents: the Windows event log or, with OS "linux", the
// systemd journal. The events of the last Hours that match every filled filter are counted;
// with Count or more the check "ev:<ID>" gets Severity.
type EventRule struct {
	ID      string `json:"id"` // built-in rules have word IDs ("disk"), own rules random ones
	Name    string `json:"name"`
	Enabled bool   `json:"enabled"`
	OS      string `json:"os,omitempty"` // windows (also when empty) or linux
	// Windows: event logs (System, Application, Security, Microsoft-Windows-Backup …).
	// Linux: "journal" (all messages) or "kernel" (only kernel messages).
	Logs []string `json:"logs"`
	// Windows: provider names. Linux: syslog identifiers (sshd, kernel) or systemd units
	// (nginx.service). "*" patterns; empty = any.
	Sources []string `json:"sources"`
	IDs     []int    `json:"ids"`    // Windows event IDs; empty = any
	Levels  []int    `json:"levels"` // Windows EventCritical …, Linux syslog priority 0–7; empty = any
	// Text: the message must contain this (case-insensitive); "|" separates alternatives.
	Text     string `json:"text,omitempty"`
	Count    int    `json:"count"`          // events needed for an alert, default 1
	Hours    int    `json:"hours"`          // time window, default 24
	Severity string `json:"severity"`       // warn or crit
	Hint     string `json:"hint,omitempty"` // what to do (German, shown with the check)
}

// EventIgnore drops matching events before any rule counts them: every filled field must
// match. Source is a provider name or "*" pattern, Text is contained in the message.
type EventIgnore struct {
	ID      string `json:"id"`
	Source  string `json:"source,omitempty"`
	IDs     []int  `json:"ids,omitempty"`
	Text    string `json:"text,omitempty"`
	Note    string `json:"note,omitempty"`
	Created int64  `json:"created,omitempty"`
}

// EventEntry is one event of the Windows event log.
type EventEntry struct {
	Time    int64  `json:"t"`              // unix seconds
	Log     string `json:"log"`            // Windows event log; Linux "kernel" or "journal"
	Source  string `json:"src"`            // provider (Windows) or syslog identifier (Linux)
	Unit    string `json:"unit,omitempty"` // Linux: systemd unit
	ID      int    `json:"id"`
	Level   int    `json:"lvl"`
	Message string `json:"msg,omitempty"`
}

// Network check types.
const (
	NetPing = "ping"
	NetHTTP = "http"
	NetTCP  = "tcp"
	NetDNS  = "dns"
	NetTLS  = "tls"
	// NetDomain asks the registry (RDAP) when the domain of the target expires.
	NetDomain = "domain"
)

// NetCheck is one network check of a device.
type NetCheck struct {
	ID     string `json:"id"`   // stable within the device (6 random chars); check key is "net:"+ID
	Type   string `json:"type"` // ping, http, tcp, dns, tls, domain
	Name   string `json:"name"`
	Target string `json:"target"` // ping: host (empty = device host); http: URL; tcp/tls: host:port; dns: name to resolve; domain: domain (empty = device host)
	// http
	Method       string `json:"method,omitempty"`        // GET (default) or HEAD
	ExpectStatus int    `json:"expect_status,omitempty"` // 0 = any 2xx/3xx
	Keyword      string `json:"keyword,omitempty"`       // body must contain this text
	IgnoreTLS    bool   `json:"ignore_tls,omitempty"`    // accept invalid certificates (still reports days left)
	// dns
	Server     string `json:"server,omitempty"`      // resolver host[:port]; empty = system resolver
	RecordType string `json:"record_type,omitempty"` // A (default), AAAA, CNAME, MX, TXT, NS
	Expect     string `json:"expect,omitempty"`      // one answer must equal this value
	Timeout    int    `json:"timeout,omitempty"`     // seconds, default 10
}

// Key returns the check key of a network check.
func (n NetCheck) Key() string { return "net:" + n.ID }

// Metric is one measured value of a check.
// Names and units are listed in DESIGN.md ("Metrics"); thresholds match on Name
// (and optionally Instance).
type Metric struct {
	Name     string  `json:"n"`           // e.g. "cpu.usage", "disk.usage"
	Instance string  `json:"i,omitempty"` // e.g. "/", "C:", "eth0", "vm/100", "pve1/local-lvm"
	Value    float64 `json:"v"`
	Unit     string  `json:"u,omitempty"` // %, B, B/s, ms, s, d, min, V, °C, W, "" (count)
}

// SeriesKey identifies the time series of a metric within a device.
func (m Metric) SeriesKey() string {
	if m.Instance == "" {
		return m.Name
	}
	return m.Name + "|" + m.Instance
}

// Check is the result of one check (one row in the UI). Collectors and the agent produce
// them; State is the native state of the collector, before thresholds are applied.
type Check struct {
	Key     string            `json:"key"`             // stable, see DESIGN.md ("Check keys")
	Name    string            `json:"name"`            // German label, e.g. "Festplatte /"
	Group   string            `json:"group,omitempty"` // UI section, e.g. "System", "Festplatten", "Dienste"
	State   string            `json:"state"`
	Message string            `json:"msg,omitempty"`
	Metrics []Metric          `json:"metrics,omitempty"`
	Facts   map[string]string `json:"facts,omitempty"` // static info (OS, model, serial …), German labels as keys
	// Events are the latest matching events of a Windows event rule check ("ev:<id>").
	Events []EventEntry `json:"events,omitempty"`
	// Runs are the latest runs of a backup job check (Veeam job, PBS job), oldest first.
	Runs []JobRun `json:"runs,omitempty"`
	// Jobs are the backup jobs of a Proxmox VE cluster (check "pve:backup").
	Jobs []BackupJob `json:"jobs,omitempty"`
	// Removable marks a check of a removable medium (USB disk, removable PBS datastore): while
	// the medium is not attached the check stays, with Absent set (see Device.AbsentMode).
	Removable bool `json:"removable,omitempty"`
	// Absent: the removable medium is not attached. The collector reports it (PBS) or the core
	// keeps a missing removable check of the inventory this way (agent disks).
	Absent bool `json:"absent,omitempty"`
	// Unreadable: values this check normally has could not be read (SMART of a disk, details of
	// a ZFS pool). The core warns when it had them before (CheckStatus.LostSince).
	Unreadable bool `json:"unreadable,omitempty"`
}

// MaxJobRuns is how many runs a backup job reports (the dots on the page "Sicherungen").
const MaxJobRuns = 10

// MaxRunItems bounds the guests listed per run of a backup job.
const MaxRunItems = 100

// JobRun is one run of a backup job.
type JobRun struct {
	Start   int64     `json:"start"`
	End     int64     `json:"end,omitempty"`   // 0 = still running
	State   string    `json:"state"`           // ok, warn, crit; unknown while running
	Message string    `json:"msg,omitempty"`   // result in German, e.g. "Fehlgeschlagen: 103 nextcloud"
	Items   []RunItem `json:"items,omitempty"` // what the run backed up (Proxmox: guests from the task logs)
}

// RunItem is the result of one guest in a run of a backup job.
type RunItem struct {
	Name    string `json:"name"`           // e.g. "103 nextcloud"
	Node    string `json:"node,omitempty"` // Proxmox node that ran it
	State   string `json:"state"`          // ok, crit (also when the log ends without a result)
	Message string `json:"msg,omitempty"`  // error of a failed guest
	Seconds int64  `json:"secs,omitempty"` // duration of a finished guest
}

// BackupJob is a scheduled backup job of a Proxmox VE cluster (/cluster/backup) with its
// latest runs (vzdump tasks of all nodes started together count as one run).
type BackupJob struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`                // comment, else the selection
	Schedule  string   `json:"schedule,omitempty"`  // as configured, e.g. "21:00" or "sat 02:00"
	Target    string   `json:"target,omitempty"`    // storage
	Selection string   `json:"selection,omitempty"` // "Alle", "100, 101", "Pool prod"
	Enabled   bool     `json:"enabled"`
	Next      int64    `json:"next,omitempty"` // next run (unix), 0 = unknown
	Runs      []JobRun `json:"runs,omitempty"` // oldest first, at most MaxJobRuns
}

// CheckStatus is a check with its effective state after thresholds and hysteresis.
type CheckStatus struct {
	Check
	Native  string `json:"native"`           // state reported by the collector
	Since   int64  `json:"since"`            // time of the last change of State
	Pending int    `json:"pending"`          // consecutive bad results not yet counted (hysteresis)
	Reason  string `json:"reason,omitempty"` // why State is what it is, e.g. "CPU-Auslastung 97 % ≥ 90 %"
	// Mode is the check mode when it is not ModeAlert (i.e. "quiet").
	Mode string `json:"mode,omitempty"`
	// Muted is the state a quiet check would have (warn/crit); its State is then ok.
	Muted string `json:"muted,omitempty"`
	// Acked: the open alert of this warn/crit check is acknowledged. The check keeps its
	// State, but counts as ok for the device until it gets worse (that clears the ack).
	Acked bool `json:"acked,omitempty"`
	// LostSince is the time (unix) since which an Unreadable check misses values it had before.
	LostSince int64 `json:"lost_since,omitempty"`
}

// HiddenCheck is a check switched off by a rule (listed so the UI can show it again).
type HiddenCheck struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Group string `json:"group,omitempty"`
	Node  string `json:"node,omitempty"` // Proxmox: the node it is on (fact "Knoten"), VMs move
}

// DeviceStatus is the runtime state of a device (kept in memory, persisted in the store).
type DeviceStatus struct {
	DeviceID string        `json:"device_id"`
	State    string        `json:"state"`   // worst check state; crit when unreachable
	Message  string        `json:"message"` // short reason for the state
	Since    int64         `json:"since"`
	LastPoll int64         `json:"last_poll"` // last poll or agent report
	LastOK   int64         `json:"last_ok"`   // last successful poll or report
	Error    string        `json:"error,omitempty"`
	Checks   []CheckStatus `json:"checks"`
	Hidden   []HiddenCheck `json:"hidden,omitempty"` // checks switched off by a rule (last poll)
	// Vanished are checks of the inventory missing from the last collections.
	Vanished []VanishedCheck `json:"vanished,omitempty"`
	// Inventory is every check key the device has reported (discovery). It is persisted with
	// the status but left out of API responses.
	Inventory []InventoryItem `json:"inventory,omitempty"`
}

// InventoryItem is one check the device has reported since its first inventory.
type InventoryItem struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Group string `json:"group,omitempty"`
	First int64  `json:"first"` // first seen
	Last  int64  `json:"last"`  // last seen
	// New marks a check found after the first inventory without a decision yet (no rule
	// matched, not accepted): it runs in ModeNew.
	New bool `json:"new,omitempty"`
	// Missing counts the successful collections in a row without this check.
	Missing int `json:"missing,omitempty"`
	// Removable: the check was last reported as one of a removable medium.
	Removable bool `json:"removable,omitempty"`
}

// VanishedCheck is a check of the inventory missing from the last collections.
type VanishedCheck struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Group string `json:"group,omitempty"`
	Last  int64  `json:"last"` // last seen
}

// Threshold turns a metric value into a state.
type Threshold struct {
	// Metric is a metric name ("disk.usage") or name:instance ("disk.usage:/var").
	Metric string   `json:"metric"`
	Warn   *float64 `json:"warn,omitempty"`
	Crit   *float64 `json:"crit,omitempty"`
	// Below: the state is bad when the value is lower (battery, certificate days, toner).
	Below bool `json:"below,omitempty"`
	// Count is the number of consecutive bad values before the state changes (default 1).
	Count    int  `json:"count,omitempty"`
	Disabled bool `json:"disabled,omitempty"`
}

// Matches reports whether the threshold applies to the metric.
func (t Threshold) Matches(m Metric) bool {
	name, inst, hasInst := strings.Cut(t.Metric, ":")
	if name != m.Name {
		return false
	}
	return !hasInst || inst == m.Instance
}

// Specific reports whether the threshold names an instance (wins over a plain name).
func (t Threshold) Specific() bool { return strings.Contains(t.Metric, ":") }

func f(v float64) *float64 { return &v }

// DefaultThresholds are used unless the settings or a device override them.
func DefaultThresholds() []Threshold {
	return []Threshold{
		{Metric: "cpu.usage", Warn: f(90), Crit: f(98), Count: 5},
		{Metric: "mem.usage", Warn: f(90), Crit: f(97), Count: 3},
		{Metric: "disk.usage", Warn: f(85), Crit: f(95)},
		{Metric: "storage.usage", Warn: f(85), Crit: f(95)},
		{Metric: "guest.disk", Warn: f(85), Crit: f(95)},
		{Metric: "ping.loss", Warn: f(20), Crit: f(100), Count: 2},
		{Metric: "http.time", Warn: f(5000), Crit: f(15000), Count: 2},
		{Metric: "cert.days", Warn: f(21), Crit: f(7), Below: true},
		{Metric: "domain.days", Warn: f(30), Crit: f(14), Below: true},
		{Metric: "ups.battery", Warn: f(50), Crit: f(20), Below: true},
		{Metric: "ups.runtime", Warn: f(10), Crit: f(5), Below: true},
		{Metric: "printer.toner", Warn: f(10), Crit: f(2), Below: true},
		{Metric: "poe.usage", Warn: f(85), Crit: f(95)},
		{Metric: "updates.security", Warn: f(1)},
		{Metric: "updates.age", Warn: f(35), Crit: f(60)},
		{Metric: "updates.failed", Warn: f(1)},
		// a daily backup older than a day and a half (warn) or two days and more (crit)
		{Metric: "backup.age", Warn: f(30), Crit: f(54)},
		// a backup of less than half the usual size: data is missing, or was deleted
		{Metric: "backup.shrink", Warn: f(50)},
		// a Hyper-V checkpoint grows a differencing disk: a week is suspicious, a month harmful
		{Metric: "checkpoint.age", Warn: f(7), Crit: f(30)},
		{Metric: "snapshot.age", Warn: f(7), Crit: f(30)},
		// Docker: any automatic restart within the last hour is a crash; five are a restart loop
		{Metric: "docker.restarts", Warn: f(1), Crit: f(5)},
		// storage forecast: full within a month (warn) or a week (crit)
		{Metric: "forecast.days", Warn: f(30), Crit: f(7), Below: true},
		// Active Directory: inbound replication older than half a day / a day; Kerberos fails beyond 5 minutes of clock offset
		{Metric: "ad.repl_age", Warn: f(12), Crit: f(24)},
		{Metric: "ad.time_offset", Warn: f(60), Crit: f(240)},
		// Microsoft 365: Entra Connect syncs every 30 minutes; app secrets and certificates
		// expiring within a month (warn) or a week (crit); a trial or ending subscription
		{Metric: "m365.sync_age", Warn: f(3), Crit: f(12)},
		// SQL Server: log backups (usually every 15–60 minutes) older than a day; Express data
		// files close to the 10 GB limit
		{Metric: "mssql.log_backup_age", Warn: f(24), Crit: f(72)},
		{Metric: "mssql.express_usage", Warn: f(80), Crit: f(95)},
		// Microsoft Defender: signatures update several times a day; three days old means updates fail
		{Metric: "av.signature_age", Warn: f(3), Crit: f(7)},
		{Metric: "m365.cred_days", Warn: f(30), Crit: f(7), Below: true},
		{Metric: "m365.sub_days", Warn: f(14), Crit: f(3), Below: true},
		// firewall subscriptions (Sophos): a month to renew, crit in the last week
		{Metric: "license.days", Warn: f(30), Crit: f(7), Below: true},
		// connection tracking table of a firewall: full means new connections are dropped
		{Metric: "conntrack.usage", Warn: f(80), Crit: f(95)},
		// Proxmox hardware and storage health
		{Metric: "cpu.iowait", Warn: f(10), Crit: f(25), Count: 5},
		{Metric: "disk.temp", Warn: f(60), Crit: f(70), Count: 2},
		{Metric: "disk.wearout", Warn: f(90), Crit: f(98)},
		{Metric: "disk.spare", Warn: f(20), Crit: f(10), Below: true},
		{Metric: "disk.pending", Warn: f(1), Crit: f(10)},
		{Metric: "disk.reallocated", Warn: f(1)},
		{Metric: "disk.uncorrectable", Warn: f(1)},
		{Metric: "disk.media_errors", Warn: f(1)},
		{Metric: "zfs.usage", Warn: f(80), Crit: f(90)},
		{Metric: "zfs.errors", Warn: f(1)},
		{Metric: "zfs.scrub_age", Warn: f(35)},
	}
}

// Alert is one period during which a check was bad (warn or crit).
type Alert struct {
	ID         int64  `json:"id"`
	DeviceID   string `json:"device_id"`
	DeviceName string `json:"device_name"`
	CheckKey   string `json:"check_key"`
	CheckName  string `json:"check_name"`
	Severity   string `json:"severity"` // warn or crit: the current state, of an ended alert the last one (see Worst)
	Message    string `json:"message"`
	Started    int64  `json:"started"`
	Ended      int64  `json:"ended,omitempty"` // 0 = still active
	AckedBy    string `json:"acked_by,omitempty"`
	AckedAt    int64  `json:"acked_at,omitempty"`
	// AckUntil ends the acknowledgement at that time (0 = until the alert gets worse; getting
	// worse ends a timed one, too); AckNote is the note written with it.
	AckUntil int64  `json:"ack_until,omitempty"`
	AckNote  string `json:"ack_note,omitempty"`
	// Held: nobody was notified yet – the notification waits for the notification delay and
	// is dropped when the alert ends before.
	Held bool `json:"held,omitempty"`
	// CritFrom and CritTo are the first and the last time the alert was critical (0 = never, and 0 =
	// still critical or critical until it ended); CritMessage is its last message as critical.
	CritFrom    int64  `json:"crit_from,omitempty"`
	CritTo      int64  `json:"crit_to,omitempty"`
	CritMessage string `json:"crit_message,omitempty"`
	// CritThreshold: every critical state of the alert came from a threshold (CPU, memory, disk
	// above its limit), none from the device itself (offline, stopped, failed). Reports count
	// such an alert as a note, not as an impairment (see NoteCritCause).
	CritThreshold bool `json:"crit_threshold,omitempty"`
	// Metrics broke their threshold when the alert got its severity (charts in the
	// notifications); empty for a state reported by the collector.
	Metrics []AlertMetric `json:"-"`
	// Counters are the error counters of the check (metric name, "\x00", instance) as last
	// reported or acknowledged: a higher value reports the alert again. nil = not known (an
	// alert from before this field).
	Counters map[string]float64 `json:"-"`
	// Progress is what was notified about the alert; it survives a restart of the server.
	Progress AlertProgress `json:"-"`
}

// AlertProgress is the state of the notifications of an alert.
type AlertProgress struct {
	Known    bool   `json:"known,omitempty"`    // false for alerts from before this was stored
	Notified int64  `json:"notified,omitempty"` // last notification
	Peak     string `json:"peak,omitempty"`     // worst state notified
	// Rules is the progress per notification rule (by rule ID).
	Rules map[string]RuleProgress `json:"rules,omitempty"`
}

// RuleProgress is the progress of one notification rule for one alert.
type RuleProgress struct {
	Sent      bool  `json:"sent,omitempty"`      // the rule's channels know of the alert (message or summary)
	Held      bool  `json:"held,omitempty"`      // the quiet time held something back they do not know yet
	HeldOK    bool  `json:"held_ok,omitempty"`   // the alert ended in the quiet time: its end belongs into the summary
	Escalated bool  `json:"escalated,omitempty"` // the escalation went out
	First     int64 `json:"first,omitempty"`     // first notification: the escalation counts from here
	Last      int64 `json:"last,omitempty"`      // last notification or reminder
}

// NoteCritCause records, after SetState and with Metrics set for the new state, where a critical
// state came from: Metrics name the thresholds broken, none means the device reported it.
// wasCrit tells whether the alert had been critical before this state.
func (a *Alert) NoteCritCause(wasCrit bool) {
	if a.Severity != StateCrit {
		return
	}
	byThreshold := len(a.Metrics) > 0
	if !wasCrit {
		a.CritThreshold = byThreshold
	} else if !byThreshold {
		a.CritThreshold = false
	}
}

// SetState changes severity and message at time at and keeps since when and how it was critical.
func (a *Alert) SetState(severity, message string, at int64) {
	switch {
	case severity == StateCrit:
		if a.CritFrom == 0 {
			a.CritFrom = at
		}
		a.CritTo, a.CritMessage = 0, message
	case a.Severity == StateCrit:
		a.CritTo = at
	}
	a.Severity, a.Message = severity, message
}

// Worst is the worst state the alert has had: most alerts get better before they end, a critical
// one often ends as a warning.
func (a Alert) Worst() string {
	if a.CritFrom > 0 {
		return StateCrit
	}
	return a.Severity
}

// WorstMessage is the message that belongs to Worst.
func (a Alert) WorstMessage() string {
	if a.CritFrom > 0 {
		return a.CritMessage
	}
	return a.Message
}

// CritSpan is the part of the alert from the first to the last time it was critical (0, 0 = never);
// end is the end of the alert, for an open one now.
func (a Alert) CritSpan(end int64) (from, to int64) {
	if a.CritFrom == 0 {
		return 0, 0
	}
	if a.CritTo > 0 {
		end = a.CritTo
	}
	return a.CritFrom, max(end, a.CritFrom)
}

// AlertMetric is a metric that raised an alert, with the threshold of that time.
type AlertMetric struct {
	Name     string   `json:"n"`
	Instance string   `json:"i,omitempty"`
	Unit     string   `json:"u,omitempty"`
	Warn     *float64 `json:"warn,omitempty"`
	Crit     *float64 `json:"crit,omitempty"`
	Below    bool     `json:"below,omitempty"`
}

// ---- agent protocol (HTTPS, JSON) ----

// AgentRegister is sent once by "pk95agent install" to POST /agent/v1/register.
type AgentRegister struct {
	Key string `json:"key"` // enrollment key shown in the web UI
	// Token is the agent's current token when the host was registered with this server
	// before. Re-registering an existing device needs it (or the admin's permission, see
	// AgentConfig.RebindUntil): the agent ID alone (machine ID or host name) is no proof.
	Token   string `json:"token,omitempty"`
	AgentID string `json:"agent_id"`
	// DeviceID (optional, from "pk95agent install --device") attaches the agent to that
	// existing device (see Device.ParentID); Node optionally names the part, e.g. the PVE node.
	DeviceID        string   `json:"device_id,omitempty"`
	Node            string   `json:"node,omitempty"`
	Hostname        string   `json:"hostname"`
	OS              string   `json:"os"`
	Platform        string   `json:"platform"`
	PlatformVersion string   `json:"platform_version"`
	Kernel          string   `json:"kernel"`
	Arch            string   `json:"arch"`
	Version         string   `json:"version"`
	IPs             []string `json:"ips"`
}

// AgentRegistered is the answer to AgentRegister. Token authenticates all later requests
// (Authorization: Bearer <token>).
type AgentRegistered struct {
	DeviceID string `json:"device_id"`
	Token    string `json:"token"`
	Interval int    `json:"interval"`
}

// AgentReport is sent every interval to POST /agent/v1/report. Reports that could not be
// delivered are buffered by the agent and sent later with their original Time.
type AgentReport struct {
	AgentID         string   `json:"agent_id"`
	Hostname        string   `json:"hostname"`
	OS              string   `json:"os"`
	Platform        string   `json:"platform"`
	PlatformVersion string   `json:"platform_version"`
	Kernel          string   `json:"kernel"`
	Arch            string   `json:"arch"`
	Version         string   `json:"version"`
	IPs             []string `json:"ips"`
	Uptime          int64    `json:"uptime"` // seconds
	Time            int64    `json:"time"`   // unix seconds when collected
	Buffered        bool     `json:"buffered,omitempty"`
	Checks          []Check  `json:"checks"`
	// UpdateFailed is set once after an update of the agent failed.
	UpdateFailed *AgentUpdateFailure `json:"update_failed,omitempty"`
}

// AgentUpdateFailure tells the server that the agent still or again runs its old version.
type AgentUpdateFailure struct {
	Version string `json:"version"` // the version that was offered
	Error   string `json:"error"`
	// RolledBack: the new version ran but failed, the agent went back to the old one.
	RolledBack bool `json:"rolled_back,omitempty"`
}

// AgentReply is the answer to a report: the configuration the agent should use next.
type AgentReply struct {
	Interval          int      `json:"interval"`
	Services          []string `json:"services"`
	WatchAutoServices bool     `json:"watch_auto_services"`
	IgnoreServices    []string `json:"ignore_services"`
	// CentralServices are the services of the central setting for the agent's OS (names or
	// patterns like "veeam*"): monitored where present, when they run or start automatically.
	CentralServices []string `json:"central_services"`
	// EventRules are the effective Windows event rules of the host (central ones not switched
	// off plus its own, enabled only); EventIgnore the central and the host's exceptions.
	EventRules  []EventRule   `json:"event_rules"`
	EventIgnore []EventIgnore `json:"event_ignore"`
	// SkipUpdates: the server does not want the "updates" check, the agent need not search.
	SkipUpdates bool         `json:"skip_updates,omitempty"`
	Update      *AgentUpdate `json:"update,omitempty"`
}

// AgentUpdate tells the agent to replace itself with another version.
type AgentUpdate struct {
	Version string `json:"version"`
	URL     string `json:"url"` // path on the server, e.g. /agent/download/linux/amd64
	SHA256  string `json:"sha256"`
	// Manifest and Signature are the vendor's signed description of the release (package
	// release), passed on unchanged; empty for agents built without a signature.
	Manifest  string `json:"manifest,omitempty"`
	Signature string `json:"signature,omitempty"`
}

// ---- external API (for a central instance) ----

// Summary is served at GET /api/v1/summary and pushed to the central instance.
type Summary struct {
	Instance string          `json:"instance"` // name of this installation (customer)
	Version  string          `json:"version"`
	URL      string          `json:"url"`
	Time     int64           `json:"time"`
	State    string          `json:"state"`  // worst device state
	Counts   map[string]int  `json:"counts"` // ok, warn, crit, unknown, maintenance, disabled
	Devices  []DeviceSummary `json:"devices"`
	Alerts   []Alert         `json:"alerts"` // active alerts
	// Central is what this installation does with the thresholds of the Zentrale (only in a push).
	Central *CentralReport `json:"central,omitempty"`
	// Details are all checks with their latest values. They go only to a central instance that
	// asks for them in its answer to a push, and to GET /api/v1/summary?details=1.
	Details []DeviceDetail `json:"details,omitempty"`
}

// DeviceDetail is one device with its checks. Agents attached to a device have their own entry
// with Parent set.
type DeviceDetail struct {
	ID     string        `json:"id"`
	Parent string        `json:"parent,omitempty"` // device the agent is attached to
	Node   string        `json:"node,omitempty"`   // part of the parent it belongs to, e.g. the Proxmox node
	Name   string        `json:"name"`
	Type   string        `json:"type"`
	State  string        `json:"state,omitempty"`
	Checks []CheckDetail `json:"checks"`
	// Hidden are checks switched off by a rule, Vanished those the device no longer reports.
	Hidden   []HiddenCheck   `json:"hidden,omitempty"`
	Vanished []VanishedCheck `json:"vanished,omitempty"`
	// Limits are the thresholds in effect for the values of the checks.
	Limits []Limit `json:"limits,omitempty"`
	// Ports are the switch ports whose link must be up.
	Ports    []string `json:"ports,omitempty"`
	System   string   `json:"system,omitempty"` // operating system of an agent
	Agent    string   `json:"agent,omitempty"`  // version of the agent
	Notes    string   `json:"notes,omitempty"`  // notes of the user
	LastPoll int64    `json:"last_poll,omitempty"`
	LastOK   int64    `json:"last_ok,omitempty"`
	Error    string   `json:"error,omitempty"` // why the device cannot be reached
}

// Limit is a threshold in effect with where it comes from.
type Limit struct {
	Threshold
	// Source is LimitDevice, LimitGlobal, LimitCentral, LimitDefault or the name of a profile
	// after LimitProfile.
	Source string `json:"source"`
}

// Sources of a Limit.
const (
	LimitDevice  = "device"
	LimitProfile = "profile:"
	LimitGlobal  = "global"
	LimitCentral = "central"
	LimitDefault = "default"
)

// CheckDetail is one check of a DeviceDetail.
type CheckDetail struct {
	Key     string            `json:"key"`
	Name    string            `json:"name"`
	Group   string            `json:"group,omitempty"`
	State   string            `json:"state"`
	Message string            `json:"msg,omitempty"`
	Reason  string            `json:"reason,omitempty"` // why State is what it is
	Mode    string            `json:"mode,omitempty"`   // "quiet" (never alerts) or "new" (not decided yet)
	Muted   string            `json:"muted,omitempty"`  // state a quiet check would have
	Pending int               `json:"pending,omitempty"`
	Absent  bool              `json:"absent,omitempty"` // removable medium that is not attached
	Since   int64             `json:"since,omitempty"`  // last change of State
	Acked   bool              `json:"acked,omitempty"`
	Facts   map[string]string `json:"facts,omitempty"`
	Values  []Value           `json:"values,omitempty"`
	Events  []EventEntry      `json:"events,omitempty"` // latest events of a rule for system logs
}

// Value is the latest value of a metric.
type Value struct {
	Name     string  `json:"n"`
	Instance string  `json:"i,omitempty"`
	Series   string  `json:"s,omitempty"` // instance of its time series if that is not Instance (checks of websites)
	Unit     string  `json:"u,omitempty"`
	Value    float64 `json:"v"`
	Time     int64   `json:"t"` // when it was measured, 0 = has no history (forecasts)
}

// CentralReport tells the Zentrale which of its thresholds are in use here.
type CentralReport struct {
	Accept bool     `json:"accept"` // set to take them over (settings.central.thresholds)
	Rev    string   `json:"rev"`    // CentralThresholds.Rev in use, "" = none yet
	Local  []string `json:"local"`  // metrics of them that the global thresholds here override
	// Details: set to send Summary.Details when asked (settings.central.details).
	Details bool `json:"details"`
}

// CentralThresholds is the part of the answer to a push that sets the thresholds of the
// Zentrale. An empty list takes them back.
type CentralThresholds struct {
	Rev  string      `json:"rev"`
	List []Threshold `json:"list"`
}

// DeviceSummary is one device in the external API.
type DeviceSummary struct {
	ID          string         `json:"id"`
	Name        string         `json:"name"`
	Type        string         `json:"type"`
	Group       string         `json:"group"`
	Host        string         `json:"host"`
	Enabled     bool           `json:"enabled"`
	Maintenance bool           `json:"maintenance"`
	State       string         `json:"state"`
	Message     string         `json:"message"`
	LastSeen    int64          `json:"last_seen"`
	Checks      map[string]int `json:"checks"` // count per state
	// Latest load in percent, missing without current values; Disk is the fullest one.
	CPU  *float64 `json:"cpu,omitempty"`
	Mem  *float64 `json:"mem,omitempty"`
	Disk *float64 `json:"disk,omitempty"`
}
