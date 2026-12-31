package graph

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const (
	// setupApp is "Microsoft Graph Command Line Tools", Microsoft's own app for administrators: every company knows it, so nothing
	// has to be made before we can make something. What an administrator lets it do is used once and forgotten.
	setupApp    = "14d82eec-204b-4c2f-b7e8-296a70dab67e"
	setupScope  = "openid profile https://graph.microsoft.com/Application.ReadWrite.All https://graph.microsoft.com/AppRoleAssignment.ReadWrite.All"
	graphItself = "00000003-0000-0000-c000-000000000000"
	secretYears = 2
)

// AppName is what the app is called at Microsoft.
const AppName = "PK95 Monitoring"

// Wanted is what the app is to be allowed.
type Wanted struct {
	Limited bool   // the right is given in Exchange, for one mailbox: none here, both together would be for all
	App     string // one that was made before, "" = none: it gets a new secret
}

// Made is the app that was made.
type Made struct {
	Tenant  string
	App     string
	Object  string // of the app in the company: Exchange wants to know it
	Secret  string
	Expires time.Time
	By      string // who signed in
}

// BeginSetup asks for the code an administrator types in.
func (c *Client) BeginSetup(ctx context.Context) (Code, error) {
	return c.begin(ctx, "organizations", setupApp, setupScope)
}

// FinishSetup makes the app once the administrator has signed in. ready is called in between: from then on it takes a while.
func (c *Client) FinishSetup(ctx context.Context, device string, want Wanted, ready func()) (*Made, error) {
	v, err := c.redeem(ctx, "organizations", setupApp, device)
	if err != nil {
		return nil, err
	}
	who := struct {
		Tenant string `json:"tid"`
		Name   string `json:"preferred_username"`
	}{}
	if part := strings.Split(v.ID, "."); len(part) == 3 { // it comes from Microsoft itself, over TLS
		raw, _ := base64.RawURLEncoding.DecodeString(part[1])
		_ = json.Unmarshal(raw, &who)
	}
	if !Tenant(who.Tenant, false) {
		return nil, &Error{Text: "Microsoft hat nicht gesagt, zu welcher Firma das Konto gehört.", err: errors.New("no tenant in the id token")}
	}
	ready()
	m := maker{c: c, a: Account{Tenant: who.Tenant, once: v.Access}}
	made, err := m.make(ctx, want)
	if err != nil {
		m.undo(context.WithoutCancel(ctx))
		if e, ok := errors.AsType[*Error](err); ok && e.Status == http.StatusForbidden {
			err = &Error{Text: "Dieses Konto darf das nicht. Nötig ist ein globaler Administrator der Firma.", Status: e.Status, Code: e.Code, err: e}
		}
		return nil, err
	}
	made.Tenant, made.By = who.Tenant, who.Name
	return made, nil
}

// maker makes things for an administrator, and remembers what it made to take it back.
type maker struct {
	c     *Client
	a     Account
	fresh string // the app we made, by its object
}

func (m *maker) call(ctx context.Context, method, path string, in, out any) error {
	ctx, cancel := context.WithTimeout(ctx, callTime)
	defer cancel()
	var body []byte
	head := http.Header{}
	if in != nil {
		var err error
		if body, err = json.Marshal(in); err != nil {
			return err
		}
		head.Set("Content-Type", "application/json")
	}
	r, err := m.c.do(ctx, m.a, method, m.c.API+path, head, body)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxJSON))
	if err == nil && out != nil {
		err = json.NewDecoder(bytes.NewReader(raw)).Decode(out)
	}
	if err != nil {
		return &Error{Text: "Microsoft hat nicht verständlich geantwortet.", Status: r.StatusCode, err: err}
	}
	return nil
}

// patient repeats what does not work yet: something just made is not known everywhere at Microsoft at once.
func (m *maker) patient(ctx context.Context, f func() error) error {
	for n := 1; ; n++ {
		err := f()
		e, ok := errors.AsType[*Error](err)
		if err == nil || !ok || (e.Status != http.StatusNotFound && e.Status != http.StatusBadRequest) || n == 10 {
			return err
		}
		select {
		case <-ctx.Done():
			return err
		case <-time.After(time.Duration(n) * m.c.Pause):
		}
	}
}

type thing struct {
	ID    string `json:"id"`
	App   string `json:"appId"`
	Roles []struct {
		ID    string `json:"id"`
		Value string `json:"value"`
	} `json:"appRoles"`
}

func (m *maker) make(ctx context.Context, want Wanted) (*Made, error) {
	var office thing
	if err := m.call(ctx, "GET", "/servicePrincipals(appId='"+graphItself+"')?$select=id,appId,appRoles", nil, &office); err != nil {
		return nil, err
	}
	names, roles := []string{"Mail.Send"}, []string{}
	if want.Limited {
		names = nil
	}
	for _, n := range names {
		id := ""
		for _, r := range office.Roles {
			if r.Value == n {
				id = r.ID
			}
		}
		if id == "" {
			return nil, &Error{Text: "Microsoft kennt die Berechtigung " + n + " nicht.", err: errors.New("no such role")}
		}
		roles = append(roles, id)
	}

	var app thing
	if want.App != "" {
		err := m.call(ctx, "GET", "/applications(appId='"+url.PathEscape(want.App)+"')?$select=id,appId", nil, &app)
		if e, ok := errors.AsType[*Error](err); err != nil && !(ok && e.Status == http.StatusNotFound) {
			return nil, err
		}
	}
	if app.ID == "" {
		access := []map[string]string{}
		for _, id := range roles {
			access = append(access, map[string]string{"id": id, "type": "Role"})
		}
		in := map[string]any{"displayName": AppName, "signInAudience": "AzureADMyOrg", "notes": "Verschickt die Benachrichtigungen von PK95 Monitoring."}
		if len(access) > 0 {
			in["requiredResourceAccess"] = []any{map[string]any{"resourceAppId": graphItself, "resourceAccess": access}}
		}
		if err := m.call(ctx, "POST", "/applications", in, &app); err != nil {
			return nil, err
		}
		m.fresh = app.ID
	}

	var here thing // the app as this company knows it: rights belong to that
	err := m.patient(ctx, func() error {
		err := m.call(ctx, "GET", "/servicePrincipals(appId='"+url.PathEscape(app.App)+"')?$select=id,appId", nil, &here)
		if e, ok := errors.AsType[*Error](err); ok && e.Status == http.StatusNotFound {
			return m.call(ctx, "POST", "/servicePrincipals", map[string]string{"appId": app.App}, &here)
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	var has struct {
		Value []struct {
			Role string `json:"appRoleId"`
		} `json:"value"`
	}
	if m.fresh == "" {
		if err := m.call(ctx, "GET", "/servicePrincipals/"+url.PathEscape(here.ID)+"/appRoleAssignments", nil, &has); err != nil {
			return nil, err
		}
	}
	for _, id := range roles {
		if slices.ContainsFunc(has.Value, func(x struct {
			Role string `json:"appRoleId"`
		}) bool {
			return x.Role == id
		}) {
			continue
		}
		if err := m.patient(ctx, func() error {
			return m.call(ctx, "POST", "/servicePrincipals/"+url.PathEscape(office.ID)+"/appRoleAssignedTo", map[string]string{"principalId": here.ID, "resourceId": office.ID, "appRoleId": id}, nil)
		}); err != nil {
			return nil, err
		}
	}

	until := time.Now().AddDate(secretYears, 0, 0).UTC().Truncate(time.Second)
	var secret struct {
		Text string `json:"secretText"`
	}
	if err := m.patient(ctx, func() error {
		return m.call(ctx, "POST", "/applications/"+url.PathEscape(app.ID)+"/addPassword", map[string]any{"passwordCredential": map[string]any{"displayName": AppName, "endDateTime": until.Format(time.RFC3339)}}, &secret)
	}); err != nil {
		return nil, err
	}
	if secret.Text == "" {
		return nil, &Error{Text: "Microsoft hat keinen geheimen Schlüssel geliefert.", err: errors.New("no secretText")}
	}
	return &Made{App: app.App, Object: here.ID, Secret: secret.Text, Expires: until}, nil
}

// undo removes the app again: half of one would only lie around there.
func (m *maker) undo(ctx context.Context) {
	if m.fresh != "" {
		_ = m.call(ctx, "DELETE", "/applications/"+url.PathEscape(m.fresh), nil, nil)
	}
}
