package api

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"pk95monitoring/internal/collect/nut"
	"pk95monitoring/internal/collect/proxmox"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/notify"
	"pk95monitoring/internal/store"
)

func (s *Server) overview(w http.ResponseWriter, r *http.Request) {
	ov, err := s.C.Overview(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ov)
}

func rows(list []core.DeviceRow) []core.DeviceRow {
	if list == nil {
		return []core.DeviceRow{}
	}
	return list
}

func strs(list []string) []string {
	if list == nil {
		return []string{}
	}
	return list
}

func (s *Server) listDevices(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"devices": rows(s.C.Rows()), "groups": strs(s.C.Groups())})
}

// networkMap returns the devices as a tree from the internet on (core/netmap.go).
func (s *Server) networkMap(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.NetworkMap())
}

// changeMap saves the order of devices on the map or their place, see core.MapChange.
func (s *Server) changeMap(w http.ResponseWriter, r *http.Request) {
	var req core.MapChange
	if !decode(w, r, &req) {
		return
	}
	if len(req.Order) > 10000 || len(req.Places) > 10000 || len(req.Sides) > 10000 || len(req.Guests) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte auf einmal.")
		return
	}
	errs, err := s.C.ChangeMap(req)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, s.C.NetworkMap())
}

func (s *Server) getDevice(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	d, err := s.C.Device(id)
	if err != nil {
		fail(w, err)
		return
	}
	// every open alert (the page acknowledges them per check) and the last 20 for the history:
	// a device with many newer alerts (one per guest backup) must not hide an older open one
	// a parent includes its attached devices: the page lists their checks as its own
	kids := s.C.Attached(id)
	ids := []string{id}
	for _, a := range kids {
		ids = append(ids, a.ID)
	}
	alerts, err := s.C.St.Alerts(r.Context(), store.AlertQuery{DeviceIDs: ids, Limit: 20})
	if err != nil {
		fail(w, err)
		return
	}
	open, err := s.C.St.Alerts(r.Context(), store.AlertQuery{DeviceIDs: ids, ActiveOnly: true, Limit: 1000})
	if err != nil {
		fail(w, err)
		return
	}
	alerts = mergeAlerts(open, alerts)
	admin := currentUser(r).Role == store.RoleAdmin
	view := func(d model.Device) deviceOut {
		if out := redactDevice(d); admin {
			return out
		} else {
			return out.withoutAccess()
		}
	}
	views, err := s.C.AlertViews(s.C.ExplainAlerts(alerts))
	if err != nil {
		fail(w, err)
		return
	}
	st := s.C.Status(id)
	// whether each check is business-critical by its kind, for the setting on the check page
	critical := map[string]bool{}
	for _, ck := range st.Checks {
		critical[ck.Key] = d.DefaultCritical(ck.Key)
	}
	out := map[string]any{"device": view(d), "status": st, "alerts": views, "ai": s.C.AIReady(),
		"windows": s.C.DeviceWindows(id), "critical_default": critical, "depends": s.C.Depends(id)}
	out["icon"], out["icon_auto"] = s.C.DeviceIcon(id)
	if d.Type != model.TypeAgent {
		list := []attachedOut{}
		for _, a := range kids {
			list = append(list, attachedOut{Device: view(a), Status: s.C.Status(a.ID)})
		}
		out["attached"] = list
	}
	if p, err := s.C.Device(d.ParentID); d.ParentID != "" && err == nil && p.Type != model.TypeAgent {
		out["parent"] = parentOut{ID: p.ID, Name: p.Name, Type: p.Type}
	} else if admin {
		out["suggest"] = s.C.Suggest(id)
	}
	writeJSON(w, http.StatusOK, out)
}

// attachedOut is an agent attached to the device shown (GET /api/devices/{id}).
type attachedOut struct {
	Device deviceOut          `json:"device"`
	Status model.DeviceStatus `json:"status"`
}

// parentOut is the device an attached agent belongs to.
type parentOut struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
}

// attach attaches an agent to the device {id}: {agent_id, node} → {device: parent}.
func (s *Server) attach(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AgentID string `json:"agent_id"`
		Node    string `json:"node"`
	}
	if !decode(w, r, &req) {
		return
	}
	p, errs, err := s.C.Attach(r.PathValue("id"), req.AgentID, req.Node)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"device": redactDevice(p)})
}

// detach makes the attached agent {id} a standalone device again → {device}.
func (s *Server) detach(w http.ResponseWriter, r *http.Request) {
	d, err := s.C.Detach(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"device": redactDevice(d)})
}

// allowRebind lets the agent of the device register again without its token for an hour.
func (s *Server) allowRebind(w http.ResponseWriter, r *http.Request) {
	if err := s.C.AllowRebind(r.PathValue("id"), currentUser(r).Username); err != nil {
		fail(w, err)
		return
	}
	d, err := s.C.Device(r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"device": redactDevice(d)})
}

// saveDevice handles POST /api/devices (new) and PUT /api/devices/{id}.
func (s *Server) saveDevice(w http.ResponseWriter, r *http.Request) {
	var d model.Device
	if !decode(w, r, &d) {
		return
	}
	d.ID = r.PathValue("id")
	if d.ID != "" {
		if _, err := s.C.Device(d.ID); err != nil {
			fail(w, err)
			return
		}
	}
	saved, errs, err := s.C.SaveDevice(d)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, redactDevice(saved))
}

func (s *Server) deleteDevice(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteDevice(r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) pollDevice(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	st, err := s.C.PollNow(ctx, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": st})
}

func (s *Server) maintenance(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Until int64  `json:"until"`
		Note  string `json:"note"`
	}
	if !decode(w, r, &req) {
		return
	}
	req.Note = strings.TrimSpace(req.Note)
	errs := map[string]string{}
	if req.Until != 0 && req.Until <= time.Now().Unix() {
		errs["until"] = "Liegt in der Vergangenheit."
	}
	if len([]rune(req.Note)) > 500 {
		errs["note"] = "Höchstens 500 Zeichen."
	}
	if fieldErrs(w, errs) {
		return
	}
	d, err := s.C.SetMaintenance(r.PathValue("id"), req.Until, req.Note)
	if err != nil {
		fail(w, err)
		return
	}
	out := redactDevice(d)
	if currentUser(r).Role != store.RoleAdmin { // as GET: operators do not see how it is reached
		out = out.withoutAccess()
	}
	writeJSON(w, http.StatusOK, out)
}

// discovery accepts new checks and removes vanished ones from the device's inventory.
func (s *Server) discovery(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Accept []string `json:"accept"`
		Remove []string `json:"remove"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len(req.Accept)+len(req.Remove) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Dienste auf einmal.")
		return
	}
	id := r.PathValue("id")
	acc, rm, err := s.C.Discovery(id, req.Accept, req.Remove)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accepted": acc, "removed": rm, "status": s.C.Status(id)})
}

func (s *Server) series(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if _, err := s.C.Device(id); err != nil {
		fail(w, err)
		return
	}
	list, err := s.C.St.SeriesList(id)
	if err != nil {
		fail(w, err)
		return
	}
	if list == nil {
		list = []store.Series{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"series": list})
}

// metricRanges are the chart ranges of the UI with their default bucket size (≈ 60–365 points).
var metricRanges = map[string]struct{ span, step int64 }{
	"1h":  {3600, 60},
	"6h":  {6 * 3600, 120},
	"24h": {24 * 3600, 300},
	"7d":  {7 * 86400, 1800},
	"30d": {30 * 86400, 7200},
	"1y":  {365 * 86400, 86400},
}

// Bounds of a window of the user's own (zoomed in a chart or picked as dates).
const (
	minMetricWindow = 60
	maxMetricWindow = 400 * 86400
)

// windowSteps are the bucket sizes of a window of the user's own; windowStep picks the smallest
// one that yields at most 400 points.
var windowSteps = []int64{60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400}

func windowStep(span int64) int64 {
	for _, st := range windowSteps {
		if span/st <= 400 {
			return st
		}
	}
	return windowSteps[len(windowSteps)-1]
}

// metricWindow is the time window of a /metrics request: a preset range ending now (range=,
// default 24h) or a window of the user's own (from= and to=, unix seconds; to is capped at now).
// msg is the German error text of an invalid request.
func metricWindow(q url.Values, now int64) (from, to, step int64, msg string) {
	if q.Has("from") || q.Has("to") {
		f, err1 := strconv.ParseInt(q.Get("from"), 10, 64)
		t, err2 := strconv.ParseInt(q.Get("to"), 10, 64)
		if err1 != nil || err2 != nil || f <= 0 || t <= f {
			return 0, 0, 0, "Ungültiger Zeitraum."
		}
		t = min(t, now)
		switch {
		case t-f < minMetricWindow:
			return 0, 0, 0, "Der Zeitraum ist zu kurz (mindestens eine Minute, nicht in der Zukunft)."
		case t-f > maxMetricWindow:
			return 0, 0, 0, "Der Zeitraum ist zu lang (höchstens 400 Tage)."
		}
		return f, t, windowStep(t - f), ""
	}
	key := q.Get("range")
	if key == "" {
		key = "24h"
	}
	rg, ok := metricRanges[key]
	if !ok {
		return 0, 0, 0, "Unbekannter Zeitraum."
	}
	return now - rg.span, now, rg.step, ""
}

// metricStep is the bucket size for a range: at least the poll interval of the device
// (rounded up to whole minutes), so a device polled every 5 minutes does not show a gap
// between every two points of a short range.
func metricStep(rangeStep int64, interval int) int64 {
	iv := (int64(interval) + 59) / 60 * 60
	return max(rangeStep, iv)
}

const maxChartSeries = 16

type seriesPoints struct {
	ID       int64         `json:"id"`
	Name     string        `json:"name"`
	Instance string        `json:"instance"`
	Unit     string        `json:"unit"`
	Points   []store.Point `json:"points"`
}

func (s *Server) metrics(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	d, err := s.C.Device(id)
	if err != nil {
		fail(w, err)
		return
	}
	q := r.URL.Query()
	from, to, rangeStep, msg := metricWindow(q, time.Now().Unix())
	if msg != "" {
		writeErr(w, http.StatusBadRequest, msg)
		return
	}
	ids, err := parseIDs(q.Get("series"))
	if err != nil || len(ids) == 0 {
		writeErr(w, http.StatusBadRequest, "Ungültige Auswahl der Messreihen.")
		return
	}
	if len(ids) > maxChartSeries {
		writeErr(w, http.StatusBadRequest, "Höchstens "+strconv.Itoa(maxChartSeries)+" Messreihen auf einmal.")
		return
	}
	all, err := s.C.St.SeriesList(id)
	if err != nil {
		fail(w, err)
		return
	}
	byID := map[int64]store.Series{}
	for _, se := range all {
		byID[se.ID] = se
	}
	var want []int64
	for _, sid := range ids {
		if _, ok := byID[sid]; ok { // only series of this device
			want = append(want, sid)
		}
	}
	// Old data is kept only as 5-minute or hourly rollups: a window zoomed into it gets their step.
	step := max(metricStep(rangeStep, d.PollInterval()), s.C.St.Resolution(from))
	out := []seriesPoints{}
	if len(want) > 0 {
		pts, err := s.C.St.Query(want, from, to, step)
		if err != nil {
			fail(w, err)
			return
		}
		for _, sid := range want {
			se := byID[sid]
			p := pts[sid]
			if p == nil {
				p = []store.Point{}
			}
			out = append(out, seriesPoints{ID: se.ID, Name: se.Name, Instance: se.Instance, Unit: se.Unit, Points: p})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"from": from, "to": to, "step": step, "series": out})
}

// parseIDs parses "1,2,3" (duplicates removed, order kept).
func parseIDs(s string) ([]int64, error) {
	var ids []int64
	seen := map[int64]bool{}
	for _, f := range strings.Split(s, ",") {
		f = strings.TrimSpace(f)
		if f == "" {
			continue
		}
		n, err := strconv.ParseInt(f, 10, 64)
		if err != nil || n <= 0 {
			return nil, strconv.ErrSyntax
		}
		if !seen[n] {
			seen[n] = true
			ids = append(ids, n)
		}
	}
	return ids, nil
}

// ---- connection tests ----

func needHost(host string) map[string]string {
	if strings.TrimSpace(host) == "" {
		return map[string]string{"host": "Adresse angeben."}
	}
	return nil
}

func (s *Server) probe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Host string `json:"host"`
		Port int    `json:"port"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.Port < 0 || req.Port > 65535 {
		fieldErrs(w, map[string]string{"proxmox.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	fp, err := proxmox.Probe(ctx, strings.TrimSpace(req.Host), req.Port)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"fingerprint": fp})
}

func (s *Server) testProxmox(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID      string              `json:"id"`
		Host    string              `json:"host"`
		Proxmox model.ProxmoxConfig `json:"proxmox"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	res, err := s.C.TestProxmox(ctx, req.ID, strings.TrimSpace(req.Host), req.Proxmox)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	nodes := res.Nodes
	if nodes == nil {
		nodes = []string{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "version": res.Version, "nodes": nodes, "guests": res.Guests})
}

func (s *Server) testSNMP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string           `json:"id"`
		Host string           `json:"host"`
		SNMP model.SNMPConfig `json:"snmp"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	res, err := s.C.TestSNMP(ctx, req.ID, strings.TrimSpace(req.Host), req.SNMP)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	out := map[string]any{"ok": true, "sys_name": res.SysName, "sys_descr": res.SysDescr, "profile": res.Profile, "interfaces": res.Interfaces}
	if res.Interfaces == nil {
		out["interfaces"] = []any{}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) testNUT(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string          `json:"id"`
		Host string          `json:"host"`
		NUT  model.NUTConfig `json:"nut"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.NUT.Port < 0 || req.NUT.Port > 65535 {
		fieldErrs(w, map[string]string{"nut.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	res, err := s.C.TestNUT(ctx, req.ID, strings.TrimSpace(req.Host), req.NUT)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	ups := res.UPS
	if ups == nil {
		ups = []nut.UPSInfo{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "server": res.Server, "ups": ups, "message": ""})
}

var netTypes = map[string]bool{model.NetPing: true, model.NetHTTP: true, model.NetTCP: true, model.NetDNS: true, model.NetTLS: true, model.NetDomain: true}

func (s *Server) testNetCheck(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Host  string         `json:"host"`
		Check model.NetCheck `json:"check"`
	}
	if !decode(w, r, &req) {
		return
	}
	if !netTypes[req.Check.Type] {
		fieldErrs(w, map[string]string{"type": "Art des Checks wählen."})
		return
	}
	if req.Check.Target == "" && ((req.Check.Type != model.NetPing && req.Check.Type != model.NetDomain) || strings.TrimSpace(req.Host) == "") {
		fieldErrs(w, map[string]string{"target": "Ziel angeben."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.C.TestNetCheck(ctx, strings.TrimSpace(req.Host), req.Check))
}

// ---- alerts and events ----

func alertList(list []model.Alert) []model.Alert {
	if list == nil {
		return []model.Alert{}
	}
	return list
}

// intParam parses a query value, def when empty or invalid, clamped to [lo, hi].
func intParam(v string, def, lo, hi int) int {
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return min(max(n, lo), hi)
}

// pageAt reads page=<n> or at=<unix seconds> (the page with the newest entry from before it);
// false without both: then the list is read with before=<id>.
func pageAt(q url.Values, size int) (store.PageAt, bool) {
	at, _ := strconv.ParseInt(q.Get("at"), 10, 64)
	return store.PageAt{Page: intParam(q.Get("page"), 1, 1, math.MaxInt32), Before: at, Size: size}, q.Has("page") || at > 0
}

// pageJSON is the answer with a page of a list; keepDays is how long its entries are kept.
func pageJSON(key string, list any, p store.Page, keepDays int) map[string]any {
	return map[string]any{key: list, "page": p.Page, "pages": p.Pages, "total": p.Total, "more": p.Page < p.Pages, "keep_days": keepDays}
}

func (s *Server) alerts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit := intParam(q.Get("limit"), 50, 1, 500)
	before, _ := strconv.ParseInt(q.Get("before"), 10, 64)
	// state: active (all open), open (open, not acknowledged), acked (open, acknowledged), all
	aq := store.AlertQuery{DeviceID: q.Get("device"), Before: before, Limit: limit + 1}
	if aq.DeviceID != "" {
		// a parent's alerts include those of its attached devices (one device on its page)
		for _, a := range s.C.Attached(aq.DeviceID) {
			aq.DeviceIDs = append(aq.DeviceIDs, a.ID)
		}
	}
	switch q.Get("state") {
	case "active":
		aq.ActiveOnly = true
	case "open":
		aq.ActiveOnly, aq.Acked = true, "no"
	case "acked":
		aq.ActiveOnly, aq.Acked = true, "yes"
	}
	if at, ok := pageAt(q, limit); ok {
		list, p, err := s.C.St.AlertsPage(r.Context(), aq, at)
		if err != nil {
			fail(w, err)
			return
		}
		views, err := s.C.AlertViews(s.C.ExplainAlerts(list))
		if err != nil {
			fail(w, err)
			return
		}
		out := pageJSON("alerts", views, p, s.C.Settings().General.RetentionAlertDays)
		out["ai"] = s.C.AIReady()
		writeJSON(w, http.StatusOK, out)
		return
	}
	list, err := s.C.St.Alerts(r.Context(), aq)
	if err != nil {
		fail(w, err)
		return
	}
	more := len(list) > limit
	if more {
		list = list[:limit]
	}
	views, err := s.C.AlertViews(s.C.ExplainAlerts(list))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"alerts": views, "more": more, "ai": s.C.AIReady()})
}

func (s *Server) ackAlert(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	// the body is optional: without one the acknowledgement holds until the alert gets worse
	var in struct {
		Until int64  `json:"until"` // unix seconds, 0 = until it gets worse
		Note  string `json:"note"`
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16<<10))
	if err != nil {
		writeErr(w, http.StatusRequestEntityTooLarge, "Anfrage zu groß.")
		return
	}
	if len(bytes.TrimSpace(body)) > 0 {
		if err := json.Unmarshal(body, &in); err != nil {
			writeErr(w, http.StatusBadRequest, badJSON(err))
			return
		}
	}
	now := s.C.Now().Unix()
	errs := map[string]string{}
	switch {
	case in.Until < 0 || (in.Until > 0 && in.Until <= now):
		errs["until"] = "Der Zeitpunkt muss in der Zukunft liegen."
	case in.Until > now+maxAckDays*86400:
		errs["until"] = "Höchstens ein Jahr."
	}
	if utf8.RuneCountInString(strings.TrimSpace(in.Note)) > maxAckNote {
		errs["note"] = "Höchstens 500 Zeichen."
	}
	if fieldErrs(w, errs) {
		return
	}
	if err := s.C.AckAlert(id, currentUser(r).Username, core.AckOptions{Until: in.Until, Note: in.Note}); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// maxAckDays and maxAckNote bound an acknowledgement's period and note.
const (
	maxAckDays = 366
	maxAckNote = 500
)

// availability returns the availability of all devices from `from` to `to` (unix seconds; default:
// the last 30 days). Also served to API tokens at /api/v1/report.
func (s *Server) availability(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	to, _ := strconv.ParseInt(q.Get("to"), 10, 64)
	from, _ := strconv.ParseInt(q.Get("from"), 10, 64)
	if to <= 0 {
		to = time.Now().Unix()
	}
	if from <= 0 {
		from = to - 30*86400
	}
	rep, err := s.C.Report(r.Context(), from, to)
	if errors.Is(err, core.ErrReportPeriod) {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

// setGroup moves devices into a group (folder): {ids: [...], group: "Standort A/Server"}.
func (s *Server) setGroup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs   []string `json:"ids"`
		Group string   `json:"group"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len(req.IDs) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte auf einmal.")
		return
	}
	n, errs, err := s.C.SetGroup(req.IDs, req.Group)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"changed": n})
}

// setDepends sets the device others depend on: {ids: [...], depends_on: "<id>" or ""}.
func (s *Server) setDepends(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs       []string `json:"ids"`
		DependsOn string   `json:"depends_on"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len(req.IDs) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte auf einmal.")
		return
	}
	n, errs, err := s.C.SetDepends(req.IDs, req.DependsOn)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"changed": n})
}

// setIcon sets the symbol of devices: {ids: [...], icon: "printer" or "" (work it out)}.
func (s *Server) setIcon(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs  []string `json:"ids"`
		Icon string   `json:"icon"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len(req.IDs) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte auf einmal.")
		return
	}
	n, errs, err := s.C.SetIcon(req.IDs, req.Icon)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"changed": n})
}

// renameFolder renames a folder everywhere it is used.
func (s *Server) renameFolder(w http.ResponseWriter, r *http.Request) {
	var req struct {
		From string `json:"from"`
		To   string `json:"to"`
	}
	if !decode(w, r, &req) {
		return
	}
	n, errs, err := s.C.RenameFolder(req.From, req.To)
	if msg := errs["to"]; msg != "" {
		fieldErrs(w, map[string]string{"group": msg}) // the field of the dialog
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "Den Ordner gibt es nicht mehr. Bitte die Seite neu laden.")
		return
	}
	if err != nil {
		internalErr(w, "rename folder", err)
		return
	}
	writeJSON(w, http.StatusOK, n)
}

// reportMailPreview shows the monthly report mail of ?month=YYYY-MM (default: last month)
// as a web page.
func (s *Server) reportMailPreview(w http.ResponseWriter, r *http.Request) {
	month, err := core.ParseMonth(r.URL.Query().Get("month"), time.Now())
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	m, err := s.C.ReportMessage(r.Context(), month)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:")
	_, _ = w.Write([]byte(notify.HTMLPreview(m)))
}

// sendReport mails the monthly report of {month: "YYYY-MM"} (default: last month) now.
func (s *Server) sendReport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Month string `json:"month"`
	}
	if !decode(w, r, &req) {
		return
	}
	month, err := core.ParseMonth(req.Month, time.Now())
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.C.SendReport(r.Context(), month); err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	ok(w)
}

// unackAlert removes the acknowledgement of an open alert.
func (s *Server) unackAlert(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "Nicht gefunden.")
		return
	}
	if err := s.C.UnackAlert(id, currentUser(r).Username); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit := intParam(q.Get("limit"), 50, 1, 500)
	if at, ok := pageAt(q, limit); ok {
		evs, p, err := s.C.St.EventsPage(r.Context(), q.Get("severity"), at)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, pageJSON("events", evs, p, s.C.Settings().General.RetentionEventDays))
		return
	}
	before, _ := strconv.ParseInt(q.Get("before"), 10, 64)
	evs, err := s.C.St.Events(r.Context(), q.Get("severity"), before, limit+1)
	if err != nil {
		fail(w, err)
		return
	}
	more := len(evs) > limit
	if more {
		evs = evs[:limit]
	}
	if evs == nil {
		evs = []store.Event{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": evs, "more": more})
}

// listWindows lists the maintenance windows.
func (s *Server) listWindows(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"windows": s.C.Windows()})
}

// saveWindow creates (POST) or updates (PUT /{id}) a maintenance window.
func (s *Server) saveWindow(w http.ResponseWriter, r *http.Request) {
	var mw core.MaintWindow
	if !decode(w, r, &mw) {
		return
	}
	mw.ID = r.PathValue("id")
	if len(mw.Devices) > 10000 || len(mw.Folders) > 1000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte oder Ordner.")
		return
	}
	v, errs, err := s.C.SaveWindow(mw)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

// deleteWindow removes a maintenance window.
func (s *Server) deleteWindow(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteWindow(r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// updates lists the update state of all systems (agents and Proxmox nodes).
func (s *Server) updates(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"rows": s.C.Updates()})
}

// expiry lists the certificates and domains with their expiry dates.
func (s *Server) expiry(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"rows": s.C.Expiry()})
}

// eventLog is the overview of the Windows event log: rules, exceptions, checks and events.
func (s *Server) eventLog(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.EventLog())
}

// saveEventRule creates (POST) or changes (PUT /{id}) a central Windows event rule.
func (s *Server) saveEventRule(w http.ResponseWriter, r *http.Request) {
	var rule model.EventRule
	if !decode(w, r, &rule) {
		return
	}
	rule.ID = r.PathValue("id")
	v, errs, err := s.C.SaveEventRule(rule)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

// deleteEventRule deletes an own central rule or resets a built-in one.
func (s *Server) deleteEventRule(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteEventRule(r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// addEventIgnore adds an exception: {device_id (empty = all devices), source, ids, text, note}.
func (s *Server) addEventIgnore(w http.ResponseWriter, r *http.Request) {
	var req struct {
		model.EventIgnore
		DeviceID string `json:"device_id"`
	}
	if !decode(w, r, &req) {
		return
	}
	v, errs, err := s.C.AddEventIgnore(req.DeviceID, req.EventIgnore)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

// deleteEventIgnore removes an exception (?device_id= for one of a device).
func (s *Server) deleteEventIgnore(w http.ResponseWriter, r *http.Request) {
	if err := s.C.DeleteEventIgnore(r.URL.Query().Get("device_id"), r.PathValue("id")); err != nil {
		fail(w, err)
		return
	}
	ok(w)
}

// testVeeam logs in to a Veeam server and lists its jobs: {id, host, veeam}.
func (s *Server) testVeeam(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID    string            `json:"id"`
		Host  string            `json:"host"`
		Veeam model.VeeamConfig `json:"veeam"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.Veeam.Port < 0 || req.Veeam.Port > 65535 {
		fieldErrs(w, map[string]string{"veeam.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	res, err := s.C.TestVeeam(ctx, req.ID, strings.TrimSpace(req.Host), req.Veeam)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "version": res.Version, "name": res.Name, "jobs": res.Jobs, "message": ""})
}

// testPBS checks the token of a Proxmox Backup Server and lists its datastores: {id, host, pbs}.
func (s *Server) testPBS(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string          `json:"id"`
		Host string          `json:"host"`
		PBS  model.PBSConfig `json:"pbs"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.PBS.Port < 0 || req.PBS.Port > 65535 {
		fieldErrs(w, map[string]string{"pbs.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	res, err := s.C.TestPBS(ctx, req.ID, strings.TrimSpace(req.Host), req.PBS)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "version": res.Version, "datastores": res.Datastores, "message": ""})
}

// testRedfish logs in to a management controller and reads the system: {id, host, redfish}.
func (s *Server) testRedfish(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID      string              `json:"id"`
		Host    string              `json:"host"`
		Redfish model.RedfishConfig `json:"redfish"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.Redfish.Port < 0 || req.Redfish.Port > 65535 {
		fieldErrs(w, map[string]string{"redfish.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	res, err := s.C.TestRedfish(ctx, req.ID, strings.TrimSpace(req.Host), req.Redfish)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "vendor": res.Vendor, "model": res.Model, "serial": res.Serial,
		"power": res.Power, "firmware": res.Firmware, "message": ""})
}

// testUniFi logs in to a UniFi OS console and reads Network and Protect: {id, host, unifi}.
func (s *Server) testUniFi(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID    string            `json:"id"`
		Host  string            `json:"host"`
		UniFi model.UniFiConfig `json:"unifi"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.UniFi.Port < 0 || req.UniFi.Port > 65535 {
		fieldErrs(w, map[string]string{"unifi.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	res, err := s.C.TestUniFi(ctx, req.ID, strings.TrimSpace(req.Host), req.UniFi)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "console": res.Console, "network": res.Network, "protect": res.Protect,
		"devices": res.Devices, "cameras": res.Cameras, "message": ""})
}

// testOPNsense reads an OPNsense firewall once: {id, host, opnsense}.
func (s *Server) testOPNsense(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID       string               `json:"id"`
		Host     string               `json:"host"`
		OPNsense model.OPNsenseConfig `json:"opnsense"`
	}
	if !decode(w, r, &req) || fieldErrs(w, needHost(req.Host)) {
		return
	}
	if req.OPNsense.Port < 0 || req.OPNsense.Port > 65535 {
		fieldErrs(w, map[string]string{"opnsense.port": "Port zwischen 1 und 65535."})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	res, err := s.C.TestOPNsense(ctx, req.ID, strings.TrimSpace(req.Host), req.OPNsense)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "version": res.Version, "name": res.Name, "gateways": res.Gateways,
		"tunnels": res.Tunnels, "services": res.Services, "missing": res.Missing, "message": ""})
}

// testM365 signs in to a Microsoft 365 tenant and tries every area: {id, m365}.
func (s *Server) testM365(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string           `json:"id"`
		M365 model.M365Config `json:"m365"`
	}
	if !decode(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if strings.TrimSpace(req.M365.TenantID) == "" {
		errs["m365.tenant_id"] = "Mandanten-ID angeben."
	}
	if strings.TrimSpace(req.M365.ClientID) == "" {
		errs["m365.client_id"] = "Anwendungs-ID angeben."
	}
	if fieldErrs(w, errs) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	res, err := s.C.TestM365(ctx, req.ID, req.M365)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "tenant": res.Tenant, "domain": res.Domain, "sync": res.Sync,
		"licenses": res.Licenses, "apps": res.Apps, "missing": res.Missing, "message": ""})
}

// backups lists the backups of all devices (page "Sicherungen").
func (s *Server) backups(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.C.Backups())
}

// mergeAlerts joins two alert lists without duplicates, newest (highest id) first.
func mergeAlerts(a, b []model.Alert) []model.Alert {
	seen := make(map[int64]bool, len(a)+len(b))
	out := make([]model.Alert, 0, len(a)+len(b))
	for _, l := range [][]model.Alert{a, b} {
		for _, al := range l {
			if !seen[al.ID] {
				seen[al.ID] = true
				out = append(out, al)
			}
		}
	}
	slices.SortFunc(out, func(x, y model.Alert) int { return cmp.Compare(y.ID, x.ID) })
	return out
}
