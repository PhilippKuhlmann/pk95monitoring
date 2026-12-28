package core

import (
	"math"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

const mib = 1 << 20

// course is an hourly series of n days up to end; f gives the value of an hour of a day (0 = oldest).
func course(end time.Time, n int, f func(day int, t time.Time) float64) (out []store.Point) {
	start := end.AddDate(0, 0, -n)
	for t := start; t.Before(end); t = t.Add(time.Hour) {
		if v := f(int(t.Sub(start).Hours()+1)/24, t); !math.IsNaN(v) {
			out = append(out, store.Point{TS: t.Unix(), Avg: v})
		}
	}
	return out
}

func TestUnusual(t *testing.T) {
	end := time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC) // a Thursday, so the last day is a Wednesday
	last := func(t time.Time) bool { return end.Sub(t) <= 24*time.Hour }
	quiet := func(t time.Time) float64 { return 2*mib + mib*math.Sin(float64(t.Hour())) }
	find := func(days int, r anomalyRule, f func(day int, t time.Time) float64) ([]hit, bool) {
		return unusual(course(end, days, f), r, end.AddDate(0, 0, -2).Unix(), time.UTC)
	}
	night := func(from, to int, v float64) func(int, time.Time) float64 {
		return func(_ int, t time.Time) float64 {
			if last(t) && t.Hour() >= from && t.Hour() < to {
				return v
			}
			return quiet(t)
		}
	}

	hits, judged := find(40, trafficRule, night(2, 5, 110*mib))
	if !judged || len(hits) != 2 || hits[0].kind != store.AnomalyHours || hits[1].kind != store.AnomalyDay {
		t.Fatalf("night copy: %+v", hits)
	}
	if h := hits[0]; time.Unix(h.from, 0).UTC().Hour() != 2 || h.to-h.from != 3*3600 || h.value != 110*mib || h.usual > 4*mib || h.high > 4*mib {
		t.Errorf("hours: %+v", h)
	}
	if d := hits[1]; d.value < 1000*gib || d.usual > 300*gib || d.to-d.from != 86399 {
		t.Errorf("day: %+v", d)
	}

	for name, c := range map[string]struct {
		days int
		rule anomalyRule
		f    func(day int, t time.Time) float64
	}{
		"nothing special":              {40, trafficRule, func(_ int, t time.Time) float64 { return quiet(t) }},
		"every night the same":         {40, trafficRule, func(_ int, t time.Time) float64 { return quiet(t) + 100*mib*b2f(t.Hour() == 3) }},
		"every Wednesday the same":     {40, trafficRule, func(_ int, t time.Time) float64 { return quiet(t) + 100*mib*b2f(t.Hour() == 3 && t.Weekday() == time.Wednesday) }},
		"many times nothing":           {40, trafficRule, func(_ int, t time.Time) float64 { return 100 + 50000*b2f(last(t)) }},
		"less than usual":              {40, trafficRule, func(_ int, t time.Time) float64 { return 100 * mib * b2f(!last(t)) }},
		"CPU a little higher":          {40, anomalyRules["cpu.usage"], func(_ int, t time.Time) float64 { return 20 + 15*b2f(last(t)) }},
		"it was as high two weeks ago": {40, trafficRule, func(day int, t time.Time) float64 { return quiet(t) + 100*mib*b2f(t.Hour() == 3 && (last(t) || t.Weekday() == time.Wednesday && day > 24)) }},
	} {
		if hits, judged := find(c.days, c.rule, c.f); !judged || len(hits) != 0 {
			t.Errorf("%s: judged %v, %+v", name, judged, hits)
		}
	}

	// Too little history says nothing, a week of it is enough.
	if hits, judged := find(4, trafficRule, night(2, 5, 110*mib)); judged || len(hits) != 0 {
		t.Errorf("four days: judged %v, %+v", judged, hits)
	}
	if hits, _ := find(7, trafficRule, night(2, 5, 110*mib)); len(hits) != 2 {
		t.Errorf("a week: %+v", hits)
	}
	// Two nights in a row: the first one must not make the second one normal.
	if hits, _ := find(8, trafficRule, func(_ int, t time.Time) float64 { return quiet(t) + 100*mib*b2f(end.Sub(t) <= 48*time.Hour && t.Hour() == 3) }); len(hits) < 2 {
		t.Errorf("second night: %+v", hits)
	}
	// A day that is not over has no total; gaps and NaN do not matter.
	half := course(end.Add(-10*time.Hour), 40, night(2, 5, 110*mib))
	half[5].Avg = math.NaN()
	if hits, _ := unusual(half, trafficRule, end.AddDate(0, 0, -2).Unix(), time.UTC); len(hits) != 1 || hits[0].kind != store.AnomalyHours {
		t.Errorf("unfinished day: %+v", hits)
	}
}

func b2f(b bool) float64 {
	if b {
		return 1
	}
	return 0
}

// TestFindAnomalies goes through the store: found once, continued by later runs, listed with the name.
func TestFindAnomalies(t *testing.T) {
	c := newEnv(t, Options{}).c
	if err := c.ImportDevice(model.Device{ID: "srv", Name: "srv01", Type: model.TypeAgent, Enabled: true, Agent: &model.AgentConfig{}}); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 16, 4, 30, 0, 0, time.Local)
	c.Now = func() time.Time { return now }
	var times []int64
	for ts := now.AddDate(0, 0, -20).Unix(); ts < now.Unix(); ts += 900 {
		times = append(times, ts)
	}
	from := time.Date(2026, 12, 16, 2, 0, 0, 0, time.Local).Unix()
	check := func(ts int64) []model.Check {
		v := 2e6
		if ts >= from {
			v = 118e6
		}
		return []model.Check{{Key: "if:eth0", Metrics: []model.Metric{{Name: "net.tx", Instance: "eth0", Value: v, Unit: "B/s"}, {Name: "disk.usage", Instance: "/", Value: 50, Unit: "%"}}}}
	}
	if err := c.St.WriteHistory("srv", times, check); err != nil {
		t.Fatal(err)
	}
	run := func() AnomalyList {
		t.Helper()
		if err := c.St.Rollup(now.Unix()); err != nil {
			t.Fatal(err)
		}
		if err := c.FindAnomalies(); err != nil {
			t.Fatal(err)
		}
		l, err := c.Anomalies(now.AddDate(0, 0, -7).Unix(), now.Unix())
		if err != nil {
			t.Fatal(err)
		}
		return l
	}
	l := run()
	if len(l.Anomalies) != 1 || l.Total != 1 || l.Series != 1 || l.Last != now.Unix() || l.AI {
		t.Fatalf("first run: %+v", l)
	}
	a := l.Anomalies[0]
	if a.DeviceName != "srv01" || a.Started != from || a.Ended != from+2*3600 || a.Gone || a.Label != "Netzwerk gesendet" {
		t.Errorf("anomaly: %+v", a)
	}
	if got := run(); len(got.Anomalies) != 1 || got.Anomalies[0].ID != a.ID {
		t.Errorf("same time again: %+v", got.Anomalies)
	}
	old := now.Unix()
	now = now.Add(2 * time.Hour)
	var more []int64
	for ts := old; ts < now.Unix(); ts += 900 {
		more = append(more, ts)
	}
	if err := c.St.WriteHistory("srv", more, check); err != nil {
		t.Fatal(err)
	}
	if got := run(); len(got.Anomalies) != 1 || got.Anomalies[0].ID != a.ID || got.Anomalies[0].Ended != from+4*3600 {
		t.Errorf("it goes on: %+v", got.Anomalies)
	}
	if n, _ := c.St.ActiveAlerts(); len(n) != 0 {
		t.Errorf("an anomaly raised an alert: %+v", n)
	}
	if err := c.DeleteDevice("srv"); err != nil {
		t.Fatal(err)
	}
	if got, _ := c.Anomalies(from, now.Unix()); len(got.Anomalies) != 1 || !got.Anomalies[0].Gone || got.Anomalies[0].DeviceName != "srv01" {
		t.Errorf("deleted device: %+v", got.Anomalies)
	}
}
