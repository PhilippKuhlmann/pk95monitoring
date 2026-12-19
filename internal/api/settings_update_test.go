package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"pk95monitoring/internal/core"
)

// TestPutUpdate: the plan and the regular look for new versions are changed on their own.
func TestPutUpdate(t *testing.T) {
	c, s := sparkFixture(t, 1_700_000_123)
	c.Opt.DataDir = t.TempDir()
	put := func(body string) (int, core.UpdateInfo, string) {
		t.Helper()
		r := httptest.NewRequest("PUT", "/api/update", strings.NewReader(body))
		r.AddCookie(&http.Cookie{Name: cookieName, Value: "good"})
		r.Header.Set("X-PK95", "1")
		rec := httptest.NewRecorder()
		s.ServeHTTP(rec, r)
		var info core.UpdateInfo
		_ = json.Unmarshal(rec.Body.Bytes(), &info)
		return rec.Code, info, rec.Body.String()
	}
	const plan = `{"auto":{"enabled":true,"weekdays":[0,6],"time":"03:30"}}`
	if code, _, body := put(plan); code != http.StatusUnprocessableEntity || !strings.Contains(body, `"enabled"`) {
		t.Fatalf("without helper: %d %s", code, body)
	}
	if err := os.MkdirAll(filepath.Join(c.Opt.DataDir, "update"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(c.Opt.DataDir, "update", "helper.json"), []byte(`{"version":2,"mode":"compose"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if code, info, body := put(plan); code != 200 || !info.Auto.Enabled || info.Auto.Time != "03:30" || len(info.Auto.Weekdays) != 2 || info.Auto.Next == 0 || !info.AutoCheck || info.HelperOld {
		t.Fatalf("plan: %d %s", code, body)
	}
	if code, info, body := put(`{"auto_check":false}`); code != 200 || info.AutoCheck || !info.Auto.Enabled {
		t.Fatalf("auto_check: %d %s", code, body)
	}
}
