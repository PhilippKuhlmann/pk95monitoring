package api

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/store"
)

// The answer of the maintenance route hides from an operator what GET hides.
func TestOperatorMaintenanceHidesAccess(t *testing.T) {
	e := rolesEnv(t)
	hash, _ := hashPassword(testPass)
	if _, err := e.s.C.St.CreateUserRole("bediener", hash, store.RoleOperator); err != nil {
		t.Fatal(err)
	}
	sess := e.loginAs(t, "bediener", testPass)
	keys := []string{`"token_id"`, `"username"`, `"client_id"`, `"has_secret"`, `"has_password"`, `"has_community"`}
	for _, d := range e.s.C.Devices() {
		get := e.as(sess, "GET", "/api/devices/"+d.ID, "").Body.String()
		w := e.as(sess, "POST", "/api/devices/"+d.ID+"/maintenance", `{"until":0,"note":""}`)
		if w.Code != 200 {
			t.Fatalf("%s: %d %s", d.Name, w.Code, w.Body)
		}
		for _, k := range keys {
			if strings.Contains(w.Body.String(), k) && !strings.Contains(get, k) {
				t.Errorf("%s (%s): %s in the answer", d.Name, d.Type, k)
			}
		}
	}
}

// Naming another address and account with every try slows down, too.
func TestSpoofedClientSlowsDown(t *testing.T) {
	e := rolesEnv(t)
	try := func(i int) time.Duration {
		r := httptest.NewRequest("POST", "/api/login", strings.NewReader(fmt.Sprintf(`{"username":"u%d","password":"wrong-password"}`, i)))
		r.RemoteAddr = "192.168.10.77:5555"
		r.Header.Set("X-PK95", "1")
		r.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", i+1))
		w := httptest.NewRecorder()
		start := time.Now()
		e.s.ServeHTTP(w, r)
		if w.Code != http.StatusUnauthorized { // never refused: it may be the proxy of everybody
			t.Fatalf("try %d: %d", i, w.Code)
		}
		return time.Since(start)
	}
	for range maxFails {
		e.s.failed(softKey("peer:192.168.10.77"))
	}
	e.s.slowDown = 1500 * time.Millisecond
	if d := try(1); d < e.s.slowDown {
		t.Fatalf("not slowed down: %s", d)
	}
}

func TestWriteJSONNotEncodable(t *testing.T) {
	w := httptest.NewRecorder()
	writeJSON(w, http.StatusOK, map[string]any{"value": math.NaN()})
	var out struct{ Error string }
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || w.Code != 500 || out.Error == "" {
		t.Fatalf("%d %q %v", w.Code, w.Body, err)
	}
}

func TestDeviceConflictAndFolderRename(t *testing.T) {
	e := rolesEnv(t)
	sess := e.loginAs(t, DemoUser, DemoPassword)
	get := func(id string) map[string]any {
		var out struct{ Device map[string]any }
		if err := json.Unmarshal(e.as(sess, "GET", "/api/devices/"+id, "").Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		return out.Device
	}
	var id, group string
	for _, d := range e.s.C.Devices() {
		if d.Group != "" && d.Type == "agent" && !strings.Contains(d.Group, "/") {
			id, group = d.ID, d.Group
			break
		}
	}
	if id == "" {
		t.Fatal("no agent in a folder in the sample data")
	}
	d := get(id)
	body, _ := json.Marshal(d)
	if w := e.as(sess, "PUT", "/api/devices/"+id, string(body)); w.Code != 200 {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	if w := e.as(sess, "PUT", "/api/devices/"+id, string(body)); w.Code != 409 || !strings.Contains(w.Body.String(), "geändert") {
		t.Fatalf("second save: %d %s", w.Code, w.Body)
	}
	rename := func(from, to string) *httptest.ResponseRecorder {
		b, _ := json.Marshal(map[string]string{"from": from, "to": to})
		return e.as(sess, "POST", "/api/folders/rename", string(b))
	}
	if w := rename(group, " / "); w.Code != 422 || !strings.Contains(w.Body.String(), `"group"`) {
		t.Fatalf("empty name: %d %s", w.Code, w.Body)
	}
	if w := rename("gibt es nicht", "x"); w.Code != 404 {
		t.Fatalf("unknown folder: %d %s", w.Code, w.Body)
	}
	if w := rename(group, "Neuer Name"); w.Code != 200 || !strings.Contains(w.Body.String(), `"devices":`) {
		t.Fatalf("rename: %d %s", w.Code, w.Body)
	}
	if g := get(id)["group"]; g != "Neuer Name" {
		t.Fatalf("group %v", g)
	}
}
