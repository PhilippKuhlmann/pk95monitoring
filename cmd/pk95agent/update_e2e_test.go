package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/agent"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/release"
)

// buildAgent builds a real agent; broken makes it crash as soon as it runs as a service, while
// "pk95agent version" still works.
func buildAgent(t *testing.T, version, key string, broken bool) string {
	t.Helper()
	out := filepath.Join(t.TempDir(), "pk95agent")
	args := []string{"build", "-ldflags", "-X main.version=" + version + " -X pk95monitoring/internal/release.Keys=" + key, "-o", out}
	if broken {
		src, err := filepath.Abs("../../internal/agent/agent.go")
		if err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(src)
		if err != nil {
			t.Fatal(err)
		}
		const run = "func (a *Agent) Run(ctx context.Context) error {\n"
		if !strings.Contains(string(b), run) {
			t.Fatal("agent.Run not found")
		}
		dir := t.TempDir()
		changed, overlay := filepath.Join(dir, "agent.go"), filepath.Join(dir, "overlay.json")
		if err := os.WriteFile(changed, []byte(strings.Replace(string(b), run, run+"\tpanic(\"broken version\")\n", 1)), 0o600); err != nil {
			t.Fatal(err)
		}
		o, _ := json.Marshal(map[string]any{"Replace": map[string]string{src: changed}})
		if err := os.WriteFile(overlay, o, 0o600); err != nil {
			t.Fatal(err)
		}
		args = append(args, "-overlay", overlay)
	}
	cmd := exec.Command("go", append(args, ".")...)
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0")
	if b, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build: %v\n%s", err, b)
	}
	return out
}

// TestUpdateWithRealBinaries plays the service manager for real agent processes: a good signed
// version takes over, a signed one that crashes is replaced by the old one again.
func TestUpdateWithRealBinaries(t *testing.T) {
	if testing.Short() || runtime.GOOS == "windows" {
		t.Skip("builds agents and restarts processes")
	}
	pub, priv, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	key := base64.StdEncoding.EncodeToString(pub)
	oldBin := buildAgent(t, "1.0.0", key, false)
	for _, tc := range []struct {
		name   string
		broken bool
		want   string // the version that runs in the end
	}{{"good version", false, "1.1.0"}, {"crashing version", true, "1.0.0"}} {
		t.Run(tc.name, func(t *testing.T) {
			payload, err := os.ReadFile(buildAgent(t, "1.1.0", key, tc.broken))
			if err != nil {
				t.Fatal(err)
			}
			sum := sha256.Sum256(payload)
			m, _ := release.New("1.1.0", 1)
			m.Files[release.AgentFile(runtime.GOOS, runtime.GOARCH)] = release.File{SHA256: hex.EncodeToString(sum[:]), Size: int64(len(payload))}
			raw, _ := json.Marshal(m)
			upd := &model.AgentUpdate{Version: "1.1.0", URL: "/bin", SHA256: hex.EncodeToString(sum[:]), Manifest: string(raw), Signature: release.Sign(priv, raw)}

			reports := make(chan model.AgentReport, 100)
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/bin" {
					w.Write(payload)
					return
				}
				var rep model.AgentReport
				if err := json.NewDecoder(r.Body).Decode(&rep); err != nil {
					t.Errorf("report: %v", err)
				}
				reports <- rep
				reply := model.AgentReply{Interval: 60}
				if rep.Version == "1.0.0" {
					reply.Update = upd
				}
				json.NewEncoder(w).Encode(reply)
			}))
			defer srv.Close()

			dir := t.TempDir()
			if r, err := filepath.EvalSymlinks(dir); err == nil {
				dir = r
			}
			exe, cfg := filepath.Join(dir, "pk95agent"), filepath.Join(dir, "etc", "agent.json")
			b, err := os.ReadFile(oldBin)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(exe, b, 0o755); err != nil {
				t.Fatal(err)
			}
			fp := sha256.Sum256(srv.Certificate().Raw)
			if err := agent.Save(cfg, agent.Config{Server: srv.URL, Token: "tok", Fingerprint: hex.EncodeToString(fp[:])}); err != nil {
				t.Fatal(err)
			}

			stop, stopped := make(chan struct{}), make(chan struct{})
			starts := 0
			go func() { // systemd with Restart=always
				defer close(stopped)
				for {
					cmd := exec.Command(exe, "run", "--config", cfg)
					if err := cmd.Start(); err != nil {
						t.Errorf("start: %v", err)
						return
					}
					starts++
					ended := make(chan struct{})
					go func() { cmd.Wait(); close(ended) }()
					select {
					case <-stop:
						cmd.Process.Kill()
						<-ended
						return
					case <-ended:
					}
				}
			}()
			defer func() { <-stopped }()
			defer close(stop)

			next := func() model.AgentReport {
				select {
				case r := <-reports:
					return r
				case <-time.After(90 * time.Second):
					t.Fatal("no report")
					return model.AgentReport{}
				}
			}
			if r := next(); r.Version != "1.0.0" || r.UpdateFailed != nil {
				t.Fatalf("first report: %s %+v", r.Version, r.UpdateFailed)
			}
			r := next()
			if r.Version != tc.want {
				t.Fatalf("runs %s, want %s", r.Version, tc.want)
			}
			if f := r.UpdateFailed; tc.broken != (f != nil) || f != nil && (!f.RolledBack || f.Version != "1.1.0") {
				t.Errorf("failure: %+v", f)
			}
			out, err := exec.Command(exe, "version").Output()
			if err != nil || !strings.HasPrefix(string(out), "pk95agent "+tc.want+" ") {
				t.Errorf("installed: %q %v", out, err)
			}
		})
	}
}
