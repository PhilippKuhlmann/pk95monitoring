package agent

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/release"
)

// signedUpdate builds an offer for payload as the release workflow signs it.
func signedUpdate(t *testing.T, key ed25519.PrivateKey, version, payload string) model.AgentUpdate {
	t.Helper()
	m, err := release.New(version, 1)
	if err != nil {
		t.Fatal(err)
	}
	m.Files[release.AgentFile(runtime.GOOS, runtime.GOARCH)] = release.File{SHA256: sha(payload), Size: int64(len(payload))}
	raw, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return model.AgentUpdate{Version: version, URL: "/agent/download/" + runtime.GOOS + "/" + runtime.GOARCH,
		SHA256: sha(payload), Manifest: string(raw), Signature: release.Sign(key, raw)}
}

func useKey(t *testing.T) ed25519.PrivateKey {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	old := release.Keys
	release.Keys = base64.StdEncoding.EncodeToString(pub)
	t.Cleanup(func() { release.Keys = old })
	return priv
}

// TestUpdateNeedsVendorSignature: what a server offers is installed only when the vendor signed
// exactly this version and this binary; anything else is not even downloaded.
func TestUpdateNeedsVendorSignature(t *testing.T) {
	key := useKey(t)
	_, foreign, _ := ed25519.GenerateKey(nil)
	good := signedUpdate(t, key, "1.1.0", "new")
	unsigned := good
	unsigned.Manifest, unsigned.Signature = "", ""
	otherBinary := good
	otherBinary.SHA256 = sha("other")
	relabelled := signedUpdate(t, key, "1.0.5", "new")
	relabelled.Version = "9.9.9"
	for name, tc := range map[string]struct {
		upd       model.AgentUpdate
		installed bool
	}{
		"signed":                       {good, true},
		"unsigned":                     {unsigned, false},
		"foreign key":                  {signedUpdate(t, foreign, "1.1.0", "new"), false},
		"other binary":                 {otherBinary, false},
		"old release as a new version": {relabelled, false},
		"older release":                {signedUpdate(t, key, "0.9.0", "new"), false},
	} {
		c, hits := updateServer(t, "new")
		exe := writeExe(t, "old")
		u := &Updater{Client: c, Exe: exe, Version: "1.0.0", Log: quietLog(), Check: func(string, string) error { return nil }}
		err := u.Apply(context.Background(), tc.upd)
		if errors.Is(err, ErrRestart) != tc.installed || (readFile(t, exe) == "new") != tc.installed || (hits.Load() > 0) != tc.installed {
			t.Errorf("%s: err=%v downloads=%d", name, err, hits.Load())
		}
	}
}

type trialHost struct {
	cfg, exe string
	restarts int
}

// updated is a host right after the update from 1.0.0 to 1.1.0; this process plays 1.1.0.
func updated(t *testing.T) *trialHost {
	t.Helper()
	old := Version
	Version = "1.1.0"
	t.Cleanup(func() { Version = old })
	c, _ := updateServer(t, "new")
	h := &trialHost{cfg: filepath.Join(t.TempDir(), "agent.json"), exe: writeExe(t, "old")}
	u := &Updater{Client: c, Exe: h.exe, Version: "1.0.0", Log: quietLog(), State: UpdateStatePath(h.cfg), Check: func(string, string) error { return nil }}
	if err := u.Apply(context.Background(), model.AgentUpdate{Version: "1.1.0",
		URL: "/agent/download/" + runtime.GOOS + "/" + runtime.GOARCH, SHA256: sha("new")}); !errors.Is(err, ErrRestart) {
		t.Fatal(err)
	}
	if readFile(t, h.exe) != "new" || readFile(t, h.exe+".old") != "old" {
		t.Fatal("old binary not kept")
	}
	return h
}

func (h *trialHost) start(limit time.Duration) *Trial {
	return beginTrial(h.cfg, h.exe, quietLog(), limit, func(string) { h.restarts++ })
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func TestTrialCrashingVersionGoesBack(t *testing.T) {
	h := updated(t)
	for i := range trialStarts {
		tr := h.start(time.Hour)
		if tr == nil || h.restarts != 0 {
			t.Fatalf("start %d: no trial", i+1)
		}
		tr.timer.Stop() // the process crashes
	}
	if h.start(time.Hour) != nil || h.restarts != 1 || readFile(t, h.exe) != "old" {
		t.Fatalf("not taken back: restarts=%d binary=%q", h.restarts, readFile(t, h.exe))
	}

	// The old version tells the server once and does not install that version again at once.
	Version = "1.0.0"
	if h.start(time.Hour) != nil || h.restarts != 1 {
		t.Fatal("the old version is on trial")
	}
	c, hits := updateServer(t, "new")
	u, err := NewUpdater(c, UpdateStatePath(h.cfg), quietLog())
	if err != nil {
		t.Fatal(err)
	}
	u.Exe, u.Check = h.exe, func(string, string) error { return nil }
	if f := u.failure; f == nil || f.Version != "1.1.0" || !f.RolledBack || !strings.Contains(f.Error, "3-mal") {
		t.Fatalf("failure for the server: %+v", f)
	}
	u.reported()
	if again, _ := NewUpdater(c, UpdateStatePath(h.cfg), quietLog()); again.failure != nil {
		t.Error("failure reported twice")
	}
	upd := model.AgentUpdate{Version: "1.1.0", URL: "/agent/download/" + runtime.GOOS + "/" + runtime.GOARCH, SHA256: sha("new")}
	if err := u.Apply(context.Background(), upd); err != nil || hits.Load() != 0 {
		t.Errorf("installed again at once: %v", err)
	}
	upd.Version = "1.1.1" // the corrected version
	if err := u.Apply(context.Background(), upd); !errors.Is(err, ErrRestart) {
		t.Errorf("next version refused: %v", err)
	}
}

func TestTrialSilentVersionGoesBack(t *testing.T) {
	h := updated(t)
	done := make(chan string, 1)
	beginTrial(h.cfg, h.exe, quietLog(), 20*time.Millisecond, func(exe string) { done <- exe })
	select {
	case exe := <-done:
		if exe != h.exe || readFile(t, h.exe) != "old" {
			t.Errorf("restarted %s with %q", exe, readFile(t, h.exe))
		}
	case <-time.After(10 * time.Second):
		t.Fatal("a version that never reports stays")
	}
}

func TestTrialEnds(t *testing.T) {
	h := updated(t)
	tr := h.start(time.Hour)
	tr.delivered() // the slow probes may still crash
	if !exists(h.exe+".old") || !exists(UpdateStatePath(h.cfg)) {
		t.Fatal("trial ended with the first report")
	}
	tr.now = func() time.Time { return time.Now().Add(trialSettle + time.Second) }
	tr.delivered()
	if exists(h.exe+".old") || exists(UpdateStatePath(h.cfg)) || readFile(t, h.exe) != "new" {
		t.Error("trial not ended")
	}
	tr.rollBack("late") // e.g. a timer that fired at the same time
	if h.restarts != 0 || readFile(t, h.exe) != "new" {
		t.Error("taken back after the trial")
	}
	if h.start(time.Hour) != nil {
		t.Error("trial again")
	}
}

// TestTrialInterrupted: power cuts before the new binary was in place and on the way back.
func TestTrialInterrupted(t *testing.T) {
	h := updated(t)
	Version = "1.0.0" // the old one still runs: nothing was replaced
	if h.start(time.Hour) != nil || h.restarts != 0 || exists(UpdateStatePath(h.cfg)) {
		t.Error("the note about an update that did not happen stays")
	}

	h = updated(t)
	st, _ := loadUpdateState(UpdateStatePath(h.cfg))
	st.Failed = "noted, but the binary is still the new one"
	if err := st.save(UpdateStatePath(h.cfg)); err != nil {
		t.Fatal(err)
	}
	if h.start(time.Hour) != nil || h.restarts != 1 || readFile(t, h.exe) != "old" {
		t.Error("way back not finished")
	}

	h = updated(t)
	os.Remove(h.exe + ".old") // nothing to go back to: the new one keeps running
	for range trialStarts + 1 {
		if tr := h.start(time.Hour); tr != nil {
			tr.timer.Stop()
		}
	}
	if h.restarts != 0 || readFile(t, h.exe) != "new" {
		t.Error("restarted without an old binary")
	}
}

// TestCycleReportsUpdateFailure: the server learns once why an update failed.
func TestCycleReportsUpdateFailure(t *testing.T) {
	useKey(t)
	fs := &fakeServer{reply: model.AgentReply{Interval: 60, Update: &model.AgentUpdate{Version: "9.9.9", URL: "/x", SHA256: sha("x")}}}
	srv, fp := tlsServer(t, fs.handler(t))
	c, _ := NewClient(srv.URL, "tok1", fp, false)
	a := &Agent{Client: c, Collector: &seqReporter{}, Log: quietLog(),
		Updater: &Updater{Client: c, Exe: writeExe(t, "old"), Version: "1.0.0", Log: quietLog()}}
	for range 3 {
		if _, err := a.Cycle(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	got := fs.take()
	if len(got) != 3 || got[0].UpdateFailed != nil || got[2].UpdateFailed != nil {
		t.Fatalf("reports: %+v", got)
	}
	if f := got[1].UpdateFailed; f == nil || f.Version != "9.9.9" || f.RolledBack || !strings.Contains(f.Error, "signiert") {
		t.Errorf("failure: %+v", f)
	}
}
