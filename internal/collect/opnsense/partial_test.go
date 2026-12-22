package opnsense_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"pk95monitoring/internal/collect/opnsense"
	"pk95monitoring/internal/collect/partialtest"
	"pk95monitoring/internal/fake/fakeopnsense"
	"pk95monitoring/internal/model"
)

// The API path of every part and the checks that come from it.
var parts = map[string]string{
	"/system/system_resources":   "opn:mem",
	"/system/system_disk":        "opn:disk",
	"/system/system_temperature": "opn:temp",
	"/api/core/firmware/status":  "updates",
	"/api/routes/gateway/":       "opn:gw:",
	"/api/ipsec/":                "opn:ipsec:",
	"/api/wireguard/":            "opn:wg:",
	"/get_vip_status":            "opn:carp",
	"/api/core/service/search":   "opn:svc:",
}

func TestFailedPartsArePartial(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	c := opnsense.New()
	d := device(s)
	for path, prefix := range parts {
		s.Fail(http.StatusInternalServerError, path)
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, prefix)
		found := map[string]bool{}
		for _, ck := range checks {
			for _, p := range parts {
				found[p] = found[p] || strings.HasPrefix(ck.Key, p)
			}
			if ck.Key == "opn:perm" && ck.State != model.StateUnknown {
				t.Errorf("%s: %+v", path, ck)
			}
		}
		for _, p := range parts {
			if found[p] != (p != prefix) {
				t.Errorf("%s failed: checks %s present: %v", path, p, found[p])
			}
		}

		// an older version or a plugin that is not installed is no failure
		s.Fail(http.StatusNotFound, path)
		_, err = c.Collect(context.Background(), d)
		partialtest.Want(t, err)
	}
}

func TestAnswerWithoutData(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	c := opnsense.New()
	d := device(s)
	for path, prefix := range parts {
		if prefix == "updates" || prefix == "opn:temp" {
			continue
		}
		s.Answer(path, `{}`)
		_, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, prefix)
	}
	for body, want := range map[string]string{
		`{}`:                      model.StateUnknown,
		`{"status":"busy"}`:       model.StateUnknown,
		`{"status":"none"}`:       model.StateOK,
		`{"status":"error"}`:      model.StateWarn,
		`{"status":"none","x":1}`: model.StateOK,
	} {
		s.Answer("/firmware/status", body)
		if ck := must(t, collect(t, c, d), "updates"); ck.State != want || want == model.StateUnknown && len(ck.Metrics) != 0 {
			t.Errorf("firmware %s: %+v", body, ck)
		}
	}
	s.Answer("/api/routes/gateway/", `{"items":{"1":{"name":"WAN"},"3":{"name":"LTE","status":"none"}}}`) // a PHP list with gaps
	m := collect(t, c, d)
	if must(t, m, "opn:gw:WAN").State != model.StateUnknown || must(t, m, "opn:gw:LTE").State != model.StateOK {
		t.Errorf("gateways %+v %+v", m["opn:gw:WAN"], m["opn:gw:LTE"])
	}
	s.Answer("/system_information", `{}`)
	if _, err := c.Collect(context.Background(), d); err == nil {
		t.Error("an empty identity is a reached firewall")
	}
}

func TestLoadStaysUnknownWithoutSystemTime(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	c := opnsense.New()
	s.Fail(http.StatusBadGateway, "/system_time")
	checks, err := c.Collect(context.Background(), device(s))
	partialtest.Want(t, err)
	if ck := checks[0]; ck.Key != "opn:system" || ck.State != model.StateUnknown {
		t.Errorf("system %+v", ck)
	}
}

func TestMissingRightsWinOverFailures(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	s.Forbid("/api/wireguard/")
	s.Fail(http.StatusInternalServerError, "/api/ipsec/")
	checks, err := opnsense.New().Collect(context.Background(), device(s))
	partialtest.Want(t, err, "opn:ipsec:")
	for _, ck := range checks {
		if ck.Key == "opn:perm" && (ck.State != model.StateWarn || !strings.HasSuffix(ck.Message, ": WireGuard") || !strings.HasPrefix(ck.Facts["Derzeit nicht lesbar"], "IPsec: ")) {
			t.Errorf("perm %+v", ck)
		}
	}
	if _, err := opnsense.Test(context.Background(), s.Host(), s.Config()); err == nil || !strings.Contains(err.Error(), "IPsec") {
		t.Errorf("connection test: %v", err)
	}
}

// Tunnels and peers with the same description keep different keys in any order of the answer.
func TestDuplicateNames(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	c := opnsense.New()
	d := device(s)
	a, b := `{"ikeid":"1","phase1desc":"Filiale","connected":true}`, `{"ikeid":"2","phase1desc":"Filiale","connected":false}`
	for _, rows := range []string{a + "," + b, b + "," + a} {
		s.Answer("/api/ipsec/", `{"rows":[`+rows+`]}`)
		m := collect(t, c, d)
		if must(t, m, "opn:ipsec:Filiale").State != model.StateOK || must(t, m, "opn:ipsec:Filiale (2)").State != model.StateCrit {
			t.Errorf("tunnels %+v", m)
		}
	}
	a = `{"type":"peer","ifname":"wg","name":"Notebook","public-key":"AAAAAAAAAAAA","peer-status":"online"}`
	b = `{"type":"peer","ifname":"wg","name":"Notebook","public-key":"BBBBBBBBBBBB","peer-status":"stale"}`
	other := `{"type":"peer","ifname":"wg2","name":"Notebook","public-key":"CCCC","peer-status":"online"},{"type":"peer","ifname":"wg2"},{"type":"peer","ifname":"wg2"}`
	for _, rows := range []string{a + "," + b, b + "," + a} {
		s.Answer("/api/wireguard/", `{"rows":[`+rows+`,`+other+`]}`)
		m := collect(t, c, d)
		if must(t, m, "opn:wg:wg/Notebook").State != model.StateOK || must(t, m, "opn:wg:wg/Notebook (BBBBBBBB)").State != model.StateWarn {
			t.Errorf("peers %+v", m)
		}
		must(t, m, "opn:wg:wg2/Notebook")
		n := 0
		for k := range m {
			if strings.HasPrefix(k, "opn:wg:") {
				n++
			}
		}
		if n != 3 {
			t.Errorf("%d peers", n)
		}
	}
}

func TestCutListsAreShown(t *testing.T) {
	s := fakeopnsense.New()
	defer s.Close()
	s.Answer("/api/core/service/search", `{"total":12,"rows":[{"id":"a","running":1}]}`)
	m := collect(t, opnsense.New(), device(s))
	if h := must(t, m, "opn:perm").Facts["Hinweis"]; !strings.HasSuffix(h, "Dienste (1 von 12)") {
		t.Errorf("hint %q", h)
	}
}
