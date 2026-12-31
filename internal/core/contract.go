// Package core is the monitoring engine: device registry, scheduler, threshold evaluation
// with hysteresis, alerts and notifications, agent ingestion, metric rollup/retention,
// the summary for the external API and the push to a central instance.
//
// This file is the contract between core and internal/api: the exported types below are
// fixed. The methods live in the other files of this package (core.go, devices.go,
// eval.go, status.go, scheduler.go, agents.go, views.go, central.go).
package core

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"time"

	"pk95monitoring/internal/agentdist"
	"pk95monitoring/internal/collect/m365"
	"pk95monitoring/internal/collect/nut"
	"pk95monitoring/internal/collect/opnsense"
	"pk95monitoring/internal/collect/pbs"
	"pk95monitoring/internal/collect/proxmox"
	"pk95monitoring/internal/collect/redfish"
	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/collect/unifi"
	"pk95monitoring/internal/collect/veeam"
	"pk95monitoring/internal/graph"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netscan"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

// Errors returned to the API.
var (
	ErrBadEnrollKey = errors.New("Registrierungsschlüssel ungültig")
	ErrUnauthorized = errors.New("Agent-Token ungültig")
)

// Options configure the engine (from the environment, see DESIGN.md).
type Options struct {
	Version   string
	DataDir   string
	AgentDir  string // directory with the agent binaries
	PublicURL string // PK95MON_PUBLIC_URL (overrides the setting when not empty)
	Instance  string // PK95MON_INSTANCE (overrides the setting when not empty)
	Demo      bool   // simulated devices
	Public    bool   // public demo (PK95_DEMO): read-only, nothing leaves the server
}

// GeneralSettings are the "Allgemein" settings.
type GeneralSettings struct {
	Instance         string `json:"instance"`
	PublicURL        string `json:"public_url"`
	RetentionRawDays int    `json:"retention_raw_days"` // default store.DefaultRawDays
	Retention5mDays  int    `json:"retention_5m_days"`  // default store.DefaultFiveDays
	Retention1hDays  int    `json:"retention_1h_days"`  // default store.DefaultHourDays
	// RetentionEventDays and RetentionAlertDays keep the events and the ended alerts.
	RetentionEventDays int `json:"retention_event_days"` // default store.DefaultEventDays
	RetentionAlertDays int `json:"retention_alert_days"` // default store.DefaultAlertDays
	RenotifyHours      int `json:"renotify_hours"`       // 0 = never
	// NotifyDelayMin holds back the notification of a new alert for that many minutes: an
	// alert that ends before is shown (dashboard, alerts, events) but never notified. 0 = at once.
	NotifyDelayMin int `json:"notify_delay_min"`
}

// CentralSettings configure the push of the summary to a central instance.
type CentralSettings struct {
	Enabled  bool   `json:"enabled"`
	URL      string `json:"url"`
	Token    string `json:"token,omitempty"`
	Interval int    `json:"interval"` // minutes, default 5
	// Thresholds: use the thresholds the central instance hands over with its answer (default
	// true). They come after all thresholds set here and before the built-in defaults.
	Thresholds bool `json:"thresholds"`
	// Details: send all checks with their values when the central instance asks for them (default
	// true), so that they can be seen there without access to this installation.
	Details bool `json:"details"`
}

// AgentSettings configure agent distribution.
type AgentSettings struct {
	AutoUpdate bool `json:"auto_update"` // default true
	// WindowsServices and LinuxServices are monitored on every agent of that OS where present:
	// names or patterns ("veeam*"), each matching service that runs or starts automatically.
	WindowsServices []string `json:"windows_services"`
	LinuxServices   []string `json:"linux_services"`
	// EventRules are the changed built-in and the own central Windows event rules (see
	// eventrules.Merge); EventIgnore the exceptions for all Windows agents.
	EventRules  []model.EventRule   `json:"event_rules"`
	EventIgnore []model.EventIgnore `json:"event_ignore"`
}

// UpdateSettings choose whose operating system updates are monitored (all by default), e.g.
// none where a patch management takes care of them.
type UpdateSettings struct {
	Windows bool `json:"windows"` // agents on Windows
	Linux   bool `json:"linux"`   // agents on Linux
	Proxmox bool `json:"proxmox"` // Proxmox nodes over the API
}

// watches reports whether the check key of a device of type typ (os: of its agent) is wanted;
// only update checks of the operating system can be switched off here, not firmware.
func (u UpdateSettings) watches(typ, os, key string) bool {
	switch {
	case !model.UpdateCheck(key):
	case typ == model.TypeProxmox:
		return u.Proxmox
	case typ == model.TypeAgent && os == "windows":
		return u.Windows
	case typ == model.TypeAgent && os == "linux":
		return u.Linux
	}
	return true
}

// centralServices returns the central service list for an agent OS.
func (a AgentSettings) centralServices(os string) []string {
	switch os {
	case "windows":
		return a.WindowsServices
	case "linux":
		return a.LinuxServices
	}
	return nil
}

// ThresholdProfile is a named set of thresholds. Order of evaluation: device with instance >
// device > profile with instance > profile > global with instance > global > default.
type ThresholdProfile struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Thresholds []model.Threshold `json:"thresholds"`
}

// Profile returns the profile with the given ID.
func (s Settings) Profile(id string) (ThresholdProfile, bool) {
	for _, p := range s.Profiles {
		if id != "" && p.ID == id {
			return p, true
		}
	}
	return ThresholdProfile{}, false
}

// SharedThresholds are the threshold lists that apply to d after its own ones: its profile
// (if any), the global thresholds and those of the central instance.
func (s Settings) SharedThresholds(d model.Device) [][]model.Threshold {
	if p, ok := s.Profile(d.ThresholdProfile); ok {
		return [][]model.Threshold{p.Thresholds, s.Thresholds, s.fromCentral}
	}
	return [][]model.Threshold{s.Thresholds, s.fromCentral}
}

// CentralThresholds are the thresholds of the central instance in use, nil without any.
func (s Settings) CentralThresholds() []model.Threshold { return s.fromCentral }

// Settings are all persisted settings. Secrets (notify passwords/tokens, central token) are
// returned in full by Settings(); the API redacts them.
type Settings struct {
	General    GeneralSettings   `json:"general"`
	Notify     notify.Settings   `json:"notify"`
	Thresholds []model.Threshold `json:"thresholds"` // global overrides of model.DefaultThresholds
	// Profiles are named threshold sets ("Server", "Clients") for the devices assigned to them
	// (Device.ThresholdProfile).
	Profiles []ThresholdProfile `json:"threshold_profiles"`
	Central  CentralSettings    `json:"central"`
	// Heartbeat calls an outside service, which notices when the monitoring itself is down.
	Heartbeat HeartbeatSettings `json:"heartbeat"`
	// Location says where the monitoring runs, for the network map.
	Location LocationSettings `json:"location"`
	Report   ReportSettings   `json:"report"`
	Agent    AgentSettings    `json:"agent"`
	Updates  UpdateSettings   `json:"updates"`
	Sessions SessionSettings  `json:"sessions"`
	AI       AISettings       `json:"ai"`

	fromCentral []model.Threshold // set by Core.Settings, never saved with the settings
}

// Counts per device state.
type Counts struct {
	OK          int `json:"ok"`
	Warn        int `json:"warn"`
	Crit        int `json:"crit"`
	Unknown     int `json:"unknown"`
	Maintenance int `json:"maintenance"`
	Disabled    int `json:"disabled"`
}

// CheckCounts counts the checks of a device per state.
type CheckCounts struct {
	OK      int `json:"ok"`
	Warn    int `json:"warn"`
	Crit    int `json:"crit"`
	Unknown int `json:"unknown"`
	Acked   int `json:"acked,omitempty"` // acknowledged problems (counted as OK)
	Info    int `json:"info,omitempty"`  // with a mere information (counted as OK)
}

// DeviceRow is one device in lists (overview, devices, agents). See DESIGN.md.
type DeviceRow struct {
	ID               string      `json:"id"`
	Name             string      `json:"name"`
	Type             string      `json:"type"`
	Icon             string      `json:"icon"` // its symbol, chosen or worked out (icon.go)
	Host             string      `json:"host"`
	Group            string      `json:"group"`
	Enabled          bool        `json:"enabled"`
	NoAlerts         bool        `json:"no_alerts"`
	MaintenanceUntil int64       `json:"maintenance_until"`
	State            string      `json:"state"`
	Message          string      `json:"message"`
	Since            int64       `json:"since"`
	LastPoll         int64       `json:"last_poll"`
	OS               string      `json:"os"`
	Platform         string      `json:"platform"`
	AgentVersion     string      `json:"agent_version"`
	Checks           CheckCounts `json:"checks"`
	CPU              *float64    `json:"cpu"`
	Mem              *float64    `json:"mem"`
	Disk             *float64    `json:"disk"`
	// ParentID and ParentName are set for an agent attached to another device (only in
	// lists that show attached agents, e.g. the Agents page).
	ParentID   string `json:"parent_id,omitempty"`
	ParentName string `json:"parent_name,omitempty"`
	// Attached is the number of agents attached to the device; State, Message and Checks
	// then include them. AttachedTypes are their device types (each once, in node order),
	// for "API + Agent".
	Attached      int      `json:"attached"`
	AttachedTypes []string `json:"attached_types,omitempty"`
}

// Suggestion is a device an unattached agent probably belongs to (Core.Suggest).
type Suggestion struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	Node string `json:"node"` // Proxmox node matching the agent's host name, else ""
}

// Overview is the dashboard.
type Overview struct {
	Counts   Counts        `json:"counts"`
	Totals   Totals        `json:"totals"`
	Offline  []DashCheck   `json:"offline"`  // unreachable devices (not in maintenance)
	Problems []DashCheck   `json:"problems"` // checks with warn or crit
	Infos    []DashCheck   `json:"infos"`    // checks with info: updates to install
	Devices  []DeviceRow   `json:"devices"`
	Alerts   []model.Alert `json:"alerts"`
	Events   []store.Event `json:"events"` // the last 10
	Recent   []store.Event `json:"recent"` // the last 12 hours (at most 300)
	Groups   []string      `json:"groups"`
	Outlook  Outlook       `json:"outlook"`
	// NotifyFailed: channels that cannot deliver at the moment, usually empty.
	NotifyFailed []NotifyFailure `json:"notify_failed"`
	// MailKeyEnds: the day the key for Microsoft 365 ends that mails are sent with, when it is soon ("" = it is not).
	MailKeyEnds string `json:"mail_key_ends,omitempty"`
}

// Core is the engine. Fields are set by New; collectors may be replaced (demo, tests)
// before Run is called.
type Core struct {
	St       *store.Store
	Opt      Options
	Started  int64
	Agents   *agentdist.Catalog
	Proxmox  *proxmox.Collector
	SNMP     *snmp.Collector
	NUT      *nut.Collector
	Veeam    *veeam.Collector
	PBS      *pbs.Collector
	Redfish  *redfish.Collector
	M365     *m365.Collector
	UniFi    *unifi.Collector
	OPNsense *opnsense.Collector

	// Graph sends mails over Microsoft 365; tests and the demo lead it to a simulation.
	Graph *graph.Client
	// Notify delivers a notification (default notify.Sender.Send); tests replace it.
	Notify func(ctx context.Context, s notify.Settings, m notify.Message) error
	// Mail sends a mail to the given addresses (default notify.Sender.SendMail, the monthly report); tests replace it.
	Mail func(ctx context.Context, s notify.Settings, m notify.Message, to []string) error
	// Now is the clock (default time.Now); tests replace it before use.
	Now func() time.Time
	// Scanner runs a network scan (default netscan.Scan); the demo and tests replace it.
	Scanner func(ctx context.Context, o netscan.Options) []netscan.Host

	graphMu      sync.Mutex   // guards graphWait
	graphWait    *graphSignIn // who is about to sign in at Microsoft
	graphTokenMu sync.Mutex   // guards the long token in the store

	smu      sync.RWMutex // guards settings and enrollKey; may be taken while holding mu
	settings Settings
	enroll   string

	mu        sync.Mutex // guards devices, rt, open, windows and winActive
	devices   map[string]model.Device
	mapLayout MapLayout     // guarded by mu
	rollout   *agentRollout // loaded with the first use (loadRollout)
	rt        map[string]*devState
	open      map[string]*openAlert // by alertKey(device, check)
	windows   map[string]MaintWindow
	upd       updateRuntime         // server update check
	bak       serverBackupState     // backups of the server (serverbackup.go)
	nrules    map[string]NotifyRule // notification rules
	digests   map[string]int64      // rule ID → end of the last summarised quiet time
	// winActive is the start of the running occurrence per window (for the begin/end events).
	winActive map[string]int64
	// growth is the storage growth in percentage points per day by forecastKey (forecast.go).
	growth    map[string]float64
	fcNext    time.Time   // next forecast run (Run goroutine only)
	fcRunning atomic.Bool // a forecast run is in progress
	anNext    time.Time   // next search for anomalies (Run goroutine only)
	anRunning atomic.Bool // a search for anomalies is in progress
	ai        aiState     // the AI add-on (ai.go)

	spMu    sync.Mutex            // guards status and spCache; never held together with mu
	status  []StatusPage          // statuspage.go; replaced, never changed in place
	spCache map[string]statusView // last public view by page ID

	scanMu     sync.Mutex // guards the scan fields; never held together with mu
	scanRun    scanRun
	scanLast   scanResult
	scanIgnore []string
	scanNames  map[string]string // device host name → IPv4, resolved at the last scan
	scanCancel context.CancelFunc

	// pmu serializes the store writes of device data that happen outside mu (statuses,
	// metrics, LastSeen) against DeleteDevice, so a deleted device leaves nothing behind.
	// Never acquired while holding mu.
	pmu sync.Mutex

	wake         chan struct{}
	tm           timings
	nmu          sync.Mutex
	notifyFail   map[string]NotifyFailure // by channel: the last message failed (guarded by nmu)
	notifyWG     sync.WaitGroup
	omu          sync.Mutex          // guards outbox; may be taken while holding mu
	outbox       map[string]*outItem // messages not delivered yet (outbox.go)
	dbFail       storeHealth         // whether the database can be written (storehealth.go)
	unclosed     map[int64]int64     // ended alerts the database does not know as ended: ID → time (guarded by mu)
	reportBusy   atomic.Bool         // the monthly report is being sent
	centralFail  atomic.Bool
	centralBad   atomic.Value      // string: revision of the last unusable thresholds of the central instance
	centralThr   centralThresholds // guarded by smu
	centralAsks  atomic.Value      // string: address of the central instance that asked for details
	centralNext  time.Time         // next central push (Run goroutine only)
	centralReset atomic.Bool       // central settings changed: push at the next tick
	beat         heartbeat         // guarded by nmu
	beatNext     time.Time         // next heartbeat (Run goroutine only)
	beatReset    atomic.Bool       // settings changed or the last call failed: send at the next tick
	scheduleAt   atomic.Int64      // last round of the scheduler (heartbeat)
	runStart     atomic.Int64
	silenceTick  atomic.Int64 // time of the last silence check (detects a suspended/paused server)
	running      sync.WaitGroup
}
