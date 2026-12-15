package api

import (
	"net/http/httptest"
	"testing"
)

func TestTrustedProxies(t *testing.T) {
	list, err := ParseProxies(" 192.0.2.10, 2001:db8:1::/48 ,198.51.100.0/24,")
	if err != nil || len(list) != 3 {
		t.Fatalf("%v %v", list, err)
	}
	for _, bad := range []string{"proxy", "192.0.2.0/33", "192.0.2.10;192.0.2.11"} {
		if _, err := ParseProxies(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	s := &Server{Opt: Options{TrustedProxies: list}}
	for _, tc := range []struct {
		name, peer string
		xff        []string
		want       string
	}{
		{"client", "192.0.2.10:1", []string{"203.0.113.5"}, "203.0.113.5"},
		{"forged entry", "192.0.2.10:1", []string{"203.0.113.9, 203.0.113.5"}, "203.0.113.5"},
		{"two proxies", "192.0.2.10:1", []string{"203.0.113.5, 198.51.100.3"}, "203.0.113.5"},
		{"two headers", "192.0.2.10:1", []string{"203.0.113.9", "203.0.113.5"}, "203.0.113.5"},
		{"private client", "192.0.2.10:1", []string{"10.1.2.3"}, "10.1.2.3"},
		{"IPv6", "[2001:db8:1::5]:1", []string{"2001:db8:2::7"}, "2001:db8:2::7"},
		{"mapped peer", "[::ffff:192.0.2.10]:1", []string{"203.0.113.5"}, "203.0.113.5"},
		{"no header", "192.0.2.10:1", nil, "192.0.2.10"},
		{"no address", "192.0.2.10:1", []string{"203.0.113.5, unknown"}, "192.0.2.10"},
		{"only proxies", "192.0.2.10:1", []string{"198.51.100.3"}, "192.0.2.10"},
		{"unknown peer", "203.0.113.77:1", []string{"203.0.113.5"}, "203.0.113.77"},
		{"private peer not listed", "10.0.0.1:1", []string{"203.0.113.5"}, "10.0.0.1"},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = tc.peer
		for _, v := range tc.xff {
			r.Header.Add("X-Forwarded-For", v)
		}
		if got := s.clientIP(r); got != tc.want {
			t.Errorf("%s: %s, want %s", tc.name, got, tc.want)
		}
	}
}
