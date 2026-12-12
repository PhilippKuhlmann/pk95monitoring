package httpx

import (
	"io"
	"net/http"
	"net/http/httptest"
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
