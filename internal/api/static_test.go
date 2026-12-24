package api

import (
	"bytes"
	"io/fs"
	"net/http/httptest"
	"testing"

	"pk95monitoring/web"
)

// TestLoginGraphics: the login page shows the graphics before anybody is signed in, so both files are
// served without a session (in the public demo too), as SVG and under the unchanged policy.
func TestLoginGraphics(t *testing.T) {
	const policy = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
	for name, opt := range map[string]Options{"server": {}, "public demo": {PublicDemo: true}} {
		s := New(newTestCore(t, t.TempDir()), web.FS, opt)
		for _, file := range []string{"ui/plans/monitoring.svg", "ui/plans/monitoring-dark.svg", "ui/logos/monitoring.svg"} {
			want, err := fs.ReadFile(web.FS, file)
			if err != nil {
				t.Fatal(err)
			}
			rec := httptest.NewRecorder()
			s.ServeHTTP(rec, httptest.NewRequest("GET", "/"+file, nil))
			if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/svg+xml" || !bytes.Equal(rec.Body.Bytes(), want) {
				t.Errorf("%s: %s: %d %q, %d bytes", name, file, rec.Code, rec.Header().Get("Content-Type"), rec.Body.Len())
			}
			if got := rec.Header().Get("Content-Security-Policy"); got != policy {
				t.Errorf("%s: %s: policy %q", name, file, got)
			}
		}
	}
}
