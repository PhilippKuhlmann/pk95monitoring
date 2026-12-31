// Package fake is the demo mode (PK95MON_DEMO=1, and the public demo PK95_DEMO=1, see
// public.go): it wires a simulated Proxmox VE cluster
// (fakepve), simulated SNMP devices (fakesnmp, incl. a UniFi PoE switch), a UniFi UPS on a
// simulated NUT server (fakenut), a local web server for network checks and five simulated
// agents (one attached to the Proxmox cluster) into the engine, and back-fills a week of
// history so the charts have data (also for demo devices added to an existing database).
package fake

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/aiproto"
	"pk95monitoring/internal/collect/netcheck"
	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/fake/fakegraph"
	"pk95monitoring/internal/fake/fakehetzner"
	"pk95monitoring/internal/fake/fakenut"
	"pk95monitoring/internal/fake/fakeopnsense"
	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/fake/fakepve"
	"pk95monitoring/internal/fake/fakeredfish"
	"pk95monitoring/internal/fake/fakesnmp"
	"pk95monitoring/internal/fake/fakeunifi"
	"pk95monitoring/internal/fake/fakeveeam"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Demo device groups (shown in the UI).
const (
	groupServer = "Server"
	groupNet    = "Netzwerk"
	groupPeri   = "Peripherie"
	groupWeb    = "Webdienste"
	groupInfra  = "Infrastruktur"
	groupCloud  = "Cloud"
)

// Simulated SNMP hosts.
const (
	hostSwitch  = "192.168.10.2"
	hostUniFi   = "192.168.10.3"
	hostUPS     = "192.168.10.5"
	hostPrinter = "192.168.10.20"
	hostNAS     = "192.168.10.30"
	hostSophos  = "192.168.10.1"
	hostUTM     = "192.168.10.250"
)

// BackfillDays is the history written on the first start, PublicBackfillDays the one of the
// public demo (tests shorten them).
var BackfillDays, PublicBackfillDays = 7, 30

func historyDays(c *core.Core) int {
	if c.Opt.Public {
		return PublicBackfillDays
	}
	return BackfillDays
}

// DiscoveryAfter is when the simulated cluster gets a new VM and loses a container.
var DiscoveryAfter = 3 * time.Minute

// ReportEvery is the report interval of the simulated agents.
var ReportEvery = 30 * time.Second

const keyBackfill = "demo.backfill" // settings key: time of the back-fill

// Setup adds the demo devices to c (creating them when missing) and starts the simulations.
// Call it after core.New and before c.Run; stop ends the simulations.
func Setup(c *core.Core) (stop func(), err error) {
	pve := fakepve.New()
	pve.AddGuest(204, "monitoring", "pve1", "lxc")  // where the monitoring runs, see createLocation
	pve.SetReplicationStopped("105-0", 5*time.Hour) // late without any error
	pve.SetLastBackup(102, 0.28, 0)                 // a disk is missing in the latest backup
	pve.SetLastBackup(104, 0, 95*time.Minute)       // took much longer than usual
	devs := map[string]*fakesnmp.Device{
		hostSwitch:  fakesnmp.NewSwitch(24),
		hostUniFi:   fakesnmp.NewUniFiSwitch(),
		hostUPS:     fakesnmp.NewUPS(),
		hostPrinter: fakesnmp.NewPrinter(),
		hostNAS:     fakesnmp.NewNAS(),
		hostSophos:  fakesnmp.NewSophos(),
		hostUTM:     fakesnmp.NewSecurepoint(),
	}
	fakeDial := fakesnmp.Dialer(devs)
	realDial := c.SNMP.Dial
	if realDial == nil {
		realDial = snmp.Dial
	}
	c.SNMP.Dial = func(ctx context.Context, host string, cfg model.SNMPConfig, timeout time.Duration) (snmp.Session, error) {
		if _, ok := devs[host]; ok {
			return fakeDial(ctx, host, cfg, timeout)
		}
		return realDial(ctx, host, cfg, timeout)
	}

	ups := fakenut.New(map[string]map[string]string{demoUPSName: fakenut.UniFiUPS()})
	ups.SetDesc(demoUPSName, "UniFi UPS 2U")
	ups.EnableDrift()

	vbr := fakeveeam.New()
	pbsSrv := fakepbs.New()
	bmc := fakeredfish.New()
	graph := fakegraph.New()
	udm := fakeunifi.New()
	opn := fakeopnsense.New()
	c.Scanner = demoScan // the demo's networks are simulated
	// The demo's Microsoft 365 tenant is simulated; real tenants added in the demo would be
	// asked there too.
	c.M365.LoginURL, c.M365.GraphURL = graph.URL(), graph.URL()
	c.Graph.Login, c.Graph.API = graph.URL(), graph.URL()+"/v1.0"
	graph.TypeAfter(8 * time.Second) // nobody can type in the code of a simulated Microsoft
	web := httptest.NewTLSServer(http.HandlerFunc(demoPage))
	plain := httptest.NewServer(http.HandlerFunc(demoPage))
	closeAll := func() {
		web.Close()
		plain.Close()
		pve.Close()
		ups.Close()
		vbr.Close()
		pbsSrv.Close()
		bmc.Close()
		graph.Close()
		udm.Close()
		opn.Close()
	}

	netcheck.SetRDAPBootstrap("http://" + place(c, "rdap.example", 80, plain.Listener.Addr()).addr() + "/rdap/dns.json")
	now := time.Now()
	agents := demoAgents(now)
	if c.Opt.Public {
		prepareAgents(agents, now)
		netcheck.SetPing(demoPing)
	}
	if err := createDevices(c, pve, ups, vbr, pbsSrv, bmc, udm, opn, web, plain, agents, now); err != nil {
		closeAll()
		return nil, err
	}
	growth := map[string]float64{}
	for store, rate := range pbsSrv.Growth() {
		growth["pbs:ds:"+store] = rate
	}
	if err := backfill(c, agents, now, growth); err != nil {
		log.Printf("demo: back-fill: %v", err)
	}
	// core.New looked for growing storages before there was a history; the next run is in an hour.
	if err := c.UpdateForecasts(); err != nil {
		log.Printf("demo: forecast: %v", err)
	}
	firstStart := false
	if c.Opt.Public {
		replayPast(c, agents, pve, now)
		if err := demoBackups(c, now); err != nil {
			log.Printf("demo: backups: %v", err)
		}
	} else {
		boards, err := c.Boards()
		firstStart = err == nil && len(boards) == 0
		createWindows(c)
		createStatusPage(c, now)
		createBoards(c)
	}

	ctx, cancel := context.WithCancel(context.Background())
	var wg sync.WaitGroup
	report := func() {
		for _, a := range agents {
			if _, err := c.IngestReport(a.id, a.report(c, time.Now())); err != nil && !errors.Is(err, store.ErrNotFound) {
				log.Printf("demo: report %s: %v", a.name, err)
			}
		}
	}
	report()
	demoAnomalies(c)
	if c.Opt.Public {
		demoReview(c)
	}
	wg.Go(func() {
		t := time.NewTicker(ReportEvery)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				report()
			}
		}
	})
	wg.Go(func() {
		for i := 0; firstStart && i < 60 && !createLocation(c); i++ {
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
		}
		if firstStart { // the devices were polled by now
			demoReview(c)
		}
	})
	// Discovery: a few minutes in, a new VM appears and a container is deleted, so the
	// device page shows "Neu gefunden" and "Verschwunden".
	wg.Go(func() {
		if c.Opt.Public {
			return // already happened, see replayPast
		}
		select {
		case <-ctx.Done():
		case <-time.After(DiscoveryAfter):
			pve.AddGuest(108, "build01", "pve2", "qemu")
			pve.RemoveGuest(203)
		}
	})
	var once sync.Once
	return func() {
		once.Do(func() {
			cancel()
			wg.Wait()
			closeAll()
			if c.Opt.Public {
				netcheck.SetPing(nil)
			}
		})
	}, nil
}

// demoAnomalies looks for the unusual values of the back-filled history and has one explained, as if
// the AI add-on had been asked. A real one can be connected to the demo (PK95AI_DEMO=1).
func demoAnomalies(c *core.Core) {
	if list, err := c.St.AIAnalyses(0, 1); err != nil || len(list) > 0 {
		return
	}
	s := c.Settings()
	s.AI.Enabled, s.AI.SendAlerts, s.AI.SendBackups, s.AI.SendMessages = true, true, true, true
	if errs, err := c.SaveSettings(s); err != nil || len(errs) > 0 {
		log.Printf("demo: ai settings: %v %v", errs, err)
	}
	if err := c.FindAnomalies(); err != nil {
		log.Printf("demo: anomalies: %v", err)
		return
	}
	now := time.Now()
	list, err := c.St.Anomalies(now.AddDate(0, 0, -7).Unix(), now.Unix(), 100)
	if err != nil {
		log.Printf("demo: anomalies: %v", err)
		return
	}
	i := slices.IndexFunc(list, func(a store.Anomaly) bool {
		return a.DeviceID == "demo-fs01" && a.Kind == store.AnomalyHours && a.Metric == "net.tx"
	})
	if i < 0 {
		return
	}
	demoAnswer(c, core.AITopic{Anomaly: list[i].ID}, aiproto.Model{ID: aiproto.DefaultModel, Input: .10, Cached: .025, Output: .40}, 180, 4300)
}

// demoReview has the whole demo reviewed and one of its alerts explained once.
func demoReview(c *core.Core) {
	if open, err := c.St.ActiveAlerts(); err == nil {
		i := slices.IndexFunc(open, func(a model.Alert) bool { return a.DeviceID == "demo-pve" && a.CheckKey == "pve:bak:102" })
		if i >= 0 {
			if asked, err := c.St.AlertAIAnalyses([]int64{open[i].ID}); err == nil && len(asked) == 0 {
				demoAnswer(c, core.AITopic{Alert: open[i].ID}, aiproto.Model{ID: aiproto.DefaultModel, Input: .10, Cached: .025, Output: .40}, 210, 5100)
			}
		}
	}
	if list, err := c.St.AIReviews(1); err == nil && len(list) == 0 {
		demoAnswer(c, core.AITopic{}, aiproto.Model{ID: aiproto.DefaultReviewModel, Input: .63, Cached: .158, Output: 2.52}, 900, 21400)
	}
}

func demoAnswer(c *core.Core, topic core.AITopic, m aiproto.Model, thought int, ms int64) {
	if err := c.ExampleAI(context.Background(), topic, m, "demo", func(messages []store.AIMessage) aiproto.Result {
		r := aiproto.Result{Text: fakehetzner.Write(messages[len(messages)-1].Content), DurationMS: ms}
		for _, x := range messages {
			r.Usage.Input += fakehetzner.Tokens(x.Content)
		}
		r.Usage.Reasoning = thought
		r.Usage.Output = fakehetzner.Tokens(r.Text) + thought
		return r
	}); err != nil {
		log.Printf("demo: analysis: %v", err)
	}
}

// createWindows adds two maintenance windows on the first demo start.
func createWindows(c *core.Core) {
	if len(c.Windows()) > 0 {
		return
	}
	for _, w := range []core.MaintWindow{
		{Name: "Patchday Server", Enabled: true, Repeat: core.RepeatMonthly, Week: 2, Weekdays: []int{2}, Offset: 2,
			Start: "22:00", Minutes: 240, Folders: []string{groupServer}, Note: "Windows-Updates, Neustarts erlaubt"},
		{Name: "Neustart Netzwerk", Enabled: true, Repeat: core.RepeatWeekly, Weekdays: []int{0}, Start: "04:00", Minutes: 30,
			Folders: []string{groupNet}},
	} {
		if _, errs, err := c.SaveWindow(w); err != nil || len(errs) > 0 {
			log.Printf("demo: window %s: %v %v", w.Name, errs, err)
		}
	}
}

// createLocation puts the monitoring into a container of the cluster, which has to be polled first,
// and the website into the internet: here it is a server of the demo itself. It reports whether
// that worked.
func createLocation(c *core.Core) bool {
	if errs, err := c.ChangeMap(core.MapChange{Places: map[string]string{"demo-web": core.PlaceInternet}}); err != nil || len(errs) > 0 {
		return false
	}
	s := c.Settings()
	s.Location = core.LocationSettings{Device: "demo-pve", Guest: "pve:ct:204"}
	errs, err := c.SaveSettings(s)
	return err == nil && len(errs) == 0
}

// createBoards adds four dashboards on the first demo start.
func createBoards(c *core.Core) {
	if list, err := c.Boards(); err != nil || len(list) > 0 {
		return
	}
	servers := []string{"demo-dc01", "demo-fs01", "demo-db01", "demo-sql01", "demo-hv01", "demo-pve1"}
	hardware := []string{"demo-idrac"}
	warn, crit := 70.0, 85.0
	for _, b := range []core.Board{
		{Name: "Hardware-Server", Tiles: []core.Tile{
			{Kind: core.TileText, Text: "Serverraum Köln\nWartung jeden zweiten Dienstag ab 20 Uhr", W: 18, H: 5},
			{Kind: core.TileClock, Show: []string{"seconds", "live"}, X: 18, W: 6, H: 5},
			{Title: "CPU-Auslastung", Kind: core.TileColumn, Metric: "cpu.usage", Devices: servers, Group: core.GroupDevice, Sort: "name", X: 0, Y: 5, W: 12, H: 16},
			{Title: "Arbeitsspeicher", Kind: core.TileBar, Metric: "mem.usage", Devices: servers, Group: core.GroupDevice, X: 12, Y: 5, W: 12, H: 16},
			{Title: "Vollste Festplatten", Kind: core.TileDonut, Metric: "disk.usage", Devices: servers, Limit: 6, X: 0, Y: 21, W: 12, H: 16},
			{Title: "Belegter Speicher je Server", Kind: core.TilePie, Metric: "disk.used", Devices: servers, Group: core.GroupDevice, Agg: "sum", X: 12, Y: 21, W: 12, H: 16},
			{Title: "CPU-Verlauf", Kind: core.TileLine, Metric: "cpu.usage", Devices: servers, Group: core.GroupDevice, Limit: 6, X: 0, Y: 37, W: 24, H: 16},
			{Title: "Temperaturen", Kind: core.TileGauge, Metric: "temp", Devices: hardware, X: 0, Y: 53, W: 12, H: 14, Warn: &warn, Crit: &crit},
			{Title: "Höchste CPU-Auslastung heute", Kind: core.TileNumber, Metric: "cpu.usage", Devices: servers, Group: core.GroupAll, Stat: "max", X: 12, Y: 53, W: 6, H: 14},
			{Title: "Leistungsaufnahme", Kind: core.TileNumber, Metric: "power.watts", Devices: hardware, X: 18, Y: 53, W: 6, H: 14},
			{Title: "Abstand zur Grenze", Kind: core.TileScale, Metric: "disk.usage", Devices: servers, Limit: 6, X: 0, Y: 67, W: 24, H: 14},
		}},
		{Name: "Netzwerk", Tiles: []core.Tile{
			{Title: "Antwortzeiten", Kind: core.TileBar, Metric: "ping.rtt", X: 0, Y: 0, W: 10, H: 16},
			{Title: "Empfangen je Gerät", Kind: core.TileDonut, Metric: "if.rx", Folders: []string{groupNet}, Group: core.GroupDevice, Agg: "sum", Stat: "avg", X: 10, Y: 0, W: 14, H: 16},
			{Title: "Datenverkehr", Kind: core.TileLine, Metric: "if.rx", Folders: []string{groupNet}, Limit: 5, X: 0, Y: 16, W: 24, H: 16},
		}},
		{Name: "Störungen", Tiles: []core.Tile{
			{Kind: core.TileStatus, Show: []string{"online", "offline", "ok", "warn", "crit"}, W: 24, H: 5},
			{Kind: core.TileOutlook, Show: []string{"backups", "storage", "expiry", "updates"}, Y: 5, W: 24, H: 5},
			{Kind: core.TileProblems, Show: []string{"offline", "crit", "warn"}, Y: 10, W: 24, H: 18},
			{Kind: core.TileEvents, Show: []string{"info"}, Y: 28, W: 24, H: 14},
		}},
		{Name: "Netzwerkkarte", Tiles: []core.Tile{{Kind: core.TileMap, W: 24, H: 30}}},
	} {
		if _, errs, err := c.SaveBoard(b); err != nil || len(errs) > 0 {
			log.Printf("demo: dashboard %s: %v %v", b.Name, errs, err)
		}
	}
}

// createStatusPage sets up two status pages (30 days, 24 hours) on the first demo start: services from the demo
// devices, the two maintenance windows announced and a few past problems for the history.
func createStatusPage(c *core.Core, now time.Time) {
	if len(c.StatusPages()) > 0 {
		return
	}
	p := core.StatusPage{Name: "Letzte 30 Tage", Range: core.StatusMonth, Enabled: true, Token: "demo", Title: "IT-Status Muster GmbH",
		Intro: "Bei Störungen erreichen Sie uns unter 0221 4710-100 oder support@muster.example.",
		Components: []core.StatusComponent{
			{Name: "Anmeldung und Benutzerkonten", Note: "Windows-Anmeldung, Kennwörter", Mode: core.StatusAll, Devices: []string{"demo-dc01"},
				Checks: []core.StatusCheck{{Group: "Active Directory"}}},
			{Name: "Dateiablage", Note: "Laufwerke S: und P:", Devices: []string{"demo-fs01", "demo-nas"}},
			{Name: "Warenwirtschaft", Note: "ERP und Datenbank", Devices: []string{"demo-hv01", "demo-db01"}},
			{Name: "Webseite", Note: "www.muster.example", Devices: []string{"demo-web", "demo-web01"}},
			{Name: "Netzwerk und Internet", Folders: []string{groupNet}},
			{Name: "Drucken", Mode: core.StatusAll, Devices: []string{"demo-printer"}},
		}}
	if _, errs, err := c.SaveStatusPage(p); err != nil || len(errs) > 0 {
		log.Printf("demo: status page: %v %v", errs, err)
		return
	}
	p.Name, p.Range, p.Token = "Letzte 24 Stunden", core.StatusDay24, "demo-24h"
	if _, errs, err := c.SaveStatusPage(p); err != nil || len(errs) > 0 {
		log.Printf("demo: status page: %v %v", errs, err)
	}
	for _, w := range c.Windows() {
		if (w.Name == "Patchday Server" || w.Name == "Neustart Netzwerk") && !w.Public {
			w.MaintWindow.Public = true
			if _, errs, err := c.SaveWindow(w.MaintWindow); err != nil || len(errs) > 0 {
				log.Printf("demo: window %s: %v %v", w.Name, errs, err)
			}
		}
	}
	if c.Opt.Public {
		return // replayPast has a longer history
	}
	for _, p := range pastProblems[len(pastProblems)-4:] {
		a := p.alert(now)
		id, err := c.St.OpenAlert(a)
		if err == nil {
			err = c.St.CloseAlert(id, a.Ended)
		}
		if err != nil {
			log.Printf("demo: alert %s: %v", a.DeviceID, err)
		}
	}
}

// demoPage is the web site of the network checks.
func demoPage(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/rdap/") {
		demoRDAP(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprint(w, `<!doctype html><html lang="de"><head><title>Muster GmbH</title></head>
<body><h1>Willkommen bei der Muster GmbH</h1><p>Demo-Seite von PK95 Monitoring.</p></body></html>`)
}

// demoRDAP is the domain registry of the demo (RDAP): muster.example expires in 26 days,
// muster-shop.example is registered without a published date (as at DENIC).
func demoRDAP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/rdap+json")
	base := "http://" + r.Host + "/rdap/"
	switch r.URL.Path {
	case "/rdap/dns.json":
		fmt.Fprintf(w, `{"services":[[["example"],[%q]]]}`, base)
	case "/rdap/domain/muster.example":
		exp := time.Now().AddDate(0, 0, 26).Add(2 * time.Hour).UTC().Format(time.RFC3339)
		fmt.Fprintf(w, `{"status":["client transfer prohibited"],"events":[{"eventAction":"registration","eventDate":"2012-03-01T09:00:00Z"},
			{"eventAction":"expiration","eventDate":%q}],"entities":[{"roles":["registrar"],"vcardArray":["vcard",[["fn",{},"text","Demo Registrar AG"]]]}]}`, exp)
	case "/rdap/domain/muster-shop.example":
		fmt.Fprint(w, `{"status":["active"],"events":[{"eventAction":"last changed","eventDate":"2025-06-01T10:00:00Z"}]}`)
	default:
		http.NotFound(w, r)
	}
}

// demoUPSName is the UPS name on the simulated NUT server.
const demoUPSName = "ups"

// createDevices adds missing demo devices. The Proxmox cluster, the NUT UPS and the web site
// are updated on every start because the simulated servers get new ports and certificates.
func createDevices(c *core.Core, pve *fakepve.Server, ups *fakenut.Server, vbr *fakeveeam.Server, pbsSrv *fakepbs.Server, bmc *fakeredfish.Server, demoUniFi *fakeunifi.Server, demoOPNsense *fakeopnsense.Server, web, plain *httptest.Server, agents []*simAgent, now time.Time) error {
	ts := now.Unix()
	// New demo devices date back to the start of the back-filled history, so reports and the
	// status page history cover it.
	created := now.AddDate(0, 0, -max(historyDays(c), 0)).Unix()
	keep := func(id string, d model.Device) model.Device {
		d.DependsOn = demoDepends[id]
		// Keep what the user changed in the UI (name, group, thresholds …).
		if old, err := c.Device(id); err == nil {
			if old.Proxmox != nil && d.Proxmox != nil {
				d.Proxmox.WatchGuests, d.Proxmox.IgnoreGuests = old.Proxmox.WatchGuests, old.Proxmox.IgnoreGuests
			}
			old.Host, old.Proxmox, old.Updated = d.Host, d.Proxmox, ts
			if d.NUT != nil {
				if old.NUT == nil {
					old.NUT = d.NUT
				}
				old.NUT.Port = d.NUT.Port
			}
			if d.Veeam != nil {
				old.Veeam = d.Veeam // new port and certificate on every start
			}
			if d.PBS != nil {
				old.PBS = d.PBS
			}
			if d.Redfish != nil {
				old.Redfish = d.Redfish
			}
			if d.M365 != nil {
				old.M365 = d.M365
			}
			if d.UniFi != nil {
				old.UniFi = d.UniFi // new port and certificate on every start
			}
			if d.OPNsense != nil {
				old.OPNsense = d.OPNsense
			}
			if d.Type == model.TypeNet {
				old.Checks = d.Checks
			}
			return old
		}
		return d
	}

	cfg := pve.Config()
	at := place(c, "192.168.10.51", 8006, tcpAddr(pve.Host(), pve.Port()))
	cfg.Port = at.port
	pd := model.Device{ID: "demo-pve", Name: "Proxmox-Cluster", Type: model.TypeProxmox, Host: at.host,
		Group: groupServer, Enabled: true, Interval: 30, Proxmox: &cfg,
		Notes: "Simulierter Cluster mit drei Knoten (Demo).", Created: created, Updated: ts}
	if err := c.ImportDevice(keep(pd.ID, pd)); err != nil {
		return err
	}

	snmpDev := func(id, name, host, group, profile string) model.Device {
		return model.Device{ID: id, Name: name, Type: model.TypeSNMP, Host: host, Group: group, Enabled: true,
			Interval: 30, SNMP: &model.SNMPConfig{Version: "2c", Port: 161, Community: "public", Profile: profile},
			Created: created, Updated: ts}
	}
	// The switch alarms only when one of its named ports (uplink, servers, NAS, UPS) loses
	// its link; the free ports at the end are down and stay OK ("Kein Link").
	sw := snmpDev("demo-switch", "Switch Serverraum", hostSwitch, groupNet, snmp.ProfileAuto)
	sw.SNMP.Interfaces = slices.Clone(demoLinkPorts)
	// The UniFi switch (profile detected automatically) powers access points, cameras and
	// phones over PoE; it alarms when a server, the NAS, the gateway or an uplink loses its link.
	usw := snmpDev("demo-unifi", "UniFi-Switch Technik", hostUniFi, groupNet, snmp.ProfileAuto)
	usw.SNMP.Interfaces = slices.Clone(demoUniFiLinkPorts)
	usw.Notes = "Simulierter UniFi USW-Pro-24-PoE (Demo): PoE, LLDP-Nachbarn, Lüfter und Temperaturen."
	add := func(d model.Device) error {
		d.DependsOn = demoDepends[d.ID]
		return importOrUpgrade(c, d, ts)
	}
	for _, d := range []model.Device{
		sw,
		usw,
		snmpDev("demo-ups", "USV Serverraum", hostUPS, groupServer, snmp.ProfileAuto),
		snmpDev("demo-printer", "Drucker Empfang", hostPrinter, groupPeri, snmp.ProfileAuto),
		snmpDev("demo-nas", "NAS Sicherung", hostNAS, groupServer, snmp.ProfileAuto),
		withNotes(snmpDev("demo-sophos", "Firewall Zentrale", hostSophos, groupNet, snmp.ProfileAuto),
			"Simulierte Sophos XGS 2100 (Demo, SNMP): HA-Cluster, drei IPsec-Tunnel, Web Protection läuft in 20 Tagen ab."),
		withNotes(snmpDev("demo-securepoint", "Firewall Lager", hostUTM, groupNet, snmp.ProfileAuto),
			"Simulierte Securepoint UTM 14 (Demo, SNMP): Cluster-Master, zwei IPsec-Tunnel mit drei Subnetzpaaren, WireGuard, Lizenz noch 120 Tage."),
	} {
		if err := add(d); err != nil {
			return err
		}
	}

	at = place(c, "192.168.10.6", 3493, tcpAddr(ups.Host(), ups.Port()))
	nd := model.Device{ID: "demo-nut", Name: "USV Technik (UniFi)", Type: model.TypeNUT, Host: at.host, Group: groupInfra,
		Enabled: true, Interval: 30, Created: created, Updated: ts,
		Notes: "Simulierte UniFi UPS 2U am NUT-Server (Demo).",
		NUT:   &model.NUTConfig{Port: at.port, UPS: demoUPSName}}
	if err := c.ImportDevice(keep(nd.ID, nd)); err != nil {
		return err
	}

	vcfg := vbr.Config()
	at = place(c, "192.168.10.17", 9419, tcpAddr(vbr.Host(), vcfg.Port))
	vcfg.Port = at.port
	vd := model.Device{ID: "demo-veeam", Name: "Veeam Backup", Type: model.TypeVeeam, Host: at.host, Group: groupServer,
		Enabled: true, Interval: 60, Created: created, Updated: ts, Veeam: &vcfg,
		Notes: "Simulierter Veeam Backup & Replication 12 (Demo): Jobs mit Erfolg, Warnung und Fehler, zwei Repositories."}
	if err := c.ImportDevice(keep(vd.ID, vd)); err != nil {
		return err
	}

	pcfg := pbsSrv.Config()
	at = place(c, "192.168.10.54", 8007, tcpAddr(pbsSrv.Host(), pcfg.Port))
	pcfg.Port = at.port
	bd := model.Device{ID: "demo-pbs", Name: "Backup-Server (PBS)", Type: model.TypePBS, Host: at.host, Group: groupServer,
		Enabled: true, Interval: 60, Created: created, Updated: ts, PBS: &pcfg,
		Notes: "Simulierter Proxmox Backup Server 3 (Demo): zwei Datastores, eine fehlgeschlagene Verifizierung, ein fehlgeschlagener Sync-Job."}
	if err := c.ImportDevice(keep(bd.ID, bd)); err != nil {
		return err
	}

	rcfg := bmc.Config()
	at = place(c, "192.168.10.115", 443, tcpAddr(bmc.Host(), rcfg.Port))
	rcfg.Port = at.port
	rd := model.Device{ID: "demo-idrac", Name: "iDRAC hv01", Type: model.TypeRedfish, Host: at.host, Group: groupServer,
		Enabled: true, Interval: 60, Created: created, Updated: ts, Redfish: &rcfg,
		Notes: "Simulierter Dell iDRAC 9 eines PowerEdge R650 (Demo): Netzteil 2 ohne Eingangsstrom, eine SSD mit vorhergesagtem Ausfall."}
	if err := c.ImportDevice(keep(rd.ID, rd)); err != nil {
		return err
	}

	ucfg := demoUniFi.Config()
	at = place(c, "192.168.10.4", 443, tcpAddr(demoUniFi.Host(), ucfg.Port))
	ucfg.Port = at.port
	ud := model.Device{ID: "demo-udm", Name: "UDM Pro Serverraum", Type: model.TypeUniFi, Host: at.host, Group: groupNet,
		Enabled: true, Interval: 60, Created: created, Updated: ts, UniFi: &ucfg,
		Notes: "Simulierte UniFi Dream Machine Pro (Demo) mit UniFi Network und Protect: ein Access Point und eine Kamera offline, eine Kamera nimmt nicht auf."}
	if err := c.ImportDevice(keep(ud.ID, ud)); err != nil {
		return err
	}

	ocfg := demoOPNsense.Config()
	at = place(c, "192.0.2.1", 443, tcpAddr(demoOPNsense.Host(), ocfg.Port))
	ocfg.Port = at.port
	od := model.Device{ID: "demo-opnsense", Name: "Firewall Filiale", Type: model.TypeOPNsense, Host: at.host, Group: groupNet,
		Enabled: true, Interval: 60, Created: created, Updated: ts, OPNsense: &ocfg,
		Notes: "Simulierte OPNsense 25.7 (Demo) mit zwei WAN-Leitungen, IPsec zur Filiale, WireGuard, CARP und drei ausstehenden Updates."}
	if err := c.ImportDevice(keep(od.ID, od)); err != nil {
		return err
	}

	md := model.Device{ID: "demo-m365", Name: "Microsoft 365", Type: model.TypeM365, Group: groupCloud,
		Enabled: true, Created: created, Updated: ts,
		M365:  &model.M365Config{TenantID: fakegraph.TenantID, ClientID: fakegraph.ClientID, Secret: fakegraph.Secret},
		Notes: "Simulierter Mandant der Muster GmbH (Demo): Entra Connect, eine nicht verifizierte Domain, Entra ID P1 in der Kulanzzeit, eine Copilot-Testversion, ein bald ablaufendes App-Geheimnis und eine Exchange-Störung."}
	if err := c.ImportDevice(keep(md.ID, md)); err != nil {
		return err
	}

	page, plainPage, ping := web.URL+"/", plain.Listener.Addr().String(), "127.0.0.1"
	host := ping
	if c.Opt.Public {
		host, ping = "www.muster.example", "203.0.113.10"
		place(c, host, 443, web.Listener.Addr())
		page, plainPage = "https://"+host+"/", place(c, host, 80, plain.Listener.Addr()).addr()
	}
	// The test server's certificate is self-signed, so a TLS check (which always verifies the
	// chain) would be red forever. The HTTPS check accepts it and still reports the days left
	// (cert.days) and the issuer, which is what the demo should show.
	wd := model.Device{ID: "demo-web", Name: "Webseite", Type: model.TypeNet, Host: host, Group: groupWeb,
		Enabled: true, Interval: 30, Created: created, Updated: ts,
		Notes: "Prüft einen lokalen Test-Webserver (Demo): Startseite mit Suchbegriff, Zertifikatslaufzeit, HTTP-Port, Ping und Domain-Ablauf.",
		Checks: []model.NetCheck{
			{ID: "http01", Type: model.NetHTTP, Name: "Startseite", Target: page, Keyword: "Willkommen", IgnoreTLS: true},
			{ID: "tcp001", Type: model.NetTCP, Name: "HTTP-Port", Target: plainPage},
			{ID: "ping01", Type: model.NetPing, Name: "Ping", Target: ping},
			{ID: "dom001", Type: model.NetDomain, Target: "www.muster.example"},
			{ID: "dom002", Type: model.NetDomain, Target: "muster-shop.example"},
		}}
	if err := c.ImportDevice(keep(wd.ID, wd)); err != nil {
		return err
	}

	for _, a := range agents {
		if err := add(a.device(created, ts)); err != nil {
			return err
		}
	}
	return nil
}

// demoDepends says which demo devices are reached through another one (model.Device.DependsOn). Some
// have none, so the network map shows devices without a place too.
var demoDepends = map[string]string{
	"demo-switch":      "demo-sophos",
	"demo-securepoint": "demo-sophos",
	"demo-opnsense":    "demo-sophos",
	"demo-web":         "demo-sophos",
	"demo-unifi":       "demo-switch",
	"demo-udm":         "demo-switch",
	"demo-nas":         "demo-switch",
	"demo-ups":         "demo-switch",
	"demo-pve":         "demo-switch",
	"demo-hv01":        "demo-switch",
	"demo-idrac":       "demo-switch",
	"demo-fs01":        "demo-switch",
	"demo-pbs":         "demo-switch",
	"demo-printer":     "demo-unifi",
	"demo-dc01":        "demo-pve",
	"demo-sql01":       "demo-pve",
	"demo-veeam":       "demo-hv01",
}

// demoLinkPorts are the switch ports with "Alarm bei Link-Ausfall" (fakesnmp names; the
// ports with an alias: router uplink, pve1–3, NAS, UPS).
var demoLinkPorts = []string{"Gi1/0/1", "Gi1/0/2", "Gi1/0/3", "Gi1/0/4", "Gi1/0/5", "Gi1/0/6"}

// demoUniFiLinkPorts are the UniFi switch ports with "Alarm bei Link-Ausfall": pve1, pve2,
// NAS, gateway and the two SFP+ uplinks.
var demoUniFiLinkPorts = []string{"0/13", "0/14", "0/15", "0/24", "0/25", "0/26"}

// importOrUpgrade creates a missing demo device. An existing one keeps what the user changed
// and only gets demo fields it never had (nil: the UI stores [] when they are cleared).
func importOrUpgrade(c *core.Core, d model.Device, ts int64) error {
	old, err := c.Device(d.ID)
	if err != nil {
		return c.ImportDevice(d)
	}
	changed := false
	if old.SNMP != nil && old.Host != d.Host { // a demo database from before the sample addresses changed
		old.Host, changed = d.Host, true
	}
	if old.Rules == nil && len(d.Rules) > 0 {
		old.Rules, changed = slices.Clone(d.Rules), true
	}
	if old.SNMP != nil && d.SNMP != nil && old.SNMP.Interfaces == nil && len(d.SNMP.Interfaces) > 0 {
		old.SNMP.Interfaces, changed = slices.Clone(d.SNMP.Interfaces), true
	}
	if !changed {
		return nil
	}
	old.Updated = ts
	return c.ImportDevice(old)
}

// withNotes sets the notes of a demo device.
func withNotes(d model.Device, notes string) model.Device {
	d.Notes = notes
	return d
}
