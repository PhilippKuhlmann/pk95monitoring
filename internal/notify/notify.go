// Package notify sends notifications by e-mail (SMTP or Microsoft 365), Telegram and to a webhook (ntfy, Gotify, generic JSON).
package notify

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/smtp"
	"net/textproto"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/collect/httpx"
	"pk95monitoring/internal/graph"
	"pk95monitoring/internal/netguard"
)

// Settings configure the channels.
type Settings struct {
	MinSeverity string `json:"min_severity"` // info, warning, critical

	MailEnabled bool   `json:"mail_enabled"`
	MailVia     string `json:"mail_via"` // ViaSMTP or ViaGraph
	SMTPHost    string `json:"smtp_host"`
	SMTPPort    int    `json:"smtp_port"`
	SMTPSec     string `json:"smtp_security"` // starttls, tls, none
	SMTPUser    string `json:"smtp_user"`
	SMTPPass    string `json:"smtp_password,omitempty"`
	MailFrom    string `json:"mail_from"`
	MailTo      string `json:"mail_to"`
	// MailLinks shows the "Details ansehen" button in mails – only useful when the
	// recipients can log in to the appliance (customers usually cannot).
	MailLinks bool `json:"mail_links"`

	// The way into Microsoft 365. What the server found out or made itself is never taken from a form.
	GraphSignIn  string `json:"graph_sign_in"` // GraphApp or GraphPerson
	GraphTenant  string `json:"graph_tenant"`
	GraphClient  string `json:"graph_client"` // the id of the app at Microsoft
	GraphSecret  string `json:"graph_secret,omitempty"`
	GraphAccount string `json:"graph_account"` // who signed in, set by the server
	GraphObject  string `json:"graph_object"`  // of an app the server has made itself, "" = a person made it
	GraphExpires string `json:"graph_expires"` // the day its secret ends ("2028-12-31"), if we know it
	GraphLimited bool   `json:"graph_limited"` // it has no right yet: that is given in Exchange, for one mailbox

	HookEnabled bool   `json:"hook_enabled"`
	HookKind    string `json:"hook_kind"` // ntfy, gotify, json
	HookURL     string `json:"hook_url"`
	HookToken   string `json:"hook_token,omitempty"`

	TelegramEnabled bool   `json:"telegram_enabled"`
	TelegramToken   string `json:"telegram_token,omitempty"`
	TelegramChat    string `json:"telegram_chat"`
	TelegramFiles   bool   `json:"telegram_files"` // screenshots and reports as photos/files
}

// Ways a mail goes out (Settings.MailVia) and into Microsoft 365 (Settings.GraphSignIn).
const (
	ViaSMTP     = "smtp"
	ViaGraph    = "graph"
	GraphApp    = "app"    // an app of the company, with a secret
	GraphPerson = "person" // somebody signed in; the mails come from their mailbox
)

// GraphReady reports whether Microsoft 365 is connected.
func (s Settings) GraphReady() bool {
	return s.GraphTenant != "" && s.GraphClient != "" && (s.GraphSignIn == GraphPerson && s.GraphAccount != "" || s.GraphSignIn != GraphPerson && s.GraphSecret != "")
}

// MailReady reports whether mails can go out: there is a way and a sender.
func (s Settings) MailReady() bool {
	if s.MailVia == ViaGraph {
		return s.GraphReady() && (s.GraphSignIn == GraphPerson || s.MailFrom != "")
	}
	return s.SMTPHost != "" && s.MailFrom != ""
}

// Defaults are the settings on first start.
func Defaults() Settings {
	return Settings{MinSeverity: "warning", MailVia: ViaSMTP, GraphSignIn: GraphApp, SMTPPort: 587, SMTPSec: "starttls", HookKind: "ntfy", TelegramFiles: true}
}

// Message is one notification.
type Message struct {
	Severity string
	Source   string
	Title    string
	Body     string
	Details  *Details
	Host     string // name of the appliance
	URL      string // address of the web UI
	Version  string
	Time     time.Time
	// Attachments go along with the mail (Inline ones are shown in the HTML via cid:).
	Attachments []Attachment
	// Pictures draws pictures for the message; called by the sender, in the background, and
	// only when a channel shows them. nil = none.
	Pictures func() Pictures `json:"-"`
}

// Pictures are images with their inline attachments and a heading.
type Pictures struct {
	Title       string
	Images      []Image
	Attachments []Attachment
}

// Attachment is a file sent with a mail.
type Attachment struct {
	Name        string
	ContentType string
	Data        []byte
	ContentID   string // set for inline images: <img src="cid:ContentID">
}

var rank = map[string]int{"info": 0, "warning": 1, "critical": 2}

// Wants reports whether a message of that severity should be sent.
func (s Settings) Wants(sev string) bool { return rank[sev] >= rank[s.MinSeverity] }

// The channels, named as in the UI.
const (
	ChannelMail     = "E-Mail"
	ChannelHook     = "Webhook"
	ChannelTelegram = "Telegram"
)

// Channels lists the enabled channels.
func (s Settings) Channels() []string {
	var out []string
	if s.MailEnabled {
		out = append(out, ChannelMail)
	}
	if s.HookEnabled {
		out = append(out, ChannelHook)
	}
	if s.TelegramEnabled {
		out = append(out, ChannelTelegram)
	}
	return out
}

// Channel returns only the settings that decide whether a channel can deliver, to compare them.
func (s Settings) Channel(name string) Settings {
	switch name {
	case ChannelMail:
		if s.MailVia == ViaGraph {
			return Settings{MailEnabled: s.MailEnabled, MailVia: s.MailVia, GraphSignIn: s.GraphSignIn, GraphTenant: s.GraphTenant, GraphClient: s.GraphClient,
				GraphSecret: s.GraphSecret, GraphAccount: s.GraphAccount, MailFrom: s.MailFrom, MailTo: s.MailTo}
		}
		return Settings{MailEnabled: s.MailEnabled, SMTPHost: s.SMTPHost, SMTPPort: s.SMTPPort, SMTPSec: s.SMTPSec,
			SMTPUser: s.SMTPUser, SMTPPass: s.SMTPPass, MailFrom: s.MailFrom, MailTo: s.MailTo}
	case ChannelHook:
		return Settings{HookEnabled: s.HookEnabled, HookKind: s.HookKind, HookURL: s.HookURL, HookToken: s.HookToken}
	case ChannelTelegram:
		return Settings{TelegramEnabled: s.TelegramEnabled, TelegramToken: s.TelegramToken, TelegramChat: s.TelegramChat}
	}
	return Settings{}
}

// ChannelError is the error of one channel.
type ChannelError struct {
	Channel string
	Err     error
}

func (e *ChannelError) Error() string { return e.Channel + ": " + e.Err.Error() }
func (e *ChannelError) Unwrap() error { return e.Err }

// ChannelErrors returns the channels that failed in an error of Send.
func ChannelErrors(err error) []*ChannelError {
	if ce, ok := err.(*ChannelError); ok {
		return []*ChannelError{ce}
	}
	var out []*ChannelError
	if j, ok := err.(interface{ Unwrap() []error }); ok {
		for _, e := range j.Unwrap() {
			out = append(out, ChannelErrors(e)...)
		}
	}
	return out
}

// Upper limits of one delivery, whatever the context of the caller allows.
const (
	mailTimeout     = 3 * time.Minute // attachments can be a few MB
	hookTimeout     = 20 * time.Second
	telegramTimeout = 2 * time.Minute // the message and its pictures
)

// Sender delivers messages. Graph sends a mail over Microsoft 365; without it only SMTP works.
type Sender struct {
	Graph func(ctx context.Context, s Settings, m graph.Mail) error
}

// Send is Sender.Send without Microsoft 365.
func Send(ctx context.Context, s Settings, m Message) error { return Sender{}.Send(ctx, s, m) }

// SendMail is Sender.SendMail without Microsoft 365.
func SendMail(ctx context.Context, s Settings, m Message, to []string) error {
	return Sender{}.SendMail(ctx, s, m, to)
}

// Send delivers the message to all enabled channels at the same time, so one that hangs does not
// hold up the others, and joins their errors in the order of Channels (ChannelErrors).
func (x Sender) Send(ctx context.Context, s Settings, m Message) error {
	channels := s.Channels()
	errs := make([]error, len(channels))
	var wg sync.WaitGroup
	for i, ch := range channels {
		wg.Go(func() {
			if err := x.sendChannel(ctx, ch, s, m); err != nil {
				errs[i] = &ChannelError{ch, err}
			}
		})
	}
	wg.Wait()
	return errors.Join(errs...)
}

// sendChannel delivers the message over one channel within its own time limit.
func (x Sender) sendChannel(ctx context.Context, channel string, s Settings, m Message) error {
	switch channel {
	case ChannelMail:
		return x.SendMail(ctx, s, m, Recipients(s.MailTo)) // has its own limit
	case ChannelHook:
		ctx, cancel := context.WithTimeout(ctx, hookTimeout)
		defer cancel()
		return sendHook(ctx, s, m)
	case ChannelTelegram:
		ctx, cancel := context.WithTimeout(ctx, telegramTimeout)
		defer cancel()
		return sendTelegram(ctx, s, m)
	}
	return nil
}

// Recipients splits a comma separated list of addresses.
func Recipients(list string) []string {
	var to []string
	for _, t := range strings.Split(list, ",") {
		if t = strings.TrimSpace(t); t != "" {
			to = append(to, t)
		}
	}
	return to
}

// ValidAddress reports whether a is a plain mail address ("mon@example.org"), as sender or
// recipient: no display name, no list, nothing that could break a header or an SMTP command.
func ValidAddress(a string) bool {
	at := strings.LastIndex(a, "@")
	return at > 0 && at < len(a)-1 && len(a) <= 254 &&
		!strings.ContainsFunc(a, func(r rune) bool { return r <= ' ' || r == 0x7f || strings.ContainsRune("<>,;", r) })
}

// Rejected is the error of a mail that went out, but not to all: the server refused the
// addresses To. The others have it.
type Rejected struct {
	To  []string
	Err error // the answers of the server
}

func (e *Rejected) Error() string {
	return "Empfänger vom Mailserver abgelehnt: " + strings.Join(e.To, ", ") + " (" + strings.ReplaceAll(e.Err.Error(), "\n", "; ") + ")"
}

func (e *Rejected) Unwrap() error { return e.Err }

// SendMail sends m by e-mail to the given addresses with the mail settings of s (whether or
// not mail notifications are switched on). It ends with ctx, after mailTimeout at the latest.
// When the server refuses some of the addresses, the others still get the mail and the error is
// a *Rejected; every other error means that the mail was not delivered.
func (x Sender) SendMail(ctx context.Context, s Settings, m Message, to []string) error {
	ctx, cancel := context.WithTimeout(ctx, mailTimeout)
	defer cancel()
	if s.MailVia == ViaGraph {
		return x.sendGraph(ctx, s, m, to)
	}
	err := sendMail(ctx, s, m, to)
	var rejected *Rejected
	if err != nil && ctx.Err() != nil && !errors.As(err, &rejected) {
		return fmt.Errorf("Der Mailserver hat nicht rechtzeitig geantwortet: %w", ctx.Err())
	}
	return err
}

// sendGraph hands the mail to Microsoft 365: the same HTML and files as over SMTP. Exchange makes the text version itself.
func (x Sender) sendGraph(ctx context.Context, s Settings, m Message, to []string) error {
	if x.Graph == nil {
		return errors.New("Der Versand über Microsoft 365 ist hier nicht möglich")
	}
	if !s.GraphReady() {
		return errors.New("Zuerst Microsoft 365 verbinden")
	}
	if !s.MailReady() || len(to) == 0 {
		return errors.New("Absender und Empfänger angeben")
	}
	if !s.MailLinks {
		m.URL = "" // as in BuildMail
	}
	out := graph.Mail{To: to, Subject: Subject(m), HTML: HTML(m)}
	for _, a := range m.Attachments {
		out.Files = append(out.Files, graph.File{Name: a.Name, Type: a.ContentType, ID: a.ContentID, Data: a.Data})
	}
	return x.Graph(ctx, s, out)
}

func sendMail(ctx context.Context, s Settings, m Message, to []string) error {
	if s.SMTPHost == "" || len(to) == 0 || s.MailFrom == "" {
		return errors.New("Server, Absender und Empfänger angeben")
	}
	addr := net.JoinHostPort(s.SMTPHost, strconv.Itoa(s.SMTPPort))
	msg := BuildMail(s, m, to)

	dialer := &net.Dialer{Timeout: 15 * time.Second}
	var conn net.Conn
	var err error
	tlsCfg := &tls.Config{ServerName: s.SMTPHost, MinVersion: tls.VersionTLS12}
	if s.SMTPSec == "tls" {
		conn, err = netguard.DialTLS(ctx, dialer, addr, tlsCfg)
	} else {
		conn, err = netguard.DialContext(dialer)(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	// The end of ctx ends every read and write at once; the connection is closed on return.
	stop := context.AfterFunc(ctx, func() { _ = conn.SetDeadline(time.Now()) })
	defer stop()
	c, err := smtp.NewClient(conn, s.SMTPHost)
	if err != nil {
		conn.Close()
		return err
	}
	defer c.Close()
	if s.SMTPSec == "starttls" {
		if err := c.StartTLS(tlsCfg); err != nil {
			return fmt.Errorf("STARTTLS: %w", err)
		}
	}
	if s.SMTPUser != "" {
		if err := c.Auth(smtp.PlainAuth("", s.SMTPUser, s.SMTPPass, s.SMTPHost)); err != nil {
			return fmt.Errorf("Anmeldung: %w", err)
		}
	}
	if err := c.Mail(s.MailFrom); err != nil {
		return err
	}
	var refused []string
	var answers []error
	for _, t := range to {
		if err := c.Rcpt(t); err != nil {
			var answer *textproto.Error
			if !errors.As(err, &answer) {
				return err // no answer: the connection is gone
			}
			refused, answers = append(refused, t), append(answers, err)
		}
	}
	if len(refused) == len(to) {
		return fmt.Errorf("Kein Empfänger angenommen: %w", errors.Join(answers...))
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	// The server has taken the mail: how the connection ends says nothing about it any more.
	_ = c.Quit()
	if len(refused) > 0 {
		return &Rejected{To: refused, Err: errors.Join(answers...)}
	}
	return nil
}

// mimeHeader encodes a header value that is not plain ASCII as RFC 2047 encoded words (at most 75
// characters each), separated by blanks.
func mimeHeader(s string) string { return mime.BEncoding.Encode("utf-8", s) }

// messageID identifies a mail. It is made from the message, so sending the same one again (after
// an error that left open whether it arrived) keeps the ID and mail programs show it once.
func messageID(s Settings, m Message, to []string) string {
	t := m.Time
	if t.IsZero() {
		t = time.Now()
	}
	sum := sha256.Sum256([]byte(strings.Join([]string{strconv.FormatInt(t.UnixNano(), 10), m.Host, m.Source, m.Title, m.Body, strings.Join(to, ",")}, "\x00")))
	domain := "pk95monitoring.invalid"
	if ValidAddress(s.MailFrom) {
		domain = s.MailFrom[strings.LastIndex(s.MailFrom, "@")+1:]
	}
	return "<" + hex.EncodeToString(sum[:16]) + "@" + domain + ">"
}

// hookRedirect follows a redirect only when the message arrives there and the token stays with its
// server; otherwise the answer itself is judged.
func hookRedirect(req *http.Request, via []*http.Request) error {
	if httpx.KeepsPost(req, via) {
		return nil
	}
	return http.ErrUseLastResponse
}

func sendHook(ctx context.Context, s Settings, m Message) error {
	if s.HookURL == "" {
		return errors.New("keine URL")
	}
	var req *http.Request
	var err error
	prio := map[string]string{"info": "3", "warning": "4", "critical": "5"}[m.Severity]
	switch s.HookKind {
	case "ntfy":
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, strings.NewReader(hookText(m)))
		if err == nil {
			req.Header.Set("Title", mimeHeader("PK95 Monitoring: "+m.Title))
			req.Header.Set("Priority", prio)
			req.Header.Set("Tags", map[string]string{"ok": "white_check_mark", "warning": "warning", "error": "x"}[m.Details.StatusOf(m.Severity)])
			if m.URL != "" {
				req.Header.Set("Click", m.URL+linkPath(m))
			}
			if s.HookToken != "" {
				req.Header.Set("Authorization", "Bearer "+s.HookToken)
			}
		}
	case "gotify":
		body, _ := json.Marshal(map[string]any{"title": "PK95 Monitoring: " + m.Title, "message": hookText(m), "priority": map[string]int{"info": 2, "warning": 5, "critical": 8}[m.Severity]})
		// The application token goes in Gotify's header, not into the URL (proxy and
		// server logs record URLs).
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, bytes.NewReader(body))
		if err == nil {
			req.Header.Set("Content-Type", "application/json")
			if s.HookToken != "" {
				req.Header.Set("X-Gotify-Key", s.HookToken)
			}
		}
	default:
		body, _ := json.Marshal(map[string]any{"source": "pk95monitoring", "severity": m.Severity, "status": m.Details.StatusOf(m.Severity),
			"title": m.Title, "body": m.Body, "details": m.Details, "host": m.Host, "ts": time.Now().Unix()})
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, s.HookURL, bytes.NewReader(body))
		if err == nil {
			req.Header.Set("Content-Type", "application/json")
			if s.HookToken != "" {
				req.Header.Set("Authorization", "Bearer "+s.HookToken)
			}
		}
	}
	if err != nil {
		return err
	}
	hc := &http.Client{Timeout: hookTimeout, Transport: netguard.Transport(), CheckRedirect: hookRedirect}
	resp, err := hc.Do(req)
	if err != nil {
		// The URL may contain a token (Gotify): never pass it on in the error.
		var ue *url.Error
		if errors.As(err, &ue) {
			err = ue.Err
		}
		return fmt.Errorf("%s nicht erreichbar: %w", req.URL.Host, err)
	}
	defer resp.Body.Close()
	if to, err := resp.Location(); err == nil && resp.StatusCode >= 300 && resp.StatusCode < 400 {
		return &httpx.RedirectError{Target: to.Scheme + "://" + to.Host, Code: resp.StatusCode}
	}
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	return nil
}

// hookText is the push message: the text version without the title (it is the push title).
func hookText(m Message) string {
	t := Text(m)
	if i := strings.Index(t, "\n"); i >= 0 {
		t = t[i+1:]
	}
	if len(t) > 3500 {
		t = strings.ToValidUTF8(t[:3500], "") + "\n…" // the cut may be within a character
	}
	return strings.TrimSpace(t)
}

// BuildMail renders the complete MIME message:
//
//	multipart/mixed
//	├─ multipart/related
//	│  ├─ multipart/alternative (text/plain, text/html)
//	│  └─ inline images (Content-ID)
//	└─ attachments
func BuildMail(s Settings, m Message, to []string) []byte {
	if !s.MailLinks {
		m.URL = "" // recipients cannot open the appliance: no button, no link
	}
	var inline, files []Attachment
	for _, a := range m.Attachments {
		if a.ContentID != "" {
			inline = append(inline, a)
		} else {
			files = append(files, a)
		}
	}
	id := fmt.Sprint(time.Now().UnixNano())
	bMixed, bRel, bAlt := "pk95-mix-"+id, "pk95-rel-"+id, "pk95-alt-"+id
	var b bytes.Buffer
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=%q\r\n\r\n",
		s.MailFrom, strings.Join(to, ", "), strings.ReplaceAll(mimeHeader(Subject(m)), "?= =?", "?=\r\n =?"), time.Now().Format(time.RFC1123Z), messageID(s, m, to), bMixed)
	fmt.Fprintf(&b, "--%s\r\nContent-Type: multipart/related; boundary=%q\r\n\r\n", bMixed, bRel)
	fmt.Fprintf(&b, "--%s\r\nContent-Type: multipart/alternative; boundary=%q\r\n\r\n", bRel, bAlt)
	for _, part := range []struct{ ctype, body string }{{"text/plain", Text(m)}, {"text/html", HTML(m)}} {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n", bAlt, part.ctype)
		writeB64(&b, []byte(part.body))
	}
	fmt.Fprintf(&b, "--%s--\r\n", bAlt)
	for _, a := range inline {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; name=%q\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <%s>\r\nContent-Disposition: inline; filename=%q\r\n\r\n",
			bRel, a.ContentType, a.Name, a.ContentID, a.Name)
		writeB64(&b, a.Data)
	}
	fmt.Fprintf(&b, "--%s--\r\n", bRel)
	for _, a := range files {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; name=%q\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=%q\r\n\r\n",
			bMixed, a.ContentType, a.Name, a.Name)
		writeB64(&b, a.Data)
	}
	fmt.Fprintf(&b, "--%s--\r\n", bMixed)
	return b.Bytes()
}

func writeB64(b *bytes.Buffer, data []byte) {
	enc := base64.StdEncoding.EncodeToString(data)
	for len(enc) > 76 {
		b.WriteString(enc[:76] + "\r\n")
		enc = enc[76:]
	}
	b.WriteString(enc + "\r\n")
}
