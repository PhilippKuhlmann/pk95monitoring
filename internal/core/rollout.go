package core

import (
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// A new agent version goes to a few agents of each operating system first and to all others only
// when it has proven itself there. Without it a version that starts but fails would reach every
// host within a minute.
const (
	keyRollout      = "agent_rollout"
	rolloutPilots   = 2         // agents per operating system that get a new version first
	rolloutSettle   = 30 * 60   // seconds a pilot must report with the new version
	rolloutTaken    = 15 * 60   // still the old version that long after the offer: not installed
	rolloutPatience = 24 * 3600 // one good pilot is enough when another one stays away that long
	// rolloutFailures ends the distribution when that many agents went back after the pilots.
	rolloutFailures = 3
)

// agentRollout is the distribution of one agent version (setting agent_rollout).
type agentRollout struct {
	Version string                   `json:"version"`
	Agents  map[string]*rolloutAgent `json:"agents"` // device ID → pilots and agents that failed
	Open    map[string]int64         `json:"open"`   // operating system → for all agents since
	Stopped map[string]string        `json:"stopped"`
}

// rolloutAgent is an agent that got the version or already runs it.
type rolloutAgent struct {
	OS      string `json:"os"`
	Offered int64  `json:"offered,omitempty"`
	Since   int64  `json:"since,omitempty"` // first report with the new version
	Kept    bool   `json:"kept,omitempty"`  // did not install it (no connection, http://, …)
	Noted   bool   `json:"noted,omitempty"` // the event about that is written
	Failed  bool   `json:"failed,omitempty"`
}

// AgentRollout is the state of the distribution for the Agents page.
type AgentRollout struct {
	OS      string `json:"os"`
	Stopped bool   `json:"stopped"`
	Text    string `json:"text"`
}

type rolloutEvent struct {
	severity, title, body string
	notify                bool
}

func osName(os string) string {
	switch os {
	case "linux":
		return "Linux"
	case "windows":
		return "Windows"
	}
	return os
}

// loadRollout returns the distribution of version ver, a new one when the last was for another
// version. Caller holds c.mu.
func (c *Core) loadRollout(ver string) *agentRollout {
	if c.rollout == nil {
		r := &agentRollout{}
		if err := c.St.GetSetting(keyRollout, r); err != nil && !errors.Is(err, store.ErrNotFound) {
			log.Printf("agent rollout: %v", err)
		}
		c.rollout = r
	}
	if c.rollout.Version != ver {
		c.rollout = &agentRollout{Version: ver}
	}
	r := c.rollout
	if r.Agents == nil {
		r.Agents = map[string]*rolloutAgent{}
	}
	if r.Open == nil {
		r.Open = map[string]int64{}
	}
	if r.Stopped == nil {
		r.Stopped = map[string]string{}
	}
	return r
}

// resetRollout forgets the state: the distribution starts again with a few agents.
func (c *Core) resetRollout() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rollout = &agentRollout{}
	if err := c.St.SetSetting(keyRollout, c.rollout); err != nil {
		log.Printf("agent rollout: %v", err)
	}
}

// rolloutReport takes over what a live report says about the version ver this server
// distributes, and decides with wants (an update is due for this agent) whether the agent gets
// it now. Caller holds c.mu; the event is to be written without it.
func (c *Core) rolloutReport(d model.Device, rep model.AgentReport, ver string, wants bool, now int64) (allowed bool, ev *rolloutEvent) {
	r := c.loadRollout(ver)
	os := rep.OS
	changed := false
	for id := range r.Agents {
		if _, ok := c.devices[id]; !ok { // deleted: it holds no place any more
			delete(r.Agents, id)
			changed = true
		}
	}
	a := r.Agents[d.ID]
	if f := rep.UpdateFailed; f != nil && f.Version == ver {
		ev = c.rolloutFailed(r, d, os, f)
		a = r.Agents[d.ID]
		changed = true
	}
	if rep.Version == ver {
		if r.Open[os] == 0 && (a == nil || a.Since == 0) {
			if a == nil {
				a = &rolloutAgent{OS: os}
				r.Agents[d.ID] = a
			}
			a.Since, a.Kept, a.Failed = now, false, false
			changed = true
		}
	} else if a != nil && a.Since > 0 { // back on another version
		a.Since, a.Kept, changed = 0, true, true
	} else if a != nil && a.Offered > 0 && !a.Kept && !a.Failed && now-a.Offered > rolloutTaken {
		a.Kept, changed = true, true
	}
	if r.Open[os] == 0 && r.Stopped[os] == "" && c.rolloutProven(r, os, now) {
		r.Open[os] = now
		changed = true
		log.Printf("agent rollout: version %s now goes to all %s agents", ver, os)
	}
	if wants && r.Stopped[os] == "" && (a == nil || !a.Failed) {
		if allowed = r.Open[os] > 0; !allowed && len(r.pilots(os)) < rolloutPilots {
			allowed = true
			if a == nil {
				a = &rolloutAgent{OS: os}
				r.Agents[d.ID] = a
			}
			a.Offered, a.Kept = now, false
			changed = true
		}
	}
	if changed {
		if err := c.St.SetSetting(keyRollout, r); err != nil {
			log.Printf("agent rollout: %v", err)
		}
	}
	return allowed, ev
}

// rolloutFailed notes an update that failed and stops the distribution when the version itself
// failed: at the first pilot, later at a few agents.
func (c *Core) rolloutFailed(r *agentRollout, d model.Device, os string, f *model.AgentUpdateFailure) *rolloutEvent {
	a := r.Agents[d.ID]
	why := clip(strings.Join(strings.Fields(f.Error), " "), 300)
	if a == nil {
		a = &rolloutAgent{OS: os}
		r.Agents[d.ID] = a
	}
	if !f.RolledBack {
		a.Kept = true
		if a.Noted { // the agent tries again every few hours
			return nil
		}
		a.Noted = true
		return &rolloutEvent{"warning", "Agent auf " + d.Name + " nicht aktualisiert",
			fmt.Sprintf("Version %s wurde nicht installiert, die bisherige läuft weiter: %s", r.Version, why), false}
	}
	a.Failed, a.Since = true, 0
	failed := 0
	for _, x := range r.Agents {
		if x.OS == os && x.Failed {
			failed++
		}
	}
	body := fmt.Sprintf("Version %s lief dort nicht richtig (%s). Der Agent ist zur bisherigen Version zurückgekehrt.", r.Version, why)
	if r.Stopped[os] != "" || r.Open[os] > 0 && failed < rolloutFailures {
		return &rolloutEvent{"warning", "Agent-Update auf " + d.Name + " zurückgenommen", body, false}
	}
	r.Stopped[os] = d.Name
	return &rolloutEvent{"warning", "Agent-Update für " + osName(os) + " angehalten",
		d.Name + ": " + body + " Weitere " + osName(os) + "-Agents bekommen sie nicht.", true}
}

// pilots are the agents of an operating system that hold one of the first places.
func (r *agentRollout) pilots(os string) []string {
	var ids []string
	for id, a := range r.Agents {
		if a.OS == os && !a.Kept && !a.Failed && (a.Offered > 0 || a.Since > 0) {
			ids = append(ids, id)
		}
	}
	return ids
}

// rolloutProven reports whether enough agents of an operating system have been running the
// version for long enough. Caller holds c.mu.
func (c *Core) rolloutProven(r *agentRollout, os string, now int64) bool {
	total := 0
	for _, d := range c.devices {
		if d.Type == model.TypeAgent && d.Enabled && agentOS(d) == os {
			total++
		}
	}
	good, first := 0, now
	for _, id := range r.pilots(os) {
		a, d := r.Agents[id], c.devices[id]
		if a.Since > 0 && d.Agent != nil && d.Agent.LastSeen-a.Since >= rolloutSettle {
			good++
			first = min(first, a.Since)
		}
	}
	return good > 0 && (good >= min(rolloutPilots, total) || now-first >= rolloutPatience)
}

// AgentRollouts describes the distribution of the server's agent version for every operating
// system where agents still wait for it.
func (c *Core) AgentRollouts() []AgentRollout {
	out := []AgentRollout{}
	ver := c.Agents.Version()
	if !c.Settings().Agent.AutoUpdate || ver == "" {
		return out
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	r := c.loadRollout(ver)
	waiting := map[string]bool{}
	for _, d := range c.devices {
		if d.Type == model.TypeAgent && d.Enabled && d.Agent != nil && d.Agent.Version != "" && d.Agent.Version != ver &&
			!model.NewerVersion(d.Agent.Version, ver) {
			waiting[agentOS(d)] = true
		}
	}
	for _, os := range []string{"linux", "windows"} {
		if !waiting[os] {
			continue
		}
		if name := r.Stopped[os]; name != "" {
			out = append(out, AgentRollout{OS: os, Stopped: true, Text: osName(os) + ": angehalten, weil Version " + ver + " auf " + name +
				" nicht richtig lief (siehe Ereignisse). Die nächste Version wird wieder verteilt. Erneut versuchen: automatische Updates aus- und wieder einschalten."})
			continue
		}
		if r.Open[os] > 0 {
			continue
		}
		var names []string
		for _, id := range r.pilots(os) {
			names = append(names, c.devices[id].Name)
		}
		slices.Sort(names)
		text := osName(os) + ": Zuerst bekommen " + fmt.Sprint(rolloutPilots) + " Agents die Version, die übrigen, wenn sie dort " +
			fmt.Sprint(rolloutSettle/60) + " Minuten läuft."
		if len(names) > 0 {
			text += " Zurzeit: " + strings.Join(names, ", ") + "."
		}
		out = append(out, AgentRollout{OS: os, Text: text})
	}
	return out
}
