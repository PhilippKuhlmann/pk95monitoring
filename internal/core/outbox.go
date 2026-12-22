package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

// The outbox makes sure a notification arrives: the line or the mail server is often down in the
// very moment an alert opens. Every message is stored before the first attempt and removed when
// all its channels delivered it. Failed channels are tried again (outboxPauses); a message about
// an alert that ended or was reported again meanwhile is dropped. Messages with a later first
// attempt ("Wieder OK" held by a quiet time) wait here, too. The store keeps no secrets of the
// channels: every attempt uses the current settings.

// KindOutbox is the store kind of outItem.
const KindOutbox = "outbox"

const (
	outboxMaxAge = 24 * 3600 // seconds after which an undelivered message is given up
	outboxMax    = 500       // messages kept; the oldest are given up first
)

// outboxPauses are the waits between the attempts; the last one repeats.
var outboxPauses = []time.Duration{time.Minute, 5 * time.Minute, 15 * time.Minute, time.Hour}

// alertRef ties a message to an alert.
type alertRef struct {
	Alert int64 `json:"alert,omitempty"` // 0 = no alert
	End   bool  `json:"end,omitempty"`   // the message tells that the alert ended ("Wieder OK")
}

// outItem is one message with the channels that still have to deliver it.
type outItem struct {
	ID       string         `json:"id"`
	Channels []string       `json:"channels"` // notify.ChannelMail, …
	MailTo   string         `json:"mail_to"`
	Msg      notify.Message `json:"msg"`
	Ref      alertRef       `json:"ref"`
	Tries    int            `json:"tries"`
	Created  int64          `json:"created"`
	Next     int64          `json:"next"` // time of the next attempt

	pictures func() notify.Pictures // draws the pictures (not after a restart), nil = none
	busy     bool                   // an attempt is running
	idle     chan struct{}          // closed when it is over
}

// claim marks it for an attempt, release ends that. Caller holds c.omu.
func (it *outItem) claim() { it.busy, it.idle = true, make(chan struct{}) }

func (it *outItem) release() {
	it.busy = false
	close(it.idle)
}

// loadOutbox reads the messages the last run could not deliver.
func (c *Core) loadOutbox() error {
	list, err := store.List[outItem](c.St, KindOutbox)
	if err != nil {
		return err
	}
	for _, it := range list {
		c.outbox[it.ID] = &it
	}
	return nil
}

// send delivers m in the background when a channel is on and gate passes the filter.
func (c *Core) send(m notify.Message, gate string, ref alertRef) {
	ns := c.Settings().Notify
	if !channelsOn(ns) || !ns.Wants(gate) {
		return
	}
	c.deliver(ns, m, ref)
}

// deliver sends m with the channels and recipients of ns in the background and tries again when
// a channel fails.
func (c *Core) deliver(ns notify.Settings, m notify.Message, ref alertRef) {
	c.enqueue(ns, m, ref, 0)
}

// enqueue puts m into the outbox; the first attempt is at once or, with notBefore, at that time.
func (c *Core) enqueue(ns notify.Settings, m notify.Message, ref alertRef, notBefore int64) {
	now := c.Now().Unix()
	it := &outItem{ID: newID(12), Channels: ns.Channels(), Msg: m, Ref: ref, Created: now, Next: max(now, notBefore), pictures: m.Pictures}
	if ns.MailEnabled {
		it.MailTo = ns.MailTo
	}
	c.omu.Lock()
	c.supersede(it)
	c.outbox[it.ID] = it
	var drop []string
	for len(c.outbox) > outboxMax {
		oldest := it
		for _, o := range c.outbox {
			if !o.busy && o.Created < oldest.Created {
				oldest = o
			}
		}
		if oldest == it {
			break // everything else is being sent right now
		}
		delete(c.outbox, oldest.ID)
		drop = append(drop, oldest.ID)
		log.Printf("notify: outbox full, given up: %s", oldest.Msg.Title)
	}
	first := it.Next <= now
	var before []chan struct{} // earlier messages about the alert being sent right now
	for _, o := range c.outbox {
		if o != it && o.busy && ref.Alert != 0 && o.Ref.Alert == ref.Alert {
			before = append(before, o.idle)
		}
	}
	it.claim()
	stored := *it
	c.omu.Unlock()

	c.notifyWG.Add(1)
	go func() {
		defer c.notifyWG.Done()
		for _, id := range drop {
			c.forgetItem(id)
		}
		// Stored before the first attempt: a server that stops meanwhile sends it after the start.
		if err := c.St.Put(KindOutbox, stored.ID, stored); err != nil {
			log.Printf("outbox: %v", err)
		}
		if first {
			// "Wieder OK" must not overtake "Kritisch"; a stuck channel must not hold it for long
			limit := time.After(notifyTimeout)
			for _, idle := range before {
				select {
				case <-idle:
				case <-limit:
				}
			}
			if len(before) > 0 { // what failed just now is out of date
				c.omu.Lock()
				c.supersede(it)
				c.omu.Unlock()
			}
			c.attempt(it)
			return
		}
		c.omu.Lock()
		it.release()
		c.omu.Unlock()
	}()
}

// supersede drops the waiting messages about the same alert whose channels and recipients all
// get the new message: it says how the alert is now. Caller holds c.omu.
func (c *Core) supersede(it *outItem) {
	if it.Ref.Alert == 0 {
		return
	}
	to := notify.Recipients(strings.ToLower(it.MailTo))
	for id, o := range c.outbox {
		if o.Ref.Alert != it.Ref.Alert || o.busy || o.Tries == 0 {
			continue
		}
		covered := !slices.ContainsFunc(o.Channels, func(ch string) bool { return !slices.Contains(it.Channels, ch) })
		if slices.Contains(o.Channels, notify.ChannelMail) {
			covered = covered && !slices.ContainsFunc(notify.Recipients(strings.ToLower(o.MailTo)), func(a string) bool { return !slices.Contains(to, a) })
		}
		if covered {
			delete(c.outbox, id)
			c.forgetLater(id)
		}
	}
}

func (c *Core) forgetItem(id string) {
	if err := c.St.Delete(KindOutbox, id); err != nil && !errors.Is(err, store.ErrNotFound) {
		log.Printf("outbox: %v", err)
	}
}

// forgetLater removes a stored message in the background.
func (c *Core) forgetLater(id string) {
	c.notifyWG.Add(1)
	go func() {
		defer c.notifyWG.Done()
		c.forgetItem(id)
	}()
}

// attempt tries to deliver it (marked busy by the caller) over its channels.
func (c *Core) attempt(it *outItem) {
	set := c.Settings().Notify
	ns := set
	ns.MailEnabled = set.MailEnabled && slices.Contains(it.Channels, notify.ChannelMail)
	ns.HookEnabled = set.HookEnabled && slices.Contains(it.Channels, notify.ChannelHook)
	ns.TelegramEnabled = set.TelegramEnabled && slices.Contains(it.Channels, notify.ChannelTelegram)
	ns.MailTo = it.MailTo
	if !channelsOn(ns) { // the channels were switched off meanwhile
		c.done(it)
		return
	}
	m := it.Msg
	m.Pictures = it.pictures
	if m.Pictures != nil && (ns.MailEnabled || ns.TelegramEnabled && ns.TelegramFiles) {
		m = withPictures(m)
	}
	if it.Tries > 0 {
		m = delayed(m, fmt.Sprintf("Diese Meldung kommt verspätet: Sie ist von %s und ließ sich vorher nicht zustellen.", c.fmtTime(it.Created)))
	}
	ctx, cancel := context.WithTimeout(context.Background(), notifyTimeout)
	defer cancel()
	err := c.Notify(ctx, ns, m)
	fresh := c.noteDelivery(ns, err)
	failed := undelivered(ns, err)
	now := c.Now().Unix()
	if err != nil {
		log.Printf("notify: %v", err)
	}
	if fresh {
		body := err.Error()
		if len(failed) > 0 {
			body += "\nDie Zustellung wird wiederholt."
		}
		c.notifyEvent("Benachrichtigung fehlgeschlagen", body)
	}
	if len(failed) == 0 {
		c.done(it)
		return
	}
	pause := outboxPauses[min(it.Tries, len(outboxPauses)-1)]
	if now-it.Created >= outboxMaxAge {
		c.done(it)
		c.notifyEvent("Benachrichtigung aufgegeben", fmt.Sprintf("%s\nNach 24 Stunden nicht zugestellt über: %s.", it.Msg.Title, strings.Join(failed, ", ")))
		return
	}
	c.omu.Lock()
	it.Channels, it.Tries, it.Next = failed, it.Tries+1, now+int64(pause.Seconds())
	stored := *it
	c.omu.Unlock()
	if err := c.St.Put(KindOutbox, stored.ID, stored); err != nil {
		log.Printf("outbox: %v", err)
	}
	c.omu.Lock()
	it.release() // only now: whoever drops the message deletes it from the store, too
	c.omu.Unlock()
}

func (c *Core) done(it *outItem) {
	c.omu.Lock()
	delete(c.outbox, it.ID)
	it.release()
	c.omu.Unlock()
	c.forgetItem(it.ID)
}

// notifyEvent logs a problem of the notifications themselves (never notified).
func (c *Core) notifyEvent(title, body string) {
	ev := store.Event{TS: c.Now().Unix(), Severity: "warning", Source: "Benachrichtigung", Title: title, Body: body}
	if _, err := c.St.AddEvent(ev); err != nil {
		log.Printf("event: %v", err)
	}
}

// undelivered lists the channels of ns that did not deliver the message. A mail some of its
// recipients were refused for did go out to the others: trying again would send it twice.
func undelivered(ns notify.Settings, err error) []string {
	if err == nil {
		return nil
	}
	list := notify.ChannelErrors(err)
	if len(list) == 0 { // not from a single channel: all of them
		return ns.Channels()
	}
	var out []string
	for _, ce := range list {
		var rej *notify.Rejected
		if !errors.As(ce.Err, &rej) {
			out = append(out, ce.Channel)
		}
	}
	return out
}

// delayed adds a note to a message.
func delayed(m notify.Message, note string) notify.Message {
	d := notify.Details{}
	if m.Details != nil {
		d = *m.Details
	}
	if d.Note != "" {
		note = d.Note + " " + note
	}
	d.Note = note
	m.Details = &d
	return m
}

// outboxTick sends the waiting messages that are due (every 30 s). A message about an alert that
// ended meanwhile is dropped: its "Wieder OK" is a message of its own.
func (c *Core) outboxTick() {
	c.mu.Lock()
	open := map[int64]bool{}
	for _, oa := range c.open {
		open[oa.a.ID] = true
	}
	c.mu.Unlock()
	now := c.Now().Unix()
	var due []*outItem
	c.omu.Lock()
	for id, it := range c.outbox {
		if it.busy {
			continue
		}
		if it.Ref.Alert != 0 && !it.Ref.End && !open[it.Ref.Alert] {
			delete(c.outbox, id)
			c.forgetLater(id)
			continue
		}
		// a clock set back must not hold a message for longer than its pause
		if it.Next > now && (it.Tries == 0 || it.Next-now <= int64(outboxPauses[len(outboxPauses)-1].Seconds())) {
			continue
		}
		it.claim()
		due = append(due, it)
	}
	c.omu.Unlock()
	slices.SortFunc(due, func(a, b *outItem) int { return int(a.Created - b.Created) })
	if len(due) == 0 {
		return
	}
	c.notifyWG.Add(1)
	go func() { // one after another: after a long outage many may wait
		defer c.notifyWG.Done()
		for _, it := range due {
			c.attempt(it)
		}
	}()
}

// restoreAlert is the runtime state of an alert read from the store.
func restoreAlert(a model.Alert) *openAlert {
	oa := &openAlert{a: a, notified: a.Started, reported: a.Started, peak: a.Worst()}
	if p := a.Progress; p.Known {
		oa.notified, oa.peak = p.Notified, p.Peak
		for id, r := range p.Rules {
			st, _ := oa.state(id)
			*st = r
		}
	}
	return oa
}
