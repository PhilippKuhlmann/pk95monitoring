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
	if r.To != t0+10*h || len(r.Devices) != 2 {
		t.Fatalf("report %+v", r)
	}
	d := r.Devices[0] // least available first
	if d.ID != web || d.Covered != 10*h || d.Downtime != 2*h || d.Outages != 2 || d.Longest != h || d.Alerts != 6 || d.ProblemTime != 6*h ||
		d.Impaired != h || d.Impairments != 1 || d.Notes != 3 {
		t.Fatalf("web01 %+v", d)
	}
	if math.Abs(d.Availability-70) > 1e-9 { // 2 h down, 1 h impaired: a critical CPU or a full-ish disk do not count
		t.Fatalf("availability %v", d.Availability)
	}
	if len(d.Checks) != 4 || d.Checks[0].Key != "svc:W3SVC" || !d.Checks[0].Critical || d.Checks[0].Crit != h+h/2 ||
		d.Checks[1].Key != "cpu" || d.Checks[1].Critical || d.Checks[1].Crit != 2*h || d.Checks[3].Key != "disk:/" || d.Checks[3].Warn != 2*h || d.Checks[3].Longest != 2*h ||
		d.Checks[2].Key != "mem" || d.Checks[2].Crit != h/2 || d.Checks[2].Warn != h {
		t.Fatalf("checks %+v", d.Checks)
	}
	if db := r.Devices[1]; db.Availability != 100 || db.Alerts != 0 || len(db.Checks) != 0 {
		t.Fatalf("db01 %+v", db)
	}
	if r.Availability == nil || math.Abs(*r.Availability-85) > 1e-9 || r.Outages != 2 || r.Downtime != 2*h || r.Alerts != 6 ||
		r.Impaired != h || r.Impairments != 1 || r.Notes != 3 {
		t.Fatalf("totals %+v", r)
	}

	// marked as not business-critical, the stopped service is only a note
	dev, _ := e.c.Device(web)
	dev.Impact = []model.ImpactRule{{Match: "svc:*", Impact: model.ImpactLow}}
	if _, errs, err := e.c.SaveDevice(dev); err != nil || len(errs) > 0 {
		t.Fatal(err, errs)
	}
	if r, _ := e.c.Report(context.Background(), t0-5*h, t0+20*h); r.Devices[0].Impaired != 0 || r.Devices[0].Notes != 4 || math.Abs(r.Devices[0].Availability-80) > 1e-9 {
		t.Fatalf("not critical %+v", r.Devices[0])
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
