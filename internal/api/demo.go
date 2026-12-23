package api

import (
	"net/http"

	"pk95monitoring/internal/store"
)

// The public demo (PK95_DEMO=1): everybody signs in to the same account, may look at everything
// and change nothing. The lock is one check in front of all routes (ServeHTTP) and locks by
// default: only the routes in demoOpen are served, so a new route is locked until it is listed.

// DemoUser and DemoPassword are the sign-in of the public demo, shown on the login page.
const (
	DemoUser     = "demo"
	DemoPassword = "pk95-demo-2026"
)

const demoLocked = "In der Demo nicht möglich."

// demoBanner is on every page of the demo; web/app.js has the same one for the web UI.
const demoBanner = `<div class="demo-banner" role="note" data-demo-banner><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"/></svg>` +
	`<span><strong>Demo</strong>: Alle Daten sind Beispieldaten, nichts davon ist echt. Du kannst alles ansehen, Speichern und Ändern ist gesperrt.</span></div>`

// demoEnrollKey stands in for the enrollment key, which is a secret.
const demoEnrollKey = "in-der-demo-gesperrt"

// demoOpen are the routes the demo serves. Not listed although they only read: API tokens and
// passkeys, the agent scripts and downloads, and the external API.
var demoOpen = map[string]bool{
	"/":                             true, // web UI (the handler only answers GET)
	"GET /api/session":              true,
	"POST /api/login":               true,
	"POST /api/logout":              true,
	"GET /status/{token}":           true,
	"GET /api/status/{token}":       true,
	"GET /api/overview":             true,
	"GET /api/devices":              true,
	"GET /api/map":                  true,
	"GET /api/devices/{id}":         true,
	"GET /api/devices/{id}/series":  true,
	"GET /api/devices/{id}/metrics": true,
	"GET /api/devices/{id}/sparks":  true,
	"GET /api/thresholds/preview":   true,
	"GET /api/thresholds/devices":   true,
	"GET /api/updates":              true,
	"GET /api/expiry":               true,
	"GET /api/backups":              true,
	"GET /api/statuspages":          true,
	"GET /api/statuspages/checks":   true,
	"GET /api/statuspages/{id}":     true,
	"GET /api/dashboards":           true,
	"GET /api/dashboards/metrics":   true,
	"GET /api/dashboards/{id}/data": true,
	"GET /api/dashboards/preview":   true,
	"GET /api/scan":                 true,
	"GET /api/maintenance":          true,
	"GET /api/eventlog":             true,
	"GET /api/update":               true,
	"GET /api/serverbackup":         true,
	"GET /api/notify/rules":         true,
	"GET /api/alerts":               true,
	"GET /api/report":               true,
	"GET /api/report/mail":          true,
	"GET /api/events":               true,
	"GET /api/agents":               true,
	"GET /api/settings":             true,
	"GET /api/system":               true,
	"GET /api/account/totp":         true, // only whether it is on, for the account panel
}

// demoAllows reports whether the demo serves r.
func (s *Server) demoAllows(r *http.Request) bool {
	_, pattern := s.mux.Handler(r)
	if pattern == "/" {
		return r.Method == http.MethodGet || r.Method == http.MethodHead
	}
	return demoOpen[pattern]
}

// AddDemoUser creates the account of the public demo. Its password is public: an expensive hash
// would protect nothing and only let visitors keep the server busy.
func AddDemoUser(st *store.Store) error {
	hash, err := hashWith(DemoPassword, 1000)
	if err != nil {
		return err
	}
	_, err = st.CreateUser(DemoUser, hash)
	return err
}
