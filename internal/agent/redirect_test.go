package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakeredirect"
	"pk95monitoring/internal/model"
)

func redirected(t *testing.T, from, token string, tr *http.Transport) *Client {
	t.Helper()
	c, err := NewClient(from, token, "", true)
	if err != nil {
		t.Fatal(err)
	}
	c.http.Transport, c.dl.Transport = tr, tr
	return c
}

// The enrolment key and the previous token go only to the configured server.
func TestRegisterRedirect(t *testing.T) {
	fakeredirect.Run(t, `{"token":"new","device_id":"d1"}`, func(from string, tr *http.Transport) error {
		reg, err := redirected(t, from, "", tr).register(context.Background(), "enrol-key", "", "", "old-token")
		if err == nil && reg.Token != "new" {
			t.Errorf("registered %+v", reg)
		}
		if err != nil && (strings.Contains(err.Error(), "enrol-key") || strings.Contains(err.Error(), "old-token")) {
			t.Errorf("secret in %v", err)
		}
		return err
	}, func(t *testing.T, r fakeredirect.Request) {
		if !strings.Contains(r.Body, "enrol-key") || !strings.Contains(r.Body, "old-token") {
			t.Errorf("body %q", r.Body)
		}
	})
}

// So do the reports with the device token, and only this server sets the configuration.
func TestReportRedirect(t *testing.T) {
	fakeredirect.Run(t, `{"interval":77}`, func(from string, tr *http.Transport) error {
		reply, err := redirected(t, from, "device-token", tr).Report(context.Background(), model.AgentReport{Time: 4711})
		if (err == nil) != (reply.Interval == 77) {
			t.Errorf("%+v %v", reply, err)
		}
		if IsPermanent(err) {
			t.Errorf("the report would be discarded: %v", err)
		}
		return err
	}, func(t *testing.T, r fakeredirect.Request) {
		if r.Auth != "Bearer device-token" || !strings.Contains(r.Body, "4711") {
			t.Errorf("%+v", r)
		}
	})
}

// An agent that reaches its moved server only through a redirect from the old address cannot fetch
// the version that refuses this redirect: its download has refused it all along. Should the version
// arrive in another way, the trial brings the old one back.
func TestMovedServer(t *testing.T) {
	downloads := 0
	h := updated(t) // before useKey: this update is not signed
	offer := signedUpdate(t, useKey(t), "9.9.9", "new")
	moved, _ := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			downloads++
			_, _ = io.WriteString(w, "new")
			return
		}
		_ = json.NewEncoder(w).Encode(model.AgentReply{Interval: 60, Update: &offer})
	})
	old, fp := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, moved.URL+r.URL.Path, http.StatusPermanentRedirect)
	})
	agent := func(exe string, log *slog.Logger) *Agent {
		c, err := NewClient(old.URL, "tok", fp, false)
		if err != nil {
			t.Fatal(err)
		}
		return &Agent{Client: c, Collector: &seqReporter{}, Log: log,
			Updater: &Updater{Client: c, Exe: exe, Version: "1.0.0", Log: quietLog(), Check: func(string, string) error { return nil }}}
	}

	exe := writeExe(t, "old")
	before := agent(exe, quietLog())
	before.Client.http.CheckRedirect = nil // as in the versions before
	if _, err := before.Cycle(context.Background()); err != nil || readFile(t, exe) != "old" || downloads != 0 {
		t.Errorf("updated: %v, %q, %d downloads", err, readFile(t, exe), downloads)
	}
	if f := before.Updater.failure; f == nil || !strings.Contains(f.Error, "Weiterleitung") {
		t.Errorf("failure %+v", f)
	}

	back := make(chan string, 1)
	var log bytes.Buffer
	a := agent(h.exe, slog.New(slog.NewTextHandler(&log, nil)))
	a.Trial = beginTrial(h.cfg, h.exe, quietLog(), 200*time.Millisecond, func(exe string) { back <- exe })
	if _, err := a.Cycle(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(log.String(), "leitet weiter auf "+moved.URL+" ") {
		t.Errorf("log %s", log.String())
	}
	select {
	case <-back:
		if readFile(t, h.exe) != "old" {
			t.Errorf("binary %q", readFile(t, h.exe))
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the new version stays although no report arrives")
	}
}
