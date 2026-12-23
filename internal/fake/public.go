package fake

import (
	"context"
	"log"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"sync/atomic"
	"time"

	probing "github.com/prometheus-community/pro-bing"

	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/fake/fakepve"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/notify"
)

// The public demo (PK95_DEMO=1, core.Options.Public) is the demo for the PK95 website. It starts
// with a new database every hour, so everything a visitor expects after weeks of monitoring
// (problems of different age, ended problems, events, a finished network scan) is replayed
// before the server starts to listen. Its devices have addresses of the sample network instead
// of loopback addresses; netguard leads them to the simulators and lets nothing else out.

// endpoint is where the demo reaches a simulator.
type endpoint struct {
	host string
	port int
}

func (e endpoint) addr() string { return net.JoinHostPort(e.host, strconv.Itoa(e.port)) }

func tcpAddr(host string, port int) net.Addr { return &net.TCPAddr{IP: net.ParseIP(host), Port: port} }

// place returns the address of a simulator listening on at: in the public demo host:port,
// which leads to it, otherwise at itself.
func place(c *core.Core, host string, port int, at net.Addr) endpoint {
	if !c.Opt.Public {
		a := at.(*net.TCPAddr)
		return endpoint{a.IP.String(), a.Port}
	}
	e := endpoint{host, port}
	netguard.Route(e.addr(), at.String())
	return e
}

// demoPing answers pings without sending any.
func demoPing(context.Context, *net.IPAddr) (*probing.Statistics, error) {
	rtt := func(i float64) time.Duration {
		return time.Duration((11 + 3*noise(i, time.Now().Unix())) * float64(time.Millisecond))
	}
	st := &probing.Statistics{PacketsSent: 4, PacketsRecv: 4, Rtts: []time.Duration{rtt(1), rtt(2), rtt(3), rtt(4)}}
	st.MinRtt, st.MaxRtt = slices.Min(st.Rtts), slices.Max(st.Rtts)
	for _, r := range st.Rtts {
		st.AvgRtt += r / 4
	}
	return st, nil
}

// pastProblem is a problem that ended days ago, at h:m local time, after min minutes.
type pastProblem struct {
	days, h, m, min   int
	id, device        string
	key, check, state string
	message, okAgain  string
}

// pastProblems, oldest first. The last four are the history of the status page in the
// development demo.
var pastProblems = []pastProblem{
	{days: 28, h: 10, m: 42, min: 18, id: "demo-web01", device: "web01", key: "svc:nginx", check: "Dienst nginx", state: model.StateCrit, message: "gestoppt", okAgain: "läuft"},
	{days: 26, h: 7, m: 15, min: 95, id: "demo-printer", device: "Drucker Empfang", key: "snmp:printer", check: "Drucker", state: model.StateWarn, message: "Kein Papier", okAgain: "Bereit"},
	{days: 23, h: 22, m: 31, min: 26, id: "demo-sql01", device: "sql01", key: "reach", check: "Erreichbarkeit", state: model.StateCrit, message: "Agent meldet sich nicht", okAgain: "Agent meldet sich"},
	{days: 20, h: 3, m: 12, min: 7, id: "demo-opnsense", device: "Firewall Filiale", key: "reach", check: "Erreichbarkeit", state: model.StateCrit, message: "Keine Antwort", okAgain: "Erreichbar"},
	{days: 17, h: 13, m: 50, min: 34, id: "demo-db01", device: "db01", key: "cpu", check: "CPU", state: model.StateWarn, message: "CPU-Auslastung 93 % ≥ 90 %", okAgain: "CPU-Auslastung 41 %"},
	{days: 14, h: 16, m: 5, min: 12, id: "demo-web", device: "Webseite", key: "net:http01", check: "Startseite", state: model.StateCrit, message: "Zeitüberschreitung nach 10 s", okAgain: "HTTP 200"},
	{days: 11, h: 8, m: 20, min: 51, id: "demo-ups", device: "USV Serverraum", key: "snmp:ups", check: "USV", state: model.StateWarn, message: "Akkubetrieb", okAgain: "Netzbetrieb"},
	{days: 8, h: 9, m: 33, min: 140, id: "demo-printer", device: "Drucker Empfang", key: "snmp:printer", check: "Drucker", state: model.StateWarn, message: "Toner fast leer", okAgain: "Bereit"},
	{days: 5, h: 14, m: 10, min: 22, id: "demo-fs01", device: "fs01", key: "reach", check: "Erreichbarkeit", state: model.StateCrit, message: "Agent meldet sich nicht", okAgain: "Agent meldet sich"},
	{days: 3, h: 9, m: 5, min: 45, id: "demo-web", device: "Webseite", key: "net:http01", check: "Startseite", state: model.StateCrit, message: "HTTP 503", okAgain: "HTTP 200"},
	{days: 2, h: 6, m: 0, min: 4, id: "demo-switch", device: "Switch Serverraum", key: "reach", check: "Erreichbarkeit", state: model.StateCrit, message: "Keine Antwort", okAgain: "Erreichbar"},
	{days: 1, h: 11, m: 20, min: 105, id: "demo-printer", device: "Drucker Empfang", key: "snmp:printer", check: "Drucker", state: model.StateWarn, message: "Papierstau", okAgain: "Bereit"},
}

func (p pastProblem) alert(now time.Time) model.Alert {
	t := now.AddDate(0, 0, -p.days)
	start := time.Date(t.Year(), t.Month(), t.Day(), p.h, p.m, 0, 0, t.Location())
	return model.Alert{DeviceID: p.id, DeviceName: p.device, CheckKey: p.key, CheckName: p.check, Severity: p.state,
		Message: p.message, Started: start.Unix(), Ended: start.Add(time.Duration(p.min) * time.Minute).Unix()}
}

// problemAge is how long ago the demo first saw a device's current problems (other devices:
// defaultAge). They fit the messages, e.g. the replication of dc01 fails since three hours.
var problemAge = map[string]time.Duration{
	"demo-idrac": 6*24*time.Hour + 3*time.Hour, "demo-m365": 5*24*time.Hour + 7*time.Hour, "demo-sql01": 4*24*time.Hour + 2*time.Hour,
	"demo-hv01": 47 * time.Hour, "demo-web01": 31 * time.Hour, "demo-opnsense": 26 * time.Hour, "demo-udm": 19 * time.Hour,
	"demo-veeam": 14 * time.Hour, "demo-printer": 10 * time.Hour, "demo-pbs": 11 * time.Hour, "demo-fs01": 8 * time.Hour, "demo-pve": 5 * time.Hour,
	"demo-dc01": 3*time.Hour + 10*time.Minute, "demo-db01": 2 * time.Hour,
}

const defaultAge = 7 * 24 * time.Hour

func age(id string) time.Duration {
	if a, ok := problemAge[id]; ok {
		return a
	}
	return defaultAge
}

// prepareAgents dates the start of the simulation back, so the USB disk of fs01 was seen and
// unplugged before the first visitor comes.
func prepareAgents(agents []*simAgent, now time.Time) {
	for _, a := range agents {
		a.ref = now.Add(-time.Hour).Unix()
	}
}

// replayPast plays the history of the public demo in the order it happened; the clock of the
// engine follows it and runs normally afterwards. Call it before c.Run.
func replayPast(c *core.Core, agents []*simAgent, pve *fakepve.Server, now time.Time) {
	var clock atomic.Int64 // 0 = the real time
	c.Now = func() time.Time {
		if t := clock.Load(); t != 0 {
			return time.Unix(t, 0)
		}
		return time.Now()
	}
	ctx := context.Background()
	type step struct {
		at  time.Time
		run func()
	}
	steps := []step{{now.AddDate(0, 0, -29), func() { createWindows(c); createStatusPage(c, now); createBoards(c) }}}
	for _, p := range pastProblems {
		a := p.alert(now)
		started, ended := time.Unix(a.Started, 0), time.Unix(a.Ended, 0)
		word, severity := "Warnung", "warning"
		if p.state == model.StateCrit {
			word, severity = "Kritisch", "critical"
		}
		link := "/devices/" + p.id
		var id int64
		steps = append(steps,
			step{started, func() {
				open, err := a, error(nil)
				open.Ended = 0
				if id, err = c.St.OpenAlert(open); err != nil {
					log.Printf("demo: alert %s: %v", p.id, err)
				}
				c.Event(severity, p.device, word+": "+p.device+" – "+p.check, p.message, &notify.Details{Link: link}, false)
			}},
			step{ended, func() {
				if err := c.St.CloseAlert(id, a.Ended); err != nil {
					log.Printf("demo: alert %s: %v", p.id, err)
				}
				c.Event("info", p.device, "Wieder OK: "+p.device+" – "+p.check, p.okAgain, &notify.Details{Link: link, Status: "ok"}, false)
			}})
	}
	byID := map[string]*simAgent{}
	for _, a := range agents {
		byID[a.id] = a
	}
	look := func(id string, at time.Time) {
		var err error
		if a := byID[id]; a != nil {
			_, err = c.IngestReport(a.id, a.report(c, at))
		} else {
			_, err = c.PollNow(ctx, id)
		}
		if err != nil {
			log.Printf("demo: first look at %s: %v", id, err)
		}
	}
	for _, d := range c.Devices() {
		at := now.Add(-age(d.ID))
		// The second look confirms what a single failure does not report yet.
		for _, t := range []time.Time{at, at.Add(time.Minute)} {
			steps = append(steps, step{t, func() { look(d.ID, t) }})
		}
	}
	steps = append(steps,
		step{now.Add(-100 * time.Minute), func() { demoAck(c) }},
		step{now.Add(-40 * time.Minute), func() {
			if errs, err := c.StartScan([]string{"192.168.10.0/24"}, "public"); err != nil || len(errs) > 0 {
				log.Printf("demo: network scan: %v %v", errs, err)
			}
			for range 500 { // its last step is an event, which must get the time of this step
				if ev, err := c.St.Events(ctx, "", 0, 1); err == nil && len(ev) > 0 && ev[0].Title == "Netzwerk-Scan beendet" {
					return
				}
				time.Sleep(10 * time.Millisecond)
			}
			log.Print("demo: the network scan did not finish")
		}},
		// A VM appeared and a container vanished ("Neu gefunden", "Verschwunden").
		step{now.Add(-25 * time.Minute), func() {
			pve.AddGuest(108, "build01", "pve2", "qemu")
			pve.RemoveGuest(203)
			look("demo-pve", now.Add(-25*time.Minute))
		}})
	slices.SortStableFunc(steps, func(a, b step) int { return a.at.Compare(b.at) })
	for _, s := range steps {
		clock.Store(s.at.Unix())
		s.run()
	}
	if !createLocation(c) {
		log.Print("demo: the place of the monitoring was not set")
	}
	// The current values; the agents report right after Setup.
	clock.Store(0)
	for _, d := range c.Devices() {
		if byID[d.ID] == nil {
			look(d.ID, now)
		}
	}
}

// demoBackups fills the page of the server's own backups: a daily one for a week and one made by
// hand. The files are empty (sparse), nobody can download or restore them in the public demo.
func demoBackups(c *core.Core, now time.Time) error {
	dir := backup.Dir(c.Opt.DataDir)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	last := time.Date(now.Year(), now.Month(), now.Day(), 3, 0, 2, 0, time.Local)
	if last.After(now) {
		last = last.AddDate(0, 0, -1)
	}
	add := func(t time.Time, kind string, size int64) error {
		path := filepath.Join(dir, "pk95mon-"+t.Format("20060102-150405")+"-"+kind+".tar.gz")
		if err := os.WriteFile(path, nil, 0o600); err != nil {
			return err
		}
		return os.Truncate(path, size)
	}
	for i := range 7 { // the database grows a little every day
		if err := add(last.AddDate(0, 0, -i), backup.KindAuto, 22_800_000-int64(i)*310_000); err != nil {
			return err
		}
	}
	d := last.AddDate(0, 0, -9)
	byHand := time.Date(d.Year(), d.Month(), d.Day(), 16, 42, 10, 0, time.Local)
	if err := add(byHand, backup.KindManual, 19_700_000); err != nil {
		return err
	}
	ts := last.Unix()
	// core.keyServerBackupRun
	return c.St.SetSetting("server_backup_run", map[string]int64{"planned": ts, "tried": ts, "ok": ts})
}

// demoAck acknowledges one problem, as an administrator would.
func demoAck(c *core.Core) {
	list, err := c.St.ActiveAlerts()
	if err != nil {
		log.Printf("demo: acknowledge: %v", err)
		return
	}
	for _, a := range list {
		if a.DeviceID == "demo-sql01" && a.CheckName == "SQL Server SQLEXPRESS" {
			if err := c.AckAlert(a.ID, "demo", core.AckOptions{Note: "Umzug auf SQL Server 2022 ist für Januar eingeplant."}); err != nil {
				log.Printf("demo: acknowledge: %v", err)
			}
		}
	}
}
