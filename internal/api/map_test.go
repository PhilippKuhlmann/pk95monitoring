package api

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

func TestMapAPI(t *testing.T) {
	e := rolesEnv(t)
	hash, _ := hashPassword(testPass)
	e.s.C.St.CreateUserRole("chef", hash, store.RoleAdmin)
	e.s.C.St.CreateUserRole("leser", hash, store.RoleViewer)
	admin, viewer := e.loginAs(t, "chef", testPass), e.loginAs(t, "leser", testPass)
	for id, on := range map[string]string{"sw": "", "host": "sw", "nas": ""} {
		if err := e.s.C.ImportDevice(model.Device{ID: id, Name: id, Type: model.TypeSNMP, Host: "192.0.2.9", DependsOn: on, SNMP: &model.SNMPConfig{Version: "2c"}}); err != nil {
			t.Fatal(err)
		}
	}
	if w := e.as(viewer, "PUT", "/api/settings", `{"location":{"device":"host"}}`); w.Code != 403 {
		t.Errorf("viewer: %d", w.Code)
	}
	if w := e.as(admin, "PUT", "/api/settings", `{"location":{"device":"gone"}}`); w.Code != 422 || !strings.Contains(w.Body.String(), "location.device") {
		t.Errorf("unknown device: %d %s", w.Code, w.Body)
	}
	if l := e.s.C.Settings().Location; l.Device != "demo-pve" || l.Guest == "" {
		t.Errorf("place in the demo: %+v", l)
	}
	// The VM of the old place goes with it.
	if w := e.as(admin, "PUT", "/api/settings", `{"location":{"device":"host"}}`); w.Code != 200 {
		t.Fatalf("set: %d %s", w.Code, w.Body)
	}
	// Other sections leave the place alone.
	if w := e.as(admin, "PUT", "/api/settings", `{"report":{}}`); w.Code != 200 || e.s.C.Settings().Location.Device != "host" {
		t.Errorf("other section: %d, location %+v", w.Code, e.s.C.Settings().Location)
	}
	w := e.as(viewer, "GET", "/api/map", "")
	var m core.NetworkMap
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil || w.Code != 200 {
		t.Fatalf("map: %d %v", w.Code, err)
	}
	at := func(m core.NetworkMap, id string) int {
		return slices.IndexFunc(m.Nodes, func(n core.MapNode) bool { return n.ID == id })
	}
	if sw, host := at(m, "sw"), at(m, "host"); sw < 0 || host < sw || m.Nodes[host].Up != "sw" || !m.Nodes[host].Monitor || !m.Nodes[sw].Loose ||
		!slices.ContainsFunc(m.Unplaced, func(n core.MapNode) bool { return n.ID == "nas" }) {
		t.Errorf("map: %s", w.Body)
	}
	if i := at(m, "demo-web"); i < 0 || !m.Nodes[i].Internet {
		t.Errorf("website of the demo: %s", w.Body)
	}

	// Order and places are for administrators.
	if w := e.as(viewer, "PUT", "/api/map", `{"order":["sw"]}`); w.Code != 403 {
		t.Errorf("viewer changes the map: %d", w.Code)
	}
	if w := e.as(admin, "PUT", "/api/map", `{"places":{"nas":"moon"}}`); w.Code != 422 || !strings.Contains(w.Body.String(), `"place"`) {
		t.Errorf("unknown place: %d %s", w.Code, w.Body)
	}
	if w := e.as(admin, "PUT", "/api/map", `{"sides":{"sw":"left"}}`); w.Code != 422 || !strings.Contains(w.Body.String(), `"side"`) {
		t.Errorf("unknown side: %d %s", w.Code, w.Body)
	}
	w = e.as(admin, "PUT", "/api/map", `{"order":["sw","demo-sophos"],"sides":{"sw":"right"},"places":{"nas":"router"}}`)
	m = core.NetworkMap{}
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil || w.Code != 200 || m.Nodes[0].ID != "sw" || m.Nodes[0].Side != core.SideRight || m.Nodes[1].ID != "demo-sophos" || at(m, "nas") < 0 || !m.Ordered {
		t.Errorf("change: %d %s", w.Code, w.Body)
	}
}
