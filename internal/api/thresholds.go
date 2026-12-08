package api

import (
	"cmp"
	"math"
	"net/http"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

const (
	previewSeries    = 8  // series drawn in the preview chart of a threshold
	previewCandidate = 40 // series queried to find them (pre-picked by their last value)
)

type previewSeriesOut struct {
	DeviceID string        `json:"device_id"`
	Device   string        `json:"device"`
	Instance string        `json:"instance"`
	Unit     string        `json:"unit"`
	Points   []store.Point `json:"points"`
}

// thresholdPreview serves the history of one metric for the preview chart under a threshold
// (GET /api/thresholds/preview?metric=name[:instance]&device=&profile=&below=1&range=7d): the
// series of that metric of all devices (or of one, or of the devices of a profile), at most
// previewSeries of them – the highest ones, or
// the lowest for a threshold "unterhalb". total is the number of matching series.
func (s *Server) thresholdPreview(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	name, inst, hasInst := strings.Cut(strings.TrimSpace(q.Get("metric")), ":")
	if name == "" {
		writeErr(w, http.StatusBadRequest, "Messwert fehlt.")
		return
	}
	if !q.Has("range") {
		q.Set("range", "7d")
	}
	from, to, step, msg := metricWindow(q, s.C.Now().Unix())
	if msg != "" {
		writeErr(w, http.StatusBadRequest, msg)
		return
	}
	step = max(step, s.C.St.Resolution(from))
	below := q.Get("below") == "1"
	devID, profile := q.Get("device"), q.Get("profile")
	names := map[string]string{}
	for _, d := range s.C.Devices() {
		if profile == "" || d.ThresholdProfile == profile {
			names[d.ID] = d.Name
		}
	}
	if _, ok := names[devID]; devID != "" && !ok {
		writeErr(w, http.StatusNotFound, "Gerät nicht gefunden.")
		return
	}
	all, err := s.C.St.LatestSeries(name)
	if err != nil {
		fail(w, err)
		return
	}
	var cands []store.Series
	for _, se := range all {
		if _, ok := names[se.DeviceID]; !ok || (devID != "" && se.DeviceID != devID) || (hasInst && se.Instance != inst) {
			continue
		}
		cands = append(cands, se)
	}
	total := len(cands)
	// worse orders the more critical value first: the highest, or the lowest for "unterhalb"
	worse := func(a, b float64) int {
		if below {
			return cmp.Compare(a, b)
		}
		return cmp.Compare(b, a)
	}
	// the worst last values are the candidates; the peaks of the window decide among them
	slices.SortStableFunc(cands, func(a, b store.Series) int { return worse(a.LastValue, b.LastValue) })
	cands = cands[:min(len(cands), previewCandidate)]
	ids := make([]int64, len(cands))
	for i, se := range cands {
		ids[i] = se.ID
	}
	pts, err := s.C.St.Query(ids, from, to, step)
	if err != nil {
		fail(w, err)
		return
	}
	peak := map[int64]float64{}
	for _, se := range cands {
		p := math.NaN()
		for _, pt := range pts[se.ID] {
			v := pt.Max
			if below {
				v = pt.Min
			}
			if !math.IsNaN(v) && (math.IsNaN(p) || worse(v, p) < 0) {
				p = v
			}
		}
		peak[se.ID] = p
	}
	slices.SortStableFunc(cands, func(a, b store.Series) int {
		pa, pb := peak[a.ID], peak[b.ID]
		switch {
		case math.IsNaN(pa) || math.IsNaN(pb):
			return cmp.Compare(btoi(math.IsNaN(pa)), btoi(math.IsNaN(pb))) // series without data last
		}
		return worse(pa, pb)
	})
	out := []previewSeriesOut{}
	for _, se := range cands {
		if len(out) == previewSeries {
			break
		}
		if math.IsNaN(peak[se.ID]) {
			continue
		}
		out = append(out, previewSeriesOut{DeviceID: se.DeviceID, Device: names[se.DeviceID], Instance: se.Instance, Unit: se.Unit, Points: pts[se.ID]})
	}
	writeJSON(w, http.StatusOK, map[string]any{"from": from, "to": to, "step": step, "total": total, "series": out})
}

func btoi(b bool) int {
	if b {
		return 1
	}
	return 0
}

// assignProfile puts devices into a threshold profile: {ids: [...], profile: "<id>"} ("" = none).
func (s *Server) assignProfile(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs     []string `json:"ids"`
		Profile string   `json:"profile"`
	}
	if !decode(w, r, &req) {
		return
	}
	if len(req.IDs) > 10000 {
		writeErr(w, http.StatusBadRequest, "Zu viele Geräte auf einmal.")
		return
	}
	n, errs, err := s.C.AssignProfile(req.IDs, req.Profile)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"changed": n})
}

// promoteThreshold moves a device's own threshold to all devices or to a profile:
// {device, metric, profile} (profile "" = all devices); answers with the settings.
func (s *Server) promoteThreshold(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Device  string `json:"device"`
		Metric  string `json:"metric"`
		Profile string `json:"profile"`
	}
	if !decode(w, r, &req) {
		return
	}
	errs, err := s.C.PromoteThreshold(req.Device, req.Metric, req.Profile)
	if fieldErrs(w, errs) {
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, redactSettings(s.C.Settings()))
}

type thresholdDevice struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Type       string            `json:"type"`
	Group      string            `json:"group"`
	ParentID   string            `json:"parent_id,omitempty"`
	Profile    string            `json:"threshold_profile"`
	Thresholds []model.Threshold `json:"thresholds"`
}

// thresholdDevices lists every device (attached agents included) with its threshold profile and
// its own thresholds, for the Schwellwerte page (GET /api/thresholds/devices).
func (s *Server) thresholdDevices(w http.ResponseWriter, r *http.Request) {
	out := []thresholdDevice{}
	for _, d := range s.C.Devices() {
		th := d.Thresholds
		if th == nil {
			th = []model.Threshold{}
		}
		out = append(out, thresholdDevice{ID: d.ID, Name: d.Name, Type: d.Type, Group: d.Group, ParentID: d.ParentID, Profile: d.ThresholdProfile, Thresholds: th})
	}
	writeJSON(w, http.StatusOK, map[string]any{"devices": out})
}
