package antivirus

import (
	"errors"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

func TestSecurepoint(t *testing.T) {
	out := `{"available":true,"errors":[],"service":"Running","start":"Automatic","product":"Securepoint Antivirus Pro","version":"3.8.14",
		"realtime":"yes","vdb_time":` + unix(4*time.Hour) + `,
		"update":{"time":` + unix(15*time.Minute) + `,"message":"Update completed ([UPDATE] Update completed: (0) All up to date.)"},
		"versions":{"time":` + unix(4*time.Hour) + `,"message":"Installed versions: \r\nVirus database: 109919 (21.12.2026 09:42)\r\nScan engine: 6.6.5\r\nUpdater: 4.4.23\r\n"},
		"infections":{"time":` + unix(4*time.Hour) + `,"message":"No infection in list!"}}`
	r, err := ParseSecurepoint(out)
	if err != nil || !r.Available || r.Update == nil {
		t.Fatalf("parse %+v %v", r, err)
	}
	cs := SecurepointChecks(r, nil, now)
	if len(cs) != 1 {
		t.Fatalf("checks %+v", cs)
	}
	c := cs[0]
	if c.Key != KeySecurepoint || c.State != model.StateOK || c.Message != "Echtzeitschutz an · Signaturen aktuell" ||
		c.Facts["Virendatenbank"] != "109919 vom 21.12.2026 09:42" || c.Facts["Engine"] != "IKARUS 6.6.5" ||
		c.Facts["Letzte Aktualisierung"] != "vor 15 Min. · All up to date" || c.Facts["Infektionsliste"] != "leer" ||
		c.Facts["Dienst GuardX"] != "Running (Automatic)" || len(c.Metrics) != 1 || c.Metrics[0].Value != 0 {
		t.Errorf("check %+v", c)
	}

	if r, err := ParseSecurepoint(`{"available":false}`); err != nil || SecurepointChecks(r, nil, now) != nil {
		t.Errorf("not installed: %+v %v", r, err)
	}
	if cs := SecurepointChecks(Securepoint{}, errors.New("exit status 1"), now); len(cs) != 1 || cs[0].State != model.StateUnknown {
		t.Errorf("error %+v", cs)
	}

	base := Securepoint{Available: true, Service: "Running", Realtime: "yes", VDBTime: now.Add(-time.Hour).Unix()}
	cases := []struct {
		name  string
		edit  func(*Securepoint)
		state string
		msg   string
	}{
		{"stopped", func(r *Securepoint) { r.Service = "Stopped" }, model.StateCrit, "Dienst GuardX läuft nicht (Stopped)"},
		{"realtime off", func(r *Securepoint) { r.Realtime = "no" }, model.StateCrit, "Echtzeitschutz ausgeschaltet"},
		{"conf not read", func(r *Securepoint) { r.Realtime, r.Errors = "", []string{"Zugriff verweigert"} }, model.StateOK, "Dienst läuft · Signaturen 1 Std. alt"},
		{"old", func(r *Securepoint) { r.VDBTime = now.Add(-80 * time.Hour).Unix() }, model.StateOK, "Echtzeitschutz an · Signaturen 3 Tage alt"},
		{"never", func(r *Securepoint) { r.VDBTime = 0 }, model.StateWarn, "Echtzeitschutz an · keine Aktualisierung gefunden"},
	}
	for _, c := range cases {
		r := base
		c.edit(&r)
		ch := securepointCheck(r, now)
		if ch.State != c.state || !strings.HasPrefix(ch.Message, c.msg) {
			t.Errorf("%s: %v %q", c.name, ch.State, ch.Message)
		}
	}
}

func TestDefenderOther(t *testing.T) {
	r := Defender{Available: true, Read: true, Mode: "Normal", Service: true, Antivirus: false, Realtime: false, Other: SecurepointName}
	if ch := defenderCheck(r, now); ch.State != model.StateOK || !strings.HasPrefix(ch.Message, "Nicht aktiv – zuständig ist Securepoint Antivirus") {
		t.Errorf("other %+v", ch)
	}
	r.Other = ""
	if ch := defenderCheck(r, now); ch.State != model.StateCrit {
		t.Errorf("alone %+v", ch)
	}
}
