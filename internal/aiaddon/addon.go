// Package aiaddon is the AI add-on of PK95 Monitoring (cmd/pk95ai): it fetches requests that an
// administrator started, asks the Hetzner Inference API and delivers the answers. It is the only code
// that talks to an AI and the only place that knows the key. The server (package main of this module)
// must never import it; see TestServerWithoutAI.
package aiaddon

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"pk95monitoring/internal/aiproto"
)

// Config is the configuration of the add-on (from the environment, see docs/ki.md).
type Config struct {
	Version     string
	Server      string // address of the monitoring, e.g. https://pk95monitoring:8443
	Token       string // created in the settings of the monitoring
	Fingerprint string // SHA-256 of a self-signed certificate ("" = normal verification)
	Key         string // Hetzner Inference API
	APIURL      string // HetznerURL
}

// Check reports what is missing or wrong.
func (c Config) Check() error {
	u, err := url.Parse(c.Server)
	switch {
	case c.Server == "":
		return errors.New("PK95AI_SERVER is missing (address of PK95 Monitoring)")
	case err != nil || u.Host == "" || u.Scheme != "https" && u.Scheme != "http":
		return errors.New("PK95AI_SERVER is not an address like https://pk95monitoring:8443")
	case u.Scheme == "http" && !near(u.Hostname()):
		return errors.New("PK95AI_SERVER: http is only allowed inside of the same host or Docker network, use https")
	case !strings.HasPrefix(c.Token, aiproto.TokenPrefix):
		return errors.New("PK95AI_TOKEN is missing or no token of the settings page (it starts with " + aiproto.TokenPrefix + ")")
	case c.Key == "":
		return errors.New("PK95AI_HETZNER_KEY is missing")
	}
	if _, err := fingerprint(c.Fingerprint); err != nil {
		return err
	}
	a, err := url.Parse(c.APIURL)
	if err != nil || a.Host == "" || a.Scheme != "https" && !(a.Scheme == "http" && near(a.Hostname())) {
		return errors.New("PK95AI_API_URL has to be an https address")
	}
	return nil
}

// near accepts loopback and private addresses and names without a dot (services of Docker).
func near(host string) bool {
	if a, err := netip.ParseAddr(host); err == nil {
		return a.Unmap().IsLoopback() || a.Unmap().IsPrivate()
	}
	return !strings.Contains(host, ".")
}

func fingerprint(s string) ([]byte, error) {
	s = strings.NewReplacer(":", "", " ", "").Replace(s)
	if s == "" {
		return nil, nil
	}
	b, err := hex.DecodeString(s)
	if err != nil || len(b) != sha256.Size {
		return nil, errors.New("PK95AI_FINGERPRINT is not a SHA-256 fingerprint")
	}
	return b, nil
}

// timings are the periods of the add-on (shortened in tests).
type timings struct {
	hello, models, retry, deliver time.Duration
}

// Addon is the running add-on.
type Addon struct {
	cfg    Config
	ai     *Hetzner
	client *http.Client
	tm     timings

	models  []aiproto.Model
	problem string
	asked   time.Time // last look at the models
	last    string    // last logged state
}

// New prepares the add-on; cfg has to pass Check.
func New(cfg Config) (*Addon, error) {
	if err := cfg.Check(); err != nil {
		return nil, err
	}
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.Proxy = nil // the monitoring is close by
	if pin, _ := fingerprint(cfg.Fingerprint); pin != nil {
		// The certificate is self-signed: instead of its issuer exactly this certificate counts.
		t.TLSClientConfig = &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: true, VerifyPeerCertificate: func(raw [][]byte, _ [][]*x509.Certificate) error {
			if len(raw) == 0 {
				return errors.New("no certificate")
			}
			if sum := sha256.Sum256(raw[0]); !bytes.Equal(sum[:], pin) {
				return errors.New("the certificate of the monitoring does not have the fingerprint of PK95AI_FINGERPRINT")
			}
			return nil
		}}
	}
	return &Addon{cfg: cfg, ai: NewHetzner(cfg.APIURL, cfg.Key),
		client: &http.Client{Transport: t, Timeout: time.Minute, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		tm:     timings{hello: time.Minute, models: 10 * time.Minute, retry: 15 * time.Second, deliver: 15 * time.Minute}}, nil
}

// errStatus is an answer of the monitoring that is no success.
type errStatus struct {
	code int
	text string
}

func (e *errStatus) Error() string { return fmt.Sprintf("HTTP %d: %s", e.code, e.text) }

// call posts in to the monitoring and decodes the answer into out; ok is false for 204.
func (a *Addon) call(ctx context.Context, path string, in, out any) (ok bool, err error) {
	body, err := json.Marshal(in)
	if err != nil {
		return false, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(a.cfg.Server, "/")+path, bytes.NewReader(body))
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+a.cfg.Token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "pk95ai/"+a.cfg.Version)
	res, err := a.client.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	switch {
	case err != nil:
		return false, err
	case res.StatusCode == http.StatusNoContent:
		return false, nil
	case res.StatusCode != http.StatusOK:
		var e struct{ Error string }
		_ = json.Unmarshal(b, &e)
		return false, &errStatus{res.StatusCode, clip(e.Error, 300)}
	}
	return true, json.Unmarshal(b, out)
}

// hello tells the monitoring what the add-on can do. fit is false when the versions do not fit.
func (a *Addon) hello(ctx context.Context) (fit bool, err error) {
	if every := a.tm.models; a.problem != "" && time.Since(a.asked) > a.tm.hello || time.Since(a.asked) > every {
		models, err := a.ai.Models(ctx)
		if ctx.Err() != nil {
			return false, ctx.Err()
		}
		a.asked, a.problem = time.Now(), ""
		if err != nil {
			a.problem = err.Error() // the models of before stay: their prices still count
		} else {
			a.models = models
		}
	}
	var r aiproto.HelloReply
	if _, err := a.call(ctx, aiproto.PathHello, aiproto.Hello{Protocol: aiproto.Version, Version: a.cfg.Version, Provider: "Hetzner Inference API",
		Region: "EU (Deutschland, Finnland)", Models: a.models, Problem: a.problem}, &r); err != nil {
		return false, err
	}
	switch {
	case r.Problem != "":
		a.state("versions do not fit: monitoring %s, protocol %d; this add-on %s, protocol %d", r.Version, r.Protocol, a.cfg.Version, aiproto.Version)
	case a.problem != "":
		a.state("connected to PK95 Monitoring %s, but the AI cannot be asked: %s", r.Version, a.problem)
	default:
		a.state("connected to PK95 Monitoring %s, %d models", r.Version, len(a.models))
	}
	return r.Problem == "", nil
}

// state logs a state once.
func (a *Addon) state(format string, args ...any) {
	if s := fmt.Sprintf(format, args...); s != a.last {
		a.last = s
		log.Print(s)
	}
}

// unreachable describes why the monitoring did not answer, with a hint for the usual mistakes.
func unreachable(server string, err error) string {
	msg := fmt.Sprintf("monitoring not reachable: %v", err)
	u, perr := url.Parse(server)
	if perr != nil {
		return msg
	}
	var op *net.OpError
	var dns *net.DNSError
	a, aerr := netip.ParseAddr(u.Hostname())
	switch {
	case errors.As(err, &dns):
		return msg + " - PK95AI_SERVER: the name is not known here (the name of a service only works in the same Docker network); use the address the browser opens the monitoring with"
	case errors.As(err, &op) && op.Op == "dial" && (u.Hostname() == "localhost" || aerr == nil && a.IsLoopback()):
		return msg + " - PK95AI_SERVER: inside a container " + u.Hostname() + " is the container itself; use the address the browser opens the monitoring with"
	}
	return msg
}

// Run works until ctx is done.
func (a *Addon) Run(ctx context.Context) {
	var helloAt time.Time
	fit := false
	for ctx.Err() == nil {
		if time.Since(helloAt) >= a.tm.hello || !fit {
			var err error
			if fit, err = a.hello(ctx); err != nil {
				a.state("%s", unreachable(a.cfg.Server, err))
			}
			helloAt = time.Now()
			if !fit {
				pause(ctx, a.tm.retry)
				continue
			}
		}
		var j aiproto.Job
		ok, err := a.call(ctx, aiproto.PathNext, struct{}{}, &j) // answers after a few seconds without a job
		if err != nil {
			a.state("%s", unreachable(a.cfg.Server, err))
			fit = false
			pause(ctx, a.tm.retry)
			continue
		}
		if ok {
			a.work(ctx, j)
			helloAt = time.Time{} // the answer may have taken minutes
		}
	}
}

// work asks the AI and delivers the result. Tokens and cost are only known here, so delivery is
// repeated for a while; the texts are never logged.
func (a *Addon) work(ctx context.Context, j aiproto.Job) {
	r := a.ai.Ask(ctx, j)
	log.Printf("request %d (%s): %d input, %d cached, %d output tokens in %d ms, ok: %v", j.ID, j.Model, r.Usage.Input, r.Usage.Cached, r.Usage.Output, r.DurationMS, r.Error == "")
	// Also while the add-on is being stopped the result is worth a last attempt.
	send := func(ctx context.Context) error {
		var ok struct{}
		_, err := a.call(ctx, aiproto.PathResult, r, &ok)
		return err
	}
	for end := time.Now().Add(a.tm.deliver); ; {
		err := send(context.WithoutCancel(ctx))
		var st *errStatus
		if err == nil {
			return
		}
		if errors.As(err, &st) && st.code < 500 && st.code != http.StatusTooManyRequests || ctx.Err() != nil || time.Now().After(end) {
			log.Printf("result of request %d not delivered: %v", j.ID, err)
			return
		}
		pause(ctx, a.tm.retry)
	}
}
