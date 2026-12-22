package core

import (
	"context"
	"errors"
	"testing"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
)

func daysCheck(key, metric string, days float64, state string) model.Check {
	return model.Check{Key: key, Name: key, Group: "Web", State: state, Message: "m", Metrics: []model.Metric{{Name: metric, Value: days, Unit: "d"}}}
}

func TestOutlook(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, model.Check{Key: "svc:cron", Name: "Dienst cron", State: model.StateOK})
	ov, err := e.c.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if o := ov.Outlook; o.Backups != nil || o.Storage != nil || o.Expiry != nil || o.Updates != nil {
		t.Fatalf("nothing reported, but %+v", o)
	}
	if ov.NotifyFailed == nil {
		t.Fatal("notify_failed must not be null")
	}

	id = e.agentDevice(t, "web", nil)
	e.report(t, id, diskCheck(10),
		// the site is down, its certificate is fine: nothing expires soon
		daysCheck("http:down", "cert.days", 200, model.StateCrit),
		daysCheck("tls:soon", "cert.days", 10, model.StateOK),       // warn (21), not yet crit (7)
		daysCheck("domain:a", "domain.days", 12, model.StateOK),     // crit (14): more urgent although later
		daysCheck("license:far", "license.days", 90, model.StateOK), // ok
		model.Check{Key: "pve:bak:1", Name: "a", State: model.StateOK},
		model.Check{Key: "pve:bak:2", Name: "b", State: model.StateCrit},
		model.Check{Key: "pve:bak:3", Name: "c", State: model.StateWarn},
		model.Check{Key: "updates", Name: "Updates", State: model.StateOK, Metrics: []model.Metric{{Name: "updates.pending", Value: 4}, {Name: "updates.security", Value: 0}}},
		model.Check{Key: "pve:updates:n", Name: "Updates n", State: model.StateOK, Metrics: []model.Metric{{Name: "updates.pending", Value: 3}, {Name: "updates.security", Value: 2}}})
	ov, _ = e.c.Overview(context.Background())
	o := ov.Outlook
	if b := o.Backups; b == nil || *b != (OutlookBackups{Total: 3, OK: 1, Warn: 1, Crit: 1, State: model.StateCrit}) {
		t.Errorf("backups %+v", b)
	}
	if x := o.Expiry; x == nil || x.Total != 4 || x.Next == nil || x.Next.CheckKey != "domain:a" || x.State != model.StateCrit || x.More != 1 {
		t.Errorf("expiry %+v", x)
	}
	if s := o.Storage; s == nil || s.Total != 1 || s.Next != nil || s.State != model.StateOK {
		t.Errorf("storage %+v", s)
	}
	if u := o.Updates; u == nil || *u != (OutlookUpdates{Total: 2, Pending: 2, Security: 1, State: model.StateWarn}) {
		t.Errorf("updates %+v", u)
	}
	// acknowledged: the next one takes its place
	for _, a := range ov.Alerts {
		if a.CheckKey == "domain:a" || a.CheckKey == "pve:bak:2" {
			if err := e.c.AckAlert(a.ID, "admin", AckOptions{}); err != nil {
				t.Fatal(err)
			}
		}
	}
	o = e.c.outlook(nil)
	if x := o.Expiry; x.Next == nil || x.Next.CheckKey != "tls:soon" || x.State != model.StateWarn || x.More != 0 || x.Handled != 1 {
		t.Errorf("expiry after ack %+v", x)
	}
	if b := o.Backups; b.Crit != 0 || b.State != model.StateWarn {
		t.Errorf("backups after ack %+v", b)
	}
}

// A delivery over one channel does not hide that another one fails.
func TestNotifyFailures(t *testing.T) {
	e, _ := notifyEnv(t)
	mailErr := error(&notify.ChannelError{Channel: notify.ChannelMail, Err: errors.New("smtp kaputt")})
	e.c.Notify = func(_ context.Context, ns notify.Settings, _ notify.Message) error {
		if ns.MailEnabled {
			return errors.Join(mailErr)
		}
		return nil
	}
	deliver := func(ns notify.Settings) {
		e.c.deliver(ns, notify.Message{}, alertRef{})
		e.wait()
	}
	ns := e.c.Settings().Notify
	deliver(ns)
	since := e.clk.Now().Unix()
	onlyTelegram := ns
	onlyTelegram.MailEnabled = false
	deliver(onlyTelegram)
	e.clk.Add(3600e9)
	deliver(ns)
	if f := e.c.NotifyFailures(); len(f) != 1 || f[0] != (NotifyFailure{Channel: "E-Mail", Error: "smtp kaputt", Since: since}) {
		t.Fatalf("failures %+v", f)
	}
	evs, _ := e.st.Events(context.Background(), "warning", 0, 10)
	if len(evs) != 1 {
		t.Fatalf("want one event, got %+v", evs)
	}
	// a successful test counts only with the saved settings
	works := func(context.Context, notify.Settings, notify.Message) error { return nil }
	e.c.Notify = works
	other := ns
	other.SMTPHost = "other.example.org"
	if err := e.c.TestNotify(context.Background(), other); err != nil || len(e.c.NotifyFailures()) != 1 {
		t.Fatalf("test with other settings: %v %+v", err, e.c.NotifyFailures())
	}
	if err := e.c.TestNotify(context.Background(), ns); err != nil || len(e.c.NotifyFailures()) != 0 {
		t.Fatalf("test with the saved settings: %v %+v", err, e.c.NotifyFailures())
	}
	// new channel settings start afresh, other settings do not matter
	e.c.noteDelivery(ns, mailErr)
	changed := ns
	changed.MinSeverity = "critical"
	e.c.forgetFailures(ns, changed)
	if len(e.c.NotifyFailures()) != 1 {
		t.Fatal("failure forgotten without a change of the channel")
	}
	e.c.forgetFailures(ns, other)
	if len(e.c.NotifyFailures()) != 0 {
		t.Fatal("failure kept after a change of the channel")
	}
	// a channel that is switched off is no problem
	e.c.noteDelivery(ns, mailErr)
	e.c.settings.Notify.MailEnabled = false
	if len(e.c.NotifyFailures()) != 0 {
		t.Fatal("failure of a channel that is switched off")
	}
}
