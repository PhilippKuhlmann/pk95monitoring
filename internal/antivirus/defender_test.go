package antivirus

import (
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

var now = time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)

func unix(d time.Duration) string { return strconv.FormatInt(now.Add(-d).Unix(), 10) }

func byKey(cs []model.Check) map[string]model.Check {
	m := map[string]model.Check{}
	for _, c := range cs {
		m[c.Key] = c
	}
	return m
}

func TestParseAndChecks(t *testing.T) {
	out := "\ufeff" + `{"available":true,"read":true,"errors":[],"mode":"Normal","service":true,"antivirus":true,"realtime":true,"behavior":true,
		"tamper":true,"product":"4.18.24090.11","engine":"1.1.24090.11","signature":"1.421.123.0","signature_updated":` + unix(30*time.Hour) + `,
		"quick_scan":` + unix(10*time.Hour) + `,"full_scan":0,
		"detections":{"name":"Trojan:Win32/Wacatac.B!ml","severity":5,"active":false,"status":3,"success":true,"time":` + unix(3*time.Hour) + `,
		"resources":"file:_C:\\Users\\m.muster\\Downloads\\rechnung.exe"}}`
	r, err := ParseDefender(out)
	if err != nil || !r.Available || len(r.Detections) != 1 || r.Detections[0].Resources[0] != `file:_C:\Users\m.muster\Downloads\rechnung.exe` {
		t.Fatalf("parse %+v %v", r, err)
	}
	m := byKey(DefenderChecks(r, nil, now))
	d := m[KeyDefender]
	if d.State != model.StateOK || d.Message != "Echtzeitschutz an · Signaturen 1 Tag alt · letzter Scan vor 10 Std." ||
		d.Facts["Signaturen"] != "1.421.123.0 vom 20.12.2026 06:00" || d.Facts["Manipulationsschutz"] != "an" || d.Facts["Modus"] != "aktiv" ||
		d.Facts["Letzter vollständiger Scan"] != "" || len(d.Metrics) != 1 || d.Metrics[0].Name != MetricSigAge || d.Metrics[0].Value != 1.3 {
		t.Errorf("defender %+v", d)
	}
	th := m[KeyThreats]
	if th.State != model.StateWarn || th.Message != `Bedrohung gefunden und in Quarantäne: Trojan:Win32/Wacatac.B!ml (C:\Users\m.muster\Downloads\rechnung.exe)` ||
		!strings.Contains(th.Facts["Fund 1"], "Schwere schwerwiegend · vor 3 Std.") {
		t.Errorf("threats %+v", th)
	}
	// a day later the finding is only listed
	if th := byKey(DefenderChecks(r, nil, now.Add(24*time.Hour)))[KeyThreats]; th.State != model.StateOK || th.Message != "1 Fund in 30 Tagen, alle behoben" {
		t.Errorf("a day later %+v", th)
	}

	if r, err := ParseDefender(`{"available":false}`); err != nil || DefenderChecks(r, nil, now) != nil {
		t.Errorf("not installed: %+v %v", r, err)
	}
	if _, err := ParseDefender("Get-MpComputerStatus : Zugriff verweigert"); err == nil {
		t.Error("no error for text")
	}
	if cs := DefenderChecks(Defender{}, errors.New("exit status 1"), now); len(cs) != 1 || cs[0].State != model.StateUnknown {
		t.Errorf("error %+v", cs)
	}
}

func TestStates(t *testing.T) {
	fresh := now.Add(-2 * time.Hour).Unix()
	base := Defender{Available: true, Read: true, Mode: "Normal", Service: true, Antivirus: true, Realtime: true, SignatureUpdated: fresh}
	cases := []struct {
		name  string
		edit  func(*Defender)
		state string
		msg   string
	}{
		{"realtime off", func(r *Defender) { r.Realtime = false }, model.StateCrit, "Echtzeitschutz ausgeschaltet · Signaturen 2 Std. alt"},
		{"av off", func(r *Defender) { r.Antivirus = false }, model.StateCrit, "Virenschutz ausgeschaltet"},
		{"passive", func(r *Defender) { r.Mode, r.Realtime = "Passive Mode", false }, model.StateOK, "Passiver Modus – ein anderer Virenschutz ist zuständig"},
		{"no signatures", func(r *Defender) { r.SignatureUpdated = 0 }, model.StateWarn, "Echtzeitschutz an · noch keine Signaturen"},
		{"not read", func(r *Defender) { r.Read, r.Errors = false, []string{"0x800106ba"} }, model.StateUnknown, "Microsoft Defender nicht lesbar: 0x800106ba"},
	}
	for _, c := range cases {
		r := base
		c.edit(&r)
		ch := defenderCheck(r, now)
		if ch.State != c.state || !strings.HasPrefix(ch.Message, c.msg) {
			t.Errorf("%s: %v %q", c.name, ch.State, ch.Message)
		}
	}

	det := func(status int, ago time.Duration, active bool) Detection {
		return Detection{Name: "EICAR_Test_File", Severity: 5, Status: status, Active: active, Time: now.Add(-ago).Unix(),
			Resources: []string{`file:_D:\Freigabe\eicar.com`}}
	}
	threat := []struct {
		name  string
		dets  []Detection
		errs  []string
		state string
		msg   string
	}{
		{"none", nil, nil, model.StateOK, "Keine Bedrohungen in den letzten 30 Tagen"},
		{"removal failed", []Detection{det(103, 5*24*time.Hour, false), det(4, time.Hour, false)}, nil, model.StateCrit,
			`1 Bedrohung nicht behoben: EICAR_Test_File (D:\Freigabe\eicar.com)`},
		{"still active", []Detection{det(3, 2*24*time.Hour, true)}, nil, model.StateCrit, "1 Bedrohung nicht behoben"},
		{"allowed", []Detection{det(5, time.Hour, false)}, nil, model.StateOK, "1 Fund in 30 Tagen, alle behoben"},
		{"two removed", []Detection{det(4, time.Hour, false), det(2, 2*time.Hour, false)}, nil, model.StateWarn, "2 Bedrohungen gefunden und entfernt"},
		{"not readable", nil, []string{"Bedrohungen: Zugriff verweigert"}, model.StateUnknown, "Funde nicht lesbar: Zugriff verweigert"},
	}
	for _, c := range threat {
		r := base
		r.Detections, r.Errors = c.dets, c.errs
		ch := threatsCheck(r, now)
		if ch.State != c.state || !strings.HasPrefix(ch.Message, c.msg) {
			t.Errorf("%s: %v %q", c.name, ch.State, ch.Message)
		}
	}
	// at most five findings as facts
	r := base
	for i := range 7 {
		r.Detections = append(r.Detections, det(4, time.Duration(i+2)*24*time.Hour, false))
	}
	if ch := threatsCheck(r, now); ch.Facts["Fund 5"] == "" || ch.Facts["Fund 6"] != "" || ch.Facts["Weitere"] != "2 Funde" {
		t.Errorf("facts %v", ch.Facts)
	}
}
