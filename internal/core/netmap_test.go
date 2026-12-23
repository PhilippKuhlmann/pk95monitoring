package core

import (
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

// tree renders a map as "id<up", with "?" for a node whose way from the monitoring is not known.
func tree(m NetworkMap) string {
	var out []string
	for _, n := range m.Nodes {
		s := n.ID + "<" + n.Up
		if n.Loose {
			s += "?"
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

func TestNetworkMap(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "fw", "", nil)
	e.dev(t, "sw", "fw", nil)
	e.dev(t, "pve", "sw", nil)
	e.dev(t, "nas", "sw", nil)
	e.dev(t, "branch", "", nil)
	e.dev(t, "printer", "branch", nil)
	e.dev(t, "lonely", "", nil)

	// without a place the monitoring is in front of whatever nothing is in front of
	m := e.c.NetworkMap()
	if got, want := tree(m), "branch< printer<branch fw< sw<fw nas<sw pve<sw"; got != want {
		t.Errorf("no place: %q, want %q", got, want)
	}
	if got := unplaced(m); got != "lonely" {
		t.Errorf("unplaced: %q", got)
	}

	// from the host of the monitoring on, the same lines lead to the switch and then to the firewall
	if errs := e.locate(t, "pve", ""); errs != nil {
		t.Fatal(errs)
	}
	m = e.c.NetworkMap()
	if got, want := tree(m), "pve< sw<pve fw<sw nas<sw branch<? printer<branch"; got != want {
		t.Errorf("on pve: %q, want %q", got, want)
	}
	// a host without any dependency is on the map as well
	e.locate(t, "lonely", "")
	if m = e.c.NetworkMap(); !strings.HasPrefix(tree(m), "lonely< branch<?") || unplaced(m) != "" {
		t.Errorf("on lonely: %q, unplaced %q", tree(m), unplaced(m))
	}

	// a deleted host counts as no place, and other settings can still be saved
	if err := e.c.DeleteDevice("lonely"); err != nil {
		t.Fatal(err)
	}
	if m = e.c.NetworkMap(); m.Location.Device != "" || !strings.HasPrefix(tree(m), "branch< ") {
		t.Errorf("deleted: %+v %q", m.Location, tree(m))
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
	// the monitoring placed on the device of the VM itself: its host comes next
	e.locate(t, "sql01", "")
	if m = e.c.NetworkMap(); tree(m) != "sql01< pve<sql01" || strings.Contains(guestNames(m.Nodes[1].Guests), "sql01") {
		t.Errorf("on sql01: %q, guests %q", tree(m), guestNames(m.Nodes[1].Guests))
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
	if got, want := tree(e.c.NetworkMap()), p.ID+"< sw<"+p.ID; got != want {
		t.Errorf("tree %q, want %q", got, want)
	}
}
