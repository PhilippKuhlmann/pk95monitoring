package unifi

import (
	"context"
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

func TestFailedAreasArePartial(t *testing.T) {
	protect := []string{"unifi:nvr", "unifi:disk:", "unifi:cam:"}
	for _, tc := range []struct {
		path   string
		status int
		want   []string
		state  string // of the console
	}{
		{"/stat/health", 500, []string{"unifi:wan:default"}, model.StateOK},
		{"/stat/device", 500, []string{"unifi:dev:", "unifi:wan:default"}, model.StateUnknown},
		{"/proxy/network/", 502, []string{"unifi:dev:", "unifi:wan:"}, model.StateUnknown}, // Network restarts
		{"/proxy/protect/", 503, protect, model.StateOK},
		{"/proxy/protect/", 500, protect, model.StateOK},
	} {
		c, srv, d := setup(t)
		mustCollect(t, c, d)
		srv.Fail(tc.status, tc.path)
		cs, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, tc.want...)
		for _, p := range tc.want {
			if hasPrefix(cs, p) {
				t.Errorf("%s: %s is shown", tc.path, p)
			}
		}
		if k := byKey(cs)["unifi:console"]; k.State != tc.state {
			t.Errorf("%s: console %+v", tc.path, k)
		}
		if hasPrefix(cs, "unifi:cam:") == hasPrefix(cs, "unifi:dev:") && tc.path != "/stat/health" {
			t.Errorf("%s: the other application is missing", tc.path)
		}
		srv.SetHook(nil)
		mustCollect(t, c, d)
	}
}

func TestConsoleWithoutOneApplication(t *testing.T) {
	c, srv, d := setup(t)
	srv.Fail(http.StatusBadGateway, "/proxy/network/") // a UNVR: never had Network
	if cs := mustCollect(t, c, d); !hasPrefix(cs, "unifi:cam:") {
		t.Error("cameras are missing")
	}
	c.Forget(d.ID)
	srv.Fail(http.StatusServiceUnavailable, "/proxy/protect/")
	if cs := mustCollect(t, c, d); !hasPrefix(cs, "unifi:dev:") || hasPrefix(cs, "unifi:protect") {
		t.Error("console without Protect")
	}
	c.Forget(d.ID)
	srv.Fail(http.StatusBadGateway, "/proxy/")
	if cs, err := c.Collect(context.Background(), d); err == nil {
		t.Errorf("neither application answers: %d checks", len(cs))
	}
}

func TestAnswerWithoutData(t *testing.T) {
	c, srv, d := setup(t)
	mustCollect(t, c, d)
	for _, body := range []string{`{}`, `{"meta":{"rc":"error","msg":"api.err.Busy"},"data":[]}`} {
		srv.Answer("/stat/device", body)
		_, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, "unifi:dev:", "unifi:wan:default")
	}
	srv.Answer("/proxy/protect/", `{}`)
	cs, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err, "unifi:nvr", "unifi:disk:", "unifi:cam:")
	if hasPrefix(cs, "unifi:nvr") {
		t.Error("an empty answer became a missing recording disk")
	}
	srv.Answer("/stat/device", `{"meta":{"rc":"ok"},"data":[]}`) // really no devices
	if cs := mustCollect(t, c, d); hasPrefix(cs, "unifi:dev:") {
		t.Error("devices")
	}
}

func TestUnknownSite(t *testing.T) {
	c, srv, d := setup(t)
	cfg := srv.Config()
	cfg.Site = "Filiale"
	d.UniFi = &cfg
	const want = "Standort „Filiale“ gibt es auf der Konsole nicht (vorhanden: Default)"
	if _, err := c.Collect(context.Background(), d); err == nil || err.Error() != want {
		t.Errorf("collect: %v", err)
	}
	if _, err := Test(context.Background(), srv.Host(), cfg); err == nil || err.Error() != want {
		t.Errorf("test: %v", err)
	}
	cfg.Site = "DEFAULT"
	if res, err := Test(context.Background(), srv.Host(), cfg); err != nil || res.Devices != 5 {
		t.Errorf("site by description: %+v %v", res, err)
	}
}

func TestLogout(t *testing.T) {
	c, srv, d := setup(t)
	for range 3 {
		if _, err := Test(context.Background(), srv.Host(), srv.Config()); err != nil {
			t.Fatal(err)
		}
	}
	bad := srv.Config()
	bad.Site = "x"
	_, _ = Test(context.Background(), srv.Host(), bad)
	if n := srv.Sessions(); n != 0 || srv.Logins() != 4 {
		t.Errorf("%d of %d sessions left after connection tests", n, srv.Logins())
	}
	mustCollect(t, c, d)
	if n := srv.Sessions(); n != 1 {
		t.Fatalf("%d sessions while polling", n)
	}
	c.Forget(d.ID)
	for i := 0; srv.Sessions() != 0; i++ {
		if i > 200 {
			t.Fatal("the session of a deleted device stays open")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestConnectionTestReportsFailure(t *testing.T) {
	_, srv, _ := setup(t)
	srv.Fail(http.StatusInternalServerError, "/proxy/protect/")
	if res, err := Test(context.Background(), srv.Host(), srv.Config()); err == nil || !strings.Contains(err.Error(), "UniFi Protect") {
		t.Errorf("%+v %v", res, err)
	}
	if n := srv.Sessions(); n != 0 {
		t.Errorf("%d sessions left", n)
	}
}

func TestInfiniteNumbers(t *testing.T) {
	c, srv, d := setup(t)
	for _, v := range []string{"Inf", "-Infinity", "NaN", "1e999"} {
		srv.Answer("/stat/device", fmt.Sprintf(`{"meta":{"rc":"ok"},"data":[{"mac":"74:ac:b9:11:22:01","name":"gw","type":"udm","state":1,"adopted":true,"system-stats":{"cpu":%q,"mem":"40"}}]}`, v))
		for _, ch := range mustCollect(t, c, d) {
			for _, m := range ch.Metrics {
				if m.Name == "cpu.usage" {
					t.Errorf("%s: %s %v", v, ch.Key, m.Value)
				}
			}
		}
	}
}
