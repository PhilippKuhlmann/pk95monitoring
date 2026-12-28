package netguard

import (
	"context"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestLock(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() { _ = http.Serve(ln, http.NotFoundHandler()) }()
	dial := DialContext(&net.Dialer{Timeout: time.Second})
	ctx := context.Background()

	Route("192.168.10.51:8006", ln.Addr().String()) // without the lock: no effect
	unlock := Lock()
	if _, err := dial(ctx, "tcp", "192.168.10.51:8006"); !errors.Is(err, ErrLocked) {
		t.Errorf("route set before the lock: %v", err)
	}
	Route("192.168.10.51:8006", ln.Addr().String())
	for _, addr := range []string{"192.168.10.51:8006", ln.Addr().String()} {
		c, err := dial(ctx, "tcp", addr)
		if err != nil {
			t.Fatalf("%s: %v", addr, err)
		}
		c.Close()
	}
	// Names are refused without being resolved, also localhost.
	for _, addr := range []string{"192.168.10.51:8007", "203.0.113.5:443", "www.example.com:443", "localhost:80", "[2001:db8::1]:443", "0.0.0.0:80"} {
		if _, err := dial(ctx, "tcp", addr); !errors.Is(err, ErrLocked) {
			t.Errorf("%s: %v", addr, err)
		}
	}
	if _, err := (&http.Client{Transport: Transport()}).Get("https://api.github.com/"); !errors.Is(err, ErrLocked) {
		t.Errorf("http: %v", err)
	}
	if _, err := Resolver().LookupHost(ctx, "www.example.com"); err == nil {
		t.Error("name resolved")
	}
	for _, server := range []string{"127.0.0.11:53", "127.0.0.53:53"} { // they forward to the outside
		if _, err := Resolver().Dial(ctx, "udp", server); !errors.Is(err, ErrLocked) {
			t.Errorf("DNS server %s: %v", server, err)
		}
	}
	if n := len(Refused()); n < 8 {
		t.Errorf("%d refused", n)
	}
	unlock()
	if Locked() || Check("203.0.113.5") != nil {
		t.Error("still locked")
	}
}

// TestNothingPastTheGuard: server code does not open connections on its own. The agent
// (internal/agent, internal/docker) runs on other machines, the AI add-on (internal/aiaddon) is a
// program of its own, the fakes only listen.
func TestNothingPastTheGuard(t *testing.T) {
	own := regexp.MustCompile(`net\.Dial|tls\.Dial|http\.(Get|Post|Head|DefaultClient|DefaultTransport)\b|net\.DefaultResolver|net\.Lookup|http\.Client\{(Timeout: [^,}]*)?\}|\)\.DialContext|smtp\.(Dial|SendMail)`)
	guarded := regexp.MustCompile(`netguard\.Dial|net\.Dialer\{`)
	root := filepath.Join("..")
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			switch d.Name() {
			case "agent", "aiaddon", "docker", "fake", "netguard":
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for i, line := range strings.Split(string(b), "\n") {
			code, _, _ := strings.Cut(line, "//")
			if own.MatchString(guarded.ReplaceAllString(code, "")) {
				t.Errorf("%s:%d connects past netguard: %s", path, i+1, strings.TrimSpace(line))
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
