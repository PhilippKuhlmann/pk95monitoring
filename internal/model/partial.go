package model

import (
	"errors"
	"strings"
	"sync"
)

// Partial is the error of a collection that reached the device but could not read some of its
// areas. The checks returned along with it are good; the checks of the failed areas are missing
// although nothing says they are gone, so the core keeps the last known ones as unknown instead
// of ending their alerts. Collectors fill it with Add (safe for concurrent use) and return Err().
type Partial struct {
	mu    sync.Mutex
	areas []FailedArea
}

// FailedArea is one area that could not be read.
type FailedArea struct {
	Prefix string // check key, or the prefix of the keys, of the area ("pbs:verify:")
	Err    error
	Known  bool // another check reports the cause (AddKnown)
}

// Add records that the checks with the given key prefixes could not be read. A nil err is
// ignored.
func (p *Partial) Add(err error, prefixes ...string) { p.add(err, false, prefixes) }

// AddKnown is Add for a cause that a check of its own reports (a node that is offline): the
// checks are kept the same way, but the poll does not count as incomplete. One cause must not
// raise two alerts.
func (p *Partial) AddKnown(err error, prefixes ...string) { p.add(err, true, prefixes) }

func (p *Partial) add(err error, known bool, prefixes []string) {
	if err == nil {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, x := range prefixes {
		p.areas = append(p.areas, FailedArea{Prefix: x, Err: err, Known: known})
	}
}

// Err returns p as an error, nil when every area was read.
func (p *Partial) Err() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.areas) == 0 {
		return nil
	}
	return p
}

// Areas lists the failed areas.
func (p *Partial) Areas() []FailedArea {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]FailedArea(nil), p.areas...)
}

func (p *Partial) Error() string {
	var msgs []string
	seen := map[string]bool{}
	for _, a := range p.Areas() {
		if m := a.Err.Error(); !seen[m] {
			seen[m] = true
			msgs = append(msgs, m)
		}
	}
	return "Teilweise nicht lesbar: " + strings.Join(msgs, "; ")
}

// FailedPart returns the failed areas when err only means that parts of a device could not be
// read, nil and false for every other error (and for none).
func FailedPart(err error) ([]FailedArea, bool) {
	var p *Partial
	if errors.As(err, &p) {
		return p.Areas(), true
	}
	return nil, false
}
