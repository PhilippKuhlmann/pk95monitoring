package notify

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"
)

// fakeSMTP is a mail server on loopback without TLS. It refuses recipients that begin with "bad",
// says nothing at all with silent, and with drop hangs up right after it has taken a mail.
type fakeSMTP struct {
	silent, drop bool
	accepted     chan struct{} // told about every connection, if set
	addr         *net.TCPAddr
	mails        atomic.Int32
}

func (f *fakeSMTP) start(t *testing.T) Settings {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go f.serve(c)
		}
	}()
	f.addr = l.Addr().(*net.TCPAddr)
	return Settings{MailEnabled: true, SMTPHost: "127.0.0.1", SMTPPort: f.addr.Port, SMTPSec: "none", MailFrom: "mon@example.org", MailTo: "it@example.org"}
}

func (f *fakeSMTP) serve(c net.Conn) {
	defer c.Close()
	r := bufio.NewReader(c)
	if f.accepted != nil {
		f.accepted <- struct{}{}
	}
	if f.silent {
		_, _ = r.ReadString('\n') // until the client gives up
		return
	}
	fmt.Fprint(c, "220 fake\r\n")
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		switch {
		case strings.HasPrefix(line, "RCPT TO:<bad"):
			fmt.Fprint(c, "550 no such user\r\n")
		case strings.HasPrefix(line, "DATA"):
			fmt.Fprint(c, "354 go on\r\n")
			for line != ".\r\n" {
				if line, err = r.ReadString('\n'); err != nil {
					return
				}
			}
			f.mails.Add(1)
			fmt.Fprint(c, "250 queued\r\n")
			if f.drop {
				return
			}
		default:
			fmt.Fprint(c, "250 ok\r\n")
		}
	}
}

// A mail server that takes the connection and says nothing must not keep the webhook waiting.
func TestSendHangingMail(t *testing.T) {
	f := &fakeSMTP{silent: true, accepted: make(chan struct{}, 1)}
	s := f.start(t)
	hooked := make(chan struct{}, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hooked <- struct{}{} }))
	t.Cleanup(srv.Close)
	s.HookEnabled, s.HookKind, s.HookURL = true, "json", srv.URL
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- Send(ctx, s, Message{Title: "x"}) }()
	select {
	case <-hooked: // while the mail still hangs
	case <-time.After(10 * time.Second):
		t.Fatal("the webhook waits for the mail server")
	}
	<-f.accepted
	time.Sleep(50 * time.Millisecond) // the client is past the dial and waits for the greeting
	cancel()
	select {
	case err := <-done:
		// the webhook may still have been reading its answer: only the mail is certain
		if ce := ChannelErrors(err); len(ce) == 0 || ce[0].Channel != ChannelMail || !errors.Is(ce[0], context.Canceled) {
			t.Fatalf("errors %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the mail does not end with its context")
	}
}

// Once the server has taken the mail, the end of the connection is no failed delivery.
func TestSendMailDroppedAfterData(t *testing.T) {
	f := &fakeSMTP{drop: true}
	s := f.start(t)
	if err := SendMail(context.Background(), s, Message{Title: "x"}, []string{"it@example.org"}); err != nil || f.mails.Load() != 1 {
		t.Fatalf("mails %d, error %v", f.mails.Load(), err)
	}
}

func TestSendMailRejected(t *testing.T) {
	f := &fakeSMTP{}
	s := f.start(t)
	err := SendMail(context.Background(), s, Message{Title: "x"}, []string{"bad1@example.org", "it@example.org", "bad2@example.org"})
	var r *Rejected
	if !errors.As(err, &r) || strings.Join(r.To, ",") != "bad1@example.org,bad2@example.org" || f.mails.Load() != 1 {
		t.Fatalf("mails %d, error %v", f.mails.Load(), err)
	}
	if !strings.Contains(err.Error(), "abgelehnt: bad1@example.org, bad2@example.org") || !strings.Contains(r.Unwrap().Error(), "no such user") || strings.Contains(err.Error(), "\n") {
		t.Fatalf("text %q", err)
	}
	// nobody left: not delivered
	err = SendMail(context.Background(), s, Message{Title: "x"}, []string{"bad1@example.org"})
	if err == nil || errors.As(err, &r) || f.mails.Load() != 1 {
		t.Fatalf("all refused: mails %d, error %v", f.mails.Load(), err)
	}
	// the channel error leads to it
	s.MailTo = "it@example.org, bad@example.org"
	if err := Send(context.Background(), s, Message{Title: "x"}); !errors.As(err, &r) || len(ChannelErrors(err)) != 1 {
		t.Fatalf("send: %v", err)
	}
}

func TestMailHeaders(t *testing.T) {
	title := "Kritisch: Außenstelle Köln – " + strings.Repeat("Überwachungsgerät ", 12) + "Ende"
	m := Message{Severity: "critical", Title: title, Time: time.Unix(1_800_000_000, 0)}
	build := func(m Message, to string) (*mail.Message, string) {
		raw := string(BuildMail(Settings{MailFrom: "mon@example.org"}, m, []string{to}))
		msg, err := mail.ReadMessage(strings.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		return msg, raw
	}
	msg, raw := build(m, "it@example.org")
	words := regexp.MustCompile(`=\?utf-8\?[bB]\?[^?]*\?=`).FindAllString(raw, -1)
	for _, w := range words {
		if len(w) > 75 {
			t.Errorf("encoded word of %d characters", len(w))
		}
	}
	head, _, _ := strings.Cut(raw, "\r\n\r\n")
	for _, l := range strings.Split(head, "\r\n") {
		if len(l) > 100 {
			t.Errorf("header line of %d characters: %s", len(l), l)
		}
	}
	if got, err := new(mime.WordDecoder).DecodeHeader(msg.Header.Get("Subject")); err != nil || got != Subject(m) || len(words) < 2 {
		t.Errorf("subject %q (%d words): %v", got, len(words), err)
	}

	id := msg.Header.Get("Message-ID")
	if !regexp.MustCompile(`^<[0-9a-f]{32}@example\.org>$`).MatchString(id) {
		t.Fatalf("message id %q", id)
	}
	if again, _ := build(m, "it@example.org"); again.Header.Get("Message-ID") != id {
		t.Error("the same mail sent again has another ID")
	}
	if other, _ := build(m, "chef@example.org"); other.Header.Get("Message-ID") == id {
		t.Error("another mail has the same ID")
	}
}

func TestHookTextCut(t *testing.T) {
	for i := range 4 { // the cut falls on every byte of a character
		got := hookText(Message{Title: "t", Body: strings.Repeat("a", i) + strings.Repeat("ü€", 2000)})
		if !utf8.ValidString(got) || !strings.HasSuffix(got, "\n…") || len(got) < 3400 {
			t.Errorf("offset %d: valid %v, %d bytes", i, utf8.ValidString(got), len(got))
		}
	}
}

func TestValidAddress(t *testing.T) {
	for a, want := range map[string]bool{
		"mon@example.org": true, "root@localhost": true, "a+b@müller.example": true,
		"": false, "mon": false, "@example.org": false, "mon@": false, "Mon <mon@example.org>": false, "a@b.de,c@d.de": false,
		"a@b.de; c@d.de": false, "a b@c.de": false, "a@b.de\r\nBcc: x@y.de": false, strings.Repeat("a", 250) + "@b.de": false,
	} {
		if ValidAddress(a) != want {
			t.Errorf("ValidAddress(%q) = %v", a, !want)
		}
	}
}

// The text has arrived when a picture fails: an error would send it once more.
func TestTelegramPictureFails(t *testing.T) {
	var sent []string
	fakeTelegram(t, func(method string, _ *http.Request) string {
		sent = append(sent, method)
		return `{"ok":` + strconv.FormatBool(method == "sendMessage") + `,"description":"PHOTO_INVALID","result":{}}`
	})
	err := Send(context.Background(), Settings{TelegramEnabled: true, TelegramToken: testToken, TelegramChat: "4711", TelegramFiles: true},
		Message{Title: "x", Attachments: []Attachment{{Name: "a.png", ContentType: "image/png", ContentID: "a", Data: []byte("x")}}})
	if err != nil || strings.Join(sent, ",") != "sendMessage,sendPhoto" {
		t.Fatalf("%v: %v", sent, err)
	}
}
