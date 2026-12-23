// Package fakeredirect tests clients that post secrets or data against a server that redirects them.
// The host names are only simulated: every connection ends at a local server.
package fakeredirect

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
)

// Secret is in the path and the query of every redirect and must not show up in an error.
const Secret = "geheimnis"

// Case is a server at From that answers every request with Code and a target at To.
type Case struct {
	Name, From, To string
	Codes          []int
	Follow         bool // the request has to arrive at To
}

// Cases are the redirects a client has to follow or to refuse.
var Cases = []Case{
	{"foreign host", "https://mon.example", "https://other.example", []int{307, 308}, false},
	{"subdomain", "https://mon.example", "https://sub.mon.example", []int{307, 308}, false},
	{"https to http", "https://mon.example", "http://mon.example", []int{307, 308}, false},
	{"other port", "https://mon.example", "https://mon.example:8443", []int{307, 308}, false},
	{"other port over http", "http://mon.example:8080", "http://mon.example:8081", []int{307, 308}, false},
	{"http to https elsewhere", "http://mon.example", "https://other.example", []int{307, 308}, false},
	{"body lost", "http://mon.example", "https://mon.example", []int{301, 302, 303}, false},
	{"http to https", "http://mon.example", "https://mon.example", []int{307, 308}, true},
	{"http to https, other port", "http://mon.example:8080", "https://mon.example:8443", []int{307, 308}, true},
	{"same server", "https://mon.example", "https://mon.example:443", []int{307, 308}, true},
}

// Request is what arrived at the target.
type Request struct {
	Method, Host, Auth, Body string
}

// Run sends one request per case and code. send posts to the server at from over tr; answer is the
// reply of the target. check judges the request that arrived where the redirect has to be followed.
func Run(t *testing.T, answer string, send func(from string, tr *http.Transport) error, check func(t *testing.T, r Request)) {
	for _, c := range Cases {
		for _, code := range c.Codes {
			t.Run(fmt.Sprintf("%s %d", c.Name, code), func(t *testing.T) {
				var mu sync.Mutex
				var got []Request
				h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if !strings.HasPrefix(r.URL.Path, "/"+Secret) {
						http.Redirect(w, r, c.To+"/"+Secret+"?key="+Secret, code)
						return
					}
					b, _ := io.ReadAll(r.Body)
					mu.Lock()
					got = append(got, Request{r.Method, r.Host, r.Header.Get("Authorization"), string(b)})
					mu.Unlock()
					_, _ = io.WriteString(w, answer)
				})
				err := send(c.From, transport(t, h, c.From, c.To))
				mu.Lock()
				defer mu.Unlock()
				if !c.Follow {
					if len(got) != 0 {
						t.Errorf("the target received %+v", got)
					}
					if err == nil || !strings.Contains(err.Error(), "leitet weiter auf "+c.To+" ") || strings.Contains(err.Error(), Secret) {
						t.Errorf("error %v", err)
					}
					return
				}
				if to, _ := url.Parse(c.To); err != nil || len(got) != 1 || got[0].Method != http.MethodPost || got[0].Host != to.Host {
					t.Fatalf("%v, the target received %+v", err, got)
				}
				check(t, got[0])
			})
		}
	}
}

// transport leads connections to the hosts of urls to h, over TLS for https.
func transport(t *testing.T, h http.Handler, urls ...string) *http.Transport {
	plain, secure := httptest.NewServer(h), httptest.NewTLSServer(h)
	t.Cleanup(plain.Close)
	t.Cleanup(secure.Close)
	at := map[string]string{}
	for _, raw := range urls {
		u, err := url.Parse(raw)
		if err != nil {
			t.Fatal(err)
		}
		port, srv := "80", plain
		if u.Scheme == "https" {
			port, srv = "443", secure
		}
		if u.Port() != "" {
			port = u.Port()
		}
		at[net.JoinHostPort(u.Hostname(), port)] = srv.Listener.Addr().String()
	}
	tr := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, // the names are not in the certificate
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			if at[addr] == "" {
				return nil, fmt.Errorf("unexpected connection to %s", addr)
			}
			return new(net.Dialer).DialContext(ctx, network, at[addr])
		},
	}
	t.Cleanup(tr.CloseIdleConnections)
	return tr
}
