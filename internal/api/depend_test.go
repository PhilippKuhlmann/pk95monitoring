package api

import (
	"encoding/json"
	"testing"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

func TestDependsAPI(t *testing.T) {
	e := rolesEnv(t)
	hash, _ := hashPassword(testPass)
	e.s.C.St.CreateUserRole("chef", hash, store.RoleAdmin)
	e.s.C.St.CreateUserRole("leser", hash, store.RoleViewer)
	admin, viewer := e.loginAs(t, "chef", testPass), e.loginAs(t, "leser", testPass)
	for _, id := range []string{"sw", "nas", "cam"} {
		if err := e.s.C.ImportDevice(model.Device{ID: id, Name: id, Type: model.TypeSNMP, Host: "192.0.2.9", SNMP: &model.SNMPConfig{Version: "2c"}}); err != nil {
			t.Fatal(err)
		}
	}
	body := `{"ids":["nas","cam","gone"],"depends_on":"sw"}`
	if w := e.as(viewer, "POST", "/api/devices/depends", body); w.Code != 403 {
		t.Errorf("viewer: %d", w.Code)
	}
	if w := e.as(admin, "POST", "/api/devices/depends", body); w.Code != 200 || w.Body.String() != "{\"changed\":2}\n" {
		t.Errorf("set: %d %s", w.Code, w.Body)
	}
	if w := e.as(admin, "POST", "/api/devices/depends", `{"ids":["sw"],"depends_on":"nas"}`); w.Code != 422 {
		t.Errorf("loop: %d %s", w.Code, w.Body)
	}
	var out struct{ Depends core.Depends }
	w := e.as(viewer, "GET", "/api/devices/sw", "")
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Depends.Behind) != 2 || out.Depends.Behind[0].ID != "cam" || out.Depends.On != nil {
		t.Errorf("detail: %s", w.Body)
	}
}
