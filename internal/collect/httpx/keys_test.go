package httpx

import (
	"testing"

	"pk95monitoring/internal/model"
)

func TestUniqueNames(t *testing.T) {
	n := Names{}
	for i, want := range []string{"Berlin", "berlin (2)", "Berlin (2) (2)", "Köln", "Berlin (3)"} {
		if got := n.Unique([]string{"Berlin", "berlin", "Berlin (2)", "Köln", "Berlin"}[i]); got != want {
			t.Errorf("name %d: %q, want %q", i, got, want)
		}
	}
}

func TestCloneChecks(t *testing.T) {
	list := []model.Check{{Key: "a", Metrics: []model.Metric{{Name: "m", Value: 1}}, Facts: map[string]string{"f": "1"}}}
	c := CloneChecks(list)
	c[0].Metrics[0].Value, c[0].Facts["f"] = 2, "2"
	if list[0].Metrics[0].Value != 1 || list[0].Facts["f"] != "1" {
		t.Errorf("the original changed: %+v", list[0])
	}
}
