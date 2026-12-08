package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

type previewResp struct {
	From, To, Step, Total int64
	Series                []struct {
		DeviceID string       `json:"device_id"`
		Device   string       `json:"device"`
		Instance string       `json:"instance"`
		Points   [][4]float64 `json:"points"`
	}
}

func getPreview(t *testing.T, s *Server, query string) (int, previewResp) {
	t.Helper()
	r := httptest.NewRequest("GET", "/api/thresholds/preview?"+query, nil)
	r.AddCookie(&http.Cookie{Name: cookieName, Value: "good"})
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, r)
	var out previewResp
	if rec.Code == 200 {
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("%s: %v %s", query, err, rec.Body.String())
		}
	}
	return rec.Code, out
}

// The preview of a threshold lists the series of the metric of all devices, the worst first:
// the highest peak, or the lowest for "unterhalb"; limited by device and instance.
func TestThresholdPreview(t *testing.T) {
	const now = 1_700_000_123
	c, s := sparkFixture(t, now)
	a := sparkDevice(t, c, "Alpha")
	b := sparkDevice(t, c, "Beta")
	disk := func(dev string, ts int64, vals map[string]float64) {
		var checks []model.Check
		for inst, v := range vals {
			checks = append(checks, model.Check{Key: "disk:" + inst, Name: "Festplatte " + inst, State: "ok",
				Metrics: []model.Metric{{Name: "disk.usage", Instance: inst, Value: v, Unit: "%"}}})
		}
		if err := c.St.WriteMetrics(dev, ts, checks); err != nil {
			t.Fatal(err)
		}
	}
	for i := range 12 {
		ts := int64(now - 3600 + i*300)
		peak := 40.0
		if i == 5 {
			peak = 97 // a peak of Alpha / in the middle, its last value is low again
		}
		disk(a, ts, map[string]float64{"/": peak, "/data": 60})
		disk(b, ts, map[string]float64{"C:": 70})
	}

	code, got := getPreview(t, s, "metric=disk.usage&range=24h")
	if code != 200 || got.Total != 3 || len(got.Series) != 3 {
		t.Fatalf("all: %d %+v", code, got)
	}
	if got.Series[0].Device != "Alpha" || got.Series[0].Instance != "/" || got.Series[1].Instance != "C:" || got.Series[2].Instance != "/data" {
		t.Errorf("order by peak: %+v", got.Series)
	}
	if got.To != now || got.From != now-86400 || len(got.Series[0].Points) == 0 {
		t.Errorf("window %d..%d step %d", got.From, got.To, got.Step)
	}
	if _, got = getPreview(t, s, "metric=disk.usage&range=24h&below=1"); got.Series[0].Instance != "/" || got.Series[1].Instance != "/data" {
		t.Errorf("below, lowest first: %+v", got.Series)
	}
	if _, got = getPreview(t, s, "metric=disk.usage:C:&range=24h"); got.Total != 1 || got.Series[0].Device != "Beta" {
		t.Errorf("instance: %+v", got)
	}
	if _, got = getPreview(t, s, "metric=disk.usage&device="+b); got.Total != 1 || got.Series[0].DeviceID != b {
		t.Errorf("device: %+v", got)
	}
	if _, got = getPreview(t, s, "metric=cpu.usage"); got.Total != 0 || got.Series == nil || len(got.Series) != 0 {
		t.Errorf("no data: %+v", got)
	}
	for q, want := range map[string]int{"": 400, "metric=disk.usage&range=2h": 400, "metric=disk.usage&device=nope": 404} {
		if code, _ := getPreview(t, s, q); code != want {
			t.Errorf("%q: %d, want %d", q, code, want)
		}
	}
}

func doJSON(t *testing.T, s *Server, method, path, body string, out any) int {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.AddCookie(&http.Cookie{Name: cookieName, Value: "good"})
	r.Header.Set("X-PK95", "1")
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, r)
	if out != nil && rec.Code == 200 {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatalf("%s %s: %v %s", method, path, err, rec.Body.String())
		}
	}
	return rec.Code
}

// Profiles over the API: created via PUT /api/settings, devices assigned, a device threshold
// promoted into the profile, the device list of the Schwellwerte page, the preview per profile.
func TestThresholdProfilesAPI(t *testing.T) {
	const now = 1_700_000_123
	c, s := sparkFixture(t, now)
	a := sparkDevice(t, c, "Alpha")
	b := sparkDevice(t, c, "Beta")
	var set struct {
		Profiles []struct {
			ID, Name   string
			Thresholds []model.Threshold
		} `json:"threshold_profiles"`
		Thresholds []model.Threshold
	}
	if code := doJSON(t, s, "PUT", "/api/settings", `{"threshold_profiles":[{"name":"Server","thresholds":[]}]}`, &set); code != 200 || len(set.Profiles) != 1 || set.Profiles[0].ID == "" {
		t.Fatalf("create: %d %+v", code, set)
	}
	pid := set.Profiles[0].ID
	if code := doJSON(t, s, "PUT", "/api/settings", `{"threshold_profiles":[{"name":"A"},{"name":"a"}]}`, nil); code != 422 && code != 400 {
		t.Errorf("duplicate names: %d", code)
	}
	if code := doJSON(t, s, "POST", "/api/thresholds/assign", `{"ids":["`+a+`"],"profile":"`+pid+`"}`, nil); code != 200 {
		t.Fatalf("assign: %d", code)
	}
	d, _ := c.Device(a)
	d.Thresholds = []model.Threshold{{Metric: "disk.usage", Warn: ptrF(70)}}
	if _, errs, err := c.SaveDevice(d); err != nil || len(errs) > 0 {
		t.Fatalf("save: %v %v", errs, err)
	}
	var list struct {
		Devices []struct {
			ID         string            `json:"id"`
			Profile    string            `json:"threshold_profile"`
			Thresholds []model.Threshold `json:"thresholds"`
		}
	}
	if doJSON(t, s, "GET", "/api/thresholds/devices", "", &list); len(list.Devices) != 2 {
		t.Fatalf("devices: %+v", list)
	}
	for _, x := range list.Devices {
		if (x.ID == a) != (x.Profile == pid) || (x.ID == a) != (len(x.Thresholds) == 1) {
			t.Errorf("device %s: %+v", x.ID, x)
		}
	}
	if code := doJSON(t, s, "POST", "/api/thresholds/promote", `{"device":"`+a+`","metric":"disk.usage","profile":"`+pid+`"}`, &set); code != 200 || len(set.Profiles[0].Thresholds) != 1 {
		t.Fatalf("promote: %d %+v", code, set)
	}
	if d, _ := c.Device(a); len(d.Thresholds) != 0 {
		t.Errorf("device kept its threshold: %+v", d.Thresholds)
	}
	if code := doJSON(t, s, "POST", "/api/thresholds/promote", `{"device":"nope","metric":"disk.usage"}`, nil); code != 404 {
		t.Errorf("unknown device: %d", code)
	}

	// the preview of a profile only shows its devices
	for _, id := range []string{a, b} {
		if err := c.St.WriteMetrics(id, now-60, []model.Check{{Key: "disk:/", Name: "Festplatte /", State: "ok",
			Metrics: []model.Metric{{Name: "disk.usage", Instance: "/", Value: 50, Unit: "%"}}}}); err != nil {
			t.Fatal(err)
		}
	}
	if _, got := getPreview(t, s, "metric=disk.usage&range=24h&profile="+pid); got.Total != 1 || got.Series[0].DeviceID != a {
		t.Errorf("profile preview: %+v", got)
	}

	// deleting the profile releases the device
	if code := doJSON(t, s, "PUT", "/api/settings", `{"threshold_profiles":[]}`, nil); code != 200 {
		t.Fatalf("delete: %d", code)
	}
	if d, _ := c.Device(a); d.ThresholdProfile != "" {
		t.Errorf("stale profile: %q", d.ThresholdProfile)
	}
}

func ptrF(v float64) *float64 { return &v }
