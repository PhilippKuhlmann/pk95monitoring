package core

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/aiproto"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

func reviewEnv(t *testing.T) *env {
	t.Helper()
	e, _ := aiEnv(t)
	c := e.c
	h := hello()
	h.Models = append(h.Models, aiproto.Model{ID: aiproto.DefaultReviewModel, Name: "GLM 5.3", Input: .63, Cached: .158, Output: 2.52})
	c.AIHello(h)
	now := e.clk.Now().Unix()
	for i := range 7 { // a threshold that is too tight
		at := now - int64(i+1)*86400
		id, err := c.St.OpenAlert(model.Alert{DeviceID: "srv", DeviceName: "Fileserver Mustermann", CheckKey: "cpu", CheckName: "CPU", Severity: "warn", Message: "Passwort: geheim", Started: at})
		if err != nil {
			t.Fatal(err)
		}
		if err := c.St.CloseAlert(id, at+240); err != nil {
			t.Fatal(err)
		}
	}
	days := func(v float64) []model.Metric { return []model.Metric{{Name: "backup.age", Value: v, Unit: "h"}} }
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, id := range []string{"srv", "pve"} {
		d := c.devices[id]
		d.Created = now - 90*86400
		c.devices[id] = d
	}
	c.rt["pve"].st.Checks = []model.CheckStatus{
		{Check: model.Check{Key: "pve:node:knoten7", Name: "Knoten knoten7", State: model.StateOK}},
		{Check: model.Check{Key: "pve:vm:101", Name: "VM 101 Buchhaltung", State: model.StateWarn, Metrics: []model.Metric{{Name: "snapshot.age", Instance: "vm/101", Value: 40, Unit: "d"}}}, Native: model.StateOK, Reason: "Ältester Snapshot 40 Tage ≥ 30 Tage", Since: now - 86400},
		{Check: model.Check{Key: "pve:bak:101", Name: "Sicherung VM 101 Buchhaltung", State: model.StateCrit, Message: "Kanzlei Schmidt nicht erreichbar", Metrics: days(300)}, Native: model.StateOK, Since: now - 86400},
		{Check: model.Check{Key: "pve:storage:knoten7:Kanzlei-NAS", Name: "Speicher Kanzlei-NAS (knoten7)", State: model.StateCrit, Message: "Kanzlei-NAS weg"}, Native: model.StateCrit, Since: now - 7200},
	}
	return e
}

func TestAIReview(t *testing.T) {
	e := reviewEnv(t)
	c, ctx := e.c, context.Background()
	p, err := c.PreviewAI(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	if !p.Review || p.Model.ID != aiproto.DefaultReviewModel || p.MaxTokens != reviewMaxTokens || len(p.Left) != 2 || p.Estimate <= 0 || p.Estimate > .05 {
		t.Errorf("preview: %+v", p)
	}
	if s := p.Messages[1].Content; strings.Contains(s, `"Offene Probleme"`) || strings.Contains(s, `"Sicherungen"`) || !strings.Contains(s, "nicht freigegeben") {
		t.Errorf("without the settings:\n%s", s)
	}
	setAI(t, c, func(s *AISettings) { s.SendAlerts, s.SendBackups = true, true })
	if p, err = c.PreviewAI(ctx, 0); err != nil {
		t.Fatal(err)
	}
	s := p.Messages[1].Content
	for _, secret := range []string{"Mustermann", "fs01", "192.0.2", "Buchhaltung", "Schmidt", "Kanzlei", "Testkunde", "knoten7", "geheim", "nicht erreichbar"} {
		if strings.Contains(strings.ToLower(s), strings.ToLower(secret)) {
			t.Errorf("%q goes out:\n%s", secret, s)
		}
	}
	// the test has a webhook
	for _, want := range []string{"7-mal, typische Dauer 4 Min.", "Ältester Snapshot 40 Tage ≥ 30 Tage", "letzter Stand vor 12 Tagen 12 Std.", "40 Tage alten Snapshot", "Speicher SPEICHER_1", "Benachrichtigungen sind über 1 Weg eingerichtet", "Lebenszeichen"} {
		if !strings.Contains(s, want) {
			t.Errorf("%q is missing:\n%s", want, s)
		}
	}
	if len(p.Left) != 0 || strings.Contains(s, "Nicht enthalten") || strings.Contains(s, "..") {
		t.Errorf("left %v:\n%s", p.Left, s)
	}

	// Every fact has the next number and a page of its own app.
	var d struct {
		Topics []reviewTopic `json:"Themen"`
	}
	if err := json.Unmarshal([]byte(s), &d); err != nil {
		t.Fatal(err)
	}
	b, err := c.StartAI(p.ID, "admin")
	if err != nil {
		t.Fatal(err)
	}
	if st, _ := c.AIStatus(); st.Review != nil || st.ReviewRun == nil || st.ReviewRun.State != store.AIQueued {
		t.Errorf("running: %+v", st)
	}
	j, _ := c.takeAIJob()
	if j == nil || j.Model != aiproto.DefaultReviewModel || j.MaxTokens != reviewMaxTokens {
		t.Fatalf("job: %+v", j)
	}
	if err := c.FinishAI(aiproto.Result{ID: j.ID, Text: "Das läuft gut\n- GERAET_1 [F1]", Usage: aiproto.Usage{Input: 3000, Output: 1000}}); err != nil {
		t.Fatal(err)
	}
	st, err := c.AIStatus()
	if err != nil || st.Review == nil || st.ReviewRun != nil || st.Review.ID != b.ID || strings.Contains(st.Review.Text, "GERAET_") || st.Review.To-st.Review.From < 30*86400-3600 {
		t.Fatalf("review: %+v %v", st.Review, err)
	}
	link := regexp.MustCompile(`^/[a-z]`)
	n := 0
	for _, tp := range d.Topics {
		for _, f := range tp.Facts {
			n++
			id, text, _ := strings.Cut(f, ": ")
			ref := st.Review.Refs[id]
			if id != fmt.Sprintf("F%d", n) || text == "" || !link.MatchString(ref.Link) || strings.Contains(ref.Text, "GERAET_") {
				t.Errorf("fact %q: %+v", f, ref)
			}
		}
	}
	if n < 12 || n != len(st.Review.Refs) {
		t.Errorf("%d facts, %d stored", n, len(st.Review.Refs))
	}
	if l, _ := c.Anomalies(0, e.clk.Now().Unix()); l.Anomalies[0].Analysis != nil || l.Anomalies[1].Analysis != nil {
		t.Error("the review is shown with an anomaly")
	}
	if x, _ := c.AIEntry(b.ID); x.Title != reviewTitle || len(x.Refs) != n {
		t.Errorf("entry: %+v", x)
	}

	// A failed one later does not hide it, and its own model can be missing.
	if p, err = c.PreviewAI(ctx, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := c.StartAI(p.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	e.clk.Add(6 * time.Minute)
	c.aiTick()
	if st, _ := c.AIStatus(); st.Review == nil || st.Review.ID != b.ID || st.ReviewRun == nil || st.ReviewRun.State != store.AIFailed {
		t.Errorf("after a failed one: %+v", st)
	}
	c.AIHello(hello())
	if _, err := c.PreviewAI(ctx, 0); !IsAIErr(err) || !strings.Contains(err.Error(), aiproto.DefaultReviewModel) {
		t.Errorf("model missing: %v", err)
	}
}

// A new installation has little to say, but nothing breaks.
func TestAIReviewEmpty(t *testing.T) {
	c := newEnv(t, Options{}).c
	m, _, f, err := c.aiReview(context.Background(), AISettings{SendAlerts: true, SendBackups: true})
	if err != nil || len(f.Refs) == 0 || !strings.Contains(m[1].Content, "Das Monitoring überwacht keine Sicherungen.") || strings.Contains(m[1].Content, "NaN") {
		t.Errorf("%v\n%s", err, m[1].Content)
	}
}
