package httpx

import (
	"math"
	"strings"
)

// maxText is how much of a text sent by a device goes into an error message, in characters.
const maxText = 300

// Clip shortens a text sent by a device for an error message: one line, at most maxText
// characters. A broken or hostile device could otherwise fill the database and the notifications.
func Clip(s string) string {
	cut := len(s) > 8*maxText
	if cut {
		s = s[:8*maxText] // bytes, before splitting a possibly huge text into words
	}
	r := []rune(strings.ToValidUTF8(strings.Join(strings.Fields(s), " "), ""))
	if len(r) > maxText {
		r, cut = r[:maxText], true
	}
	if cut {
		return strings.TrimSpace(string(r)) + "…"
	}
	return string(r)
}

// Finite reports whether f is a usable number. strconv.ParseFloat accepts "Inf" and "NaN",
// which neither the checks nor JSON can express.
func Finite(f float64) bool { return !math.IsInf(f, 0) && !math.IsNaN(f) }
