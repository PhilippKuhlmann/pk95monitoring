package proxmox

import (
	"math"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

// Guests with snapshots report the age of the oldest one; "current" is no snapshot.
func TestGuestSnapshots(t *testing.T) {
	_, c, d := setup(t)
	m := collect(t, c, d)
	age := func(ch model.Check) float64 {
		for _, mt := range ch.Metrics {
			if mt.Name == "snapshot.age" {
				return mt.Value
			}
		}
		return math.NaN()
	}
	mail := m["pve:vm:102"]
	if a := age(mail); math.Abs(a-12) > 0.1 || mail.Facts["Snapshots"] != "2" || !strings.HasPrefix(mail.Facts["Ältester Snapshot"], "vor-update vom ") ||
		!strings.Contains(mail.Message, "2 Snapshots, ältester 12 Tage alt") {
		t.Errorf("mail %v %+v", a, mail)
	}
	if sql := m["pve:vm:105"]; !strings.Contains(sql.Message, "1 Snapshot von gestern") {
		t.Errorf("sql %+v", sql)
	}
	if dc := m["pve:vm:100"]; !math.IsNaN(age(dc)) || dc.Facts["Snapshots"] != "" {
		t.Errorf("dc without snapshots %+v", dc)
	}
}

func TestAddSnapshots(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	ch := model.Check{Message: "gestoppt", Facts: map[string]string{}}
	addSnapshots(&ch, "vm/1", []snapshotInfo{{Name: "b", SnapTime: num(now.Add(-2 * time.Hour).Unix())}}, now)
	if ch.Message != "gestoppt · 1 Snapshot von heute" || len(ch.Metrics) != 1 || ch.Metrics[0].Value > 0.1 {
		t.Errorf("today %+v", ch)
	}
	// a hair under 12 days: message and metric agree (no "11 Tage" next to 12)
	ch = model.Check{Facts: map[string]string{}}
	addSnapshots(&ch, "vm/1", []snapshotInfo{{Name: "a", SnapTime: num(now.Add(-12*24*time.Hour + time.Second).Unix())}}, now)
	if ch.Message != " · 1 Snapshot, 12 Tage alt" || ch.Metrics[0].Value != 12 {
		t.Errorf("boundary %+v", ch)
	}
	ch = model.Check{Facts: map[string]string{}}
	addSnapshots(&ch, "vm/1", nil, now)
	if len(ch.Metrics) != 0 || len(ch.Facts) != 0 {
		t.Errorf("none %+v", ch)
	}
}
