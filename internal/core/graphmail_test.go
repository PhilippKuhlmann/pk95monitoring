package core

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakegraph"
	"pk95monitoring/internal/notify"
)

func graphEnv(t *testing.T) (*env, *fakegraph.Server) {
	t.Helper()
	e := newEnv(t, Options{})
	s := fakegraph.New()
	t.Cleanup(s.Close)
	e.c.Graph.Login, e.c.Graph.API, e.c.Graph.Pause = s.URL(), s.URL()+"/v1.0", time.Millisecond
	e.c.settings.Notify.HookEnabled = false
	mails := notify.Sender{Graph: e.c.sendGraph} // newEnv replaces them
	e.c.Notify, e.c.Mail = mails.Send, mails.SendMail
	return e, s
}

// signIn waits as the page does until the sign-in is over.
func (e *env) signIn(t *testing.T) error {
	t.Helper()
	for range 500 {
		e.clk.Add(6 * time.Second) // Microsoft wants 5 s between two questions
		step, err := e.c.GraphAwait(context.Background(), 1, "admin")
		if err != nil || step.Done {
			return err
		}
		time.Sleep(2 * time.Millisecond)
	}
	t.Fatal("the sign-in does not end")
	return nil
}

func TestGraphSetupAndMail(t *testing.T) {
	e, s := graphEnv(t)
	ctx := context.Background()
	set := e.c.Settings()
	set.Notify.MailEnabled, set.Notify.MailVia, set.Notify.MailFrom, set.Notify.MailTo = true, notify.ViaGraph, fakegraph.Mailbox, "it@example.org"
	if errs, _ := e.c.SaveSettings(set); errs["notify.mail_via"] == "" {
		t.Fatalf("saved without a connection: %v", errs)
	}
	if _, err := e.c.GraphAwait(ctx, 1, "admin"); !errors.Is(err, ErrGraphNone) {
		t.Fatalf("nobody is signing in: %v", err)
	}
	s.TypeAfter(-1)
	code, err := e.c.GraphSetup(ctx, 1, false)
	if err != nil || code.Code == "" || code.Minutes != 15 {
		t.Fatalf("%+v %v", code, err)
	}
	if step, err := e.c.GraphAwait(ctx, 1, "admin"); err != nil || !step.Waiting {
		t.Fatalf("%+v %v", step, err)
	}
	if _, err := e.c.GraphAwait(ctx, 2, "other"); !errors.Is(err, ErrGraphNone) {
		t.Fatalf("somebody else sees it: %v", err)
	}
	s.TypeAfter(0)
	if err := e.signIn(t); err != nil {
		t.Fatal(err)
	}
	n := e.c.Settings().Notify
	if !n.GraphReady() || n.GraphSignIn != notify.GraphApp || n.GraphClient != fakegraph.MadeID || n.GraphObject == "" || n.GraphExpires == "" || n.GraphLimited {
		t.Fatalf("settings %+v", n)
	}

	// The form sends no secret and may say nothing of what the server has made.
	set = e.c.Settings()
	set.Notify.MailEnabled, set.Notify.MailVia, set.Notify.MailFrom, set.Notify.MailTo = true, notify.ViaGraph, fakegraph.Mailbox, "it@example.org"
	set.Notify.GraphSecret, set.Notify.GraphExpires, set.Notify.GraphObject, set.Notify.GraphAccount = "", "2099-01-01", "x", "x"
	set.Report = ReportSettings{Enabled: true} // needs no SMTP server
	if errs, err := e.c.SaveSettings(set); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if got := e.c.Settings().Notify; got.GraphSecret != n.GraphSecret || got.GraphExpires != n.GraphExpires || got.GraphObject != n.GraphObject || got.GraphAccount != "" {
		t.Fatalf("settings %+v", got)
	}
	if err := e.c.TestNotify(ctx, e.c.Settings().Notify); err != nil {
		t.Fatal(err)
	}
	if err := e.c.SendReport(ctx, e.clk.Now().AddDate(0, -1, 0)); err != nil {
		t.Fatal(err)
	}
	sent := s.Sent()
	if len(sent) != 2 || sent[0].From != fakegraph.Mailbox {
		t.Fatalf("sent %+v", sent)
	}
	report := sent[1].Body["message"].(map[string]any)
	if files := report["attachments"].([]any); len(files) != 1 || !strings.HasPrefix(files[0].(map[string]any)["name"].(string), "verfuegbarkeit-") {
		t.Fatalf("report %+v", files)
	}

	// Another app gets neither the secret nor what belongs to the old one.
	set = e.c.Settings()
	set.Notify.MailEnabled, set.Report.Enabled, set.Notify.GraphClient = false, false, fakegraph.ClientID
	if errs, err := e.c.SaveSettings(set); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if got := e.c.Settings().Notify; got.GraphSecret != "" || got.GraphExpires != "" || got.GraphObject != "" {
		t.Fatalf("other app: %+v", got)
	}
}

func TestGraphSetupFails(t *testing.T) {
	e, s := graphEnv(t)
	s.NoAdmin()
	if _, err := e.c.GraphSetup(context.Background(), 1, false); err != nil {
		t.Fatal(err)
	}
	if err := e.signIn(t); err == nil || !strings.Contains(err.Error(), "globaler Administrator") {
		t.Fatalf("error %v", err)
	}
	if e.c.Settings().Notify.GraphReady() {
		t.Error("connected")
	}
	s.TypeAfter(-1)
	if _, err := e.c.GraphSetup(context.Background(), 1, false); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(16 * time.Minute)
	if _, err := e.c.GraphAwait(context.Background(), 1, "admin"); err == nil || !strings.Contains(err.Error(), "abgelaufen") {
		t.Fatalf("old code: %v", err)
	}
}

func TestGraphPersonAndLeave(t *testing.T) {
	e, s := graphEnv(t)
	ctx := context.Background()
	if errs, _, err := e.c.GraphPerson(ctx, 1, "x", "y"); err != nil || len(errs) != 2 {
		t.Fatalf("%v %v", errs, err)
	}
	if errs, _, err := e.c.GraphPerson(ctx, 1, fakegraph.TenantID, fakegraph.ClientID); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if err := e.signIn(t); err != nil {
		t.Fatal(err)
	}
	set := e.c.Settings()
	if set.Notify.GraphAccount != fakegraph.Person {
		t.Fatalf("account %q", set.Notify.GraphAccount)
	}
	set.Notify.MailEnabled, set.Notify.MailVia, set.Notify.MailTo = true, notify.ViaGraph, "it@example.org" // no sender: it is the account
	if errs, err := e.c.SaveSettings(set); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	for range 2 {
		e.c.Graph.Forget()
		if err := e.c.TestNotify(ctx, e.c.Settings().Notify); err != nil {
			t.Fatal(err)
		}
	}
	if sent := s.Sent(); len(sent) != 2 || sent[1].From != fakegraph.Person {
		t.Fatalf("sent %+v", sent)
	}
	if err := e.c.GraphLeave("admin"); err != nil {
		t.Fatal(err)
	}
	var tok graphToken
	if err := e.st.GetSetting(keyGraphToken, &tok); err != nil || tok.Token != "" || e.c.Settings().Notify.GraphReady() {
		t.Fatalf("token %+v %v", tok, err)
	}
	if err := e.c.TestNotify(ctx, e.c.Settings().Notify); err == nil {
		t.Error("sent without an account")
	}
}

// The end of the key is told 30 and 7 days before, once each.
func TestGraphKeyEnds(t *testing.T) {
	e, _ := graphEnv(t)
	told := 0
	e.c.Notify = func(_ context.Context, _ notify.Settings, m notify.Message) error {
		if strings.Contains(m.Title, "Schlüssel für Microsoft 365") {
			told++
		}
		return nil
	}
	end := time.Date(2028, 12, 31, 0, 0, 0, 0, time.Local)
	if err := e.c.changeNotify(func(n *notify.Settings) {
		n.MailEnabled, n.MailVia, n.MailFrom, n.MailTo = true, notify.ViaGraph, fakegraph.Mailbox, "it@example.org"
		n.GraphTenant, n.GraphClient, n.GraphSecret, n.GraphExpires = fakegraph.TenantID, fakegraph.MadeID, "x", end.Format(graphDay)
	}); err != nil {
		t.Fatal(err)
	}
	for _, x := range []struct {
		before, left, told int
		soon               bool
	}{{31, 0, 0, false}, {30, 30, 1, true}, {29, 29, 1, true}, {7, 7, 2, true}, {1, 1, 2, true}, {0, 0, 2, true}, {-2, -2, 2, true}} {
		for _, hour := range []int{0, 23} {
			e.clk.Add(end.AddDate(0, 0, -x.before).Add(time.Duration(hour) * time.Hour).Sub(e.clk.Now()))
			e.c.graphKeyTick()
			e.c.notifyWG.Wait()
			if _, left, soon := e.c.GraphKeyEnds(); soon != x.soon || left != x.left || told != x.told {
				t.Errorf("%d days before, %d h: left %d soon %v told %d", x.before, hour, left, soon, told)
			}
		}
	}
	if err := e.c.changeNotify(func(n *notify.Settings) { n.MailVia = notify.ViaSMTP }); err != nil {
		t.Fatal(err)
	}
	if _, _, soon := e.c.GraphKeyEnds(); soon {
		t.Error("the key is not used")
	}
}
