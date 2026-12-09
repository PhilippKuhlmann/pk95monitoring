package core

import (
	"strings"
	"testing"
	"time"
)

// With a notification delay a new alert is shown at once, but notified only when it is still
// open after the delay; one that ends before is never notified (no alert mail, no "Wieder OK").
func TestNotifyDelay(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "web01", nil)
	e.c.settings.General.NotifyDelayMin = 5
	e.report(t, id, diskCheck(40))

	// fixed within the delay: shown as alert, never notified
	e.report(t, id, diskCheck(92))
	active, _ := e.st.ActiveAlerts()
	if len(active) != 1 || !active[0].Held {
		t.Fatalf("held alert: %+v", active)
	}
	e.clk.Add(3 * time.Minute)
	e.c.releaseHeld()
	e.report(t, id, diskCheck(97)) // escalates: still not notified
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(40))
	e.wait()
	if got := e.rec.titles(); len(got) != 0 {
		t.Fatalf("notified within the delay: %v", got)
	}
	if active, _ := e.st.ActiveAlerts(); len(active) != 0 {
		t.Fatalf("alert still open: %+v", active)
	}

	// still bad after the delay: one notification with the state it has then
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(92))
	started := e.clk.Now().Unix()
	e.clk.Add(2 * time.Minute)
	e.report(t, id, diskCheck(97))
	e.c.releaseHeld()
	e.c.renotify()
	e.c.notifyTick()
	e.wait()
	if got := e.rec.titles(); len(got) != 0 {
		t.Fatalf("notified before the delay: %v", got)
	}
	e.clk.Add(3 * time.Minute)
	e.c.releaseHeld()
	e.c.releaseHeld()
	e.wait()
	if got := e.rec.titles(); len(got) != 1 || got[0] != "Kritisch: web01 – Festplatte /" {
		t.Fatalf("after the delay: %v", got)
	}
	// "seit" is the start of the alert, not of its current state (crit, 2 minutes later)
	m := e.rec.msgs[0]
	facts := map[string]string{}
	for _, f := range m.Details.Facts {
		facts[f.Label] = f.Value
	}
	if facts["seit"] != e.c.fmtTime(started) || !strings.Contains(m.Details.Note, "Benachrichtigungs-Verzögerung von 5 Min.") {
		t.Fatalf("released message: %v %q", facts, m.Details.Note)
	}
	if active, _ := e.st.ActiveAlerts(); len(active) != 1 || active[0].Held {
		t.Fatalf("released alert: %+v", active)
	}
	e.report(t, id, diskCheck(40))
	e.wait()
	if got := e.rec.titles(); len(got) != 2 || got[1] != "Wieder OK: web01 – Festplatte /" {
		t.Fatalf("ok after a notified alert: %v", got)
	}

	// acknowledged within the delay: released without a notification
	e.clk.Add(time.Minute)
	e.report(t, id, diskCheck(92))
	active, _ = e.st.ActiveAlerts()
	if err := e.c.AckAlert(active[0].ID, "admin", AckOptions{}); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(time.Minute)
	e.c.releaseHeld()
	e.clk.Add(10 * time.Minute)
	e.c.releaseHeld()
	e.wait()
	if got := e.rec.titles(); len(got) != 2 {
		t.Fatalf("acknowledged alert notified: %v", got)
	}
	if active, _ := e.st.ActiveAlerts(); len(active) != 1 || active[0].Held {
		t.Fatalf("acknowledged alert: %+v", active)
	}

	// validation
	s := e.c.Settings()
	s.General.NotifyDelayMin = 1441
	if errs, _ := e.c.SaveSettings(s); errs["general.notify_delay_min"] == "" {
		t.Fatalf("validation: %v", errs)
	}
}
