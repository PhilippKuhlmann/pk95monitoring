// Package httpx holds HTTP helpers shared by the collectors.
package httpx

import (
	"errors"
	"fmt"
	"net/http"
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
