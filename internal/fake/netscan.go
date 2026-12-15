package fake

import (
	"context"
	"time"

	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/netscan"
)

// demoNetwork is what a scan of the demo's networks finds: the demo servers (already
// monitored through their agents) and devices that are not monitored yet.
var demoNetwork = map[string]netscan.Host{
	"192.168.10.1": {Name: "fw.muster.internal", Ports: []int{netscan.PortDNS, netscan.PortHTTPS}, Title: "Sophos Firewall",
		SNMP: &netscan.SNMPInfo{Descr: "Sophos XGS 2100 SFOS 21.0.1", ObjectID: "1.3.6.1.4.1.2604.5", Name: "fw"}},
	"192.168.10.11": {Name: "dc01.muster.internal", Ping: true, Ports: []int{netscan.PortDNS, netscan.PortSMB, netscan.PortRDP, netscan.PortWinRM}},
	"192.168.10.12": {Name: "fs01.muster.internal", Ping: true, Ports: []int{netscan.PortSMB, netscan.PortRDP, netscan.PortWinRM}},
	"192.168.10.15": {Name: "hv01.muster.internal", Ping: true, Ports: []int{netscan.PortSMB, netscan.PortRDP, netscan.PortWinRM}},
	"192.168.10.16": {Name: "sql01.muster.internal", Ping: true, Ports: []int{netscan.PortSMB, netscan.PortMSSQL, netscan.PortRDP, netscan.PortWinRM}},
	"192.168.10.21": {Name: "web01.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortHTTP, netscan.PortHTTPS}, Title: "Muster GmbH"},
	"192.168.10.22": {Name: "db01.muster.internal", Ping: true, Ports: []int{netscan.PortSSH}},
	"192.168.10.25": {Name: "ilo-srv02.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP, netscan.PortHTTPS}, Redfish: "HPE iLO 6",
		Title: "iLO: ilo-srv02", Cert: "ilo-srv02, ausgestellt von Hewlett Packard Enterprise"},
	"192.168.10.2": {Name: "sw-serverraum.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortHTTPS},
		SNMP: &netscan.SNMPInfo{Descr: "HP J9772A 2530-48G-PoE+ Switch, revision YA.16.11.0012", ObjectID: "1.3.6.1.4.1.11.2.3.7.11.155"}},
	"192.168.10.3": {Name: "usw-technik.muster.internal", Ping: true, Ports: []int{netscan.PortSSH},
		SNMP: &netscan.SNMPInfo{Descr: "UniFi USW-Pro-24-PoE, 7.1.26", ObjectID: "1.3.6.1.4.1.4413"}},
	"192.168.10.5": {Name: "usv-serverraum.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP},
		SNMP: &netscan.SNMPInfo{Descr: "APC Web/SNMP Management Card (MB:v4.1.0 PF:v6.9.6 PN:apc_hw05_aos_696.bin)", ObjectID: "1.3.6.1.4.1.318.1.3.27"}},
	"192.168.10.20": {Name: "drucker-empfang.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP, netscan.PortIPP, netscan.PortJetDir},
		SNMP: &netscan.SNMPInfo{Descr: "HP LaserJet Pro M404dn", ObjectID: "1.3.6.1.4.1.11.2.3.9.1"}},
	"192.168.10.30": {Name: "nas-sicherung.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortHTTPS, netscan.PortSynology},
		SNMP: &netscan.SNMPInfo{Descr: "Linux DS920plus 5.10.55+ #72806 SMP", ObjectID: "1.3.6.1.4.1.6574.1"}},
	"192.168.10.35": {Name: "drucker-buero.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP, netscan.PortIPP, netscan.PortJetDir},
		SNMP: &netscan.SNMPInfo{Descr: "KYOCERA Document Solutions Printing System ECOSYS M5526cdn", ObjectID: "1.3.6.1.4.1.1347.41"}},
	"192.168.10.31": {Name: "drucker-lager.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP, netscan.PortIPP, netscan.PortJetDir}, Title: "Brother HL-L2350DW"},
	"192.168.10.40": {Name: "pc-empfang.muster.internal", Ping: true, Ports: []int{netscan.PortSMB, netscan.PortRDP}},
	"192.168.10.41": {Name: "srv-dms.muster.internal", Ping: true, Ports: []int{netscan.PortSMB, netscan.PortMSSQL, netscan.PortRDP, netscan.PortWinRM}},
	"192.168.10.50": {Name: "nas-archiv.muster.internal", Ping: true, Ports: []int{netscan.PortHTTP, netscan.PortHTTPS, netscan.PortSynology}, Title: "nas-archiv - Synology DiskStation"},
	"192.168.10.60": {Ping: true, Ports: []int{netscan.PortHTTP},
		SNMP: &netscan.SNMPInfo{Descr: "APC Web/SNMP Management Card (MB:v4.1.0 PF:v6.9.6 PN:apc_hw05_aos_696.bin)", ObjectID: "1.3.6.1.4.1.318.1.3.27", Name: "usv-buero"}},
	"192.168.10.70": {Name: "unifi-filiale.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortHTTP, netscan.PortHTTPS}, Title: "UniFi OS"},
	"192.168.10.80": {Name: "backup-pi.muster.internal", Ping: true, Ports: []int{netscan.PortSSH}},
	"192.168.10.250": {Name: "utm-lager.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortHTTPS}, Title: "Securepoint UTM",
		SNMP: &netscan.SNMPInfo{Descr: "Securepoint UTM 14.0.2 Linux", Name: "utm-lager"}},
	"192.168.10.200": {Name: "opnsense-filiale2.muster.internal", Ping: true, Ports: []int{netscan.PortDNS, netscan.PortHTTP, netscan.PortHTTPS}, Title: "Login | OPNsense"},
	"192.168.10.90":  {Ping: true},
	"192.168.10.51":  {Name: "pve1.muster.internal", Ping: true, Ports: []int{netscan.PortSSH, netscan.PortPVE}, Title: "pve1 - Proxmox Virtual Environment"},
}

// demoScan simulates a scan of demoNetwork; it takes a few seconds so the progress shows.
func demoScan(ctx context.Context, o netscan.Options) []netscan.Host {
	var out []netscan.Host
	step := 4 * time.Second / time.Duration(max(len(o.Addrs), 1))
	if netguard.Locked() { // public demo: the scan runs once, before the start
		step = 0
	}
	for i, a := range o.Addrs {
		select {
		case <-ctx.Done():
			return out
		case <-time.After(step):
		}
		if h, ok := demoNetwork[a.String()]; ok {
			h.IP = a.String()
			if h.Ports == nil {
				h.Ports = []int{}
			}
			if h.Name == "" && h.SNMP != nil {
				h.Name = h.SNMP.Name
			}
			netscan.Classify(&h)
			out = append(out, h)
		}
		if o.Progress != nil {
			o.Progress(i+1, len(o.Addrs))
		}
	}
	return out
}
