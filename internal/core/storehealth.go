package core

import (
	"errors"
	"fmt"
	"log"
	"sync"

	"pk95monitoring/internal/store"
)

// storeHealth notices that the database cannot be written (disk full, read-only volume). Alerts
// keep working from memory, but nothing else on the server would tell.
type storeHealth struct {
	mu    sync.Mutex
	since int64 // first failed write since the last good one, 0 = writable
	err   error
	told  bool
}

// storeFailAfter is how long writes have to fail before it is reported: a single busy moment is
// no outage.
const storeFailAfter = 60 // seconds

// noteStore records the result of a write.
func (c *Core) noteStore(err error) {
	if errors.Is(err, store.ErrNotFound) {
		return
	}
	h := &c.dbFail
	h.mu.Lock()
	defer h.mu.Unlock()
	switch {
	case err == nil:
		h.since, h.err = 0, nil
	case h.since == 0:
		h.since, h.err = c.Now().Unix(), err
	default:
		h.err = err
	}
}

// storeTick reports a database that cannot be written, and when it can be again.
func (c *Core) storeTick() {
	c.mu.Lock()
	for id, at := range c.unclosed {
		if err := c.St.CloseAlert(id, at); err != nil {
			c.noteStore(err)
			break
		}
		c.noteStore(nil)
		delete(c.unclosed, id)
	}
	c.mu.Unlock()

	h := &c.dbFail
	h.mu.Lock()
	since, err, told := h.since, h.err, h.told
	now := c.Now().Unix()
	down := since != 0 && now-since >= storeFailAfter
	if down != told && (down || since == 0) {
		h.told = down
	} else {
		h.mu.Unlock()
		return
	}
	h.mu.Unlock()
	if down {
		c.Event("critical", "PK95 Monitoring", "Datenbank nicht beschreibbar",
			fmt.Sprintf("Seit %s lässt sich nichts speichern: %v. Alarme werden weiter gemeldet, aber Messwerte, Ereignisse und Änderungen gehen verloren. Bitte den Speicherplatz des Servers prüfen.", c.fmtTime(since), err), nil, true)
		return
	}
	log.Printf("store: writable again")
	c.event("info", "PK95 Monitoring", "Datenbank wieder beschreibbar", "Messwerte und Ereignisse werden wieder gespeichert.", nil, true, "critical")
}
