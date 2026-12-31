package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/graph"
	"pk95monitoring/internal/notify"
)

// Mails over Microsoft 365. The way in belongs to the notification settings; what a person signed in with (the long token) is
// kept apart, because Microsoft hands out a new one with each use.

const (
	keyGraphToken = "graph.token"     // graphToken
	keyGraphNoted = "graph.key_noted" // the end of the app's key and the days before it that were last told ("2028-12-31/30")
	graphKeySoon  = 30                // days before the end of the key from which the overview says so
	graphWork     = 4 * time.Minute   // for making the app at Microsoft
	graphDay      = "2006-01-02"      // of Settings.GraphExpires
	graphAgain    = "Fang bitte noch einmal an."
)

// graphToken is the long token of the person who signed in, and the app it is good for.
type graphToken struct {
	Tenant string `json:"tenant"`
	App    string `json:"app"`
	Token  string `json:"token"`
}

func (t graphToken) of(s notify.Settings) bool {
	return t.Token != "" && strings.EqualFold(t.Tenant, s.GraphTenant) && strings.EqualFold(t.App, s.GraphClient)
}

// graphSignIn is somebody who is about to type in a code at Microsoft. There is one at a time, and the server keeps its secret half.
type graphSignIn struct {
	code        graph.Code
	tenant, app string        // whom a person signs in to
	want        *graph.Wanted // an administrator signs in, to have an app made
	user        int64
	until, next time.Time

	busy, making, over bool
	wrong              error
}

// GraphStep tells how far a sign-in is.
type GraphStep struct {
	Waiting bool `json:"waiting,omitempty"` // for the code to be typed in
	Making  bool `json:"making,omitempty"`  // the app is being made
	Done    bool `json:"done,omitempty"`
}

// GraphCode is what somebody types in at Microsoft.
type GraphCode struct {
	Code    string `json:"code"`
	URL     string `json:"url"`
	Minutes int    `json:"minutes"`
}

// ErrGraphNone: there is no sign-in to wait for (any more).
var ErrGraphNone = errors.New("Es läuft keine Anmeldung. " + graphAgain)

// sendGraph sends a mail over Microsoft 365 (notify.Sender).
func (c *Core) sendGraph(ctx context.Context, s notify.Settings, m graph.Mail) error {
	a := graph.Account{Tenant: s.GraphTenant, App: s.GraphClient, Secret: s.GraphSecret, Person: s.GraphSignIn == notify.GraphPerson, Mailbox: s.MailFrom,
		Load: func(context.Context) (string, error) {
			c.graphTokenMu.Lock()
			defer c.graphTokenMu.Unlock()
			var t graphToken
			if err := c.St.GetSetting(keyGraphToken, &t); err != nil || !t.of(s) {
				return "", err
			}
			return t.Token, nil
		},
		Keep: func(_ context.Context, long string) error {
			c.graphTokenMu.Lock()
			defer c.graphTokenMu.Unlock()
			var t graphToken
			if err := c.St.GetSetting(keyGraphToken, &t); err != nil || !t.of(s) { // signed out meanwhile
				return err
			}
			t.Token = long
			return c.St.SetSetting(keyGraphToken, t)
		}}
	err := c.Graph.Send(ctx, a, m)
	if e, ok := errors.AsType[*graph.Error](err); ok && e.Detail() != "" {
		log.Printf("graph: %s (%s)", e.Text, e.Detail())
	}
	return err
}

func (c *Core) setGraphToken(t graphToken) error {
	c.graphTokenMu.Lock()
	defer c.graphTokenMu.Unlock()
	c.Graph.Forget()
	return c.St.SetSetting(keyGraphToken, t)
}

// keepGraph takes from the stored settings what no form may say: who signed in, and what the server has made. All of it, and the
// secret, belongs to the app it was stored for.
func keepGraph(n *notify.Settings, old notify.Settings) {
	n.GraphTenant, n.GraphClient, n.GraphSecret = strings.TrimSpace(n.GraphTenant), strings.TrimSpace(n.GraphClient), strings.TrimSpace(n.GraphSecret)
	n.GraphAccount, n.GraphObject, n.GraphExpires, n.GraphLimited = old.GraphAccount, old.GraphObject, old.GraphExpires, old.GraphLimited
	same := strings.EqualFold(n.GraphTenant, old.GraphTenant) && strings.EqualFold(n.GraphClient, old.GraphClient)
	switch {
	case !same:
		n.GraphAccount, n.GraphObject, n.GraphExpires, n.GraphLimited = "", "", "", false
		if n.GraphSecret == old.GraphSecret {
			n.GraphSecret = ""
		}
	case n.GraphSecret == "":
		n.GraphSecret = old.GraphSecret
	case n.GraphSecret != old.GraphSecret:
		n.GraphExpires = "" // a person brought a new one, and only they know how long it lasts
	}
}

// validateMail checks how mails go out (keys "notify.*").
func validateMail(n *notify.Settings, errs map[string]string) {
	person := n.GraphSignIn == notify.GraphPerson
	tenant, app := n.GraphTenant == "" || graph.Tenant(n.GraphTenant, person), n.GraphClient == "" || graph.App(n.GraphClient)
	switch n.MailVia {
	case notify.ViaSMTP:
		if n.MailEnabled && n.SMTPHost == "" {
			errs["notify.smtp_host"] = "SMTP-Server angeben."
		}
	case notify.ViaGraph:
		if !person && n.GraphSignIn != notify.GraphApp {
			errs["notify.graph_sign_in"] = "Ungültiger Zugang."
		}
		if !tenant {
			errs["notify.graph_tenant"] = "Verzeichnis-ID oder eine Domain des Mandanten angeben."
		}
		if !app {
			errs["notify.graph_client"] = "Anwendungs-ID angeben, z. B. 00000000-0000-0000-0000-000000000000."
		}
		if n.MailEnabled && tenant && app && !n.GraphReady() {
			errs["notify.mail_via"] = "Zuerst Microsoft 365 verbinden."
		}
	default:
		errs["notify.mail_via"] = "Ungültiger Weg."
	}
	if !n.MailEnabled {
		return
	}
	if n.MailVia != notify.ViaGraph || !person { // else the mailbox of the person is the sender
		if n.MailFrom == "" {
			errs["notify.mail_from"] = "Absender angeben."
		} else if !notify.ValidAddress(n.MailFrom) {
			errs["notify.mail_from"] = "Keine gültige Mailadresse."
		}
	}
	if n.MailTo == "" {
		errs["notify.mail_to"] = "Mindestens einen Empfänger angeben."
	}
	for _, a := range notify.Recipients(n.MailTo) {
		if !notify.ValidAddress(a) {
			errs["notify.mail_to"] = "Keine gültige Mailadresse: " + a
			break
		}
	}
}

// changeNotify changes the stored notification settings.
func (c *Core) changeNotify(f func(*notify.Settings)) error {
	c.smu.Lock()
	s := c.settings
	old := s.Notify
	f(&s.Notify)
	err := c.St.SetSetting(keySettings, s)
	if err == nil {
		c.settings = s
	}
	c.smu.Unlock()
	if err == nil {
		c.forgetFailures(old, s.Notify)
	}
	return err
}

// ---- signing in ----

// GraphSetup gets the code an administrator of the company types in, so that the server may make the app itself. limited: the
// app gets no right here, it is given in Exchange for one mailbox.
func (c *Core) GraphSetup(ctx context.Context, user int64, limited bool) (GraphCode, error) {
	n := c.Settings().Notify
	want := &graph.Wanted{Limited: limited}
	if n.GraphObject != "" && n.GraphLimited == limited { // the one from before gets a new secret
		want.App = n.GraphClient
	}
	code, err := c.Graph.BeginSetup(ctx)
	if err != nil {
		return GraphCode{}, err
	}
	return c.expect(&graphSignIn{code: code, want: want, user: user})
}

// GraphPerson gets the code a person types in, for an app of theirs. The first result has the errors of the fields.
func (c *Core) GraphPerson(ctx context.Context, user int64, tenant, app string) (map[string]string, GraphCode, error) {
	tenant, app = strings.TrimSpace(tenant), strings.TrimSpace(app)
	errs := map[string]string{}
	if !graph.Tenant(tenant, true) {
		errs["graph_tenant"] = "Verzeichnis-ID oder eine Domain des Mandanten angeben, für ein privates Konto „consumers“."
	}
	if !graph.App(app) {
		errs["graph_client"] = "Anwendungs-ID angeben, z. B. 00000000-0000-0000-0000-000000000000."
	}
	if len(errs) > 0 {
		return errs, GraphCode{}, nil
	}
	code, err := c.Graph.Begin(ctx, tenant, app)
	if err != nil {
		return nil, GraphCode{}, err
	}
	out, err := c.expect(&graphSignIn{code: code, tenant: tenant, app: app, user: user})
	return nil, out, err
}

func (c *Core) expect(w *graphSignIn) (GraphCode, error) {
	now := c.Now()
	w.until, w.next = now.Add(time.Duration(w.code.Expires)*time.Second), now.Add(time.Duration(w.code.Interval)*time.Second)
	c.graphMu.Lock()
	defer c.graphMu.Unlock()
	if c.graphWait != nil && c.graphWait.making {
		return GraphCode{}, errors.New("Es wird gerade schon etwas eingerichtet.")
	}
	c.graphWait = w
	return GraphCode{Code: w.code.User, URL: w.code.URL, Minutes: w.code.Expires / 60}, nil
}

// GraphAwait tells how far the sign-in of user is, and asks Microsoft when it is time to. The work goes on by itself: the code
// works once, and a page that is closed must not leave half an app behind.
func (c *Core) GraphAwait(ctx context.Context, user int64, name string) (GraphStep, error) {
	c.graphMu.Lock()
	defer c.graphMu.Unlock()
	w, now := c.graphWait, c.Now()
	switch {
	case w == nil || w.user != user:
		return GraphStep{}, ErrGraphNone
	case w.over:
		c.graphWait = nil
		return GraphStep{Done: w.wrong == nil}, w.wrong
	case w.busy:
		return GraphStep{Waiting: !w.making, Making: w.making}, nil
	case now.After(w.until):
		c.graphWait = nil
		return GraphStep{}, errors.New("Der Code ist abgelaufen. " + graphAgain)
	case now.Before(w.next):
		return GraphStep{Waiting: true}, nil
	}
	w.next, w.busy = now.Add(time.Duration(w.code.Interval)*time.Second), true
	known := make(chan struct{}) // whether the code was typed in
	tell := sync.OnceFunc(func() { close(known) })
	c.notifyWG.Add(1)
	go func() {
		defer c.notifyWG.Done()
		defer tell()
		ctx, cancel := context.WithTimeout(context.Background(), graphWork)
		defer cancel()
		err := c.finishGraph(ctx, w, name, func() {
			c.graphMu.Lock()
			w.making = true
			c.graphMu.Unlock()
			tell()
		})
		c.graphMu.Lock()
		defer c.graphMu.Unlock()
		w.busy, w.making = false, false
		if !errors.Is(err, graph.ErrWaiting) {
			w.over, w.wrong = true, err
		}
	}()
	c.graphMu.Unlock()
	select {
	case <-known:
	case <-ctx.Done():
	}
	c.graphMu.Lock()
	return GraphStep{Waiting: !w.making, Making: w.making}, nil // what came of it: with the next question
}

// finishGraph asks what became of the code and stores what Microsoft gives us then.
func (c *Core) finishGraph(ctx context.Context, w *graphSignIn, user string, making func()) error {
	if w.want == nil {
		long, account, err := c.Graph.Finish(ctx, w.tenant, w.app, w.code.Device)
		if err != nil {
			return err
		}
		if err := c.setGraphToken(graphToken{Tenant: w.tenant, App: w.app, Token: long}); err != nil {
			return err
		}
		err = c.changeNotify(func(n *notify.Settings) {
			if !strings.EqualFold(n.GraphTenant, w.tenant) || !strings.EqualFold(n.GraphClient, w.app) {
				n.GraphSecret, n.GraphObject, n.GraphExpires, n.GraphLimited = "", "", "", false
			}
			n.GraphSignIn, n.GraphTenant, n.GraphClient, n.GraphAccount = notify.GraphPerson, w.tenant, w.app, account
		})
		if err == nil {
			c.Event("info", "System", "Microsoft 365 für E-Mails verbunden", fmt.Sprintf("Mit dem Konto %s, von %s.", account, user), nil, false)
		}
		return err
	}
	made, err := c.Graph.FinishSetup(ctx, w.code.Device, *w.want, making)
	if err != nil {
		return err
	}
	if err := c.setGraphToken(graphToken{}); err != nil {
		return err
	}
	err = c.changeNotify(func(n *notify.Settings) {
		n.GraphSignIn, n.GraphTenant, n.GraphClient, n.GraphSecret, n.GraphAccount = notify.GraphApp, made.Tenant, made.App, made.Secret, ""
		n.GraphObject, n.GraphExpires, n.GraphLimited = made.Object, made.Expires.Format(graphDay), w.want.Limited
	})
	if err == nil {
		c.Event("info", "System", "Microsoft 365 für E-Mails eingerichtet", fmt.Sprintf("App „%s“, von %s mit dem Konto %s.", graph.AppName, user, made.By), nil, false)
	}
	return err
}

// GraphLeave forgets the person who signed in.
func (c *Core) GraphLeave(user string) error {
	account := c.Settings().Notify.GraphAccount
	if err := errors.Join(c.setGraphToken(graphToken{}), c.changeNotify(func(n *notify.Settings) { n.GraphAccount = "" })); err != nil {
		return err
	}
	if account != "" {
		c.Event("info", "System", "Microsoft 365 für E-Mails getrennt", fmt.Sprintf("Konto %s, von %s.", account, user), nil, false)
	}
	return nil
}

// ---- the key of the app ends ----

// GraphKeyEnds returns the day the key of the app ends that mails are sent with ("2028-12-31") and the days left, when it is
// known and soon.
func (c *Core) GraphKeyEnds() (day string, left int, soon bool) {
	s := c.Settings()
	n := s.Notify
	if n.MailVia != notify.ViaGraph || n.GraphSignIn == notify.GraphPerson || !n.MailEnabled && !s.Report.Enabled {
		return "", 0, false
	}
	end, err := time.ParseInLocation(graphDay, n.GraphExpires, time.Local)
	if err != nil {
		return "", 0, false
	}
	now := c.Now().Local()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.Local)
	left = int(math.Round(end.Sub(today).Hours() / 24)) // a day may have 23 or 25 hours
	if left > graphKeySoon {
		return "", 0, false
	}
	return n.GraphExpires, left, true
}

// graphKeyTick says 30 and 7 days before, while mails still arrive, that the key of the app ends.
func (c *Core) graphKeyTick() {
	day, left, soon := c.GraphKeyEnds()
	if !soon || left < 0 {
		return
	}
	stage := day + "/30"
	if left <= 7 {
		stage = day + "/7"
	}
	var noted string
	if err := c.St.GetSetting(keyGraphNoted, &noted); err != nil || noted == stage {
		return
	}
	if err := c.St.SetSetting(keyGraphNoted, stage); err != nil {
		log.Printf("graph: %v", err)
		return
	}
	end, _ := time.Parse(graphDay, day)
	c.Event("warning", "Benachrichtigung", "Der Schlüssel für Microsoft 365 läuft bald ab", fmt.Sprintf(
		"Er gilt bis zum %s. Danach kommen keine E-Mails mehr an. Einen neuen gibt es unter Einstellungen → Benachrichtigungen mit „Noch einmal anmelden“.", end.Format("02.01.2006")), nil, true)
}
