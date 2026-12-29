// Package fakehetzner simulates the Hetzner Inference API (GET /v1/models, POST
// /v1/chat/completions) with its token counts, for the tests and the demo of the AI add-on.
package fakehetzner

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"time"
)

// Key is the only key the server accepts.
const Key = "demo-key"

// Server is the simulated API.
type Server struct {
	*httptest.Server

	mu     sync.Mutex
	models []string
	fail   []Failure
	bodies []string
	seen   map[string]bool // system messages asked before (prompt cache)
	// Delay is how long an answer takes.
	Delay time.Duration
	// Answer, when set, is the text of every answer.
	Answer string
}

// Failure is an answer that is no success.
type Failure struct {
	Status     int
	Body       string
	RetryAfter string
	Drop       bool // close the connection instead of answering
}

// New starts the server; close it with Close.
func New() *Server {
	s := &Server{seen: map[string]bool{}, Delay: 1500 * time.Millisecond,
		models: []string{"zai-org/GLM-5.3", "zai-org/GLM-5.3-Flash", "Aleph-Alpha/Bienenelfe-1", "Qwen/Qwen4-35B-A3B-FP8", "BAAI/bge-m3"}}
	s.Server = httptest.NewServer(s)
	return s
}

// URL is the address of the API with /v1.
func (s *Server) URL() string { return s.Server.URL + "/v1" }

// Fail lets the next requests for an answer fail, one after the other.
func (s *Server) Fail(f ...Failure) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.fail = append(s.fail, f...)
}

// Bodies returns the requests for an answer so far.
func (s *Server) Bodies() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.bodies...)
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer "+Key {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	switch r.Method + " " + r.URL.Path {
	case "GET /v1/models":
		var data []map[string]any
		for _, id := range s.models {
			data = append(data, map[string]any{"id": id, "object": "model", "max_model_len": 1048576})
		}
		send(w, http.StatusOK, map[string]any{"object": "list", "data": data})
	case "POST /v1/chat/completions":
		s.chat(w, r)
	default:
		http.Error(w, "route not found", http.StatusNotFound)
	}
}

func send(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Server) chat(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Model     string `json:"model"`
		MaxTokens int    `json:"max_tokens"`
		Messages  []struct{ Role, Content string }
	}
	var raw json.RawMessage
	if json.NewDecoder(r.Body).Decode(&raw) != nil || json.Unmarshal(raw, &req) != nil || len(req.Messages) == 0 {
		send(w, http.StatusBadRequest, map[string]any{"error": map[string]any{"message": "messages: field required", "type": "invalid_request_error"}})
		return
	}
	s.mu.Lock()
	s.bodies = append(s.bodies, string(raw))
	var f *Failure
	if len(s.fail) > 0 {
		f, s.fail = &s.fail[0], s.fail[1:]
	}
	cached := 0
	if first := req.Messages[0].Content; s.seen[first] {
		cached = Tokens(first)
	} else {
		s.seen[first] = true
	}
	answer, delay := s.Answer, s.Delay
	s.mu.Unlock()
	if f != nil {
		if f.Drop {
			panic(http.ErrAbortHandler)
		}
		if f.RetryAfter != "" {
			w.Header().Set("Retry-After", f.RetryAfter)
		}
		http.Error(w, f.Body, f.Status)
		return
	}
	select {
	case <-time.After(delay):
	case <-r.Context().Done():
		return
	}
	in := 0
	for _, m := range req.Messages {
		in += Tokens(m.Content)
	}
	if answer == "" {
		answer = Write(req.Messages[len(req.Messages)-1].Content)
	}
	const thought = 180
	send(w, http.StatusOK, map[string]any{"id": "chatcmpl-demo", "object": "chat.completion", "created": time.Now().Unix(), "model": req.Model,
		"choices": []any{map[string]any{"index": 0, "finish_reason": "stop", "message": map[string]any{"role": "assistant", "content": answer}}},
		"usage": map[string]any{"prompt_tokens": in, "completion_tokens": Tokens(answer) + thought, "total_tokens": in + Tokens(answer) + thought,
			"prompt_tokens_details": map[string]any{"cached_tokens": cached}, "completion_tokens_details": map[string]any{"reasoning_tokens": thought}}})
}

// Tokens counts the tokens of a text roughly.
func Tokens(s string) int { return len(s)/4 + 1 }

// Write answers with the form the instructions of the monitoring ask for, from the data it got.
func Write(data string) string {
	type entry map[string]string
	var d struct {
		Topics []struct {
			Name  string   `json:"Thema"`
			Facts []string `json:"Fakten"`
		} `json:"Themen"`
		A       entry    `json:"Auffälligkeit"`
		Alert   entry    `json:"Alarm"`
		Before  []string `json:"Frühere Alarme dieses Checks in 30 Tagen"`
		Same    []entry  `json:"Gleichzeitig auffällig"`
		Backups []entry  `json:"Sicherungen im Zeitraum"`
	}
	err := json.Unmarshal([]byte(data), &d)
	if err == nil && len(d.Topics) > 0 {
		topics := map[string][]string{}
		for _, t := range d.Topics {
			topics[t.Name] = t.Facts
		}
		return review(topics)
	}
	if err == nil && d.Alert != nil {
		return alert(d.Alert, d.Before)
	}
	if err != nil || d.A == nil {
		return "Dazu kann ich nichts sagen."
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Was ist aufgefallen\n%s: %s lag am %s bei %s. Üblich sind %s.\n\n", d.A["Gerät"], d.A["Messwert"], d.A["Zeitraum"], d.A["Wert"], d.A["Üblich"])
	b.WriteString("Wahrscheinliche Ursache\n")
	if len(d.Backups) > 0 {
		fmt.Fprintf(&b, "Vermutlich eine Sicherung: Der Auftrag %s lief zu dieser Zeit. Belegt ist das nicht.\n\n", d.Backups[0]["Auftrag"])
	} else {
		b.WriteString("Die Daten nennen keine Ursache. Denkbar sind eine Sicherung, ein großer Kopiervorgang oder ein Abgleich.\n\n")
	}
	b.WriteString("Was dafür spricht\n")
	if len(d.Same) > 0 {
		fmt.Fprintf(&b, "Gleichzeitig war auch %s auffällig (%s). Die Daten sind also vermutlich dorthin oder darüber geflossen.\n\n", d.Same[0]["Gerät"], d.Same[0]["Messwert"])
	} else {
		b.WriteString("Der Anstieg beginnt und endet zu festen Zeiten. Das passt eher zu einem geplanten Vorgang als zu einem Fehler.\n\n")
	}
	fmt.Fprintf(&b, "Das kannst du prüfen\n- Geplante Aufgaben und Sicherungen auf %s in dieser Zeit\n- Große neue Dateien aus dieser Nacht\n- Verbindungen in der Firewall, dort steht auch das Ziel", d.A["Gerät"])
	return b.String()
}

// alert answers the question about an alert.
func alert(a map[string]string, before []string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Was ist passiert\n%s meldet seit %s beim Check „%s“ die Stufe %s.", a["Gerät"], a["Beginn"], a["Check"], a["Stufe"])
	if m := a["Meldung"]; m != "" {
		fmt.Fprintf(&b, " Die Meldung lautet: %s", m)
	}
	b.WriteString("\n\nWahrscheinliche Ursache\n")
	if strings.Contains(a["Meldung"], "statt üblich") {
		b.WriteString("Vermutlich wird eine Platte nicht mehr mitgesichert, oder es wurden viele Daten gelöscht. Belegt ist beides nicht.")
	} else {
		b.WriteString("Die Daten nennen keine eindeutige Ursache.")
	}
	b.WriteString("\n\nWas dafür spricht\n")
	if len(before) > 0 {
		fmt.Fprintf(&b, "Der Check hat schon früher Alarm geschlagen, zuletzt %s. Das spricht für ein Problem, das wiederkehrt.", before[0])
	} else {
		b.WriteString("In den 30 Tagen davor gab es hier keinen Alarm. Es hat sich also vermutlich erst kürzlich etwas geändert.")
	}
	fmt.Fprintf(&b, "\n\nDas kannst du tun\n- Zuerst nachsehen, was auf %s kurz vor dem Beginn geändert wurde\n- Das Protokoll zu „%s“ ansehen\n- Die Einstellungen mit einem System vergleichen, das keinen Alarm hat", a["Gerät"], a["Check"])
	return b.String()
}

// review answers a review from its facts by topic.
func review(topics map[string][]string) string {
	var good, act, watch []string
	// point adds a sentence about the nth fact of a topic, with its number and what it says.
	point := func(list *[]string, topic string, n int, format string) {
		if len(topics[topic]) <= n {
			return
		}
		id, text, _ := strings.Cut(topics[topic][n], ": ")
		*list = append(*list, "- "+fmt.Sprintf(format, strings.TrimSuffix(text, "."))+" ["+id+"]")
	}
	point(&good, "Verfügbarkeit", 0, "Die Umgebung ist insgesamt stabil. %s.")
	point(&good, "Auslastung und Speicherplatz", 0, "Die Auslastung gibt keinen Anlass zur Sorge. %s.")
	point(&act, "Sicherungen", 1, "Zuerst die Sicherungen ansehen, denn hier droht Datenverlust: %s.")
	point(&act, "Sicherungen", 2, "Auch diese Sicherung prüfen: %s.")
	point(&act, "Offene Probleme", 0, "Am längsten offen und deshalb als Nächstes: %s.")
	point(&act, "Das Monitoring selbst", 0, "Prüfen, ob Alarme auch ankommen: %s.")
	point(&watch, "Updates", 0, "Einen festen Termin für Updates einplanen. %s.")
	point(&watch, "Fristen und Altlasten", 0, "Rechtzeitig verlängern: %s.")
	point(&watch, "Das Monitoring selbst", 1, "%s.")
	watch = append(watch, "- Die Dokumentation der Umgebung sollte aktuell gehalten werden.") // without a fact, as real models do
	return "Das läuft gut\n" + strings.Join(good, "\n") + "\n\nDarum solltest du dich kümmern\n" + strings.Join(act, "\n") + "\n\nIm Auge behalten\n" + strings.Join(watch, "\n") +
		"\n\nDas lässt sich nicht beurteilen\n- Ob sich die Sicherungen zurückspielen lassen, geht aus den Daten nicht hervor.\n- Regeln der Firewall und Rechte der Benutzer sind nicht Teil der Daten."
}
