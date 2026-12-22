package httpx

import (
	"maps"
	"slices"
	"strconv"
	"strings"

	"pk95monitoring/internal/model"
)

// Names makes names unique within one poll: two checks with the same key would overwrite each
// other in the core, so their alert would open and close on every poll. The first keeps its
// name, later ones get a number in the order the device lists them.
type Names map[string]bool

// Unique returns name, or "name (2)", "name (3)" … when it was used before (ignoring case).
func (n Names) Unique(name string) string {
	out := name
	for i := 2; n[strings.ToLower(out)]; i++ {
		out = name + " (" + strconv.Itoa(i) + ")"
	}
	n[strings.ToLower(out)] = true
	return out
}

// CloneChecks copies checks that a collector keeps between polls: the core changes the metrics
// and facts of the checks it gets.
func CloneChecks(list []model.Check) []model.Check {
	out := slices.Clone(list)
	for i := range out {
		out[i].Metrics, out[i].Facts = slices.Clone(out[i].Metrics), maps.Clone(out[i].Facts)
	}
	return out
}
