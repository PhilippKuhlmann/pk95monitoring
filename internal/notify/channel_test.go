package notify

import (
	"context"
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
