// Package graph sends mails over Microsoft Graph, with a mailbox of Microsoft 365. There are two ways in: an app of the company
// with a secret of its own, or a person who signed in once. Secrets go to Microsoft and nowhere else. It comes from PK95 DMS
// (internal/graph there, which also reads mailboxes): keep the parts both have alike.
package graph

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/netguard"
)

const (
	callTime = 40 * time.Second
	maxJSON  = 8 << 20

	appScope    = "https://graph.microsoft.com/.default"
	personScope = "offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send"
)

// Error is a failure with a German text for people.
type Error struct {
	Text   string
	Status int    // of the answer, 0 = there was none
	Code   string // what Microsoft calls it
	err    error
}

func (e *Error) Error() string { return e.Text }
func (e *Error) Unwrap() error { return e.err }

// Detail is what Microsoft or the network said, for the log.
func (e *Error) Detail() string {
	if e.err == nil {
		return ""
	}
	return e.err.Error()
}

// Client talks to Microsoft. It keeps the short tokens in memory only.
type Client struct {
	Login, API string // other ones for tests
	HTTP       *http.Client
	Pause      time.Duration // while an app is being made, until Microsoft knows it everywhere

	mu     sync.Mutex
	tokens map[[32]byte]token
}

type token struct {
	value string
	until time.Time
}

// New returns a Client for the worldwide cloud. It follows nobody elsewhere: a redirect would take the secret along.
func New() *Client {
	return &Client{Pause: time.Second, Login: "https://login.microsoftonline.com", API: "https://graph.microsoft.com/v1.0", tokens: map[[32]byte]token{},
		HTTP: &http.Client{Transport: netguard.Transport(), CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

// Account is a way in.
type Account struct {
	Tenant  string
	App     string
	Secret  string // of the app
	Person  bool   // somebody signed in, instead of the secret
	Load    func(context.Context) (string, error)
	Keep    func(context.Context, string) error // Microsoft hands out a new long token each time
	Mailbox string                              // only with a secret: whose
	once    string                              // a short token that is used while an app is made, and never kept
}

func (a Account) id() [32]byte {
	return sha256.Sum256(fmt.Appendf(nil, "%s\x00%s\x00%s\x00%v", a.Tenant, a.App, a.Secret, a.Person))
}

// who is whose mailbox it is, as a part of an address.
func (a Account) who() string {
	if a.Person {
		return "/me"
	}
	return "/users/" + url.PathEscape(a.Mailbox)
}

var tenants = regexp.MustCompile(`^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|([a-zA-Z0-9][a-zA-Z0-9-]{0,62}\.)+[a-zA-Z]{2,24})$`)
var apps = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)

// Tenant reports whether this can be a tenant: its id or a domain of it, for a person also one of the common ones.
func Tenant(s string, person bool) bool {
	return tenants.MatchString(s) || person && (s == "common" || s == "consumers" || s == "organizations")
}

// App reports whether this can be the id of an app.
func App(s string) bool { return apps.MatchString(s) }

// ---- signing in ----

type answer struct {
	Access      string `json:"access_token"`
	Refresh     string `json:"refresh_token"`
	ID          string `json:"id_token"`
	Expires     int    `json:"expires_in"`
	Error       string `json:"error"`
	Description string `json:"error_description"`
	Codes       []int  `json:"error_codes"`
}

func (c *Client) ask(ctx context.Context, tenant, what string, form url.Values, out any) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, callTime)
	defer cancel()
	q, err := http.NewRequestWithContext(ctx, "POST", c.Login+"/"+url.PathEscape(tenant)+"/oauth2/v2.0/"+what, strings.NewReader(form.Encode()))
	if err != nil {
		return 0, err
	}
	q.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r, err := c.HTTP.Do(q)
	if err != nil {
		return 0, &Error{Text: "Die Anmeldung bei Microsoft ist nicht erreichbar.", err: err}
	}
	defer r.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxJSON))
	if err == nil {
		err = json.Unmarshal(raw, out)
	}
	if err != nil {
		return r.StatusCode, &Error{Text: fmt.Sprintf("Die Anmeldung bei Microsoft hat nicht verständlich geantwortet (HTTP %d).", r.StatusCode), Status: r.StatusCode, err: err}
	}
	return r.StatusCode, nil
}

// refused puts what Microsoft says into words somebody can act on.
func refused(a answer, status int) error {
	code := 0
	if len(a.Codes) > 0 {
		code = a.Codes[0]
	}
	text := map[int]string{
		90002:   "Diesen Mandanten kennt Microsoft nicht. Stimmt die Verzeichnis-ID?",
		900023:  "Diesen Mandanten kennt Microsoft nicht. Stimmt die Verzeichnis-ID?",
		700016:  "Diese App kennt Microsoft in dem Mandanten nicht. Stimmt die Anwendungs-ID?",
		7000215: "Der geheime Clientschlüssel stimmt nicht. Trag seinen Wert ein, nicht seine ID.",
		7000222: "Der geheime Clientschlüssel ist abgelaufen. Leg in Entra ID einen neuen an und trag ihn unter Einstellungen → Benachrichtigungen ein.",
		7000112: "Die App ist im Mandanten deaktiviert.",
		7000218: "Die App erlaubt die Anmeldung mit einem Code nicht. Schalte in Entra ID unter „Authentifizierung“ die Option „Öffentliche Clientflows zulassen“ ein.",
		9002346: "Diese App ist nur für private Konten. Trag als Mandant „consumers“ ein.",
		50020:   "Dieses Konto gehört nicht zu dem Mandanten.",
		65001:   "Es fehlt die Zustimmung zu den Berechtigungen der App.",
		90094:   "Den Berechtigungen der App muss ein Administrator zustimmen.",
		53003:   "Eine Regel für bedingten Zugriff in deinem Mandanten verbietet diese Anmeldung.",
		50105:   "Diesem Konto ist die App nicht zugewiesen.",
	}[code]
	switch {
	case text != "":
	case a.Error == "invalid_grant":
		text = "Die Anmeldung bei Microsoft gilt nicht mehr. Melde dich unter Einstellungen → Benachrichtigungen neu an."
	case a.Error == "authorization_declined":
		text = "Die Anmeldung wurde abgelehnt."
	case a.Error == "expired_token":
		text = "Der Code ist abgelaufen. Fang bitte noch einmal an."
	default:
		text = fmt.Sprintf("Microsoft lehnt die Anmeldung ab (%s).", cmp.Or(a.Error, fmt.Sprintf("HTTP %d", status)))
	}
	return &Error{Text: text, Status: status, Code: a.Error, err: errors.New(short(a.Description))}
}

// short is the first line of what Microsoft says: for the log, and it has no secrets in it.
func short(s string) string {
	s, _, _ = strings.Cut(s, "\n")
	if r := []rune(strings.TrimSpace(s)); len(r) > 300 {
		return string(r[:300])
	}
	return strings.TrimSpace(s)
}

// token returns a valid short token, one request for it at a time: the long one of a person changes with each.
func (c *Client) token(ctx context.Context, a Account) (string, error) {
	if a.once != "" {
		return a.once, nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if t, ok := c.tokens[a.id()]; ok && time.Now().Before(t.until) {
		return t.value, nil
	}
	form := url.Values{"client_id": {a.App}}
	if a.Person {
		long, err := a.Load(ctx)
		if err != nil {
			return "", err
		}
		if long == "" {
			return "", &Error{Text: "Es ist niemand bei Microsoft angemeldet. Das geht unter Einstellungen → Benachrichtigungen."}
		}
		form.Set("grant_type", "refresh_token")
		form.Set("refresh_token", long)
		form.Set("scope", personScope)
	} else {
		if a.Secret == "" {
			return "", &Error{Text: "Der geheime Clientschlüssel fehlt. Trag ihn unter Einstellungen → Benachrichtigungen ein."}
		}
		form.Set("grant_type", "client_credentials")
		form.Set("client_secret", a.Secret)
		form.Set("scope", appScope)
	}
	var v answer
	status, err := c.ask(ctx, a.Tenant, "token", form, &v)
	if err != nil {
		return "", err
	}
	if v.Access == "" {
		return "", refused(v, status)
	}
	if a.Person && v.Refresh != "" {
		if err := a.Keep(context.WithoutCancel(ctx), v.Refresh); err != nil { // the old one may be worth nothing any more
			return "", err
		}
	}
	c.remember(a, v)
	return v.Access, nil
}

func (c *Client) remember(a Account, v answer) {
	c.tokens[a.id()] = token{v.Access, time.Now().Add(time.Duration(v.Expires)*time.Second - 2*time.Minute)}
}

func (c *Client) forget(a Account) { c.mu.Lock(); delete(c.tokens, a.id()); c.mu.Unlock() }

// Forget drops all short tokens, after somebody signed out or changed the app.
func (c *Client) Forget() { c.mu.Lock(); clear(c.tokens); c.mu.Unlock() }

// Check gets a token and nothing else.
func (c *Client) Check(ctx context.Context, a Account) error {
	c.forget(a)
	_, err := c.token(ctx, a)
	return err
}

// Code is what a person types in at Microsoft to let us in.
type Code struct {
	Device   string `json:"device_code"`
	User     string `json:"user_code"`
	URL      string `json:"verification_uri"`
	Expires  int    `json:"expires_in"`
	Interval int    `json:"interval"`
}

// Begin asks for a code.
func (c *Client) Begin(ctx context.Context, tenant, app string) (Code, error) {
	return c.begin(ctx, tenant, app, personScope)
}

func (c *Client) begin(ctx context.Context, tenant, app, scope string) (Code, error) {
	var v struct {
		Code
		Error       string `json:"error"`
		Description string `json:"error_description"`
		Codes       []int  `json:"error_codes"`
	}
	status, err := c.ask(ctx, tenant, "devicecode", url.Values{"client_id": {app}, "scope": {scope}}, &v)
	if err != nil {
		return Code{}, err
	}
	if v.Device == "" || !strings.HasPrefix(v.URL, "https://") {
		return Code{}, refused(answer{Error: v.Error, Description: v.Description, Codes: v.Codes}, status)
	}
	v.Expires, v.Interval = min(max(v.Expires, 60), 1800), min(max(v.Interval, 5), 60)
	return v.Code, nil
}

// ErrWaiting: the person has not typed in the code yet.
var ErrWaiting = errors.New("waiting for the person")

// redeem asks what became of a code.
func (c *Client) redeem(ctx context.Context, tenant, app, device string) (v answer, err error) {
	status, err := c.ask(ctx, tenant, "token", url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:device_code"}, "client_id": {app}, "device_code": {device}}, &v)
	switch {
	case err != nil:
		return v, err
	case v.Error == "authorization_pending" || v.Error == "slow_down":
		return v, ErrWaiting
	case v.Access == "":
		return v, refused(v, status)
	}
	return v, nil
}

// Finish asks whether the person has signed in, and returns the long token and whose mailbox it is.
func (c *Client) Finish(ctx context.Context, tenant, app, device string) (long, address string, err error) {
	v, err := c.redeem(ctx, tenant, app, device)
	if err != nil {
		return "", "", err
	}
	if v.Refresh == "" {
		return "", "", refused(v, http.StatusOK)
	}
	a := Account{Tenant: tenant, App: app, Person: true}
	c.mu.Lock()
	c.remember(a, v)
	c.mu.Unlock()
	var me struct {
		Mail string `json:"mail"`
		Name string `json:"userPrincipalName"`
	}
	if err := c.get(ctx, a, c.API+"/me?$select=mail,userPrincipalName", nil, &me); err != nil {
		return "", "", err
	}
	return v.Refresh, cmp.Or(me.Mail, me.Name), nil
}

// ---- calls ----

// ours refuses every other address, also in links Graph gives us: the token goes nowhere else.
func (c *Client) ours(address string) error {
	if !strings.HasPrefix(address, c.API+"/") {
		return &Error{Text: "Microsoft verweist auf eine fremde Adresse.", err: errors.New(short(address))}
	}
	return nil
}

func (c *Client) do(ctx context.Context, a Account, method, address string, head http.Header, body []byte) (*http.Response, error) {
	if err := c.ours(address); err != nil {
		return nil, err
	}
	for again := false; ; again = true {
		t, err := c.token(ctx, a)
		if err != nil {
			return nil, err
		}
		q, err := http.NewRequestWithContext(ctx, method, address, bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		for k, v := range head {
			q.Header[k] = v
		}
		q.Header.Set("Authorization", "Bearer "+t)
		r, err := c.HTTP.Do(q)
		if err != nil {
			return nil, &Error{Text: "Microsoft 365 ist nicht erreichbar.", err: err}
		}
		if r.StatusCode < 300 {
			return r, nil
		}
		raw, _ := io.ReadAll(io.LimitReader(r.Body, 64<<10))
		r.Body.Close()
		if r.StatusCode == http.StatusUnauthorized && !again && a.once == "" {
			c.forget(a)
			continue
		}
		return nil, failed(r.StatusCode, raw, a)
	}
}

func failed(status int, raw []byte, a Account) error {
	var v struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.Unmarshal(raw, &v)
	e := &Error{Status: status, Code: v.Error.Code, err: fmt.Errorf("HTTP %d %s: %s", status, v.Error.Code, short(v.Error.Message))}
	switch {
	case status == http.StatusUnauthorized:
		e.Text = "Microsoft 365 lehnt den Zugang ab."
	case status == http.StatusForbidden:
		e.Text = "Die App darf das nicht. Es fehlt die Berechtigung Mail.Send, die Zustimmung eines Administrators, oder der Zugriff auf dieses Postfach ist gesperrt."
	case status == http.StatusTooManyRequests, status == http.StatusServiceUnavailable, status == http.StatusGatewayTimeout:
		e.Text = "Microsoft 365 ist gerade überlastet. Der nächste Versuch folgt von selbst."
	case status == http.StatusRequestEntityTooLarge, e.Code == "ErrorMessageSizeExceeded":
		e.Text = "Die E-Mail ist für Microsoft 365 zu groß."
	case e.Code == "ErrorInvalidRecipients":
		e.Text = "Microsoft 365 lehnt die Adresse eines Empfängers ab."
	case e.Code == "ErrorInvalidUser", e.Code == "Request_ResourceNotFound", e.Code == "ResourceNotFound", e.Code == "MailboxNotEnabledForRESTAPI", e.Code == "MailboxNotSupportedForRESTAPI":
		e.Text = "Dieses Postfach gibt es bei Microsoft 365 nicht."
		if !a.Person {
			e.Text = "Das Postfach " + a.Mailbox + " gibt es bei Microsoft 365 nicht."
		}
	default:
		e.Text = fmt.Sprintf("Microsoft 365 hat die Anfrage nicht angenommen (HTTP %d %s).", status, v.Error.Code)
	}
	return e
}

func (c *Client) get(ctx context.Context, a Account, address string, head http.Header, out any) error {
	ctx, cancel := context.WithTimeout(ctx, callTime)
	defer cancel()
	r, err := c.do(ctx, a, "GET", address, head, nil)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	if err := json.NewDecoder(io.LimitReader(r.Body, maxJSON)).Decode(out); err != nil {
		return &Error{Text: "Microsoft 365 hat nicht verständlich geantwortet.", Status: r.StatusCode, err: err}
	}
	return nil
}

// ---- sending ----

// Mail is what goes out.
type Mail struct {
	To      []string
	Subject string
	HTML    string
	Files   []File
}

// File goes along with a mail; one with an ID is shown in the text (cid:).
type File struct {
	Name, Type, ID string
	Data           []byte
}

// Send sends a mail. It does not stay in the folder of sent mails.
func (c *Client) Send(ctx context.Context, a Account, m Mail) error {
	type object = map[string]any
	to, files := []object{}, []object{}
	for _, x := range m.To {
		to = append(to, object{"emailAddress": object{"address": x}})
	}
	for _, f := range m.Files {
		file := object{"@odata.type": "#microsoft.graph.fileAttachment", "name": f.Name, "contentType": f.Type, "contentBytes": f.Data}
		if f.ID != "" {
			file["contentId"], file["isInline"] = f.ID, true
		}
		files = append(files, file)
	}
	message := object{"subject": strings.Join(strings.Fields(m.Subject), " "), "body": object{"contentType": "HTML", "content": m.HTML}, "toRecipients": to}
	if len(files) > 0 {
		message["attachments"] = files
	}
	body, err := json.Marshal(object{"saveToSentItems": false, "message": message})
	if err != nil {
		return err
	}
	r, err := c.do(ctx, a, "POST", c.API+a.who()+"/sendMail", http.Header{"Content-Type": {"application/json"}}, body)
	if err != nil {
		return err
	}
	return r.Body.Close()
}
