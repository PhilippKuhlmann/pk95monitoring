package core

import (
	"slices"
	"strings"
	"testing"

	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/model"
)

// tree renders a map as "id<up" with ^ = in the internet, ! = router, ? = no router in front.
func tree(m NetworkMap) string {
	var out []string
	for _, n := range m.Nodes {
		s := n.ID + "<" + n.Up
		for _, x := range []struct {
			on   bool
			mark string
		}{{n.Internet, "^"}, {n.Router, "!"}, {n.Loose, "?"}} {
			if x.on {
				s += x.mark
			}
		}
		out = append(out, s)
	}
	return strings.Join(out, " ")
}

func unplaced(m NetworkMap) string {
	var out []string
	for _, n := range m.Unplaced {
		out = append(out, n.ID)
	}
	return strings.Join(out, " ")
}

func guestNames(gs []MapGuest) string {
	var out []string
	for _, g := range gs {
		s := g.Name
		if g.Monitor {
			s += "*"
		}
		out = append(out, s)
	}
	return strings.Join(out, ",")
}

func (e *env) locate(t *testing.T, device, guest string) map[string]string {
	t.Helper()
	s := e.c.Settings()
	s.Location = LocationSettings{Device: device, Guest: guest}
	errs, err := e.c.SaveSettings(s)
	if err != nil {
		t.Fatal(err)
	}
	return errs
}

func guestChk(key, name, state string) model.Check {
	c := chk(key, state)
	c.Name = name
	return c
}

func sophos(d *model.Device) { d.SNMP.Profile = snmp.ProfileSophos }

func (e *env) change(t *testing.T, ch MapChange) {
	t.Helper()
	if errs, err := e.c.ChangeMap(ch); err != nil || errs != nil {
		t.Fatal(errs, err)
	}
}

func TestNetworkMap(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "fw", "", nil)
	e.dev(t, "sw", "fw", nil)
	e.dev(t, "cam", "fw", nil)
	e.dev(t, "pve", "sw", nil)
	e.dev(t, "nas", "sw", nil)
	e.dev(t, "branch", "", nil)
	e.dev(t, "printer", "branch", nil)
	e.dev(t, "lonely", "", nil)

	// what others are behind goes before the rest; without a known router nothing is loose
	m := e.c.NetworkMap()
	if got, want := tree(m), "branch< fw< printer<branch sw<fw cam<fw nas<sw pve<sw"; got != want {
		t.Errorf("no router: %q, want %q", got, want)
	}
	if got := unplaced(m); got != "lonely" {
		t.Errorf("unplaced: %q", got)
	}

	// The place of the monitoring marks a device and changes no line.
	before := tree(m)
	if errs := e.locate(t, "pve", ""); errs != nil {
		t.Fatal(errs)
	}
	if m = e.c.NetworkMap(); tree(m) != before {
		t.Errorf("on pve: %q", tree(m))
	}
	for _, n := range m.Nodes {
		if n.Monitor != (n.ID == "pve") {
			t.Errorf("%s: monitor %v", n.ID, n.Monitor)
		}
	}
	if e.locate(t, "lonely", ""); !e.c.NetworkMap().Unplaced[0].Monitor {
		t.Error("the monitoring is not marked on a device without a place")
	}

	// a deleted host counts as no place, and other settings can still be saved
	if err := e.c.DeleteDevice("lonely"); err != nil {
		t.Fatal(err)
	}
	if m = e.c.NetworkMap(); m.Location.Device != "" {
		t.Errorf("deleted: %+v", m.Location)
	}
	s := e.c.Settings()
	s.General.Instance = "Muster"
	if errs, err := e.c.SaveSettings(s); errs != nil || err != nil {
		t.Errorf("save after delete: %v %v", errs, err)
	}
	if errs := e.locate(t, "gone", ""); errs["location.device"] == "" {
		t.Errorf("unknown device accepted: %v", errs)
	}
}

// First the internet, then the routers, then what is behind them.
func TestNetworkMapPlaces(t *testing.T) {
	e := newEnv(t, Options{})
	website := func(host, target string) func(*model.Device) {
		return func(d *model.Device) {
			d.Type, d.SNMP, d.Host = model.TypeNet, nil, host
			d.Checks = []model.NetCheck{{ID: "c1", Type: model.NetHTTP, Name: "x", Target: target}}
		}
	}
	e.dev(t, "fw", "", sophos)
	e.dev(t, "web", "fw", website("www.muster.example", "https://www.muster.example/"))
	e.dev(t, "intra", "fw", website("wiki.muster.lan", "https://wiki.muster.lan/"))
	e.dev(t, "sw", "", nil)
	e.dev(t, "ap", "sw", nil)
	e.dev(t, "box", "", nil)
	m := e.c.NetworkMap()
	if got, want := tree(m), "fw<! sw<? web<^ intra<fw ap<sw"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	if unplaced(m) != "box" {
		t.Errorf("unplaced %q", unplaced(m))
	}
	for _, n := range m.Nodes { // the dependency of the website is still known
		if n.ID == "web" && n.DependsOn != "fw" {
			t.Errorf("web depends on %q", n.DependsOn)
		}
	}

	e.change(t, MapChange{Places: map[string]string{"web": PlaceNetwork, "box": PlaceRouter, "intra": PlaceInternet, "gone": PlaceRouter}})
	if got, want := tree(e.c.NetworkMap()), "fw<! sw<? box<! intra<^ web<fw ap<sw"; got != want {
		t.Errorf("changed: %q, want %q", got, want)
	}
	if errs, _ := e.c.ChangeMap(MapChange{Places: map[string]string{"box": "moon"}}); errs["place"] == "" {
		t.Error("unknown place accepted")
	}
	e.change(t, MapChange{Places: map[string]string{"web": "", "box": "", "intra": ""}})
	if got := e.c.NetworkMap(); tree(got) != tree(m) {
		t.Errorf("back: %q", tree(got))
	}
	// something behind it: it is on the way, not at the side
	e.dev(t, "vps", "web", nil)
	if got := tree(e.c.NetworkMap()); !strings.Contains(got, "web<fw") || !strings.Contains(got, "vps<web") {
		t.Errorf("web with a device behind it: %q", got)
	}
}

// The device that only checks the connection is the internet itself. What depends on it hangs
// directly at the internet, or is in it.
func TestNetworkMapInternet(t *testing.T) {
	e := newEnv(t, Options{})
	pings := func(targets ...string) func(*model.Device) {
		return func(d *model.Device) {
			d.Type, d.SNMP, d.Host = model.TypeNet, nil, ""
			for _, x := range targets {
				d.Checks = append(d.Checks, model.NetCheck{ID: "c" + x, Type: model.NetPing, Name: x, Target: x})
			}
			d.Checks = append(d.Checks, model.NetCheck{ID: "dns", Type: model.NetDNS, Name: "DNS", Target: "www.microsoft.com"})
		}
	}
	show := func() string {
		m := e.c.NetworkMap()
		s := "-"
		if m.Internet != nil {
			s = m.Internet.ID
		}
		return s + ": " + tree(m) + " / " + unplaced(m)
	}
	check := func(what, want string) {
		t.Helper()
		if got := show(); got != want {
			t.Errorf("%s:\n got %q\nwant %q", what, got, want)
		}
	}
	e.dev(t, "fw", "", sophos)
	e.dev(t, "inet", "fw", pings("1.1.1.1", "8.8.8.8"))
	e.dev(t, "sw", "fw", nil)
	e.dev(t, "vps", "inet", pings("203.0.113.7")) // behind it, but not in the network
	check("found", "inet: fw<! vps<^ sw<fw / ")

	e.dev(t, "ap", "inet", nil) // not a router, but users said what is before it
	check("directly at it", "inet: fw<! ap< vps<^ sw<fw / ")

	e.dev(t, "line2", "", pings("9.9.9.9"))
	check("only one", "inet: fw<! ap< line2<^ vps<^ sw<fw / ")
	e.change(t, MapChange{Places: map[string]string{"vps": PlaceLine}})
	if got := show(); !strings.HasPrefix(got, "vps: ") || !strings.Contains(got, " line2<^") {
		t.Errorf("the chosen one goes first: %q", got)
	}
	e.change(t, MapChange{Places: map[string]string{"vps": "", "inet": PlaceInternet, "line2": PlaceNetwork}})
	check("a device again, with something behind it", "-: fw<! vps<^ inet<fw sw<fw ap<inet / line2")
}

func TestNetworkMapOrder(t *testing.T) {
	e := newEnv(t, Options{})
	for _, id := range []string{"a", "b", "c", "d"} {
		e.dev(t, id, map[bool]string{true: "", false: "a"}[id == "a"], nil)
	}
	e.change(t, MapChange{Order: []string{"d", "b", "c", "b", "gone"}})
	m := e.c.NetworkMap()
	if got, want := tree(m), "a< d<a b<a c<a"; got != want || !m.Ordered {
		t.Errorf("got %q, want %q", got, want)
	}
	// a new device goes behind, changing others and a restart keep the order
	e.dev(t, "aa", "a", nil)
	e.dev(t, "z", "d", nil)
	e.dev(t, "y", "d", nil)
	e.change(t, MapChange{Order: []string{"z", "y"}})
	want := "a< d<a b<a c<a aa<a z<d y<d"
	if got := tree(e.c.NetworkMap()); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	var stored MapLayout
	if err := e.c.St.GetSetting(keyMap, &stored); err != nil || strings.Join(stored.Order, " ") != "z y d b c" {
		t.Errorf("stored %v %v", stored, err)
	}
	e.change(t, MapChange{Reset: true})
	if m = e.c.NetworkMap(); tree(m) != "a< d<a aa<a b<a c<a y<d z<d" || m.Ordered {
		t.Errorf("reset: %q", tree(m))
	}
}

func TestNetworkMapSides(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "a", "", nil)
	e.dev(t, "b", "a", nil)
	side := func(id string) string {
		m := e.c.NetworkMap()
		return m.Nodes[slices.IndexFunc(m.Nodes, func(n MapNode) bool { return n.ID == id })].Side
	}
	e.change(t, MapChange{Sides: map[string]string{"a": SideRight, "b": SideBelow, "gone": SideRight}})
	e.change(t, MapChange{Order: []string{"b"}})
	if side("a") != SideRight || side("b") != SideBelow || !e.c.NetworkMap().Ordered {
		t.Errorf("a %q, b %q", side("a"), side("b"))
	}
	e.change(t, MapChange{Sides: map[string]string{"b": ""}})
	var stored MapLayout
	if err := e.c.St.GetSetting(keyMap, &stored); err != nil || len(stored.Sides) != 1 || stored.Sides["a"] != SideRight {
		t.Errorf("stored %v %v", stored, err)
	}
	if errs, _ := e.c.ChangeMap(MapChange{Sides: map[string]string{"a": "left"}}); errs["side"] == "" || side("a") != SideRight {
		t.Errorf("unknown side: %v", errs)
	}
	e.change(t, MapChange{Reset: true})
	if side("a") != "" || e.c.NetworkMap().Ordered {
		t.Errorf("reset: %q", side("a"))
	}
}

func TestPublicHost(t *testing.T) {
	for h, want := range map[string]bool{"8.8.8.8": true, "www.muster.example": true, "2001:4860:4860::8888": true, "Shop.Muster.Example.": true,
		"192.168.1.1": false, "100.64.1.1": false, "::ffff:10.0.0.1": false, "fe80::1": false, "127.0.0.1": false, "nas": false, "nas.lan": false, "fritz.box": false, "x.fritz.box": false, "": false} {
		if got := publicHost(h); got != want {
			t.Errorf("%q: %v", h, got)
		}
	}
	for in, want := range map[string]string{"https://a.example:8443/x": "a.example", "a.example:25": "a.example", "a.example": "a.example", "[2001:db8::1]:443": "2001:db8::1"} {
		if got := targetHost(in); got != want {
			t.Errorf("target %q: %q", in, got)
		}
	}
}

// A loop, which only attaching a device can cause, neither hangs nor hides a device.
func TestNetworkMapLoop(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "a", "", nil)
	e.dev(t, "b", "a", nil)
	e.c.mu.Lock()
	d := e.c.devices["a"]
	d.DependsOn = "b"
	e.c.devices["a"] = d
	e.c.mu.Unlock()
	if m := e.c.NetworkMap(); len(m.Nodes) != 2 || len(m.Unplaced) != 0 {
		t.Errorf("loop: %q, unplaced %q", tree(m), unplaced(m))
	}
}

func TestNetworkMapGuests(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "pve", "", nil)
	e.dev(t, "sql01", "pve", nil)
	e.dev(t, "mail", "", nil)
	e.dev(t, "twin", "", nil)
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 sql01", model.StateOK), guestChk("pve:vm:101", "VM 101 mail", model.StateOK),
		guestChk("pve:ct:200", "CT 200 monitoring", model.StateOK), guestChk("pve:vm:102", "VM 102 twin", model.StateOK),
		guestChk("pve:vm:103", "VM 103 twin", model.StateOK), guestChk("pve:node:pve", "Knoten pve", model.StateOK))
	if errs := e.locate(t, "pve", "pve:vm:999"); errs["location.guest"] == "" {
		t.Errorf("unknown guest accepted: %v", errs)
	}
	if errs := e.locate(t, "pve", "pve:ct:200"); errs != nil {
		t.Fatal(errs)
	}
	m := e.c.NetworkMap()
	if got, want := tree(m), "pve< sql01<pve"; got != want {
		t.Fatalf("tree %q, want %q", got, want)
	}
	if m.GuestName != "CT 200 monitoring" {
		t.Errorf("guest name %q", m.GuestName)
	}
	// sql01 stands for its VM, which is not listed a second time
	if got, want := guestNames(m.Nodes[0].Guests), "VM 101 mail,CT 200 monitoring*,VM 102 twin,VM 103 twin"; got != want {
		t.Errorf("guests %q, want %q", got, want)
	}
	if m.Nodes[1].Guest != "VM 100 sql01" {
		t.Errorf("sql01 is %q", m.Nodes[1].Guest)
	}
	// a device without a place gets the host of its VM as a suggestion, unless the name is not unique
	for _, n := range m.Unplaced {
		if on := n.On != nil && n.On.ID == "pve"; on != (n.ID == "mail") {
			t.Errorf("suggestion for %s: %+v", n.ID, n.On)
		}
	}
	// the monitoring in a VM that is a device itself: that one is marked
	e.locate(t, "pve", "pve:vm:100")
	if m = e.c.NetworkMap(); !m.Nodes[1].Monitor || m.Nodes[0].Monitor {
		t.Errorf("in sql01: %+v", m.Nodes)
	}
}

// A device that is a VM is drawn in the list of its host, wherever it hangs, unless something is behind it.
func TestNetworkMapGuestOf(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "sw", "", nil)
	e.dev(t, "pve", "sw", nil)
	e.dev(t, "pve2", "sw", nil)
	e.dev(t, "sql01", "pve", nil)
	e.dev(t, "mail", "sw", nil)
	e.dev(t, "docker", "pve", nil)
	e.dev(t, "app", "docker", nil)
	e.dev(t, "twin", "pve2", nil)
	e.dev(t, "crm", "pve", nil)
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 sql01", model.StateOK), guestChk("pve:vm:101", "VM 101 mail", model.StateOK),
		guestChk("pve:ct:102", "CT 102 docker", model.StateOK), guestChk("pve:vm:103", "VM 103 twin", model.StateOK), guestChk("pve:vm:104", "VM 104 srv-crm", model.StateOK))
	e.poll("pve2", nil, guestChk("pve:vm:103", "VM 103 twin", model.StateOK))
	of := func() string {
		var out []string
		for _, n := range e.c.NetworkMap().Nodes {
			if n.Guest != "" {
				s := n.ID + "=" + n.Guest + "@" + n.GuestOf
				if n.GuestCheck == nil || n.GuestCheck.Name != n.Guest || n.GuestAt == nil || n.GuestOf != "" && n.GuestAt.ID != n.GuestOf || n.GuestRef {
					s += "!"
				}
				out = append(out, s)
			}
		}
		slices.Sort(out)
		return strings.Join(out, ",")
	}
	if got, want := of(), "docker=CT 102 docker@,mail=VM 101 mail@pve,sql01=VM 100 sql01@pve,twin=VM 103 twin@pve2"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	// chosen by users, also against the name
	e.change(t, MapChange{Guests: map[string]string{"crm": "pve:vm:104", "mail": GuestNone, "gone": "pve:vm:1"}})
	e.change(t, MapChange{Order: []string{"crm"}})
	if got, want := of(), "crm=VM 104 srv-crm@pve,docker=CT 102 docker@,sql01=VM 100 sql01@pve,twin=VM 103 twin@pve2"; got != want {
		t.Errorf("chosen: %q, want %q", got, want)
	}
	if errs, _ := e.c.ChangeMap(MapChange{Guests: map[string]string{"crm": "cpu"}}); errs["guest"] == "" {
		t.Error("a check that is no VM accepted")
	}
	e.change(t, MapChange{Guests: map[string]string{"crm": "", "mail": ""}})
	var stored MapLayout
	if err := e.c.St.GetSetting(keyMap, &stored); err != nil || len(stored.Guests) != 0 {
		t.Errorf("stored %v %v", stored, err)
	}
}

// Acknowledged problems and those of test systems are not drawn as problems.
func TestNetworkMapCalm(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "pve", "", func(d *model.Device) {
		d.Impact = []model.ImpactRule{{Match: "pve:vm:10*", Impact: model.ImpactLow}}
	})
	e.dev(t, "test01", "pve", nil)
	e.dev(t, "lab", "pve", func(d *model.Device) { d.Test = true })
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 play", model.StateCrit), guestChk("pve:vm:101", "VM 101 test01", model.StateCrit),
		guestChk("pve:vm:200", "VM 200 web", model.StateCrit), guestChk("pve:vm:201", "VM 201 old", model.StateCrit))
	e.poll("test01", nil, chk("svc:x", model.StateCrit))
	e.poll("lab", nil, chk("svc:x", model.StateCrit))
	active, err := e.c.St.ActiveAlerts()
	if err != nil {
		t.Fatal(err)
	}
	for _, a := range active {
		if a.CheckKey == "pve:vm:201" {
			if err := e.c.AckAlert(a.ID, "anna", AckOptions{}); err != nil {
				t.Fatal(err)
			}
		}
	}
	got := map[string]string{}
	for _, n := range e.c.NetworkMap().Nodes {
		got[n.ID] = n.State + "/" + n.Was + "/" + n.Why
		for _, g := range n.Guests {
			got[g.Name] = g.State + "/" + g.Was + "/" + g.Why
		}
	}
	for k, want := range map[string]string{"VM 100 play": "info/crit/test", "VM 200 web": "crit//", "VM 201 old": "ok/crit/acked", "test01": "info/crit/test", "lab": "info/crit/test"} {
		if got[k] != want {
			t.Errorf("%s: %q, want %q", k, got[k], want)
		}
	}
}

// A firewall that runs as a VM on a host behind it keeps its place on the way to the internet, and
// the list of the host refers to it, however far behind it the host is.
func TestNetworkMapFirewallVM(t *testing.T) {
	for _, tc := range []struct{ up, want string }{{"fw", "fw<! pve<fw sw<fw"}, {"sw", "fw<! sw<fw pve<sw"}} {
		e := newEnv(t, Options{})
		e.dev(t, "fw", "", sophos)
		e.dev(t, "sw", "fw", nil)
		e.dev(t, "pve", tc.up, nil)
		e.dev(t, "docker", "pve", nil)
		e.dev(t, "app", "docker", nil)
		e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 fw", model.StateOK), guestChk("pve:vm:101", "VM 101 docker", model.StateOK), guestChk("pve:vm:102", "VM 102 web", model.StateOK))
		m := e.c.NetworkMap()
		if got := tree(m); got != tc.want+" docker<pve app<docker" {
			t.Errorf("tree %q", got)
		}
		by := map[string]MapNode{}
		for _, n := range m.Nodes {
			by[n.ID] = n
		}
		if n := by["fw"]; n.Guest != "VM 100 fw" || !n.GuestRef || n.GuestOf != "" || n.GuestAt == nil || n.GuestAt.ID != "pve" || n.GuestCheck == nil || n.GuestCheck.Key != "pve:vm:100" {
			t.Errorf("behind %s: %+v", tc.up, n)
		}
		// next to the list of its host a VM is there once
		if n := by["docker"]; n.Guest != "VM 101 docker" || n.GuestRef || n.GuestOf != "" {
			t.Errorf("docker: %+v", n)
		}
		if got := guestNames(by["pve"].Guests); got != "VM 102 web" {
			t.Errorf("guests %q", got)
		}
	}
}

// The VMs of a cluster are told apart by the node they are on now; a single server has no nodes.
func TestNetworkMapHosts(t *testing.T) {
	e := newEnv(t, Options{})
	on := func(node string, c model.Check) model.Check {
		c.Facts = map[string]string{"Knoten": node}
		return c
	}
	e.dev(t, "fw", "", sophos)
	e.dev(t, "pve", "fw", func(d *model.Device) {
		d.Rules = []model.CheckRule{{Match: "pve:vm:100", Mode: model.ModeOff}, {Match: "pve:node:pve3", Mode: model.ModeOff}}
	})
	e.dev(t, "one", "fw", nil)
	poll := func(fw string) {
		e.poll("pve", nil, chk("pve:node:pve1", model.StateOK), chk("pve:node:pve2", model.StateCrit), chk("pve:node:pve3", model.StateOK), chk("pve:node:pve4", model.StateOK),
			on(fw, guestChk("pve:vm:100", "VM 100 fw", model.StateOK)), on("pve1", guestChk("pve:vm:101", "VM 101 web", model.StateOK)), on("pve3", guestChk("pve:ct:102", "CT 102 dns", model.StateOK)))
	}
	e.poll("one", nil, chk("pve:node:solo", model.StateOK), on("solo", guestChk("pve:vm:200", "VM 200 app", model.StateOK)))
	show := func() string {
		var out []string
		for _, n := range e.c.NetworkMap().Nodes {
			s := n.ID + ":"
			for _, h := range n.Hosts {
				s += " " + h.Name + "=" + h.State
				if h.Key == "" {
					s += "?"
				}
			}
			if n.GuestCheck != nil {
				s += " in " + n.GuestCheck.Node
			}
			for _, g := range n.Guests {
				s += " " + g.Key + "@" + g.Node
			}
			out = append(out, s)
		}
		return strings.Join(out, " | ")
	}
	const want = "fw: in %s | one: pve:vm:200@ | pve: pve1=ok pve2=crit pve4=ok pve3=ok? pve:vm:101@pve1 pve:ct:102@pve3"
	for _, node := range []string{"pve1", "pve4"} { // it moves, also without a check of its own
		poll(node)
		if got := show(); got != strings.Replace(want, "%s", node, 1) {
			t.Errorf("on %s:\n got %s\nwant %s", node, got, strings.Replace(want, "%s", node, 1))
		}
	}
}

// A website that has the name of a VM is not that VM, and without the host on the map there is no list.
func TestNetworkMapNoGuestRef(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "fw", "", sophos)
	e.dev(t, "pve", "fw", nil)
	e.dev(t, "alone", "", nil)
	e.dev(t, "utm", "", sophos)
	e.dev(t, "web", "", nil)
	e.change(t, MapChange{Places: map[string]string{"web": PlaceInternet}})
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 web", model.StateOK))
	e.poll("alone", nil, guestChk("pve:vm:200", "VM 200 utm", model.StateOK))
	for _, n := range e.c.NetworkMap().Nodes {
		if n.Guest != "" || n.GuestRef || n.GuestAt != nil {
			t.Errorf("%s: %+v", n.ID, n)
		}
	}
}

// A firewall behind its host is one of the VMs there like any other, until something is behind it.
func TestNetworkMapFirewallBehindHost(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "pve", "", nil)
	e.dev(t, "fw", "pve", sophos)
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 fw", model.StateOK))
	if n := e.c.NetworkMap().Nodes[1]; !n.Router || n.Guest != "VM 100 fw" || n.GuestOf != "pve" {
		t.Errorf("not in the list of its host: %+v", n)
	}
	e.dev(t, "lan", "fw", nil)
	if n := e.c.NetworkMap().Nodes[1]; n.Guest != "VM 100 fw" || n.GuestOf != "" {
		t.Errorf("with something behind it: %+v", n)
	}
}

// A VM whose check is switched off is not on the map, but a device can still be that VM.
func TestNetworkMapGuestOff(t *testing.T) {
	e := newEnv(t, Options{})
	off := func(keys ...string) func(d *model.Device) {
		return func(d *model.Device) {
			for _, k := range keys {
				d.Rules = append(d.Rules, model.CheckRule{Match: k, Mode: model.ModeOff})
			}
		}
	}
	e.dev(t, "pve", "", off("pve:vm:100", "pve:vm:101", "pve:vm:102", "pve:vm:103"))
	e.dev(t, "sw", "", nil)
	e.dev(t, "pve2", "sw", nil)
	e.dev(t, "fw", "pve", sophos)
	e.dev(t, "crm", "pve", nil)
	e.dev(t, "twin", "sw", nil)
	e.poll("pve", nil, guestChk("pve:vm:100", "VM 100 fw", model.StateCrit), guestChk("pve:vm:101", "VM 101 srv-crm", model.StateOK),
		guestChk("pve:vm:102", "VM 102 other", model.StateOK), guestChk("pve:vm:103", "VM 103 twin", model.StateOK), guestChk("pve:vm:104", "VM 104 web", model.StateOK))
	e.poll("pve2", nil, guestChk("pve:vm:203", "VM 203 twin", model.StateOK))
	e.change(t, MapChange{Guests: map[string]string{"crm": "pve:vm:101"}})
	by := map[string]MapNode{}
	for _, n := range e.c.NetworkMap().Nodes {
		by[n.ID] = n
	}
	for id, want := range map[string]string{"fw": "VM 100 fw@pve", "crm": "VM 101 srv-crm@pve", "twin": "VM 203 twin@pve2"} {
		if got := by[id].Guest + "@" + by[id].GuestOf; got != want {
			t.Errorf("%s is %q, want %q", id, got, want)
		}
	}
	// nobody looks at that VM: only the state of the device counts
	if g := by["fw"].GuestCheck; g == nil || g.State != model.StateOK {
		t.Errorf("state of a VM without a check: %+v", g)
	}
	if got := guestNames(by["pve"].Guests); got != "VM 104 web" {
		t.Errorf("listed: %q", got)
	}
	if got := guestNames(by["pve"].GuestsOff); got != "VM 100 fw,VM 101 srv-crm,VM 102 other,VM 103 twin" {
		t.Errorf("to choose from: %q", got)
	}
}

// An attached device is part of its parent, with its dependency and as the place of the monitoring.
func TestNetworkMapAttached(t *testing.T) {
	e := newEnv(t, Options{})
	p := e.pveParent(t)
	e.dev(t, "sw", "", nil)
	kid := e.agentDevice(t, "kid", func(d *model.Device) { d.ParentID, d.DependsOn = p.ID, "sw" })
	if got, want := tree(e.c.NetworkMap()), "sw< "+p.ID+"<sw"; got != want {
		t.Errorf("tree %q, want %q", got, want)
	}
	if errs := e.locate(t, kid, ""); errs != nil {
		t.Fatal(errs)
	}
	if got := e.c.Settings().Location.Device; got != p.ID {
		t.Errorf("place %q, want the parent", got)
	}
	if m := e.c.NetworkMap(); !m.Nodes[1].Monitor {
		t.Errorf("the parent is not marked: %+v", m.Nodes)
	}
}

// The tile has the whole map, but of the devices without a place only their number.
func TestMapTile(t *testing.T) {
	e := newEnv(t, Options{})
	sw := e.agentDevice(t, "switch", nil)
	host := e.agentDevice(t, "host", func(d *model.Device) { d.DependsOn = sw })
	e.agentDevice(t, "alone", nil)
	e.report(t, host, guestChk("pve:vm:101", "VM 101 web", model.StateOK))

	d := e.tile(t, Tile{Kind: TileMap, Devices: []string{sw}, Limit: 3})
	if d.Map == nil || tree(*d.Map) != "switch< host<switch" || guestNames(d.Map.Nodes[1].Guests) != "VM 101 web" {
		t.Fatalf("map: %+v", d.Map)
	}
	if d.Total != 1 || d.Map.Unplaced == nil || len(d.Map.Unplaced) != 0 {
		t.Errorf("without a place: %d, %+v", d.Total, d.Map.Unplaced)
	}

	b, errs, err := e.c.SaveBoard(Board{Name: "TV", Tiles: []Tile{{Kind: TileMap, Devices: []string{sw}, Show: []string{"x"}}, {Kind: TileMap, Flow: "right", Guests: "closed"}, {Kind: TileText, Text: "x", Flow: "right"}}})
	if err != nil || len(errs) > 0 {
		t.Fatalf("save: %v %v", errs, err)
	}
	if m := b.Tiles[0]; m.Flow != "down" || m.Guests != "map" || len(m.Devices) != 0 || m.Show != nil {
		t.Errorf("defaults: %+v", m)
	}
	if m := b.Tiles[1]; m.Flow != "right" || m.Guests != "closed" {
		t.Errorf("chosen: %+v", m)
	}
	if b.Tiles[2].Flow != "" {
		t.Errorf("a text has a direction: %+v", b.Tiles[2])
	}
	if _, errs, _ = e.c.SaveBoard(Board{Name: "x", Tiles: []Tile{{Kind: TileMap, Flow: "up", Guests: "left"}}}); errs["tiles.0.flow"] == "" || errs["tiles.0.guests"] == "" {
		t.Errorf("accepted: %v", errs)
	}
}
