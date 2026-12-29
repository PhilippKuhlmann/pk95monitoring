package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/aiproto"
)

// Anomalies, the AI analyses for administrators and the endpoints of the AI add-on. The add-on has a
// token of its own that opens nothing else: it reads requests that were started here and writes their
// results.

const maxAIBody = 1 << 20

// anomalies lists what was unusual in the last ?days= (default 7, at most 180).
func (s *Server) anomalies(w http.ResponseWriter, r *http.Request) {
	now := s.C.Now()
	days := intParam(r.URL.Query().Get("days"), 7, 1, 180)
	list, err := s.C.Anomalies(now.AddDate(0, 0, -days).Unix(), now.Unix())
	if err != nil {
		internalErr(w, "anomalies", err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) aiStatus(w http.ResponseWriter, r *http.Request) {
	st, err := s.C.AIStatus()
	if err != nil {
		internalErr(w, "ai status", err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

const aiPage = 50

func (s *Server) aiLog(w http.ResponseWriter, r *http.Request) {
	before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	list, err := s.C.AILog(before, aiPage+1)
	if err != nil {
		internalErr(w, "ai log", err)
		return
	}
	more := len(list) > aiPage
	writeJSON(w, http.StatusOK, map[string]any{"analyses": list[:min(len(list), aiPage)], "more": more})
}

func (s *Server) aiEntry(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	e, err := s.C.AIEntry(id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, e)
}

// aiPreview shows exactly what would be sent about ?anomaly= or ?alert=, or with ?review=1 about everything.
func (s *Server) aiPreview(w http.ResponseWriter, r *http.Request) {
	q, preview := r.URL.Query(), s.C.PreviewAI
	id, err := strconv.ParseInt(q.Get("anomaly"), 10, 64)
	if q.Has("alert") {
		preview = s.C.PreviewAlertAI
		id, err = strconv.ParseInt(q.Get("alert"), 10, 64)
	}
	if q.Get("review") == "1" {
		id, preview = 0, s.C.PreviewAI
	} else if err != nil || id <= 0 {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	p, err := preview(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// startAI sends a previewed request: {preview}.
func (s *Server) startAI(w http.ResponseWriter, r *http.Request) {
	var req struct{ Preview string }
	if !decode(w, r, &req) {
		return
	}
	a, err := s.C.StartAI(req.Preview, currentUser(r).Username)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, a)
}

// newAIToken answers with the token (only now) and what the add-on needs to find this server.
func (s *Server) newAIToken(w http.ResponseWriter, r *http.Request) {
	tok, err := s.C.NewAIToken(currentUser(r).Username)
	if err != nil {
		internalErr(w, "ai token", err)
		return
	}
	out := map[string]any{"token": tok, "https": s.Opt.Secure}
	if s.Opt.Pinned {
		out["fingerprint"] = s.Opt.Fingerprint
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) removeAIToken(w http.ResponseWriter, r *http.Request) {
	if err := s.C.RemoveAIToken(currentUser(r).Username); err != nil {
		internalErr(w, "ai token", err)
		return
	}
	ok(w)
}

// ---- add-on ----

func (s *Server) addon(next http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.allow("ai:"+s.limitKey(r), time.Now()) {
			w.Header().Set("Retry-After", "60")
			writeErr(w, http.StatusTooManyRequests, "Zu viele Anfragen. Bitte eine Minute warten.")
			return
		}
		if tok := bearer(r); !strings.HasPrefix(tok, aiproto.TokenPrefix) || !s.C.CheckAIToken(tok) {
			w.Header().Set("WWW-Authenticate", `Bearer realm="pk95monitoring"`)
			writeErr(w, http.StatusUnauthorized, "Token des KI-Zusatzes ungültig.")
			return
		}
		next(w, r)
	})
}

func (s *Server) aiHello(w http.ResponseWriter, r *http.Request) {
	var h aiproto.Hello
	if decode(w, r, &h) {
		writeJSON(w, http.StatusOK, s.C.AIHello(h))
	}
}

// aiNext answers with a request to work on, or 204 after a moment without one.
func (s *Server) aiNext(w http.ResponseWriter, r *http.Request) {
	j, err := s.C.NextAIJob(r.Context())
	switch {
	case err != nil:
		internalErr(w, "ai job", err)
	case j == nil:
		w.WriteHeader(http.StatusNoContent)
	default:
		writeJSON(w, http.StatusOK, j)
	}
}

func (s *Server) aiResult(w http.ResponseWriter, r *http.Request) {
	var res aiproto.Result
	if !decodeLimit(w, r, &res, maxAIBody) {
		return
	}
	if err := s.C.FinishAI(res); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}
