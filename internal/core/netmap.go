package core

import (
	"slices"
	"strings"

	"pk95monitoring/internal/hyperv"
	"pk95monitoring/internal/model"
)

// Network map: the devices as a tree that starts at the monitoring itself. The lines are the
// dependencies (model.Device.DependsOn, see depend.go) without their direction: a dependency says
// what a device is behind, seen from the internet or from the core of the network, the map shows
// the same lines from where the monitoring runs (LocationSettings).

// LocationSettings say where the monitoring runs. They only place it on the map; a device that no
// longer exists counts as none.
type LocationSettings struct {
	Device string `json:"device"`          // the device it runs on, "" = not set
	Guest  string `json:"guest,omitempty"` // check key of its VM or container there, "" = on the device itself
}

// MapGuest is a VM or container of a device on the map.
type MapGuest struct {
	DeviceID string `json:"device_id"` // the device with the check, the node itself or one attached to it
	Key      string `json:"key"`
	Name     string `json:"name"`
	State    string `json:"state"`
	Monitor  bool   `json:"monitor,omitempty"` // the monitoring runs in it
}

// MapNode is a device on the map (attached ones are part of their parent).
type MapNode struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Type        string `json:"type"`
	Group       string `json:"group"`
	State       string `json:"state"`
	Message     string `json:"message"`
	Enabled     bool   `json:"enabled"`
	Maintenance bool   `json:"maintenance"`
	// Up is the node before this one on the way from the monitoring, "" = the monitoring itself.
	Up string `json:"up"`
	// DependsOn is the dependency itself: Up, or the other way round when the monitoring is behind it.
	DependsOn string `json:"depends_on,omitempty"`
	// Loose: the way from the monitoring to this node is not known, it only starts a part of the map.
	Loose bool `json:"loose,omitempty"`
	// Guest is the name of the VM or container of the neighbour on the map that this device is.
	Guest  string     `json:"guest,omitempty"`
	Guests []MapGuest `json:"guests"`
	// On is the host of a VM with the same name, for a device that has no place yet.
	On *DependRef `json:"on,omitempty"`
}

// NetworkMap is the answer for the map.
type NetworkMap struct {
	Location  LocationSettings `json:"location"`   // Device is "" when it does not exist
	GuestName string           `json:"guest_name"` // name of Location.Guest
	Nodes     []MapNode        `json:"nodes"`      // each one after its Up
	Unplaced  []MapNode        `json:"unplaced"`   // devices without any dependency
}

// guestHost returns the host name part of a guest check ("VM 105 sql01" → "sql01"), ok = false for
// other checks.
func guestHost(key, name string) (string, bool) {
	if strings.HasPrefix(key, hyperv.KeyVM) {
		return strings.TrimPrefix(name, "VM "), true
	}
	if !strings.HasPrefix(key, "pve:vm:") && !strings.HasPrefix(key, "pve:ct:") {
		return "", false
	}
	if p := strings.SplitN(name, " ", 3); len(p) == 3 {
		return p[2], true
	}
	return "", true
}

// NetworkMap returns the map.
func (c *Core) NetworkMap() NetworkMap {
	rows := c.Rows() // by folder and name, which is the order within the map
	loc := c.Settings().Location
	now := c.Now().Unix()

	c.mu.Lock()
	defer c.mu.Unlock()
	kids := c.childMap()
	byID, order := map[string]MapNode{}, []string{}
	for _, r := range rows {
		if d, ok := c.devices[r.ID]; ok && !c.attached(d) {
			byID[r.ID] = MapNode{ID: r.ID, Name: r.Name, Type: r.Type, Group: r.Group, State: r.State, Message: r.Message,
				Enabled: r.Enabled, Maintenance: r.MaintenanceUntil > now, Guests: c.mapGuests(d, kids[d.ID])}
			order = append(order, r.ID)
		}
	}
	mainOf := func(id string) string {
		if p, ok := c.parentOf(c.devices[id]); ok {
			id = p.ID
		}
		if _, ok := byID[id]; !ok {
			return ""
		}
		return id
	}

	// the lines, and the devices that nothing is in front of
	next, tops := map[string][]string{}, []string{}
	for _, id := range order {
		up := mainOf(c.devices[id].DependsOn)
		for _, k := range kids[id] {
			if up == "" || up == id {
				up = mainOf(k.DependsOn)
			}
		}
		if up == "" || up == id {
			tops = append(tops, id)
			continue
		}
		next[id], next[up] = append(next[id], up), append(next[up], id)
		n := byID[id]
		n.DependsOn = up
		byID[id] = n
	}
	for _, l := range next {
		slices.SortFunc(l, func(a, b string) int { return slices.Index(order, a) - slices.Index(order, b) })
	}

	out := NetworkMap{Nodes: []MapNode{}, Unplaced: []MapNode{}}
	if loc.Device = mainOf(loc.Device); loc.Device != "" {
		out.Location = loc
	}
	if n := byID[out.Location.Device]; out.Location.Guest != "" {
		for i, g := range n.Guests {
			if g.Key == out.Location.Guest {
				n.Guests[i].Monitor, out.GuestName = true, g.Name
			}
		}
	}
	placed := map[string]bool{}
	walk := func(start string, loose bool) {
		if placed[start] {
			return
		}
		placed[start] = true
		n := byID[start]
		n.Loose = loose
		for queue := []MapNode{n}; len(queue) > 0; queue = queue[1:] {
			n := queue[0]
			out.Nodes = append(out.Nodes, n)
			for _, id := range next[n.ID] {
				if !placed[id] {
					placed[id] = true
					x := byID[id]
					x.Up = n.ID
					queue = append(queue, x)
				}
			}
		}
	}
	if out.Location.Device != "" {
		walk(out.Location.Device, false)
	}
	for _, id := range tops {
		if len(next[id]) > 0 {
			walk(id, out.Location.Device != "")
		}
	}
	for _, id := range order { // a loop has no top
		if len(next[id]) > 0 {
			walk(id, out.Location.Device != "")
		}
	}
	for _, id := range order {
		if !placed[id] {
			out.Unplaced = append(out.Unplaced, byID[id])
		}
	}
	c.matchGuests(&out)
	return out
}

// mapGuests lists the VMs and containers of a device and of those attached to it. Caller holds c.mu.
func (c *Core) mapGuests(d model.Device, kids []model.Device) []MapGuest {
	out := []MapGuest{}
	for _, x := range append([]model.Device{d}, kids...) {
		rt := c.rt[x.ID]
		if rt == nil {
			continue
		}
		for _, cs := range rt.st.Checks {
			if _, ok := guestHost(cs.Key, cs.Name); ok {
				out = append(out, MapGuest{DeviceID: x.ID, Key: cs.Key, Name: cs.Name, State: cs.State})
			}
		}
	}
	return out
}

// matchGuests finds the devices that are a VM or container of another one, by host name. Next to
// their host on the map they stand for the guest, which is left out of its list; without a place
// they name the host as a suggestion. A name that two guests have matches nothing. Caller holds c.mu.
func (c *Core) matchGuests(m *NetworkMap) {
	type at struct{ node, key, name string }
	guests := map[string][]at{}
	all := slices.Concat(m.Nodes, m.Unplaced)
	names, up := map[string]string{}, map[string]string{}
	for _, n := range all {
		names[n.ID], up[n.ID] = n.Name, n.Up
		for _, g := range n.Guests {
			if h, _ := guestHost(g.Key, g.Name); h != "" {
				h = shortHost(h)
				guests[h] = append(guests[h], at{n.ID, g.Key, g.Name})
			}
		}
	}
	find := func(n MapNode) (at, bool) {
		hosts := []string{shortHost(n.Name)}
		if a := c.devices[n.ID].Agent; a != nil {
			hosts = append(hosts, shortHost(a.Hostname))
		}
		for _, h := range hosts {
			if l := guests[h]; h != "" && len(l) == 1 && l[0].node != n.ID {
				return l[0], true
			}
		}
		return at{}, false
	}
	type guest struct{ node, key string }
	shown := map[guest]bool{} // guests that have a node of their own
	for i, n := range m.Nodes {
		if g, ok := find(n); ok && (g.node == n.Up || up[g.node] == n.ID) {
			m.Nodes[i].Guest = g.name
			shown[guest{g.node, g.key}] = true
		}
	}
	for i, n := range m.Nodes {
		m.Nodes[i].Guests = slices.DeleteFunc(n.Guests, func(g MapGuest) bool { return shown[guest{n.ID, g.Key}] })
	}
	for i, n := range m.Unplaced {
		if g, ok := find(n); ok {
			m.Unplaced[i].On = &DependRef{ID: g.node, Name: names[g.node]}
		}
	}
}

// validateLocation checks a changed place of the monitoring; the UI sends the device and one of
// its guests.
func (c *Core) validateLocation(l *LocationSettings, old LocationSettings, errs map[string]string) {
	l.Device, l.Guest = strings.TrimSpace(l.Device), strings.TrimSpace(l.Guest)
	if l.Device == "" {
		l.Guest = ""
	}
	if *l == old || l.Device == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[l.Device]
	if p, attached := c.parentOf(d); attached {
		d = p
	}
	if !ok {
		errs["location.device"] = "Dieses Gerät gibt es nicht mehr."
		return
	}
	l.Device = d.ID
	if l.Guest != "" && !slices.ContainsFunc(c.mapGuests(d, c.childrenOf(d.ID)), func(g MapGuest) bool { return g.Key == l.Guest }) {
		errs["location.guest"] = "Diese VM gibt es auf dem Gerät nicht."
	}
}
