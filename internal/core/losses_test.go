package core

import (
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
)

func (r *recorder) last() notify.Message {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.msgs[len(r.msgs)-1]
}

func nvme(errs float64) model.Check {
	return model.Check{Key: "smart:S1", Name: "Platte 990 PRO (S1)", State: model.StateOK, Message: "SMART PASSED",
		Metrics: []model.Metric{{Name: "disk.media_errors", Instance: "S1", Value: errs}, {Name: "disk.reallocated", Instance: "S1"}}}
}

// An acknowledged alert comes back when there are more errors, although its severity is the same.
func TestRisingErrorsReportAgain(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "pbs01", nil)
	step := func(ch model.Check) model.Alert {
		t.Helper()
		e.clk.Add(2 * time.Hour)
		e.report(t, id, ch)
		e.wait()
		a, _ := e.st.ActiveAlerts()
		if len(a) != 1 {
			t.Fatalf("alerts %+v", a)
		}
		return a[0]
	}
	ack := func(a model.Alert) {
		t.Helper()
		if err := e.c.AckAlert(a.ID, "admin", AckOptions{}); err != nil {
			t.Fatal(err)
		}
	}
	ack(step(nvme(1)))
	if a := step(nvme(1)); a.AckedBy != "admin" || len(e.rec.titles()) != 1 {
		t.Fatalf("same count: %+v %v", a, e.rec.titles())
	}
	a := step(nvme(5))
	if a.AckedBy != "" || a.Counters["disk.media_errors\x00S1"] != 5 || len(e.rec.titles()) != 2 {
		t.Fatalf("more errors: %+v %v", a, e.rec.titles())
	}
	if m := e.rec.last(); !strings.Contains(m.Body, "Medienfehler von 1 auf 5 gestiegen") {
		t.Errorf("message %q", m.Body)
	}
	// Within an hour further errors wait; an acknowledgement covers what is there by then.
	e.clk.Add(10 * time.Minute)
	e.report(t, id, nvme(6))
	e.wait()
	if n := len(e.rec.titles()); n != 2 {
		t.Fatalf("reported within the pause: %v", e.rec.titles())
	}
	ack(a)
	if a := step(nvme(6)); a.AckedBy != "admin" {
		t.Fatalf("acknowledged errors reported: %+v", a)
	}
	// Another counter of the same disk, after a restart of the server.
	c2, err := New(e.st, Options{AgentDir: t.TempDir(), Version: "1.2.0"})
	if err != nil {
		t.Fatal(err)
	}
	c2.Now, c2.Notify, c2.settings = e.clk.Now, e.rec.send, e.c.settings
	e.c = c2
	if a := step(nvme(6)); a.AckedBy != "admin" {
		t.Fatalf("restart ends the acknowledgement: %+v", a)
	}
	ch := nvme(6)
	ch.Metrics[1].Value = 3
	if a := step(ch); a.AckedBy != "" {
		t.Fatalf("new kind of error: %+v", a)
	}
	if m := e.rec.last(); !strings.Contains(m.Body, "Neu zugewiesene Sektoren") || strings.Contains(m.Body, "Medienfehler") {
		t.Errorf("message %q", m.Body)
	}
}

// Alerts from before the counters were stored keep their acknowledgement.
func TestRisingErrorsOldAlert(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "pbs01", nil)
	e.report(t, id, nvme(1))
	for _, oa := range e.c.open {
		oa.a.Counters, oa.a.AckedBy = nil, "admin"
	}
	e.clk.Add(2 * time.Hour)
	e.report(t, id, nvme(1))
	e.wait()
	for _, oa := range e.c.open {
		if oa.a.AckedBy != "admin" || oa.a.Counters["disk.media_errors\x00S1"] != 1 {
			t.Errorf("alert %+v", oa.a)
		}
	}
}

func TestLostValues(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "pbs01", nil)
	lost := model.Check{Key: "smart:S1", Name: "Platte 990 PRO (S1)", State: model.StateUnknown, Message: "SMART nicht verfügbar", Unreadable: true}
	get := func(d time.Duration, ch model.Check) model.CheckStatus {
		t.Helper()
		e.clk.Add(d)
		e.report(t, id, ch)
		return mustCheck(t, e.c.Status(id), "smart:S1")
	}
	// Never readable (RAID controller): no warning, however long.
	get(0, lost)
	if cs := get(5*time.Hour, lost); cs.State != model.StateUnknown || cs.LostSince != 0 {
		t.Fatalf("never readable: %+v", cs)
	}
	// Readable before: the last values count for two hours, so the alert stays open …
	get(time.Minute, nvme(1))
	if cs := get(time.Minute, lost); cs.State != model.StateWarn || len(cs.Metrics) != 2 || cs.LostSince == 0 {
		t.Fatalf("just lost: %+v", cs)
	}
	get(time.Minute, nvme(0))
	if cs := get(time.Minute, lost); cs.State != model.StateOK {
		t.Fatalf("just lost, healthy: %+v", cs)
	}
	// … then the check warns until they are back.
	for range 2 {
		if cs := get(3*time.Hour, lost); cs.State != model.StateWarn || !strings.Contains(cs.Reason, "nicht mehr lesbar") || len(cs.Metrics) != 0 {
			t.Fatalf("lost: %+v", cs)
		}
	}
	if cs := get(time.Minute, nvme(0)); cs.State != model.StateOK || cs.LostSince != 0 {
		t.Fatalf("back: %+v", cs)
	}
}

// A web page that times out between two slow answers is not fine again: without a value the
// verdict of the threshold waits for the next one.
func TestMissingValueIsNotGood(t *testing.T) {
	e := newEnv(t, Options{})
	d, fields, err := e.c.SaveDevice(model.Device{Name: "Web", Type: model.TypeNet, Host: "192.0.2.2", Enabled: true,
		Checks: []model.NetCheck{{ID: "web", Type: model.NetHTTP, Target: "http://192.0.2.2/", Name: "Webseite"}}})
	if err != nil || len(fields) > 0 {
		t.Fatal(err, fields)
	}
	key := d.Checks[0].Key()
	poll := func(state string, ms ...float64) string {
		t.Helper()
		ch := metricCheck(key, "Webseite")
		ch.State = state
		for _, v := range ms {
			ch.Metrics = append(ch.Metrics, model.Metric{Name: "http.time", Value: v, Unit: "ms"})
		}
		e.clk.Add(time.Minute)
		e.c.applyPoll(d.ID, nil, nil, []model.Check{ch}, e.clk.Now().Unix())
		e.wait()
		return mustCheck(t, e.c.Status(d.ID), key).State
	}
	recovered := func() (n int) {
		for _, s := range e.rec.titles() {
			if strings.HasPrefix(s, "Wieder OK") {
				n++
			}
		}
		return n
	}
	ok, warn, crit, unknown := model.StateOK, model.StateWarn, model.StateCrit, model.StateUnknown
	poll(ok, 6000)
	if s := poll(ok, 6000); s != warn {
		t.Fatalf("slow: %s", s)
	}
	for _, gap := range []string{crit, unknown} {
		if s := poll(gap); s != gap {
			t.Errorf("without a value: %s, want the state of the check %s", s, gap)
		}
		if s := poll(ok, 6000); s != warn || recovered() != 0 {
			t.Errorf("slow again after %s: %s, %v", gap, s, e.rec.titles())
		}
	}
	// A milder state without a value is not made worse by the old verdict.
	poll(ok, 20000)
	if s := poll(ok, 20000); s != crit {
		t.Fatalf("very slow: %s", s)
	}
	if s := poll(warn); s != warn {
		t.Errorf("warning without a value: %s", s)
	}
	// A good value ends it, and so does a check that is fine without one (a guest shut down).
	if s := poll(ok, 100); s != ok || recovered() != 1 {
		t.Errorf("fast: %s, %v", s, e.rec.titles())
	}
	poll(ok, 6000)
	poll(ok, 6000)
	if s := poll(ok); s != ok || recovered() != 2 {
		t.Errorf("fine without a value: %s, %v", s, e.rec.titles())
	}
	if s := poll(ok, 6000); s != ok {
		t.Errorf("first slow value: %s", s)
	}
}

// A critical disk that does not answer any more stays critical, also after lostGrace.
func TestLostValuesStayCritical(t *testing.T) {
	failed := nvme(0)
	failed.State, failed.Message = model.StateCrit, "SMART FAILED – Platte tauschen"
	gone := func(ch model.Check) model.Check {
		ch.State, ch.Message, ch.Metrics, ch.Unreadable = model.StateUnknown, "Derzeit nicht lesbar", nil, true
		return ch
	}
	for name, bad := range map[string]model.Check{"by its threshold": diskCheck(98), "by itself": failed} {
		e := newEnv(t, Options{})
		id := e.agentDevice(t, "srv", nil)
		step := func(d time.Duration, ch model.Check) model.CheckStatus {
			t.Helper()
			e.clk.Add(d)
			e.report(t, id, ch)
			e.wait()
			return mustCheck(t, e.c.Status(id), bad.Key)
		}
		step(time.Minute, bad)
		if cs := step(time.Minute, bad); cs.State != model.StateCrit {
			t.Fatalf("%s: %+v", name, cs)
		}
		for _, d := range []time.Duration{time.Minute, time.Hour, 3 * time.Hour, 24 * time.Hour} {
			cs := step(d, gone(bad))
			if cs.State != model.StateCrit {
				t.Errorf("%s: %s after %s: %s", name, cs.State, d, cs.Reason)
			}
			if d > time.Hour && !strings.Contains(cs.Reason, "nicht mehr lesbar") {
				t.Errorf("%s: reason %q", name, cs.Reason)
			}
		}
		if a, _ := e.st.ActiveAlerts(); len(a) != 1 || a[0].Severity != model.StateCrit || len(e.rec.titles()) != 1 {
			t.Errorf("%s: alerts %+v, sent %v", name, a, e.rec.titles())
		}
		good := bad
		if name == "by itself" {
			good = nvme(0)
		} else {
			good = diskCheck(40)
		}
		if cs := step(time.Minute, good); cs.State != model.StateOK {
			t.Errorf("%s: back: %+v", name, cs)
		}
	}
}
