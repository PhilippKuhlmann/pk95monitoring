package model

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"testing"
)

func TestPartial(t *testing.T) {
	var p Partial
	p.Add(nil, "a:")
	if err := p.Err(); err != nil {
		t.Fatalf("nothing failed: %v", err)
	}
	p.Add(errors.New("HTTP 500"), "a:", "b")
	p.Add(errors.New("HTTP 500"), "c:")
	areas, ok := FailedPart(fmt.Errorf("poll: %w", p.Err()))
	if !ok || len(areas) != 3 || areas[1].Prefix != "b" {
		t.Fatalf("areas: %+v %v", areas, ok)
	}
	if got := p.Err().Error(); got != "Teilweise nicht lesbar: HTTP 500" {
		t.Fatalf("text: %q", got)
	}
	p.AddKnown(errors.New("offline"), "d:")
	if areas := p.Areas(); len(areas) != 4 || areas[2].Known || !areas[3].Known {
		t.Fatalf("known areas: %+v", areas)
	}
	if _, ok := FailedPart(errors.New("offline")); ok {
		t.Fatal("an ordinary error is no partial one")
	}
}

func TestLimitChecksUniqueAndFinite(t *testing.T) {
	cached := []Metric{{Name: "a", Value: 1, Unit: "a unit that is much too long"}, {Name: "b", Value: math.Inf(1)}, {Name: "c", Value: math.NaN()}}
	long := ""
	for range MaxCheckKeyLen {
		long += "x"
	}
	got := LimitChecks([]Check{{Key: "vpn:Filiale", Metrics: cached}, {Key: "vpn:Filiale"}, {Key: "vpn:Filiale (2)"}, {Key: "vpn:Filiale"}, {Key: long}, {Key: long}})
	want := []string{"vpn:Filiale", "vpn:Filiale (2)", "vpn:Filiale (2) (2)", "vpn:Filiale (3)", long, long[:MaxCheckKeyLen-4] + " (2)"}
	for i, ch := range got {
		if ch.Key != want[i] {
			t.Errorf("key %d = %q, want %q", i, ch.Key, want[i])
		}
	}
	if len(got[0].Metrics) != 1 || got[0].Metrics[0].Name != "a" {
		t.Fatalf("metrics: %+v", got[0].Metrics)
	}
	if _, err := json.Marshal(got); err != nil {
		t.Fatal(err)
	}
	if len(cached) != 3 || cached[0].Unit != "a unit that is much too long" {
		t.Fatalf("the caller's metrics were changed: %+v", cached)
	}
}
