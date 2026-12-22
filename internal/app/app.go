// Package app wires store, core, API and web UI together and runs the HTTP(S) servers.
package app

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pk95monitoring/internal/agentdist"
	"pk95monitoring/internal/api"
	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/fake"
	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/store"
	"pk95monitoring/web"
)

// Config is the runtime configuration (from the environment, see DESIGN.md).
type Config struct {
	Version string
	Listen  string // HTTPS listener (HTTP with NoTLS)
	// Listener, when set, is served instead of listening on Listen (tests: a port that is
	// never released, so no other test can take it in between). Listen still names it.
	Listener     net.Listener
	HTTPRedirect string // plain HTTP listener that redirects to HTTPS ("" = off)
	DataDir      string
	AgentDir     string // agent binaries
	PublicURL    string // URL agents use to reach the server ("" = from the request)
	Instance     string // instance name (wins over the setting)
	Demo         bool   // simulated devices
	NoTLS        bool   // plain HTTP behind a reverse proxy
	// PublicDemo (PK95_DEMO) is the read-only demo for the website: simulated devices, a new
	// database in a temporary directory on every start, no connection to the outside.
	PublicDemo     bool
	TrustedProxies string // PK95_TRUSTED_PROXIES: addresses and networks, separated by commas
}

// Run starts everything and blocks until ctx is done. A restore of a backup replaces the
// database, so it starts everything anew.
func Run(ctx context.Context, cfg Config) error {
	for {
		again, err := run(ctx, cfg)
		if err != nil || !again || ctx.Err() != nil {
			return err
		}
		log.Printf("restarting with the restored backup")
	}
}

func run(ctx context.Context, cfg Config) (restart bool, err error) {
	proxies, err := api.ParseProxies(cfg.TrustedProxies)
	if err != nil {
		return false, fmt.Errorf("PK95_TRUSTED_PROXIES: %w", err)
	}
	if cfg.PublicDemo {
		dir, err := demoDir(cfg.Listen)
		if err != nil {
			return false, fmt.Errorf("demo: %w", err)
		}
		defer os.RemoveAll(dir)
		defer netguard.Lock()()
		cfg.Demo, cfg.DataDir = true, dir
		if cfg.Instance == "" {
			cfg.Instance = "Muster GmbH"
		}
	}
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		return false, err
	}
	restored, err := backup.Apply(cfg.DataDir)
	if err != nil {
		return false, fmt.Errorf("restore: %w", err)
	}
	st, err := store.Open(filepath.Join(cfg.DataDir, backup.DBFile))
	if err != nil {
		return false, err
	}
	defer st.Close()
	c, err := core.New(st, core.Options{Version: cfg.Version, DataDir: cfg.DataDir, AgentDir: cfg.AgentDir,
		PublicURL: cfg.PublicURL, Instance: cfg.Instance, Demo: cfg.Demo, Public: cfg.PublicDemo})
	if err != nil {
		return false, err
	}
	if c.Agents == nil {
		c.Agents = agentdist.NewCatalog(cfg.AgentDir, cfg.Version)
	}
	if cfg.Demo {
		stop, err := fake.Setup(c)
		if err != nil {
			return false, fmt.Errorf("demo: %w", err)
		}
		defer stop()
	}
	if cfg.PublicDemo {
		if err := api.AddDemoUser(st); err != nil {
			return false, fmt.Errorf("demo: %w", err)
		}
	}
	if err := ensureSetupCode(st, cfg.DataDir); err != nil {
		return false, err
	}
	if restored != nil {
		c.Restored(*restored)
	}

	again := make(chan struct{}, 1)
	opt := api.Options{Secure: !cfg.NoTLS, TrustedProxies: proxies, PublicDemo: cfg.PublicDemo, Restart: func() {
		select {
		case again <- struct{}{}:
		default:
		}
	}}
	var tlsCfg *tls.Config
	if !cfg.NoTLS {
		cert, err := loadOrCreateCert(cfg.DataDir, publicHost(cfg.PublicURL))
		if err != nil {
			return false, fmt.Errorf("certificate: %w", err)
		}
		info := certInfo(cert)
		opt.Fingerprint, opt.PubKeyPin, opt.Pinned = info.fingerprint, info.pin, !info.trusted
		tlsCfg = &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}
		log.Printf("certificate SHA-256 fingerprint %s (trusted by system CAs: %v)", info.fingerprint, info.trusted)
	}

	runCtx, cancelRun := context.WithCancel(ctx)
	defer cancelRun()
	coreDone := make(chan struct{})
	go func() {
		defer close(coreDone)
		c.Run(runCtx)
	}()

	srv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           api.New(c, web.FS, opt),
		TLSConfig:         tlsCfg,
		ReadHeaderTimeout: 10 * time.Second,
		// A client that sends its body (or reads the answer) byte by byte must not hold a
		// connection forever. Generous: agent reports over slow links, connection tests
		// (up to 90 s) and agent downloads (~10 MB).
		ReadTimeout:    2 * time.Minute,
		WriteTimeout:   10 * time.Minute,
		IdleTimeout:    120 * time.Second,
		MaxHeaderBytes: 64 << 10,
	}
	errc := make(chan error, 1)
	go func() {
		switch {
		case cfg.Listener != nil && cfg.NoTLS:
			errc <- srv.Serve(cfg.Listener)
		case cfg.Listener != nil:
			errc <- srv.ServeTLS(cfg.Listener, "", "")
		case cfg.NoTLS:
			errc <- srv.ListenAndServe()
		default:
			errc <- srv.ListenAndServeTLS("", "")
		}
	}()
	if cfg.HTTPRedirect != "" {
		if cfg.NoTLS {
			log.Printf("PK95MON_HTTP_REDIRECT ignored: TLS is off")
		} else {
			redir := &http.Server{Addr: cfg.HTTPRedirect, Handler: redirectHandler(cfg.Listen, proxies, srv.Handler),
				ReadHeaderTimeout: srv.ReadHeaderTimeout, ReadTimeout: srv.ReadTimeout, WriteTimeout: srv.WriteTimeout,
				IdleTimeout: srv.IdleTimeout, MaxHeaderBytes: srv.MaxHeaderBytes}
			go func() {
				if err := redir.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
					log.Printf("http redirect: %v", err)
				}
			}()
			defer redir.Close()
		}
	}
	scheme := "https"
	if cfg.NoTLS {
		scheme = "http"
	}
	log.Printf("PK95 Monitoring %s listening on %s (%s, data: %s, demo: %v)", cfg.Version, cfg.Listen, scheme, cfg.DataDir, cfg.Demo)

	var runErr error
	select {
	case <-ctx.Done():
	case <-again:
		restart = true
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			runErr = err
		}
	}
	sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(sctx); err != nil && restart {
		srv.Close() // a download must not hold up the restart
	} else if err != nil && runErr == nil {
		runErr = err
	}
	cancelRun()
	select {
	case <-coreDone:
	case <-time.After(15 * time.Second):
		log.Printf("core did not stop within 15 s")
	}
	return restart, runErr
}

// redirectHandler sends plain HTTP requests to the HTTPS listener. A reverse proxy on a
// private address that already speaks HTTPS to the browser may talk plain HTTP to us: it is
// served instead of redirected (which would loop).
func redirectHandler(listen string, proxies []netip.Prefix, handler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Only a proxy (see api.FromProxy) is served; anyone else sending the
		// headers is redirected like a browser.
		proto := strings.ToLower(r.Header.Get("X-Forwarded-Proto"))
		if api.FromProxy(proxies, r) && (proto == "https" || (proto == "" && r.Header.Get("X-Forwarded-For") != "")) {
			handler.ServeHTTP(w, r)
			return
		}
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if strings.Contains(host, ":") && !strings.HasPrefix(host, "[") {
			host = "[" + host + "]"
		}
		_, port, _ := net.SplitHostPort(listen)
		target := "https://" + host
		if port != "" && port != "443" {
			target += ":" + port
		}
		http.Redirect(w, r, target+r.URL.RequestURI(), http.StatusMovedPermanently)
	})
}

// demoDir creates the data directory of the public demo. Its name is fixed per listener, so a
// demo that was killed leaves nothing behind that the next start does not remove.
func demoDir(listen string) (string, error) {
	_, port, err := net.SplitHostPort(listen)
	if err != nil || port == "" || port == "0" {
		return os.MkdirTemp("", "pk95mon-demo-")
	}
	dir := filepath.Join(os.TempDir(), "pk95mon-demo-"+port)
	if err := os.RemoveAll(dir); err != nil {
		return "", err
	}
	return dir, os.Mkdir(dir, 0o700) // fails when somebody else created it meanwhile
}

// ensureSetupCode writes a one-time code while no account exists and logs it.
func ensureSetupCode(st *store.Store, dataDir string) error {
	path := api.SetupCodePath(dataDir)
	n, err := st.UserCount()
	if err != nil {
		return err
	}
	if n > 0 {
		_ = os.Remove(path)
		return nil
	}
	code := ""
	if b, err := os.ReadFile(path); err == nil {
		code = strings.TrimSpace(string(b))
	}
	if code == "" {
		code = newSetupCode()
		if err := os.WriteFile(path, []byte(code+"\n"), 0o600); err != nil {
			return err
		}
	}
	// Shown to the administrator in "docker logs" (German, like the UI).
	log.Printf("setup code: %s (also in %s)", code, path)
	return nil
}

func newSetupCode() string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	buf := make([]byte, 8)
	for i := range buf {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		buf[i] = alphabet[n.Int64()]
	}
	return string(buf[:4]) + "-" + string(buf[4:])
}
