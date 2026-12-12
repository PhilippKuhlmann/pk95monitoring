package core

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
)

// TestRebindNeedsPermission: without its token a host registers again only after the admin
// allowed it, once, within the hour.
func TestRebindNeedsPermission(t *testing.T) {
	e := newEnv(t, Options{})
	ctx := context.Background()
	reg := model.AgentRegister{Key: e.c.EnrollKey(), AgentID: "m-7", Hostname: "fs07", OS: "linux", Arch: "amd64"}
	r1, err := e.c.RegisterAgent(ctx, reg, "192.0.2.7")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.RegisterAgent(ctx, reg, "192.0.2.7"); err == nil {
		t.Fatal("accepted without permission")
	}
	if err := e.c.AllowRebind(r1.DeviceID, "admin"); err != nil {
		t.Fatal(err)
	}
	r2, err := e.c.RegisterAgent(ctx, reg, "192.0.2.7")
	if err != nil || r2.DeviceID != r1.DeviceID {
		t.Fatalf("with permission: %+v %v", r2, err)
	}
	if _, err := e.st.AgentDevice(r1.Token); err == nil {
		t.Error("old token still valid")
	}
	if _, err := e.c.RegisterAgent(ctx, reg, "192.0.2.7"); err == nil {
		t.Error("permission used twice")
	}
	if err := e.c.AllowRebind(r1.DeviceID, "admin"); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(61 * time.Minute)
	if _, err := e.c.RegisterAgent(ctx, reg, "192.0.2.7"); err == nil {
		t.Error("expired permission accepted")
	}
}

func critChecks(prefix string, n int, state string) []model.Check {
	out := make([]model.Check, n)
	for i := range out {
		out[i] = model.Check{Key: fmt.Sprintf("%s-%d", prefix, i), Name: fmt.Sprintf("%s %d", prefix, i), State: state}
	}
	return out
}

func (e *env) openAlerts(id string) int {
	e.c.mu.Lock()
	defer e.c.mu.Unlock()
	n := 0
	for _, oa := range e.c.open {
		if oa.a.DeviceID == id {
			n++
		}
	}
	return n
}

// TestAlertFloodBounded: one report with hundreds of failing checks opens a bounded number
// of alerts and sends a bounded number of notifications plus one summary.
func TestAlertFloodBounded(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "web09", nil)
	e.report(t, id)
	e.report(t, id, critChecks("x", 400, model.StateCrit)...)
	e.wait()
	if n := e.openAlerts(id); n != maxOpenPerSync {
		t.Fatalf("open alerts %d, want %d", n, maxOpenPerSync)
	}
	titles := e.rec.titles()
	summaries := 0
	for _, tt := range titles {
		if strings.Contains(tt, "viele Meldungen") {
			summaries++
		}
	}
	if len(titles) != notifyBudget+1 || summaries != 1 {
		t.Fatalf("%d notifications (%d summaries), want %d + 1", len(titles), summaries, notifyBudget)
	}
	// More evaluations open the rest step by step, but the window sends nothing more.
	e.rec.reset()
	for range 3 {
		e.clk.Add(10 * time.Second)
		e.report(t, id, critChecks("x", 400, model.StateCrit)...)
	}
	e.wait()
	if n := e.openAlerts(id); n != 4*maxOpenPerSync {
		t.Fatalf("open alerts %d after more reports", n)
	}
	if got := e.rec.titles(); len(got) != 0 {
		t.Fatalf("notifications in the same window: %d", len(got))
	}
	// A new window allows notifications again.
	e.clk.Add(notifyWindow * time.Second)
	e.report(t, id, critChecks("x", 400, model.StateOK)...)
	e.wait()
	if got := e.rec.titles(); len(got) != notifyBudget+1 {
		t.Fatalf("next window: %d notifications", len(got))
	}
}

// TestVersionFlipAcceptsOnce: only the agent version this server offers accepts new checks,
// once per version and at most maxAcceptUnseen of them.
func TestVersionFlipAcceptsOnce(t *testing.T) {
	dir := t.TempDir()
	writeAgentBinary(t, dir)
	e := newEnv(t, Options{AgentDir: dir, Version: "1.2.0"})
	id := e.discoveryAgent(t, "app01")
	send := func(ver string, checks []model.Check) {
		t.Helper()
		e.clk.Add(10 * time.Second)
		if _, err := e.c.IngestReport(id, model.AgentReport{OS: "linux", Arch: "amd64", Version: ver, Time: e.clk.Now().Unix(), Checks: checks}); err != nil {
			t.Fatal(err)
		}
	}
	newCount := func() int {
		e.c.mu.Lock()
		defer e.c.mu.Unlock()
		n := 0
		for _, it := range e.c.rt[id].st.Inventory {
			if it.New {
				n++
			}
		}
		return n
	}
	base := []model.Check{{Key: "base", Name: "Basis", State: model.StateOK}}
	a, b, c := critChecks("a", 10, model.StateCrit), critChecks("b", maxAcceptUnseen+20, model.StateCrit), critChecks("c", 5, model.StateCrit)
	join := func(parts ...[]model.Check) []model.Check { return slices.Concat(parts...) }
	send("1.1.0", base) // first inventory
	send("1.1.0", base)
	// Any other version: new keys stay new.
	send("9.9.9", join(base, a))
	if got := newCount(); got != 10 {
		t.Fatalf("flip to a foreign version accepted keys: %d new", got)
	}
	// The offered version accepts up to maxAcceptUnseen keys.
	send("1.2.0", join(base, a, b))
	if got := newCount(); got != 10+20 {
		t.Fatalf("after the offered version: %d new, want 30", got)
	}
	// Flipping away and back does not accept again.
	send("1.1.0", join(base, a, b))
	send("1.2.0", join(base, a, b, c))
	if got := newCount(); got != 35 {
		t.Fatalf("second flip accepted keys: %d new", got)
	}
}

// TestReportRateGate: reports faster than minEvalGap only add history.
func TestReportRateGate(t *testing.T) {
	old := minEvalGap
	minEvalGap = 5
	t.Cleanup(func() { minEvalGap = old })
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "db09", nil)
	e.report(t, id, diskCheck(40))
	e.clk.Add(2 * time.Second)
	e.report(t, id, diskCheck(99))
	if st := e.c.Status(id); st.State != model.StateOK {
		t.Fatalf("report within the gap evaluated: %s", st.State)
	}
	e.clk.Add(5 * time.Second)
	e.report(t, id, diskCheck(99))
	if st := e.c.Status(id); st.State == model.StateOK {
		t.Fatal("report after the gap not evaluated")
	}
}

// TestBufferedOlderThanRetention: a buffered report older than the raw retention stores no
// samples (they would be pruned at once, after a rollup of the whole history).
func TestBufferedOlderThanRetention(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "db10", nil)
	if _, err := e.c.IngestReport(id, model.AgentReport{Buffered: true, Time: 1, Checks: []model.Check{diskCheck(50)}}); err != nil {
		t.Fatal(err)
	}
	if s, _ := e.st.SeriesList(id); len(s) != 0 {
		t.Fatalf("series from an ancient buffered report: %+v", s)
	}
	if _, err := e.c.IngestReport(id, model.AgentReport{Buffered: true, Time: e.clk.Now().Unix() - 3600, Checks: []model.Check{diskCheck(50)}}); err != nil {
		t.Fatal(err)
	}
	if s, _ := e.st.SeriesList(id); len(s) != 1 {
		t.Fatalf("recent buffered report not stored: %+v", s)
	}
}

// TestReportCSVNoFormulas: names starting with a formula character are written as text.
func TestReportCSVNoFormulas(t *testing.T) {
	csv := string(reportCSV(Report{Devices: []ReportDevice{
		{Name: "=HYPERLINK(\"http://x\";\"y\")", Group: "+1", Type: model.TypeAgent},
		{Name: "-2", Group: "@SUM(1)"},
		{Name: "web01", Group: "Server"},
	}}))
	for _, want := range []string{"'=HYPERLINK(", ";'+1;", "'-2;", ";'@SUM(1);", "web01;", ";Server;"} {
		if !strings.Contains(csv, want) {
			t.Errorf("csv lacks %q:\n%s", want, csv)
		}
	}
}

// TestAgentFactsWithoutControlCharacters: host names and other facts from agents lose
// control characters.
func TestAgentFactsWithoutControlCharacters(t *testing.T) {
	if got := clip(" web\r\n01\x00\t ", 100); got != "web01" {
		t.Errorf("clip: %q", got)
	}
}

// TestStoredSecretsStayWithTheirTarget: an empty secret field reuses the stored secret only
// for the destination it was stored for.
func TestStoredSecretsStayWithTheirTarget(t *testing.T) {
	e := newEnv(t, Options{})
	s := e.c.Settings()
	s.Notify.HookURL, s.Notify.HookToken = "https://ntfy.example/alerts", "hook-secret"
	s.Notify.SMTPHost, s.Notify.SMTPPort, s.Notify.SMTPPass = "mail.example", 587, "smtp-secret"
	if f, err := e.c.SaveSettings(s); err != nil || len(f) > 0 {
		t.Fatal(err, f)
	}
	var got notify.Settings
	e.c.Notify = func(_ context.Context, ns notify.Settings, _ notify.Message) error { got = ns; return nil }
	test := func(mut func(*notify.Settings)) notify.Settings {
		t.Helper()
		ns := e.c.Settings().Notify
		ns.HookToken, ns.SMTPPass = "", ""
		mut(&ns)
		if err := e.c.TestNotify(context.Background(), ns); err != nil {
			t.Fatal(err)
		}
		return got
	}
	if g := test(func(*notify.Settings) {}); g.HookToken != "hook-secret" || g.SMTPPass != "smtp-secret" {
		t.Errorf("same targets lost the secrets: %q %q", g.HookToken, g.SMTPPass)
	}
	if g := test(func(n *notify.Settings) { n.HookURL = "https://catch.example/x" }); g.HookToken != "" {
		t.Errorf("hook token sent to another host")
	}
	if g := test(func(n *notify.Settings) { n.HookURL = "http://ntfy.example/alerts" }); g.HookToken != "" {
		t.Errorf("hook token sent over another scheme")
	}
	if g := test(func(n *notify.Settings) { n.SMTPHost = "catch.example" }); g.SMTPPass != "" {
		t.Errorf("SMTP password sent to another server")
	}
	if g := test(func(n *notify.Settings) { n.SMTPPort = 25 }); g.SMTPPass != "" {
		t.Errorf("SMTP password sent to another port")
	}
	for _, tc := range []struct {
		oldHost   string
		oldPort   int
		host      string
		port, def int
		want      bool
	}{
		{"bmc.lan", 443, "BMC.lan ", 0, 443, true},
		{"bmc.lan", 0, "bmc.lan", 443, 443, true},
		{"bmc.lan", 443, "catch.example", 443, 443, false},
		{"bmc.lan", 443, "bmc.lan", 8443, 443, false},
	} {
		if got := sameTarget(tc.oldHost, tc.oldPort, tc.host, tc.port, tc.def); got != tc.want {
			t.Errorf("sameTarget(%+v) = %v", tc, got)
		}
	}
}

// TestRecoverPoll: a panicking collector fails the poll instead of ending the server.
func TestRecoverPoll(t *testing.T) {
	var err error
	func() {
		defer recoverPoll(model.Device{ID: "x", Type: model.TypeSNMP}, &err)
		var m map[string]int
		m["boom"]++ // a nil-map write panics
	}()
	if err == nil {
		t.Fatal("panic not turned into an error")
	}
}
