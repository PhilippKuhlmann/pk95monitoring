package fakegraph

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Sending mails over Microsoft 365: signing in with a code, the app an administrator has made, and one mailbox.

// What is there for mails.
const (
	Mailbox   = "monitoring@muster.example" // the only mailbox an app can send with
	Person    = "ich@muster.example"        // who signs in with a code
	Admin     = "admin@muster.example"      // the same for having an app made
	MadeID    = "99999999-8888-7777-6666-555555555555"
	setupApp  = "14d82eec-204b-4c2f-b7e8-296a70dab67e" // Microsoft Graph Command Line Tools
	graphID   = "00000003-0000-0000-c000-000000000000"
	sendRole  = "role-send"
	verifyURL = "https://microsoft.com/devicelogin"
)

// Mail is a mail that was sent.
type Mail struct {
	From string
	Body map[string]any // of the request
}

type mails struct {
	typeAfter time.Duration // the code counts as typed in so long after it was given; < 0: never
	begun     time.Time
	tokens    map[string]string // short token → who has it: "made", "person", "admin"
	count     int
	long      string // the long token of the person that is valid

	made, known bool // the app exists, the company knows it
	secrets     []string
	rights      []string
	noAdmin     bool
	noKey       bool
	slow        int // so often something just made is not known yet
	sent        []Mail
}

func (s *Server) change(f func(m *mails)) { s.mu.Lock(); defer s.mu.Unlock(); f(&s.mails) }

// TypeAfter sets how long after a code was given it counts as typed in (default: at once; < 0: never).
func (s *Server) TypeAfter(d time.Duration) { s.change(func(m *mails) { m.typeAfter = d }) }

// NoAdmin lets the person who signs in to have an app made be nobody who may do that.
func (s *Server) NoAdmin() { s.change(func(m *mails) { m.noAdmin = true }) }

// NoKey lets giving the app a secret fail.
func (s *Server) NoKey(on bool) { s.change(func(m *mails) { m.noKey = on }) }

// Slow sets how often something just made is not known yet.
func (s *Server) Slow(n int) { s.change(func(m *mails) { m.slow = n }) }

// Expire makes all short tokens for mails worthless.
func (s *Server) Expire() { s.change(func(m *mails) { m.tokens = nil }) }

// SignOut makes the long token of the person worthless.
func (s *Server) SignOut() { s.change(func(m *mails) { m.long, m.tokens = "", nil }) }

// Sent lists the mails.
func (s *Server) Sent() (out []Mail) {
	s.change(func(m *mails) { out = slices.Clone(m.sent) })
	return out
}

// App tells what is there of the app that was made: its secrets and rights.
func (s *Server) App() (exists bool, secrets, rights []string) {
	s.change(func(m *mails) { exists, secrets, rights = m.made, slices.Clone(m.secrets), slices.Clone(m.rights) })
	return exists, secrets, rights
}

func (m *mails) give(who string) string {
	if m.tokens == nil {
		m.tokens = map[string]string{}
	}
	m.count++
	t := fmt.Sprintf("mail-token-%d", m.count)
	m.tokens[t] = who
	return t
}

type object = map[string]any

func loginErr(w http.ResponseWriter, name string, code int) {
	writeJSON(w, http.StatusBadRequest, object{"error": name, "error_codes": []int{code}, "error_description": fmt.Sprintf("AADSTS%d: no", code)})
}

// mail answers what belongs to sending mails, and reports whether it did.
func (s *Server) mail(w http.ResponseWriter, r *http.Request) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := &s.mails
	if tenant, what, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/oauth2/v2.0/"); ok {
		return r.Method == http.MethodPost && r.ParseForm() == nil && m.login(w, r, tenant, what)
	}
	path, ok := strings.CutPrefix(r.URL.Path, "/v1.0")
	if !ok || !strings.HasSuffix(path, "/sendMail") && path != "/me" && !strings.HasPrefix(path, "/servicePrincipals") && !strings.HasPrefix(path, "/applications") ||
		path == "/applications" && r.Method == http.MethodGet { // that one lists the apps of the tenant
		return false
	}
	bearer := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	who := m.tokens[bearer]
	if bearer == token {
		who = "reader"
	}
	switch {
	case who == "":
		graphErr(w, http.StatusUnauthorized, "InvalidAuthenticationToken", "Access token is empty or invalid.")
	case path == "/me" && who == "person":
		writeJSON(w, 200, object{"mail": nil, "userPrincipalName": Person})
	case strings.HasSuffix(path, "/sendMail"):
		m.send(w, r, strings.TrimSuffix(path, "/sendMail"), who)
	case who != "admin" || m.noAdmin:
		graphErr(w, http.StatusForbidden, "Authorization_RequestDenied", "Insufficient privileges to complete the operation.")
	default:
		m.make(w, r, path)
	}
	return true
}

func (m *mails) login(w http.ResponseWriter, r *http.Request, tenant, what string) bool {
	f := r.PostForm
	app, grant, setup := f.Get("client_id"), f.Get("grant_type"), tenant == "organizations"
	made := app == MadeID && m.made
	switch {
	case what == "token" && grant == "client_credentials" && !made:
		return false // the app that only reads, and all that is wrong
	case !setup && tenant != TenantID && tenant != "muster.onmicrosoft.example":
		loginErr(w, "invalid_request", 90002)
	case setup && app != setupApp || !setup && app != ClientID && !made:
		loginErr(w, "unauthorized_client", 700016)
	case what == "devicecode":
		if setup == strings.Contains(f.Get("scope"), "offline_access") { // a long token of an administrator is the last thing we want
			loginErr(w, "invalid_scope", 70011)
			break
		}
		m.begun = time.Now()
		writeJSON(w, 200, object{"device_code": "device", "user_code": "DEMO-CODE", "verification_uri": verifyURL, "expires_in": 900, "interval": 5})
	case grant == "client_credentials":
		if !slices.Contains(m.secrets, f.Get("client_secret")) {
			loginErr(w, "invalid_client", 7000215)
			break
		}
		writeJSON(w, 200, object{"expires_in": 3600, "access_token": m.give("made")})
	case grant == "refresh_token":
		if m.long == "" || f.Get("refresh_token") != m.long {
			loginErr(w, "invalid_grant", 70043)
			break
		}
		m.long += "+" // each is good for one use
		writeJSON(w, 200, object{"expires_in": 3600, "access_token": m.give("person"), "refresh_token": m.long})
	case m.begun.IsZero() || m.typeAfter < 0 || time.Since(m.begun) < m.typeAfter:
		loginErr(w, "authorization_pending", 70016)
	case setup:
		id := base64.RawURLEncoding.EncodeToString([]byte(`{"tid":"` + TenantID + `","preferred_username":"` + Admin + `"}`))
		writeJSON(w, 200, object{"expires_in": 3600, "access_token": m.give("admin"), "id_token": "x." + id + ".y"})
	default:
		m.long = "long"
		writeJSON(w, 200, object{"expires_in": 3600, "access_token": m.give("person"), "refresh_token": m.long})
	}
	return true
}

func (m *mails) send(w http.ResponseWriter, r *http.Request, box, who string) {
	from := Person
	switch {
	case who == "person" && box != "/me", who == "reader", who == "admin", who == "made" && !slices.Contains(m.rights, sendRole):
		graphErr(w, http.StatusForbidden, "ErrorAccessDenied", "Access is denied. Check credentials and try again.")
		return
	case who == "made":
		if from = strings.TrimPrefix(box, "/users/"); from != Mailbox {
			graphErr(w, http.StatusNotFound, "ErrorInvalidUser", "The requested user is invalid.")
			return
		}
	}
	body := object{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		graphErr(w, http.StatusBadRequest, "BadRequest", "Unable to read JSON request payload.")
		return
	}
	if m.sent = append(m.sent, Mail{from, body}); len(m.sent) > 50 { // a demo runs for long
		m.sent = m.sent[1:]
	}
	w.WriteHeader(http.StatusAccepted)
}

// make is what an administrator does to have the app.
func (m *mails) make(w http.ResponseWriter, r *http.Request, path string) {
	in := object{}
	_ = json.NewDecoder(r.Body).Decode(&in)
	gone := func() {
		graphErr(w, http.StatusNotFound, "Request_ResourceNotFound", "Resource does not exist.")
	}
	later := func() bool {
		if m.slow > 0 {
			m.slow--
			gone()
			return true
		}
		return false
	}
	switch r.Method + " " + path {
	case "GET /servicePrincipals(appId='" + graphID + "')":
		writeJSON(w, 200, object{"id": "graph", "appId": graphID, "appRoles": []object{{"id": "role-read", "value": "Mail.Read"}, {"id": sendRole, "value": "Mail.Send"}}})
	case "GET /applications(appId='" + MadeID + "')":
		if !m.made {
			gone()
			return
		}
		writeJSON(w, 200, object{"id": "object", "appId": MadeID})
	case "POST /applications":
		if in["signInAudience"] != "AzureADMyOrg" { // an app for everybody
			graphErr(w, http.StatusBadRequest, "BadRequest", "signInAudience")
			return
		}
		m.made, m.known, m.secrets, m.rights = true, false, nil, nil
		writeJSON(w, 201, object{"id": "object", "appId": MadeID})
	case "DELETE /applications/object":
		m.made, m.known, m.secrets, m.rights = false, false, nil, nil
		w.WriteHeader(http.StatusNoContent)
	case "GET /servicePrincipals(appId='" + MadeID + "')":
		if !m.known {
			gone()
			return
		}
		writeJSON(w, 200, object{"id": "here", "appId": MadeID})
	case "POST /servicePrincipals":
		if !later() {
			m.known = true
			writeJSON(w, 201, object{"id": "here", "appId": MadeID})
		}
	case "GET /servicePrincipals/here/appRoleAssignments":
		list := []object{}
		for _, x := range m.rights {
			list = append(list, object{"appRoleId": x})
		}
		writeJSON(w, 200, object{"value": list})
	case "POST /servicePrincipals/graph/appRoleAssignedTo":
		if !later() {
			m.rights = append(m.rights, fmt.Sprint(in["appRoleId"]))
			writeJSON(w, 201, object{})
		}
	case "POST /applications/object/addPassword":
		if m.noKey {
			graphErr(w, http.StatusInternalServerError, "InternalServerError", "no")
			return
		}
		if !later() {
			secret := fmt.Sprintf("made~secret-%d", len(m.secrets)+1)
			m.secrets = append(m.secrets, secret)
			writeJSON(w, 200, object{"secretText": secret})
		}
	default:
		gone()
	}
}
