package httpx

import (
	"math"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestClip(t *testing.T) {
	if s := Clip("  no such\n datastore "); s != "no such datastore" {
		t.Errorf("short text %q", s)
	}
	for _, long := range []string{strings.Repeat("ä", 1<<20), strings.Repeat("x y ", 1<<20), strings.Repeat(" ", 1<<20)} {
		if s := Clip(long); utf8.RuneCountInString(s) > maxText+1 || !strings.HasSuffix(s, "…") || !utf8.ValidString(s) {
			t.Errorf("long text: %d characters, %q", utf8.RuneCountInString(s), s)
		}
	}
}

func TestFinite(t *testing.T) {
	if !Finite(0) || !Finite(-1.5) || Finite(math.Inf(1)) || Finite(math.Inf(-1)) || Finite(math.NaN()) {
		t.Error("Finite")
	}
}
