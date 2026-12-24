package core

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/model"
)

func (e *env) icon(id string) string { ic, _ := e.c.DeviceIcon(id); return ic }

func TestDeviceIcon(t *testing.T) {
	e := newEnv(t, Options{})
	profile := func(p string) func(*model.Device) { return func(d *model.Device) { d.SNMP.Profile = p } }
	e.dev(t, "printer", "", profile(snmp.ProfilePrinter))
	e.dev(t, "fw", "", sophos)
	e.dev(t, "auto", "", profile(snmp.ProfileAuto))
	for id, want := range map[string]string{"printer": IconPrinter, "fw": IconFirewall, "auto": IconNetwork} {
		if got := e.icon(id); got != want {
			t.Errorf("%s: %q, want %q", id, got, want)
		}
	}
	// the detected profile
	for name, want := range map[string]string{"NAS": IconNAS, "USV": IconUPS, "UniFi-Switch": IconSwitch, "Drucker": IconPrinter, "Allgemein": IconNetwork, "?": IconNetwork} {
		ck := chk("snmp:system", model.StateOK)
		ck.Facts = map[string]string{"Profil": name}
		e.poll("auto", nil, ck)
		if got := e.icon("auto"); got != want {
			t.Errorf("profile %s: %q, want %q", name, got, want)
		}
	}
	e.change(t, MapChange{Places: map[string]string{"auto": PlaceRouter}})
	if got := e.icon("auto"); got != IconFirewall {
		t.Errorf("router on the map: %q", got)
	}

	// a chosen one wins, in every view
	if n, errs, err := e.c.SetIcon([]string{"auto", "gone"}, IconCamera); n != 1 || errs != nil || err != nil {
		t.Fatal(n, errs, err)
	}
	if ic, auto := e.c.DeviceIcon("auto"); ic != IconCamera || auto != IconFirewall {
		t.Errorf("chosen: %q, %q", ic, auto)
	}
	for _, r := range e.c.Rows() {
		if r.ID == "auto" && r.Icon != IconCamera {
			t.Errorf("row: %q", r.Icon)
		}
	}
	m := e.c.NetworkMap()
	for _, n := range slices.Concat(m.Nodes, m.Unplaced) {
		if n.ID == "auto" && (n.IconSet != IconCamera || n.IconAuto != IconFirewall) {
			t.Errorf("map: %q, %q", n.IconSet, n.IconAuto)
		}
	}
	e.poll("auto", nil, chk("x", model.StateCrit))
	if _, _, problems, _ := e.c.dashboard(e.c.Now().Unix(), nil); len(problems) != 1 || problems[0].Icon != IconCamera {
		t.Errorf("problems: %+v", problems)
	}
	if _, errs, _ := e.c.SetIcon([]string{"auto"}, "unicorn"); errs["icon"] == "" {
		t.Error("an unknown symbol was accepted")
	}
	d, _ := e.c.Device("auto")
	d.Icon = "unicorn"
	if _, errs, _ := e.c.SaveDevice(d); errs["icon"] == "" {
		t.Error("an unknown symbol was saved with the device")
	}
	if e.c.SetIcon([]string{"auto"}, ""); e.icon("auto") != IconFirewall {
		t.Errorf("back to automatic: %q", e.icon("auto"))
	}
}

// An attached device shows the symbol of the device it is part of, unless it has its own.
func TestDeviceIconAttached(t *testing.T) {
	e := newEnv(t, Options{})
	p := e.pveParent(t)
	kid := e.agentDevice(t, "kid", func(d *model.Device) { d.ParentID = p.ID })
	if got := e.icon(kid); got != IconServer {
		t.Errorf("attached: %q", got)
	}
	e.c.SetIcon([]string{p.ID}, IconCloud)
	if got := e.icon(kid); got != IconCloud {
		t.Errorf("chosen at the parent: %q", got)
	}
	e.c.SetIcon([]string{kid}, IconLaptop)
	if e.icon(kid) != IconLaptop || e.icon(p.ID) != IconCloud {
		t.Errorf("own: %q, parent %q", e.icon(kid), e.icon(p.ID))
	}
}

// The UI has a name and a drawing for every symbol, and offers no other one.
func TestIconsInUI(t *testing.T) {
	js, err := os.ReadFile("../../web/checks.js") // SYMBOLS
	if err != nil {
		t.Fatal(err)
	}
	drawings, err := os.ReadFile("../../web/helpers.js") // ICONS
	if err != nil {
		t.Fatal(err)
	}
	_, rest, _ := strings.Cut(string(js), "const SYMBOLS = {")
	block, _, _ := strings.Cut(rest, "};")
	var got []string
	for _, m := range regexp.MustCompile(`(\w+): \["[^"]+", "([\w-]+)"\]`).FindAllStringSubmatch(block, -1) {
		got = append(got, m[1])
		if !strings.Contains(string(drawings), "\n\""+m[2]+"\": \"M") {
			t.Errorf("%s: no drawing %q", m[1], m[2])
		}
	}
	if !slices.Equal(got, deviceIcons) {
		t.Errorf("UI %v\nserver %v", got, deviceIcons)
	}
	for typ := range typeIcons {
		if !slices.Contains(deviceIcons, typeIcons[typ]) {
			t.Errorf("%s: unknown symbol", typ)
		}
	}
}
