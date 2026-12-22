package core

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

// ---- helpers ----

// tick runs the periodic jobs of Run once.
func (e *env) tick() {
	e.c.checkSilence()
	e.c.applyWindows()
	e.c.syncAllAlerts()
	e.c.expireAcks()
	e.c.releaseHeld()
	e.c.renotify()
	e.c.outboxTick()
	e.c.notifyTick()
	e.c.storeTick()
	e.wait()
}

// restart starts a second server on the same database, as an automatic update does.
func (e *env) restart(t *testing.T) *env {
	t.Helper()
	e.wait()
	e.c.persist(true)
	c, err := New(e.st, Options{AgentDir: t.TempDir(), Version: "1.2.0"})
	if err != nil {
		t.Fatal(err)
	}
	c.Now, c.Notify, c.settings = e.c.Now, e.c.Notify, e.c.settings
	c.start()
	return &env{c: c, st: e.st, clk: e.clk, rec: e.rec}
}

func (e *env) rule(t *testing.T, r NotifyRule) NotifyRuleView {
	t.Helper()
	r.Name, r.Enabled, r.Telegram = "Regel", true, true
	if r.MinSeverity == "" {
		r.MinSeverity = model.StateWarn
	}
	v, errs, err := e.c.SaveNotifyRule(r)
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	return v
}

func sentTitles(s *sink) []string {
	out := []string{}
	for _, x := range s.take() {
		out = append(out, x.title)
	}
	return out
}

func clockAt(h, m int) time.Time { return time.Date(2026, 11, 11, h, m, 0, 0, time.Local) }

func wantTitles(t *testing.T, when string, got []string, want ...string) {
	t.Helper()
	if len(got) == len(want) {
		ok := true
		for i := range got {
			ok = ok && strings.HasPrefix(got[i], want[i])
		}
		if ok {
			return
		}
	}
	t.Fatalf("%s: got %q, want %q", when, got, want)
}

// ---- retries ----

func TestNotifyRetry(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.rec.err = errors.New("smtp down")
	e.report(t, id, svcState(model.StateCrit))
	e.wait()
	wantTitles(t, "first attempt", e.rec.titles(), "Kritisch: srv")
	e.clk.Add(30 * time.Second)
	e.tick()
	wantTitles(t, "before the pause is over", e.rec.titles(), "Kritisch: srv")
	e.clk.Add(31 * time.Second)
	e.tick()
	wantTitles(t, "second attempt", e.rec.titles(), "Kritisch: srv", "Kritisch: srv")

	// it survives a restart and is delivered once the channel works again
	e.rec.reset()
	e.rec.err = nil
	e = e.restart(t)
	e.clk.Add(5 * time.Minute)
	e.report(t, id, svcState(model.StateCrit)) // not silent
	e.tick()
	wantTitles(t, "after the restart", e.rec.titles(), "Kritisch: srv")
	if n := e.rec.msgs[0].Details.Note; !strings.Contains(n, "verspätet") {
		t.Errorf("note: %q", n)
	}
	e.clk.Add(2 * time.Hour)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	if got := e.rec.titles(); len(got) != 1 {
		t.Fatalf("sent again: %q", got)
	}
	if list, err := store.List[outItem](e.st, KindOutbox); err != nil || len(list) != 0 {
		t.Fatalf("outbox not empty: %+v %v", list, err)
	}
}

// A message about an alert that ended meanwhile is not sent any more, its end is.
func TestNotifyRetryEndedAlert(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.rec.err = errors.New("offline")
	e.report(t, id, svcState(model.StateCrit))
	e.wait()
	e.rec.reset()
	e.clk.Add(30 * time.Second)
	e.report(t, id, svcState(model.StateOK))
	e.wait()
	wantTitles(t, "end", e.rec.titles(), "Wieder OK: srv")
	e.rec.reset()
	e.rec.err = nil
	e.clk.Add(10 * time.Minute)
	e.report(t, id, svcState(model.StateOK)) // not silent
	e.tick()
	wantTitles(t, "later", e.rec.titles(), "Wieder OK: srv")
}

// Only the channel that failed gets the message again; a refused recipient is no reason to send
// a mail twice.
func TestNotifyRetryChannels(t *testing.T) {
	e, _ := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	var got [][]string
	fail := error(&notify.ChannelError{Channel: notify.ChannelTelegram, Err: errors.New("429")})
	e.c.Notify = func(_ context.Context, ns notify.Settings, _ notify.Message) error {
		got = append(got, ns.Channels())
		return fail
	}
	e.report(t, id, svcState(model.StateCrit))
	e.wait()
	e.clk.Add(2 * time.Minute)
	e.tick()
	if len(got) != 2 || len(got[0]) != 2 || !slices.Equal(got[1], []string{notify.ChannelTelegram}) {
		t.Fatalf("channels: %v", got)
	}

	got = nil
	fail = &notify.ChannelError{Channel: notify.ChannelMail, Err: &notify.Rejected{To: []string{"weg@example.org"}, Err: errors.New("550")}}
	e.clk.Add(2 * time.Hour) // the waiting Telegram message is delivered now
	e.tick()
	got = nil
	e.report(t, id, svcState(model.StateOK))
	e.wait()
	for range 5 {
		e.clk.Add(time.Hour)
		e.tick()
	}
	if len(got) != 1 {
		t.Fatalf("mail with a refused recipient sent %d times", len(got))
	}
	if f := e.c.NotifyFailures(); len(f) != 1 || f[0].Channel != notify.ChannelMail {
		t.Fatalf("refused recipient not shown: %+v", f)
	}
}

func TestNotifyGivenUp(t *testing.T) {
	e := newEnv(t, Options{})
	e.rec.err = errors.New("falsches Passwort")
	e.c.Event("warning", "Test", "Meldung", "x", nil, true)
	e.wait()
	for range 30 {
		e.clk.Add(time.Hour)
		e.tick()
	}
	n := len(e.rec.titles())
	if n < 20 || n > 30 || len(e.c.outbox) != 0 {
		t.Fatalf("%d attempts, %d waiting", n, len(e.c.outbox))
	}
	evs, err := e.st.Events(context.Background(), "warning", 0, 100)
	if err != nil || !slices.ContainsFunc(evs, func(ev store.Event) bool { return ev.Title == "Benachrichtigung aufgegeben" }) {
		t.Fatalf("no event: %v", err)
	}
}

// ---- quiet time ----

// Warning at 20:00, critical at 23:00: the quiet time (22–07) must not swallow it.
func TestQuietKeepsEscalation(t *testing.T) {
	for _, digest := range []bool{false, true} {
		for _, reboot := range []bool{false, true} {
			e, s := notifyEnv(t)
			id := e.agentDevice(t, "srv", nil)
			e.at(clockAt(19, 0))
			e.rule(t, NotifyRule{QuietStart: "22:00", QuietEnd: "07:00", Digest: digest})
			e.at(clockAt(20, 0))
			e.report(t, id, svcState(model.StateWarn))
			e.tick()
			wantTitles(t, "20:00", sentTitles(s), "Warnung: srv")
			e.at(clockAt(23, 0))
			e.report(t, id, svcState(model.StateCrit))
			e.tick()
			wantTitles(t, "23:00", sentTitles(s))
			if reboot { // 04:00 is the time of automatic updates
				e.at(clockAt(28, 0))
				e = e.restart(t)
				e.report(t, id, svcState(model.StateCrit))
				e.tick()
			}
			for i := range 6 {
				e.at(clockAt(31, 1+i*10))
				e.report(t, id, svcState(model.StateCrit))
				e.tick()
			}
			want := "Weiterhin Kritisch: srv"
			if digest {
				want = "Ruhezeit 22:00–07:00 Uhr: 1 Alarm, 1 noch offen"
			}
			wantTitles(t, "07:00", sentTitles(s), want)
		}
	}
}

// A rule for critical alerts only: the alert was a warning before the quiet time.
func TestQuietDigestCriticalOnly(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.at(clockAt(19, 0))
	e.rule(t, NotifyRule{QuietStart: "22:00", QuietEnd: "07:00", Digest: true, MinSeverity: model.StateCrit})
	e.at(clockAt(20, 0))
	e.report(t, id, svcState(model.StateWarn))
	e.tick()
	e.at(clockAt(23, 0))
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	wantTitles(t, "at night", sentTitles(s))
	e.at(clockAt(31, 1))
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	e.tick()
	wantTitles(t, "07:00", sentTitles(s), "Ruhezeit 22:00–07:00 Uhr: 1 Alarm, 1 noch offen")
}

// Opened at 21:58, its notification delay ends in the quiet time.
func TestQuietDigestAfterDelay(t *testing.T) {
	e, s := notifyEnv(t)
	e.c.settings.General.NotifyDelayMin = 5
	id := e.agentDevice(t, "srv", nil)
	e.at(clockAt(19, 0))
	e.rule(t, NotifyRule{QuietStart: "22:00", QuietEnd: "07:00", Digest: true})
	e.at(clockAt(21, 58))
	e.report(t, id, svcState(model.StateCrit))
	e.at(clockAt(22, 4))
	e.tick()
	wantTitles(t, "at night", sentTitles(s))
	e.at(clockAt(31, 1))
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	wantTitles(t, "07:00", sentTitles(s), "Ruhezeit 22:00–07:00 Uhr: 1 Alarm, 1 noch offen")
}

// Notified at 20:00, fixed at 23:00: whoever got the alert learns its end in the morning.
func TestQuietKeepsRecovery(t *testing.T) {
	for _, digest := range []bool{false, true} {
		e, s := notifyEnv(t)
		id := e.agentDevice(t, "srv", nil)
		e.at(clockAt(19, 0))
		e.rule(t, NotifyRule{QuietStart: "22:00", QuietEnd: "07:00", Digest: digest})
		e.at(clockAt(20, 0))
		e.report(t, id, svcState(model.StateCrit))
		e.tick()
		sentTitles(s)
		e.at(clockAt(23, 0))
		e.report(t, id, svcState(model.StateOK))
		e.tick()
		e.at(clockAt(28, 0))
		e = e.restart(t)
		e.report(t, id, svcState(model.StateOK))
		e.tick()
		wantTitles(t, "at night", sentTitles(s))
		e.at(clockAt(31, 1))
		e.report(t, id, svcState(model.StateOK))
		e.tick()
		e.tick()
		l := s.take()
		if len(l) != 1 {
			t.Fatalf("digest %v, 07:00: %+v", digest, l)
		}
		if digest && l[0].title != "Ruhezeit 22:00–07:00 Uhr: 1 Alarm" {
			t.Fatalf("summary: %q", l[0].title)
		}
		if !digest && (!strings.HasPrefix(l[0].title, "Wieder OK: srv") || !strings.Contains(l[0].m.Details.Note, "während der Ruhezeit")) {
			t.Fatalf("recovery: %q %q", l[0].title, l[0].m.Details.Note)
		}
	}
}

// An alert held at 23:00 survives the restart of the nightly update.
func TestQuietKeepsHeldOverRestart(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.at(clockAt(19, 0))
	e.rule(t, NotifyRule{QuietStart: "22:00", QuietEnd: "07:00"})
	e.at(clockAt(23, 0))
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	e.at(clockAt(28, 0))
	e = e.restart(t)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	wantTitles(t, "at night", sentTitles(s))
	e.at(clockAt(31, 1))
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	e.tick()
	wantTitles(t, "07:00", sentTitles(s), "Weiterhin Kritisch: srv")
}

func TestQuietSpringForward(t *testing.T) {
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		t.Skip("no time zone data")
	}
	r := NotifyRule{QuietStart: "02:30", QuietEnd: "03:15"}
	if from, to, ok := r.quietSpan(time.Date(2026, 3, 29, 15, 0, 0, 0, loc)); ok {
		t.Fatalf("quiet for a day: %v – %v", from, to)
	}
	if _, _, ok := r.quietSpan(time.Date(2026, 3, 28, 3, 0, 0, 0, loc)); !ok {
		t.Fatal("not quiet on an ordinary day")
	}
	night := NotifyRule{QuietStart: "22:00", QuietEnd: "07:00"}
	if _, to, ok := night.quietSpan(time.Date(2026, 3, 29, 5, 0, 0, 0, loc)); !ok || to.Hour() != 7 || to.Day() != 29 {
		t.Fatalf("over midnight: %v %v", to, ok)
	}
}

// ---- rules after a restart, escalation ----

func TestRecoveryRightAfterRestart(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.rule(t, NotifyRule{})
	e.report(t, id, svcState(model.StateCrit))
	e.wait()
	sentTitles(s)
	e.clk.Add(time.Minute)
	e = e.restart(t)
	e.clk.Add(10 * time.Second)
	e.report(t, id, svcState(model.StateOK)) // before the first tick
	e.wait()
	wantTitles(t, "after the restart", sentTitles(s), "Wieder OK: srv")
}

func TestEscalationCountsFromFirstMessage(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", nil)
	e.rule(t, NotifyRule{MinSeverity: model.StateCrit, EscalateMinutes: 60, EscalateMailTo: "chef@example.org"})
	e.clk.Add(time.Minute)
	e.report(t, id, svcState(model.StateWarn))
	e.tick()
	e.clk.Add(48 * time.Hour)
	e.report(t, id, svcState(model.StateCrit))
	e.clk.Add(30 * time.Second)
	e.tick()
	wantTitles(t, "critical", sentTitles(s), "Kritisch: srv")
	e.clk.Add(61 * time.Minute)
	e.report(t, id, svcState(model.StateCrit))
	e.tick()
	wantTitles(t, "an hour later", sentTitles(s), "Eskalation: srv")
}

// ---- database ----

func TestAlertsWithoutDatabase(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, svcState(model.StateOK))
	e.st.Close()
	for range 5 {
		e.clk.Add(time.Minute)
		_, _ = e.c.IngestReport(id, model.AgentReport{OS: "linux", Arch: "amd64", Version: "1.2.0", Time: e.clk.Now().Unix(),
			Checks: []model.Check{svcState(model.StateCrit)}})
		e.tick()
	}
	wantTitles(t, "database gone", e.rec.titles(), "Kritisch: srv", "Datenbank nicht beschreibbar")
	_, _ = e.c.IngestReport(id, model.AgentReport{OS: "linux", Arch: "amd64", Version: "1.2.0", Time: e.clk.Now().Unix() + 10,
		Checks: []model.Check{svcState(model.StateOK)}})
	e.clk.Add(time.Minute)
	_, _ = e.c.IngestReport(id, model.AgentReport{OS: "linux", Arch: "amd64", Version: "1.2.0", Time: e.clk.Now().Unix(),
		Checks: []model.Check{svcState(model.StateOK)}})
	e.wait()
	if got := e.rec.titles(); len(got) != 3 || !strings.HasPrefix(got[2], "Wieder OK: srv") {
		t.Fatalf("recovery: %q", got)
	}
}
