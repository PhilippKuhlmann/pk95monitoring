package antivirus

import (
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"strings"
	"time"

	"pk95monitoring/internal/model"
)

// SecurepointName is how Securepoint Antivirus Pro is named in checks and in the Defender check.
const SecurepointName = "Securepoint Antivirus"

// SecurepointScript reads Securepoint Antivirus Pro (IKARUS engine) as JSON; without its service
// GuardX it prints {"available":false}. Real-time protection is "livescanstatus" in
// conf\guardx.conf; the updater writes event 257 to the application log every 20 minutes, event
// 261 with the installed versions after a new virus database and event 272 with the state of
// the infection list.
const SecurepointScript = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$svc = Get-Service -Name GuardX -ErrorAction SilentlyContinue
if (-not $svc) { Write-Output '{"available":false}'; exit 0 }
$epoch = [datetime]'1970-01-01'
$ts = { param($d) if ($d -and $d.Year -gt 1970) { [int64](($d.ToUniversalTime() - $epoch).TotalSeconds) } else { 0 } }
$out = @{ available = $true; errors = @(); service = "$($svc.Status)"; start = "$($svc.StartType)" }
try {
  $u = Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*, HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\* -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like 'Securepoint Antivirus*' } | Select-Object -First 1
  if ($u) { $out.product = "$($u.DisplayName)"; $out.version = "$($u.DisplayVersion)" }
  $path = "$((Get-CimInstance Win32_Service -Filter "Name='GuardX'").PathName)".Trim('"', ' ')
  $dir = Split-Path (Split-Path $path)
  $conf = Get-Content -LiteralPath (Join-Path $dir 'conf\guardx.conf') -Raw
  if ($conf -match '(?m)^\s*livescanstatus\s+(\S+)') { $out.realtime = $matches[1] }
  $vdb = Get-Item -LiteralPath (Join-Path $dir 'ikarust3\t3sigs.vdb')
  $out.vdb_time = (& $ts $vdb.LastWriteTime)
} catch { $out.errors += "$($_.Exception.Message)" }
$ev = @(Get-WinEvent -FilterHashtable @{ ProviderName = 'Securepoint Antivirus Pro'; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 1000 -ErrorAction SilentlyContinue)
$pick = { param($id) $e = $ev | Where-Object Id -eq $id | Select-Object -First 1; if ($e) { @{ time = (& $ts $e.TimeCreated); message = "$($e.Message)" } } }
$out.update = (& $pick 257); $out.versions = (& $pick 261); $out.infections = (& $pick 272)
Write-Output ($out | ConvertTo-Json -Depth 4 -Compress)
`

// Securepoint is the parsed output of SecurepointScript.
type Securepoint struct {
	Available  bool     `json:"available"`
	Errors     []string `json:"errors"`
	Service    string   `json:"service"` // status of GuardX: Running, Stopped …
	Start      string   `json:"start"`   // Automatic, Manual, Disabled
	Product    string   `json:"product"`
	Version    string   `json:"version"`
	Realtime   string   `json:"realtime"`   // livescanstatus in guardx.conf: yes, no, "" = not read
	VDBTime    int64    `json:"vdb_time"`   // last change of the virus database file
	Update     *SPEvent `json:"update"`     // newest "Update completed" (257)
	Versions   *SPEvent `json:"versions"`   // newest "Installed versions" (261)
	Infections *SPEvent `json:"infections"` // newest state of the infection list (272)
}

// SPEvent is an entry of Securepoint in the application log.
type SPEvent struct {
	Time    int64  `json:"time"`
	Message string `json:"message"`
}

// ParseSecurepoint decodes the output of SecurepointScript.
func ParseSecurepoint(out string) (Securepoint, error) {
	s := strings.TrimSpace(out)
	if i := strings.IndexByte(s, '{'); i > 0 {
		s = s[i:]
	}
	if i := strings.LastIndexByte(s, '}'); i >= 0 && i < len(s)-1 {
		s = s[:i+1]
	}
	if s == "" {
		return Securepoint{}, errors.New("keine Ausgabe")
	}
	var raw struct {
		Securepoint
		Errors json.RawMessage `json:"errors"`
	}
	if err := json.Unmarshal([]byte(s), &raw); err != nil {
		return Securepoint{}, err
	}
	r := raw.Securepoint
	if err := listOrOne(raw.Errors, &r.Errors); err != nil {
		return Securepoint{}, err
	}
	return r, nil
}

var (
	spVDB    = regexp.MustCompile(`Virus database:\s*(\d+)\s*(?:\(([^)]*)\))?`)
	spEngine = regexp.MustCompile(`Scan engine:\s*(\S+)`)
	spUpdate = regexp.MustCompile(`Update completed:\s*\(\d+\)\s*([^)]*)`)
)

// SecurepointChecks builds the check of a report. A server without Securepoint has none.
func SecurepointChecks(r Securepoint, err error, now time.Time) []model.Check {
	if err != nil {
		return []model.Check{{Key: KeySecurepoint, Name: SecurepointName, Group: Group, State: model.StateUnknown,
			Message: SecurepointName + " nicht lesbar: " + err.Error()}}
	}
	if !r.Available {
		return nil
	}
	return []model.Check{securepointCheck(r, now)}
}

func securepointCheck(r Securepoint, now time.Time) model.Check {
	ch := model.Check{Key: KeySecurepoint, Name: SecurepointName, Group: Group, State: model.StateOK, Facts: map[string]string{}}
	set := func(k, v string) {
		if v != "" {
			ch.Facts[k] = v
		}
	}
	set("Version", r.Version)
	set("Dienst GuardX", strings.TrimSuffix(r.Service+" ("+r.Start+")", " ()"))
	if r.Versions != nil {
		if m := spVDB.FindStringSubmatch(r.Versions.Message); m != nil {
			vdb := m[1]
			if m[2] != "" {
				vdb += " vom " + m[2]
			}
			set("Virendatenbank", vdb)
		}
		if m := spEngine.FindStringSubmatch(r.Versions.Message); m != nil {
			set("Engine", "IKARUS "+m[1])
		}
	}
	if r.Update != nil {
		what := ""
		if m := spUpdate.FindStringSubmatch(r.Update.Message); m != nil {
			what = strings.TrimSuffix(strings.TrimSpace(m[1]), ".")
		}
		set("Letzte Aktualisierung", strings.Trim(agoText(r.Update.Time, now)+" · "+what, " ·"))
	}
	if r.Infections != nil {
		if strings.Contains(strings.ToLower(r.Infections.Message), "no infection") {
			set("Infektionsliste", "leer")
		} else {
			set("Infektionsliste", strings.TrimSpace(r.Infections.Message))
		}
	}
	switch r.Realtime {
	case "yes":
		set("Echtzeitschutz", "an")
	case "no":
		set("Echtzeitschutz", "aus")
	}
	if len(r.Errors) > 0 {
		set("Fehler", strings.Join(r.Errors, "; "))
	}

	var msg []string
	switch {
	case r.Service != "Running":
		ch.State = model.StateCrit
		msg = append(msg, "Dienst GuardX läuft nicht ("+r.Service+")")
	case r.Realtime == "no":
		ch.State = model.StateCrit
		msg = append(msg, "Echtzeitschutz ausgeschaltet")
	case r.Realtime == "yes":
		msg = append(msg, "Echtzeitschutz an")
	default:
		msg = append(msg, "Dienst läuft")
	}
	// the virus database is current as of the last update run, even when that found nothing new
	last := r.VDBTime
	if r.Update != nil {
		last = max(last, r.Update.Time)
	}
	if last > 0 {
		age := now.Sub(time.Unix(last, 0))
		ch.Metrics = []model.Metric{{Name: MetricSigAge, Value: math.Max(0, math.Round(age.Hours()/24*10)/10), Unit: "d"}}
		msg = append(msg, "Signaturen "+ageText(age))
	} else {
		if ch.State == model.StateOK {
			ch.State = model.StateWarn
		}
		msg = append(msg, "keine Aktualisierung gefunden")
	}
	ch.Message = strings.Join(msg, " · ")
	return ch
}
