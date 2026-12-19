package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"pk95monitoring/internal/core"
	"pk95monitoring/internal/model"
)

// TestDashboards goes through the API of the dashboards: create, read, change, preview, delete.
func TestDashboards(t *testing.T) {
	const now = 1_700_000_123
	c, s := sparkFixture(t, now)
	d, errs, err := c.SaveDevice(model.Device{Name: "Alpha", Type: model.TypeNet, Host: "127.0.0.1", Enabled: true,
		Checks: []model.NetCheck{{Type: model.NetPing}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	dev := d.ID
	if err := c.St.WriteMetrics(dev, now-60, []model.Check{{Key: "cpu", Name: "CPU", State: "ok",
		Metrics: []model.Metric{{Name: "cpu.usage", Value: 42, Unit: "%"}}}}); err != nil {
		t.Fatal(err)
	}
	signedIn := true
	do := func(method, path, body string, out any) int {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if signedIn {
			r.AddCookie(&http.Cookie{Name: cookieName, Value: "good"})
		}
		r.Header.Set("X-PK95", "1")
		rec := httptest.NewRecorder()
		s.ServeHTTP(rec, r)
		if out != nil {
			if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
				t.Fatalf("%s %s: %v %s", method, path, err, rec.Body)
			}
		}
		return rec.Code
	}

	var b core.Board
	if code := do("POST", "/api/dashboards", `{"name":"Server","tiles":[{"metric":"cpu.usage","kind":"donut"}]}`, &b); code != 200 || b.ID == "" || len(b.Tiles) != 1 {
		t.Fatalf("create: %d %+v", code, b)
	}
	var list struct{ Dashboards []core.Board }
	if code := do("GET", "/api/dashboards", "", &list); code != 200 || len(list.Dashboards) != 1 {
		t.Errorf("list: %d %+v", code, list)
	}
	var metrics struct{ Metrics []core.BoardMetric }
	if code := do("GET", "/api/dashboards/metrics", "", &metrics); code != 200 || len(metrics.Metrics) != 1 || metrics.Metrics[0].Name != "cpu.usage" {
		t.Errorf("metrics: %d %+v", code, metrics)
	}
	var data struct {
		Tiles map[string]struct {
			Unit  string
			Items []struct {
				Device string
				Value  float64
			}
		}
	}
	code := do("GET", "/api/dashboards/"+b.ID+"/data", "", &data)
	if d := data.Tiles[b.Tiles[0].ID]; code != 200 || d.Unit != "%" || len(d.Items) != 1 || d.Items[0].Device != "Alpha" || d.Items[0].Value != 42 {
		t.Errorf("data: %d %+v", code, data)
	}

	preview := func(tile string) string { return "/api/dashboards/preview?tile=" + url.QueryEscape(tile) }
	for path, want := range map[string]int{
		preview(`{"metric":"cpu.usage","kind":"line"}`): 200, preview(`{"metric":""}`): 422, preview(`{`): 400,
		"/api/dashboards/nope/data": 404,
	} {
		if code := do("GET", path, "", nil); code != want {
			t.Errorf("%s: %d, want %d", path, code, want)
		}
	}

	old, _ := json.Marshal(b)
	b.Name = "Neu"
	changed, _ := json.Marshal(b)
	if code := do("PUT", "/api/dashboards/"+b.ID, string(changed), &b); code != 200 || b.Name != "Neu" {
		t.Errorf("change: %d %+v", code, b)
	}
	if code := do("PUT", "/api/dashboards/"+b.ID, string(old), nil); code != 409 {
		t.Errorf("outdated change: %d", code)
	}
	if code := do("POST", "/api/dashboards", `{"name":""}`, nil); code != 422 {
		t.Errorf("without a name: %d", code)
	}
	signedIn = false
	for _, r := range [][2]string{{"GET", "/api/dashboards"}, {"GET", "/api/dashboards/" + b.ID + "/data"}, {"DELETE", "/api/dashboards/" + b.ID}} {
		if code := do(r[0], r[1], "", nil); code != 401 {
			t.Errorf("%s %s without sign-in: %d", r[0], r[1], code)
		}
	}
	signedIn = true
	if code := do("DELETE", "/api/dashboards/"+b.ID, "", nil); code != 200 {
		t.Errorf("delete: %d", code)
	}
	if code := do("DELETE", "/api/dashboards/"+b.ID, "", nil); code != 404 {
		t.Errorf("deleted twice: %d", code)
	}

	// the overview arranged by the users: saving creates it, deleting brings the built-in one back
	home, tiles := "/api/dashboards/"+core.HomeBoard, `{"name":"x","rev":0,"tiles":[{"kind":"status","show":["crit"]}]}`
	for i, r := range []struct {
		method, body string
		want         int
	}{{"PUT", tiles, 200}, {"PUT", tiles, 409}, {"DELETE", "", 200}, {"DELETE", "", 404}} {
		if code := do(r.method, home, r.body, nil); code != r.want {
			t.Errorf("overview, step %d: %d, want %d", i, code, r.want)
		}
	}
}
