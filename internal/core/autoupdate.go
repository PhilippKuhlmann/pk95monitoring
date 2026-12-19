package core

import (
	"context"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"
)

// Automatic server updates: at the planned time the server looks for a new release and asks the
// host helper to install it, like "Installieren" does. When GitHub cannot be reached it tries
// again within autoWindow, otherwise at the next planned time.

const (
	keyAutoUpdate    = "update_auto"
	keyAutoUpdateRun = "update_auto_run"
	autoWindow       = 3 * time.Hour
	autoRecheck      = 30 * time.Minute
	autoMaxTries     = 3 // failed runs of one version before it is left to the user
)

// AutoUpdatePlan says when new versions are installed without asking (local time).
type AutoUpdatePlan struct {
	Enabled  bool   `json:"enabled"`
	Weekdays []int  `json:"weekdays"` // 0 = Sunday … 6 = Saturday
	Time     string `json:"time"`     // "04:00"
}

// AutoUpdateInfo is the plan with its state for the settings page.
type AutoUpdateInfo struct {
	AutoUpdatePlan
	Next int64  `json:"next,omitempty"` // next planned time
	Note string `json:"note,omitempty"` // why the last planned update did not happen
}

// autoRun is what happened at the last planned time.
type autoRun struct {
	Start  int64  `json:"start"` // the planned time
	Done   bool   `json:"done"`
	Asked  int64  `json:"asked,omitempty"`  // last question to GitHub at this time
	Tag    string `json:"tag,omitempty"`    // version installed last
	Tries  int    `json:"tries,omitempty"`  // how often Tag was requested
	Warned string `json:"warned,omitempty"` // version a warning was sent for
	Note   string `json:"note,omitempty"`
}

// window is the plan as a recurring window, for the calculation of the times.
func (p AutoUpdatePlan) window() MaintWindow {
	return MaintWindow{Repeat: RepeatWeekly, Weekdays: p.Weekdays, Start: p.Time, Minutes: int(autoWindow.Minutes())}
}

// autoUpdatePlan returns the plan (off by default: every day at 04:00).
func (c *Core) autoUpdatePlan() AutoUpdatePlan {
	p := AutoUpdatePlan{}
	if err := c.St.GetSetting(keyAutoUpdate, &p); err != nil {
		log.Printf("update plan: %v", err)
	}
	if p.Time == "" {
		p.Weekdays, p.Time = []int{1, 2, 3, 4, 5, 6, 0}, "04:00"
	}
	return p
}

func (c *Core) autoRun() autoRun {
	var r autoRun
	if err := c.St.GetSetting(keyAutoUpdateRun, &r); err != nil {
		log.Printf("update run: %v", err)
	}
	return r
}

func (c *Core) saveAutoRun(r autoRun) {
	if err := c.St.SetSetting(keyAutoUpdateRun, r); err != nil {
		log.Printf("save update run: %v", err)
	}
}

func (c *Core) autoUpdateInfo() AutoUpdateInfo {
	info := AutoUpdateInfo{AutoUpdatePlan: c.autoUpdatePlan()}
	if info.Enabled {
		if t, ok := info.window().next(c.Now().Local()); ok {
			info.Next = t.Unix()
		}
		info.Note = c.autoRun().Note
	}
	return info
}

// SetAutoUpdate checks and stores the plan; field errors are keyed like the form.
func (c *Core) SetAutoUpdate(p AutoUpdatePlan) (map[string]string, error) {
	errs := map[string]string{}
	if h, m, ok := parseClock(strings.TrimSpace(p.Time)); ok {
		p.Time = fmt.Sprintf("%02d:%02d", h, m)
	} else {
		errs["time"] = "Uhrzeit im Format HH:MM angeben."
	}
	days := []int{}
	for _, d := range p.Weekdays {
		if d < 0 || d > 6 {
			errs["weekdays"] = "Ungültiger Wochentag."
		} else if !slices.Contains(days, d) {
			days = append(days, d)
		}
	}
	p.Weekdays = weekOrder(days)
	if p.Enabled && len(days) == 0 && errs["weekdays"] == "" {
		errs["weekdays"] = "Mindestens einen Wochentag wählen."
	}
	if p.Enabled {
		if c.Opt.Demo {
			errs["enabled"] = "In der Demo nicht möglich."
		} else if mode, _, _ := c.readHelper(); mode == "" {
			errs["enabled"] = "Dafür muss der Update-Helfer auf dem Docker-Host eingerichtet sein (siehe unten)."
		}
	}
	if len(errs) > 0 {
		return errs, nil
	}
	// saving during the planned time must not restart the server right away
	r := autoRun{Done: true}
	if start, _, ok := p.window().occurrence(c.Now().Local()); ok {
		r.Start = start.Unix()
	}
	c.saveAutoRun(r)
	return nil, c.St.SetSetting(keyAutoUpdate, p)
}

// autoUpdateDue reports whether the planned update has something to do now.
func (c *Core) autoUpdateDue() bool {
	p := c.autoUpdatePlan()
	if !p.Enabled {
		return false
	}
	now, r := c.Now().Local(), c.autoRun()
	start, _, in := p.window().occurrence(now)
	if !in {
		return r.Start != 0 && !r.Done
	}
	return r.Start != start.Unix() || (!r.Done && now.Unix()-r.Asked >= int64(autoRecheck.Seconds()))
}

// runAutoUpdate looks for a new version at the planned time and has it installed.
func (c *Core) runAutoUpdate(ctx context.Context) {
	now, r := c.Now().Local(), c.autoRun()
	start, _, in := c.autoUpdatePlan().window().occurrence(now)
	if !in { // GitHub did not answer during the whole window
		r.Done, r.Note = true, "GitHub war zur geplanten Zeit nicht erreichbar."
		c.saveAutoRun(r)
		return
	}
	if r.Start != start.Unix() {
		r.Start, r.Done = start.Unix(), false
	}
	r.Asked = now.Unix()
	c.saveAutoRun(r)
	info, err := c.CheckUpdate(ctx)
	if err != nil {
		log.Printf("automatic update: %v", err)
		return
	}
	if info.Checked < now.Unix() { // another check was running: its answer counts at the next tick
		r.Asked = 0
		c.saveAutoRun(r)
		return
	}
	r.Done, r.Note = true, ""
	if !info.Available {
		c.saveAutoRun(r)
		return
	}
	if r.Tag != info.Tag {
		r.Tag, r.Tries = info.Tag, 0
	}
	_, hs, _ := c.readHelper()
	switch {
	case hs.State == "done" && hs.Tag == info.Tag:
		r.Note = "Version " + info.Latest + " wurde schon installiert, es läuft aber weiterhin " + c.Opt.Version +
			". Steht in der compose-Datei ein festes Image-Tag statt :latest?"
	case hs.State == "failed" && hs.Tag == info.Tag && hs.Code >= helperRolledBack:
		r.Note = "Version " + info.Latest + " ist beim letzten Versuch nicht gestartet. Sie wird nicht mehr automatisch versucht."
	case r.Tries >= autoMaxTries:
		r.Note = fmt.Sprintf("Version %s ließ sich %d-mal nicht installieren. Sie wird nicht mehr automatisch versucht.", info.Latest, r.Tries)
	case !info.CanInstall:
		r.Note = info.Reason
	default:
		r.Tries++
		c.saveAutoRun(r) // before the request: the server may stop at any time after it
		if err = c.InstallUpdate(); err == nil {
			return
		}
		r.Note = err.Error()
	}
	warn := r.Warned != info.Tag
	r.Warned = info.Tag
	c.saveAutoRun(r)
	if warn {
		c.Event("warning", "Server", "Version "+info.Latest+" nicht automatisch installiert", r.Note, nil, true)
	}
}
