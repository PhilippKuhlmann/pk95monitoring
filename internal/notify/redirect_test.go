package notify

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A redirect to another server would hand it the token; 301 and 302 would turn the POST into a GET
// without the message and count as delivered.
func TestHookRedirect(t *testing.T) {
	hits := 0
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hits++ }))
	defer target.Close()
	code := http.StatusMovedPermanently
	hook := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL+"/geheimer-pfad", code)
	}))
	defer hook.Close()
	for _, kind := range []string{"ntfy", "gotify", "json"} {
		for _, code = range []int{301, 302, 307, 308} {
			err := Send(context.Background(), Settings{HookEnabled: true, HookKind: kind, HookURL: hook.URL, HookToken: "t0k"}, Message{Title: "x"})
			if err == nil || !strings.Contains(err.Error(), "leitet weiter auf "+target.URL+" ") || strings.Contains(err.Error(), "geheim") || hits != 0 {
				t.Errorf("%s %d: %v (%d requests at the target)", kind, code, err, hits)
			}
		}
	}
	created := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Location", "/message/1")
		w.WriteHeader(http.StatusCreated)
	}))
	defer created.Close()
	if err := Send(context.Background(), Settings{HookEnabled: true, HookKind: "json", HookURL: created.URL}, Message{Title: "x"}); err != nil {
		t.Errorf("201 with an address: %v", err)
	}
}

// 307 and 308 on the same server keep the POST, so the message arrives; many proxies send them.
func TestHookRedirectSameServer(t *testing.T) {
	for code, want := range map[int]bool{301: false, 302: false, 303: false, 307: true, 308: true} {
		method, body, token := "", "", ""
		hook := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/new" {
				http.Redirect(w, r, "/new", code)
				return
			}
			b, _ := io.ReadAll(r.Body)
			method, body, token = r.Method, string(b), r.Header.Get("X-Gotify-Key")
		}))
		err := Send(context.Background(), Settings{HookEnabled: true, HookKind: "gotify", HookURL: hook.URL + "/old", HookToken: "t0k"}, Message{Title: "Platte voll"})
		hook.Close()
		if (err == nil) != want || want && (method != "POST" || !strings.Contains(body, "Platte voll") || token != "t0k") || !want && method != "" {
			t.Errorf("HTTP %d: %v, target got %s %q", code, err, method, body)
		}
	}
}

func TestHookRedirectRule(t *testing.T) {
	for _, c := range []struct {
		from, to string
		code     int
		want     bool
	}{
		{"http://a.example/x", "https://a.example/x", 308, true},
		{"http://a.example:8080/x", "https://A.example/x", 307, true},
		{"http://a.example/x", "https://a.example/x", 301, false},
		{"https://a.example/x", "http://a.example/x", 308, false},
		{"https://a.example/x", "https://a.example:8443/x", 308, false},
		{"https://a.example/x", "https://b.example/x", 308, false},
	} {
		from, _ := http.NewRequest("POST", c.from, nil)
		to, _ := http.NewRequest("POST", c.to, nil)
		to.Response = &http.Response{StatusCode: c.code}
		if got := hookRedirect(to, []*http.Request{from}) == nil; got != c.want {
			t.Errorf("%s -> %s (%d): followed %v", c.from, c.to, c.code, got)
		}
		if hookRedirect(to, []*http.Request{from, from, from, from}) == nil {
			t.Errorf("%s: endless redirects", c.from)
		}
	}
}
