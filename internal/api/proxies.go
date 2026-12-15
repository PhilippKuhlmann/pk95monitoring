package api

import (
	"fmt"
	"net/http"
	"net/netip"
	"strings"
)

// ParseProxies reads PK95_TRUSTED_PROXIES: addresses and networks (CIDR), separated by commas.
func ParseProxies(list string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, v := range strings.Split(list, ",") {
		if v = strings.TrimSpace(v); v == "" {
			continue
		}
		if a, err := netip.ParseAddr(v); err == nil {
			a = a.Unmap().WithZone("")
			out = append(out, netip.PrefixFrom(a, a.BitLen()))
			continue
		}
		p, err := netip.ParsePrefix(v)
		if err != nil {
			return nil, fmt.Errorf("%q is neither an IP address nor a network like 192.0.2.0/24", v)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// parseIP parses an address as it appears in headers and RemoteAddr.
func parseIP(v string) (netip.Addr, bool) {
	a, err := netip.ParseAddr(strings.TrimSpace(v))
	if err != nil {
		return netip.Addr{}, false
	}
	return a.Unmap().WithZone(""), true
}

func trusted(list []netip.Prefix, a netip.Addr) bool {
	for _, p := range list {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// forwardedClient is the client a chain of trusted proxies reports: the first entry of
// X-Forwarded-For from the right that is no trusted proxy. Everything left of it was sent by
// the client itself. "" without such an entry or when one on the way is no address.
func forwardedClient(list []netip.Prefix, r *http.Request) string {
	parts := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(parts) - 1; i >= 0; i-- {
		a, ok := parseIP(parts[i])
		if !ok {
			return ""
		}
		if !trusted(list, a) {
			return a.String()
		}
	}
	return ""
}

// FromProxy reports whether r comes from a reverse proxy whose X-Forwarded-* headers count:
// one of the trusted proxies, or without such a list any loopback or private address (a client
// on the internet cannot have one).
func FromProxy(list []netip.Prefix, r *http.Request) bool {
	a, ok := parseIP(remoteIP(r))
	if !ok {
		return false
	}
	if len(list) > 0 {
		return trusted(list, a)
	}
	return a.IsLoopback() || a.IsPrivate()
}

func (s *Server) fromProxy(r *http.Request) bool { return FromProxy(s.Opt.TrustedProxies, r) }
