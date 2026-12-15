// Package netguard is the one way the server connects to anything: every collector, network
// check, notification and update check dials through it. Normally it only passes the call on.
// The public demo (PK95_DEMO) locks it: then only loopback addresses are reachable, names are
// not resolved, and the addresses of the simulated devices lead to their simulators.
package netguard

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"
)

// ErrLocked is the error of a connection the lock refused.
var ErrLocked = errors.New("In der Demo nicht möglich.")

var state struct {
	sync.RWMutex
	locked  bool
	routes  map[string]string // "host:port" → loopback address of the simulator
	refused []string          // refused targets, oldest first (at most maxRefused)
}

const maxRefused = 100

// Lock refuses every connection that leaves the machine until unlock is called (tests; the
// demo stays locked until it ends).
func Lock() (unlock func()) {
	state.Lock()
	defer state.Unlock()
	state.locked, state.routes, state.refused = true, map[string]string{}, nil
	return func() {
		state.Lock()
		defer state.Unlock()
		state.locked, state.routes, state.refused = false, nil, nil
	}
}

// Locked reports whether the lock is on.
func Locked() bool {
	state.RLock()
	defer state.RUnlock()
	return state.locked
}

// Route leads connections to addr ("host:port") to the loopback address to. It only applies
// while the lock is on, so a simulated address never shadows a real device.
func Route(addr, to string) {
	state.Lock()
	defer state.Unlock()
	if state.locked {
		state.routes[strings.ToLower(addr)] = to
	}
}

// Refused lists the targets refused since Lock.
func Refused() []string {
	state.RLock()
	defer state.RUnlock()
	return slices.Clone(state.refused)
}

// Check refuses a target ("host" or "host:port") that is not on this machine while the lock
// is on; for protocols that do not dial through this package (ICMP, SNMP).
func Check(target string) error {
	_, err := resolve(target)
	return err
}

// resolve returns the address to dial for target.
func resolve(target string) (string, error) {
	state.RLock()
	locked, to := state.locked, state.routes[strings.ToLower(target)]
	state.RUnlock()
	switch {
	case !locked:
		return target, nil
	case to != "":
		return to, nil
	case loopback(target):
		return target, nil
	}
	return "", refuse(target)
}

func refuse(target string) error {
	state.Lock()
	defer state.Unlock()
	if len(state.refused) < maxRefused {
		state.refused = append(state.refused, target)
	}
	return ErrLocked
}

// loopback accepts IP addresses only: a name would have to be resolved first.
func loopback(target string) bool {
	host := target
	if h, _, err := net.SplitHostPort(target); err == nil {
		host = h
	}
	a, err := netip.ParseAddr(strings.Trim(host, "[]"))
	return err == nil && a.Unmap().IsLoopback()
}

// DialContext returns the guarded d.DialContext.
func DialContext(d *net.Dialer) func(ctx context.Context, network, addr string) (net.Conn, error) {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		to, err := resolve(addr)
		if err != nil {
			return nil, err
		}
		return d.DialContext(ctx, network, to)
	}
}

// DialTLS is the guarded tls.Dialer.DialContext over TCP.
func DialTLS(ctx context.Context, d *net.Dialer, addr string, cfg *tls.Config) (*tls.Conn, error) {
	if d.Timeout > 0 { // also limits the handshake, as in tls.Dialer
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, d.Timeout)
		defer cancel()
	}
	raw, err := DialContext(d)(ctx, "tcp", addr)
	if err != nil {
		return nil, err
	}
	if cfg.ServerName == "" {
		cfg = cfg.Clone()
		cfg.ServerName, _, _ = net.SplitHostPort(addr)
	}
	conn := tls.Client(raw, cfg)
	if err := conn.HandshakeContext(ctx); err != nil {
		raw.Close()
		return nil, err
	}
	return conn, nil
}

var transport = func() *http.Transport {
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.DialContext = DialContext(&net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second})
	return t
}()

// Transport is the guarded counterpart of http.DefaultTransport (shared, do not change it).
func Transport() *http.Transport { return transport }

// Resolver is net.DefaultResolver; while the lock is on, one that asks no server. Loopback is
// refused too: systemd-resolved (127.0.0.53) and Docker (127.0.0.11) forward the query.
func Resolver() *net.Resolver {
	if !Locked() {
		return net.DefaultResolver
	}
	return &net.Resolver{PreferGo: true, Dial: func(_ context.Context, _, server string) (net.Conn, error) {
		return nil, refuse(server)
	}}
}
