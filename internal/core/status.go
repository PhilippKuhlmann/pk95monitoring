package core

import (
	"fmt"
	"log"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
)

// reachKey is the synthesized reachability check.
const reachKey = "reach"

const msgNoData = "Keine aktuellen Daten"

// devState is the runtime state of one device.
type devState struct {
	st       model.DeviceStatus
	thr      map[string]string    // check key → threshold state after hysteresis (only bad ones)
	detail   map[string]thrDetail // check key → the threshold verdict in effect
	errs     map[string][]counter // check key → its error counters above their threshold
	fails    int                  // consecutive failed polls
	lastEval int64                // agents: time of the newest evaluated report
	saved    int64                // agents: LastSeen persisted with the device
	next     time.Time            // next scheduled poll
	running  bool                 // a scheduled poll is in progress
	dirty    bool                 // status changed since it was persisted
	pollMu   sync.Mutex           // serializes polls of this device
	offer    updateOffer          // agents: the last update offered
	newKeys  map[string]bool      // keys of new (undecided) checks, from st.Inventory
	// acceptUnseen makes the next collection the new inventory baseline: keys it reports for
	// the first time are accepted and keys it misses are dropped (the device's configuration
	// or the central service selection changed, so the difference is expected).
	acceptUnseen bool
	// acceptMax bounds how many unseen keys acceptUnseen adopts (0 = all).
	acceptMax int
	// acceptedFor is the agent version whose new keys were accepted (once per version).
	acceptedFor string
	evalAt      int64 // agents: server time of the last evaluated report
	// notifyFrom, notifyN and notifyCrit count the notifications of the device in the current
	// window; overflowSent: the summary for that window went out (see syncAlerts).
	notifyFrom   int64
	notifyN      int
	notifyCrit   int // critical ones: a flood of warnings must not use up their budget
	overflowSent bool
	// partial counts the polls in a row that could not read every area of the device.
	partial int
	downEnd int64 // when the device was last reachable again after an outage (depend.go)
}

// updateOffer remembers an update offered to an agent, so an agent that keeps reporting its
// old version (failed update, or a binary that reports another version) is not sent the same
// update with every report.
type updateOffer struct {
	sha  string // SHA-256 of the offered binary
	from string // version the agent reported when it was offered
	at   int64
}

func newDevState(id string) *devState {
	return &devState{
		st:  model.DeviceStatus{DeviceID: id, State: model.StateUnknown, Checks: []model.CheckStatus{}},
		thr: map[string]string{}, detail: map[string]thrDetail{}, errs: map[string][]counter{}, newKeys: map[string]bool{},
	}
}

// thrDetail describes a threshold verdict: value and limit as text and the metrics at fault.
type thrDetail struct {
	value, limit string
	metrics      []model.AlertMetric
}

// openAlert is an active alert with the time of its last notification.
type openAlert struct {
	a        model.Alert
	notified int64
	reported int64                          // last report of the state or of rising error counters
	peak     string                         // worst state notified while open: gates the "Wieder OK" notification
	rules    map[string]*model.RuleProgress // progress of each notification rule (by rule ID)
}

func alertKey(deviceID, checkKey string) string { return deviceID + "\x00" + checkKey }

func cloneStatus(s model.DeviceStatus) model.DeviceStatus {
	s.Checks = slices.Clone(s.Checks)
	if s.Checks == nil {
		s.Checks = []model.CheckStatus{}
	}
	s.Hidden = slices.Clone(s.Hidden)
	s.Vanished = slices.Clone(s.Vanished)
	s.Inventory = slices.Clone(s.Inventory)
	return s
}

func reachCheck(state, msg string) model.Check {
	return model.Check{Key: reachKey, Name: "Erreichbarkeit", Group: "Status", State: state, Message: msg}
}

// unreadStatus is staleStatus with the reason why this part of the device could not be read.
func unreadStatus(cs model.CheckStatus, err error, now int64) model.CheckStatus {
	cs = staleStatus(cs, now)
	if err != nil {
		cs.Message += ": " + model.ClipText(err.Error(), 300)
	}
	return cs
}

// staleStatus marks a check as without current data (poll failed, agent silent).
func staleStatus(cs model.CheckStatus, now int64) model.CheckStatus {
	if cs.State != model.StateUnknown {
		cs.Since = now
	}
	cs.State, cs.Native, cs.Message, cs.Reason, cs.Pending, cs.Muted = model.StateUnknown, model.StateUnknown, msgNoData, "", 0, ""
	return cs
}

// orderChecks puts reach first and network checks last, keeping the order otherwise.
func orderChecks(list []model.CheckStatus) []model.CheckStatus {
	rank := func(k string) int {
		switch {
		case k == reachKey:
			return 0
		case strings.HasPrefix(k, "net:"):
			return 2
		}
		return 1
	}
	slices.SortStableFunc(list, func(a, b model.CheckStatus) int { return rank(a.Key) - rank(b.Key) })
	return list
}

// devStateOf is the state a check contributes to its device: an acknowledged problem and a mere
// information count as ok.
func devStateOf(cs model.CheckStatus) string {
	if cs.Acked || cs.State == model.StateInfo {
		return model.StateOK
	}
	return cs.State
}

// deviceState is the worst state of the checks of a device of type typ (only its own checks,
// see model.OwnCheck) and a short text about the problems.
func deviceState(typ string, all []model.CheckStatus) (string, string) {
	checks := make([]model.CheckStatus, 0, len(all))
	for _, cs := range all {
		if model.OwnCheck(typ, cs.Key) {
			cs.State = devStateOf(cs)
			checks = append(checks, cs)
		}
	}
	worst := ""
	for _, cs := range checks {
		if cs.State == model.StateUnknown {
			continue
		}
		if worst == "" {
			worst = cs.State // Worst ranks "" like unknown, so seed with the first real state
		} else {
			worst = model.Worst(worst, cs.State)
		}
	}
	if worst == "" || worst == model.StateUnknown {
		for _, cs := range checks {
			if cs.Message != "" {
				return model.StateUnknown, cs.Message
			}
		}
		return model.StateUnknown, "Keine Daten"
	}
	if worst == model.StateOK {
		return model.StateOK, ""
	}
	var bad []model.CheckStatus
	for _, cs := range checks {
		if cs.State == model.StateWarn || cs.State == model.StateCrit {
			bad = append(bad, cs)
		}
	}
	slices.SortStableFunc(bad, func(a, b model.CheckStatus) int { return model.Rank(b.State) - model.Rank(a.State) })
	if len(bad) == 1 {
		return worst, problemText(bad[0])
	}
	parts := make([]string, 0, 3)
	for i, cs := range bad {
		if i == 3 {
			parts = append(parts, "…")
			break
		}
		parts = append(parts, problemText(cs))
	}
	return worst, fmt.Sprintf("%d Probleme: %s", len(bad), strings.Join(parts, "; "))
}

func checkReason(cs model.CheckStatus) string {
	if cs.Reason != "" {
		return cs.Reason
	}
	return cs.Message
}

func problemText(cs model.CheckStatus) string {
	r := checkReason(cs)
	switch {
	case cs.Key == reachKey && r != "":
		return r
	case r == "":
		return cs.Name
	case r == cs.Name || strings.HasPrefix(r, cs.Name+" ") || strings.HasPrefix(r, cs.Name+":"):
		return r // a threshold reason often starts with the check name already ("Magenta Toner 7 % ≤ 10 %")
	}
	return cs.Name + ": " + r
}

// finish stores new checks of a device, derives the device state and syncs the alerts.
// Caller holds c.mu.
func (c *Core) finish(d model.Device, rt *devState, checks []model.CheckStatus, now int64) {
	checks = orderChecks(checks)
	keep := map[string]bool{}
	for _, cs := range checks {
		keep[cs.Key] = true
	}
	for k := range rt.thr {
		if !keep[k] {
			delete(rt.thr, k)
		}
	}
	for k := range rt.detail {
		if !keep[k] {
			delete(rt.detail, k)
		}
	}
	for k := range rt.errs {
		if !keep[k] {
			delete(rt.errs, k)
		}
	}
	wasDown := isDown(rt.st)
	rt.st.DeviceID, rt.st.Checks = d.ID, checks
	if wasDown && !isDown(rt.st) {
		rt.downEnd = now
	}
	rt.dirty = true
	c.syncAlerts(d, rt, now)
	// after the alerts: an acknowledged problem does not colour the device
	for i := range rt.st.Checks {
		cs := &rt.st.Checks[i]
		oa := c.open[alertKey(d.ID, cs.Key)]
		cs.Acked = oa != nil && oa.a.AckedBy != "" && (cs.State == model.StateWarn || cs.State == model.StateCrit)
	}
	state, msg := deviceState(d.Type, rt.st.Checks)
	if state != rt.st.State || rt.st.Since == 0 {
		rt.st.Since = now
	}
	rt.st.State, rt.st.Message = state, msg
}

// ---- alerts ----

func sevName(state string) string {
	if state == model.StateCrit {
		return "critical"
	}
	return "warning"
}

func stateWord(state string) string {
	switch state {
	case model.StateCrit:
		return "Kritisch"
	case model.StateWarn:
		return "Warnung"
	case model.StateInfo:
		return "Info"
	case model.StateOK:
		return "OK"
	}
	return "Unbekannt"
}

// alertLink is the page an alert leads to: updates and system log rules have their own pages
// (they are not shown on the device page), every other alert leads to its device.
func alertLink(deviceID, key string) string {
	switch alertKind(key) {
	case NotifyUpdates:
		return "/updates"
	case NotifyEvents:
		return "/eventlog"
	}
	// every other alert opens its check (backups too: the check page links back to "Sicherungen")
	return "/devices/" + url.PathEscape(deviceID) + "/checks/" + url.PathEscape(key)
}

// alertDetails are the facts of an alert notification; "seit" is since (the start of the
// alert, which a state change within it does not move) or, with since 0, the start of the
// check's state. Caller holds c.mu.
func (c *Core) alertDetails(d model.Device, rt *devState, cs model.CheckStatus, status string, since int64) *notify.Details {
	dev := c.displayName(d)
	if d.Host != "" && d.Host != d.Name {
		dev += " (" + d.Host + ")"
	}
	facts := []notify.Fact{{Label: "Gerät", Value: dev}, {Label: "Check", Value: cs.Name}}
	if det, ok := rt.detail[cs.Key]; ok && cs.State != model.StateOK {
		facts = append(facts, notify.Fact{Label: "Wert", Value: det.value}, notify.Fact{Label: "Schwelle", Value: det.limit})
	} else if r := checkReason(cs); r != "" {
		facts = append(facts, notify.Fact{Label: "Wert", Value: r})
	}
	if connectivity(cs.Key) && (cs.State == model.StateWarn || cs.State == model.StateCrit) {
		if t := c.behindText(d); t != "" {
			facts = append(facts, notify.Fact{Label: "Dahinter", Value: t})
		}
	}
	if since <= 0 {
		since = cs.Since
	}
	if since > 0 {
		facts = append(facts, notify.Fact{Label: "seit", Value: c.fmtTime(since)})
	}
	return &notify.Details{Status: status, Facts: facts, Link: alertLink(d.ID, cs.Key)}
}

// muteReason tells why a device raises no alerts ("" = it does).
func muteReason(d model.Device, now int64) string {
	switch {
	case !d.Enabled:
		return "Gerät deaktiviert"
	case d.NoAlerts:
		return "Alarme für das Gerät ausgeschaltet"
	case d.InMaintenance(now):
		return "Gerät in Wartung"
	}
	return ""
}

// Bounds of one device's alerts: an agent token holder or a misbehaving device can report
// thousands of failing checks. Alerts beyond maxOpenPerSync open with the next evaluation;
// notifications beyond notifyBudget per notifyWindow are left out and summed up once.
const (
	maxOpenPerSync = 50
	notifyBudget   = 30
	notifyWindow   = 600 // seconds
)

// alertOverflow collects the notifications syncAlerts left out.
type alertOverflow struct {
	n     int
	worst string
	keys  []string
}

// budget reports whether the device may send one more notification of that state now and counts
// it. Critical ones have a budget of their own.
func (rt *devState) budget(now int64, state string) bool {
	if now-rt.notifyFrom >= notifyWindow || rt.notifyFrom > now { // > now: the clock was set back
		rt.notifyFrom, rt.notifyN, rt.notifyCrit, rt.overflowSent = now, 0, 0, false
	}
	n := &rt.notifyN
	if state == model.StateCrit {
		n = &rt.notifyCrit
	}
	if *n >= notifyBudget {
		return false
	}
	*n++
	return true
}

func (o *alertOverflow) add(key, state string) {
	o.n++
	o.worst = model.Worst(o.worst, state)
	if len(o.keys) < 50 {
		o.keys = append(o.keys, key)
	}
}

// syncAlerts opens, escalates and closes the alerts of a device to match its checks.
// Caller holds c.mu.
func (c *Core) syncAlerts(d model.Device, rt *devState, now int64) {
	var over alertOverflow
	opened := 0
	defer func() {
		if over.n > 0 && !rt.overflowSent {
			rt.overflowSent = true
			c.notifyOverflow(d, c.displayName(d), over)
		}
	}()
	muted := muteReason(d, now)
	// Maintenance only holds back new alerts and notifications: alerts that are open keep
	// running (with their acknowledgement) and continue after the maintenance. A disabled
	// device or one with alerts switched off ends them.
	maint := muted != "" && d.Enabled && !d.NoAlerts
	name := c.displayName(d) // "<parent> / <node>" for an attached agent
	byKey := map[string]model.CheckStatus{}
	for _, cs := range rt.st.Checks {
		byKey[cs.Key] = cs
	}
	if muted == "" {
		for _, cs := range rt.st.Checks {
			if (cs.State != model.StateWarn && cs.State != model.StateCrit) || cs.Mode != "" {
				continue
			}
			k := alertKey(d.ID, cs.Key)
			title := fmt.Sprintf("%s: %s – %s", stateWord(cs.State), name, cs.Name)
			body := checkReason(cs)
			oa := c.open[k]
			if oa == nil && cs.Key == reachKey && cs.State == model.StateWarn {
				// One failed poll: shown, but only the second one in a row (crit) alerts,
				// otherwise every lost UDP packet sends "Warnung" and "Wieder OK".
				continue
			}
			if oa == nil {
				if opened >= maxOpenPerSync {
					continue // opened with one of the next evaluations
				}
				opened++
				// with a notification delay the alert is shown at once, but notified only when
				// it is still open after the delay (releaseHeld); likewise while the cause may be
				// the device it depends on (depend.go)
				held := c.Settings().General.NotifyDelayMin > 0 || c.dependHeld(d, cs.Key, now, now)
				a := model.Alert{DeviceID: d.ID, DeviceName: name, CheckKey: cs.Key, CheckName: cs.Name,
					Started: now, Held: held, Metrics: rt.detail[cs.Key].metrics}
				a.SetState(cs.State, body, now)
				a.NoteCritCause(false)
				// Without the database (disk full) the alert lives in memory and is notified all
				// the same; the next evaluations try to store it again.
				c.storeAlert(&a)
				oa = &openAlert{a: a, notified: now, reported: now, peak: cs.State}
				c.open[k] = oa
				if err := c.noteCounters(oa, rt.errs[cs.Key]); err != nil {
					log.Printf("alert counters: %v", err)
				}
				det := c.alertDetails(d, rt, cs, "", a.Started)
				c.Event(sevName(cs.State), name, title, body, det, false)
				if !a.Held {
					if rt.budget(now, cs.State) {
						c.notifyAlert(oa, d, c.message(sevName(cs.State), name, title, body, det), sevName(cs.State), false)
					} else {
						over.add(cs.Key, cs.State)
						c.saveProgress(oa)
					}
				}
				continue
			}
			// Worse is a higher severity or, with the same one, more errors than reported.
			escalate := model.Rank(cs.State) > model.Rank(oa.a.Severity)
			risen := ""
			if oa.a.Severity == cs.State {
				risen = oa.risen(rt.errs[cs.Key])
				if risen != "" && now-oa.reported < growthPause {
					continue
				}
				if risen == "" {
					// an alert from before the counters were stored: start from what they are now
					if list, ok := rt.errs[cs.Key]; ok && oa.a.Counters == nil {
						if err := c.noteCounters(oa, list); err != nil {
							log.Printf("alert counters: %v", err)
						}
					}
					continue
				}
				escalate = true
			}
			if oa.a.ID == 0 {
				c.storeAlert(&oa.a)
			}
			next := oa.a
			wasCrit := next.CritFrom != 0
			next.SetState(cs.State, body, now)
			next.Metrics = rt.detail[cs.Key].metrics
			next.NoteCritCause(wasCrit)
			if next.ID != 0 {
				err := c.St.UpdateAlert(next)
				c.noteStore(err)
				if err != nil {
					log.Printf("update alert: %v", err)
				}
			}
			oa.a = next
			if escalate {
				oa.reported = now
				if err := c.noteCounters(oa, rt.errs[cs.Key]); err != nil {
					log.Printf("alert counters: %v", err)
				}
				if risen != "" {
					body = risen
				}
				// An acknowledgement holds until the alert gets worse: then it counts (and
				// reminds) again.
				if oa.a.AckedBy != "" {
					if err := c.St.UnackAlert(oa.a.ID); err != nil {
						log.Printf("unack alert: %v", err)
					} else {
						oa.a.AckedBy, oa.a.AckedAt, oa.a.AckUntil, oa.a.AckNote = "", 0, 0, ""
					}
				}
				det := c.alertDetails(d, rt, cs, "", oa.a.Started)
				c.Event(sevName(cs.State), name, title, body, det, false)
				if !oa.a.Held { // a held alert is notified with the state it has when the delay is over
					oa.notified, oa.peak = now, model.Worst(oa.peak, cs.State)
					if rt.budget(now, cs.State) {
						c.notifyAlert(oa, d, c.message(sevName(cs.State), name, title, body, det), sevName(cs.State), false)
					} else {
						over.add(cs.Key, cs.State)
						c.saveProgress(oa)
					}
				}
			} else {
				c.Event("info", name, title, body, c.alertDetails(d, rt, cs, "", oa.a.Started), false)
			}
		}
	}
	for k, oa := range c.open {
		if oa.a.DeviceID != d.ID {
			continue
		}
		cs, exists := byKey[oa.a.CheckKey]
		quiet := exists && cs.Mode != "" // quiet or new: never alerts
		if (muted == "" || maint) && exists && !quiet && (cs.State == model.StateWarn || cs.State == model.StateCrit || cs.State == model.StateUnknown) {
			continue // still bad, or no current data: keep the alert as it is
		}
		c.endAlert(oa, now)
		delete(c.open, k)
		if (muted == "" || maint) && exists && !quiet {
			title := fmt.Sprintf("Wieder OK: %s – %s", name, oa.a.CheckName)
			if cs.State == model.StateInfo {
				title = fmt.Sprintf("Nur noch Info: %s – %s", name, oa.a.CheckName)
			}
			body := cs.Message
			if body == "" {
				body = "Der Check ist wieder in Ordnung."
			}
			// Gate by the worst state that was notified: who got "Kritisch" also gets
			// "Wieder OK", even when the alert went back to warn before it closed.
			det := c.alertDetails(d, rt, cs, "ok", 0)
			c.Event("info", name, title, body, det, false)
			if muted == "" && !oa.a.Held { // fixed during maintenance or within the delay: logged, not notified
				if rt.budget(now, model.Worst(oa.peak, oa.a.Severity)) {
					c.notifyAlert(oa, d, c.message("info", name, title, body, det), sevName(model.Worst(oa.peak, oa.a.Severity)), true)
				} else {
					over.add(oa.a.CheckKey, model.StateOK)
				}
			}
			continue
		}
		why := muted
		if maint {
			why = "" // the alert ended for its own reason (removed, quiet, switched off)
		}
		switch {
		case why != "":
		case quiet && cs.Mode == model.ModeNew:
			why = "Neuer Dienst, noch nicht übernommen."
		case quiet:
			why = "Der Check wird nicht mehr alarmiert (nur anzeigen)."
		case !c.Settings().Updates.watches(d.Type, agentOS(d), oa.a.CheckKey):
			why = "Updates werden hier nicht mehr überwacht."
		case d.CheckMode(oa.a.CheckKey) == model.ModeOff:
			why = "Der Check wurde ausgeblendet."
		default:
			why = "Check entfernt"
		}
		c.Event("info", name, fmt.Sprintf("Alarm beendet: %s – %s", name, oa.a.CheckName), why, nil, false)
	}
}

// closeDeviceAlerts ends all alerts of a device silently. Caller holds c.mu.
func (c *Core) closeDeviceAlerts(deviceID string, now int64) {
	for k, oa := range c.open {
		if oa.a.DeviceID != deviceID {
			continue
		}
		c.endAlert(oa, now)
		delete(c.open, k)
	}
}

// storeAlert stores a new alert and sets its ID; without the database it stays 0. Caller holds
// c.mu.
func (c *Core) storeAlert(a *model.Alert) {
	id, err := c.St.OpenAlert(*a)
	c.noteStore(err)
	if err != nil {
		log.Printf("open alert: %v", err)
		return
	}
	a.ID = id
}

// endAlert ends an alert in the store, later when the database cannot be written now. Caller
// holds c.mu and removes it from c.open.
func (c *Core) endAlert(oa *openAlert, now int64) {
	if oa.a.ID == 0 {
		return // never stored
	}
	err := c.St.CloseAlert(oa.a.ID, now)
	c.noteStore(err)
	if err != nil {
		log.Printf("close alert: %v", err)
		c.unclosed[oa.a.ID] = now
	}
}

// syncAllAlerts re-checks every device (maintenance that ended, re-enabled devices).
func (c *Core) syncAllAlerts() {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	for id, d := range c.devices {
		if rt := c.rt[id]; rt != nil {
			c.syncAlerts(d, rt, now)
		}
	}
}

// expireAcks ends acknowledgements whose period is over: the alert is open again, colours its
// device and notifies. While the device is muted (maintenance) the acknowledgement goes on.
func (c *Core) expireAcks() {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	for _, oa := range c.open {
		if oa.a.AckedBy == "" || oa.a.AckUntil == 0 || now < oa.a.AckUntil {
			continue
		}
		// During a maintenance nobody would be told: it ends with the maintenance.
		if d, ok := c.devices[oa.a.DeviceID]; ok && muteReason(d, now) != "" {
			continue
		}
		if err := c.St.UnackAlert(oa.a.ID); err != nil {
			log.Printf("expire ack: %v", err)
			continue
		}
		by := oa.a.AckedBy
		oa.a.AckedBy, oa.a.AckedAt, oa.a.AckUntil, oa.a.AckNote = "", 0, 0, ""
		d, ok := c.devices[oa.a.DeviceID]
		rt := c.rt[oa.a.DeviceID]
		if !ok || rt == nil {
			continue
		}
		c.finish(d, rt, rt.st.Checks, now)
		var cs model.CheckStatus
		for _, x := range rt.st.Checks {
			if x.Key == oa.a.CheckKey {
				cs = x
			}
		}
		name := c.displayName(d)
		title := fmt.Sprintf("Quittierung abgelaufen: %s – %s", name, oa.a.CheckName)
		body := "Die Quittierung von " + by + " ist abgelaufen, der Alarm ist wieder offen (" + stateWord(oa.a.Severity) + "): " + oa.a.Message
		sev := sevName(oa.a.Severity)
		det := c.alertDetails(d, rt, cs, "", oa.a.Started)
		c.Event(sev, name, title, body, det, false)
		oa.notified = now
		c.notifyAlert(oa, d, c.message(sev, name, title, body, det), sev, false)
	}
}

// releaseHeld notifies the held alerts whose notification delay is over (at the state they
// have then) and that are not explained by the device they depend on. One acknowledged meanwhile is released without a notification; during a
// maintenance it waits.
func (c *Core) releaseHeld() {
	delay := int64(c.Settings().General.NotifyDelayMin) * 60
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	for _, oa := range c.open {
		if !oa.a.Held || (now-oa.a.Started < delay && oa.a.AckedBy == "") {
			continue
		}
		d, ok := c.devices[oa.a.DeviceID]
		if !ok || muteReason(d, now) != "" {
			continue
		}
		if oa.a.AckedBy == "" && c.dependHeld(d, oa.a.CheckKey, oa.a.Started, now) {
			continue
		}
		if oa.a.ID != 0 { // 0: not stored yet, the database cannot be written
			if err := c.St.ReleaseAlert(oa.a.ID); err != nil {
				log.Printf("release alert: %v", err) // notified all the same
			}
		}
		oa.a.Held = false
		if oa.a.AckedBy != "" {
			continue
		}
		oa.notified, oa.peak = now, oa.a.Severity
		rt := c.rt[d.ID]
		cs := model.CheckStatus{Check: model.Check{Key: oa.a.CheckKey, Name: oa.a.CheckName, State: oa.a.Severity, Message: oa.a.Message}}
		if rt != nil {
			for _, x := range rt.st.Checks {
				if x.Key == oa.a.CheckKey {
					cs = x
				}
			}
		} else {
			rt = &devState{}
		}
		name := c.displayName(d)
		title := fmt.Sprintf("%s: %s – %s", stateWord(oa.a.Severity), name, oa.a.CheckName)
		det := c.alertDetails(d, rt, cs, "", oa.a.Started)
		if det.Note = c.dependNote(d, oa.a.CheckKey, oa.a.Started); det.Note == "" && delay > 0 {
			det.Note = fmt.Sprintf("Diese Meldung kommt verzögert: Der Alarm besteht seit %s, länger als die Benachrichtigungs-Verzögerung von %d Min.",
				c.fmtTime(oa.a.Started), delay/60)
		}
		c.notifyAlert(oa, d, c.message(sevName(oa.a.Severity), name, title, oa.a.Message, det), sevName(oa.a.Severity), false)
	}
}

// renotify repeats the notification of open, unacknowledged alerts every RenotifyHours.
func (c *Core) renotify() {
	hours := c.Settings().General.RenotifyHours
	if hours <= 0 {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.nrules) > 0 {
		return // the rules remind (notifyTick)
	}
	now := c.Now().Unix()
	for _, oa := range c.open {
		d, ok := c.devices[oa.a.DeviceID]
		if !ok || oa.a.Held || oa.a.AckedBy != "" || muteReason(d, now) != "" || now-oa.notified < int64(hours)*3600 {
			continue
		}
		oa.notified = now
		rt := c.rt[d.ID]
		var cs model.CheckStatus
		for _, x := range rt.st.Checks {
			if x.Key == oa.a.CheckKey {
				cs = x
			}
		}
		if cs.Key == "" {
			continue
		}
		name := c.displayName(d)
		title := fmt.Sprintf("Weiterhin %s: %s – %s", stateWord(oa.a.Severity), name, oa.a.CheckName)
		m := c.message(sevName(oa.a.Severity), name, title, oa.a.Message, c.alertDetails(d, rt, cs, "", oa.a.Started))
		m.Pictures = c.alertPictures(oa.a)
		c.send(m, sevName(oa.a.Severity), alertRef{Alert: oa.a.ID})
		c.saveProgress(oa)
	}
}

// checkSilence marks agents that stopped reporting: reach crit, other checks unknown.
func (c *Core) checkSilence() {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	// The check runs every 30 s. A much larger gap means this server was suspended or
	// paused (VM/container freeze): no report could arrive meanwhile, so restart the grace
	// period instead of declaring every agent silent at once.
	last := c.silenceTick.Swap(now)
	if last > 0 && now-last > 120 {
		c.runStart.Store(now)
		return
	}
	if last > now {
		// The clock was set back: times from before lie in the future and would make every
		// report look old and every silence short.
		c.runStart.Store(now)
		for _, rt := range c.rt {
			rt.lastEval, rt.evalAt = 0, 0
		}
	}
	for id, d := range c.devices {
		rt := c.rt[id]
		if d.Type != model.TypeAgent {
			c.checkUnpolled(d, rt, now)
			continue
		}
		if !d.Enabled {
			continue
		}
		ref := d.Created
		if d.Agent != nil && d.Agent.LastSeen > 0 {
			ref = d.Agent.LastSeen
		}
		if ref > now {
			ref = c.runStart.Load() // seen before the clock was set back
		}
		limit := int64(max(3*d.PollInterval(), 180))
		// While the server was down no report could arrive: give the agents the full
		// period after the start before they count as silent.
		if ref == 0 || now-max(ref, c.runStart.Load()) <= limit {
			continue
		}
		msg := "Agent meldet sich nicht (seit " + c.fmtTime(ref) + ")"
		if d.Agent == nil || d.Agent.LastSeen == 0 {
			msg = "Agent hat sich noch nicht gemeldet (registriert " + c.fmtTime(ref) + ")"
		}
		c.markSilent(d, rt, msg, now)
	}
}

// markSilent makes a device without current data critical: reach with msg, the other checks
// unknown. Caller holds c.mu.
func (c *Core) markSilent(d model.Device, rt *devState, msg string, now int64) {
	prev := map[string]model.CheckStatus{}
	for _, cs := range rt.st.Checks {
		prev[cs.Key] = cs
	}
	if p, ok := prev[reachKey]; ok && p.State == model.StateCrit && p.Message == msg {
		return
	}
	checks := []model.CheckStatus{c.evaluate(d, rt, prev, reachCheck(model.StateCrit, msg), now, nil)}
	for _, cs := range rt.st.Checks {
		switch {
		case cs.Key == reachKey:
		case strings.HasPrefix(cs.Key, "net:"):
			checks = append(checks, cs)
		default:
			checks = append(checks, staleStatus(cs, now))
		}
	}
	c.finish(d, rt, checks, now)
}

// checkUnpolled reports a device this server has not polled for many intervals: too many
// unreachable devices hold every poll slot, or a poll hangs. Without it the last states would
// stay as if they were current. Caller holds c.mu.
func (c *Core) checkUnpolled(d model.Device, rt *devState, now int64) {
	if d.Type == model.TypeNet || !pollable(d) || c.runStart.Load() == 0 {
		return
	}
	last := rt.st.LastPoll
	if last > now {
		last = 0 // before the clock was set back
	}
	if now-max(last, c.runStart.Load(), d.Updated) <= int64(max(10*d.PollInterval(), 900)) {
		return
	}
	msg := "Noch nicht abgefragt"
	if last > 0 {
		msg = "Seit " + c.fmtTime(last) + " nicht mehr abgefragt"
	}
	c.markSilent(d, rt, msg+" – der Monitoring-Server kommt mit den Abfragen nicht nach", now)
}
