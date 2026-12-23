// Package httpx holds HTTP helpers shared by the collectors, the server and the agent.
package httpx

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// SameOrigin is a CheckRedirect for clients that send credentials: a login body (resent on
// 307 and 308), a session cookie or a token must not follow a redirect to another server, so
// only redirects to the same scheme, host and port are followed, at most five.
func SameOrigin(req *http.Request, via []*http.Request) error {
	if len(via) >= 5 {
		return errors.New("zu viele Weiterleitungen")
	}
	first := via[0].URL
	if !strings.EqualFold(req.URL.Scheme, first.Scheme) || !strings.EqualFold(req.URL.Host, first.Host) {
		return fmt.Errorf("Weiterleitung zu %s://%s abgelehnt (nur derselbe Server)", req.URL.Scheme, req.URL.Host)
	}
	return nil
}

// maxPostRedirects is how many redirects KeepsPost follows.
const maxPostRedirects = 3

// SameServer reports whether a redirect stays on the server: the same scheme, host and port, or from
// http to https on the same host name.
func SameServer(from, to *url.URL) bool {
	if !strings.EqualFold(from.Hostname(), to.Hostname()) {
		return false
	}
	return from.Scheme == "http" && to.Scheme == "https" || from.Scheme == to.Scheme && port(from) == port(to)
}

func port(u *url.URL) string {
	if p := u.Port(); p != "" {
		return p
	}
	return map[string]string{"http": "80", "https": "443"}[u.Scheme]
}

// KeepsPost reports whether a redirected POST arrives as it was sent and at the same server: 307 and
// 308 keep it (many proxies send them from http to https), after 301 to 303 the client would send a
// GET without the body and take the 200 for it as delivered.
func KeepsPost(req *http.Request, via []*http.Request) bool {
	code := req.Response.StatusCode
	return (code == http.StatusTemporaryRedirect || code == http.StatusPermanentRedirect) &&
		len(via) <= maxPostRedirects && SameServer(via[len(via)-1].URL, req.URL)
}

// RedirectError is a refused redirect. Its text names only scheme and host of the target: path and
// query may hold a secret.
type RedirectError struct {
	Target string // scheme://host[:port]
	Code   int
}

func (e *RedirectError) Error() string {
	return fmt.Sprintf("die Adresse leitet weiter auf %s (HTTP %d) – bitte die endgültige Adresse eintragen", e.Target, e.Code)
}

// PostOnly is a CheckRedirect for clients that post secrets or data: it follows what KeepsPost allows
// and ends every other redirect with a RedirectError. The answer of another server is never read.
func PostOnly(req *http.Request, via []*http.Request) error {
	if KeepsPost(req, via) {
		return nil
	}
	return &RedirectError{Target: req.URL.Scheme + "://" + Clip(req.URL.Host), Code: req.Response.StatusCode}
}
