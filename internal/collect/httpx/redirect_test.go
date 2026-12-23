package httpx

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
)

func TestSameOrigin(t *testing.T) {
	var foreignHits atomic.Int32
	foreign := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		foreignHits.Add(1)
		b, _ := io.ReadAll(r.Body)
		w.Write(b)
	}))
	t.Cleanup(foreign.Close)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/away":
			http.Redirect(w, r, foreign.URL+"/login", http.StatusPermanentRedirect)
		case "/here":
			http.Redirect(w, r, "/ok", http.StatusTemporaryRedirect)
		case "/ok":
			w.Write([]byte("ok"))
		}
	}))
	t.Cleanup(srv.Close)
	c := &http.Client{CheckRedirect: SameOrigin}
	if _, err := c.Post(srv.URL+"/away", "text/plain", strings.NewReader("password")); err == nil || foreignHits.Load() != 0 {
		t.Fatalf("redirect to another server followed: %v, hits %d", err, foreignHits.Load())
	}
	resp, err := c.Post(srv.URL+"/here", "text/plain", strings.NewReader("x"))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("same-server redirect: %d", resp.StatusCode)
	}
}

func TestSameServer(t *testing.T) {
	for _, c := range []struct {
		from, to string
		want     bool
	}{
		{"https://a.example/x", "https://A.example:443/y", true},
		{"http://a.example:80/x", "http://a.example/x", true},
		{"http://a.example:8080/x", "https://a.example/x", true},
		{"https://[2001:db8::1]/x", "https://[2001:db8::1]:443/x", true},
		{"https://a.example/x", "http://a.example/x", false},
		{"https://a.example/x", "http://a.example:443/x", false},
		{"https://a.example/x", "https://a.example:8443/x", false},
		{"https://a.example/x", "https://b.a.example/x", false},
		{"http://a.example/x", "https://b.example/x", false},
		{"http://a.example/x", "ftp://a.example/x", false},
	} {
		from, _ := url.Parse(c.from)
		to, _ := url.Parse(c.to)
		if got := SameServer(from, to); got != c.want {
			t.Errorf("%s -> %s: %v", c.from, c.to, got)
		}
	}
}

func TestPostOnlyEndsLoops(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		http.Redirect(w, r, "/again", http.StatusPermanentRedirect)
	}))
	defer srv.Close()
	_, err := (&http.Client{CheckRedirect: PostOnly}).Post(srv.URL, "text/plain", strings.NewReader("x"))
	var re *RedirectError
	if !errors.As(err, &re) || re.Target != srv.URL || hits != 1+maxPostRedirects {
		t.Errorf("%v after %d requests", err, hits)
	}
}
