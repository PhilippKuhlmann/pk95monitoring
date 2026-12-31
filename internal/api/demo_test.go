package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"pk95monitoring/internal/collect/netcheck"
	"pk95monitoring/internal/collect/snmp"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/fake"
	"pk95monitoring/internal/fake/fakegraph"
	"pk95monitoring/internal/fake/fakepbs"
	"pk95monitoring/internal/fake/fakeredfish"
	"pk95monitoring/internal/graph"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

type demoEnv struct {
	s    *Server
	db   string
	sess string
}

// newDemo is the public demo behind a proxy at 192.0.2.10, without the background jobs.
func newDemo(t *testing.T) *demoEnv {
	t.Helper()
	days, every := fake.PublicBackfillDays, fake.ReportEvery
	fake.PublicBackfillDays, fake.ReportEvery = 0, time.Hour // charts are tested in internal/fake
	unlock := netguard.Lock()
	db := filepath.Join(t.TempDir(), "demo.db")
	st, err := store.Open(db)
	if err != nil {
		t.Fatal(err)
	}
	c, err := core.New(st, core.Options{Version: "1.0.0", DataDir: filepath.Dir(db), AgentDir: t.TempDir(), Demo: true, Public: true})
	if err != nil {
		t.Fatal(err)
	}
	stop, err := fake.Setup(c)
	if err != nil {
		t.Fatal(err)
	}
	if err := AddDemoUser(st); err != nil {
		t.Fatal(err)
	}
	// without a history there is no anomaly and nothing to explain
	if _, err := st.AddAIAnalysis(store.AIAnalysis{Title: "Beispiel", Facts: []byte("{}"), State: store.AIDone}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		stop()
		st.Close()
		unlock()
		fake.PublicBackfillDays, fake.ReportEvery = days, every
	})
	e := &demoEnv{db: db, s: New(c, fstest.MapFS{"index.html": {Data: []byte("app")}, "status.html": {Data: []byte(`<body class="pk">status</body>`)}}, Options{PublicDemo: true,
		TrustedProxies: []netip.Prefix{netip.MustParsePrefix("192.0.2.10/32")}})}
	e.s.slowDown = 0
	return e
}

func (e *demoEnv) do(method, path, body, xff string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.RemoteAddr = "192.0.2.10:40000"
	r.Header.Set("X-PK95", "1")
	if xff != "" {
		r.Header.Set("X-Forwarded-For", xff)
	}
	if e.sess != "" {
		r.AddCookie(&http.Cookie{Name: cookieName, Value: e.sess})
	}
	w := httptest.NewRecorder()
	e.s.ServeHTTP(w, r)
	return w
}

func (e *demoEnv) login(t *testing.T) {
	t.Helper()
	w := e.do("POST", "/api/login", `{"username":"`+DemoUser+`","password":"`+DemoPassword+`"}`, "198.51.100.1")
	if w.Code != 200 || len(w.Result().Cookies()) != 1 {
		t.Fatalf("login: %d %s", w.Code, w.Body)
	}
	e.sess = w.Result().Cookies()[0].Value
}

// dump returns the content of every table.
func (e *demoEnv) dump(t *testing.T) map[string]string {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+e.db+"?mode=ro")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names := []string{}
	rows, err := db.Query("SELECT name FROM sqlite_master WHERE type = 'table'")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			t.Fatal(err)
		}
		names = append(names, n)
	}
	rows.Close()
	out := map[string]string{}
	for _, n := range names {
		rows, err := db.Query("SELECT * FROM " + n)
		if err != nil {
			t.Fatal(err)
		}
		cols, _ := rows.Columns()
		var b strings.Builder
		for rows.Next() {
			vals, ptrs := make([]any, len(cols)), make([]any, len(cols))
			for i := range vals {
				ptrs[i] = &vals[i]
			}
			if err := rows.Scan(ptrs...); err != nil {
				t.Fatal(err)
			}
			fmt.Fprintln(&b, vals...)
		}
		rows.Close()
		out[n] = b.String()
	}
	return out
}

var pathValue = regexp.MustCompile(`\{[a-z]+\}`)

// demoPath fills the placeholders of a route with something that exists.
func demoPath(s *Server, pattern string) (method, path string) {
	method, path, _ = strings.Cut(pattern, " ")
	id := "demo-pve"
	if strings.Contains(path, "statuspages") {
		id = s.C.StatusPages()[0].ID
	} else if strings.Contains(path, "maintenance/{id}") && !strings.Contains(path, "devices") {
		id = s.C.Windows()[0].ID
	} else if strings.Contains(path, "dashboards/{id}") {
		list, _ := s.C.Boards()
		id = list[0].ID
	} else if strings.Contains(path, "alerts/{id}") {
		list, _ := s.C.St.ActiveAlerts()
		id = fmt.Sprint(list[0].ID)
	} else if strings.Contains(path, "ai/analyses/{id}") {
		list, _ := s.C.St.AIAnalyses(0, 1)
		id = fmt.Sprint(list[0].ID)
	} else if strings.Contains(path, "status/{token}") {
		id = s.C.StatusPages()[0].Token
	}
	return method, pathValue.ReplaceAllString(path, id)
}

// TestDemoLocked calls every route that is not on the list of the demo, signed in and not.
func TestDemoLocked(t *testing.T) {
	e := newDemo(t)
	e.login(t)
	before := e.dump(t)
	if len(before["devices"])+len(before["objects"]) == 0 || before["alerts"] == "" || before["users"] == "" {
		t.Fatalf("dump without data: %d tables", len(before))
	}
	writes, reads := 0, 0
	sess := e.sess
	for _, r := range e.s.routeList {
		method, path := demoPath(e.s, r.pattern)
		if demoOpen[r.pattern] {
			if method != "GET" && r.pattern != "POST /api/login" && r.pattern != "POST /api/logout" {
				t.Errorf("%s changes something but is open", r.pattern)
			}
			continue
		}
		if method == "GET" {
			reads++
		} else {
			writes++
		}
		for _, e.sess = range []string{sess, ""} {
			w := e.do(method, path, `{"name":"x","enabled":true,"ids":["demo-pve"],"group":"x","key":"x","until":0}`, "198.51.100.1")
			if w.Code != http.StatusForbidden || strings.TrimSpace(w.Body.String()) != `{"error":"In der Demo nicht möglich."}` {
				t.Errorf("%s %s: %d %s", method, path, w.Code, w.Body)
			}
		}
	}
	if writes < 60 || reads < 8 {
		t.Errorf("only %d writing and %d reading routes checked", writes, reads)
	}
	// Methods and paths that are no route, and ways around the pattern match.
	for _, c := range [][2]string{{"POST", "/"}, {"PATCH", "/api/devices/demo-pve"}, {"DELETE", "/api/settings"}, {"PUT", "/devices"},
		{"HEAD", "/api/tokens"}, {"GET", "/api/v1/devices"}, {"GET", "/agent/download/linux/amd64"}} {
		if w := e.do(c[0], c[1], "{}", "198.51.100.1"); w.Code != http.StatusForbidden {
			t.Errorf("%s %s: %d", c[0], c[1], w.Code)
		}
	}
	for _, p := range []string{"//api/devices/demo-pve", "/api/x/../devices/demo-pve", "/api/%64evices/demo-pve"} {
		if w := e.do("DELETE", p, "", "198.51.100.1"); w.Code == http.StatusOK {
			t.Errorf("DELETE %s: %d", p, w.Code)
		}
	}
	after := e.dump(t)
	for n, v := range before {
		if after[n] != v {
			t.Errorf("table %s changed", n)
		}
	}
}

// TestDemoReadable: every open page answers, nothing of it is secret and nothing is asked outside.
func TestDemoReadable(t *testing.T) {
	e := newDemo(t)
	w := e.do("GET", "/api/session", "", "")
	var sess struct {
		Setup bool
		Demo  struct{ Username, Password string }
	}
	if err := json.Unmarshal(w.Body.Bytes(), &sess); err != nil || sess.Setup || sess.Demo.Username != "demo" || sess.Demo.Password != "pk95-demo-2026" {
		t.Fatalf("session: %s", w.Body)
	}
	e.login(t)
	secrets := []string{e.s.C.EnrollKey(), fakegraph.Secret, fakepbs.Secret, fakeredfish.Password}
	known := map[string]bool{"/": true}
	for _, r := range e.s.routeList {
		known[r.pattern] = true
		method, path := demoPath(e.s, r.pattern)
		if method != "GET" || !demoOpen[r.pattern] {
			continue
		}
		switch r.pattern {
		case "GET /api/devices/{id}/series":
			path += "?names=cpu.usage&range=24h"
		case "GET /api/devices/{id}/metrics":
			path += "?name=cpu.usage&range=24h"
		case "GET /api/dashboards/preview":
			path += "?tile=%7B%22metric%22%3A%22cpu.usage%22%7D"
		case "GET /api/thresholds/preview":
			path += "?metric=cpu.usage&range=24h&op=%3E&warn=80"
		}
		w := e.do(method, path, "", "198.51.100.1")
		if w.Code != 200 && !(w.Code == 422 || w.Code == 400) || w.Code >= 400 && !strings.Contains(path, "?") {
			t.Errorf("%s: %d %s", path, w.Code, w.Body)
		}
		for _, s := range secrets {
			if s != "" && strings.Contains(w.Body.String(), s) {
				t.Errorf("%s contains a secret", path)
			}
		}
	}
	for p := range demoOpen {
		if !known[p] {
			t.Errorf("demoOpen lists the unknown route %q", p)
		}
	}
	if w := e.do("GET", "/devices/demo-pve", "", ""); w.Code != 200 || w.Body.String() != "app" {
		t.Errorf("page: %d", w.Code)
	}
	if w := e.do("GET", "/status/demo", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), "data-demo-banner") {
		t.Errorf("status page without the banner: %s", w.Body)
	}
	for _, d := range e.s.C.Devices() {
		st, err := e.s.C.PollNow(context.Background(), d.ID)
		if err != nil || st.Error != "" {
			t.Errorf("%s: %v %s", d.ID, err, st.Error)
		}
		for _, c := range st.Checks {
			if c.Key == "reach" && c.State != model.StateOK {
				t.Errorf("%s is not reachable: %s", d.ID, c.Message)
			}
		}
		if strings.HasPrefix(d.Host, "127.") {
			t.Errorf("%s shows the loopback address", d.ID)
		}
	}
	if s := e.s.C.ScanState(); s.Running || len(s.Hosts) < 10 {
		t.Errorf("network scan: running %v, %d hosts", s.Running, len(s.Hosts))
	}
	if r := netguard.Refused(); len(r) != 0 {
		t.Errorf("the demo tried to reach %v", r)
	}
}

// TestDemoStaysInside: even called directly, nothing that connects to the outside gets there.
func TestDemoStaysInside(t *testing.T) {
	e := newDemo(t)
	ctx := context.Background()
	if _, err := e.s.C.CheckUpdate(ctx); !errors.Is(err, netguard.ErrLocked) {
		t.Errorf("update check: %v", err)
	}
	for _, n := range []notify.Settings{
		{HookEnabled: true, HookURL: "https://ntfy.example.com/x", HookKind: "ntfy"},
		{MailEnabled: true, SMTPHost: "mail.muster.example", SMTPPort: 587, SMTPSec: "starttls", MailFrom: "a@muster.example", MailTo: "b@muster.example"},
		{MailEnabled: true, SMTPHost: "mail.muster.example", SMTPPort: 465, SMTPSec: "tls", MailFrom: "a@muster.example", MailTo: "b@muster.example"},
		{TelegramEnabled: true, TelegramToken: "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", TelegramChat: "1"},
	} {
		if err := e.s.C.TestNotify(ctx, n); err == nil || !strings.Contains(err.Error(), netguard.ErrLocked.Error()) {
			t.Errorf("notification %+v: %v", n, err)
		}
	}
	if _, err := graph.New().BeginSetup(ctx); !errors.Is(err, netguard.ErrLocked) {
		t.Errorf("sign-in at Microsoft: %v", err)
	}
	if _, err := snmp.Dial(ctx, "192.0.2.1", model.SNMPConfig{Version: "2c", Port: 161, Community: "public"}, time.Second); !errors.Is(err, netguard.ErrLocked) {
		t.Errorf("snmp: %v", err)
	}
	for _, c := range []model.NetCheck{{Type: model.NetHTTP, Target: "https://www.example.com/"}, {Type: model.NetTCP, Target: "192.0.2.1:22"},
		{Type: model.NetTLS, Target: "www.example.com:443"}, {Type: model.NetDNS, Target: "www.example.com"}, {Type: model.NetDNS, Target: "www.example.com", Server: "192.0.2.53"}} {
		if res := netcheck.Run(ctx, c, ""); res.State == model.StateOK {
			t.Errorf("%s %s: %s", c.Type, c.Target, res.Message)
		}
	}
	if n := len(netguard.Refused()); n < 9 {
		t.Errorf("only %d connections refused: %v", n, netguard.Refused())
	}
}

// TestDemoLoginLimit: the limit counts per visitor, never per account.
func TestDemoLoginLimit(t *testing.T) {
	e := newDemo(t)
	const wrong = `{"username":"demo","password":"falsch"}`
	const right = `{"username":"demo","password":"pk95-demo-2026"}`
	for range maxFails {
		if w := e.do("POST", "/api/login", wrong, "198.51.100.7"); w.Code != http.StatusUnauthorized {
			t.Fatalf("wrong password: %d", w.Code)
		}
	}
	if w := e.do("POST", "/api/login", right, "198.51.100.7"); w.Code != http.StatusTooManyRequests {
		t.Errorf("visitor at the limit: %d", w.Code)
	}
	// What the visitor puts in front of the proxy's entry does not count.
	if w := e.do("POST", "/api/login", right, "203.0.113.99, 198.51.100.7"); w.Code != http.StatusTooManyRequests {
		t.Errorf("visitor with a forged header: %d", w.Code)
	}
	start := time.Now()
	e.s.slowDown = 5 * time.Second // of accounts with many failures: not in the demo
	if w := e.do("POST", "/api/login", right, "198.51.100.8"); w.Code != http.StatusOK || time.Since(start) > 4*time.Second {
		t.Errorf("other visitor: %d after %v", w.Code, time.Since(start))
	}
}
