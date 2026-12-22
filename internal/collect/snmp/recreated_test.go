package snmp_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/fake/fakesnmp"
	"pk95monitoring/internal/model"
)

// A tunnel switched off and on again gets a new ifIndex, the old row stays as disabled: it is
// still one port, and a watched one is not reported as down.
func TestRecreatedInterface(t *testing.T) {
	for _, watch := range []bool{false, true} {
		sw := fakesnmp.NewSwitch(8)
		c, clk := setup(map[string]*fakesnmp.Device{"sw": sw})
		cfg := model.SNMPConfig{}
		if watch {
			cfg.Interfaces = []string{"Gi1/0/2"}
		}
		d := device("sw", cfg)
		ports := func(checks map[string]model.Check) (out []string) {
			for k := range checks {
				if strings.HasPrefix(k, "snmp:if:") {
					out = append(out, k)
				}
			}
			slices.Sort(out)
			return out
		}
		before := ports(collect(t, c, d))

		sw.RecreatePort(2, 901)
		clk.advance(60 * time.Second)
		collect(t, c, d)
		clk.advance(60 * time.Second)
		now := collect(t, c, d)
		if got := ports(now); !slices.Equal(got, before) {
			t.Fatalf("watch %v: ports %v, want %v", watch, got, before)
		}
		ck := mustCheck(t, now, "snmp:if:Gi1/0/2")
		if _, ok := metric(ck, "if.rx"); !ok || ck.State != model.StateOK || !strings.HasPrefix(ck.Message, "Verbunden") {
			t.Errorf("watch %v: %+v", watch, ck)
		}

		// again, and then left off: only the newest row counts
		sw.RecreatePort(901, 902)
		sw.SetPortEnabled(902, false)
		clk.advance(60 * time.Second)
		now = collect(t, c, d)
		if got := ports(now); !slices.Equal(got, before) {
			t.Fatalf("watch %v, off: ports %v, want %v", watch, got, before)
		}
		if ck := mustCheck(t, now, "snmp:if:Gi1/0/2"); (ck.State == model.StateCrit) != watch {
			t.Errorf("watch %v, off: %+v", watch, ck)
		}
	}
}
