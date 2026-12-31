package graph_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakegraph"
	"pk95monitoring/internal/graph"
)

func start(t *testing.T) (*fakegraph.Server, *graph.Client) {
	t.Helper()
	s := fakegraph.New()
	t.Cleanup(s.Close)
	c := graph.New()
	c.Login, c.API, c.Pause = s.URL(), s.URL()+"/v1.0", time.Millisecond
	return s, c
}

func setup(t *testing.T, c *graph.Client, want graph.Wanted) (*graph.Made, error) {
	t.Helper()
	code, err := c.BeginSetup(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return c.FinishSetup(context.Background(), code.Device, want, func() {})
}

func text(err error) string {
	if e, ok := errors.AsType[*graph.Error](err); ok {
		return e.Text
	}
	return ""
}

// The app an administrator has made sends a mail with its files; it may only send, and only one key more is made for it later.
func TestSetupAndSend(t *testing.T) {
	s, c := start(t)
	ctx := context.Background()
	s.Slow(3)
	made, err := setup(t, c, graph.Wanted{})
	if err != nil {
		t.Fatal(err)
	}
	if made.Tenant != fakegraph.TenantID || made.App != fakegraph.MadeID || made.By != fakegraph.Admin || made.Secret == "" || made.Object == "" || made.Expires.Before(time.Now().AddDate(1, 11, 0)) {
		t.Fatalf("made %+v", made)
	}
	if _, _, rights := s.App(); len(rights) != 1 || rights[0] != "role-send" {
		t.Fatalf("rights %v", rights)
	}
	a := graph.Account{Tenant: made.Tenant, App: made.App, Secret: made.Secret, Mailbox: fakegraph.Mailbox}
	mail := graph.Mail{To: []string{"a@example.org", "b@example.org"}, Subject: "Kritisch:\r\n Müller", HTML: "<p>ä</p>",
		Files: []graph.File{{Name: "v.png", Type: "image/png", ID: "chart1", Data: []byte{1, 2}}, {Name: "r.csv", Type: "text/csv", Data: []byte("x")}}}
	if err := c.Send(ctx, a, mail); err != nil {
		t.Fatal(err)
	}
	s.Expire() // the short token is no good any more: a new one is asked for
	if err := c.Send(ctx, a, mail); err != nil {
		t.Fatal(err)
	}
	sent := s.Sent()
	raw, _ := json.Marshal(sent[0].Body)
	if len(sent) != 2 || sent[0].From != fakegraph.Mailbox || sent[0].Body["saveToSentItems"] != false {
		t.Fatalf("sent %d %s", len(sent), raw)
	}
	for _, want := range []string{`"subject":"Kritisch: Müller"`, `"contentType":"HTML"`, `"address":"b@example.org"`, `"contentBytes":"AQI="`, `"contentId":"chart1","contentType":"image/png","isInline":true`,
		`"#microsoft.graph.fileAttachment"`} {
		if !strings.Contains(string(raw), want) {
			t.Errorf("%s is missing in %s", want, raw)
		}
	}
	a.Mailbox = "nobody@muster.example"
	if err := c.Send(ctx, a, mail); !strings.Contains(text(err), "nobody@muster.example gibt es bei Microsoft 365 nicht") {
		t.Errorf("unknown mailbox: %v", err)
	}

	again, err := setup(t, c, graph.Wanted{App: made.App})
	if err != nil || again.App != made.App || again.Secret == made.Secret {
		t.Fatalf("again %+v %v", again, err)
	}
	if _, secrets, rights := s.App(); len(secrets) != 2 || len(rights) != 1 {
		t.Fatalf("again: secrets %v rights %v", secrets, rights)
	}
}

// For one mailbox only the right comes from Exchange: here the app must not get it.
func TestSetupLimited(t *testing.T) {
	s, c := start(t)
	made, err := setup(t, c, graph.Wanted{Limited: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, rights := s.App(); len(rights) != 0 {
		t.Fatalf("rights %v", rights)
	}
	err = c.Send(context.Background(), graph.Account{Tenant: made.Tenant, App: made.App, Secret: made.Secret, Mailbox: fakegraph.Mailbox}, graph.Mail{To: []string{"a@example.org"}})
	if !strings.Contains(text(err), "Mail.Send") {
		t.Fatalf("error %v", err)
	}
}

// What went wrong halfway leaves nothing behind at Microsoft.
func TestSetupFails(t *testing.T) {
	s, c := start(t)
	s.NoKey(true)
	if _, err := setup(t, c, graph.Wanted{}); err == nil {
		t.Fatal("no error")
	}
	if exists, _, _ := s.App(); exists {
		t.Error("half an app is left")
	}
	s.NoKey(false)
	s.NoAdmin()
	if _, err := setup(t, c, graph.Wanted{}); !strings.Contains(text(err), "globaler Administrator") {
		t.Errorf("not an administrator: %v", err)
	}
	s.TypeAfter(-1)
	if _, err := setup(t, c, graph.Wanted{}); !errors.Is(err, graph.ErrWaiting) {
		t.Errorf("the code was not typed in: %v", err)
	}
}

func TestPerson(t *testing.T) {
	s, c := start(t)
	ctx := context.Background()
	code, err := c.Begin(ctx, fakegraph.TenantID, fakegraph.ClientID)
	if err != nil {
		t.Fatal(err)
	}
	long, account, err := c.Finish(ctx, fakegraph.TenantID, fakegraph.ClientID, code.Device)
	if err != nil || account != fakegraph.Person || long == "" {
		t.Fatalf("%q %q %v", long, account, err)
	}
	a := graph.Account{Tenant: fakegraph.TenantID, App: fakegraph.ClientID, Person: true,
		Load: func(context.Context) (string, error) { return long, nil }, Keep: func(_ context.Context, v string) error { long = v; return nil }}
	for range 3 { // the long token changes with each use
		c.Forget()
		if err := c.Send(ctx, a, graph.Mail{To: []string{"a@example.org"}, Subject: "x", HTML: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	if sent := s.Sent(); len(sent) != 3 || sent[0].From != fakegraph.Person || long != "long+++" {
		t.Fatalf("sent %+v, token %q", sent, long)
	}
	s.SignOut()
	if err := c.Send(ctx, a, graph.Mail{To: []string{"a@example.org"}}); !strings.Contains(text(err), "gilt nicht mehr") {
		t.Errorf("signed out: %v", err)
	}
}

func TestWrongApp(t *testing.T) {
	s, c := start(t)
	ctx := context.Background()
	send := func(a graph.Account) string {
		err := c.Send(ctx, a, graph.Mail{To: []string{"a@example.org"}})
		if err != nil && strings.Contains(err.Error(), "geheim-1") {
			t.Errorf("the secret is in the error: %v", err)
		}
		return text(err)
	}
	for _, x := range []struct {
		a    graph.Account
		want string
	}{
		{graph.Account{Tenant: "other.example", App: fakegraph.ClientID, Secret: "geheim-1"}, "Mandanten kennt Microsoft nicht"},
		{graph.Account{Tenant: fakegraph.TenantID, App: fakegraph.MadeID, Secret: "geheim-1"}, "App kennt Microsoft"},
		{graph.Account{Tenant: fakegraph.TenantID, App: fakegraph.ClientID, Secret: "geheim-1"}, "Clientschlüssel stimmt nicht"},
		{graph.Account{Tenant: fakegraph.TenantID, App: fakegraph.ClientID}, "Clientschlüssel fehlt"},
		{graph.Account{Tenant: fakegraph.TenantID, App: fakegraph.ClientID, Secret: fakegraph.Secret, Mailbox: fakegraph.Mailbox}, "Berechtigung Mail.Send"}, // it only reads
	} {
		if got := send(x.a); !strings.Contains(got, x.want) {
			t.Errorf("%s: %q, want %q", x.a.App, got, x.want)
		}
	}
	// too large, too busy, and a redirect that would take the token along
	made, err := setup(t, c, graph.Wanted{})
	if err != nil {
		t.Fatal(err)
	}
	a := graph.Account{Tenant: made.Tenant, App: made.App, Secret: made.Secret, Mailbox: fakegraph.Mailbox}
	status := 0
	s.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		if !strings.HasSuffix(r.URL.Path, "/sendMail") {
			return false
		}
		w.Header().Set("Location", "https://elsewhere.example/")
		w.WriteHeader(status)
		return true
	})
	for code, want := range map[int]string{413: "zu groß", 429: "überlastet", 503: "überlastet", 307: "HTTP 307", 401: "lehnt den Zugang ab"} {
		status = code
		if got := send(a); !strings.Contains(got, want) {
			t.Errorf("HTTP %d: %q", code, got)
		}
	}
}

func TestIDs(t *testing.T) {
	for s, want := range map[string]bool{fakegraph.TenantID: true, "muster.onmicrosoft.com": true, "muster": false, "common": false, "a.de/../x": false, "": false} {
		if graph.Tenant(s, false) != want {
			t.Errorf("tenant %q", s)
		}
	}
	if !graph.Tenant("consumers", true) || !graph.App(fakegraph.ClientID) || graph.App("muster.example") {
		t.Error("ids")
	}
}
