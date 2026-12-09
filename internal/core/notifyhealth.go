package core

import (
	"slices"
	"strings"

	"pk95monitoring/internal/notify"
)

// NotifyFailure is a notification channel whose last message could not be delivered. The
// dashboard shows it: without it everything looks fine while no alert arrives.
type NotifyFailure struct {
	Channel string `json:"channel"` // notify.ChannelMail, …
	Error   string `json:"error"`
	Since   int64  `json:"since"` // first failure since the last delivery
}

// noteDelivery records the result of a message sent with ns for each of its channels and
// reports whether a channel failed that worked before. A delivery over one channel says
// nothing about the others.
func (c *Core) noteDelivery(ns notify.Settings, err error) bool {
	failed := map[string]string{}
	if err != nil {
		for _, ce := range notify.ChannelErrors(err) {
			failed[ce.Channel] = ce.Err.Error()
		}
		if len(failed) == 0 { // not from a single channel: all of them
			for _, ch := range ns.Channels() {
				failed[ch] = err.Error()
			}
		}
	}
	now, fresh := c.Now().Unix(), false
	c.nmu.Lock()
	defer c.nmu.Unlock()
	for _, ch := range ns.Channels() {
		text, bad := failed[ch]
		if !bad {
			delete(c.notifyFail, ch)
			continue
		}
		f, had := c.notifyFail[ch]
		if !had {
			f, fresh = NotifyFailure{Channel: ch, Since: now}, true
		}
		f.Error = text
		c.notifyFail[ch] = f
	}
	return fresh
}

// forgetFailures drops the failures of channels whose settings changed: they say nothing about
// the new ones. If those do not work either, the next message reports it again.
func (c *Core) forgetFailures(old, now notify.Settings) {
	c.nmu.Lock()
	defer c.nmu.Unlock()
	for ch := range c.notifyFail {
		if old.Channel(ch) != now.Channel(ch) {
			delete(c.notifyFail, ch)
		}
	}
}

// NotifyFailures lists the channels in use whose last message could not be delivered.
func (c *Core) NotifyFailures() []NotifyFailure {
	on := c.Settings().Notify.Channels()
	c.nmu.Lock()
	defer c.nmu.Unlock()
	out := []NotifyFailure{}
	for ch, f := range c.notifyFail {
		if slices.Contains(on, ch) {
			out = append(out, f)
		}
	}
	slices.SortFunc(out, func(a, b NotifyFailure) int { return strings.Compare(a.Channel, b.Channel) })
	return out
}

// noteTest records a test message: a success clears the failure of every channel tested with
// the saved settings. A failed test is shown in the dialog and changes nothing.
func (c *Core) noteTest(s notify.Settings, err error) {
	failed := notify.ChannelErrors(err)
	if err != nil && len(failed) == 0 {
		return
	}
	saved := c.Settings().Notify
	c.nmu.Lock()
	defer c.nmu.Unlock()
	for _, ch := range s.Channels() {
		bad := slices.ContainsFunc(failed, func(ce *notify.ChannelError) bool { return ce.Channel == ch })
		if !bad && s.Channel(ch) == saved.Channel(ch) {
			delete(c.notifyFail, ch)
		}
	}
}
