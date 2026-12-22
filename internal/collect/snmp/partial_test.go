package snmp_test

import (
	"errors"
	"net"
	"strconv"
	"strings"
	"syscall"
	"testing"

	"github.com/gosnmp/gosnmp"

	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/fake/fakesnmp"
	"pk95monitoring/internal/model"
)

// TestFailedAreasArePartial breaks one subtree after the other: exactly the checks that vanish
// must be named, whatever the profile.
func TestFailedAreasArePartial(t *testing.T) {
	refused := &net.OpError{Op: "read", Net: "udp", Err: syscall.ECONNREFUSED}
	const (
		syno, sfos, sp = "1.3.6.1.4.1.6574.", "1.3.6.1.4.1.2604.5.1.", "1.3.6.1.4.1.28553.2.1."
		fp             = "1.3.6.1.4.1.4413.1.1"
	)
	for _, tt := range []struct {
		name  string
		dev   *fakesnmp.Device
		cfg   model.SNMPConfig
		oid   string
		err   error
		areas []string
	}{
		{"interfaces", fakesnmp.NewSwitch(8), model.SNMPConfig{}, "1.3.6.1.2.1.31.1.1", fakesnmp.ErrTimeout, []string{"snmp:if:"}},
		{"cpu", fakesnmp.NewNAS(), model.SNMPConfig{}, "1.3.6.1.2.1.25.3.3", fakesnmp.ErrTimeout, []string{"snmp:cpu"}},
		{"storage", fakesnmp.NewNAS(), model.SNMPConfig{}, "1.3.6.1.2.1.25.2.3", fakesnmp.ErrTimeout, []string{"snmp:mem", "snmp:storage:"}},
		{"custom", fakesnmp.NewSwitch(8), model.SNMPConfig{OIDs: []model.CustomOID{{OID: "1.3.6.1.2.1.1.7.0", Name: "x"}}}, "1.3.6.1.2.1.1.7", fakesnmp.ErrTimeout, []string{"snmp:custom:"}},
		{"ups", fakesnmp.NewUPS(), model.SNMPConfig{}, "1.3.6.1.4.1.318.1.1.1.2", fakesnmp.ErrTimeout, []string{"snmp:ups"}},
		{"printer", fakesnmp.NewPrinter(), model.SNMPConfig{}, "1.3.6.1.2.1.25.3.2", fakesnmp.ErrTimeout, []string{"snmp:printer"}},
		{"printer index", fakesnmp.NewPrinter(), model.SNMPConfig{}, "1.3.6.1.2.1.25.3.5", fakesnmp.ErrTimeout, []string{"snmp:printer"}},
		{"toner", fakesnmp.NewPrinter(), model.SNMPConfig{}, "1.3.6.1.2.1.43.11", fakesnmp.ErrTimeout, []string{"snmp:toner:"}},
		{"synology", fakesnmp.NewNAS(), model.SNMPConfig{}, syno + "1.2", fakesnmp.ErrTimeout, []string{"snmp:temp:System", "snmp:disk:", "snmp:raid:"}},
		{"synology disks", fakesnmp.NewNAS(), model.SNMPConfig{}, syno + "2", fakesnmp.ErrTimeout, []string{"snmp:disk:"}},
		{"synology raid", fakesnmp.NewNAS(), model.SNMPConfig{}, syno + "3", snmp.ErrWalkTooLarge, []string{"snmp:raid:"}},
		{"sophos", fakesnmp.NewSophos(), model.SNMPConfig{}, sfos + "2", fakesnmp.ErrTimeout, []string{"snmp:mem", "snmp:storage:Firewall", "snmp:ha", "snmp:lic:", "snmp:vpn:", "snmp:services"}},
		{"sophos licenses", fakesnmp.NewSophos(), model.SNMPConfig{}, sfos + "5", refused, []string{"snmp:lic:"}},
		{"sophos vpn", fakesnmp.NewSophos(), model.SNMPConfig{}, sfos + "6", fakesnmp.ErrTimeout, []string{"snmp:vpn:"}},
		{"sophos services", fakesnmp.NewSophos(), model.SNMPConfig{}, sfos + "3", fakesnmp.ErrTimeout, []string{"snmp:services"}},
		{"securepoint license", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, "1.3.6.1.4.1.28553.1.3", fakesnmp.ErrTimeout, []string{"snmp:lic:UTM"}},
		{"securepoint ucd", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, "1.3.6.1.4.1.2021", fakesnmp.ErrTimeout, []string{"snmp:cpu", "snmp:mem"}},
		{"securepoint ipsec", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "2.1", fakesnmp.ErrTimeout, []string{"snmp:vpn:", "snmp:ipsec-subnets"}},
		{"securepoint subnets", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "2.2", fakesnmp.ErrTimeout, []string{"snmp:ipsec-subnets"}},
		{"securepoint openvpn", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "3", fakesnmp.ErrTimeout, []string{"snmp:ovpn:"}},
		{"securepoint version", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, "1.3.6.1.4.1.28553.1.2", fakesnmp.ErrTimeout, []string{"updates"}},
		{"securepoint wireguard", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "11", fakesnmp.ErrTimeout, []string{"snmp:wg:"}},
		{"securepoint cluster", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "12", fakesnmp.ErrTimeout, []string{"snmp:cluster"}},
		{"securepoint patterns", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "5", fakesnmp.ErrTimeout, []string{"snmp:av", "snmp:services"}},
		{"securepoint services", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "1", fakesnmp.ErrTimeout, []string{"snmp:services"}},
		{"securepoint conntrack", fakesnmp.NewSecurepoint(), model.SNMPConfig{}, sp + "10", fakesnmp.ErrTimeout, []string{"snmp:conntrack"}},
		{"unifi", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".1.1.4", fakesnmp.ErrTimeout, []string{"snmp:cpu", "snmp:mem", "snmp:temp:", "snmp:fan:", "snmp:psu:"}},
		{"unifi sensors", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".43.1.8", fakesnmp.ErrTimeout, []string{"snmp:temp:"}},
		{"unifi sensor state", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".43.1.15", fakesnmp.ErrTimeout, []string{"snmp:temp:"}},
		{"unifi fans", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".43.1.6", fakesnmp.ErrTimeout, []string{"snmp:fan:"}},
		{"unifi psu", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".43.1.7", fakesnmp.ErrTimeout, []string{"snmp:psu:"}},
		{"poe faults", fakesnmp.NewUniFiSwitch(), model.SNMPConfig{}, fp + ".15.1", fakesnmp.ErrTimeout, []string{"snmp:poe"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c, _ := setup(map[string]*fakesnmp.Device{"dev": tt.dev})
			d := device("dev", tt.cfg)
			before := collect(t, c, d)
			tt.dev.Fail(tt.oid, tt.err)
			after := collectPartial(t, c, d, tt.areas...)
			named := func(key string) bool {
				for _, a := range tt.areas {
					if strings.HasPrefix(key, a) {
						return true
					}
				}
				return false
			}
			affected := false
			for key := range before {
				ck, ok := after[key]
				if !ok && !named(key) {
					t.Errorf("%s vanished, not named", key)
				}
				affected = affected || !ok || named(key) && ck.State == model.StateUnknown
			}
			if !affected && tt.name != "securepoint ucd" { // HOST-RESOURCES-MIB answers there as well
				t.Error("no check is affected: the test breaks nothing")
			}
			for key := range after {
				if _, ok := before[key]; !ok {
					t.Errorf("new check %s", key)
				}
			}
			if sys := mustCheck(t, after, "snmp:system"); tt.name != "custom" && sys.State != model.StateUnknown {
				t.Errorf("system %+v", sys)
			}
			tt.dev.Fail(tt.oid, nil)
			collect(t, c, d)
		})
	}
}

// An answer that says "no such object" is a missing MIB, no failure.
func TestMissingMIBIsNoFailure(t *testing.T) {
	d := fakesnmp.NewSophos()
	c, _ := setup(map[string]*fakesnmp.Device{"fw": d})
	d.Fail("1.3.6.1.4.1.2604.5.1.6", errors.New("OID not increasing"))
	if _, ok := collect(t, c, device("fw", model.SNMPConfig{}))["snmp:vpn:Filiale Nord"]; ok {
		t.Error("tunnel without data")
	}
}

// The vendor MIB of a restarting agent comes back later than the rest.
func TestVendorMIBGoneForNow(t *testing.T) {
	nas := fakesnmp.NewNAS()
	c, _ := setup(map[string]*fakesnmp.Device{"nas": nas})
	d := device("nas", model.SNMPConfig{Profile: "nas"})
	collect(t, c, d)
	nas.Hide("1.3.6.1.4.1.6574")
	collectPartial(t, c, d, "snmp:temp:System", "snmp:disk:", "snmp:raid:")
}

// After a restart of the server there is no reliable profile to fall back on: the checks the
// guess does not know are not gone, but only for a while (see maxUnsure).
func TestProfileUnknownAfterRestart(t *testing.T) {
	prn := fakesnmp.NewPrinter()
	c, _ := setup(map[string]*fakesnmp.Device{"prn": prn})
	d := device("prn", model.SNMPConfig{})
	prn.Fail("1.3.6.1.2.1.43.5", fakesnmp.ErrTimeout)
	for range 2 {
		collectPartial(t, c, d, "snmp:")
	}
	collect(t, c, d)
	prn.Fail("1.3.6.1.2.1.43.5", nil)
	mustCheck(t, collect(t, c, d), "snmp:printer")
}

// Rows with the same name keep different keys; the first one keeps its key.
func TestDuplicateNames(t *testing.T) {
	str := func(d *fakesnmp.Device, oid, s string) { d.Set(oid, gosnmp.OctetString, s) }
	for _, tt := range []struct {
		name  string
		dev   *fakesnmp.Device
		setup func(d *fakesnmp.Device)
		keys  []string
	}{
		{"securepoint ipsec", fakesnmp.NewSecurepoint(), func(d *fakesnmp.Device) {
			str(d, "1.3.6.1.4.1.28553.2.1.2.1.1.2.2", "zentrale-lager")
		}, []string{"snmp:vpn:Zentrale-Lager", "snmp:vpn:zentrale-lager (2)"}},
		{"securepoint wireguard", fakesnmp.NewSecurepoint(), func(d *fakesnmp.Device) {
			str(d, "1.3.6.1.4.1.28553.2.1.11.2.1.2.1", "Notebook")
			str(d, "1.3.6.1.4.1.28553.2.1.11.2.1.2.2", "Notebook")
		}, []string{"snmp:wg:Notebook", "snmp:wg:Notebook (2)"}},
		{"sophos ipsec", fakesnmp.NewSophos(), func(d *fakesnmp.Device) {
			str(d, "1.3.6.1.4.1.2604.5.1.6.1.1.1.1.2.3", "Filiale Nord")
		}, []string{"snmp:vpn:Filiale Nord", "snmp:vpn:Filiale Nord (3)"}},
		{"synology disks", fakesnmp.NewNAS(), func(d *fakesnmp.Device) {
			str(d, "1.3.6.1.4.1.6574.2.1.1.2.1", "Disk 1")
		}, []string{"snmp:disk:Disk 1", "snmp:disk:Disk 1 (1)"}},
		{"synology raid", fakesnmp.NewNAS(), func(d *fakesnmp.Device) {
			str(d, "1.3.6.1.4.1.6574.3.1.1.2.0", "Volume 1")
			str(d, "1.3.6.1.4.1.6574.3.1.1.2.1", "Volume 1")
		}, []string{"snmp:raid:Volume 1", "snmp:raid:Volume 1 (1)"}},
	} {
		c, _ := setup(map[string]*fakesnmp.Device{"dev": tt.dev})
		tt.setup(tt.dev)
		m := collect(t, c, device("dev", model.SNMPConfig{})) // fails on a duplicate key
		for _, k := range tt.keys {
			if _, ok := m[k]; !ok {
				t.Errorf("%s: %s missing", tt.name, k)
			}
		}
	}
}

func TestStorageCapIsShown(t *testing.T) {
	nas := fakesnmp.NewNAS()
	c, _ := setup(map[string]*fakesnmp.Device{"nas": nas})
	for i := range 40 {
		idx := "." + strconv.Itoa(1000+i)
		const e = "1.3.6.1.2.1.25.2.3.1."
		nas.Set(e+"2"+idx, gosnmp.ObjectIdentifier, ".1.3.6.1.2.1.25.2.1.4")
		nas.Set(e+"3"+idx, gosnmp.OctetString, "/share"+strconv.Itoa(i))
		nas.Set(e+"4"+idx, gosnmp.Integer, 4096)
		nas.Set(e+"5"+idx, gosnmp.Integer, 1000)
		nas.Set(e+"6"+idx, gosnmp.Integer, 10+i)
	}
	sys := mustCheck(t, collect(t, c, device("nas", model.SNMPConfig{})), "snmp:system")
	if f := sys.Facts["Speicherbereiche"]; !strings.HasPrefix(f, "32 von 4") || !strings.HasSuffix(f, "erfasst (Obergrenze 32)") {
		t.Errorf("fact %q", f)
	}
}
