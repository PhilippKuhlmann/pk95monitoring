package core

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

func TestReport(t *testing.T) {
	e := newEnv(t, Options{})
	t0 := e.clk.Now().Unix()
	web := e.agentDevice(t, "web01", nil)
	e.agentDevice(t, "db01", nil)
	h := int64(3600)
	add := func(dev, key, name, sev string, from, to int64) {
		t.Helper()
		id, err := e.st.OpenAlert(model.Alert{DeviceID: dev, DeviceName: dev, CheckKey: key, CheckName: name, Severity: sev, Started: t0 + from})
		if err != nil {
			t.Fatal(err)
		}
		if to != 0 { // 0 = still open
			if err := e.st.CloseAlert(id, t0+to); err != nil {
				t.Fatal(err)
			}
		}
	}
	add(web, reachKey, "Erreichbarkeit", model.StateCrit, 1*h, 2*h) // outage 1 h
	add(web, reachKey, "Erreichbarkeit", model.StateCrit, 9*h, 0)   // still down: 1 h until now
	add(web, "disk:/", "Festplatte /", model.StateWarn, 3*h, 5*h)   // problems 3–5 h …
	add(web, "cpu", "CPU", model.StateCrit, 4*h, 6*h)               // … and 4–6 h: 3 h together
	add(web, "cpu", "CPU", model.StateCrit, -5*h, -4*h)             // before the period
	// a business-critical service, stopped from 1:30 to 3 h: impaired only after the outage (2–3 h)
	add(web, "svc:W3SVC", "Dienst WWW", model.StateCrit, h+h/2, 3*h)
	// a container stopped 6–7 h: its own row, the host does not count it
	add(web, "docker:ct:app", "Container app", model.StateCrit, 6*h, 7*h)
	// a business-critical check critical only by a threshold (e.g. CPU of a Hyper-V host): a note
	thr := model.Alert{DeviceID: web, DeviceName: web, CheckKey: "hv:host", CheckName: "Hyper-V", Severity: model.StateCrit, Started: t0 + 5*h,
		Metrics: []model.AlertMetric{{Name: "cpu.usage"}}}
	thr.NoteCritCause(false)
	if !thr.CritThreshold {
		t.Fatal("threshold cause not noted")
	}
	thr.ID, _ = e.st.OpenAlert(thr)
	if err := e.st.CloseAlert(thr.ID, t0+6*h); err != nil {
		t.Fatal(err)
	}
	// a warning from 7 h, critical from 7:30 to 8 h, a warning again until 8:30
	worse := model.Alert{DeviceID: web, DeviceName: web, CheckKey: "mem", CheckName: "RAM", Severity: model.StateWarn, Started: t0 + 7*h}
	worse.ID, _ = e.st.OpenAlert(worse)
	for _, x := range []struct {
		state string
		at    int64
	}{{model.StateCrit, 7*h + h/2}, {model.StateWarn, 8 * h}} {
		worse.SetState(x.state, "", t0+x.at)
		if err := e.st.UpdateAlert(worse); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.st.CloseAlert(worse.ID, t0+8*h+h/2); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(10 * time.Hour)

	r, err := e.c.Report(context.Background(), t0-5*h, t0+20*h) // starts before the devices, ends after now
	if err != nil {
		t.Fatal(err)
	}
	if r.To != t0+10*h || len(r.Devices) != 3 {
		t.Fatalf("report %+v", r)
	}
	d := r.Devices[0] // least available first
	if d.ID != web || d.Guest != "" || d.Covered != 10*h || d.Downtime != 2*h || d.Outages != 2 || d.Longest != h || d.Alerts != 7 || d.ProblemTime != 6*h ||
		d.Impaired != h || d.Impairments != 1 || d.Notes != 4 {
		t.Fatalf("web01 %+v", d)
	}
	if math.Abs(d.Availability-70) > 1e-9 { // 2 h down, 1 h impaired: a critical CPU or a full-ish disk do not count
		t.Fatalf("availability %v", d.Availability)
	}
	if len(d.Checks) != 5 || d.Checks[0].Key != "svc:W3SVC" || !d.Checks[0].Critical || d.Checks[0].Crit != h+h/2 || d.Checks[0].Counted != h+h/2 ||
		d.Checks[1].Key != "cpu" || d.Checks[1].Critical || d.Checks[1].Crit != 2*h || d.Checks[1].Counted != 0 ||
		d.Checks[2].Key != "hv:host" || !d.Checks[2].Critical || d.Checks[2].Crit != h || d.Checks[2].Counted != 0 ||
		d.Checks[3].Key != "mem" || d.Checks[3].Crit != h/2 || d.Checks[3].Warn != h ||
		d.Checks[4].Key != "disk:/" || d.Checks[4].Warn != 2*h || d.Checks[4].Longest != 2*h {
		t.Fatalf("checks %+v", d.Checks)
	}
	ct := r.Devices[1] // the container: 1 h stopped of 10 h
	if ct.ID != web || ct.Guest != "docker:ct:app" || ct.Name != "Container app" || ct.Host != "web01" || ct.Downtime != h || ct.Outages != 1 ||
		ct.Impaired != 0 || math.Abs(ct.Availability-90) > 1e-9 || len(ct.Checks) != 1 || ct.Checks[0].Counted != h {
		t.Fatalf("container %+v", ct)
	}
	if db := r.Devices[2]; db.Availability != 100 || db.Alerts != 0 || len(db.Checks) != 0 {
		t.Fatalf("db01 %+v", db)
	}
	if r.Availability == nil || math.Abs(*r.Availability-(70+90+100)/3.0) > 1e-9 || r.Outages != 3 || r.Downtime != 3*h || r.Alerts != 8 ||
		r.Impaired != h || r.Impairments != 1 || r.Notes != 4 {
		t.Fatalf("totals %+v", r)
	}

	// marked as not business-critical, the stopped service is only a note
	dev, _ := e.c.Device(web)
	dev.Impact = []model.ImpactRule{{Match: "svc:*", Impact: model.ImpactLow}, {Match: "docker:ct:app", Impact: model.ImpactLow}}
	if _, errs, err := e.c.SaveDevice(dev); err != nil || len(errs) > 0 {
		t.Fatal(err, errs)
	}
	r, _ = e.c.Report(context.Background(), t0-5*h, t0+20*h)
	if d := r.Devices[0]; d.Guest != "" || d.Impaired != 0 || d.Notes != 5 || math.Abs(d.Availability-80) > 1e-9 {
		t.Fatalf("not critical %+v", d)
	}
	for _, d := range r.Devices[1:] { // the test container: a note, 100 %
		if d.Guest == "docker:ct:app" && (d.Availability != 100 || d.Notes != 1 || d.Outages != 0 || !d.Test) {
			t.Fatalf("test container %+v", d)
		}
	}

	// a test system: not even its outages count
	dev, _ = e.c.Device(web)
	dev.Impact, dev.Test = nil, true
	if _, errs, err := e.c.SaveDevice(dev); err != nil || len(errs) > 0 {
		t.Fatal(err, errs)
	}
	r, _ = e.c.Report(context.Background(), t0-5*h, t0+20*h)
	for _, d := range r.Devices {
		if d.ID == web && (d.Availability != 100 || d.Outages != 0 || d.Impairments != 0 || !d.Test) {
			t.Fatalf("test system %+v", d)
		}
		if d.ID == web && d.Guest == "" && d.Notes != 7 {
			t.Fatalf("test system notes %+v", d)
		}
	}

	// A device created after the period is left out; bad periods are errors.
	if r, _ := e.c.Report(context.Background(), t0-5*h, t0-h); len(r.Devices) != 0 || r.Availability != nil {
		t.Fatalf("before creation %+v", r)
	}
	for _, p := range [][2]int64{{t0, t0}, {t0 + h, t0}, {t0 - 401*24*h, t0}} {
		if _, err := e.c.Report(context.Background(), p[0], p[1]); !errors.Is(err, ErrReportPeriod) {
			t.Errorf("period %v: %v", p, err)
		}
	}
}

// Nothing is known about devices that are switched off or raise no alerts: as 100 % they would
// hide the outage of the others.
func TestReportLeavesOutSilentDevices(t *testing.T) {
	e := newEnv(t, Options{})
	t0 := e.clk.Now().Unix()
	e.agentDevice(t, "down", nil)
	e.agentDevice(t, "off", func(d *model.Device) { d.Enabled = false })
	e.agentDevice(t, "mute", func(d *model.Device) { d.NoAlerts = true })
	if _, err := e.st.OpenAlert(model.Alert{DeviceID: "down", DeviceName: "down", CheckKey: reachKey, CheckName: "Erreichbarkeit", Severity: model.StateCrit, Started: t0}); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(10 * time.Hour)
	r, err := e.c.Report(context.Background(), t0, t0+36000)
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Devices) != 1 || r.Devices[0].ID != "down" || r.Availability == nil || *r.Availability != 0 || r.LeftOut != 2 {
		t.Fatalf("report %+v", r)
	}
	m, err := e.c.ReportMessage(context.Background(), e.clk.Now())
	if err != nil {
		t.Fatal(err)
	}
	facts := map[string]string{}
	for _, f := range m.Details.Facts {
		facts[f.Label] = f.Value
	}
	if facts["Geräte"] != "1" || facts["Nicht enthalten"] != "2 Geräte (deaktiviert oder „Keine Alarme“)" {
		t.Fatalf("facts %+v", facts)
	}
}
