package core

import (
	"cmp"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"maps"
	"math"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"pk95monitoring/internal/aiproto"
	"pk95monitoring/internal/store"
)

// AI analyses. This server has no connection to any AI and no code for one: an administrator writes
// a request (preview, then start), it waits in the database, and the AI add-on – a container of its
// own – fetches it, asks the AI and delivers the answer (internal/aiproto). Without the add-on nothing
// can leave. Every request stays in the log with its exact texts, tokens and cost; the monthly limit is
// checked before a request is stored, with an upper estimate for everything that is still open. An
// answer is only text: it changes no state and no alert.
const (
	keyAIAddon     = "ai_addon"
	aiSeen         = 150 * time.Second // the add-on says hello every minute
	aiHold         = 5 * time.Second   // how long a question for work waits (a restart of the server waits for it)
	aiPickup       = 5 * time.Minute   // a request nobody fetches ends
	aiWork         = 8 * time.Minute   // a request without result is lost (the provider ends one after 5 minutes)
	aiPreviewAge   = 15 * time.Minute
	aiMaxPreviews  = 50
	aiMaxTokens    = 4000 // of an answer, with what the model thinks before it
	aiMaxText      = 64 << 10
	aiMaxRaw       = 256 << 10
	aiMaxLimit     = 1000 // EUR per month
	aiDefaultLimit = 1
)

// AISettings configure the AI analyses. Everything is off until an administrator switches it on.
type AISettings struct {
	Enabled      bool    `json:"enabled"`
	Model        string  `json:"model"`
	MonthlyLimit float64 `json:"monthly_limit"` // EUR
	// What a request may hold besides the measured values. Without SendNames the names of devices,
	// guests and jobs are replaced by placeholders; addresses are always replaced.
	SendNames   bool `json:"send_names"`
	SendAlerts  bool `json:"send_alerts"`
	SendBackups bool `json:"send_backups"`
}

// aiAddon is what is known about the add-on; only the hash of its token is stored.
type aiAddon struct {
	Hash    string        `json:"hash,omitempty"`
	Prefix  string        `json:"prefix,omitempty"`
	Created int64         `json:"created,omitempty"`
	Seen    int64         `json:"seen,omitempty"`
	Hello   aiproto.Hello `json:"hello"`
}

// aiState is guarded by its mutex, which is never taken while holding Core.mu.
type aiState struct {
	sync.Mutex
	addon    aiAddon
	saved    int64 // Seen as stored
	previews map[string]*AIPreview
	wake     chan struct{}
}

// ErrAI is a reason why an analysis is not possible; the text is for the user.
type ErrAI struct{ Msg string }

func (e *ErrAI) Error() string { return e.Msg }

func aiErr(format string, args ...any) error { return &ErrAI{fmt.Sprintf(format, args...)} }

func (c *Core) loadAI() error {
	c.ai.previews, c.ai.wake = map[string]*AIPreview{}, make(chan struct{}, 1)
	err := c.St.GetSetting(keyAIAddon, &c.ai.addon)
	c.ai.saved = c.ai.addon.Seen
	return err
}

// NewAIToken creates the token of the add-on (shown only once); an older one ends.
func (c *Core) NewAIToken(user string) (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	plain := aiproto.TokenPrefix + hex.EncodeToString(b)
	sum := sha256.Sum256([]byte(plain))
	c.ai.Lock()
	defer c.ai.Unlock()
	next := aiAddon{Hash: hex.EncodeToString(sum[:]), Prefix: plain[:len(aiproto.TokenPrefix)+5], Created: c.Now().Unix()}
	if err := c.St.SetSetting(keyAIAddon, next); err != nil {
		return "", err
	}
	c.ai.addon, c.ai.saved = next, 0
	c.Event("info", "System", "Token für den KI-Zusatz erstellt", "Erstellt von "+user+". Ein früheres Token gilt nicht mehr.", nil, false)
	return plain, nil
}

// RemoveAIToken cuts the add-on off. Analyses and the log stay.
func (c *Core) RemoveAIToken(user string) error {
	c.ai.Lock()
	defer c.ai.Unlock()
	if err := c.St.SetSetting(keyAIAddon, aiAddon{}); err != nil {
		return err
	}
	c.ai.addon, c.ai.saved = aiAddon{}, 0
	c.Event("info", "System", "KI-Zusatz getrennt", "Getrennt von "+user+". Auswertungen und Protokoll bleiben erhalten.", nil, false)
	return nil
}

// CheckAIToken reports whether plain is the token of the add-on.
func (c *Core) CheckAIToken(plain string) bool {
	c.ai.Lock()
	want := c.ai.addon.Hash
	c.ai.Unlock()
	sum := sha256.Sum256([]byte(plain))
	return want != "" && subtle.ConstantTimeCompare([]byte(hex.EncodeToString(sum[:])), []byte(want)) == 1
}

// AIHello records a sign of life of the add-on.
func (c *Core) AIHello(h aiproto.Hello) aiproto.HelloReply {
	h.Version, h.Provider, h.Region, h.Problem = clipText(h.Version, 40), clipText(h.Provider, 80), clipText(h.Region, 80), clipText(h.Problem, 300)
	if len(h.Models) > 50 {
		h.Models = h.Models[:50]
	}
	h.Models = slices.DeleteFunc(h.Models, func(m aiproto.Model) bool {
		return m.ID == "" || len(m.ID) > 100 || !validPrice(m.Input) || !validPrice(m.Cached) || !validPrice(m.Output)
	})
	for i := range h.Models {
		m := &h.Models[i]
		m.Name, m.Note, m.AsOf = clipText(cmp.Or(m.Name, m.ID), 80), clipText(m.Note, 200), clipText(m.AsOf, 20)
	}
	now := c.Now().Unix()
	c.ai.Lock()
	defer c.ai.Unlock()
	a := &c.ai.addon
	first := a.Seen == 0
	changed := first || a.Hello.Version != h.Version || a.Hello.Protocol != h.Protocol || a.Hello.Problem != h.Problem || !slices.Equal(a.Hello.Models, h.Models)
	a.Hello, a.Seen = h, now
	if changed || now-c.ai.saved >= 3600 {
		if err := c.St.SetSetting(keyAIAddon, *a); err != nil {
			log.Printf("ai add-on: %v", err)
		} else {
			c.ai.saved = now
		}
	}
	if first {
		c.Event("info", "System", "KI-Zusatz verbunden", "Version "+cmp.Or(h.Version, "unbekannt")+". Gesendet wird erst etwas, wenn die KI-Auswertung eingeschaltet ist und jemand eine Auswertung startet.", nil, false)
	}
	return aiproto.HelloReply{Protocol: aiproto.Version, Version: c.Opt.Version, Problem: c.protocolProblem(h)}
}

func validPrice(v float64) bool { return v >= 0 && v < 1e6 } // also false for NaN

// protocolProblem says which side has to be updated ("" = they fit).
func (c *Core) protocolProblem(h aiproto.Hello) string {
	switch {
	case h.Protocol == aiproto.Version:
		return ""
	case h.Protocol < aiproto.Version:
		return fmt.Sprintf("Der KI-Zusatz (Version %s) ist zu alt für dieses Monitoring (Version %s). Bitte den KI-Zusatz aktualisieren.", h.Version, c.Opt.Version)
	}
	return fmt.Sprintf("Das Monitoring (Version %s) ist zu alt für den KI-Zusatz (Version %s). Bitte das Monitoring aktualisieren.", c.Opt.Version, h.Version)
}

// AIStatus is the state of the add-on and of the budget.
type AIStatus struct {
	// Visible: the page "KI-Auswertung" exists – an add-on is or was connected, or there are analyses.
	Visible   bool            `json:"visible"`
	Token     string          `json:"token,omitempty"` // first characters
	Created   int64           `json:"created,omitempty"`
	Seen      int64           `json:"seen,omitempty"`
	Connected bool            `json:"connected"`
	Version   string          `json:"version,omitempty"`
	Provider  string          `json:"provider,omitempty"`
	Region    string          `json:"region,omitempty"`
	Models    []aiproto.Model `json:"models"`
	Ready     bool            `json:"ready"`
	Problem   string          `json:"problem,omitempty"` // why it is not ready
	Limit     float64         `json:"limit"`             // EUR per month
	Month     store.AISum     `json:"month"`             // this month so far
	Total     store.AISum     `json:"total"`             // everything in the log
}

// AIVisible reports whether the menu has the page "KI-Auswertung".
func (c *Core) AIVisible() bool {
	c.ai.Lock()
	seen := c.ai.addon.Seen
	c.ai.Unlock()
	if seen > 0 {
		return true
	}
	list, err := c.St.AIAnalyses(0, 1)
	return err == nil && len(list) > 0
}

// AIStatus returns the state for the page and the settings.
func (c *Core) AIStatus() (AIStatus, error) {
	c.ai.Lock()
	a := c.ai.addon
	c.ai.Unlock()
	st := AIStatus{Visible: c.AIVisible(), Token: a.Prefix, Created: a.Created, Seen: a.Seen, Connected: c.aiConnected(a), Version: a.Hello.Version,
		Provider: a.Hello.Provider, Region: a.Hello.Region, Models: append([]aiproto.Model{}, a.Hello.Models...), Limit: c.Settings().AI.MonthlyLimit}
	if err := c.aiReady(); err != nil {
		st.Problem = err.Error()
	} else {
		st.Ready = true
	}
	var err error
	if st.Month, err = c.St.AISum(c.monthStart()); err != nil {
		return st, err
	}
	st.Total, err = c.St.AISum(0)
	return st, err
}

func (c *Core) aiConnected(a aiAddon) bool {
	return a.Seen > 0 && c.Now().Unix()-a.Seen < int64(aiSeen.Seconds())
}

func (c *Core) monthStart() int64 {
	now := c.Now()
	return time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Unix()
}

// aiReady returns why no analysis can be started, nil when one can.
func (c *Core) aiReady() error {
	_, err := c.aiModel()
	return err
}

// aiModel returns the chosen model when everything is ready.
func (c *Core) aiModel() (aiproto.Model, error) {
	set := c.Settings().AI
	c.ai.Lock()
	a := c.ai.addon
	c.ai.Unlock()
	none := aiproto.Model{}
	switch {
	case c.Opt.Public:
		return none, aiErr("In der Demo nicht möglich.")
	case a.Hash == "" || a.Seen == 0:
		return none, aiErr("Der KI-Zusatz ist nicht installiert.")
	case !c.aiConnected(a):
		return none, aiErr("Der KI-Zusatz meldet sich nicht (zuletzt %s). Läuft sein Container?", c.fmtTime(a.Seen))
	case c.protocolProblem(a.Hello) != "":
		return none, aiErr("%s", c.protocolProblem(a.Hello))
	case a.Hello.Problem != "":
		return none, aiErr("Der KI-Zusatz kann die KI nicht fragen: %s", a.Hello.Problem)
	case !set.Enabled:
		return none, aiErr("Die KI-Auswertung ist ausgeschaltet.")
	}
	for _, m := range a.Hello.Models {
		if m.ID == set.Model {
			return m, nil
		}
	}
	return none, aiErr("Das gewählte Modell „%s“ bietet der KI-Zusatz nicht an. Bitte ein anderes wählen.", set.Model)
}

// AIPreview is a request that was not sent yet: exactly this text goes out when it is started.
type AIPreview struct {
	ID           string            `json:"id"`
	Anomaly      AnomalyView       `json:"anomaly"`
	Model        aiproto.Model     `json:"model"`
	Provider     string            `json:"provider"`
	Region       string            `json:"region"`
	Messages     []store.AIMessage `json:"messages"`
	Placeholders []Placeholder     `json:"placeholders"`
	InputTokens  int               `json:"input_tokens"` // upper estimate
	MaxTokens    int               `json:"max_tokens"`
	Estimate     float64           `json:"estimate"` // EUR, upper limit
	Spent        float64           `json:"spent"`    // EUR this month
	Limit        float64           `json:"limit"`

	created time.Time
	names   map[string]string
}

// Placeholder stands for a name in the texts of a request.
type Placeholder struct {
	Key  string `json:"key"`
	Name string `json:"name"`
}

func placeholders(names map[string]string) []Placeholder {
	out := []Placeholder{}
	for _, k := range slices.Sorted(maps.Keys(names)) {
		out = append(out, Placeholder{k, names[k]})
	}
	return out
}

// PreviewAI writes the request about an anomaly without sending anything.
func (c *Core) PreviewAI(ctx context.Context, anomalyID int64) (AIPreview, error) {
	model, err := c.aiModel()
	if err != nil {
		return AIPreview{}, err
	}
	a, err := c.St.Anomaly(anomalyID)
	if err != nil {
		return AIPreview{}, err
	}
	set := c.Settings().AI
	messages, names, err := c.aiRequest(ctx, a, set)
	if err != nil {
		return AIPreview{}, err
	}
	size := 0
	for _, m := range messages {
		size += len(m.Content) + 20
	}
	spent, err := c.St.AISum(c.monthStart())
	if err != nil {
		return AIPreview{}, err
	}
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return AIPreview{}, err
	}
	p := AIPreview{ID: hex.EncodeToString(b), Anomaly: c.anomalyView(a), Model: model, Messages: messages, Placeholders: placeholders(names),
		InputTokens: aiproto.Estimate(size), MaxTokens: aiMaxTokens, Spent: spent.Cost, Limit: set.MonthlyLimit, created: c.Now(), names: names}
	p.Estimate = model.Cost(aiproto.Usage{Input: p.InputTokens, Output: p.MaxTokens})
	c.ai.Lock()
	defer c.ai.Unlock()
	p.Provider, p.Region = c.ai.addon.Hello.Provider, c.ai.addon.Hello.Region
	for id, x := range c.ai.previews {
		if p.created.Sub(x.created) > aiPreviewAge || len(c.ai.previews) >= aiMaxPreviews {
			delete(c.ai.previews, id)
		}
	}
	c.ai.previews[p.ID] = &p
	return p, nil
}

// StartAI hands the previewed request to the add-on.
func (c *Core) StartAI(previewID, user string) (AIBrief, error) {
	model, err := c.aiModel()
	if err != nil {
		return AIBrief{}, err
	}
	limit := c.Settings().AI.MonthlyLimit
	c.ai.Lock()
	defer c.ai.Unlock() // held until the request is stored: two at once must not both fit into the limit
	p := c.ai.previews[previewID]
	if p == nil || c.Now().Sub(p.created) > aiPreviewAge || p.Model != model {
		return AIBrief{}, aiErr("Die Vorschau ist nicht mehr aktuell. Bitte noch einmal öffnen.")
	}
	sum, err := c.St.AISum(c.monthStart())
	if err != nil {
		return AIBrief{}, err
	}
	if sum.Cost+p.Estimate > limit {
		return AIBrief{}, aiErr("Das Monatslimit von %s reicht nicht: verbraucht sind %s, diese Auswertung kostet höchstens %s.", fmtEUR(limit), fmtEUR(sum.Cost), fmtEUR(p.Estimate))
	}
	v := p.Anomaly
	facts, err := json.Marshal(v)
	if err != nil {
		return AIBrief{}, err
	}
	a := store.AIAnalysis{AnomalyID: v.ID, Title: aiTitle(v), Facts: facts, Created: c.Now().Unix(), CreatedBy: user,
		State: store.AIQueued, Model: model.ID, Messages: p.Messages, Names: p.names, MaxTokens: p.MaxTokens, Estimate: p.Estimate, Cost: p.Estimate, CostEstimated: true}
	if a.ID, err = c.St.AddAIAnalysis(a); err != nil {
		return AIBrief{}, err
	}
	delete(c.ai.previews, previewID)
	select {
	case c.ai.wake <- struct{}{}:
	default:
	}
	return aiBrief(a), nil
}

// NextAIJob returns the next request for the add-on; it waits a moment for one (nil = none).
func (c *Core) NextAIJob(ctx context.Context) (*aiproto.Job, error) {
	wait := time.NewTimer(aiHold)
	defer wait.Stop()
	for {
		j, err := c.takeAIJob()
		if j != nil || err != nil {
			return j, err
		}
		select {
		case <-c.ai.wake:
		case <-wait.C:
			return nil, nil
		case <-ctx.Done():
			return nil, nil
		}
	}
}

func (c *Core) takeAIJob() (*aiproto.Job, error) {
	if c.aiReady() != nil {
		return nil, nil
	}
	c.ai.Lock()
	defer c.ai.Unlock()
	open, err := c.St.OpenAIAnalyses()
	if err != nil {
		return nil, err
	}
	for _, a := range open {
		if a.State != store.AIQueued {
			continue
		}
		a.State, a.Started = store.AIRunning, c.Now().Unix()
		if err := c.St.UpdateAIAnalysis(a); err != nil {
			return nil, err
		}
		j := &aiproto.Job{ID: a.ID, Model: a.Model, MaxTokens: a.MaxTokens}
		for _, m := range a.Messages {
			j.Messages = append(j.Messages, aiproto.Message(m))
		}
		return j, nil
	}
	return nil, nil
}

// FinishAI stores the result of a request the add-on took.
func (c *Core) FinishAI(r aiproto.Result) error {
	c.ai.Lock()
	defer c.ai.Unlock()
	a, err := c.St.AIAnalysis(r.ID)
	if err != nil {
		return err
	}
	if a.State != store.AIRunning && a.State != store.AILost { // one that came late is still the truth
		return aiErr("Dieser Auftrag ist schon abgeschlossen.")
	}
	u := r.Usage
	if u.Input < 0 || u.Cached < 0 || u.Output < 0 || u.Reasoning < 0 || max(u.Input, u.Output) > 1e8 {
		return aiErr("Ungültige Angaben zum Verbrauch.")
	}
	a.Finished, a.DurationMS = c.Now().Unix(), max(r.DurationMS, 0)
	a.Input, a.Cached, a.Output, a.Reasoning = u.Input, min(u.Cached, u.Input), u.Output, min(u.Reasoning, u.Output)
	a.Answer, a.Error = clipRaw(strings.TrimSpace(r.Text), aiMaxText), clipText(r.Error, 500)
	a.Request, a.Response = clipRaw(r.Request, aiMaxRaw), clipRaw(r.Response, aiMaxRaw)
	counted := u.Input+u.Output > 0
	switch {
	case a.Error == "" && a.Answer != "":
		a.State = store.AIDone
		if r.Truncated {
			a.Error = "Die Antwort ist abgeschnitten, weil sie die Höchstlänge erreicht hat."
		}
	case r.Unknown:
		a.State = store.AILost
	default:
		a.State = store.AIFailed
		a.Error = cmp.Or(a.Error, "Die KI hat keinen Text geliefert.")
	}
	switch {
	case counted:
		for _, m := range c.ai.addon.Hello.Models {
			if m.ID == a.Model {
				a.Cost, a.CostEstimated = m.Cost(u), false
			}
		}
	case a.State == store.AIFailed:
		a.Cost, a.CostEstimated = 0, false
	default: // answered or perhaps worked on, but nobody counted: the estimate stays
		a.Cost, a.CostEstimated = a.Estimate, true
	}
	return c.St.UpdateAIAnalysis(a)
}

// aiTick ends requests nobody works on any more (every silence period).
func (c *Core) aiTick() {
	c.ai.Lock()
	defer c.ai.Unlock()
	open, err := c.St.OpenAIAnalyses()
	if err != nil {
		log.Printf("ai analyses: %v", err)
		return
	}
	now := c.Now().Unix()
	for _, a := range open {
		switch {
		case a.State == store.AIQueued && now-a.Created > int64(aiPickup.Seconds()):
			a.State, a.Cost, a.CostEstimated = store.AIFailed, 0, false
			a.Error = "Der KI-Zusatz hat den Auftrag nicht abgeholt. Es wurde nichts gesendet."
		case a.State == store.AIRunning && now-a.Started > int64(aiWork.Seconds()):
			a.State = store.AILost
			a.Error = "Der KI-Zusatz hat kein Ergebnis geliefert. Ob die KI gearbeitet hat, ist nicht bekannt; gezählt wird die Schätzung."
		default:
			continue
		}
		a.Finished = now
		if err := c.St.UpdateAIAnalysis(a); err != nil {
			log.Printf("ai analyses: %v", err)
		}
	}
}

// ExampleAI stores a finished analysis of an anomaly as if the add-on had delivered it (demo).
func (c *Core) ExampleAI(ctx context.Context, anomalyID int64, m aiproto.Model, user string, answer func(messages []store.AIMessage) aiproto.Result) error {
	a, err := c.St.Anomaly(anomalyID)
	if err != nil {
		return err
	}
	messages, names, err := c.aiRequest(ctx, a, c.Settings().AI)
	if err != nil {
		return err
	}
	v := c.anomalyView(a)
	facts, err := json.Marshal(v)
	if err != nil {
		return err
	}
	r, now := answer(messages), c.Now().Unix()
	u := r.Usage
	_, err = c.St.AddAIAnalysis(store.AIAnalysis{AnomalyID: a.ID, Title: aiTitle(v), Facts: facts, Created: now - 600, Started: now - 598, Finished: now - 598 + r.DurationMS/1000, CreatedBy: user,
		State: store.AIDone, Model: m.ID, Messages: messages, Names: names, MaxTokens: aiMaxTokens, Estimate: m.Cost(aiproto.Usage{Input: u.Input * 3 / 2, Output: aiMaxTokens}), Cost: m.Cost(u),
		Input: u.Input, Cached: u.Cached, Output: u.Output, Reasoning: u.Reasoning, DurationMS: r.DurationMS, Answer: r.Text, Request: r.Request, Response: r.Response})
	return err
}

func aiTitle(v AnomalyView) string { return v.DeviceName + " – " + v.CheckName + ": " + v.Label }

// AIBrief is an analysis as everybody sees it next to the anomaly.
type AIBrief struct {
	ID        int64  `json:"id"`
	AnomalyID int64  `json:"anomaly_id"`
	State     string `json:"state"`
	Created   int64  `json:"created"`
	Finished  int64  `json:"finished,omitempty"`
	Model     string `json:"model"`
	Text      string `json:"text,omitempty"` // with the real names
	Error     string `json:"error,omitempty"`
}

func aiBrief(a store.AIAnalysis) AIBrief {
	return AIBrief{ID: a.ID, AnomalyID: a.AnomalyID, State: a.State, Created: a.Created, Finished: a.Finished, Model: a.Model, Text: restoreNames(a.Answer, a.Names), Error: a.Error}
}

// AIEntry is a line of the log; the texts of the request only with one entry (AIEntry).
type AIEntry struct {
	store.AIAnalysis
	Text         string        `json:"text"` // answer with the real names
	Placeholders []Placeholder `json:"placeholders,omitempty"`
}

// AILog lists the requests newest first.
func (c *Core) AILog(before int64, limit int) ([]AIEntry, error) {
	list, err := c.St.AIAnalyses(before, limit)
	if err != nil {
		return nil, err
	}
	out := make([]AIEntry, len(list))
	for i, a := range list {
		out[i] = AIEntry{AIAnalysis: a, Text: restoreNames(a.Answer, a.Names)}
		out[i].Request, out[i].Response, out[i].Messages = "", "", nil
	}
	return out, nil
}

// AIEntry returns one request with everything that was sent and received.
func (c *Core) AIEntry(id int64) (AIEntry, error) {
	a, err := c.St.AIAnalysis(id)
	if err != nil {
		return AIEntry{}, err
	}
	return AIEntry{AIAnalysis: a, Text: restoreNames(a.Answer, a.Names), Placeholders: placeholders(a.Names)}, nil
}

// validateAI checks the settings of the AI analyses.
func (c *Core) validateAI(s *AISettings, errs map[string]string) {
	s.Model = strings.TrimSpace(s.Model)
	if s.Model == "" {
		s.Model = aiproto.DefaultModel
	}
	if len(s.Model) > 100 {
		errs["ai.model"] = "Ungültiges Modell."
	}
	if !(s.MonthlyLimit > 0 && s.MonthlyLimit <= aiMaxLimit) {
		errs["ai.monthly_limit"] = fmt.Sprintf("Betrag über 0 bis %d Euro angeben.", aiMaxLimit)
	}
	s.MonthlyLimit = math.Round(s.MonthlyLimit*100) / 100
}

// fmtEUR formats an amount: "1,20 €", "0,14 Cent".
func fmtEUR(v float64) string {
	if v != 0 && v < 0.01 {
		return strings.Replace(fmt.Sprintf("%.2f Cent", v*100), ".", ",", 1)
	}
	return strings.Replace(fmt.Sprintf("%.2f €", v), ".", ",", 1)
}

// clipRaw cuts a text at a rune boundary.
func clipRaw(s string, n int) string {
	if len(s) <= n {
		return strings.ToValidUTF8(s, "?")
	}
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return strings.ToValidUTF8(s[:n], "?") + "\n[gekürzt]"
}

// IsAIErr reports whether err is a reason for the user.
func IsAIErr(err error) bool {
	var e *ErrAI
	return errors.As(err, &e)
}
