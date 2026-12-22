package core

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

func TestStatusPageSave(t *testing.T) {
	e := newEnv(t, Options{})
	srv := e.agentDevice(t, "srv-alpha", func(d *model.Device) { d.Group = "Server" })

	_, errs, err := e.c.SaveStatusPage(StatusPage{Enabled: true, NoticeLevel: "loud", Range: "2w"})
	if err != nil || errs["name"] == "" || errs["range"] == "" || errs["components"] == "" || errs["notice_level"] == "" {
		t.Fatalf("enabled without services: %v %v", errs, err)
	}
	_, errs, _ = e.c.SaveStatusPage(StatusPage{Components: []StatusComponent{{Mode: "sometimes", Devices: []string{"gone"}}}})
	for _, k := range []string{"components.0.name", "components.0.mode", "components.0.targets"} {
		if errs[k] == "" {
			t.Errorf("no error for %s: %v", k, errs)
		}
	}

	p, errs, err := e.c.SaveStatusPage(StatusPage{Name: " Kunde ", Enabled: true, Title: "  Status   Muster ", Notice: "Provider gestört",
		Components: []StatusComponent{{Name: "Dateiablage", Devices: []string{srv, srv, "gone"}, Folders: []string{" Server/ ", "Server"}}}})
	if err != nil || len(errs) > 0 {
		t.Fatalf("save: %v %v", errs, err)
	}
	cp := p.Components[0]
	if p.ID == "" || p.Name != "Kunde" || p.Range != StatusMonth || len(p.Token) != statusTokenLen || p.Title != "Status Muster" || p.NoticeLevel != "info" || p.NoticeAt == 0 ||
		cp.Mode != StatusOutage || cp.ID == "" || len(cp.Devices) != 1 || len(cp.Folders) != 1 {
		t.Fatalf("saved %+v", p)
	}
	if !e.c.StatusTokenValid(p.Token) || e.c.StatusTokenValid("") || e.c.StatusTokenValid(p.Token[1:]) {
		t.Fatal("token check")
	}
	// the token survives a save (the client cannot set it), the notice time a save without change
	e.clk.Add(time.Minute)
	p2, _, _ := e.c.SaveStatusPage(StatusPage{ID: p.ID, Name: "Kunde", Enabled: true, Token: "mine", Notice: "Provider gestört", Components: p.Components})
	if p2.Token != p.Token || p2.NoticeAt != p.NoticeAt || p2.Components[0].ID != cp.ID {
		t.Fatalf("second save %+v", p2)
	}
	r, err := e.c.RotateStatusToken(p.ID)
	if err != nil || r.Token == p.Token || e.c.StatusTokenValid(p.Token) || !e.c.StatusTokenValid(r.Token) {
		t.Fatalf("rotate: %+v %v", r, err)
	}
	if lastEventBody(t, e, "Neuer Link für die Statusseite") == "" {
		t.Fatal("no event for the new link")
	}
	// switched off: the link shows nothing
	if _, _, err := e.c.SaveStatusPage(StatusPage{ID: p.ID, Name: "Kunde", Components: p.Components}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.PublicStatus(context.Background(), r.Token); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("public while off: %v", err)
	}
	// stored: a new engine on the same store has the page
	c2, err := New(e.st, e.c.Opt)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := c2.StatusPage(p.ID); err != nil || got.Token != r.Token || len(got.Components) != 1 {
		t.Fatalf("reloaded %+v", got)
	}
}

func TestStatusPagePublic(t *testing.T) {
	e := newEnv(t, Options{}) // the clock is 2026-11-11 10:00
	old := func(group string) func(*model.Device) {
		return func(d *model.Device) { d.Group, d.Created = group, e.clk.Now().AddDate(0, 0, -60).Unix() }
	}
	a := e.agentDevice(t, "srv-alpha", old("Server/Nord"))
	b := e.agentDevice(t, "srv-beta", old("Server"))
	w := e.agentDevice(t, "web-gamma", old("Web"))
	ok := model.Check{Key: "svc", Name: "Dienst", Group: "Dienste", State: model.StateOK}
	crit := model.Check{Key: "svc", Name: "Dienst", Group: "Dienste", State: model.StateCrit, Message: "gestoppt"}
	warn := model.Check{Key: "http", Name: "Startseite", Group: "Web", State: model.StateWarn, Message: "langsam"}
	for _, id := range []string{a, b, w} {
		e.report(t, id, ok)
	}
	// an outage of alpha three days ago, 30 minutes
	t0 := time.Date(2026, 11, 8, 12, 0, 0, 0, time.Local).Unix()
	aid, err := e.st.OpenAlert(model.Alert{DeviceID: a, DeviceName: a, CheckKey: reachKey, CheckName: "Erreichbarkeit", Severity: model.StateCrit, Started: t0})
	if err != nil {
		t.Fatal(err)
	}
	if err := e.st.CloseAlert(aid, t0+1800); err != nil {
		t.Fatal(err)
	}
	if _, errs, err := e.c.SaveWindow(MaintWindow{Name: "Patchen", Enabled: true, Public: true, Repeat: RepeatDaily, Start: "22:00",
		Minutes: 120, Folders: []string{"Server"}, Note: "Neustarts"}); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if _, _, err := e.c.SaveWindow(MaintWindow{Name: "Intern", Enabled: true, Repeat: RepeatDaily, Start: "23:00",
		Minutes: 60, Devices: []string{w}}); err != nil {
		t.Fatal(err)
	}
	p, errs, err := e.c.SaveStatusPage(StatusPage{Name: "Kunde", Enabled: true, Intro: "Hotline 123", Components: []StatusComponent{
		{Name: "Dateiablage", Note: "Laufwerk S:", Folders: []string{"Server"}},
		{Name: "Webseite", Mode: StatusAll, Devices: []string{w}},
	}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	ctx := context.Background()
	get := func() PublicStatus {
		t.Helper()
		s, err := e.c.PublicStatus(ctx, p.Token)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}

	s := get()
	if s.State != PubOK || s.Text != "Alle Dienste betriebsbereit" || len(s.Components) != 2 || s.Intro != "Hotline 123" || s.Range != StatusMonth {
		t.Fatalf("all ok: %+v", s)
	}
	fs := s.Components[0]
	if fs.State != PubOK || fs.Members != 0 || len(fs.History) != statusDays || fs.History[statusDays-1].Day != "2026-11-11" {
		t.Fatalf("Dateiablage %+v", fs)
	}
	// one of the two servers was down: a partial outage, no disruption
	if d := fs.History[26]; d.Day != "2026-11-08" || d.State != PubWarn || d.Down != 0 || d.Limited != 1800 {
		t.Fatalf("outage day %+v", d)
	}
	if fs.Availability == nil || *fs.Availability != 100 {
		t.Fatalf("availability %v", fs.Availability)
	}
	if web := s.Components[1]; web.History[26].State != PubOK || web.Availability == nil || *web.Availability != 100 {
		t.Fatalf("Webseite %+v", web)
	}
	if len(s.Maintenance) != 1 || s.Maintenance[0].Name != "Patchen" || s.Maintenance[0].Running ||
		s.Maintenance[0].Start != time.Date(2026, 11, 11, 22, 0, 0, 0, time.Local).Unix() ||
		len(s.Maintenance[0].Components) != 1 || s.Maintenance[0].Components[0] != "Dateiablage" {
		t.Fatalf("maintenance %+v", s.Maintenance)
	}
	raw, _ := json.Marshal(s)
	for _, secret := range []string{a, b, w, "10.0.0.9", "Intern", "Erreichbarkeit", "gestoppt"} {
		if strings.Contains(string(raw), secret) {
			t.Errorf("public status names %q: %s", secret, raw)
		}
	}

	// a critical check is no outage of an "outage" service, a warning limits an "all" service;
	// one of two silent agents is a partial outage
	e.report(t, w, ok, warn)
	if s := get(); s.State != PubOK {
		t.Fatalf("cached view changed: %+v", s.State)
	}
	e.clk.Add(4 * time.Minute)
	e.report(t, a, crit)
	e.report(t, w, ok, warn)
	e.c.checkSilence() // beta has not reported for 4 minutes
	e.clk.Add(statusCacheTTL)
	e.report(t, a, crit)
	e.report(t, w, ok, warn)
	s = get()
	fs, web := s.Components[0], s.Components[1]
	if fs.State != PubWarn || fs.Text != "Teilweise gestört" || fs.Since == 0 {
		t.Fatalf("partial outage %+v", fs)
	}
	if web.State != PubWarn || web.Text != "Eingeschränkt" || web.History[statusDays-1].State != PubWarn {
		t.Fatalf("limited %+v", web)
	}
	if s.State != PubWarn || s.Text != "Einzelne Dienste eingeschränkt" {
		t.Fatalf("overall %+v", s)
	}
	if today := fs.History[statusDays-1]; today.State != PubWarn || today.Limited == 0 {
		t.Fatalf("today %+v", today)
	}

	// maintenance by hand; the preview counts the devices
	if _, err := e.c.SetMaintenance(w, e.clk.Now().Add(time.Hour).Unix(), ""); err != nil {
		t.Fatal(err)
	}
	pv, err := e.c.StatusPreview(ctx, p)
	if err != nil {
		t.Fatal(err)
	}
	if web := pv.Components[1]; web.State != PubMaint || web.Until == 0 || pv.Components[0].Members != 2 {
		t.Fatalf("preview %+v", pv.Components)
	}
}

func TestOverallState(t *testing.T) {
	c := func(states ...string) []PublicComponent {
		out := []PublicComponent{}
		for _, s := range states {
			out = append(out, PublicComponent{State: s})
		}
		return out
	}
	for _, tc := range []struct {
		in    []PublicComponent
		state string
	}{
		{c(), PubUnknown}, {c(PubOK, PubUnknown), PubOK}, {c(PubOK, PubMaint), PubMaint},
		{c(PubMaint, PubWarn), PubWarn}, {c(PubCrit, PubOK), PubCrit}, {c(PubUnknown), PubUnknown},
	} {
		if s, _ := overallState(tc.in); s != tc.state {
			t.Errorf("%v: %s, want %s", tc.in, s, tc.state)
		}
	}
	if _, text := overallState(c(PubCrit, PubCrit)); text != "Größere Störung" {
		t.Errorf("all down: %s", text)
	}
}

// A device without a reachability check (network checks) is down in an "outage" service when
// it is critical, an agent with a critical check is not.
func TestStatusOutageWithoutReach(t *testing.T) {
	e := newEnv(t, Options{})
	net := e.agentDevice(t, "net-delta", nil)
	agent := e.agentDevice(t, "srv-alpha", nil)
	e.report(t, agent, model.Check{Key: "svc", Name: "Dienst", State: model.StateCrit})
	e.c.mu.Lock()
	e.c.rt[net].st = model.DeviceStatus{DeviceID: net, State: model.StateCrit, Since: 5,
		Checks: []model.CheckStatus{{Check: model.Check{Key: "net:http", Name: "Startseite", State: model.StateCrit}}}}
	e.c.mu.Unlock()
	s, err := e.c.buildStatus(context.Background(), StatusPage{Components: []StatusComponent{
		{Name: "Web", Mode: StatusOutage, Devices: []string{net}},
		{Name: "Server", Mode: StatusOutage, Devices: []string{agent}},
	}}, false)
	if err != nil {
		t.Fatal(err)
	}
	if web := s.Components[0]; web.State != PubCrit || web.Since != 5 {
		t.Errorf("net device %+v", web)
	}
	if srv := s.Components[1]; srv.State != PubOK {
		t.Errorf("agent with a critical check %+v", srv)
	}
}

func TestStatusChecksAndTemplates(t *testing.T) {
	e := newEnv(t, Options{})
	ad := func(state string) []model.Check {
		return []model.Check{
			{Key: "ad:dc", Name: "Domänencontroller", Group: "Active Directory", State: model.StateOK},
			{Key: "ad:repl:dc9", Name: "Replikation von DC9", Group: "Active Directory", State: state},
			{Key: "svc", Name: "Dienst", Group: "Dienste", State: model.StateCrit},
		}
	}
	a := e.agentDevice(t, "dc-a", nil)
	b := e.agentDevice(t, "dc-b", nil)
	e.report(t, a, ad(model.StateOK)...)
	e.report(t, b, ad(model.StateOK)...)
	ctx := context.Background()

	tpl := map[string]StatusTemplate{}
	for _, x := range e.c.StatusTemplates() {
		tpl[x.ID] = x
	}
	if !tpl[TplLogon].Ready || !strings.HasPrefix(tpl[TplLogon].Hint, "2 Domänencontroller: dc-a, dc-b") || tpl[TplM365].Ready ||
		!tpl[TplInternet].Ready || !strings.HasPrefix(tpl[TplInternet].Hint, "Legt das Gerät") || tpl[TplWebsite].Input != "url" {
		t.Fatalf("templates %+v", tpl)
	}
	page, _, _ := e.c.SaveStatusPage(StatusPage{Name: "Kunde"})
	if _, _, errs, _ := e.c.ApplyStatusTemplate(page.ID, TplM365, ""); errs["template"] == "" {
		t.Error("Microsoft 365 without a tenant")
	}
	p, msg, errs, err := e.c.ApplyStatusTemplate(page.ID, TplLogon, "")
	if err != nil || len(errs) > 0 || msg != "Dienst „Windows-Anmeldung“ angelegt." {
		t.Fatalf("logon: %v %v %q", errs, err, msg)
	}
	if cp := p.Components[0]; len(cp.Devices) != 2 || len(cp.Checks) != 1 || cp.Checks[0].Group != "Active Directory" {
		t.Fatalf("logon service %+v", cp)
	}
	// the critical service check is not selected; one of four AD checks failing is partial
	pv, _ := e.c.StatusPreview(ctx, p)
	if c0 := pv.Components[0]; c0.State != PubOK || c0.Members != 2 || c0.Units != 4 {
		t.Fatalf("logon ok %+v", c0)
	}
	e.report(t, a, ad(model.StateCrit)...)
	pv, _ = e.c.StatusPreview(ctx, p)
	if c0 := pv.Components[0]; c0.State != PubWarn || c0.Text != "Teilweise gestört" {
		t.Fatalf("logon partial %+v", c0)
	}
	if _, _, errs, _ := e.c.ApplyStatusTemplate(page.ID, TplLogon, ""); errs["template"] == "" {
		t.Error("the same service twice")
	}

	// internet: the device is created once and found afterwards
	p, msg, errs, err = e.c.ApplyStatusTemplate(page.ID, TplInternet, "")
	if err != nil || len(errs) > 0 || !strings.Contains(msg, "Neues Gerät „Internet“") {
		t.Fatalf("internet: %v %v %q", errs, err, msg)
	}
	inet := p.Components[1]
	dev, err := e.c.Device(inet.Devices[0])
	if err != nil || dev.Type != model.TypeNet || len(dev.Checks) != 4 || inet.Checks[0].Key != "net:*" {
		t.Fatalf("internet device %+v %+v %v", dev, inet, err)
	}
	for _, x := range e.c.StatusTemplates() {
		if x.ID == TplInternet && x.Hint != "Nutzt das vorhandene Gerät „Internet“." {
			t.Errorf("internet hint after creation: %q", x.Hint)
		}
	}

	// web site: address normalized, a device with HTTP and domain check
	if _, _, errs, _ := e.c.ApplyStatusTemplate(page.ID, TplWebsite, "ftp://muster.de"); errs["url"] == "" {
		t.Error("ftp accepted")
	}
	p, msg, errs, err = e.c.ApplyStatusTemplate(page.ID, TplWebsite, "muster-gmbh.de")
	if err != nil || len(errs) > 0 || !strings.Contains(msg, "„Webseite muster-gmbh.de“") {
		t.Fatalf("website: %v %v %q", errs, err, msg)
	}
	web := p.Components[2]
	wd, _ := e.c.Device(web.Devices[0])
	if web.Note != "muster-gmbh.de" || len(wd.Checks) != 2 || wd.Checks[0].Target != "https://muster-gmbh.de/" || web.Checks[0].Key != wd.Checks[0].Key() {
		t.Fatalf("website %+v %+v", web, wd.Checks)
	}

	// catalog: checks of the service's devices without reach and inventory
	cat := e.c.StatusCatalog([]string{a}, nil)
	if len(cat) != 1 || cat[0].Name != "dc-a" || len(cat[0].Checks) != 3 || cat[0].Checks[0].Group != "Active Directory" {
		t.Fatalf("catalog %+v", cat)
	}
	// a selection of a device that is deleted is dropped on the next save
	_, _, _ = e.c.SaveStatusPage(StatusPage{ID: page.ID, Name: "Kunde", Components: []StatusComponent{{Name: "x", Devices: []string{a}, Checks: []StatusCheck{{Device: "gone", Key: "svc"}, {Key: " "}, {Device: a, Key: "svc"}}}}})
	if page, _ = e.c.StatusPage(page.ID); len(page.Components) != 1 {
		t.Fatalf("page after save %+v", page)
	}
	if got := page.Components[0].Checks; len(got) != 1 || got[0].Device != a {
		t.Errorf("checks after save %+v", got)
	}
}

func TestIntersectAll(t *testing.T) {
	got := intersectAll([][]span{{{0, 10}, {20, 30}}, {{5, 25}}, {{0, 100}}})
	if len(got) != 2 || got[0] != (span{5, 10}) || got[1] != (span{20, 25}) {
		t.Errorf("intersection %v", got)
	}
	if intersectAll([][]span{{{0, 10}}, nil}) != nil {
		t.Error("a unit without failures")
	}
}

// Of an alert only the time it was critical is a disruption: one that ended as a warning was one, too, and one
// that is critical now was not from its start.
func TestStatusHistoryCritTime(t *testing.T) {
	e := newEnv(t, Options{})
	now := e.clk.Now().Unix()
	srv := e.agentDevice(t, "srv", func(d *model.Device) { d.Created = now - 60*86400 })
	e.report(t, srv, model.Check{Key: "svc", Name: "Dienst", State: model.StateOK}, model.Check{Key: "web", Name: "Web", State: model.StateOK})
	// minutes ago: start, then each change of the state, at last the end (0 = open)
	add := func(key string, start int64, end int64, states ...any) {
		t.Helper()
		a := model.Alert{DeviceID: srv, DeviceName: "srv", CheckKey: key, Severity: model.StateWarn, Started: now - start*60}
		id, err := e.st.OpenAlert(a)
		if err != nil {
			t.Fatal(err)
		}
		a.ID = id
		for i := 0; i < len(states); i += 2 {
			a.SetState(states[i].(string), "", now-int64(states[i+1].(int))*60)
			if err := e.st.UpdateAlert(a); err != nil {
				t.Fatal(err)
			}
		}
		if end > 0 {
			if err := e.st.CloseAlert(id, now-end*60); err != nil {
				t.Fatal(err)
			}
		}
	}
	add("svc", 600, 480, model.StateCrit, 570, model.StateWarn, 500) // warning 30 min, critical 70, warning 20
	add("svc", 120, 0, model.StateCrit, 30)                          // warning 90 min, critical for 30 until now
	add("web", 300, 290)                                             // only a warning: 10 min

	svc := []StatusCheck{{Device: srv, Key: "svc"}}
	for _, tc := range []struct {
		name          string
		cp            StatusComponent
		down, limited int64 // minutes
	}{
		{"device, all problems", StatusComponent{Mode: StatusAll}, 100, 150},
		{"device, outages", StatusComponent{Mode: StatusOutage}, 0, 0},
		{"check, all problems", StatusComponent{Mode: StatusAll, Checks: svc}, 100, 140},
		{"check, outages", StatusComponent{Mode: StatusOutage, Checks: svc}, 100, 0},
	} {
		tc.cp.Name, tc.cp.Devices = "Server", []string{srv}
		s, err := e.c.StatusPreview(context.Background(), StatusPage{Range: StatusDay24, Components: []StatusComponent{tc.cp}})
		if err != nil {
			t.Fatal(err)
		}
		var down, limited int64
		h := s.Components[0].History
		for _, b := range h {
			down, limited = down+b.Down, limited+b.Limited
		}
		if down != tc.down*60 || limited != tc.limited*60 {
			t.Errorf("%s: down %d min, limited %d min, want %d and %d", tc.name, down/60, limited/60, tc.down, tc.limited)
		}
		covered := now - h[0].From
		if av := s.Components[0].Availability; av == nil || math.Abs(*av-100*float64(covered-tc.down*60)/float64(covered)) > 1e-9 {
			t.Errorf("%s: availability %v", tc.name, av)
		}
	}
}

// Several pages: each has its own link, period and services; the single page of older versions
// becomes the first one.
func TestStatusPagesAndRanges(t *testing.T) {
	e := newEnv(t, Options{}) // the clock is 2026-11-11 10:00
	ctx := context.Background()
	now := e.clk.Now()
	srv := e.agentDevice(t, "srv", func(d *model.Device) { d.Created = now.AddDate(0, 0, -60).Unix() })
	e.report(t, srv, model.Check{Key: "svc", Name: "Dienst", State: model.StateOK})
	outage := func(ago, dur time.Duration) {
		t.Helper()
		start := now.Add(-ago).Unix()
		id, err := e.st.OpenAlert(model.Alert{DeviceID: srv, DeviceName: "srv", CheckKey: reachKey, Severity: model.StateCrit, Started: start})
		if err == nil {
			err = e.st.CloseAlert(id, start+int64(dur.Seconds()))
		}
		if err != nil {
			t.Fatal(err)
		}
	}
	outage(20*time.Minute, 3*time.Minute) // 09:40–09:43
	outage(5*time.Hour, 45*time.Minute)   // 05:00–05:45
	outage(50*time.Hour, time.Hour)

	comps := []StatusComponent{{Name: "Server", Devices: []string{srv}}}
	tokens := map[string]string{}
	var first StatusPage
	for _, tc := range []struct {
		rng         string
		bars, crit  int
		down, width int64
	}{
		{StatusHour, 30, 2, 180, 120},
		{StatusDay24, 48, 3, 180 + 2700, 1800},
		{StatusMonth, 30, 2, 180 + 2700 + 3600, 0}, // days last 23 to 25 hours,
	} {
		p, errs, err := e.c.SaveStatusPage(StatusPage{Name: "Seite " + tc.rng, Range: tc.rng, Enabled: true, Components: comps})
		if err != nil || len(errs) > 0 {
			t.Fatal(errs, err)
		}
		if first.ID == "" {
			first = p
		}
		tokens[p.Token] = tc.rng
		s, err := e.c.PublicStatus(ctx, p.Token)
		if err != nil || s.Range != tc.rng || len(s.Components[0].History) != tc.bars {
			t.Fatalf("%s: %+v %v", tc.rng, s, err)
		}
		h := s.Components[0].History
		var crit int
		var down int64
		for i, b := range h {
			if tc.width > 0 && b.To-b.From != tc.width || i > 0 && b.From != h[i-1].To || (b.Day != "") != (tc.rng == StatusMonth) {
				t.Errorf("%s: bar %d %+v", tc.rng, i, b)
			}
			if b.State == PubCrit {
				crit++
			}
			down += b.Down
		}
		if last := h[len(h)-1]; crit != tc.crit || down != tc.down || last.From > now.Unix() || last.To <= now.Unix() {
			t.Errorf("%s: %d bars down, %d s, last %+v", tc.rng, crit, down, last)
		}
		covered := now.Unix() - h[0].From
		if av := s.Components[0].Availability; av == nil || *av != 100*float64(covered-tc.down)/float64(covered) {
			t.Errorf("%s: availability %v", tc.rng, av)
		}
	}
	for tok, rng := range tokens { // cached: every link still shows its own page
		if s, err := e.c.PublicStatus(ctx, tok); err != nil || s.Range != rng {
			t.Errorf("link of %s shows %s (%v)", rng, s.Range, err)
		}
	}

	if _, errs, _ := e.c.SaveStatusPage(StatusPage{Name: "seite 24H"}); errs["name"] == "" {
		t.Error("the same name twice")
	}
	if _, _, err := e.c.SaveStatusPage(StatusPage{ID: "gone", Name: "x"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("save of an unknown page: %v", err)
	}
	if err := e.c.DeleteStatusPage(first.ID); err != nil || e.c.StatusTokenValid(first.Token) || len(e.c.StatusPages()) != 2 {
		t.Errorf("delete: %v %d", err, len(e.c.StatusPages()))
	}
	if err := e.c.DeleteStatusPage(first.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("delete twice: %v", err)
	}
}

func TestStatusPageMigration(t *testing.T) {
	e := newEnv(t, Options{})
	old := map[string]any{"enabled": true, "token": strings.Repeat("a", statusTokenLen), "title": "Alt", "components": []map[string]any{{"id": "x", "name": "Server", "mode": "outage"}}}
	if err := e.st.SetSetting(keyStatusPage, old); err != nil {
		t.Fatal(err)
	}
	reload := func() *Core {
		t.Helper()
		c, err := New(e.st, e.c.Opt)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	c := reload()
	l := c.StatusPages()
	if len(l) != 1 || l[0].ID == "" || l[0].Name != "Statusseite" || l[0].Range != StatusMonth || l[0].Title != "Alt" || len(l[0].Components) != 1 ||
		!c.StatusTokenValid(strings.Repeat("a", statusTokenLen)) {
		t.Fatalf("migrated %+v", l)
	}
	if c = reload(); len(c.StatusPages()) != 1 || c.StatusPages()[0].ID != l[0].ID {
		t.Fatalf("second start %+v", c.StatusPages())
	}
	if err := c.DeleteStatusPage(l[0].ID); err != nil {
		t.Fatal(err)
	}
	if c = reload(); len(c.StatusPages()) != 0 {
		t.Fatal("a deleted page came back")
	}
}

// A device added to a service later must not turn the earlier outages of the others into partial ones.
func TestStatusHistoryNewMember(t *testing.T) {
	now := time.Date(2026, 11, 11, 10, 0, 0, 0, time.Local)
	edges := statusRanges[StatusMonth].edges(now)
	down := now.AddDate(0, 0, -10).Unix()
	old := member{reach: true, d: model.Device{ID: "old", Created: now.AddDate(0, 0, -100).Unix()},
		alerts: []model.Alert{{CheckKey: reachKey, Severity: model.StateCrit, Started: down, Ended: down + 7200}}}
	added := func(at time.Time) member {
		return member{reach: true, d: model.Device{ID: "new", Created: at.Unix()}}
	}
	cp := StatusComponent{Mode: StatusOutage}
	_, alone := componentHistory(cp, []member{old}, edges, true, now.Unix())
	h, av := componentHistory(cp, []member{old, added(now.Add(-time.Hour))}, edges, true, now.Unix())
	if d := h[19]; d.State != PubCrit || d.Down != 7200 || d.Limited != 0 || *av != *alone || *av >= 100 {
		t.Errorf("added later: %+v, %v %% (alone %v %%)", d, *av, *alone)
	}
	// added in the middle of the outage: from then on it kept a part of the service up
	h, _ = componentHistory(cp, []member{old, added(time.Unix(down+3600, 0))}, edges, true, now.Unix())
	if d := h[19]; d.Down != 3600 || d.Limited != 3600 {
		t.Errorf("added during the outage: %+v", d)
	}
}

// The jobs are all a backup server has: they count for its service now and in the history.
func TestStatusHistoryBackupServer(t *testing.T) {
	now := time.Date(2026, 11, 11, 10, 0, 0, 0, time.Local)
	alerts := []model.Alert{{CheckKey: "veeam:job:1", Severity: model.StateCrit, Started: now.Unix() - 7200, CritFrom: now.Unix() - 7200}}
	today := func(typ string) StatusBar {
		m := member{reach: true, d: model.Device{ID: "x", Type: typ, Created: now.AddDate(0, 0, -60).Unix()}, alerts: alerts}
		h, _ := componentHistory(StatusComponent{Mode: StatusAll}, []member{m}, statusRanges[StatusMonth].edges(now), true, now.Unix())
		return h[statusDays-1]
	}
	if b := today(model.TypeVeeam); b.State != PubCrit || b.Down != 7200 {
		t.Errorf("backup server %+v", b)
	}
	if b := today(model.TypeProxmox); b.State != PubOK { // elsewhere backups have their own page
		t.Errorf("other device %+v", b)
	}
}
