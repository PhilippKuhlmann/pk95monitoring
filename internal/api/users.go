package api

import (
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"pk95monitoring/internal/store"
)

// Accounts with roles:
//   - viewer (Nur lesen): sees devices, alerts, dashboards and reports, changes nothing
//   - operator (Bediener): also acknowledges alerts, sets maintenance, polls and edits dashboards
//   - admin: everything, including devices, settings, agents, tokens and accounts

var roleRank = map[string]int{store.RoleViewer: 1, store.RoleOperator: 2, store.RoleAdmin: 3}

// roleNames are the German names of the roles.
var roleNames = map[string]string{store.RoleViewer: "Nur lesen", store.RoleOperator: "Bediener", store.RoleAdmin: "Administrator"}

// routeRole are the routes open to others than administrators, with the role they need. A route
// missing here is for administrators only, also when it only reads: some show secrets (agent
// enrollment key, links of the status pages, recipients).
var routeRole = map[string]string{
	"GET /api/overview":             store.RoleViewer,
	"GET /api/devices":              store.RoleViewer,
	"GET /api/map":                  store.RoleViewer,
	"GET /api/devices/{id}":         store.RoleViewer,
	"GET /api/devices/{id}/series":  store.RoleViewer,
	"GET /api/devices/{id}/metrics": store.RoleViewer,
	"GET /api/devices/{id}/sparks":  store.RoleViewer,
	"GET /api/alerts":               store.RoleViewer,
	"GET /api/events":               store.RoleViewer,
	"GET /api/anomalies":            store.RoleViewer,
	"GET /api/updates":              store.RoleViewer,
	"GET /api/expiry":               store.RoleViewer,
	"GET /api/backups":              store.RoleViewer,
	"GET /api/eventlog":             store.RoleViewer,
	"GET /api/maintenance":          store.RoleViewer,
	"GET /api/report":               store.RoleViewer,
	"GET /api/dashboards":           store.RoleViewer,
	"GET /api/dashboards/{id}/data": store.RoleViewer,
	"GET /api/settings":             store.RoleViewer, // only thresholds and watched updates, see getSettings
	// own account
	"POST /api/account/password":      store.RoleViewer,
	"GET /api/passkeys":               store.RoleViewer,
	"POST /api/passkeys/begin":        store.RoleViewer,
	"POST /api/passkeys":              store.RoleViewer,
	"DELETE /api/passkeys/{id}":       store.RoleViewer,
	"GET /api/account/totp":           store.RoleViewer,
	"POST /api/account/totp/begin":    store.RoleViewer,
	"POST /api/account/totp":          store.RoleViewer,
	"POST /api/account/totp/disable":  store.RoleViewer,
	"POST /api/account/totp/recovery": store.RoleViewer,

	"POST /api/alerts/{id}/ack":          store.RoleOperator,
	"POST /api/alerts/{id}/unack":        store.RoleOperator,
	"POST /api/devices/{id}/poll":        store.RoleOperator,
	"POST /api/devices/{id}/maintenance": store.RoleOperator,
	"POST /api/maintenance":              store.RoleOperator,
	"PUT /api/maintenance/{id}":          store.RoleOperator,
	"DELETE /api/maintenance/{id}":       store.RoleOperator,
	"GET /api/dashboards/metrics":        store.RoleOperator,
	"GET /api/dashboards/preview":        store.RoleOperator,
	"POST /api/dashboards":               store.RoleOperator,
	"PUT /api/dashboards/{id}":           store.RoleOperator,
	"DELETE /api/dashboards/{id}":        store.RoleOperator,
}

func requiredRole(pattern string) string {
	if r, ok := routeRole[pattern]; ok {
		return r
	}
	return store.RoleAdmin
}

// allowed reports whether u may use the route; an unknown role may do nothing.
func allowed(u store.User, pattern string) bool {
	return roleRank[u.Role] >= roleRank[requiredRole(pattern)]
}

// sessionUser is what the UI needs to know about the account that signed in.
func sessionUser(u store.User) map[string]any {
	return map[string]any{"user": u.Username, "role": u.Role}
}

// ---- accounts (Einstellungen → Benutzer) ----

var usernameRe = regexp.MustCompile(`^[\p{L}\p{N}][\p{L}\p{N}._@-]{2,63}$`)

type userView struct {
	ID        int64  `json:"id"`
	Username  string `json:"username"`
	Role      string `json:"role"`
	Created   int64  `json:"created"`
	LastLogin int64  `json:"last_login"`
	Passkeys  int    `json:"passkeys"`
	TOTP      bool   `json:"totp"`
	Me        bool   `json:"me"`
}

func (s *Server) listUsers(w http.ResponseWriter, r *http.Request) {
	users, err := s.C.St.Users()
	if err != nil {
		internalErr(w, "list users", err)
		return
	}
	me, out := currentUser(r), []userView{}
	for _, u := range users {
		pk, err := s.C.St.Passkeys(u.ID)
		if err != nil {
			internalErr(w, "list users", err)
			return
		}
		out = append(out, userView{ID: u.ID, Username: u.Username, Role: u.Role, Created: u.Created, LastLogin: u.LastLogin,
			Passkeys: len(pk), TOTP: u.TOTP != "", Me: u.ID == me.ID})
	}
	writeJSON(w, http.StatusOK, map[string]any{"users": out})
}

// createUser adds an account: {username, password, role}.
func (s *Server) createUser(w http.ResponseWriter, r *http.Request) {
	var req struct{ Username, Password, Role string }
	if !decode(w, r, &req) {
		return
	}
	req.Username = strings.TrimSpace(req.Username)
	errs := map[string]string{}
	if !usernameRe.MatchString(req.Username) {
		errs["username"] = "3 bis 64 Zeichen: Buchstaben, Ziffern und . _ @ -"
	} else if _, err := s.C.St.UserByName(req.Username); err == nil {
		errs["username"] = "Diesen Benutzer gibt es schon."
	}
	if m := validPassword(req.Password); m != "" {
		errs["password"] = m
	}
	if roleRank[req.Role] == 0 {
		errs["role"] = "Rolle wählen."
	}
	if fieldErrs(w, errs) {
		return
	}
	hash, err := hashPassword(req.Password)
	if err != nil {
		internalErr(w, "create user", err)
		return
	}
	if _, err := s.C.St.CreateUserRole(req.Username, hash, req.Role); err != nil {
		internalErr(w, "create user", err)
		return
	}
	s.userEvent(r, req.Username, "angelegt", "Rolle „"+roleNames[req.Role]+"“.")
	s.listUsers(w, r)
}

// otherUser is the account of the path. An administrator does not lock themselves out: the own
// account is changed under "Mein Konto" or by another administrator.
func (s *Server) otherUser(w http.ResponseWriter, r *http.Request) (store.User, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return store.User{}, false
	}
	u, err := s.C.St.UserByID(id)
	if err != nil {
		fail(w, err)
		return u, false
	}
	if u.ID == currentUser(r).ID {
		writeErr(w, http.StatusConflict, "Das ist dein eigenes Konto. Das muss ein anderer Administrator ändern.")
		return u, false
	}
	return u, true
}

// userChanged answers a change of an account.
func (s *Server) userChanged(w http.ResponseWriter, r *http.Request, err error, u store.User, what, body string) {
	switch {
	case errors.Is(err, store.ErrLastAdmin):
		writeErr(w, http.StatusConflict, err.Error())
	case errors.Is(err, store.ErrNotFound):
		fail(w, err)
	case err != nil:
		internalErr(w, "change user", err)
	default:
		s.userEvent(r, u.Username, what, body)
		s.listUsers(w, r)
	}
}

func (s *Server) userEvent(r *http.Request, name, what, body string) {
	s.C.Event("info", "System", "Benutzer „"+name+"“ "+what, strings.TrimSpace(body+" Geändert von "+currentUser(r).Username+"."), nil, false)
}

// setUserRole changes the role: {role}. The sessions of the account end.
func (s *Server) setUserRole(w http.ResponseWriter, r *http.Request) {
	var req struct{ Role string }
	if !decode(w, r, &req) {
		return
	}
	if roleRank[req.Role] == 0 {
		fieldErrs(w, map[string]string{"role": "Rolle wählen."})
		return
	}
	u, ok := s.otherUser(w, r)
	if ok && u.Role == req.Role {
		s.listUsers(w, r) // nothing changed, the sessions stay
	} else if ok {
		s.userChanged(w, r, s.C.St.SetUserRole(u.ID, req.Role), u, "geändert", "Neue Rolle „"+roleNames[req.Role]+"“.")
	}
}

// resetUserPassword sets a new password: {password}. The sessions of the account end.
func (s *Server) resetUserPassword(w http.ResponseWriter, r *http.Request) {
	var req struct{ Password string }
	if !decode(w, r, &req) {
		return
	}
	if m := validPassword(req.Password); m != "" {
		fieldErrs(w, map[string]string{"password": m})
		return
	}
	u, ok := s.otherUser(w, r)
	if !ok {
		return
	}
	hash, err := hashPassword(req.Password)
	if err == nil {
		err = s.C.St.SetPassword(u.ID, "", hash, "")
	}
	s.userChanged(w, r, err, u, "hat ein neues Passwort", "")
}

// deleteUserPasskeys removes the passkeys of an account (a lost device) and ends its sessions.
func (s *Server) deleteUserPasskeys(w http.ResponseWriter, r *http.Request) {
	if u, ok := s.otherUser(w, r); ok {
		s.userChanged(w, r, s.C.St.DeletePasskeys(u.ID), u, "hat keine Passkeys mehr", "")
	}
}

func (s *Server) deleteUser(w http.ResponseWriter, r *http.Request) {
	if u, ok := s.otherUser(w, r); ok {
		s.userChanged(w, r, s.C.St.DeleteUser(u.ID), u, "gelöscht", "")
	}
}
