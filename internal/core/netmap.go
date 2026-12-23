package core

import (
	"net"
	"net/netip"
	"net/url"
	"slices"
	"strings"

	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/hyperv"
	"pk95monitoring/internal/model"
)

// Network map: the devices as a tree that starts at the internet. The lines are the dependencies
// (model.Device.DependsOn, see depend.go), which say what a device is behind: first the router, then
// what is behind it. Devices that are in the internet themselves (Microsoft 365, a website) are
// marked and drawn next to it. MapLayout keeps what users change about the picture; neither it nor
// the map has an effect on alerts.

// LocationSettings say where the monitoring runs. They only mark it on the map; a device that no
// longer exists counts as none.
type LocationSettings struct {
	Device string `json:"device"`          // the device it runs on, "" = not set
	Guest  string `json:"guest,omitempty"` // check key of its VM or container there, "" = on the device itself
}

// Places of a device on the map; without one it is worked out (mapPlace).
const (
	PlaceInternet = "internet" // in the internet itself, e.g. a website or a cloud service
	PlaceRouter   = "router"   // directly at the internet: router or firewall
	PlaceLine     = "line"     // the internet itself: it only checks whether the connection there works
	PlaceNetwork  = "network"  // within the network, also when it looks like one of the others
)

// Sides on which everything behind a device is drawn, its VMs too; without one the way the map runs.
const (
	SideRight = "right"
	SideBelow = "below"
)

// MapLayout is what users changed about the map. Devices that no longer exist are ignored and
// dropped with the next change.
type MapLayout struct {
	// Order holds device ids; those with the same line up are drawn in this order, before the
	// others.
	Order  []string          `json:"order"`
	Places map[string]string `json:"places"` // device id → Place…
	Sides  map[string]string `json:"sides"`  // device id → Side…
	Guests map[string]string `json:"guests"` // device id → check key of the VM or container it is, or GuestNone
}

// GuestNone says that a device is none of the VMs, although one has its name.
const GuestNone = "none"

// mapCalm says why a problem is not drawn as one: State is then ok or info, Was the state behind it.
type mapCalm struct {
	Was string `json:"was,omitempty"`
	Why string `json:"why,omitempty"` // "acked" or "test"
}

// calm returns the state to draw. An acknowledged problem counts as ok like everywhere else, one of
// a test system is worth no more than an information.
func calm(state string, acked, test bool) (string, mapCalm) {
	switch {
	case state != model.StateWarn && state != model.StateCrit:
		return state, mapCalm{}
	case acked:
		return model.StateOK, mapCalm{state, "acked"}
	case test:
		return model.StateInfo, mapCalm{state, "test"}
	}
	return state, mapCalm{}
}

// MapGuest is a VM or container of a device on the map.
type MapGuest struct {
	DeviceID string `json:"device_id"` // the device with the check, the node itself or one attached to it
	Key      string `json:"key"`
	Name     string `json:"name"`
	State    string `json:"state"`
	Monitor  bool   `json:"monitor,omitempty"` // the monitoring runs in it
	Node     string `json:"node,omitempty"`    // the node of a cluster it is on now
	mapCalm
	test bool // not business-critical
	off  bool // its check is switched off
}

// MapHost is a node of a cluster on the map.
type MapHost struct {
	DeviceID string `json:"device_id"`
	Key      string `json:"key,omitempty"` // its check, "" when that is switched off
	Name     string `json:"name"`
	State    string `json:"state"`
	mapCalm
}

// factNode is the fact of a Proxmox check that names its node.
const factNode = "Knoten"

// MapNode is a device on the map (attached ones are part of their parent).
type MapNode struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	// IconSet is the chosen symbol, "" = none; IconAuto the one it has without a choice.
	IconSet     string `json:"icon_set,omitempty"`
	IconAuto    string `json:"icon_auto"`
	Group       string `json:"group"`
	State       string `json:"state"`
	Message     string `json:"message"`
	Enabled     bool   `json:"enabled"`
	Maintenance bool   `json:"maintenance"`
	// Up is the device it depends on, "" = directly at the internet.
	Up string `json:"up"`
	// Internet: the device is in the internet itself. Its dependency (DependsOn) is the way the
	// monitoring takes there and no line on the map.
	Internet  bool   `json:"internet,omitempty"`
	DependsOn string `json:"depends_on,omitempty"`
	// Router: it is a firewall or router, or users said so.
	Router bool `json:"router,omitempty"`
	// Loose: neither a router nor behind one, although the map has a router.
	Loose   bool   `json:"loose,omitempty"`
	Place   string `json:"place,omitempty"`   // MapLayout.Places
	Side    string `json:"side,omitempty"`    // MapLayout.Sides
	Monitor bool   `json:"monitor,omitempty"` // the monitoring runs on it, or it is the VM with the monitoring
	// Guest is the name of the VM or container that this device is, GuestCheck its check and GuestAt
	// its host.
	Guest      string     `json:"guest,omitempty"`
	GuestCheck *MapGuest  `json:"guest_check,omitempty"`
	GuestAt    *DependRef `json:"guest_at,omitempty"`
	// GuestOf is that host when the device is drawn in its list, because nothing is behind it.
	GuestOf string `json:"guest_of,omitempty"`
	// GuestRef: the device has a place of its own away from its host, e.g. a firewall that the host
	// itself is behind. The list of the host refers to it.
	GuestRef bool       `json:"guest_ref,omitempty"`
	GuestSet string     `json:"guest_set,omitempty"` // MapLayout.Guests
	Guests   []MapGuest `json:"guests"`
	// GuestsOff are the VMs whose check is switched off. They are not drawn, but a device can be one.
	GuestsOff []MapGuest `json:"guests_off,omitempty"`
	// Hosts are the nodes of a cluster, between which its VMs move; none for a single server.
	Hosts []MapHost `json:"hosts,omitempty"`
	mapCalm
	// On is the host of a VM with the same name, for a device that has no place yet.
	On *DependRef `json:"on,omitempty"`
}

// NetworkMap is the answer for the map.
type NetworkMap struct {
	Location  LocationSettings `json:"location"`   // Device is "" when it does not exist
	GuestName string           `json:"guest_name"` // name of Location.Guest
	Internet  *MapNode         `json:"internet"`   // the device that checks the internet connection, drawn as the internet itself
	Nodes     []MapNode        `json:"nodes"`      // each one after its Up
	Unplaced  []MapNode        `json:"unplaced"`   // devices without any dependency
	Ordered   bool             `json:"ordered"`    // users changed the order or a side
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
	rows := c.Rows() // by folder and name, the order as long as nobody changes it
	loc := c.Settings().Location
	now := c.Now().Unix()

	c.mu.Lock()
	defer c.mu.Unlock()
	kids := c.childMap()
	byID, order := map[string]MapNode{}, []string{}
	for _, r := range rows {
		if d, ok := c.devices[r.ID]; ok && !c.attached(d) {
			byID[r.ID] = MapNode{ID: r.ID, Name: r.Name, Type: r.Type, IconSet: d.Icon, IconAuto: c.autoIcon(d, kids[d.ID]), Group: r.Group, State: r.State, Message: r.Message,
				Enabled: r.Enabled, Maintenance: r.MaintenanceUntil > now, Guests: c.mapGuests(d, kids[d.ID]), Place: c.mapLayout.Places[r.ID], Side: c.mapLayout.Sides[r.ID],
				GuestSet: c.mapLayout.Guests[r.ID]}
			n := byID[r.ID]
			n.GuestsOff = c.mapGuestsOff(d, kids[d.ID])
			n.Hosts = c.mapHosts(d, kids[d.ID], n.Guests, n.GuestsOff)
			n.State, n.mapCalm = calm(r.State, false, d.Test)
			byID[r.ID] = n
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

	places := map[string]string{}
	for _, id := range order {
		places[id] = c.mapPlace(c.devices[id], kids[id], byID[id].Place)
	}
	// One device is the internet itself, the chosen one first; others like it are in the internet.
	line := ""
	for _, id := range order {
		if places[id] != PlaceLine {
			continue
		}
		places[id] = PlaceInternet
		if n := byID[id]; line == "" || n.Place == PlaceLine && byID[line].Place != PlaceLine || n.Place == byID[line].Place && n.Enabled && !byID[line].Enabled {
			line = id
		}
	}

	behind, ups := map[string][]string{}, map[string]string{} // the lines, from the internet on
	for _, id := range order {
		n := byID[id]
		n.DependsOn = mainOf(c.devices[id].DependsOn)
		for _, k := range kids[id] {
			if n.DependsOn == "" || n.DependsOn == id {
				n.DependsOn = mainOf(k.DependsOn)
			}
		}
		if n.DependsOn == id {
			n.DependsOn = ""
		}
		if n.DependsOn != "" && n.DependsOn != line && id != line {
			ups[id] = n.DependsOn
			behind[n.DependsOn] = append(behind[n.DependsOn], id)
		}
		byID[id] = n
	}
	// with something of the network behind it, a device is on the way there and not in the internet
	for again := true; again; {
		again = false
		for _, id := range order {
			if places[id] == PlaceInternet && slices.ContainsFunc(behind[id], func(x string) bool { return places[x] != PlaceInternet }) {
				places[id], again = "", true
			}
		}
	}
	var tops []string
	routers := false
	for _, id := range order {
		n := byID[id]
		if n.Internet = places[id] == PlaceInternet; n.Internet && ups[id] != "" {
			behind[ups[id]] = slices.DeleteFunc(behind[ups[id]], func(x string) bool { return x == id })
			delete(ups, id)
		}
		n.Router = places[id] == PlaceRouter
		routers = routers || n.Router && ups[id] == ""
		byID[id] = n
	}
	for _, id := range order {
		if id == line {
			continue
		}
		direct := line != "" && byID[id].DependsOn == line
		if n := byID[id]; n.Internet || ups[id] == "" && (n.Router || direct || len(behind[id]) > 0) {
			n.Loose = routers && !n.Internet && !n.Router && !direct
			byID[id] = n
			tops = append(tops, id)
		}
	}
	// what others are behind comes first, so that the rest can be drawn as a block
	rank := map[string]int{}
	for i, id := range slices.Concat(c.mapLayout.Order, order) {
		if _, ok := rank[id]; !ok {
			rank[id] = i
			if i >= len(c.mapLayout.Order) && len(behind[id]) == 0 {
				rank[id] += len(order)
			}
		}
	}
	sorted := func(l []string) []string {
		slices.SortFunc(l, func(a, b string) int { return rank[a] - rank[b] })
		return l
	}

	out := NetworkMap{Nodes: []MapNode{}, Unplaced: []MapNode{}, Ordered: len(c.mapLayout.Order)+len(c.mapLayout.Sides) > 0}
	if loc.Device = mainOf(loc.Device); loc.Device != "" {
		out.Location = loc
		n := byID[loc.Device]
		n.Monitor = true
		for i, g := range n.Guests {
			if g.Key == loc.Guest {
				n.Guests[i].Monitor, n.Monitor, out.GuestName = true, false, g.Name
			}
		}
		byID[loc.Device] = n
	}
	placed := map[string]bool{}
	walk := func(starts []string) {
		var queue []MapNode
		add := func(ids []string, up string) {
			for _, id := range ids {
				if !placed[id] {
					placed[id] = true
					n := byID[id]
					n.Up = up
					queue = append(queue, n)
				}
			}
		}
		for add(starts, ""); len(queue) > 0; queue = queue[1:] {
			out.Nodes = append(out.Nodes, queue[0])
			add(sorted(behind[queue[0].ID]), queue[0].ID)
		}
	}
	walk(sorted(tops))
	if n, ok := byID[line]; ok {
		out.Internet, placed[line] = &n, true
	}
	for _, id := range order { // a loop has no top
		if ups[id] != "" {
			walk([]string{id})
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

// mapPlace returns where a device belongs: as set by users, otherwise by what it is, "" = unknown.
// Caller holds c.mu.
func (c *Core) mapPlace(d model.Device, kids []model.Device, set string) string {
	if set != "" {
		return set
	}
	if inInternet(d) {
		if d.Type == model.TypeNet && !slices.ContainsFunc(netTargets(d), func(h string) bool { return !slices.Contains(lineHosts, h) }) {
			return PlaceLine
		}
		return PlaceInternet
	}
	for _, x := range append([]model.Device{d}, kids...) {
		if x.Type == model.TypeOPNsense || x.SNMP != nil && snmp.IsFirewall(x.SNMP.Profile) {
			return PlaceRouter
		}
		rt := c.rt[x.ID]
		if rt == nil {
			continue
		}
		for _, cs := range rt.st.Checks {
			if cs.Key == "snmp:system" && snmp.IsFirewall(cs.Facts["Profil"]) || strings.HasPrefix(cs.Key, "unifi:wan:") {
				return PlaceRouter
			}
		}
	}
	return ""
}

// inInternet reports whether a device is a cloud service, or a network check with nothing but
// public addresses.
func inInternet(d model.Device) bool {
	if d.Type == model.TypeM365 {
		return true
	}
	if d.Type != model.TypeNet {
		return false
	}
	hosts := netTargets(d)
	return len(hosts) > 0 && !slices.ContainsFunc(hosts, func(h string) bool { return !publicHost(h) })
}

// lineHosts are what is asked only to see whether the internet can be reached: public DNS servers
// and the test pages of the operating systems.
var lineHosts = []string{inetPing1, "1.0.0.1", "one.one.one.one", inetPing2, "8.8.4.4", "dns.google", "9.9.9.9", "149.112.112.112", "dns.quad9.net",
	"2606:4700:4700::1111", "2606:4700:4700::1001", "2001:4860:4860::8888", "2001:4860:4860::8844", "2620:fe::fe",
	targetHost(inetTest), "connectivitycheck.gstatic.com", "captive.apple.com", "detectportal.firefox.com"}

// netTargets returns the hosts that the network checks of a device reach.
func netTargets(d model.Device) []string {
	hosts := []string{}
	if d.Host != "" {
		hosts = append(hosts, d.Host)
	}
	for _, ch := range d.Checks {
		if ch.Target != "" && ch.Type != model.NetDNS && ch.Type != model.NetDomain { // names, not servers
			hosts = append(hosts, targetHost(ch.Target))
		}
	}
	return hosts
}

// targetHost returns the host of a URL, host:port or host.
func targetHost(t string) string {
	if u, err := url.Parse(t); err == nil && u.Host != "" {
		return u.Hostname()
	}
	if h, _, err := net.SplitHostPort(t); err == nil {
		return h
	}
	return strings.Trim(t, "[]")
}

// localDomains are endings of names that exist only within a network.
var localDomains = []string{"local", "localdomain", "localhost", "lan", "home", "internal", "intern", "intranet", "corp", "private", "arpa", "fritz.box"}

// publicHost reports whether an address is one of the internet. A name is judged by its ending; it
// is not looked up.
func publicHost(h string) bool {
	h = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(h), "."))
	if a, err := netip.ParseAddr(h); err == nil {
		a = a.Unmap()
		return a.IsGlobalUnicast() && !a.IsPrivate() && !carrierNAT.Contains(a)
	}
	return strings.Contains(h, ".") && !slices.ContainsFunc(localDomains, func(d string) bool { return h == d || strings.HasSuffix(h, "."+d) })
}

var carrierNAT = netip.MustParsePrefix("100.64.0.0/10")

// MapChange is a change of the map; what is missing stays as it is.
type MapChange struct {
	// Order are devices with the same line up in their new order.
	Order []string `json:"order"`
	Reset bool     `json:"reset"` // back to the order by folder and name, and no sides
	// Places by device id, "" = work it out.
	Places map[string]string `json:"places"`
	// Sides by device id, "" = the way the map runs.
	Sides map[string]string `json:"sides"`
	// Guests by device id: the VM or container it is, "" = the one with its name, GuestNone = none.
	Guests map[string]string `json:"guests"`
}

// ChangeMap saves a change of the map; errs has a message for an invalid one.
func (c *Core) ChangeMap(ch MapChange) (errs map[string]string, err error) {
	for _, p := range ch.Places {
		if p != "" && p != PlaceInternet && p != PlaceRouter && p != PlaceLine && p != PlaceNetwork {
			return map[string]string{"place": "Diesen Platz gibt es nicht."}, nil
		}
	}
	for _, p := range ch.Sides {
		if p != "" && p != SideRight && p != SideBelow {
			return map[string]string{"side": "Diese Seite gibt es nicht."}, nil
		}
	}
	for _, k := range ch.Guests {
		if _, ok := guestHost(k, ""); k != "" && k != GuestNone && !ok {
			return map[string]string{"guest": "Diese VM gibt es nicht."}, nil
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	known := func(id string) bool { _, ok := c.devices[id]; return ok }
	next := MapLayout{Order: []string{}, Places: map[string]string{}, Sides: map[string]string{}, Guests: map[string]string{}}
	seen := map[string]bool{}
	add := func(ids []string) {
		for _, id := range ids {
			if known(id) && !seen[id] {
				seen[id] = true
				next.Order = append(next.Order, id)
			}
		}
	}
	// Only the order among devices with the same line up counts, so the changed ones may go first.
	add(ch.Order)
	if !ch.Reset {
		add(c.mapLayout.Order)
	}
	merge := func(to map[string]string, from ...map[string]string) {
		for _, m := range from {
			for id, v := range m {
				if delete(to, id); v != "" && known(id) {
					to[id] = v
				}
			}
		}
	}
	merge(next.Places, c.mapLayout.Places, ch.Places)
	merge(next.Guests, c.mapLayout.Guests, ch.Guests)
	if !ch.Reset {
		merge(next.Sides, c.mapLayout.Sides)
	}
	merge(next.Sides, ch.Sides)
	if err := c.St.SetSetting(keyMap, next); err != nil {
		return nil, err
	}
	c.mapLayout = next
	return nil, nil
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
				g := MapGuest{DeviceID: x.ID, Key: cs.Key, Name: cs.Name, Node: cs.Facts[factNode], test: !x.Critical(cs.Key)}
				g.State, g.mapCalm = calm(cs.State, cs.Acked, g.test)
				out = append(out, g)
			}
		}
	}
	return out
}

// mapGuestsOff lists the VMs and containers whose check is switched off by a rule. Nobody looks at
// them, so they are ok: the device that is such a VM shows its own state. Caller holds c.mu.
func (c *Core) mapGuestsOff(d model.Device, kids []model.Device) []MapGuest {
	var out []MapGuest
	for _, x := range append([]model.Device{d}, kids...) {
		rt := c.rt[x.ID]
		if rt == nil {
			continue
		}
		for _, h := range rt.st.Hidden {
			if _, ok := guestHost(h.Key, h.Name); ok {
				out = append(out, MapGuest{DeviceID: x.ID, Key: h.Key, Name: h.Name, Node: h.Node, State: model.StateOK, off: true})
			}
		}
	}
	return out
}

// mapHosts lists the nodes of a cluster: those with a check and those that a VM is on. With less than
// two there is nothing to tell apart, and the VMs (lists) lose their node. Caller holds c.mu.
func (c *Core) mapHosts(d model.Device, kids []model.Device, lists ...[]MapGuest) []MapHost {
	var out []MapHost
	seen := map[string]bool{}
	for _, x := range append([]model.Device{d}, kids...) {
		rt := c.rt[x.ID]
		if rt == nil {
			continue
		}
		for _, cs := range rt.st.Checks {
			if name, ok := strings.CutPrefix(cs.Key, "pve:node:"); ok && !seen[name] {
				seen[name] = true
				h := MapHost{DeviceID: x.ID, Key: cs.Key, Name: name}
				h.State, h.mapCalm = calm(cs.State, cs.Acked, !x.Critical(cs.Key))
				out = append(out, h)
			}
		}
	}
	for _, l := range lists {
		for _, g := range l {
			if g.Node != "" && !seen[g.Node] {
				seen[g.Node] = true
				out = append(out, MapHost{DeviceID: g.DeviceID, Name: g.Node, State: model.StateOK})
			}
		}
	}
	if len(out) > 1 {
		return out
	}
	for _, l := range lists {
		for i := range l {
			l[i].Node = ""
		}
	}
	return nil
}

// matchGuests finds the devices that are a VM or container of another one: as users said, otherwise
// by host name. Such a device stands for the guest, which is left out of the list of its host. With
// nothing behind it, it is drawn in that list itself, also when it depends on another device, e.g.
// the switch; a router only when it depends on that host. Otherwise it stays where its lines put it:
// next to the list of its host, or elsewhere, and then the list refers to it. Without a place a device names the host as a suggestion. A name that several guests have
// matches the one on the host the device depends on, otherwise the only one whose check is not
// switched off. Caller holds c.mu.
func (c *Core) matchGuests(m *NetworkMap) {
	type at struct {
		node string
		g    MapGuest
	}
	guests := map[string][]at{} // by host name and by check key
	all := slices.Concat(m.Nodes, m.Unplaced)
	names, placed, leads := map[string]string{}, map[string]bool{}, map[string]bool{}
	for _, n := range m.Nodes {
		placed[n.ID], leads[n.Up] = true, true
	}
	for _, n := range all {
		names[n.ID] = n.Name
		for _, g := range slices.Concat(n.Guests, n.GuestsOff) {
			guests[g.Key] = append(guests[g.Key], at{n.ID, g})
			if h, _ := guestHost(g.Key, g.Name); h != "" {
				h = shortHost(h)
				guests[h] = append(guests[h], at{n.ID, g})
			}
		}
	}
	one := func(n MapNode, id string) (at, bool) {
		l := slices.DeleteFunc(slices.Clone(guests[id]), func(a at) bool { return a.node == n.ID })
		if len(l) > 1 {
			near := slices.DeleteFunc(slices.Clone(l), func(a at) bool { return a.node != n.Up })
			if len(near) == 0 {
				near = slices.DeleteFunc(l, func(a at) bool { return a.g.off })
			}
			l = near
		}
		if id == "" || len(l) != 1 {
			return at{}, false
		}
		return l[0], true
	}
	find := func(n MapNode) (at, bool) {
		if n.GuestSet == GuestNone {
			return at{}, false
		}
		ids := []string{n.GuestSet, shortHost(n.Name)}
		if a := c.devices[n.ID].Agent; a != nil {
			ids = append(ids, shortHost(a.Hostname))
		}
		for _, id := range ids {
			if a, ok := one(n, id); ok {
				return a, true
			}
		}
		return at{}, false
	}
	type guest struct{ node, key string }
	shown := map[guest]bool{} // guests that a device stands for
	for i, n := range m.Nodes {
		a, ok := find(n)
		if !ok {
			continue
		}
		inList := placed[a.node] && !leads[n.ID] && len(n.Guests) == 0 && !n.Internet && (!n.Router || a.node == n.Up)
		if !inList && a.node != n.Up && (!placed[a.node] || n.Internet) {
			continue
		}
		m.Nodes[i].Guest, m.Nodes[i].GuestCheck = a.g.Name, &a.g
		m.Nodes[i].GuestAt = &DependRef{ID: a.node, Name: names[a.node]}
		m.Nodes[i].GuestRef = !inList && a.node != n.Up
		shown[guest{a.node, a.g.Key}] = true
		if a.g.Key == m.Location.Guest && a.node == m.Location.Device {
			m.Nodes[i].Monitor = true
		}
		if inList {
			// what was settled for the VM holds for the device in it, which e.g. cannot be reached then
			if st, why := calm(n.State, a.g.Why == "acked", a.g.test); why.Why != "" {
				m.Nodes[i].State, m.Nodes[i].mapCalm = st, why
			}
			m.Nodes[i].GuestOf = a.node
		}
	}
	for i, n := range m.Nodes {
		m.Nodes[i].Guests = slices.DeleteFunc(n.Guests, func(g MapGuest) bool { return shown[guest{n.ID, g.Key}] })
	}
	for i, n := range m.Unplaced {
		if a, ok := find(n); ok {
			m.Unplaced[i].On = &DependRef{ID: a.node, Name: names[a.node]}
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
