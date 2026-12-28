package aiaddon

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"pk95monitoring/internal/aiproto"
	"pk95monitoring/internal/api"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/fake/fakehetzner"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// TestServerWithoutAI keeps the promise of the documentation: the program of the monitoring holds no
// code that could reach an AI.
func TestServerWithoutAI(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "pk95monitoring").Output()
	if err != nil {
		t.Skipf("go list: %v", err)
	}
	if !strings.Contains(string(out), "pk95monitoring/internal/aiproto\n") {
		t.Fatal("the list of packages looks wrong")
	}
	for _, p := range strings.Fields(string(out)) {
		if p == "pk95monitoring/internal/aiaddon" {
			t.Error("the monitoring imports the AI add-on")
		}
	}
	if found, err := exec.Command("grep", "-rlE", "--include=*.go", "--exclude=*_test.go", `inference\.hetzner|HETZNER_KEY`, filepath.Join("..", "..", "internal"), filepath.Join("..", "..", "main.go")).Output(); err == nil {
		for _, f := range strings.Fields(string(found)) {
			if !strings.Contains(f, "internal/aiaddon/") {
				t.Errorf("%s knows the AI", f)
			}
		}
	}
}

func testAI(t *testing.T) (*fakehetzner.Server, *Hetzner) {
	t.Helper()
	srv := fakehetzner.New()
	srv.Delay = 0
	t.Cleanup(srv.Close)
	h := NewHetzner(srv.URL(), fakehetzner.Key)
	h.sleep = func(context.Context, time.Duration) {}
	return srv, h
}

var job = aiproto.Job{ID: 7, Model: "zai-org/GLM-5.3-Flash", MaxTokens: 4000, Messages: []aiproto.Message{{Role: "system", Content: "Hilf."}, {Role: "user", Content: "Hallo <GERAET_1> & Umlaute äöü"}}}

func TestModels(t *testing.T) {
	_, h := testAI(t)
	list, err := h.Models(context.Background())
	if err != nil || len(list) != 4 {
		t.Fatalf("%+v %v", list, err)
	}
	for _, m := range list {
		if m.ID == "" || m.Name == "" || m.Input <= 0 || m.Output <= 0 || m.Cached >= m.Input || m.AsOf == "" {
			t.Errorf("model %+v", m)
		}
	}
	if list[0].ID != aiproto.DefaultModel || list[3].ID != "Qwen/Qwen4-35B-A3B-FP8" {
		t.Errorf("order %+v", list)
	}
	h.Key = "wrong"
	if _, err := h.Models(context.Background()); err == nil || !strings.Contains(err.Error(), "Schlüssel") {
		t.Errorf("wrong key: %v", err)
	}
}

func TestAsk(t *testing.T) {
	srv, h := testAI(t)
	ctx := context.Background()
	r := h.Ask(ctx, job)
	if r.ID != 7 || r.Error != "" || r.Text == "" || r.Usage.Input == 0 || r.Usage.Output <= r.Usage.Reasoning || r.Usage.Reasoning == 0 || r.Usage.Cached != 0 || r.Response == "" {
		t.Fatalf("answer: %+v", r)
	}
	if b := srv.Bodies(); len(b) != 1 || b[0] != r.Request || !strings.Contains(b[0], `"max_tokens":4000`) || !strings.Contains(b[0], `"reasoning_effort":"low"`) || strings.Contains(b[0], fakehetzner.Key) {
		t.Errorf("sent %q, reported %q", b, r.Request)
	}
	if r = h.Ask(ctx, job); r.Usage.Cached == 0 || r.Usage.Cached > r.Usage.Input {
		t.Errorf("cached tokens: %+v", r.Usage)
	}

	for name, c := range map[string]struct {
		f       []fakehetzner.Failure
		part    string
		unknown bool
		calls   int
	}{
		"rate limit once":  {[]fakehetzner.Failure{{Status: 429, Body: "ResourceExhausted - rate limit exceeded", RetryAfter: "1"}}, "", false, 2},
		"rate limit twice": {[]fakehetzner.Failure{{Status: 429, Body: "rate limit exceeded"}, {Status: 429, Body: "rate limit exceeded"}}, "später", false, 2},
		"rate limit long":  {[]fakehetzner.Failure{{Status: 429, Body: "rate limit exceeded", RetryAfter: "600"}}, "später", false, 1},
		"limit of the key": {[]fakehetzner.Failure{{Status: 429, Body: "ResourceExhausted - token limit exceeded"}}, "Verbrauchslimit", false, 1},
		"refused":          {[]fakehetzner.Failure{{Status: 400, Body: `{"error":{"message":"max_tokens is too large"}}`}}, "max_tokens is too large", false, 1},
		"key":              {[]fakehetzner.Failure{{Status: 401, Body: "unauthorized"}}, "Schlüssel", false, 1},
		"broken server":    {[]fakehetzner.Failure{{Status: 500, Body: "oops"}}, "HTTP 500", true, 1},
		"too slow":         {[]fakehetzner.Failure{{Status: 504, Body: ""}}, "nicht rechtzeitig", true, 1},
		"cut off":          {[]fakehetzner.Failure{{Drop: true}}, "nicht geantwortet", true, 1},
		"nonsense":         {[]fakehetzner.Failure{{Status: 200, Body: "<html>"}}, "unverständlich", true, 1},
	} {
		before := len(srv.Bodies())
		srv.Fail(c.f...)
		r := h.Ask(ctx, job)
		if n := len(srv.Bodies()) - before; n != c.calls || r.Unknown != c.unknown || (c.part == "") != (r.Error == "") || !strings.Contains(r.Error, c.part) {
			t.Errorf("%s: %d calls, unknown %v, error %q", name, n, r.Unknown, r.Error)
		}
	}

	// Without a connection nothing was sent.
	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	addr := ln.Addr().String()
	ln.Close()
	if r := NewHetzner("http://"+addr+"/v1", "k").Ask(ctx, job); r.Unknown || !strings.Contains(r.Error, "keine Verbindung") {
		t.Errorf("no connection: %+v", r)
	}
	// The key does not follow a redirect.
	got := false
	other := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { got = true }))
	defer other.Close()
	red := httptest.NewServer(http.RedirectHandler(other.URL, http.StatusTemporaryRedirect))
	defer red.Close()
	if r := NewHetzner(red.URL, "k").Ask(ctx, job); got || !strings.Contains(r.Error, "weiterleiten") {
		t.Errorf("redirect: %v %+v", got, r)
	}
}

func TestConfig(t *testing.T) {
	good := Config{Server: "https://pk95monitoring:8443", Token: aiproto.TokenPrefix + "x", Key: "k", APIURL: HetznerURL}
	if err := good.Check(); err != nil {
		t.Fatal(err)
	}
	for name, f := range map[string]func(*Config){
		"no server":        func(c *Config) { c.Server = "" },
		"no address":       func(c *Config) { c.Server = "pk95monitoring:8443" },
		"http far away":    func(c *Config) { c.Server = "http://monitor.example.de" },
		"no token":         func(c *Config) { c.Token = "" },
		"token of the API": func(c *Config) { c.Token = "pk95_abc" },
		"no key":           func(c *Config) { c.Key = "" },
		"fingerprint":      func(c *Config) { c.Fingerprint = "AA:BB" },
		"API over http":    func(c *Config) { c.APIURL = "http://inference.example.com/v1" },
	} {
		c := good
		f(&c)
		if err := c.Check(); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
	for _, s := range []string{"http://pk95monitoring:8080", "http://127.0.0.1:8080", "http://192.168.10.5:8080"} {
		c := good
		c.Server = s
		if err := c.Check(); err != nil {
			t.Errorf("%s: %v", s, err)
		}
	}
}

// TestWithMonitoring runs the add-on against the real server over TLS with a pinned certificate.
func TestWithMonitoring(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "mon.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c, err := core.New(st, core.Options{Version: "2.0.0", AgentDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := c.ImportDevice(model.Device{ID: "d", Name: "srv01", Type: model.TypeAgent, Enabled: true, Agent: &model.AgentConfig{}}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Unix()
	if _, err := st.SaveAnomalies([]store.Anomaly{{DeviceID: "d", DeviceName: "srv01", CheckKey: "cpu", CheckName: "CPU", Metric: "cpu.usage", Unit: "%", Kind: store.AnomalyHours, Started: now - 7200, Ended: now - 3600, Value: 90, Usual: 10, High: 15, Created: now}}); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewTLSServer(api.New(c, fstest.MapFS{"index.html": {Data: []byte("x")}}, api.Options{Secure: true}))
	defer srv.Close()
	tok, err := c.NewAIToken("admin")
	if err != nil {
		t.Fatal(err)
	}
	ai, _ := testAI(t)
	sum := sha256.Sum256(srv.Certificate().Raw)
	cfg := Config{Version: "1.0.0", Server: srv.URL, Token: tok, Key: fakehetzner.Key, APIURL: ai.URL(), Fingerprint: hex.EncodeToString(sum[:])}

	wrong := cfg
	wrong.Fingerprint = strings.Repeat("ab", 32)
	if a, err := New(wrong); err != nil {
		t.Fatal(err)
	} else if _, err := a.hello(context.Background()); err == nil || !strings.Contains(err.Error(), "fingerprint") {
		t.Errorf("wrong certificate: %v", err)
	}

	a, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	a.tm.retry = 20 * time.Millisecond
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); a.Run(ctx) }()
	defer func() { stop(); <-done }()
	wait := func(what string, f func() bool) {
		t.Helper()
		for end := time.Now().Add(20 * time.Second); !f(); time.Sleep(20 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("%s: timeout", what)
			}
		}
	}
	wait("hello", func() bool { s, _ := c.AIStatus(); return s.Connected && len(s.Models) == 4 })
	set := c.Settings()
	set.AI.Enabled = true
	if errs, err := c.SaveSettings(set); err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	list, _ := c.Anomalies(0, now)
	p, err := c.PreviewAI(ctx, list.Anomalies[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(ai.Bodies()) != 0 {
		t.Error("the preview already asked the AI")
	}
	b, err := c.StartAI(p.ID, "admin")
	if err != nil {
		t.Fatal(err)
	}
	wait("answer", func() bool { x, _ := c.AIEntry(b.ID); return x.State == store.AIDone })
	x, _ := c.AIEntry(b.ID)
	if !strings.Contains(x.Text, "srv01") || x.Cost <= 0 || x.Cost > p.Estimate || x.CostEstimated || x.Input > p.InputTokens {
		t.Errorf("entry %+v", x)
	}
	if sent := ai.Bodies(); len(sent) != 1 || sent[0] != x.Request || strings.Contains(sent[0], "srv01") {
		t.Errorf("sent: %v", sent)
	}
	// Another token ends the connection.
	if _, err := c.NewAIToken("admin"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.call(ctx, aiproto.PathNext, struct{}{}, nil); err == nil || !strings.Contains(err.Error(), "401") {
		t.Errorf("old token: %v", err)
	}
}

// The two addresses that work on the host, but not inside a container, are explained in the log.
func TestUnreachable(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closed := "http://" + ln.Addr().String()
	ln.Close()
	for server, want := range map[string]string{closed: "is the container itself", "http://pk95monitoring.invalid:8080": "only works in the same Docker network"} {
		_, err := http.Get(server)
		if err == nil {
			t.Fatalf("%s answers", server)
		}
		if got := unreachable(server, err); !strings.Contains(got, want) || !strings.Contains(got, "PK95AI_SERVER") {
			t.Errorf("%s: %s", server, got)
		}
	}
	if got := unreachable("https://192.0.2.1", &errStatus{401, "Token"}); strings.Contains(got, "PK95AI_SERVER") {
		t.Errorf("an answer of the monitoring: %s", got)
	}
}
