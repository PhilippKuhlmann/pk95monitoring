package core

import (
	"bytes"
	"context"
	"encoding/json"
	"image/color"
	"image/png"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/chart"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

func cpuCheck(pct float64) model.Check {
	return metricCheck("cpu", "CPU", model.Metric{Name: "cpu.usage", Value: pct, Unit: "%"}, model.Metric{Name: "load1", Value: 1})
}

// pictures checks that every image of m has its inline attachment and returns the captions.
func pictures(t *testing.T, m notify.Message) []string {
	t.Helper()
	var out []string
	if m.Details == nil || len(m.Details.Images) != len(m.Attachments) {
		t.Fatalf("images without attachment: %+v", m.Details)
	}
	for i, im := range m.Details.Images {
		a := m.Attachments[i]
		if _, err := png.Decode(bytes.NewReader(a.Data)); err != nil || a.ContentID != im.CID || a.ContentType != "image/png" {
			t.Fatalf("attachment %s: %v", a.Name, err)
		}
		out = append(out, im.Caption)
	}
	return out
}

// marksOK tells whether the first picture of m has the green mark "wieder OK".
func marksOK(t *testing.T, m notify.Message) bool {
	t.Helper()
	img, err := png.Decode(bytes.NewReader(m.Attachments[0].Data))
	if err != nil {
		t.Fatal(err)
	}
	for y := range img.Bounds().Dy() {
		for x := range img.Bounds().Dx() {
			if color.NRGBAModel.Convert(img.At(x, y)) == (color.NRGBA{0x15, 0x80, 0x3d, 0xff}) {
				return true
			}
		}
	}
	return false
}

func TestAlertCharts(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", func(d *model.Device) {
		d.Thresholds = []model.Threshold{{Metric: "cpu.usage", Warn: ptr(80), Crit: ptr(95)}}
	})
	for range 10 {
		e.report(t, id, cpuCheck(20), svcState(model.StateOK))
		e.clk.Add(time.Minute)
	}
	// the value that raised the alert is in the chart although it is stored afterwards
	e.report(t, id, cpuCheck(91), svcState(model.StateOK))
	e.wait()
	l := s.take()
	if len(l) != 1 {
		t.Fatalf("alert: %+v", l)
	}
	if c := pictures(t, l[0].m); len(c) != 1 || c[0] != "CPU-Auslastung – höchster Wert 91 % (10:10), zuletzt 91 %" {
		t.Fatalf("captions: %q", c)
	}
	if marksOK(t, l[0].m) {
		t.Fatal("the alert is marked as over")
	}
	if h := notify.HTML(l[0].m); !strings.Contains(h, `src="cid:chart-1@pk95"`) || !strings.Contains(h, ">Verlauf<") {
		t.Fatal("chart missing in the mail")
	}
	evs, err := e.st.Events(context.Background(), "", 0, 100)
	if err != nil || len(evs) == 0 {
		t.Fatal(err)
	}
	if b, _ := json.Marshal(evs); bytes.Contains(b, []byte("chart-1")) {
		t.Fatal("the event must not refer to the picture of the mail")
	}

	// "Wieder OK" shows it, too; a state without a value has no chart
	e.clk.Add(time.Minute)
	e.report(t, id, cpuCheck(15), svcState(model.StateWarn))
	e.wait()
	l = s.take()
	if len(l) != 2 {
		t.Fatalf("messages: %+v", l)
	}
	for _, x := range l {
		c := pictures(t, x.m)
		if strings.HasPrefix(x.title, "Wieder OK") != (len(c) == 1) {
			t.Errorf("%s: %q", x.title, c)
		}
		if len(c) == 1 && !marksOK(t, x.m) {
			t.Errorf("%s: not marked as over", x.title)
		}
	}

	// nothing is drawn when no channel shows pictures
	n := &e.c.settings.Notify
	n.MailEnabled, n.TelegramFiles, n.TelegramEnabled = false, false, true
	e.clk.Add(time.Minute)
	e.report(t, id, cpuCheck(99), svcState(model.StateWarn))
	e.wait()
	if l := s.take(); len(l) != 1 || len(l[0].m.Attachments) != 0 {
		t.Fatalf("without mail: %+v", l)
	}

	// the alerts keep where their critical state came from: CPU by its threshold, the service by itself
	e.clk.Add(time.Minute)
	e.report(t, id, cpuCheck(99), svcState(model.StateCrit))
	e.wait()
	s.take()
	open, err := e.st.Alerts(context.Background(), store.AlertQuery{ActiveOnly: true})
	if err != nil {
		t.Fatal(err)
	}
	causes := map[string]bool{}
	for _, a := range open {
		causes[a.CheckKey] = a.CritThreshold
	}
	if len(causes) != 2 || !causes["cpu"] || causes["svc:app"] {
		t.Fatalf("threshold causes %v", causes)
	}
}

// The latest value is only marked as back to normal when the alert is over and the value is fine.
func TestChartMark(t *testing.T) {
	up := model.AlertMetric{Name: "cpu.iowait", Unit: "%", Warn: ptr(30), Crit: ptr(50)}
	below := model.AlertMetric{Name: "ups.charge", Unit: "%", Warn: ptr(50), Crit: ptr(20), Below: true}
	for _, c := range []struct {
		name  string
		m     model.AlertMetric
		ended bool
		v     float64
		level chart.Level
		note  string
	}{
		{"over", up, true, 0, chart.OK, "wieder OK"},
		{"open", up, false, 33, chart.Warn, ""},
		{"open, critical", up, false, 50, chart.Crit, ""},
		{"open, value fine", up, false, 10, chart.Neutral, ""},
		{"over, value high", up, true, 31, chart.Warn, ""},
		{"below, over", below, true, 100, chart.OK, "wieder OK"},
		{"below, critical", below, false, 15, chart.Crit, ""},
		{"no threshold, over", model.AlertMetric{}, true, 5, chart.OK, "wieder OK"},
		{"forecast", model.AlertMetric{Name: forecastMetric, Unit: "d", Warn: ptr(30), Below: true}, false, 20, chart.Neutral, ""},
	} {
		if m := (chartJob{metric: c.m, ended: c.ended}).mark(c.v, "%"); m.Level != c.level || m.Note != c.note || m.Label != fmtValue(c.v, "%") {
			t.Errorf("%s: %+v", c.name, *m)
		}
	}
}

// Alerts without a threshold: a port that went down shows its traffic, an expiring certificate nothing.
func TestAlertChartKinds(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "sw", nil)
	port := func(state string, v float64) model.Check {
		return model.Check{Key: "if:3", Name: "Port 3", State: state, Message: "Port " + state, Metrics: []model.Metric{
			{Name: "if.rx", Instance: "Port 3", Value: v, Unit: "B/s"}, {Name: "if.tx", Instance: "Port 3", Value: v / 2, Unit: "B/s"}}}
	}
	cert := func(days float64) model.Check {
		return metricCheck("cert", "Zertifikat", model.Metric{Name: "cert.days", Value: days, Unit: "d"})
	}
	e.report(t, id, port(model.StateOK, 5e6), cert(90))
	e.clk.Add(time.Minute)
	e.report(t, id, port(model.StateCrit, 0), cert(3))
	e.wait()
	l := s.take()
	if len(l) != 2 {
		t.Fatalf("messages: %+v", l)
	}
	for _, x := range l {
		c := pictures(t, x.m)
		if strings.Contains(x.title, "Port 3") != (len(c) == 1) || len(c) == 1 && !strings.HasPrefix(c[0], "Port empfangen – höchster Wert 4,8 MiB/s") {
			t.Errorf("%s: %q", x.title, c)
		}
	}
}

// A forecast shows the fill level it was calculated from.
func TestForecastChart(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv", nil)
	e.report(t, id, diskCheck(80))
	e.c.mu.Lock()
	f := e.c.alertPictures(model.Alert{DeviceID: id, CheckKey: "disk:/", CheckName: "Festplatte /", Severity: model.StateWarn, Started: e.clk.Now().Unix(),
		Metrics: []model.AlertMetric{{Name: forecastMetric, Instance: "/", Unit: "d", Warn: ptr(30), Below: true}}})
	e.c.mu.Unlock()
	if p := f(); len(p.Images) != 1 || !strings.HasPrefix(p.Images[0].Caption, MetricLabel("disk.usage")) {
		t.Fatalf("pictures: %+v", p.Images)
	}
}

// The quiet-time summary has one chart per metric, also when it raised several alerts.
func TestDigestCharts(t *testing.T) {
	e, s := notifyEnv(t)
	id := e.agentDevice(t, "srv", func(d *model.Device) { d.Thresholds = []model.Threshold{{Metric: "cpu.usage", Warn: ptr(80)}} })
	day := time.Date(2026, 11, 11, 0, 0, 0, 0, time.Local)
	if _, errs, err := e.c.SaveNotifyRule(NotifyRule{Name: "Nacht", Enabled: true, MinSeverity: model.StateWarn, Mail: true,
		QuietStart: "22:00", QuietEnd: "07:00", QuietDays: []int{1, 2, 3, 4, 5}, Digest: true}); err != nil || len(errs) > 0 {
		t.Fatalf("rule: %v %v", errs, err)
	}
	for i, v := range []float64{10, 90, 10, 85, 10} {
		e.at(day.Add(time.Duration(23+i) * time.Hour))
		e.report(t, id, cpuCheck(v))
	}
	e.at(day.Add(31*time.Hour + 30*time.Second))
	e.c.notifyTick()
	e.wait()
	l := s.take()
	if len(l) != 1 || len(l[0].m.Details.Rows) != 2 {
		t.Fatalf("digest: %+v", l)
	}
	if c := pictures(t, l[0].m); len(c) != 1 || c[0] != "srv: CPU-Auslastung – höchster Wert 90 % (00:00), zuletzt 10 %" {
		t.Fatalf("captions: %q", c)
	}
}
