package aiaddon

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"pk95monitoring/internal/aiproto"
)

// HetznerURL is the address of the Hetzner Inference API (OpenAI-compatible).
const HetznerURL = "https://inference.hetzner.com/v1"

const (
	askTimeout  = 330 * time.Second // the API ends a request after 300 s
	maxAnswer   = 4 << 20
	maxRaw      = 200 << 10 // of the answer in the log
	maxRetryIn  = 30 * time.Second
	callTimeout = 30 * time.Second
)

// catalog are the models that write text, with the prices of
// https://www.hetzner.com/ai/inference-api/ (EUR per million tokens, without VAT). A model that is
// not listed here is not offered: nobody could say what it costs. The first ID the API knows counts.
var catalog = []struct {
	ids []string
	aiproto.Model
}{
	{[]string{"zai-org/GLM-5.3-Flash"}, aiproto.Model{Name: "GLM 5.3 Flash", Note: "Schnell und günstig, für den Alltag empfohlen", Input: .10, Cached: .025, Output: .40, AsOf: "11/2026"}},
	{[]string{"zai-org/GLM-5.3"}, aiproto.Model{Name: "GLM 5.3", Note: "Gründlicher, etwa sechsmal so teuer", Input: .63, Cached: .158, Output: 2.52, AsOf: "11/2026"}},
	{[]string{"Aleph-Alpha/Bienenelfe-1"}, aiproto.Model{Name: "Bienenelfe 1", Note: "Von Aleph Alpha aus Heidelberg", Input: .07, Cached: .018, Output: .28, AsOf: "11/2026"}},
	// the documentation names both
	{[]string{"Qwen/Qwen4-35B-A3B", "Qwen/Qwen4-35B-A3B-FP8"}, aiproto.Model{Name: "Qwen4 35B", Note: "Am günstigsten", Input: .055, Cached: .010, Output: .33, AsOf: "12/2026"}},
}

// Hetzner asks the Hetzner Inference API.
type Hetzner struct {
	URL string // HetznerURL
	Key string

	client *http.Client
	sleep  func(ctx context.Context, d time.Duration) // tests
}

// NewHetzner returns a client for the API at url.
func NewHetzner(url, key string) *Hetzner {
	t := http.DefaultTransport.(*http.Transport).Clone()
	return &Hetzner{URL: strings.TrimRight(url, "/"), Key: key, sleep: pause,
		// The key goes to this address only: a redirect is an error.
		client: &http.Client{Transport: t, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func pause(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

func (h *Hetzner) do(ctx context.Context, method, path string, body []byte) (int, http.Header, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, h.URL+path, bytes.NewReader(body))
	if err != nil {
		return 0, nil, nil, err
	}
	req.Header.Set("Authorization", "Bearer "+h.Key)
	req.Header.Set("User-Agent", "pk95ai")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := h.client.Do(req)
	if err != nil {
		return 0, nil, nil, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, maxAnswer))
	return res.StatusCode, res.Header, b, err
}

// Models lists the models of the catalog the key may use. The error is German, for the settings.
func (h *Hetzner) Models(ctx context.Context) ([]aiproto.Model, error) {
	ctx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	status, _, body, err := h.do(ctx, http.MethodGet, "/models", nil)
	if err != nil {
		return nil, fmt.Errorf("Die Hetzner-API ist nicht erreichbar (%s).", short(err))
	}
	if status != http.StatusOK {
		return nil, errors.New(problem(status, body))
	}
	var list struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &list); err != nil {
		return nil, errors.New("Die Hetzner-API hat unverständlich geantwortet.")
	}
	out := []aiproto.Model{}
	for _, c := range catalog {
		for _, id := range c.ids {
			if slices.ContainsFunc(list.Data, func(m struct {
				ID string `json:"id"`
			}) bool {
				return m.ID == id
			}) {
				m := c.Model
				m.ID = id
				out = append(out, m)
				break
			}
		}
	}
	if len(out) == 0 {
		return nil, errors.New("Die Hetzner-API bietet keines der Modelle an, deren Preise dieser KI-Zusatz kennt. Bitte den KI-Zusatz aktualisieren.")
	}
	return out, nil
}

type chatRequest struct {
	Model     string            `json:"model"`
	Messages  []aiproto.Message `json:"messages"`
	MaxTokens int               `json:"max_tokens"`
	// Effort: every model of the catalog knows "low"; the default of most is the highest, and what a
	// model thinks costs as much as what it writes.
	Effort string `json:"reasoning_effort"`
}

type chatAnswer struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
		Finish string `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		Prompt     int `json:"prompt_tokens"`
		Completion int `json:"completion_tokens"`
		PromptPart struct {
			Cached int `json:"cached_tokens"`
		} `json:"prompt_tokens_details"`
		CompletionPart struct {
			Reasoning int `json:"reasoning_tokens"`
		} `json:"completion_tokens_details"`
	} `json:"usage"`
}

// Ask sends one job. It is repeated only when the API says that it did not work on it (too many
// requests): everything else could cost twice.
func (h *Hetzner) Ask(ctx context.Context, j aiproto.Job) aiproto.Result {
	r := aiproto.Result{ID: j.ID}
	body, err := json.Marshal(chatRequest{Model: j.Model, Messages: j.Messages, MaxTokens: j.MaxTokens, Effort: "low"})
	if err != nil {
		r.Error = "Die Anfrage ließ sich nicht schreiben."
		return r
	}
	r.Request = string(body)
	ctx, cancel := context.WithTimeout(ctx, askTimeout)
	defer cancel()
	start := time.Now()
	status, head, answer, err := h.do(ctx, http.MethodPost, "/chat/completions", body)
	if err == nil && status == http.StatusTooManyRequests && !capReached(answer) {
		if d := retryIn(head); d <= maxRetryIn {
			h.sleep(ctx, d)
			status, _, answer, err = h.do(ctx, http.MethodPost, "/chat/completions", body)
		}
	}
	r.DurationMS = time.Since(start).Milliseconds()
	r.Response = clip(string(answer), maxRaw)
	if err != nil {
		// Without a connection nothing was sent; anything later may have been worked on.
		var op *net.OpError
		r.Unknown = !(errors.As(err, &op) && op.Op == "dial")
		r.Error = "Die Hetzner-API hat nicht geantwortet (" + short(err) + ")."
		return r
	}
	if status != http.StatusOK {
		r.Unknown = status >= 500
		r.Error = problem(status, answer)
		return r
	}
	var a chatAnswer
	if err := json.Unmarshal(answer, &a); err != nil || len(a.Choices) == 0 {
		r.Unknown = true
		r.Error = "Die Hetzner-API hat unverständlich geantwortet."
		return r
	}
	r.Usage = aiproto.Usage{Input: a.Usage.Prompt, Cached: a.Usage.PromptPart.Cached, Output: a.Usage.Completion, Reasoning: a.Usage.CompletionPart.Reasoning}
	r.Text, r.Truncated = a.Choices[0].Message.Content, a.Choices[0].Finish == "length"
	if strings.TrimSpace(r.Text) == "" {
		r.Error = "Die KI hat keinen Text geliefert."
		if r.Truncated {
			r.Error = "Die KI hat die ganze Höchstlänge zum Nachdenken verbraucht und keinen Text geliefert."
		}
	}
	return r
}

func capReached(body []byte) bool {
	return strings.Contains(strings.ToLower(string(body)), "token limit")
}

func retryIn(h http.Header) time.Duration {
	if n, err := strconv.Atoi(strings.TrimSpace(h.Get("Retry-After"))); err == nil && n >= 0 {
		return time.Duration(n) * time.Second
	}
	return 5 * time.Second
}

// problem explains an answer that is no success. The API sends plain text or {"error": {"message"}}.
func problem(status int, body []byte) string {
	switch {
	case status == http.StatusUnauthorized:
		return "Hetzner lehnt den Schlüssel ab, oder das Modell ist für ihn nicht freigegeben."
	case status == http.StatusTooManyRequests && capReached(body):
		return "Das Verbrauchslimit des Schlüssels bei Hetzner ist für diesen Monat erreicht."
	case status == http.StatusTooManyRequests:
		return "Hetzner nimmt gerade keine weiteren Anfragen an. Bitte später noch einmal versuchen."
	case status == http.StatusGatewayTimeout:
		return "Die KI hat nicht rechtzeitig geantwortet."
	case status >= 500:
		return fmt.Sprintf("Bei Hetzner ist ein Fehler aufgetreten (HTTP %d).", status)
	case status >= 300 && status < 400:
		return "Die Hetzner-API wollte zu einer anderen Adresse weiterleiten. Das ist aus Sicherheitsgründen gesperrt."
	}
	var e struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	text := string(body)
	if json.Unmarshal(body, &e) == nil && e.Error.Message != "" {
		text = e.Error.Message
	}
	return fmt.Sprintf("Hetzner hat die Anfrage abgelehnt (HTTP %d): %s", status, clip(strings.Join(strings.Fields(text), " "), 200))
}

// short is an error without the address and what was sent.
func short(err error) string {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return "Zeitüberschreitung"
	case errors.Is(err, context.Canceled):
		return "abgebrochen"
	}
	var dns *net.DNSError
	if errors.As(err, &dns) {
		return "Name nicht auflösbar"
	}
	var op *net.OpError
	if errors.As(err, &op) && op.Op == "dial" {
		return "keine Verbindung"
	}
	return "Verbindung unterbrochen"
}

func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return s[:n] + "…"
}
