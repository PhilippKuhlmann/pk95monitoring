// Package usual compares a backup with the ones before it. A backup can be reported as successful
// and still lack data (a disk taken out of the backup, a directory that was not mounted): it is much
// smaller than usual then. One that takes much longer hints at a failing disk or a slow target.
package usual

import (
	"fmt"
	"math"
	"slices"
)

const (
	// Backups is how many earlier backups are compared at most.
	Backups = 14
	// minSizes and minRuns are the earlier backups needed to know what is usual.
	minSizes = 2
	minRuns  = 5
	// leastBytes and leastSecs: a smaller difference is not worth mentioning.
	leastBytes = 100 << 20
	leastSecs  = 30 * 60
	// NoteSmaller is the share (percent) from which on the message names both sizes. The default
	// threshold of the metric is higher.
	NoteSmaller = 30
	// MuchLonger is the additional time (percent) that is mentioned: three times as long.
	MuchLonger = 200
)

// Smaller returns by how many percent size is below the usual size (the median of earlier, newest
// first), 0 when it is not or when the sizes vary that much anyway. ok is false while there are too
// few earlier backups. The median keeps a lasting change unusual for several backups, until most of
// them have the new size.
func Smaller(size float64, earlier []float64) (pct, median float64, ok bool) {
	earlier = earlier[:min(len(earlier), Backups)]
	if size <= 0 || len(earlier) < minSizes {
		return 0, 0, false
	}
	median = medianOf(earlier)
	diff := median - size
	var away []float64
	for _, v := range earlier {
		away = append(away, math.Abs(v-median))
	}
	if diff < leastBytes || diff < 3*medianOf(away) {
		return 0, median, true
	}
	return 100 * diff / median, median, true
}

// Longer returns by how many percent secs is above the usual duration (the median of earlier). It
// stays 0 unless the backup also took clearly longer than each of the earlier ones: a weekly full
// backup, or the first one after a VM was restarted, takes long every time.
func Longer(secs float64, earlier []float64) (pct, median float64, ok bool) {
	if secs <= 0 || len(earlier) < minRuns {
		return 0, 0, false
	}
	median = medianOf(earlier)
	if median <= 0 || secs-median < leastSecs || secs < 1.5*slices.Max(earlier) {
		return 0, median, true
	}
	return 100 * (secs - median) / median, median, true
}

func medianOf(list []float64) float64 {
	l := slices.Sorted(slices.Values(list))
	n := len(l)
	if n%2 == 1 {
		return l[n/2]
	}
	return (l[n/2-1] + l[n/2]) / 2
}

// Span writes a duration ("45 Sek.", "12 Min.", "3 Std. 10 Min.").
func Span(secs float64) string {
	s := int64(math.Round(secs))
	switch {
	case s < 60:
		return fmt.Sprintf("%d Sek.", s)
	case s < 3600:
		return fmt.Sprintf("%d Min.", s/60)
	case s%3600 < 60:
		return fmt.Sprintf("%d Std.", s/3600)
	}
	return fmt.Sprintf("%d Std. %d Min.", s/3600, s%3600/60)
}
