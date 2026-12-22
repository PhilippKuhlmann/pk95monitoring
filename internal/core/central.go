package core

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netguard"
)

// centralClient sends the summary; its timeout bounds every push.
var centralClient = &http.Client{Timeout: 20 * time.Second, Transport: netguard.Transport()}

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
	sum := c.Summary()
	sum.Central = c.centralReport()
	body, err := json.Marshal(sum)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, cs.URL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("Ungültige Adresse: %w", withoutURL(err))
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+cs.Token)
	req.Header.Set("User-Agent", "PK95-Monitoring/"+c.Opt.Version)
	res, err := centralClient.Do(req)
	if err != nil {
		return fmt.Errorf("Zentrale nicht erreichbar: %w", withoutURL(err))
	}
	defer res.Body.Close()
	answer, readErr := io.ReadAll(io.LimitReader(res.Body, maxCentralAnswer))
	if res.StatusCode/100 != 2 {
		return fmt.Errorf("Zentrale antwortet mit HTTP %d", res.StatusCode)
	}
	if readErr == nil {
		c.takeCentral(cs, answer)
	}
	return nil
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
	r := &model.CentralReport{Accept: set.Central.Thresholds, Local: []string{}}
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

// takeCentral stores the thresholds in the answer to a push sent with cs. Receivers other than
// the Zentrale answer anything: without thresholds nothing changes.
func (c *Core) takeCentral(cs CentralSettings, answer []byte) {
	var a struct {
		Thresholds *model.CentralThresholds `json:"thresholds"`
	}
	if !cs.Thresholds || json.Unmarshal(answer, &a) != nil || a.Thresholds == nil || a.Thresholds.Rev == "" {
		return
	}
	got := centralThresholds{URL: redactedURL(cs.URL), CentralThresholds: *a.Thresholds}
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
	switch n := len(got.List); {
	case n > 0:
		c.Event("info", "Zentrale", "Schwellwerte der Zentrale übernommen", plural(n, "Schwellwert", "Schwellwerte")+".", nil, false)
	case len(old.List) > 0:
		c.Event("info", "Zentrale", "Schwellwerte der Zentrale entfernt", "Es gelten wieder die eingebauten Standardwerte.", nil, false)
	}
}
