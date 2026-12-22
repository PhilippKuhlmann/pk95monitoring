package core

import (
	"context"
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

// Events are shown to every signed-in user: a secret in the query of the address stays out.
func TestCentralErrorHidesURL(t *testing.T) {
	e := newEnv(t, Options{})
	err := e.c.postSummary(context.Background(), CentralSettings{URL: "http://127.0.0.1:1/push?key=geheim"})
	if err == nil || strings.Contains(err.Error(), "geheim") || !strings.HasPrefix(err.Error(), "Zentrale nicht erreichbar: ") {
		t.Fatalf("not reachable: %v", err)
	}
	err = e.c.postSummary(context.Background(), CentralSettings{URL: "http://x/%zz?key=geheim"})
	if err == nil || strings.Contains(err.Error(), "geheim") {
		t.Fatalf("invalid: %v", err)
	}
	if got := redactedURL("https://u:geheim@zentrale.example/push?key=geheim"); strings.Contains(got, "geheim") || !strings.Contains(got, "zentrale.example/push") {
		t.Fatalf("redacted %q", got)
	}
}

// The template for a web site must not build its service on a device that is switched off.
func TestWebsiteTemplateSkipsDisabled(t *testing.T) {
	e := newEnv(t, Options{})
	d, errs, err := e.c.SaveDevice(model.Device{Name: "Alt", Type: model.TypeNet,
		Checks: []model.NetCheck{{Type: model.NetHTTP, Name: "Startseite", Target: "https://muster.example/"}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	page, errs, err := e.c.SaveStatusPage(StatusPage{Name: "Kunde"})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	p, _, errs, err := e.c.ApplyStatusTemplate(page.ID, TplWebsite, "muster.example")
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	id := p.Components[0].Devices[0]
	if got, err := e.c.Device(id); err != nil || id == d.ID || !got.Enabled {
		t.Fatalf("service uses %+v: %v", got, err)
	}
}
