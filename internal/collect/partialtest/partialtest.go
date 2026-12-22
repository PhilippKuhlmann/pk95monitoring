// Package partialtest checks the failed areas a collector reports (model.Partial) in tests.
package partialtest

import (
	"slices"
	"testing"

	"pk95monitoring/internal/model"
)

// Want fails the test unless err reports exactly the given failed areas (in any order); without
// areas err must be an untyped nil.
func Want(t *testing.T, err error, prefixes ...string) {
	t.Helper()
	if len(prefixes) == 0 {
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		return
	}
	areas, ok := model.FailedPart(err)
	if !ok {
		t.Fatalf("error %v, want the failed areas %q", err, prefixes)
	}
	var got []string
	for _, a := range areas {
		if a.Err == nil {
			t.Errorf("area %s without an error", a.Prefix)
		}
		got = append(got, a.Prefix)
	}
	slices.Sort(got)
	got = slices.Compact(got)
	slices.Sort(prefixes)
	if !slices.Equal(got, prefixes) {
		t.Errorf("failed areas %q, want %q (%v)", got, prefixes, err)
	}
}
