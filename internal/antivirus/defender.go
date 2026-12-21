// Package antivirus turns the state of the virus scanners of a Windows server into checks:
// Microsoft Defender Antivirus (protection, signatures, last scans, threats found) and
// Securepoint Antivirus Pro (service, real-time protection, updates). The agent runs the
// scripts with PowerShell and hands their output to the parsers; the demo builds the reports
// directly. The package is platform independent.
package antivirus

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/model"
)

// Check keys, group and the metric of the signature age.
const (
	KeyDefender    = "av:defender"
	KeyThreats     = "av:defender:threats"
	KeySecurepoint = "av:securepoint"
	Group          = "Virenschutz"
	MetricSigAge   = "av.signature_age"
)

// threatsErr marks the error of the threat query in Defender.Errors.
const threatsErr = "Bedrohungen: "

// DefenderScript reads Defender as JSON; where it is not installed (Windows Server without the
// feature, or removed for another virus scanner) it prints {"available":false}. The
// detections are those of the past 30 days with the name and severity of their threat.
const DefenderScript = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if (-not (Get-Service -Name WinDefend -ErrorAction SilentlyContinue) -or -not (Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue)) {
  Write-Output '{"available":false}'; exit 0
}
$epoch = [datetime]'1970-01-01'
$ts = { param($d) if ($d -and $d.Year -gt 1970) { [int64](($d.ToUniversalTime() - $epoch).TotalSeconds) } else { 0 } }
$out = @{ available = $true; errors = @() }
try {
  $s = Get-MpComputerStatus
  $out.read = $true
  $out.mode = "$($s.AMRunningMode)"; $out.service = [bool]$s.AMServiceEnabled; $out.antivirus = [bool]$s.AntivirusEnabled
  $out.realtime = [bool]$s.RealTimeProtectionEnabled; $out.behavior = [bool]$s.BehaviorMonitorEnabled
  $out.tamper = [bool]$s.IsTamperProtected; $out.product = "$($s.AMProductVersion)"; $out.engine = "$($s.AMEngineVersion)"
  $out.signature = "$($s.AntivirusSignatureVersion)"; $out.signature_updated = (& $ts $s.AntivirusSignatureLastUpdated)
  $out.quick_scan = (& $ts $s.QuickScanEndTime); $out.full_scan = (& $ts $s.FullScanEndTime)
} catch { $out.errors += "$($_.Exception.Message)" }
$det = @()
try {
  $since = (Get-Date).AddDays(-30)
  $threats = @{}
  foreach ($t in @(Get-MpThreat)) { $threats["$($t.ThreatID)"] = $t }
  foreach ($d in @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $since })) {
    $t = $threats["$($d.ThreatID)"]
    $det += @{ name = "$($t.ThreatName)"; severity = [int]$t.SeverityID; active = [bool]$t.IsActive; status = [int]$d.ThreatStatusID
      success = [bool]$d.ActionSuccess; time = (& $ts $d.InitialDetectionTime); resources = @($d.Resources | Select-Object -First 3 | ForEach-Object { "$_" }) }
  }
} catch { $out.errors += "` + threatsErr + `$($_.Exception.Message)" }
$out.detections = $det
Write-Output ($out | ConvertTo-Json -Depth 4 -Compress)
`

// Defender is the parsed output of DefenderScript.
type Defender struct {
	Available        bool        `json:"available"`
	Read             bool        `json:"read"` // Get-MpComputerStatus answered
	Errors           []string    `json:"errors"`
	Mode             string      `json:"mode"` // AMRunningMode: Normal, Passive Mode, EDR Block Mode, SxS Passive Mode ("" on old platforms)
	Service          bool        `json:"service"`
	Antivirus        bool        `json:"antivirus"`
	Realtime         bool        `json:"realtime"`
	Behavior         bool        `json:"behavior"`
	Tamper           bool        `json:"tamper"`
	Product          string      `json:"product"`
	Engine           string      `json:"engine"`
	Signature        string      `json:"signature"`
	SignatureUpdated int64       `json:"signature_updated"` // Unix seconds, 0 = never
	QuickScan        int64       `json:"quick_scan"`
	FullScan         int64       `json:"full_scan"`
	Detections       []Detection `json:"detections"`

	Other string `json:"-"` // another virus scanner found on the server (set by the agent), e.g. "Securepoint Antivirus"
}

// Detection is a threat found (Get-MpThreatDetection with its Get-MpThreat).
type Detection struct {
	Name      string   `json:"name"`
	Severity  int      `json:"severity"` // 1 low, 2 moderate, 4 high, 5 severe
	Active    bool     `json:"active"`
	Status    int      `json:"status"` // ThreatStatusID, see statusText
	Success   bool     `json:"success"`
	Time      int64    `json:"time"`
	Resources []string `json:"resources"` // "file:_C:\…" and the like
}

// ParseDefender decodes the output of DefenderScript (single entries come as objects instead of lists).
func ParseDefender(out string) (Defender, error) {
	s := strings.TrimSpace(out)
	if i := strings.IndexByte(s, '{'); i > 0 {
		s = s[i:]
	}
	if i := strings.LastIndexByte(s, '}'); i >= 0 && i < len(s)-1 {
		s = s[:i+1]
	}
	if s == "" {
		return Defender{}, errors.New("keine Ausgabe")
	}
	var raw struct {
		Defender
		Errors     json.RawMessage `json:"errors"`
		Detections json.RawMessage `json:"detections"`
	}
	if err := json.Unmarshal([]byte(s), &raw); err != nil {
		return Defender{}, err
	}
	r := raw.Defender
	if err := listOrOne(raw.Errors, &r.Errors); err != nil {
		return Defender{}, err
	}
	type rawDetection struct {
		Detection
		Resources json.RawMessage `json:"resources"`
	}
	var dets []rawDetection
	if err := listOrOne(raw.Detections, &dets); err != nil {
		return Defender{}, err
	}
	for _, d := range dets {
		x := d.Detection
		if err := listOrOne(d.Resources, &x.Resources); err != nil {
			return Defender{}, err
		}
		r.Detections = append(r.Detections, x)
	}
	return r, nil
}

// listOrOne decodes a JSON list or a single element (ConvertTo-Json unwraps one-element lists).
func listOrOne[T any](b json.RawMessage, out *[]T) error {
	v := strings.TrimSpace(string(b))
	switch {
	case v == "" || v == "null":
		return nil
	case strings.HasPrefix(v, "["):
		return json.Unmarshal(b, out)
	}
	var one T
	if err := json.Unmarshal(b, &one); err != nil {
		return err
	}
	*out = []T{one}
	return nil
}

// DefenderChecks builds the checks of a report. A server without Defender has none.
func DefenderChecks(r Defender, err error, now time.Time) []model.Check {
	if err != nil {
		return []model.Check{{Key: KeyDefender, Name: "Microsoft Defender", Group: Group, State: model.StateUnknown,
			Message: "Microsoft Defender nicht lesbar: " + err.Error()}}
	}
	if !r.Available {
		return nil
	}
	return []model.Check{defenderCheck(r, now), threatsCheck(r, now)}
}

// Passive reports that another virus scanner is in charge: Defender is in passive or EDR block
// mode (it only scans on demand or blocks after an EDR finding), or it is switched off while
// another scanner runs (Windows Server does not switch to passive mode by itself).
func (r Defender) Passive() bool {
	m := strings.ToLower(r.Mode)
	return strings.Contains(m, "passive") || strings.Contains(m, "edr") || (r.Other != "" && (!r.Service || !r.Antivirus || !r.Realtime))
}

func defenderCheck(r Defender, now time.Time) model.Check {
	ch := model.Check{Key: KeyDefender, Name: "Microsoft Defender", Group: Group, State: model.StateOK, Facts: map[string]string{}}
	if !r.Read {
		ch.State, ch.Message = model.StateUnknown, "Microsoft Defender nicht lesbar"
		if len(r.Errors) > 0 {
			ch.Message += ": " + r.Errors[0]
		}
		return ch
	}
	set := func(k, v string) {
		if v != "" {
			ch.Facts[k] = v
		}
	}
	set("Version", r.Product)
	set("Engine", r.Engine)
	set("Signaturen", strings.TrimSpace(r.Signature+" "+dateText(r.SignatureUpdated, now)))
	set("Letzter Schnellscan", agoText(r.QuickScan, now))
	set("Letzter vollständiger Scan", agoText(r.FullScan, now))
	set("Manipulationsschutz", onOff(r.Tamper))
	set("Verhaltensüberwachung", onOff(r.Behavior))
	set("Modus", modeText(r.Mode))

	var msg []string
	switch {
	case r.Passive() && r.Other != "":
		msg = append(msg, "Nicht aktiv – zuständig ist "+r.Other)
	case r.Passive():
		msg = append(msg, "Passiver Modus – ein anderer Virenschutz ist zuständig")
	case !r.Service || !r.Antivirus:
		ch.State = model.StateCrit
		msg = append(msg, "Virenschutz ausgeschaltet")
	case !r.Realtime:
		ch.State = model.StateCrit
		msg = append(msg, "Echtzeitschutz ausgeschaltet")
	default:
		msg = append(msg, "Echtzeitschutz an")
	}
	if r.SignatureUpdated > 0 {
		age := now.Sub(time.Unix(r.SignatureUpdated, 0))
		days := math.Max(0, math.Round(age.Hours()/24*10)/10)
		ch.Metrics = []model.Metric{{Name: MetricSigAge, Value: days, Unit: "d"}}
		msg = append(msg, "Signaturen "+ageText(age))
	} else {
		if ch.State == model.StateOK && !r.Passive() {
			ch.State = model.StateWarn
		}
		msg = append(msg, "noch keine Signaturen")
	}
	if last := max(r.QuickScan, r.FullScan); last > 0 {
		msg = append(msg, "letzter Scan "+agoText(last, now))
	}
	ch.Message = strings.Join(msg, " · ")
	return ch
}

// unresolved are the ThreatStatusIDs of a threat that is still there.
var unresolved = []int{1, 102, 103, 105, 107}

// statusAllowed is the ThreatStatusID of a threat an administrator allowed.
const statusAllowed = 5

// statusText names the ThreatStatusID.
var statusText = map[int]string{1: "erkannt", 2: "bereinigt", 3: "in Quarantäne", 4: "entfernt", 5: "zugelassen", 6: "blockiert",
	102: "Quarantäne fehlgeschlagen", 103: "Entfernen fehlgeschlagen", 104: "Zulassen fehlgeschlagen", 105: "aufgegeben", 107: "Blockieren fehlgeschlagen"}

var severityText = map[int]string{1: "niedrig", 2: "mittel", 4: "hoch", 5: "schwerwiegend"}

// open reports a detection whose threat is still there; one an administrator allowed is not.
func (d Detection) open() bool {
	if d.Status == statusAllowed {
		return false
	}
	return d.Active || slices.Contains(unresolved, d.Status)
}

// threatsCheck: a threat that is still there is critical, one removed in the past 24 hours a
// warning (somebody should know a server had malware), older ones are only listed.
func threatsCheck(r Defender, now time.Time) model.Check {
	ch := model.Check{Key: KeyThreats, Name: "Bedrohungen", Group: Group, State: model.StateOK, Facts: map[string]string{}}
	dets := slices.Clone(r.Detections)
	slices.SortFunc(dets, func(a, b Detection) int { return cmp.Compare(b.Time, a.Time) })
	var open, recent []Detection
	for _, d := range dets {
		switch {
		case d.open():
			open = append(open, d)
		case d.Status != statusAllowed && now.Sub(time.Unix(d.Time, 0)) < 24*time.Hour:
			recent = append(recent, d)
		}
	}
	for i, d := range dets {
		if i == 5 {
			ch.Facts["Weitere"] = strconv.Itoa(len(dets)-5) + " Funde"
			break
		}
		ch.Facts[fmt.Sprintf("Fund %d", i+1)] = detectionText(d, now)
	}
	readErr := ""
	for _, e := range r.Errors {
		if s, ok := strings.CutPrefix(e, threatsErr); ok {
			readErr = s
		}
	}
	switch {
	case len(open) > 0:
		ch.State = model.StateCrit
		ch.Message = fmt.Sprintf("%d %s nicht behoben: %s", len(open), plural(len(open), "Bedrohung", "Bedrohungen"), short(open[0]))
	case len(recent) > 0:
		what := "Bedrohung"
		if len(recent) > 1 {
			what = strconv.Itoa(len(recent)) + " Bedrohungen"
		}
		ch.State = model.StateWarn
		ch.Message = fmt.Sprintf("%s gefunden und %s: %s", what, statusOf(recent[0]), short(recent[0]))
	case readErr != "":
		ch.State, ch.Message = model.StateUnknown, "Funde nicht lesbar: "+readErr
	case len(dets) > 0:
		ch.Message = fmt.Sprintf("%d %s in 30 Tagen, alle behoben", len(dets), plural(len(dets), "Fund", "Funde"))
	default:
		ch.Message = "Keine Bedrohungen in den letzten 30 Tagen"
	}
	return ch
}

func statusOf(d Detection) string {
	if t, ok := statusText[d.Status]; ok {
		return t
	}
	return "behandelt"
}

// short is the threat with the first file it was found in.
func short(d Detection) string {
	s := d.Name
	if s == "" {
		s = "unbekannte Bedrohung"
	}
	if len(d.Resources) > 0 {
		s += " (" + resource(d.Resources[0]) + ")"
	}
	return s
}

// resource drops the type prefix of a resource ("file:_C:\x.exe" → "C:\x.exe").
func resource(s string) string {
	if k, v, ok := strings.Cut(s, ":_"); ok && !strings.ContainsAny(k, `\/`) {
		return v
	}
	return s
}

func detectionText(d Detection, now time.Time) string {
	parts := []string{short(d), statusOf(d)}
	if t, ok := severityText[d.Severity]; ok {
		parts = append(parts, "Schwere "+t)
	}
	if d.Time > 0 {
		parts = append(parts, agoText(d.Time, now))
	}
	return strings.Join(parts, " · ")
}

func modeText(m string) string {
	switch strings.ToLower(m) {
	case "normal":
		return "aktiv"
	case "passive mode", "sxs passive mode":
		return "passiv"
	case "edr block mode":
		return "EDR-Blockiermodus"
	}
	return m
}

func onOff(b bool) string {
	if b {
		return "an"
	}
	return "aus"
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// ageText says how old something is ("1 Tag alt", "5 Std. alt").
func ageText(d time.Duration) string {
	switch {
	case d >= 48*time.Hour:
		return strconv.Itoa(int(d.Hours()/24)) + " Tage alt"
	case d >= 24*time.Hour:
		return "1 Tag alt"
	case d >= time.Hour:
		return strconv.Itoa(int(d.Hours())) + " Std. alt"
	}
	return "aktuell"
}

// agoText is "vor …" for a Unix time, "" for none.
func agoText(ts int64, now time.Time) string {
	if ts <= 0 {
		return ""
	}
	d := now.Sub(time.Unix(ts, 0))
	switch {
	case d >= 48*time.Hour:
		return "vor " + strconv.Itoa(int(d.Hours()/24)) + " Tagen"
	case d >= 24*time.Hour:
		return "vor 1 Tag"
	case d >= time.Hour:
		return "vor " + strconv.Itoa(int(d.Hours())) + " Std."
	}
	return "vor " + strconv.Itoa(max(1, int(d.Minutes()))) + " Min."
}

// dateText is "vom 20.12.2026 14:05" in the time zone of now.
func dateText(ts int64, now time.Time) string {
	if ts <= 0 {
		return ""
	}
	return "vom " + time.Unix(ts, 0).In(now.Location()).Format("02.01.2006 15:04")
}
