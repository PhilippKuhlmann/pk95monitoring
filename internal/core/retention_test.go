package core

import (
	"context"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// The settings decide how long events and ended alerts stay; 0 means the default, never "delete all".
func TestRetentionOfEventsAndAlerts(t *testing.T) {
	e := newEnv(t, Options{})
	e.c.Now = time.Now
	ctx := context.Background()
	ago := func(days int) int64 { return time.Now().AddDate(0, 0, -days).Unix() }
	for _, d := range []int{5, 20, 170, 200} {
		if _, err := e.st.AddEvent(store.Event{TS: ago(d), Severity: "info", Source: "t", Title: "alt"}); err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []int{50, 200, 500} {
		id, err := e.st.OpenAlert(model.Alert{DeviceID: "d", CheckKey: "cpu", Severity: model.StateWarn, Started: ago(d) - 60})
		if err != nil {
			t.Fatal(err)
		}
		if err := e.st.CloseAlert(id, ago(d)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := e.st.OpenAlert(model.Alert{DeviceID: "d", CheckKey: "ram", Severity: model.StateWarn, Started: ago(900)}); err != nil {
		t.Fatal(err)
	}
	check := func(when string, events, alerts int) {
		t.Helper()
		e.c.prune()
		n := 0
		evs, _ := e.st.Events(ctx, "", 0, 100)
		for _, ev := range evs {
			if ev.Title == "alt" {
				n++
			}
		}
		list, _ := e.st.Alerts(ctx, store.AlertQuery{})
		if n != events || len(list) != alerts {
			t.Errorf("%s: %d events, %d alerts, want %d and %d", when, n, len(list), events, alerts)
		}
	}
	e.c.settings.General.RetentionEventDays, e.c.settings.General.RetentionAlertDays = 0, 0
	check("default", 3, 3) // the open alert stays however old it is
	s := e.c.Settings()
	s.General.RetentionEventDays, s.General.RetentionAlertDays = 10, 100
	if f, err := e.c.SaveSettings(s); err != nil || len(f) > 0 {
		t.Fatal(f, err)
	}
	check("shorter", 1, 2)
	s.General.RetentionEventDays, s.General.RetentionAlertDays = 6, 89
	if f, _ := e.c.SaveSettings(s); f["general.retention_event_days"] == "" || f["general.retention_alert_days"] == "" {
		t.Errorf("errors %v", f)
	}
}
