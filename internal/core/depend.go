package core

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
)

// Dependencies: a device behind a switch, firewall or host (model.Device.DependsOn, its upstream)
// is unreachable when that one is down. Then only the cause is notified; the alerts of the devices
// behind it open as held ones (model.Alert.Held): shown and stored, not notified. Only alerts about
// the connection are held (connectivity).
//
// No alert may get lost: it is notified as soon as the upstream is known to be up (seen after the
// alert began), when the device stays away for a grace period after the upstream came back, and when
// the state of the upstream cannot be found out in time. An upstream that would not alert itself is
// passed over, and a loop counts as no dependency.

const (
	dependGrace    = 300 // seconds a device has to come back after its upstream (at least)
	dependWait     = 240 // seconds to find out whether a polled upstream is down
	dependWaitMost = 900 // the same for an agent with a long interval
)

// connectivity reports whether the check tells that the device cannot be reached.
func connectivity(key string) bool { return key == reachKey || strings.HasPrefix(key, "net:") }

// isDown reports whether a device is unreachable: its reachability is critical or, without one
// (network checks only), every one of its checks. Quiet and new checks show OK and do not count.
func isDown(st model.DeviceStatus) bool {
	n := 0
	for _, cs := range st.Checks {
		if cs.Key == reachKey {
			return cs.State == model.StateCrit
		}
		if strings.HasPrefix(cs.Key, "net:") && cs.Mode == "" {
			if cs.State != model.StateCrit {
				return false
			}
			n++
		}
	}
	return n > 0
}

// dependsOn is the ID of the upstream: its own or, for an attached device, the one of its parent.
// Caller holds c.mu.
func (c *Core) dependsOn(d model.Device) string {
	if d.DependsOn == "" {
		if p, ok := c.parentOf(d); ok {
			return p.DependsOn
		}
	}
	return d.DependsOn
}

// chain returns the upstreams of d, nearest first, none when they form a loop. Caller holds c.mu.
func (c *Core) chain(d model.Device) []model.Device {
	var out []model.Device
	seen := map[string]bool{d.ID: true}
	for cur := d; ; {
		u, ok := c.devices[c.dependsOn(cur)]
		if !ok {
			return out
		}
		if seen[u.ID] {
			return nil
		}
		seen[u.ID] = true
		out = append(out, u)
		cur = u
	}
}

// upstreams is chain without the devices that would not alert when they are down. Caller holds c.mu.
func (c *Core) upstreams(d model.Device) []model.Device {
	return slices.DeleteFunc(c.chain(d), func(u model.Device) bool {
		rt := c.rt[u.ID]
		if rt == nil || !u.Enabled || u.NoAlerts {
			return true
		}
		reach, ok := rt.check(reachKey)
		if ok {
			return reach.Mode != ""
		}
		return !slices.ContainsFunc(rt.st.Checks, func(cs model.CheckStatus) bool {
			return strings.HasPrefix(cs.Key, "net:") && cs.Mode == ""
		})
	})
}

// causeOf returns the device that makes d unreachable: the farthest one of the upstreams that are
// down without a gap. Caller holds c.mu.
func (c *Core) causeOf(d model.Device) (model.Device, bool) {
	rt := c.rt[d.ID]
	if rt == nil || !isDown(rt.st) {
		return model.Device{}, false
	}
	var cause model.Device
	for _, u := range c.upstreams(d) {
		if !isDown(c.rt[u.ID].st) {
			break
		}
		cause = u
	}
	return cause, cause.ID != ""
}

// causeText says why d is unreachable, "" when no other device is the reason. Caller holds c.mu.
func (c *Core) causeText(d model.Device) string {
	if u, ok := c.causeOf(d); ok {
		return "Nicht erreichbar wegen „" + c.displayName(u) + "“"
	}
	return ""
}

// seenUp reports whether u was reached after t. Caller holds c.mu.
func (c *Core) seenUp(u model.Device, t int64) bool {
	rt := c.rt[u.ID]
	last := rt.st.LastPoll
	if u.Type == model.TypeAgent { // a poll of its network checks says nothing about the agent
		last = 0
		if u.Agent != nil {
			last = u.Agent.LastSeen
		}
	}
	if last <= t {
		return false
	}
	if reach, ok := rt.check(reachKey); ok {
		return reach.State == model.StateOK
	}
	return slices.ContainsFunc(rt.st.Checks, func(cs model.CheckStatus) bool {
		return strings.HasPrefix(cs.Key, "net:") && cs.Mode == "" && cs.State == model.StateOK
	})
}

// dependHeld reports whether the notification of an alert of d waits because of its upstream. As
// long as the state of the upstream is open, it is polled at once: the device behind it is often
// noticed first. Caller holds c.mu.
func (c *Core) dependHeld(d model.Device, key string, started, now int64) bool {
	if !connectivity(key) {
		return false
	}
	ups := c.upstreams(d)
	if len(ups) == 0 {
		return false
	}
	u := ups[0]
	rt := c.rt[u.ID]
	switch {
	case isDown(rt.st):
		return true
	case rt.downEnd > 0 && now >= rt.downEnd && now-rt.downEnd < int64(max(3*d.PollInterval(), dependGrace)):
		return true
	case c.seenUp(u, started):
		return false
	}
	wait := int64(dependWait)
	if u.Type == model.TypeAgent {
		wait = int64(min(max(3*u.PollInterval(), 180)+60, dependWaitMost)) // see checkSilence
	}
	if now < started || now-started >= wait {
		return false
	}
	if pollable(u) && !rt.running && now-rt.st.LastPoll >= 10 {
		rt.next = time.Time{}
		c.wakeUp()
	}
	return true
}

// dependNote explains a notification that waited for the upstream. Caller holds c.mu.
func (c *Core) dependNote(d model.Device, key string, started int64) string {
	if !connectivity(key) {
		return ""
	}
	ups := c.upstreams(d)
	if len(ups) == 0 {
		return ""
	}
	u, name := ups[0], c.displayName(ups[0])
	switch end := c.rt[u.ID].downEnd; {
	case end > started:
		return fmt.Sprintf("„%s“ ist seit %s wieder erreichbar, dieses Gerät dahinter aber nicht.", name, c.fmtTime(end))
	case c.seenUp(u, started):
		return fmt.Sprintf("Das Gerät hängt von „%s“ ab. „%s“ ist erreichbar und nicht die Ursache.", name, name)
	}
	return fmt.Sprintf("Das Gerät hängt von „%s“ ab. Ob es daran liegt, ließ sich nicht rechtzeitig feststellen.", name)
}

// behind returns the devices that depend on u, directly or through others, sorted by name.
// Caller holds c.mu.
func (c *Core) behind(u model.Device) []model.Device {
	var out []model.Device
	for _, d := range c.devices {
		if slices.ContainsFunc(c.chain(d), func(x model.Device) bool { return x.ID == u.ID }) {
			out = append(out, d)
		}
	}
	slices.SortFunc(out, func(a, b model.Device) int {
		return strings.Compare(strings.ToLower(c.displayName(a)), strings.ToLower(c.displayName(b)))
	})
	return out
}

// behindText lists the devices behind u for a notification, "" without any. Caller holds c.mu.
func (c *Core) behindText(u model.Device) string {
	var names []string
	for _, d := range c.behind(u) {
		if n := c.displayName(d); d.Enabled && !d.NoAlerts && !slices.Contains(names, n) {
			names = append(names, n)
		}
	}
	if len(names) == 0 {
		return ""
	}
	text := plural(len(names), "Gerät", "Geräte") + ": "
	if len(names) > 6 {
		return text + strings.Join(names[:5], ", ") + fmt.Sprintf(" und %d weitere", len(names)-5)
	}
	return text + strings.Join(names, ", ")
}

// ExplainAlerts replaces the message of open alerts about a device that is only unreachable because
// of another one.
func (c *Core) ExplainAlerts(list []model.Alert) []model.Alert {
	c.mu.Lock()
	defer c.mu.Unlock()
	for i, a := range list {
		if d, ok := c.devices[a.DeviceID]; ok && a.Ended == 0 && connectivity(a.CheckKey) {
			if t := c.causeText(d); t != "" {
				list[i].Message = t
			}
		}
	}
	return list
}

// DependRef names a device in Depends.
type DependRef struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Depends are the dependencies of a device, for its page.
type Depends struct {
	On        *DependRef  `json:"on,omitempty"`        // its upstream
	Inherited bool        `json:"inherited,omitempty"` // On is the one of the parent
	Cause     *DependRef  `json:"cause,omitempty"`     // the device that makes it unreachable now
	Behind    []DependRef `json:"behind"`              // the devices that depend on it
}

// Depends returns the dependencies of a device.
func (c *Core) Depends(id string) Depends {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := Depends{Behind: []DependRef{}}
	d, ok := c.devices[id]
	if !ok {
		return out
	}
	ref := func(d model.Device) *DependRef { return &DependRef{ID: d.ID, Name: c.displayName(d)} }
	if u, ok := c.devices[c.dependsOn(d)]; ok {
		out.On, out.Inherited = ref(u), d.DependsOn == ""
	}
	if u, ok := c.causeOf(d); ok {
		out.Cause = ref(u)
	}
	for _, x := range c.behind(d) {
		out.Behind = append(out.Behind, *ref(x))
	}
	return out
}

// checkDepends returns why the devices ids cannot depend on the device "on", "" when they can.
// Caller holds c.mu.
func (c *Core) checkDepends(ids []string, on string) string {
	if on == "" {
		return ""
	}
	if _, ok := c.devices[on]; !ok {
		return "Dieses Gerät gibt es nicht mehr."
	}
	changed := map[string]bool{}
	for _, id := range ids {
		changed[id] = true
	}
	next := func(d model.Device) string {
		if changed[d.ID] {
			return on
		}
		if p, ok := c.parentOf(d); ok && d.DependsOn == "" && changed[p.ID] {
			return on
		}
		return c.dependsOn(d)
	}
	for _, d := range c.devices {
		if p, ok := c.parentOf(d); !changed[d.ID] && (!ok || !changed[p.ID]) {
			continue
		}
		seen := map[string]bool{}
		for cur := d; ; {
			u, ok := c.devices[next(cur)]
			if !ok || seen[u.ID] {
				break
			}
			if u.ID == d.ID {
				if on == d.ID {
					return "Ein Gerät kann nicht von sich selbst abhängen."
				}
				return fmt.Sprintf("Das ergibt einen Kreis: „%s“ hängt selbst von „%s“ ab.", c.displayName(c.devices[on]), c.displayName(d))
			}
			seen[u.ID] = true
			cur = u
		}
	}
	return ""
}

// SetDepends sets the upstream of several devices ("" = none).
func (c *Core) SetDepends(ids []string, on string) (int, map[string]string, error) {
	on = strings.TrimSpace(on)
	c.mu.Lock()
	defer c.mu.Unlock()
	if msg := c.checkDepends(ids, on); msg != "" {
		return 0, map[string]string{"depends_on": msg}, nil
	}
	now, n := c.Now().Unix(), 0
	for _, id := range ids {
		d, ok := c.devices[id]
		if !ok || d.DependsOn == on {
			continue
		}
		d.DependsOn, d.Updated, d.Rev = on, now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			return n, nil, err
		}
		c.devices[id] = d.Clone()
		n++
	}
	if n > 0 {
		body := plural(n, "Gerät hängt", "Geräte hängen") + " jetzt von keinem anderen ab."
		if on != "" {
			body = plural(n, "Gerät hängt", "Geräte hängen") + " jetzt von „" + c.displayName(c.devices[on]) + "“ ab."
		}
		c.Event("info", "Geräte", "Abhängigkeit geändert", body, nil, false)
	}
	return n, nil, nil
}

// freeDependents clears the dependency on a deleted device and returns the names of the devices.
// Caller holds c.mu.
func (c *Core) freeDependents(id string, now int64) []string {
	var names []string
	for did, d := range c.devices {
		if d.DependsOn != id {
			continue
		}
		d.DependsOn, d.Updated, d.Rev = "", now, d.Rev+1
		if err := c.St.Put(KindDevice, did, d); err != nil {
			continue // it points to nothing, which counts as no dependency
		}
		c.devices[did] = d
		names = append(names, d.Name)
	}
	slices.Sort(names)
	return names
}
