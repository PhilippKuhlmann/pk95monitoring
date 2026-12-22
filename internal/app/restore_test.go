package app

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/cookiejar"
	"os"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/api"
	"pk95monitoring/internal/backup"
)

// client talks to a running server like the web UI.
type client struct {
	t    *testing.T
	base string
	hc   *http.Client
	conn string // fingerprint of the certificate last seen
}

func startServer(t *testing.T, dir string) *client {
	t.Helper()
	// Run listens itself: it has to do so again after the restore.
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := l.Addr().String()
	l.Close()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- Run(ctx, Config{Version: "1.0.0", Listen: addr, DataDir: dir, AgentDir: dir}) }()
	t.Cleanup(func() {
		cancel()
		if err := <-done; err != nil {
			t.Errorf("Run: %v", err)
		}
	})
	jar, _ := cookiejar.New(nil)
	c := &client{t: t, base: "https://" + addr, hc: &http.Client{Jar: jar, Timeout: 30 * time.Second,
		Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, DisableKeepAlives: true}}}
	c.waitFor(func(map[string]any) bool { return true })
	return c
}

func (c *client) do(method, path, ctype string, body io.Reader) (int, []byte, error) {
	r, err := http.NewRequest(method, c.base+path, body)
	if err != nil {
		c.t.Fatal(err)
	}
	r.Header.Set("X-PK95", "1")
	r.Header.Set("Content-Type", ctype)
	res, err := c.hc.Do(r)
	if err != nil {
		return 0, nil, err
	}
	defer res.Body.Close()
	c.conn = formatFingerprint(res.TLS.PeerCertificates[0].Signature[:8])
	b, err := io.ReadAll(res.Body)
	return res.StatusCode, b, err
}

func (c *client) must(method, path, body string) []byte {
	c.t.Helper()
	code, b, err := c.do(method, path, "application/json", strings.NewReader(body))
	if err != nil || code != 200 {
		c.t.Fatalf("%s %s: %d %s %v", method, path, code, b, err)
	}
	return b
}

// waitFor asks for the session until ok accepts it.
func (c *client) waitFor(ok func(map[string]any) bool) {
	c.t.Helper()
	for range 150 {
		if code, b, err := c.do("GET", "/api/session", "", nil); err == nil && code == 200 {
			m := map[string]any{}
			if json.Unmarshal(b, &m) == nil && ok(m) {
				return
			}
		}
		time.Sleep(100 * time.Millisecond)
	}
	c.t.Fatal("server not ready")
}

func (c *client) upload(path string, file []byte, fields ...string) {
	c.t.Helper()
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	for i := 0; i < len(fields); i += 2 {
		mw.WriteField(fields[i], fields[i+1])
	}
	p, _ := mw.CreateFormFile("file", "x.pk95backup")
	p.Write(file)
	mw.Close()
	if code, a, err := c.do("POST", path, mw.FormDataContentType(), &b); err != nil || code != 200 {
		c.t.Fatalf("%s: %d %s %v", path, code, a, err)
	}
}

func setupCode(t *testing.T, dir string) string {
	t.Helper()
	b, err := os.ReadFile(api.SetupCodePath(dir))
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(string(b))
}

// TestBackupAndRestore plays through the loss of a server: back up, download, restore into a new
// installation, and back to an earlier state in the running one.
func TestBackupAndRestore(t *testing.T) {
	old := backup.KeyIter
	backup.KeyIter = 1000
	t.Cleanup(func() { backup.KeyIter = old })
	const login = `{"username":"admin","password":"ein-langes-passwort"}`
	dir := t.TempDir()
	a := startServer(t, dir)
	a.must("POST", "/api/setup", `{"code":"`+setupCode(t, dir)+`",`+login[1:])
	a.must("PUT", "/api/settings", `{"general":{"instance":"Muster GmbH","retention_raw_days":7,"retention_5m_days":60,"retention_1h_days":400,"retention_event_days":365,"retention_alert_days":400}}`)
	var info struct{ Files []backup.File }
	if err := json.Unmarshal(a.must("POST", "/api/serverbackup/run", ""), &info); err != nil || len(info.Files) == 0 {
		t.Fatal("no backup", err)
	}
	file := "/api/serverbackup/files/" + info.Files[0].Name
	enc := a.must("POST", file+"/download", `{"password":"ein-langes-passwort","file_password":"datei-passwort"}`)
	cert := a.conn

	// into a new installation, with the certificate the agents know
	dir2 := t.TempDir()
	b := startServer(t, dir2)
	if b.conn == cert {
		t.Fatal("both servers have the same certificate")
	}
	b.upload("/api/setup/restore", enc, "code", setupCode(t, dir2), "file_password", "datei-passwort")
	b.waitFor(func(m map[string]any) bool { return m["setup"] == false && m["instance"] == "Muster GmbH" })
	if b.conn != cert {
		t.Error("the certificate was not restored")
	}
	if _, err := os.Stat(api.SetupCodePath(dir2)); err == nil {
		t.Error("setup code still there")
	}
	b.must("POST", "/api/login", login)
	if ev := string(b.must("GET", "/api/events", "")); !strings.Contains(ev, "Sicherung wiederhergestellt") {
		t.Error("no event about the restore")
	}

	// back to the earlier state in the running server; everybody has to sign in again
	a.must("PUT", "/api/settings", `{"general":{"instance":"Geändert","retention_raw_days":7,"retention_5m_days":60,"retention_1h_days":400,"retention_event_days":365,"retention_alert_days":400}}`)
	a.must("POST", file+"/restore", `{"password":"ein-langes-passwort","cert":true}`)
	a.waitFor(func(m map[string]any) bool { return m["instance"] == "Muster GmbH" && m["user"] == nil })
	a.must("POST", "/api/login", login)
	if l := string(a.must("GET", "/api/serverbackup", "")); !strings.Contains(l, `"kind":"restore"`) {
		t.Errorf("the state before is not backed up: %s", l)
	}
}
