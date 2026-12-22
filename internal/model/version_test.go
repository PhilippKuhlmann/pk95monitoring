package model

import "testing"

func TestNewerVersion(t *testing.T) {
	// each one is newer than all before it
	order := []string{"0.9.0", "0.69.1", "v1.0.0-rc.1", "1.0.0-rc.2", "1.0.0-rc.10", "v1.0", "1.0.1-rc.1", "1.0.1"}
	for i, a := range order {
		for j, b := range order {
			if got := NewerVersion(a, b); got != (i > j) {
				t.Errorf("%s > %s = %v", a, b, got)
			}
		}
	}
	for _, c := range [][2]string{{"1.0.0", "1.0.0"}, {"1.0.0-4-gabc123", "1.0.0"}, {"1.0.0", "1.0.0-4-gabc123"}, {"1.0.0-rc.1-4-gabc123", "1.0.0-rc.1"},
		{"1.0.0-rc1", "1.0.0-rc.1"}, {"1.0.0", "dev"}, {"dev", "1.0.0"}, {"", "1.0.0"}, {"1.0.0.0", "0.1.0"}, {"1.-1", "0.1"}} {
		if NewerVersion(c[0], c[1]) {
			t.Errorf("%s counts as newer than %s", c[0], c[1])
		}
	}
	if !NewerVersion("1.0.0", "1.0.0-rc.1-4-gabc123") {
		t.Error("the release is not newer than a build after its candidate")
	}
}
