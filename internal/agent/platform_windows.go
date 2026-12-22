package agent

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"

	"pk95monitoring/internal/addc"
	"pk95monitoring/internal/antivirus"
	"pk95monitoring/internal/eventrules"
	"pk95monitoring/internal/hyperv"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/mssql"
	"pk95monitoring/internal/smart"
)

// platformState holds the Windows caches. Update search and event log query run in the
// background so a slow search never delays a report.
type platformState struct {
	updates *periodic[updateCount]
	events  *periodic[map[string]eventrules.Result]
	hyperv  *periodic[hyperv.Report]
	ad      *periodic[addc.Report]
	sql     *periodic[mssql.Report]
	av      *periodic[antivirus.Defender]
	spav    *periodic[antivirus.Securepoint]
	smart   *periodic[map[smart.Device]knownDisk]
	disks   map[smart.Device]knownDisk // only used by querySMART

	hvRole, adRole, sqlRole, avRole, spRole roleProbe
	hvLast, adLast, sqlLast, avLast, spLast lastChecks

	evMu      sync.Mutex
	evQueries []eventrules.Query
	evKey     string // JSON of evQueries
}

func platformMachineID() string {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Cryptography`, registry.QUERY_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, err := k.GetStringValue("MachineGuid")
	if err != nil {
		return ""
	}
	return v
}

// probeSlots is how many probes (each one a PowerShell) run at the same time.
const probeSlots = 3

// updatesCheck is the state of the last Windows Update search (every 6 hours).
func (c *Collector) updatesCheck(ctx context.Context) model.Check {
	u, err, have := c.plat.updates.Get(ctx, c.WaitSlow)
	switch {
	case have:
		return buildUpdatesCheck(u, err, rebootPending())
	case rebootPending():
		return model.Check{Key: "updates", Name: "Updates", Group: groupUpdates, State: model.StateWarn,
			Message: "Neustart erforderlich – Updatesuche läuft"}
	}
	return model.Check{Key: "updates", Name: "Updates", Group: groupUpdates, State: model.StateUnknown, Message: "Updatesuche läuft"}
}

func (c *Collector) platformChecks(ctx context.Context, cfg Config, h HostInfo) []model.Check {
	if c.plat.updates == nil {
		slots := make(chan struct{}, probeSlots)
		c.plat.updates = newPeriodic(6*time.Hour, 30*time.Minute, 10*time.Minute, windowsUpdates).limited(slots)
		c.plat.events = newPeriodic(5*time.Minute, 2*time.Minute, 3*time.Minute, c.plat.queryEvents).limited(slots)
		c.plat.hyperv = newPeriodic(2*time.Minute, 2*time.Minute, 90*time.Second, c.plat.queryHyperV).limited(slots)
		c.plat.ad = newPeriodic(5*time.Minute, 2*time.Minute, 2*time.Minute, c.plat.queryAD).limited(slots)
		c.plat.sql = newPeriodic(5*time.Minute, 2*time.Minute, 3*time.Minute, c.plat.querySQL).limited(slots)
		c.plat.av = newPeriodic(15*time.Minute, 5*time.Minute, 2*time.Minute, c.plat.queryDefender).limited(slots)
		c.plat.spav = newPeriodic(15*time.Minute, 5*time.Minute, 2*time.Minute, c.plat.querySecurepoint).limited(slots)
		c.plat.smart = newPeriodic(30*time.Minute, 5*time.Minute, 5*time.Minute, c.plat.querySMART).limited(slots)
	}
	roles := c.roleChecks(ctx) // before the updates and events, which must not take their slots
	services, err := serviceChecks(cfg, h.Uptime)
	out := c.services.update(services, err)
	if !cfg.SkipUpdates {
		out = append(out, c.updatesCheck(ctx))
	}
	if len(cfg.EventRules) > 0 {
		c.plat.setQueries(eventrules.Queries(cfg.EventRules, cfg.EventIgnore))
		// before the first query finished every rule is reported unknown (keeps open alerts)
		res, err, _ := c.plat.events.Get(ctx, c.WaitSlow)
		if err != nil {
			res = map[string]eventrules.Result{}
			for _, r := range cfg.EventRules {
				res[r.ID] = eventrules.Result{Err: err.Error()}
			}
		}
		res = dropSelfRestarts(res, cfg.SelfRestarts)
		out = append(out, eventrules.Evaluate(cfg.EventRules, cfg.EventIgnore, res, time.Now())...)
	}
	return append(out, roles...)
}

// roleChecks reports Hyper-V, AD, SQL Server, antivirus and the disks. The first results are
// waited for: without them an agent restart would drop their checks for one report and close
// their alerts. All probes start at once, so this takes as long as the slowest ones. Later
// reports use the cache.
func (c *Collector) roleChecks(ctx context.Context) []model.Check {
	p := &c.plat
	startAll(p.hyperv, p.ad, p.sql, p.spav, p.av, p.smart)
	now := time.Now()
	var out []model.Check
	if hv, err, ok := firstResult(ctx, p.hyperv); ok {
		out = append(out, p.hvLast.update(hyperv.Checks(hv, err, now), err)...)
	}
	if ad, err, ok := firstResult(ctx, p.ad); ok {
		out = append(out, p.adLast.update(addc.Checks(ad, err, now), err, ad.Unread()...)...)
	}
	if sq, err, ok := firstResult(ctx, p.sql); ok {
		out = append(out, p.sqlLast.update(mssql.Checks(sq, err, now), err, sq.Unread()...)...)
	}
	// Defender switched off is fine while Securepoint Antivirus protects the server; when it
	// cannot be read, sp is the last known state
	other := ""
	if sp, err, ok := firstResult(ctx, p.spav); ok {
		out = append(out, p.spLast.update(antivirus.SecurepointChecks(sp, err, now), err)...)
		if sp.Available {
			other = antivirus.SecurepointName
		}
	}
	if av, err, ok := firstResult(ctx, p.av); ok {
		av.Other = other
		out = append(out, p.avLast.update(antivirus.DefenderChecks(av, err, now), err)...)
	}
	return append(out, c.smartChecks(ctx)...)
}

// roleRecheck is how long a server without a role (Hyper-V, domain controller) is not asked
// again, so ordinary servers do not start PowerShell every few minutes.
const roleRecheck = 6 * time.Hour

// roleProbe remembers when a server role was found missing.
type roleProbe struct {
	mu     sync.Mutex
	absent time.Time
}

func (r *roleProbe) skip() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return !r.absent.IsZero() && time.Since(r.absent) < roleRecheck
}

func (r *roleProbe) set(available bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if available {
		r.absent = time.Time{}
	} else {
		r.absent = time.Now()
	}
}

// queryHyperV lists the VMs of the host (hyperv.Script).
func (p *platformState) queryHyperV(ctx context.Context) (hyperv.Report, error) {
	if p.hvRole.skip() {
		return hyperv.Report{}, nil
	}
	out, err := powershell(ctx, hyperv.Script)
	if err != nil {
		return hyperv.Report{}, err
	}
	r, err := hyperv.Parse(out)
	if err != nil {
		return hyperv.Report{}, fmt.Errorf("unerwartete Ausgabe %q", truncate(out, 100))
	}
	p.hvRole.set(r.Available)
	return r, nil
}

// querySQL reads the SQL Server instances (mssql.Script).
func (p *platformState) querySQL(ctx context.Context) (mssql.Report, error) {
	if p.sqlRole.skip() {
		return mssql.Report{}, nil
	}
	out, err := powershell(ctx, mssql.Script)
	if err != nil {
		return mssql.Report{}, err
	}
	r, err := mssql.Parse(out)
	if err != nil {
		return mssql.Report{}, fmt.Errorf("unerwartete Ausgabe %q", truncate(out, 100))
	}
	p.sqlRole.set(r.Available)
	return r, nil
}

// queryAD reads the state of the domain controller (addc.Script).
func (p *platformState) queryAD(ctx context.Context) (addc.Report, error) {
	if p.adRole.skip() {
		return addc.Report{}, nil
	}
	out, err := powershell(ctx, addc.Script)
	if err != nil {
		return addc.Report{}, err
	}
	r, err := addc.Parse(out)
	if err != nil {
		return addc.Report{}, fmt.Errorf("unerwartete Ausgabe %q", truncate(out, 100))
	}
	p.adRole.set(r.Available)
	return r, nil
}

// queryDefender reads Microsoft Defender Antivirus (antivirus.DefenderScript).
func (p *platformState) queryDefender(ctx context.Context) (antivirus.Defender, error) {
	if p.avRole.skip() {
		return antivirus.Defender{}, nil
	}
	out, err := powershell(ctx, antivirus.DefenderScript)
	if err != nil {
		return antivirus.Defender{}, err
	}
	r, err := antivirus.ParseDefender(out)
	if err != nil {
		return antivirus.Defender{}, fmt.Errorf("unerwartete Ausgabe %q", truncate(out, 100))
	}
	p.avRole.set(r.Available)
	return r, nil
}

// querySecurepoint reads Securepoint Antivirus Pro (antivirus.SecurepointScript).
func (p *platformState) querySecurepoint(ctx context.Context) (antivirus.Securepoint, error) {
	if p.spRole.skip() {
		return antivirus.Securepoint{}, nil
	}
	out, err := powershell(ctx, antivirus.SecurepointScript)
	if err != nil {
		return antivirus.Securepoint{}, err
	}
	r, err := antivirus.ParseSecurepoint(out)
	if err != nil {
		return antivirus.Securepoint{}, fmt.Errorf("unerwartete Ausgabe %q", truncate(out, 100))
	}
	p.spRole.set(r.Available)
	return r, nil
}

// powershell runs a script hidden (no console window) and returns its standard output. The
// program is started by its full path: the agent runs as LocalSystem and must not pick up a
// powershell.exe from a folder in PATH.
func powershell(ctx context.Context, script string) (string, error) {
	sys, err := windows.GetSystemDirectory()
	if err != nil {
		return "", fmt.Errorf("Systemverzeichnis: %w", err)
	}
	cmd := exec.CommandContext(ctx, powershellPath(sys), "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
		"-EncodedCommand", encodePS(script))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	stdout, stderr, err := runCapped(cmd, maxCommandOutput)
	switch {
	case err != nil && ctx.Err() != nil:
		err = fmt.Errorf("Zeitüberschreitung (%w)", err)
	case err != nil && strings.TrimSpace(stderr) != "":
		err = fmt.Errorf("%w: %s", err, truncate(stderr, 300))
	}
	return stdout, err
}

// psUpdateSearch queries Windows Update over COM (the same API the settings app uses): the
// pending updates and, from the update history, the last successful installation and the
// updates whose last attempt in the past 30 days failed. Definition updates (Defender)
// install several times a day and are left out of the history.
const psUpdateSearch = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$session = New-Object -ComObject Microsoft.Update.Session
$searcher = $session.CreateUpdateSearcher()
$result = $searcher.Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
$pending = 0; $security = 0; $titles = @()
foreach ($u in $result.Updates) {
  $pending++
  if ($u.MsrcSeverity -eq 'Critical' -or $u.MsrcSeverity -eq 'Important') { $security++ }
  if ($titles.Count -lt 10) { $titles += [string]$u.Title }
}
$lastInstall = 0; $failed = 0
try {
  $epoch = [datetime]'1970-01-01'
  $since = (Get-Date).ToUniversalTime().AddDays(-30)
  $defs = 'e0789628-ce08-4437-be74-2495b842f43b'
  $seen = @{}
  $n = $searcher.GetTotalHistoryCount()
  if ($n -gt 0) {
    foreach ($e in $searcher.QueryHistory(0, [Math]::Min($n, 300))) {
      if ($e.Operation -ne 1) { continue }
      $isDef = "$($e.Title)" -match 'KB2267602|Security Intelligence|Definition'
      try { foreach ($c in $e.Categories) { if ($c.CategoryID -eq $defs) { $isDef = $true } } } catch {}
      if ($isDef) { continue }
      if (($e.ResultCode -eq 2 -or $e.ResultCode -eq 3) -and $lastInstall -eq 0) { $lastInstall = [int64]($e.Date - $epoch).TotalSeconds }
      $id = "$($e.UpdateIdentity.UpdateID)"
      if (-not $seen.ContainsKey($id)) {
        $seen[$id] = $true
        if ($e.ResultCode -eq 4 -and $e.Date -ge $since) { $failed++ }
      }
    }
  }
} catch {}
Write-Output (@{ pending = $pending; security = $security; titles = $titles; last_install = $lastInstall; failed = $failed } | ConvertTo-Json -Compress)
`

func windowsUpdates(ctx context.Context) (updateCount, error) {
	out, err := powershell(ctx, psUpdateSearch)
	if err != nil {
		return updateCount{}, fmt.Errorf("Windows Update: %w", err)
	}
	var c updateCount
	if err := parsePSJSON(out, &c); err != nil {
		return updateCount{}, fmt.Errorf("Windows Update: unerwartete Ausgabe %q", truncate(out, 100))
	}
	return c, nil
}

// rebootPending checks the flags Windows Update and component servicing leave behind.
func rebootPending() bool {
	for _, p := range []string{
		`SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired`,
		`SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending`,
	} {
		k, err := registry.OpenKey(registry.LOCAL_MACHINE, p, registry.QUERY_VALUE|registry.WOW64_64KEY)
		if err == nil {
			k.Close()
			return true
		}
	}
	return false
}
