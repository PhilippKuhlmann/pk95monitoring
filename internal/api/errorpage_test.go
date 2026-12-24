package api

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"pk95monitoring/web"
)

// askPage sends a request as a browser does when it opens a page or sends a form.
func askPage(s http.Handler, method, path string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, nil)
	r.Header.Set("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func checkErrorPage(t *testing.T, w *httptest.ResponseRecorder, status int, title string) {
	t.Helper()
	body := w.Body.String()
	if w.Code != status || w.Header().Get("Content-Type") != "text/html; charset=utf-8" {
		t.Fatalf("%d %q, want the page %d", w.Code, w.Header().Get("Content-Type"), status)
	}
	if w.Header().Get("Content-Security-Policy") != csp || w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("headers %v", w.Header())
	}
	for _, want := range []string{"<html lang=\"de\">", "<h1>" + title + "</h1>", `class="pk-sheet"`, `href="/ui/pk95-ui.css"`, `class="pk-btn"`} {
		if !strings.Contains(body, want) {
			t.Errorf("page %d misses %q", status, want)
		}
	}
	if strings.Contains(body, "%!") || strings.Contains(body, "style=") {
		t.Errorf("page %d: %s", status, body)
	}
	// everything the page loads is there
	for _, part := range strings.Split(body, `="/ui/`)[1:] {
		file, _, _ := strings.Cut(part, `"`)
		if _, err := fs.Stat(web.FS, "ui/"+file); err != nil {
			t.Errorf("page %d: %v", status, err)
		}
	}
}

func TestErrorPage403(t *testing.T) {
	s := New(newTestCore(t, t.TempDir()), web.FS, Options{PublicDemo: true})
	checkErrorPage(t, askPage(s, "POST", "/settings"), 403, "Kein Zugriff")
	if w := askPage(s, "POST", "/api/devices"); w.Code != 403 || errorOf(t, w) != demoLocked {
		t.Errorf("API: %d %s", w.Code, w.Body)
	}
}

func TestErrorPage404(t *testing.T) {
	s := New(newTestCore(t, t.TempDir()), web.FS, Options{})
	checkErrorPage(t, askPage(s, "GET", "/old/start.html"), 404, "Diese Seite gibt es nicht")
	if w := askPage(s, "GET", "/api/nothing"); w.Code != 404 || errorOf(t, w) == "" {
		t.Errorf("API: %d %s", w.Code, w.Body)
	}
	// a script or a program gets no page
	r, w := httptest.NewRequest("GET", "/old.js", nil), httptest.NewRecorder()
	if s.ServeHTTP(w, r); w.Code != 404 || errorOf(t, w) == "" {
		t.Errorf("file: %d %s", w.Code, w.Body)
	}
}

func TestErrorPage419(t *testing.T) {
	s := New(newTestCore(t, t.TempDir()), web.FS, Options{})
	checkErrorPage(t, askPage(s, "POST", "/settings"), 419, "Sitzung abgelaufen")
}

func TestErrorPage429(t *testing.T) {
	s := New(newTestCore(t, t.TempDir()), web.FS, Options{})
	s.mux.HandleFunc("GET /busy", func(w http.ResponseWriter, r *http.Request) {
		writeErrPage(w, r, http.StatusTooManyRequests, tooMany)
	})
	w := askPage(s, "GET", "/busy")
	checkErrorPage(t, w, 429, "Zu viele Anfragen")
	if w.Header().Get("Retry-After") != "60" || !strings.Contains(w.Body.String(), `href="/busy" data-pk-wait="60"`) {
		t.Errorf("no way back: %v %s", w.Header(), w.Body)
	}
}

func TestErrorPage500(t *testing.T) {
	// a page file is missing
	s := New(newTestCore(t, t.TempDir()), fstest.MapFS{}, Options{})
	checkErrorPage(t, askPage(s, "GET", "/status/abc"), 500, "Da ist etwas schiefgelaufen")
	// a handler crashes
	s.mux.HandleFunc("GET /crash", func(http.ResponseWriter, *http.Request) { panic("test") })
	checkErrorPage(t, askPage(s, "GET", "/crash"), 500, "Da ist etwas schiefgelaufen")
}
