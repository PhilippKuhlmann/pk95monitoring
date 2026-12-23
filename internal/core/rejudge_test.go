package core

import (
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

// A changed threshold shows at once, for one device and for all, and so does its alert.
func TestThresholdsApplyAtOnce(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, diskCheck(50), model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: model.StateOK, Message: "Text",
		Metrics: []model.Metric{{Name: "updates.pending", Value: 4}, {Name: "updates.security", Value: 2}}})
	e.wait()
	expect := func(what, key, state string, open int) {
		t.Helper()
		e.wait()
		if cs := mustCheck(t, e.c.Status(id), key); cs.State != state || cs.Since > e.clk.Now().Unix() {
			t.Errorf("%s: %+v", what, cs)
		}
		if len(e.c.open) != open {
			t.Errorf("%s: open %v", what, activeKeys(e))
		}
	}
	device := func(thr ...model.Threshold) {
		t.Helper()
		e.clk.Add(time.Second)
		d, _ := e.c.Device(id)
		d.Thresholds = thr
		if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
			t.Fatal(err, fields)
		}
	}
	all := func(change func(*Settings)) {
		t.Helper()
		e.clk.Add(time.Second)
		s := e.c.Settings()
		change(&s)
		if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
			t.Fatal(errs, err)
		}
	}
	expect("security updates", "updates", model.StateWarn, 1)
	device(model.Threshold{Metric: "updates.security", Disabled: true})
	expect("only information", "updates", model.StateInfo, 0)
	if e.c.Status(id).State != model.StateOK {
		t.Errorf("device %s", e.c.Status(id).State)
	}
	device()
	expect("back to the default", "updates", model.StateWarn, 1)
	all(func(s *Settings) { s.Thresholds = []model.Threshold{{Metric: "updates.security", Disabled: true}} })
	expect("information for all", "updates", model.StateInfo, 0)
	all(func(s *Settings) { s.Thresholds = []model.Threshold{{Metric: "updates.pending", Warn: ptr(1)}} })
	expect("warning for all", "updates", model.StateWarn, 1)
	all(func(s *Settings) { s.Thresholds = nil; s.Notify.MinSeverity = "critical" })
	expect("default for all", "updates", model.StateWarn, 1)

	// The other check was not touched: neither its state nor since when.
	since := mustCheck(t, e.c.Status(id), "disk:/").Since
	device(model.Threshold{Metric: "updates.security", Disabled: true})
	if cs := mustCheck(t, e.c.Status(id), "disk:/"); cs.Since != since || cs.State != model.StateOK {
		t.Errorf("disk %+v", cs)
	}
	device(model.Threshold{Metric: "disk.usage", Warn: ptr(40), Crit: ptr(45)})
	expect("disk", "disk:/", model.StateCrit, 2)
}

// One value counts once towards "n times in a row", however often the threshold is saved.
func TestThresholdChangeCountsValueOnce(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, diskCheck(50))
	for _, warn := range []float64{40, 41, 42, 43} {
		d, _ := e.c.Device(id)
		d.Thresholds = []model.Threshold{{Metric: "disk.usage", Warn: ptr(warn), Count: 3}}
		if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
			t.Fatal(err, fields)
		}
		if cs := mustCheck(t, e.c.Status(id), "disk:/"); cs.State != model.StateOK || cs.Pending != 1 {
			t.Fatalf("warn %v: %+v", warn, cs)
		}
	}
	for i, want := range []string{model.StateOK, model.StateWarn} {
		e.clk.Add(time.Minute)
		e.report(t, id, diskCheck(50))
		if cs := mustCheck(t, e.c.Status(id), "disk:/"); cs.State != want {
			t.Errorf("report %d: %+v", i, cs)
		}
	}
}

// Without current values there is nothing to judge: a silent device keeps "no data", and a device
// that is switched off raises no alert.
func TestThresholdChangeWithoutCurrentValues(t *testing.T) {
	e := newEnv(t, Options{})
	silent, off := e.agentDevice(t, "silent", nil), e.agentDevice(t, "off", nil)
	e.report(t, silent, diskCheck(50))
	e.report(t, off, diskCheck(50))
	d, _ := e.c.Device(off)
	d.Enabled = false
	if _, fields, err := e.c.SaveDevice(d); err != nil || len(fields) > 0 {
		t.Fatal(err, fields)
	}
	e.clk.Add(time.Hour)
	e.c.checkSilence()
	if cs := mustCheck(t, e.c.Status(silent), "disk:/"); cs.State != model.StateUnknown {
		t.Fatalf("silent: %+v", cs)
	}
	s := e.c.Settings()
	s.Thresholds = []model.Threshold{{Metric: "disk.usage", Warn: ptr(40)}}
	if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	e.wait()
	if cs := mustCheck(t, e.c.Status(silent), "disk:/"); cs.State != model.StateUnknown {
		t.Errorf("silent: %+v", cs)
	}
	if cs := mustCheck(t, e.c.Status(off), "disk:/"); cs.State != model.StateOK {
		t.Errorf("off: %+v", cs)
	}
	if keys := activeKeys(e); len(keys) != 1 { // only that the agent is silent
		t.Errorf("open %v", keys)
	}
}
