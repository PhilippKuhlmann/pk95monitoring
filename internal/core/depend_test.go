package core

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

var errGone = errors.New("Keine Antwort")

// dev imports a polled device that depends on another one.
func (e *env) dev(t *testing.T, id, on string, mut func(*model.Device)) string {
	t.Helper()
	d := model.Device{ID: id, Name: id, Type: model.TypeSNMP, Host: "192.0.2.7", Enabled: true, DependsOn: on,
		SNMP: &model.SNMPConfig{Version: "2c", Community: "x"}}
	if mut != nil {
		mut(&d)
	}
	if err := e.c.ImportDevice(d); err != nil {
		t.Fatal(err)
	}
	return id
}

// set applies a poll at the current time.
func (e *env) set(id string, up bool) {
	var err error
	if !up {
		err = errGone
	}
	e.c.applyPoll(id, nil, err, nil, e.clk.Now().Unix())
}

// netPoll applies the result of a device that has only a network check.
func (e *env) netPoll(id, state string) {
	e.clk.Add(time.Second)
	e.c.applyPoll(id, nil, nil, []model.Check{chk("net:ping", state)}, e.clk.Now().Unix())
}

// later moves the clock on by d in steps of 30 s, as Run does, polling the devices of up.
func (e *env) later(d time.Duration, up map[string]bool) {
	for t := time.Duration(0); t < d; t += 30 * time.Second {
		e.clk.Add(30 * time.Second)
		for id, ok := range up {
			e.set(id, ok)
		}
		e.c.releaseHeld()
		e.c.renotify()
		e.c.notifyTick()
	}
	e.wait()
}

func (e *env) sent(t *testing.T, what string, want ...string) {
	t.Helper()
	e.wait()
	got := e.rec.titles()
	slices.Sort(got)
	slices.Sort(want)
	if len(got) != len(want) {
		t.Errorf("%s: sent %q, want %q", what, got, want)
	} else {
		for i := range got {
			if !strings.HasPrefix(got[i], want[i]) {
				t.Errorf("%s: sent %q, want %q", what, got, want)
				break
			}
		}
	}
	e.rec.reset()
}

func upAll(ids ...string) map[string]bool {
	m := map[string]bool{}
	for _, id := range ids {
		m[id] = true
	}
	return m
}

func TestDependOnlyCauseNotified(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "switch", "", nil)
	e.dev(t, "ap", "switch", nil)
	e.dev(t, "cam", "ap", nil)
	e.later(time.Minute, upAll("switch", "ap", "cam"))
	e.sent(t, "all up")

	// the devices behind it are noticed first
	e.later(time.Minute, map[string]bool{"switch": true, "cam": false})
	e.sent(t, "cam gone, switch polled before")
	down := map[string]bool{"switch": false, "ap": false, "cam": false}
	e.later(20*time.Minute, down)
	if len(e.rec.msgs) != 1 {
		t.Fatalf("sent %v", e.rec.titles())
	}
	fact := ""
	for _, f := range e.rec.msgs[0].Details.Facts {
		if f.Label == "Dahinter" {
			fact = f.Value
		}
	}
	if fact != "2 Geräte: ap, cam" {
		t.Errorf("devices behind it: %q", fact)
	}
	e.sent(t, "all down", "Kritisch: switch")

	// shown with the reason, causes first
	const why = "Nicht erreichbar wegen „switch“"
	if st := e.c.Status("cam"); st.Message != why || st.State != model.StateCrit {
		t.Errorf("status: %+v", st)
	}
	ov, err := e.c.Overview(t.Context())
	if err != nil || len(ov.Offline) != 3 || ov.Offline[0].DeviceID != "switch" || ov.Offline[0].Cause != "" || ov.Offline[1].Cause != "switch" || ov.Offline[1].Message != why {
		t.Errorf("offline: %v %+v", err, ov.Offline)
	}
	for _, a := range ov.Alerts {
		if (a.DeviceID == "switch") == (a.Message == why) || (a.DeviceID == "switch") == a.Held {
			t.Errorf("alert: %+v", a)
		}
	}
	if dp := e.c.Depends("ap"); dp.On.ID != "switch" || dp.Cause.ID != "switch" || len(dp.Behind) != 1 || dp.Behind[0].ID != "cam" {
		t.Errorf("depends: %+v", dp)
	}

	// everything back: only the cause tells
	e.later(time.Minute, upAll("switch", "ap", "cam"))
	e.sent(t, "back", "Wieder OK: switch")
	e.later(10*time.Minute, upAll("switch", "ap", "cam"))
	e.sent(t, "stays up")
}

// A device that stays away after its upstream came back is notified after the grace period.
func TestDependStaysAway(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "switch", "", nil)
	e.dev(t, "nas", "switch", nil)
	e.later(time.Minute, upAll("switch", "nas"))
	e.later(5*time.Minute, map[string]bool{"switch": false, "nas": false})
	e.sent(t, "down", "Kritisch: switch")
	back := map[string]bool{"switch": true, "nas": false}
	e.later(4*time.Minute, back)
	e.sent(t, "within the grace period", "Wieder OK: switch")
	e.later(2*time.Minute, back)
	if len(e.rec.msgs) == 1 && !strings.Contains(e.rec.msgs[0].Details.Note, "wieder erreichbar, dieses Gerät dahinter aber nicht") {
		t.Errorf("note: %q", e.rec.msgs[0].Details.Note)
	}
	e.sent(t, "still away", "Kritisch: nas")
	e.later(10*time.Minute, back)
	e.sent(t, "only once")
	e.later(time.Minute, upAll("switch", "nas"))
	e.sent(t, "back", "Wieder OK: nas")
}

// The upstream is fine: the alert comes as soon as it was seen, and without news of it in time, too.
func TestDependUpstreamUp(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "switch", "", nil)
	e.dev(t, "nas", "switch", nil)
	e.later(time.Minute, upAll("switch", "nas"))
	e.later(time.Minute, map[string]bool{"nas": false})
	e.sent(t, "switch not polled since")
	e.later(30*time.Second, map[string]bool{"nas": false, "switch": true})
	e.sent(t, "switch seen", "Kritisch: nas")
	e.later(time.Minute, upAll("switch", "nas"))
	e.sent(t, "back", "Wieder OK: nas")

	e.later(3*time.Minute, map[string]bool{"nas": false})
	e.sent(t, "waiting for the switch")
	e.later(3*time.Minute, map[string]bool{"nas": false})
	e.sent(t, "no news", "Kritisch: nas")
}

// An agent behind a device that is down; other checks alert on their own.
func TestDependAgent(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "fw", "", nil)
	id := e.agentDevice(t, "srv", func(d *model.Device) { d.DependsOn = "fw" })
	e.set("fw", true)
	e.report(t, id, diskCheck(97))
	e.sent(t, "disk", "Kritisch: srv – Festplatte")
	for range 12 {
		e.later(30*time.Second, map[string]bool{"fw": false})
		e.c.checkSilence()
	}
	if st := e.c.Status(id); st.State != model.StateCrit || !strings.Contains(st.Message, "wegen „fw“") {
		t.Fatalf("status %+v", st)
	}
	e.sent(t, "firewall down", "Kritisch: fw")
}

// An upstream nobody would hear of must not swallow the alert.
func TestDependSilentUpstream(t *testing.T) {
	for name, mut := range map[string]func(*model.Device){
		"disabled":  func(d *model.Device) { d.Enabled = false },
		"no alerts": func(d *model.Device) { d.NoAlerts = true },
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, Options{})
			e.dev(t, "switch", "", mut)
			e.dev(t, "nas", "switch", nil)
			e.later(time.Minute, upAll("switch", "nas"))
			e.later(2*time.Minute, map[string]bool{"switch": false, "nas": false})
			e.sent(t, "down", "Kritisch: nas")
		})
	}
	t.Run("quiet network check", func(t *testing.T) {
		e := newEnv(t, Options{})
		router := e.dev(t, "router", "", func(d *model.Device) {
			d.Type, d.SNMP, d.AutoAccept = model.TypeNet, nil, true
			d.Rules = []model.CheckRule{{Match: "net:*", Mode: model.ModeQuiet}}
		})
		e.dev(t, "nas", "router", nil)
		e.set("nas", true)
		e.netPoll(router, model.StateOK)
		e.netPoll(router, model.StateCrit)
		if st := e.c.Status(router); len(st.Checks) != 1 || st.Checks[0].Muted != model.StateCrit || isDown(st) {
			t.Fatalf("router: %+v", st)
		}
		e.later(time.Minute, map[string]bool{"nas": false})
		e.sent(t, "down", "Kritisch: nas")
	})
	t.Run("network checks", func(t *testing.T) { // the same with a check that alerts
		e := newEnv(t, Options{})
		net := func(d *model.Device) { d.Type, d.SNMP, d.AutoAccept = model.TypeNet, nil, true }
		router, web := e.dev(t, "router", "", net), e.dev(t, "web", "router", net)
		for _, s := range []string{model.StateOK, model.StateCrit} {
			e.netPoll(web, s)
			e.netPoll(router, s)
		}
		e.later(10*time.Minute, nil)
		e.sent(t, "down", "Kritisch: router")
		ov, err := e.c.Overview(t.Context())
		if err != nil || len(ov.Problems) != 2 {
			t.Fatalf("%v %+v", err, ov.Problems)
		}
		for _, l := range ov.Problems {
			if (l.DeviceID == web) != (l.Cause == router && l.Message == "Nicht erreichbar wegen „router“") {
				t.Errorf("line %+v", l)
			}
		}
	})
	t.Run("maintenance", func(t *testing.T) { // planned: nobody is told
		e := newEnv(t, Options{})
		e.dev(t, "switch", "", nil)
		e.dev(t, "nas", "switch", nil)
		e.later(time.Minute, upAll("switch", "nas"))
		if _, err := e.c.SetMaintenance("switch", e.clk.Now().Add(time.Hour).Unix(), ""); err != nil {
			t.Fatal(err)
		}
		e.later(10*time.Minute, map[string]bool{"switch": false, "nas": false})
		e.sent(t, "maintenance")
	})
	t.Run("deleted", func(t *testing.T) {
		e := newEnv(t, Options{})
		e.dev(t, "switch", "", nil)
		e.dev(t, "nas", "switch", nil)
		e.later(time.Minute, upAll("switch", "nas"))
		e.later(2*time.Minute, map[string]bool{"switch": false, "nas": false})
		e.sent(t, "down", "Kritisch: switch")
		if err := e.c.DeleteDevice("switch"); err != nil {
			t.Fatal(err)
		}
		if d, _ := e.c.Device("nas"); d.DependsOn != "" {
			t.Errorf("still depends on %q", d.DependsOn)
		}
		e.later(30*time.Second, map[string]bool{"nas": false})
		e.sent(t, "deleted", "Kritisch: nas")
	})
	t.Run("loop", func(t *testing.T) { // stored somehow: counts as no dependency
		e := newEnv(t, Options{})
		e.dev(t, "a", "b", nil)
		e.dev(t, "b", "a", nil)
		e.later(time.Minute, upAll("a", "b"))
		e.later(2*time.Minute, map[string]bool{"a": false, "b": false})
		e.sent(t, "loop", "Kritisch: a", "Kritisch: b")
	})
}

// A restart in the middle of an outage keeps what is held, and the alert when it stays away.
func TestDependRestart(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "switch", "", nil)
	e.dev(t, "nas", "switch", nil)
	e.later(time.Minute, upAll("switch", "nas"))
	e.later(2*time.Minute, map[string]bool{"switch": false, "nas": false})
	e.sent(t, "down", "Kritisch: switch")
	e.c.persist(true)
	e = e.restart(t)
	e.later(5*time.Minute, map[string]bool{"switch": false, "nas": false})
	e.sent(t, "after the restart")
	e.later(6*time.Minute, map[string]bool{"switch": true, "nas": false})
	e.sent(t, "nas stays away", "Wieder OK: switch", "Kritisch: nas")
}

// A device with network checks only is down when all of them fail.
func TestDependNetChecks(t *testing.T) {
	st := func(states ...string) (s model.DeviceStatus) {
		for i, x := range states {
			s.Checks = append(s.Checks, model.CheckStatus{Check: model.Check{Key: "net:" + string(rune('a'+i)), State: x}})
		}
		return s
	}
	for _, x := range []struct {
		st   model.DeviceStatus
		want bool
	}{{st(), false}, {st("crit"), true}, {st("crit", "ok"), false}, {st("crit", "unknown"), false}, {st("crit", "crit"), true}} {
		if got := isDown(x.st); got != x.want {
			t.Errorf("%+v: %v", x.st.Checks, got)
		}
	}
	quiet := st("ok", "crit")
	quiet.Checks[0].Mode, quiet.Checks[0].Muted = model.ModeQuiet, model.StateCrit
	if !isDown(quiet) {
		t.Error("a quiet check hides the outage")
	}
}

func TestSetDepends(t *testing.T) {
	e := newEnv(t, Options{})
	e.dev(t, "fw", "", nil)
	e.dev(t, "switch", "", nil)
	e.dev(t, "nas", "", nil)
	kid := e.agentDevice(t, "agent", nil)
	if _, errs, err := e.c.Attach("nas", kid, ""); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if n, errs, err := e.c.SetDepends([]string{"switch"}, "fw"); n != 1 || len(errs) > 0 || err != nil {
		t.Fatal(n, errs, err)
	}
	if n, errs, err := e.c.SetDepends([]string{"nas", "switch"}, "fw"); n != 1 || len(errs) > 0 || err != nil {
		t.Fatal(n, errs, err)
	}
	if dp := e.c.Depends(kid); dp.On == nil || dp.On.ID != "fw" || !dp.Inherited {
		t.Errorf("attached device: %+v", dp)
	}
	for _, x := range []struct {
		ids []string
		on  string
	}{{[]string{"fw"}, "fw"}, {[]string{"fw"}, "switch"}, {[]string{"nas", "fw"}, "switch"}, {[]string{"fw"}, "agent"}, {[]string{"nas"}, "agent"}, {[]string{"nas"}, "gone"}} {
		if n, errs, _ := e.c.SetDepends(x.ids, x.on); n != 0 || errs["depends_on"] == "" {
			t.Errorf("%v on %s: %d %v", x.ids, x.on, n, errs)
		}
	}
	d, _ := e.c.Device("fw")
	d.DependsOn = "nas"
	if _, errs, _ := e.c.SaveDevice(d); errs["depends_on"] == "" {
		t.Errorf("saved a loop: %v", errs)
	}
	d.DependsOn = ""
	if _, errs, err := e.c.SaveDevice(d); len(errs) > 0 || err != nil {
		t.Errorf("save: %v %v", errs, err)
	}
}
