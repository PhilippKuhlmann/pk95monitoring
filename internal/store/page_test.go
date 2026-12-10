package store

import (
	"context"
	"testing"

	"pk95monitoring/internal/model"
)

func TestPages(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	// events 1 to 10 at 100, 110, … 190; every second one is a warning
	for i := range 10 {
		sev := "info"
		if i%2 == 1 {
			sev = "warning"
		}
		if _, err := s.AddEvent(Event{TS: int64(100 + 10*i), Severity: sev, Source: "t", Title: "t"}); err != nil {
			t.Fatal(err)
		}
		if _, err := s.OpenAlert(model.Alert{DeviceID: "d" + sev, CheckKey: "cpu", Severity: model.StateWarn, Started: int64(100 + 10*i)}); err != nil {
			t.Fatal(err)
		}
	}
	for _, tt := range []struct {
		name        string
		sev         string
		at          PageAt
		first       int64 // time of the first entry
		n           int
		page, pages int
	}{
		{"first", "", PageAt{Page: 1, Size: 4}, 190, 4, 1, 3},
		{"last is shorter", "", PageAt{Page: 3, Size: 4}, 110, 2, 3, 3},
		{"beyond the end", "", PageAt{Page: 99, Size: 4}, 110, 2, 3, 3},
		{"no page", "", PageAt{Size: 4}, 190, 4, 1, 3},
		{"full last page", "", PageAt{Page: 2, Size: 5}, 140, 5, 2, 2},
		{"time on page 2", "", PageAt{Before: 150, Size: 4}, 150, 4, 2, 3}, // 140 is the sixth
		{"time at the edge", "", PageAt{Before: 160, Size: 4}, 150, 4, 2, 3},
		{"time after all", "", PageAt{Before: 999, Size: 4}, 190, 4, 1, 3},
		{"time before all", "", PageAt{Before: 50, Size: 4}, 110, 2, 3, 3},
		{"filtered", "warning", PageAt{Page: 2, Size: 2}, 150, 2, 2, 3},
		{"filtered time", "warning", PageAt{Before: 130, Size: 2}, 110, 1, 3, 3},
	} {
		t.Run(tt.name, func(t *testing.T) {
			evs, p, err := s.EventsPage(ctx, tt.sev, tt.at)
			if err != nil || len(evs) != tt.n || evs[0].TS != tt.first || p.Page != tt.page || p.Pages != tt.pages {
				t.Errorf("events %+v %+v %v", evs, p, err)
			}
			q := AlertQuery{}
			if tt.sev != "" {
				q.DeviceID = "d" + tt.sev
			}
			list, p, err := s.AlertsPage(ctx, q, tt.at)
			if err != nil || len(list) != tt.n || list[0].Started != tt.first || p.Page != tt.page || p.Pages != tt.pages {
				t.Errorf("alerts %+v %+v %v", list, p, err)
			}
		})
	}
	if evs, p, err := s.EventsPage(ctx, "critical", PageAt{Page: 3, Size: 4}); err != nil || evs == nil || len(evs) != 0 || p.Page != 1 || p.Pages != 1 || p.Total != 0 {
		t.Errorf("empty: %v %+v %v", evs, p, err)
	}
}
