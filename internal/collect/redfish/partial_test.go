package redfish

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/collect/partialtest"
	"pk95monitoring/internal/model"
)

func hasPrefix(list []model.Check, prefix string) bool {
	for _, ch := range list {
		if strings.HasPrefix(ch.Key, prefix) {
			return true
		}
	}
	return false
}

func TestFailedResourcesArePartial(t *testing.T) {
	const store = "/Storage/RAID.Integrated.1-1"
	drives, vols := "rf:drive:"+raid+":", "rf:vol:"+raid+":"
	for _, tc := range []struct {
		name, path string
		want       []string
	}{
		{"power", "/Power", []string{"rf:power"}},
		{"thermal", "/Thermal", []string{"rf:fans", "rf:temps"}},
		{"chassis", "/redfish/v1/Chassis", []string{"rf:power", "rf:fans", "rf:temps"}},
		{"storage list", "/Systems/System.Embedded.1/Storage", []string{"rf:ctrl:", "rf:vol:", "rf:drive:"}},
		{"storage", store, []string{"rf:ctrl:", "rf:vol:", "rf:drive:"}},
		{"volumes", store + "/Volumes", []string{vols}},
		{"volume", store + "/Volumes/Disk.Virtual.1", []string{vols}},
		{"drive", store + "/Drives/Disk.Bay.4", []string{drives}},
	} {
		srv, c, d := setup(t)
		srv.Fail(http.StatusInternalServerError, tc.path)
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, tc.want...)
		m := byKey(checks)
		if m["rf:memory"].State != model.StateOK {
			t.Errorf("%s: the readable parts are missing", tc.name)
		}
		if (tc.name == "drive" || tc.name == "volumes") && !hasPrefix(checks, "rf:ctrl:"+raid) {
			t.Errorf("%s: the controller check is missing", tc.name)
		}
		// nothing of the failure is cached
		srv.SetHook(nil)
		checks, err = c.Collect(context.Background(), d)
		partialtest.Want(t, err)
		for _, p := range append(tc.want, drives+"Disk.Bay.4") {
			if !hasPrefix(checks, p) {
				t.Errorf("%s: %s is missing after the failure", tc.name, p)
			}
		}
	}

	// what the controller does not have is no failure
	srv, c, d := setup(t)
	srv.Fail(http.StatusNotFound, "/Power", "/Thermal", store+"/Volumes")
	_, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
}

// A known fault that cannot be read for a moment is no unexplained fault of the server.
func TestRollupWhileUnreadable(t *testing.T) {
	srv, c, d := setup(t)
	if _, err := c.Collect(context.Background(), d); err != nil { // power supply 2 is critical
		t.Fatal(err)
	}
	srv.Fail(http.StatusInternalServerError, "/Power")
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err, "rf:power")
	if s := byKey(checks)["rf:system"]; s.State != model.StateOK {
		t.Errorf("system %+v", s)
	}
	srv.Fail(http.StatusNotFound, "/Power") // gone for good: now the overall health counts
	checks, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if s := byKey(checks)["rf:system"]; s.State != model.StateCrit {
		t.Errorf("system without the power resource %+v", s)
	}
}

// Two chassis with power supplies, of which one cannot be read.
func TestOneOfTwoChassisFails(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetPSU2("OK")
	second := func(fail bool) func(w http.ResponseWriter, r *http.Request) bool {
		return func(w http.ResponseWriter, r *http.Request) bool {
			switch {
			case strings.HasSuffix(r.URL.Path, "RAID.Integrated.1-1/Power"):
				if fail {
					w.WriteHeader(http.StatusInternalServerError)
				} else {
					fmt.Fprint(w, `{"PowerSupplies":[{"Name":"PS3","Status":{"State":"Enabled","Health":"OK"}}]}`)
				}
			case strings.HasPrefix(r.URL.Path, "/redfish/v1/Chassis/Enclosure"):
				fmt.Fprintf(w, `{"Id":"E","Power":{"@odata.id":%q}}`, r.URL.Path+"/Power")
			default:
				return false
			}
			return true
		}
	}
	srv.SetHook(second(false))
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if p := byKey(checks)["rf:power"]; p.State != model.StateOK || !strings.HasPrefix(p.Message, "3 Netzteile") {
		t.Fatalf("both chassis %+v", p)
	}
	srv.SetHook(second(true))
	checks, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if p := byKey(checks)["rf:power"]; p.State != model.StateUnknown || !strings.Contains(p.Message, "teilweise nicht lesbar") {
		t.Errorf("one chassis must not be ok for both: %+v", p)
	}
	srv.SetPSU2("Critical")
	checks, _ = c.Collect(context.Background(), d)
	if p := byKey(checks)["rf:power"]; p.State != model.StateCrit {
		t.Errorf("the fault in the readable chassis is lost: %+v", p)
	}
}

func TestCachedStorageIsCopied(t *testing.T) {
	_, c, d := setup(t)
	key := "rf:drive:" + raid + ":Disk.Bay.4:Enclosure.Internal.0-1:" + raid
	for range 3 {
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err)
		ch := byKey(checks)[key]
		if ch.Metrics[0].Value != 96 || ch.Facts["Restlebensdauer"] != "4 %" {
			t.Fatalf("the caller changed the cache: %+v", ch)
		}
		ch.Metrics[0].Value, ch.Facts["Restlebensdauer"] = 1, "x" // as the core does
	}
}

func TestDuplicateDrivesAndLongLists(t *testing.T) {
	srv, c, d := setup(t)
	links := make([]map[string]string, 70)
	for i := range links {
		links[i] = map[string]string{"@odata.id": fmt.Sprintf("/redfish/v1/x/Drives/%d", i)}
	}
	srv.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		switch {
		case strings.HasSuffix(r.URL.Path, "/Storage/RAID.Integrated.1-1"):
			_ = json.NewEncoder(w).Encode(map[string]any{"Id": "R", "Drives": links})
		case strings.HasPrefix(r.URL.Path, "/redfish/v1/x/Drives/"): // every enclosure numbers from 0
			health := "OK"
			if strings.HasSuffix(r.URL.Path, "/12") {
				health = "Critical"
			}
			fmt.Fprintf(w, `{"Id":"0","Name":"Disk 0","Status":{"State":"Enabled","Health":%q}}`, health)
		default:
			return false
		}
		return true
	})
	for range 2 {
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err)
		m := byKey(checks)
		if len(m) != len(checks) {
			t.Fatalf("%d checks with %d keys", len(checks), len(m))
		}
		if m["rf:drive:R:0"].State != model.StateOK || m["rf:drive:R:0 (13)"].State != model.StateCrit {
			t.Errorf("the failed drive changed its key")
		}
		if h := m["rf:ctrl:R"].Facts["Hinweis"]; h != "Nur 64 von 70 Platten ausgewertet" {
			t.Errorf("hint %q", h)
		}
	}
}

func TestPagedMembers(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		if !strings.HasSuffix(r.URL.Path, "/Volumes") {
			return false
		}
		first, next := "Disk.Virtual.0", `,"Members@odata.nextLink":"`+r.URL.Path+`?$skip=1"`
		if r.URL.RawQuery != "" {
			first, next = "Disk.Virtual.1", ""
		}
		fmt.Fprintf(w, `{"Members":[{"@odata.id":"%s/%s:RAID.Integrated.1-1"}],"Members@odata.count":2%s}`, r.URL.Path, first, next)
		return true
	})
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if m := byKey(checks); m["rf:ctrl:"+raid].Message != "2 Volumes · 5 Platten" || !hasPrefix(checks, "rf:vol:"+raid+":Disk.Virtual.1") {
		t.Errorf("second page not read: %+v", m["rf:ctrl:"+raid])
	}
}

func TestOddHealthAndThresholds(t *testing.T) {
	if st, _ := health(status{State: "Enabled", Health: "Degraded"}); st != model.StateUnknown {
		t.Errorf("unknown health is %s", st)
	}
	if st, _ := health(status{State: "Enabled"}); st != model.StateOK {
		t.Errorf("no health is %s", st)
	}
	ch := tempCheck(thermal{Temperatures: []tempSensor{{Name: "CPU", ReadingCelsius: num{40, true}, UpperCrit: num{0, true}}}})
	if ch.State != model.StateOK {
		t.Errorf("threshold 0 means none: %+v", ch)
	}
}

func TestStorageFailureKeepsNoOldTree(t *testing.T) {
	srv, c, d := setup(t)
	now := time.Now()
	c.now = func() time.Time { return now }
	if _, err := c.Collect(context.Background(), d); err != nil {
		t.Fatal(err)
	}
	srv.Fail(0, "/Drives/")
	_, err := c.Collect(context.Background(), d) // still cached
	partialtest.Want(t, err)
	now = now.Add(storageTTL + time.Second)
	_, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err, "rf:drive:"+raid+":")
}
