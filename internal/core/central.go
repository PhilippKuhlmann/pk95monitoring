package core

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/collect/httpx"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/store"
)

// centralClient sends the summary; its timeout bounds every push. Token, summary and details stay on
// the configured server, and only its answer is used.
var centralClient = &http.Client{Timeout: 20 * time.Second, Transport: netguard.Transport(), CheckRedirect: httpx.PostOnly}

// pushCentral posts the summary to the central instance when enabled. The first failure
// becomes a warning event, the first success after failures an info event.
func (c *Core) pushCentral(ctx context.Context) {
	cs := c.Settings().Central
	if !cs.Enabled || cs.URL == "" {
		return
	}
	err := c.postSummary(ctx, cs)
	if ctx.Err() != nil {
		return
	}
	if err != nil {
		if c.centralFail.CompareAndSwap(false, true) {
			c.Event("warning", "Zentrale", "Übertragung an die Zentrale fehlgeschlagen", err.Error(), nil, false)
		}
		return
	}
	if c.centralFail.CompareAndSwap(true, false) {
		c.Event("info", "Zentrale", "Übertragung an die Zentrale funktioniert wieder", redactedURL(cs.URL), nil, false)
	}
}

// redactedURL hides a password and the query, which may hold a token, in the URL (events are
// shown to every signed-in user).
func redactedURL(raw string) string {
	if u, err := url.Parse(raw); err == nil {
		u.RawQuery, u.Fragment = "", ""
		return u.Redacted()
	}
	return "(ungültige Adresse)"
}

// withoutURL drops the address a url.Error repeats in full.
func withoutURL(err error) error {
	var ue *url.Error
	if errors.As(err, &ue) {
		return ue.Err
	}
	return err
}

func (c *Core) postSummary(ctx context.Context, cs CentralSettings) error {
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	sum := c.Summary()
	sum.Central = c.centralReport()
	asked, _ := c.centralAsks.Load().(string)
	if cs.Details && asked == cs.URL {
		sum.Details = c.details()
	}
	status, answer, err := c.sendSummary(ctx, cs, sum)
	if err == nil && sum.Details != nil && refusesDetails(status) {
		// The state matters more than the details: it must arrive in any case.
		log.Printf("central push: details refused with HTTP %d, sending without them", status)
		sum.Details = nil
		status, answer, err = c.sendSummary(ctx, cs, sum)
	}
	if err != nil {
		return err
	}
	if status/100 != 2 {
		return fmt.Errorf("Zentrale antwortet mit HTTP %d", status)
	}
	c.takeAnswer(cs, answer)
	return nil
}

// refusesDetails reports whether an answer may be about the size or the form of the body.
func refusesDetails(status int) bool {
	switch status {
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnsupportedMediaType, http.StatusUnprocessableEntity:
		return true
	}
	return false
}

// maxCentralBody bounds a push with details (uncompressed); PK95 Zentrale takes 16 MiB.
const maxCentralBody = 15 << 20

// sendSummary posts sum. With details, which only an instance that asked for them gets, the body
// is compressed.
func (c *Core) sendSummary(ctx context.Context, cs CentralSettings, sum model.Summary) (status int, answer []byte, err error) {
	body, err := json.Marshal(sum)
	if err != nil {
		return 0, nil, err
	}
	if sum.Details != nil && len(body) > maxCentralBody {
		log.Printf("central push: %d MiB with details, sending without them", len(body)>>20)
		sum.Details = nil
		if body, err = json.Marshal(sum); err != nil {
			return 0, nil, err
		}
	}
	if sum.Details != nil {
		var b bytes.Buffer
		zw := gzip.NewWriter(&b)
		_, _ = zw.Write(body) // a bytes.Buffer never fails
		if err := zw.Close(); err != nil {
			return 0, nil, err
		}
		body = b.Bytes()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, cs.URL, bytes.NewReader(body))
	if err != nil {
		return 0, nil, fmt.Errorf("Ungültige Adresse: %w", withoutURL(err))
	}
	if sum.Details != nil {
		req.Header.Set("Content-Encoding", "gzip")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+cs.Token)
	req.Header.Set("User-Agent", "PK95-Monitoring/"+c.Opt.Version)
	res, err := centralClient.Do(req)
	if err != nil {
		var re *httpx.RedirectError
		if errors.As(err, &re) {
			return 0, nil, re
		}
		return 0, nil, fmt.Errorf("Zentrale nicht erreichbar: %w", withoutURL(err))
	}
	defer res.Body.Close()
	answer, err = io.ReadAll(io.LimitReader(res.Body, maxCentralAnswer))
	if err != nil {
		answer = nil // the push itself arrived
	}
	return res.StatusCode, answer, nil
}

// takeAnswer reads the answer to a push sent with cs. Receivers other than the Zentrale answer
// anything.
func (c *Core) takeAnswer(cs CentralSettings, answer []byte) {
	var a struct {
		Details    bool                     `json:"details"` // send Summary.Details from now on
		Thresholds *model.CentralThresholds `json:"thresholds"`
	}
	if json.Unmarshal(answer, &a) != nil {
		return
	}
	asks := ""
	if a.Details {
		asks = cs.URL
	}
	if old, _ := c.centralAsks.Swap(asks).(string); asks != "" && old != asks && cs.Details {
		c.centralReset.Store(true) // the first details now, not after the interval
	}
	if a.Thresholds != nil {
		c.takeThresholds(cs, *a.Thresholds)
	}
}

// ---- details for the central instance ----

// maxDetailAge leaves out values that were not measured for so long.
const maxDetailAge = 2 * 86400

// details lists all enabled devices with their checks as the device page shows them.
func (c *Core) details() []model.DeviceDetail {
	series, err := c.St.LatestSeries()
	if err != nil {
		log.Printf("central details: %v", err)
	}
	type key struct{ dev, name, inst string }
	times := make(map[key]int64, len(series))
	for _, s := range series {
		times[key{s.DeviceID, s.Name, s.Instance}] = s.LastTS
	}
	limit, set := c.Now().Unix()-maxDetailAge, c.Settings()
	out := []model.DeviceDetail{}
	for _, d := range c.Devices() {
		if !d.Enabled {
			continue
		}
		st := c.Status(d.ID)
		dd := model.DeviceDetail{ID: d.ID, Name: d.Name, Type: d.Type, State: st.State, Notes: d.Notes, LastPoll: st.LastPoll, LastOK: st.LastOK, Error: st.Error,
			Hidden: st.Hidden, Vanished: st.Vanished, Limits: limitsOf(d, set, st.Checks), Checks: make([]model.CheckDetail, 0, len(st.Checks))}
		if c.attached(d) {
			dd.Parent, dd.Node = d.ParentID, d.Node
		}
		if d.SNMP != nil {
			dd.Ports = d.SNMP.Interfaces
		}
		if d.Agent != nil {
			dd.System, dd.Agent = strings.TrimSpace(d.Agent.Platform+" "+d.Agent.PlatformVersion), d.Agent.Version
		}
		for _, cs := range st.Checks {
			cd := model.CheckDetail{Key: cs.Key, Name: cs.Name, Group: cs.Group, State: cs.State, Message: cs.Message, Reason: cs.Reason, Mode: cs.Mode, Muted: cs.Muted,
				Pending: cs.Pending, Absent: cs.Absent, Since: cs.Since, Acked: cs.Acked, Facts: cs.Facts, Events: cs.Events}
			for _, m := range cs.Metrics {
				inst := store.SeriesInstance(cs.Key, m.Instance)
				ts, stored := times[key{d.ID, m.Name, inst}]
				if stored && ts < limit || math.IsNaN(m.Value) || math.IsInf(m.Value, 0) {
					continue
				}
				v := model.Value{Name: m.Name, Instance: m.Instance, Unit: m.Unit, Value: m.Value, Time: ts}
				if inst != m.Instance {
					v.Series = inst
				}
				cd.Values = append(cd.Values, v)
			}
			dd.Checks = append(dd.Checks, cd)
		}
		out = append(out, dd)
	}
	return out
}

// limitsOf lists the thresholds in effect for the metrics of the checks: one per metric name and
// one per instance that differs from it.
func limitsOf(d model.Device, set Settings, checks []model.CheckStatus) []model.Limit {
	lists := []struct {
		source string
		list   []model.Threshold
	}{{model.LimitDevice, d.Thresholds}}
	add := func(source string, list []model.Threshold) {
		lists = append(lists, struct {
			source string
			list   []model.Threshold
		}{source, list})
	}
	if p, ok := set.Profile(d.ThresholdProfile); ok {
		add(model.LimitProfile+p.Name, p.Thresholds)
	}
	add(model.LimitGlobal, set.Thresholds)
	add(model.LimitCentral, set.CentralThresholds())
	add(model.LimitDefault, model.DefaultThresholds())
	find := func(m model.Metric) (model.Limit, bool) {
		for _, l := range lists {
			if t, on := findThreshold(m, l.list); on || t.Disabled {
				return model.Limit{Threshold: t, Source: l.source}, true
			}
		}
		return model.Limit{}, false
	}
	var out []model.Limit
	seen := map[string]bool{}
	for _, c := range checks {
		for _, m := range c.Metrics {
			base, ok := find(model.Metric{Name: m.Name})
			if !seen[m.Name] {
				seen[m.Name] = true
				if ok {
					base.Metric = m.Name
					out = append(out, base)
				}
			}
			if k := m.SeriesKey(); m.Instance != "" && !seen[k] {
				seen[k] = true
				if l, ok := find(m); ok && l.Specific() {
					l.Metric = m.Name + ":" + m.Instance
					out = append(out, l)
				}
			}
		}
	}
	return out
}

// SummaryWithDetails is the summary with all checks and their values.
func (c *Core) SummaryWithDetails() model.Summary {
	sum := c.Summary()
	sum.Details = c.details()
	return sum
}

// ---- thresholds of the central instance ----

const (
	maxCentralAnswer     = 512 << 10
	maxCentralThresholds = 200
)

// centralThresholds are the thresholds the central instance at URL handed over.
type centralThresholds struct {
	URL string `json:"url"`
	model.CentralThresholds
}

// usedBy reports whether the thresholds apply with these settings: what another central
// instance sent before does not.
func (t centralThresholds) usedBy(cs CentralSettings) bool {
	return cs.Enabled && cs.Thresholds && t.Rev != "" && sameOrigin(t.URL, cs.URL)
}

// centralReport tells the central instance which of its thresholds are in use.
func (c *Core) centralReport() *model.CentralReport {
	set := c.Settings()
	r := &model.CentralReport{Accept: set.Central.Thresholds, Local: []string{}, Details: set.Central.Details}
	c.smu.RLock()
	if c.centralThr.usedBy(set.Central) {
		r.Rev = c.centralThr.Rev
	}
	c.smu.RUnlock()
	for _, t := range set.fromCentral {
		name, _, _ := strings.Cut(t.Metric, ":")
		if slices.ContainsFunc(set.Thresholds, func(o model.Threshold) bool { return o.Metric == t.Metric || o.Metric == name }) {
			r.Local = append(r.Local, t.Metric)
		}
	}
	return r
}

// takeThresholds stores the thresholds in the answer to a push sent with cs.
func (c *Core) takeThresholds(cs CentralSettings, th model.CentralThresholds) {
	if !cs.Thresholds || th.Rev == "" {
		return
	}
	got := centralThresholds{URL: redactedURL(cs.URL), CentralThresholds: th}
	if got.List == nil {
		got.List = []model.Threshold{}
	}
	c.smu.RLock()
	old := c.centralThr
	c.smu.RUnlock()
	if old.Rev == got.Rev && sameOrigin(old.URL, got.URL) {
		return
	}
	errs := map[string]string{}
	validateThresholds(got.List, errs)
	if len(got.Rev) > 64 || len(got.List) > maxCentralThresholds || len(errs) > 0 {
		if bad, _ := c.centralBad.Swap(got.Rev).(string); bad != got.Rev { // once, not with every push
			c.Event("warning", "Zentrale", "Schwellwerte der Zentrale nicht übernommen", "Die Liste ist ungültig. Es gelten weiter die bisherigen.", nil, false)
		}
		return
	}
	before := c.Settings()
	c.smu.Lock()
	if cur := c.settings.Central; !cur.Enabled || !cur.Thresholds || !sameOrigin(cur.URL, cs.URL) {
		c.smu.Unlock() // the settings changed while the push was under way
		return
	}
	if err := c.St.SetSetting(keyCentral, got); err != nil {
		c.smu.Unlock()
		log.Printf("central thresholds: %v", err)
		return
	}
	c.centralThr = got
	c.smu.Unlock()
	c.centralReset.Store(true) // tell the central instance now, not after the interval
	c.rejudgeAll(before)
	switch n := len(got.List); {
	case n > 0:
		c.Event("info", "Zentrale", "Schwellwerte der Zentrale übernommen", plural(n, "Schwellwert", "Schwellwerte")+".", nil, false)
	case len(old.List) > 0:
		c.Event("info", "Zentrale", "Schwellwerte der Zentrale entfernt", "Es gelten wieder die eingebauten Standardwerte.", nil, false)
	}
}
