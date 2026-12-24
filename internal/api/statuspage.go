package api

import (
	"bytes"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/store"
)

// Status pages: configured in the UI (session), each shown publicly behind its secret link
// /status/<token> (the page) and /api/status/<token> (its data, rate-limited like the
// external API).

// statusPageItem is a page in the list of all pages.
type statusPageItem struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Range    string `json:"range"`
	Enabled  bool   `json:"enabled"`
	Services int    `json:"services"`
}

// statusPageOut is the configuration of a page with a preview of the public view.
type statusPageOut struct {
	Pages   []statusPageItem  `json:"pages"` // all pages
	Page    core.StatusPage   `json:"page"`
	Path    string            `json:"path"` // "/status/<token>"
	URL     string            `json:"url"`  // full link with the public URL; "" without one (the UI uses its origin)
	Preview core.PublicStatus `json:"preview"`
	// Templates are the ready-made services with what they would use now.
	Templates []core.StatusTemplate `json:"templates"`
	Message   string                `json:"message,omitempty"` // after a template: what was created
}

func (s *Server) statusPageItems() []statusPageItem {
	out := []statusPageItem{}
	for _, p := range s.C.StatusPages() {
		out = append(out, statusPageItem{p.ID, p.Name, p.Range, p.Enabled, len(p.Components)})
	}
	return out
}

// statusPageErr answers err, if any: 404 for an unknown page.
func statusPageErr(w http.ResponseWriter, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, store.ErrNotFound):
		writeErr(w, http.StatusNotFound, "Diese Statusseite gibt es nicht.")
	default:
		internalErr(w, "status page", err)
	}
	return true
}

// statusPageReply answers page p, or the errors of the call that returned it.
func (s *Server) statusPageReply(w http.ResponseWriter, r *http.Request, p core.StatusPage, msg string, errs map[string]string, err error) {
	if fieldErrs(w, errs) {
		return
	}
	if statusPageErr(w, err) {
		return
	}
	prev, err := s.C.StatusPreview(r.Context(), p)
	if err != nil {
		internalErr(w, "status page preview", err)
		return
	}
	out := statusPageOut{Pages: s.statusPageItems(), Page: p, Path: "/status/" + p.Token, Preview: prev, Templates: s.C.StatusTemplates(), Message: msg}
	if u := s.C.PublicURL(); u != "" {
		out.URL = u + out.Path
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) listStatusPages(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"pages": s.statusPageItems()})
}

func (s *Server) getStatusPage(w http.ResponseWriter, r *http.Request) {
	p, err := s.C.StatusPage(r.PathValue("id"))
	s.statusPageReply(w, r, p, "", nil, err)
}

// saveStatusPage creates a page (POST, without an ID) or changes one (PUT).
func (s *Server) saveStatusPage(w http.ResponseWriter, r *http.Request) {
	var p core.StatusPage
	if !decode(w, r, &p) {
		return
	}
	for _, cp := range p.Components {
		if len(cp.Devices) > 10000 || len(cp.Folders) > 1000 {
			writeErr(w, http.StatusBadRequest, "Zu viele Geräte oder Ordner.")
			return
		}
	}
	p.ID = r.PathValue("id")
	saved, errs, err := s.C.SaveStatusPage(p)
	s.statusPageReply(w, r, saved, "", errs, err)
}

func (s *Server) deleteStatusPage(w http.ResponseWriter, r *http.Request) {
	if !statusPageErr(w, s.C.DeleteStatusPage(r.PathValue("id"))) {
		ok(w)
	}
}

// statusTemplate adds a ready-made service: {id, url}.
func (s *Server) statusTemplate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID  string `json:"id"`
		URL string `json:"url"`
	}
	if !decode(w, r, &req) {
		return
	}
	p, msg, errs, err := s.C.ApplyStatusTemplate(r.PathValue("id"), req.ID, req.URL)
	s.statusPageReply(w, r, p, msg, errs, err)
}

// statusCatalog lists the devices of a service with their checks: ?devices=a,b&folders=x.
func (s *Server) statusCatalog(w http.ResponseWriter, r *http.Request) {
	split := func(v string) []string {
		out := []string{}
		for _, x := range strings.Split(v, ",") {
			if x = strings.TrimSpace(x); x != "" && len(out) < 1000 {
				out = append(out, x)
			}
		}
		return out
	}
	q := r.URL.Query()
	writeJSON(w, http.StatusOK, map[string]any{"devices": s.C.StatusCatalog(split(q.Get("devices")), split(q.Get("folders")))})
}

func (s *Server) rotateStatusToken(w http.ResponseWriter, r *http.Request) {
	p, err := s.C.RotateStatusToken(r.PathValue("id"))
	s.statusPageReply(w, r, p, "", nil, err)
}

// publicStatus answers the data of the status page.
func (s *Server) publicStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	if !s.allow("status:"+s.limitKey(r), time.Now()) {
		w.Header().Set("Retry-After", "60")
		writeErr(w, http.StatusTooManyRequests, "Zu viele Anfragen. Bitte eine Minute warten.")
		return
	}
	st, err := s.C.PublicStatus(r.Context(), r.PathValue("token"))
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "Diese Statusseite gibt es nicht.")
		return
	}
	if err != nil {
		internalErr(w, "public status", err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

// statusHTML serves the status page; it loads its data from /api/status/<token>. An unknown
// or switched-off link gets the same page with 404 (it then says so).
func (s *Server) statusHTML(w http.ResponseWriter, r *http.Request) {
	page, err := fs.ReadFile(s.Web, "status.html")
	if err != nil {
		log.Printf("status page: %v", err)
		writeErrPage(w, r, http.StatusInternalServerError, "Interner Fehler. Details stehen im Protokoll des Servers.")
		return
	}
	if s.Opt.PublicDemo {
		page = bytes.Replace(page, []byte(`<body class="pk">`), []byte(`<body class="pk">`+demoBanner), 1)
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Robots-Tag", "noindex, nofollow")
	h.Set("Referrer-Policy", "no-referrer")
	code := http.StatusOK
	if !s.C.StatusTokenValid(r.PathValue("token")) {
		code = http.StatusNotFound
	}
	w.WriteHeader(code)
	if r.Method != http.MethodHead {
		_, _ = w.Write(page)
	}
}
