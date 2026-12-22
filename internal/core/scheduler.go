package core

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math/rand/v2"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/collect/netcheck"
	"pk95monitoring/internal/model"
)

// netChecksOf returns the network checks of a device; a net device without checks but with
// a host is pinged.
func netChecksOf(d model.Device) []model.NetCheck {
	if len(d.Checks) == 0 && d.Type == model.TypeNet && strings.TrimSpace(d.Host) != "" {
		return []model.NetCheck{{ID: "ping", Type: model.NetPing}}
	}
	return d.Checks
}

// pollable reports whether the scheduler polls the device.
func pollable(d model.Device) bool {
	if !d.Enabled {
		return false
	}
	switch d.Type {
	case model.TypeProxmox, model.TypeSNMP, model.TypeNUT, model.TypeVeeam, model.TypePBS, model.TypeRedfish, model.TypeM365, model.TypeUniFi, model.TypeOPNsense:
		return true
	}
	return len(netChecksOf(d)) > 0
}

// wakeUp makes the scheduler look at the due times now.
func (c *Core) wakeUp() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// schedule runs the polls: every device on its own interval (first run with a random
// delay), at most maxPolls at a time.
func (c *Core) schedule(ctx context.Context) {
	sem := make(chan struct{}, maxPolls)
	var wg sync.WaitGroup
	defer wg.Wait()

	c.mu.Lock()
	start := c.Now()
	for id, d := range c.devices {
		jitter := min(time.Duration(d.PollInterval())*time.Second, c.tm.jitter)
		if jitter > 0 {
			c.rt[id].next = start.Add(rand.N(jitter))
		}
	}
	c.mu.Unlock()

	for {
		c.mu.Lock()
		now := c.Now()
		c.scheduleAt.Store(now.Unix())
		sleep := c.tm.maxSleep
		var due []string
		for id, d := range c.devices {
			rt := c.rt[id]
			if !pollable(d) || rt.running {
				continue
			}
			if !rt.next.After(now) {
				rt.running = true
				rt.next = now.Add(time.Duration(d.PollInterval()) * time.Second)
				due = append(due, id)
			}
			sleep = min(sleep, rt.next.Sub(now))
		}
		c.mu.Unlock()

		for _, id := range due {
			wg.Add(1)
			go func() {
				defer wg.Done()
				select {
				case sem <- struct{}{}:
				case <-ctx.Done():
					return
				}
				defer func() { <-sem }()
				c.pollDevice(ctx, id)
				c.mu.Lock()
				if rt := c.rt[id]; rt != nil {
					rt.running = false
				}
				c.mu.Unlock()
				c.wakeUp()
			}()
		}

		t := time.NewTimer(max(sleep, 10*time.Millisecond))
		select {
		case <-ctx.Done():
			t.Stop()
			return
		case <-c.wake:
		case <-t.C:
		}
		t.Stop()
	}
}

// PollNow polls a device immediately (agents: no-op, returns the current status).
func (c *Core) PollNow(ctx context.Context, id string) (model.DeviceStatus, error) {
	d, err := c.Device(id)
	if err != nil {
		return model.DeviceStatus{}, err
	}
	if d.Type != model.TypeAgent || len(netChecksOf(d)) > 0 {
		c.pollDevice(ctx, id)
		c.mu.Lock()
		if rt := c.rt[id]; rt != nil {
			rt.next = c.Now().Add(time.Duration(d.PollInterval()) * time.Second)
		}
		c.mu.Unlock()
	}
	return c.Status(id), nil
}

// pollDevice polls one device (serialized per device) and applies the result.
func (c *Core) pollDevice(ctx context.Context, id string) {
	c.mu.Lock()
	rt, d := c.rt[id], c.devices[id]
	c.mu.Unlock()
	if rt == nil {
		return
	}
	rt.pollMu.Lock()
	defer rt.pollMu.Unlock()
	c.mu.Lock()
	d, ok := c.devices[id] // may have changed while waiting
	c.mu.Unlock()
	if !ok {
		return
	}

	timeout := min(time.Duration(d.PollInterval())*time.Second, maxPollTimeout)
	pctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	var (
		wg        sync.WaitGroup
		collected []model.Check
		cerr      error
	)
	if collect := c.collector(d.Type); collect != nil {
		wg.Go(func() {
			defer recoverPoll(d, &cerr)
			collected, cerr = collect(pctx, d)
			if err := pctx.Err(); err != nil {
				cerr = expired(cerr, err)
			}
		})
	}
	ncs := netChecksOf(d)
	nets := make([]model.Check, len(ncs))
	for i, nc := range ncs {
		wg.Go(func() {
			var err error
			defer func() { // runs after recoverPoll (recover must be called by the deferred function itself)
				if err != nil {
					nets[i] = model.Check{Key: nc.Key(), Name: nc.Name, Group: netcheck.Group, State: model.StateUnknown, Message: err.Error()}
				}
			}()
			defer recoverPoll(d, &err)
			nets[i] = netcheck.Run(pctx, nc, d.Host)
		})
	}
	wg.Wait()
	if ctx.Err() != nil {
		return // shutdown or caller gone: the result says nothing about the device
	}
	if _, partial := model.FailedPart(cerr); cerr != nil && !partial && errors.Is(pctx.Err(), context.DeadlineExceeded) {
		cerr = fmt.Errorf("Keine Antwort innerhalb von %d Sekunden", int(timeout.Seconds()))
	}
	now := c.Now().Unix()
	kept, ok := c.applyPoll(id, collected, cerr, nets, now)
	if !ok {
		return
	}
	c.writeMetrics(id, now, kept)
}

// collector returns the function that polls a type of device, nil for one without.
func (c *Core) collector(typ string) func(context.Context, model.Device) ([]model.Check, error) {
	switch typ {
	case model.TypeProxmox:
		return c.Proxmox.Collect
	case model.TypeSNMP:
		return c.SNMP.Collect
	case model.TypeNUT:
		return c.NUT.Collect
	case model.TypeVeeam:
		return c.Veeam.Collect
	case model.TypePBS:
		return c.PBS.Collect
	case model.TypeRedfish:
		return c.Redfish.Collect
	case model.TypeM365:
		return c.M365.Collect
	case model.TypeUniFi:
		return c.UniFi.Collect
	case model.TypeOPNsense:
		return c.OPNsense.Collect
	}
	return nil
}

// expired is the error of a poll that ran into its deadline. A collector that returns a result
// all the same did not get everything: a complete looking one counts as failed, and of a partial
// one every missing check may be due to the deadline.
func expired(cerr, deadline error) error {
	if cerr == nil {
		return deadline
	}
	areas, ok := model.FailedPart(cerr)
	if !ok {
		return cerr
	}
	p := &model.Partial{}
	for _, a := range areas {
		if a.Known {
			p.AddKnown(a.Err, a.Prefix)
		} else {
			p.Add(a.Err, a.Prefix)
		}
	}
	p.Add(errors.New("Zeit für die Abfrage abgelaufen"), "")
	return p.Err()
}

// The check "Abfrage" appears while a poll reads only parts of a device. The checks of the other
// parts are unknown, which raises no alert: without it nobody would notice.
const (
	partialKey  = "partial"
	partialWarn = 3 // incomplete polls in a row before it warns
)

func partialCheck(state, msg string) model.Check {
	return model.Check{Key: partialKey, Name: "Abfrage", Group: "Status", State: state, Message: msg}
}

// unread returns the reason why the check key could not be read; false when its area was read.
func unread(areas []model.FailedArea, key string) (error, bool) {
	if key == "" || key == reachKey || key == partialKey || key == model.DiscoveryKey || strings.HasPrefix(key, "net:") {
		return nil, false
	}
	for _, a := range areas {
		if strings.HasPrefix(key, a.Prefix) {
			return a.Err, true
		}
	}
	return nil, false
}

// recoverPoll turns a panic in a collector (a bug hit by an odd answer of a device) into a
// failed poll of that device instead of ending the whole server. Call it deferred.
func recoverPoll(d model.Device, err *error) {
	if r := recover(); r != nil {
		log.Printf("poll %s (%s): panic: %v\n%s", d.ID, d.Type, r, debug.Stack())
		*err = errors.New("Interner Fehler beim Abfragen – Details im Server-Log")
	}
}

// writeMetrics stores the samples of a device unless it was deleted meanwhile.
func (c *Core) writeMetrics(id string, ts int64, checks []model.Check) {
	c.pmu.Lock()
	defer c.pmu.Unlock()
	c.mu.Lock()
	_, ok := c.devices[id]
	c.mu.Unlock()
	if !ok {
		return // DeleteDevice already removed (or is about to remove) its data
	}
	err := c.St.WriteMetrics(id, ts, checks)
	c.noteStore(err)
	if err != nil {
		log.Printf("write metrics %s: %v", id, err)
	}
}

// applyPoll merges a poll result into the status and returns the checks whose metrics are
// stored (checks switched off by a rule are dropped and listed in Hidden). It returns false
// when the device is gone.
func (c *Core) applyPoll(id string, collected []model.Check, cerr error, nets []model.Check, now int64) ([]model.Check, bool) {
	// The same limits as for agent reports: a monitored system decides how many jobs,
	// interfaces or guests it reports and how long their names are.
	collected = model.LimitChecks(slices.Clone(collected))
	areas, partial := model.FailedPart(cerr)
	why := ""
	if partial { // the device answered: what it told counts
		why, cerr = model.ClipText(cerr.Error(), model.MaxCheckMessageLen), nil
		partial = slices.ContainsFunc(areas, func(a model.FailedArea) bool { return !a.Known })
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	d, ok := c.devices[id]
	rt := c.rt[id]
	if !ok || rt == nil {
		return nil, false
	}
	upd := c.Settings().Updates
	collected = slices.DeleteFunc(collected, func(ch model.Check) bool { return !upd.watches(d.Type, agentOS(d), ch.Key) })
	if d.Type == model.TypeProxmox && !upd.Proxmox {
		for _, ch := range collected {
			delete(ch.Facts, "Hinweis Updates") // the right for a check nobody wants
		}
	}
	if cerr == nil && d.Type != model.TypeNet && d.Type != model.TypeAgent {
		discover(d, rt, collected, areas, now)
		collected = c.withAbsent(d, rt, collected)
		if dc, ok := discoveryCheck(d, rt); ok {
			collected = append(slices.Clip(collected), dc)
		}
	}
	collected, hidden := splitOff(d, collected)
	nets, hiddenNets := splitOff(d, nets)
	prev := map[string]model.CheckStatus{}
	for _, cs := range rt.st.Checks {
		prev[cs.Key] = cs
	}
	shared := c.Settings().SharedThresholds(d)
	eval := func(ch model.Check) model.CheckStatus { return c.evaluate(d, rt, prev, ch, now, shared) }

	var out []model.CheckStatus
	switch d.Type {
	case model.TypeProxmox, model.TypeSNMP, model.TypeNUT, model.TypeVeeam, model.TypePBS, model.TypeRedfish, model.TypeM365, model.TypeUniFi, model.TypeOPNsense:
		rt.st.LastPoll = now
		if cerr == nil {
			rt.fails, rt.st.Error, rt.st.LastOK = 0, "", now
			out = append(out, eval(reachCheck(model.StateOK, "Erreichbar")))
			rt.st.Hidden = replaceHidden(rt.st.Hidden, hidden, func(key string) bool {
				_, miss := unread(areas, key)
				return scopeOther(key) && !miss
			})
			if partial {
				rt.partial++
				state := model.StateOK
				if rt.partial >= partialWarn {
					state = model.StateWarn
				}
				out = append(out, eval(partialCheck(state, why)))
			} else {
				rt.partial = 0
				if p, ok := prev[partialKey]; ok && p.State != model.StateOK {
					out = append(out, eval(partialCheck(model.StateOK, "Alle Bereiche wieder lesbar"))) // ends its alert
				}
			}
			have := map[string]bool{}
			for _, ch := range collected {
				if ch.Key != "" && ch.Key != reachKey && ch.Key != partialKey && !strings.HasPrefix(ch.Key, "net:") {
					have[ch.Key] = true
					out = append(out, eval(ch))
				}
			}
			// What could not be read is not gone: its checks stay without data and keep their alerts.
			for _, cs := range rt.st.Checks {
				if err, miss := unread(areas, cs.Key); miss && !have[cs.Key] {
					out = append(out, unreadStatus(cs, err, now))
				}
			}
		} else {
			rt.fails++
			state := model.StateWarn
			if rt.fails >= 2 {
				state = model.StateCrit
			}
			rt.st.Error = model.ClipText(cerr.Error(), model.MaxCheckMessageLen)
			out = append(out, eval(reachCheck(state, rt.st.Error)))
			for _, cs := range rt.st.Checks {
				if cs.Key != reachKey && !strings.HasPrefix(cs.Key, "net:") {
					out = append(out, staleStatus(cs, now))
				}
			}
		}
	case model.TypeNet:
		rt.st.LastPoll, rt.st.LastOK, rt.st.Error = now, now, ""
	case model.TypeAgent:
		for _, cs := range rt.st.Checks {
			if !strings.HasPrefix(cs.Key, "net:") {
				out = append(out, cs)
			}
		}
	}
	for _, ch := range nets {
		out = append(out, eval(ch))
	}
	rt.st.Hidden = replaceHidden(rt.st.Hidden, hiddenNets, scopeNet)
	c.finish(d, rt, out, now)
	return append(slices.Clip(collected), nets...), true
}
