package notify

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSendChannelErrors(t *testing.T) {
	s := Settings{MailEnabled: true, HookEnabled: true, HookKind: "gotify", HookURL: "http://127.0.0.1:1/message", HookToken: "geheim"}
	err := Send(context.Background(), s, Message{Severity: "info", Title: "x"})
	ce := ChannelErrors(err)
	if len(ce) != 2 || ce[0].Channel != ChannelMail || ce[1].Channel != ChannelHook {
		t.Fatalf("errors %v", err)
	}
	if strings.Contains(err.Error(), "geheim") || !strings.Contains(err.Error(), "Webhook: 127.0.0.1:1 nicht erreichbar") {
		t.Fatalf("error text %q", err)
	}
	if ChannelErrors(nil) != nil {
		t.Fatal("errors without an error")
	}
}

// The Gotify token travels in a header, never in the URL.
func TestGotifyTokenInHeader(t *testing.T) {
	var gotKey, gotQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotKey, gotQuery = r.Header.Get("X-Gotify-Key"), r.URL.RawQuery
	}))
	t.Cleanup(srv.Close)
	s := Settings{HookEnabled: true, HookKind: "gotify", HookURL: srv.URL + "/message", HookToken: "a&b=c"}
	if err := Send(context.Background(), s, Message{Severity: "warning", Title: "x"}); err != nil {
		t.Fatal(err)
	}
	if gotKey != "a&b=c" || gotQuery != "" {
		t.Errorf("key %q query %q", gotKey, gotQuery)
	}
}
