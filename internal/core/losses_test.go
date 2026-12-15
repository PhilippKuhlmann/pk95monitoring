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
