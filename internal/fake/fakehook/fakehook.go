// Package fakehook lets tests break single requests of the simulated servers: it is embedded by
// the HTTP fakes and asked before every request.
package fakehook

import (
	"net/http"
	"strings"
	"sync"
)

// Hook intercepts requests. The zero value lets everything through.
type Hook struct {
	mu    sync.Mutex
	fn    func(w http.ResponseWriter, r *http.Request) bool
	calls []string
}

// SetHook calls fn before every request; fn answers the request itself when it returns true.
// nil removes the hook.
func (h *Hook) SetHook(fn func(w http.ResponseWriter, r *http.Request) bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.fn = fn
}

// Fail answers requests whose path and query contain one of the parts with status and an empty
// body. A status of 0 cuts the connection instead of answering.
func (h *Hook) Fail(status int, parts ...string) {
	h.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		for _, p := range parts {
			if !strings.Contains(r.URL.RequestURI(), p) {
				continue
			}
			if status == 0 {
				panic(http.ErrAbortHandler)
			}
			w.WriteHeader(status)
			return true
		}
		return false
	})
}

// Answer replies to requests whose path and query contain part with 200 and the given body.
func (h *Hook) Answer(part, body string) {
	h.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		if !strings.Contains(r.URL.RequestURI(), part) {
			return false
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
		return true
	})
}

// Requests counts the requests so far whose method, path and query ("GET /path?query") contain
// part.
func (h *Hook) Requests(part string) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	n := 0
	for _, c := range h.calls {
		if strings.Contains(c, part) {
			n++
		}
	}
	return n
}

// maxCalls bounds the request log (the demo runs for weeks).
const maxCalls = 5000

// Intercept is called by the fake before it handles a request. It reports whether the hook
// answered it.
func (h *Hook) Intercept(w http.ResponseWriter, r *http.Request) bool {
	h.mu.Lock()
	fn := h.fn
	if len(h.calls) < maxCalls {
		h.calls = append(h.calls, r.Method+" "+r.URL.RequestURI())
	}
	h.mu.Unlock()
	return fn != nil && fn(w, r)
}
