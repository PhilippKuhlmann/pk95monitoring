package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"pk95monitoring/internal/model"
)

func tlsServer(t *testing.T, h http.HandlerFunc) (*httptest.Server, string) {
	t.Helper()
	srv := httptest.NewTLSServer(h)
	t.Cleanup(srv.Close)
	sum := sha256.Sum256(srv.Certificate().Raw)
	return srv, hex.EncodeToString(sum[:])
}

func colonUpper(fp string) string {
	var parts []string
	for i := 0; i < len(fp); i += 2 {
		parts = append(parts, strings.ToUpper(fp[i:i+2]))
	}
	return strings.Join(parts, ":")
}

func TestNormalizeFingerprint(t *testing.T) {
	fp := strings.Repeat("ab", 32)
	for _, tc := range []struct {
		in, want string
		ok       bool
	}{
		{"", "", true},
		{fp, fp, true},
		{colonUpper(fp), fp, true},
		{"  " + strings.ToUpper(fp) + " ", fp, true},
		{"abcd", "", false},
		{strings.Repeat("zz", 32), "", false},
	} {
		got, err := NormalizeFingerprint(tc.in)
		if (err == nil) != tc.ok || got != tc.want {
			t.Errorf("NormalizeFingerprint(%q) = %q, %v", tc.in, got, err)
		}
	}
}

func TestFingerprintPinning(t *testing.T) {
	srv, fp := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		if ua := r.Header.Get("User-Agent"); !strings.HasPrefix(ua, "pk95agent/") {
			t.Errorf("User-Agent %q", ua)
		}
		w.Write([]byte(`{"interval":30}`))
	})
	wrong := strings.Repeat("00", 32)
	for _, tc := range []struct {
		name     string
		fp       string
		insecure bool
		ok       bool
	}{
		{"pinned hex", fp, false, true},
		{"pinned colons upper-case", colonUpper(fp), false, true},
		{"wrong pin", wrong, false, false},
		{"wrong pin with insecure", wrong, true, false},
		{"system CAs reject self-signed", "", false, false},
		{"insecure", "", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, err := NewClient(srv.URL, "tok", tc.fp, tc.insecure)
			if err != nil {
				t.Fatal(err)
			}
			reply, err := c.Report(context.Background(), model.AgentReport{})
			if tc.ok && (err != nil || reply.Interval != 30) {
				t.Fatalf("want success, got %v (%+v)", err, reply)
			}
			if !tc.ok && err == nil {
				t.Fatal("connection accepted")
			}
		})
	}
}

func TestClientStatusErrors(t *testing.T) {
	var code atomic.Int32
	var body atomic.Value
	srv, fp := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(int(code.Load()))
		w.Write([]byte(body.Load().(string)))
	})
	const own, proxy = `{"error":"kaputt"}`, "<html>404 page not found</html>"
	c, _ := NewClient(srv.URL, "tok", fp, false)
	for _, tc := range []struct {
		code               int
		body               string
		permanent, unauthz bool
	}{
		{400, own, true, false}, {413, own, true, false}, {422, own, true, false}, {413, proxy, true, false},
		{401, own, false, true}, {401, proxy, false, true},
		// a proxy or firewall in front of the server: the reports are kept
		{400, proxy, false, false}, {403, proxy, false, false}, {404, proxy, false, false}, {404, own, false, false},
		{405, proxy, false, false}, {409, own, false, false},
		{408, own, false, false}, {429, own, false, false}, {500, own, false, false}, {502, proxy, false, false}, {503, own, false, false},
	} {
		code.Store(int32(tc.code))
		body.Store(tc.body)
		_, err := c.Report(context.Background(), model.AgentReport{})
		if err == nil {
			t.Fatalf("%d: no error", tc.code)
		}
		if IsPermanent(err) != tc.permanent {
			t.Errorf("%d: permanent=%v", tc.code, IsPermanent(err))
		}
		if errors.Is(err, ErrUnauthorized) != tc.unauthz {
			t.Errorf("%d: unauthorized mismatch: %v", tc.code, err)
		}
	}
}

func TestTLSConfigRejectsBadFingerprint(t *testing.T) {
	if _, err := NewHTTPClient("xyz", false, 0); err == nil {
		t.Error("invalid fingerprint accepted")
	}
}

// TestDownloadTokenOnlyToServer: an update URL on another host, or a redirect to one, is
// refused, so it never receives the agent's bearer token or serves an update payload.
func TestDownloadTokenOnlyToServer(t *testing.T) {
	var ownAuth, foreignAuth atomic.Value
	own, fp := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		ownAuth.Store(r.Header.Get("Authorization"))
		w.Write([]byte("own"))
	})
	foreign := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		foreignAuth.Store(r.Header.Get("Authorization"))
		w.Write([]byte("foreign"))
	}))
	t.Cleanup(foreign.Close)

	c, err := NewClient(own.URL, "secret-token", fp, false)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	if _, err := c.Download(context.Background(), "/agent/download/linux/amd64", &sb, 1<<20); err != nil || sb.String() != "own" {
		t.Fatalf("own download: %q %v", sb.String(), err)
	}
	if got := ownAuth.Load(); got != "Bearer secret-token" {
		t.Errorf("server got Authorization %q", got)
	}
	sb.Reset()
	if _, err := c.Download(context.Background(), foreign.URL+"/bin", &sb, 1<<20); err == nil || sb.Len() != 0 {
		t.Fatalf("foreign download accepted: %q %v", sb.String(), err)
	}
	if foreignAuth.Load() != nil {
		t.Error("foreign host was contacted")
	}
	// A redirect from the server to another origin is not followed.
	redir, rfp := tlsServer(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, foreign.URL+"/bin", http.StatusFound)
	})
	rc, _ := NewClient(redir.URL, "secret-token", rfp, false)
	sb.Reset()
	if _, err := rc.Download(context.Background(), "/agent/download/linux/amd64", &sb, 1<<20); err == nil {
		t.Errorf("redirect to another origin followed: %q", sb.String())
	}
	if foreignAuth.Load() != nil {
		t.Error("token or request reached the foreign host through a redirect")
	}
	// Size limit.
	sb.Reset()
	if _, err := c.Download(context.Background(), "/x", &sb, 2); err == nil {
		t.Error("download over the limit accepted")
	}
}

// TestAuthenticated: only https with a pinned certificate or system-CA verification counts
// as an authenticated channel for self-updates.
func TestAuthenticated(t *testing.T) {
	fp := strings.Repeat("ab", 32)
	for _, tc := range []struct {
		server, fp string
		insecure   bool
		want       bool
	}{
		{"https://mon.example:8443", "", false, true},
		{"https://mon.example:8443", fp, false, true},
		{"https://mon.example:8443", fp, true, true},
		{"https://mon.example:8443", "", true, false},
		{"http://mon.example:8080", "", false, false},
		{"HTTP://mon.example", fp, false, false},
	} {
		c, err := NewClient(tc.server, "t", tc.fp, tc.insecure)
		if err != nil {
			t.Fatal(err)
		}
		if got := c.Authenticated(); got != tc.want {
			t.Errorf("%s fp=%v insecure=%v: authenticated %v, want %v", tc.server, tc.fp != "", tc.insecure, got, tc.want)
		}
	}
}
