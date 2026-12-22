package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/kardianos/service"
)

func TestCheckServerURL(t *testing.T) {
	for _, tc := range []struct {
		in, want string
		ok       bool
	}{
		{"https://mon.example:8443/", "https://mon.example:8443", true},
		{" https://10.0.0.5:8443 ", "https://10.0.0.5:8443", true},
		{"http://mon.local", "http://mon.local", true},
		{"mon.example", "", false},
		{"ftp://mon", "", false},
		{"", "", false},
		{"https://", "", false},
	} {
		got, err := checkServerURL(tc.in)
		if (err == nil) != tc.ok || got != tc.want {
			t.Errorf("checkServerURL(%q) = %q, %v", tc.in, got, err)
		}
	}
}

func TestCheckDevice(t *testing.T) {
	for _, tc := range []struct {
		dev, node, wantDev, wantNode string
		ok                           bool
	}{
		{"", "", "", "", true},
		{" demo-pve ", " pve1 ", "demo-pve", "pve1", true},
		{"abc123", "", "abc123", "", true},
		{"", "pve1", "", "", false},
		{"a b", "", "", "", false},
		{"abc", "pve\n1", "", "", false},
		{strings.Repeat("a", 65), "", "", "", false},
	} {
		d, n, err := checkDevice(tc.dev, tc.node)
		if (err == nil) != tc.ok || d != tc.wantDev || n != tc.wantNode {
			t.Errorf("checkDevice(%q, %q) = %q, %q, %v", tc.dev, tc.node, d, n, err)
		}
	}
}

func TestSamePath(t *testing.T) {
	if !samePath("/usr/local/bin/../bin/pk95agent", "/usr/local/bin/pk95agent") {
		t.Error("cleaned paths differ")
	}
	if samePath("/tmp/pk95agent", "/usr/local/bin/pk95agent") {
		t.Error("different paths equal")
	}
}

func TestSystemdUnit(t *testing.T) {
	for _, want := range []string{"Restart=always", "RestartSec=10", "After=network-online.target", "{{range Arguments}}"} {
		if !strings.Contains(systemdUnit, want) {
			t.Errorf("unit lacks %q", want)
		}
	}
	s, err := newService(filepath.Join(t.TempDir(), "agent.json"), installPath())
	if err != nil || s == nil {
		t.Fatalf("newService: %v", err)
	}
}

func TestInstallPath(t *testing.T) {
	p := installPath()
	switch runtime.GOOS {
	case "windows":
		if !strings.HasSuffix(p, `PK95Agent\pk95agent.exe`) {
			t.Error(p)
		}
	default:
		if p != "/usr/local/bin/pk95agent" {
			t.Error(p)
		}
	}
}

// fakeService records the calls of an installation; err makes single calls fail once.
type fakeService struct {
	service.Service
	status service.Status // StatusUnknown = not installed
	calls  []string
	err    map[string]error
}

func (f *fakeService) call(name string, st service.Status) error {
	f.calls = append(f.calls, name)
	if err := f.err[name]; err != nil {
		delete(f.err, name)
		return err
	}
	f.status = st
	return nil
}
func (f *fakeService) Status() (service.Status, error) {
	if f.status == service.StatusUnknown {
		return f.status, service.ErrNotInstalled
	}
	return f.status, nil
}
func (f *fakeService) Start() error     { return f.call("start", service.StatusRunning) }
func (f *fakeService) Stop() error      { return f.call("stop", service.StatusStopped) }
func (f *fakeService) Install() error   { return f.call("install", service.StatusStopped) }
func (f *fakeService) Uninstall() error { return f.call("uninstall", service.StatusUnknown) }

// TestReplaceServiceRestoresOldOne: a failed installation leaves the service that ran before
// running.
func TestReplaceServiceRestoresOldOne(t *testing.T) {
	boom := errors.New("boom")
	for _, tc := range []struct {
		name    string
		before  service.Status
		prepare error
		err     map[string]error
		fails   bool
		after   service.Status
		calls   string
	}{
		{"first installation", service.StatusUnknown, nil, nil, false, service.StatusRunning, "install start"},
		{"re-installation", service.StatusRunning, nil, nil, false, service.StatusRunning, "stop uninstall install start"},
		{"config or binary fails", service.StatusRunning, boom, nil, true, service.StatusRunning, "stop start"},
		{"install fails", service.StatusRunning, nil, map[string]error{"install": boom}, true, service.StatusRunning, "stop uninstall install install start"},
		{"was stopped before", service.StatusStopped, boom, nil, true, service.StatusStopped, "stop"},
		{"first installation fails", service.StatusUnknown, boom, nil, true, service.StatusUnknown, ""},
	} {
		f := &fakeService{status: tc.before, err: tc.err}
		err := replaceService(f, func() error { return tc.prepare })
		if (err != nil) != tc.fails || tc.fails && !errors.Is(err, boom) {
			t.Errorf("%s: err %v", tc.name, err)
		}
		if f.status != tc.after || strings.Join(f.calls, " ") != tc.calls {
			t.Errorf("%s: status %v, calls %v, want %v, %s", tc.name, f.status, f.calls, tc.after, tc.calls)
		}
	}
}

func TestRemoveConfig(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "pk95agent")
	cfg := filepath.Join(dir, "agent.json")
	os.MkdirAll(dir, 0o700)
	os.WriteFile(cfg, []byte("{}"), 0o600)
	os.WriteFile(filepath.Join(dir, "buffer.jsonl"), []byte("{}\n"), 0o600)
	if !removeConfig(cfg) {
		t.Fatal("nothing removed")
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Error("empty config directory left")
	}
}

// TestVersionCommand builds the binary with a version stamp; the self-update check relies on
// "pk95agent version" printing it.
func TestVersionCommand(t *testing.T) {
	if testing.Short() {
		t.Skip("builds the binary")
	}
	exe := filepath.Join(t.TempDir(), "pk95agent")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	build := exec.Command("go", "build", "-ldflags", "-X main.version=1.2.3-test", "-o", exe, ".")
	build.Env = append(os.Environ(), "CGO_ENABLED=0")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build: %v\n%s", err, out)
	}
	out, err := exec.Command(exe, "version").CombinedOutput()
	if err != nil || !strings.Contains(string(out), "pk95agent 1.2.3-test "+runtime.GOOS+"/"+runtime.GOARCH) {
		t.Fatalf("version: %q %v", out, err)
	}
	out, err = exec.Command(exe, "bogus").CombinedOutput()
	if err == nil || !strings.Contains(string(out), "Aufruf: pk95agent") {
		t.Errorf("unknown command: %q %v", out, err)
	}
}
