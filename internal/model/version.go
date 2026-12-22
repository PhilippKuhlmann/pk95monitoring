package model

import (
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// rcRe matches the suffix of a release candidate ("rc.1", also "rc1").
var rcRe = regexp.MustCompile(`^rc\.?(\d{1,6})(?:-|$)`)

// Version splits "v1.2.3" into 1, 2, 3 and the number of the release candidate ("1.2.3-rc.1");
// a release has the highest one, so it is newer than its candidates. Any other suffix
// ("-4-gabc123" of a build between two releases) is ignored. ok is false for what is no version,
// such as "dev".
func Version(v string) (out [4]int, ok bool) {
	v, suffix, _ := strings.Cut(strings.TrimPrefix(strings.TrimSpace(v), "v"), "-")
	parts := strings.Split(v, ".")
	if len(parts) < 2 || len(parts) > 3 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return out, false
		}
		out[i] = n
	}
	out[3] = math.MaxInt
	if m := rcRe.FindStringSubmatch(suffix); m != nil {
		out[3], _ = strconv.Atoi(m[1])
	}
	return out, true
}

// NewerVersion reports whether version a is newer than b, false when one of them is no version.
func NewerVersion(a, b string) bool {
	va, okA := Version(a)
	vb, okB := Version(b)
	return okA && okB && slices.Compare(va[:], vb[:]) > 0
}
