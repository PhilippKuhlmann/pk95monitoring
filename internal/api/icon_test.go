package api

import (
	"strings"
	"testing"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

func TestIconAPI(t *testing.T) {
	e := rolesEnv(t)
	hash, _ := hashPassword(testPass)
	e.s.C.St.CreateUserRole("chef", hash, store.RoleAdmin)
	e.s.C.St.CreateUserRole("leser", hash, store.RoleViewer)
	admin, viewer := e.loginAs(t, "chef", testPass), e.loginAs(t, "leser", testPass)
	if err := e.s.C.ImportDevice(model.Device{ID: "cam", Name: "cam", Type: model.TypeSNMP, Host: "192.0.2.9", SNMP: &model.SNMPConfig{Version: "2c"}}); err != nil {
		t.Fatal(err)
	}
	body := `{"ids":["cam"],"icon":"camera"}`
	if w := e.as(viewer, "POST", "/api/devices/icon", body); w.Code != 403 {
		t.Errorf("viewer: %d", w.Code)
	}
	if w := e.as(admin, "POST", "/api/devices/icon", body); w.Code != 200 || w.Body.String() != "{\"changed\":1}\n" {
		t.Errorf("set: %d %s", w.Code, w.Body)
	}
	if w := e.as(admin, "POST", "/api/devices/icon", `{"ids":["cam"],"icon":"\"><b>"}`); w.Code != 422 {
		t.Errorf("unknown: %d %s", w.Code, w.Body)
	}
	if w := e.as(viewer, "GET", "/api/devices/cam", ""); !strings.Contains(w.Body.String(), `"icon":"camera","icon_auto":"network"`) {
		t.Errorf("detail: %s", w.Body)
	}
}
