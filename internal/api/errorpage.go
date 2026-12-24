package api

import (
	"fmt"
	"html"
	"log"
	"net/http"
	"runtime/debug"
	"strings"
)

// statusPageExpired answers a form that no longer belongs to a signed-in page.
const statusPageExpired = 419

// errorPages are the error pages of the web UI in the look of PK95 Design: title, text and the button
// (label, target; an empty target loads the same address again). The API always answers JSON.
var errorPages = map[int][4]string{
	http.StatusForbidden:           {"Kein Zugriff", "Diese Seite darfst du nicht öffnen. Wer das Monitoring verwaltet, kann das ändern.", "Zur Übersicht", "/"},
	http.StatusNotFound:            {"Diese Seite gibt es nicht", "Vielleicht wurde der Eintrag gelöscht oder die Adresse ist falsch geschrieben.", "Zur Übersicht", "/"},
	statusPageExpired:              {"Sitzung abgelaufen", "Die Seite war zu lange offen, deshalb wurde nichts gespeichert.", "Neu anmelden", "/"},
	http.StatusTooManyRequests:     {"Zu viele Anfragen", "Zum Schutz des Servers ist der Zugriff kurz gesperrt. In einer Minute geht es weiter.", "Neu laden", ""},
	http.StatusInternalServerError: {"Da ist etwas schiefgelaufen", "Der Fehler liegt am Monitoring, nicht an dir. Kommt er wieder, steht der Grund im Protokoll des Servers.", "Neu laden", ""},
}

// wantsPage: a browser asks for a page of the web UI, not a program for data.
func wantsPage(r *http.Request) bool {
	p := r.URL.Path
	return !strings.HasPrefix(p, "/api/") && !strings.HasPrefix(p, "/agent/") && strings.Contains(r.Header.Get("Accept"), "text/html")
}

// writeErrPage answers status as an error page, or as JSON with msg when no browser asks for a page.
func writeErrPage(w http.ResponseWriter, r *http.Request, status int, msg string) {
	e, known := errorPages[status]
	if !known || !wantsPage(r) {
		writeErr(w, status, msg)
		return
	}
	wait := ""
	if status == http.StatusTooManyRequests {
		w.Header().Set("Retry-After", "60")
		wait = ` data-pk-wait="60"`
	}
	if e[3] == "" {
		e[3] = r.URL.EscapedPath()
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if r.Method == http.MethodHead {
		return
	}
	_, _ = fmt.Fprintf(w, `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="robots" content="noindex, nofollow">
  <title>%[2]s</title>
  <link rel="icon" href="/ui/logos/monitoring.svg" type="image/svg+xml">
  <script src="/ui/theme.js"></script>
  <link rel="stylesheet" href="/ui/pk95-ui.css">
</head>
<body class="pk">
<div class="pk-sheetpage">
  <main class="pk-sheet">
    <div class="pk-sheet__strip"><span>Fehler</span><span>%[1]d</span></div>
    <div class="pk-sheet__body">
      <div class="pk-sheet__brand"><img src="/ui/logos/monitoring.svg" alt=""><span>PK95 Monitoring</span></div>
      <div class="pk-pagehead"><div><h1>%[2]s</h1><p>%[3]s</p></div></div>
      <div><a class="pk-btn" href="%[5]s"%[6]s>%[4]s</a></div>
    </div>
  </main>
</div>
<script src="/ui/pk95-ui.js"></script>
</body>
</html>
`, status, e[0], e[1], e[2], html.EscapeString(e[3]), wait)
}

// statusRecorder remembers whether an answer has begun.
type statusRecorder struct {
	http.ResponseWriter
	began bool
}

func (w *statusRecorder) WriteHeader(code int) { w.began = true; w.ResponseWriter.WriteHeader(code) }
func (w *statusRecorder) Write(b []byte) (int, error) {
	w.began = true
	return w.ResponseWriter.Write(b)
}

// Unwrap lets http.ResponseController reach the connection.
func (w *statusRecorder) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// servePage runs h for a page of the web UI: a crash is logged and shown as the error page 500 instead
// of a broken connection.
func servePage(w http.ResponseWriter, r *http.Request, h http.Handler) {
	rec := &statusRecorder{ResponseWriter: w}
	defer func() {
		v := recover()
		if v == nil {
			return
		}
		if v == http.ErrAbortHandler || rec.began {
			panic(v)
		}
		log.Printf("page %s: %v\n%s", r.Method, v, debug.Stack())
		writeErrPage(w, r, http.StatusInternalServerError, "Interner Fehler. Details stehen im Protokoll des Servers.")
	}()
	h.ServeHTTP(rec, r)
}
