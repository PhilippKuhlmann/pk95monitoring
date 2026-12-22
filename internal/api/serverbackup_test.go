package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/store"
)

func fastKeys(t *testing.T) {
	old := backup.KeyIter
	backup.KeyIter = 1000
	t.Cleanup(func() { backup.KeyIter = old })
}

func upload(s *Server, path string, hdr map[string]string, file []byte, fields ...string) *httptest.ResponseRecorder {
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	for i := 0; i < len(fields); i += 2 {
		mw.WriteField(fields[i], fields[i+1])
	}
	if file != nil {
		p, _ := mw.CreateFormFile("file", "x.pk95backup")
		p.Write(file)
	}
	mw.Close()
	h := map[string]string{"Content-Type": mw.FormDataContentType()}
	for k, v := range hdr {
		h[k] = v
	}
	return from(s, "192.0.2.1", "POST", path, b.String(), h)
}

func TestServerBackupRoutes(t *testing.T) {
	fastKeys(t)
	restarts := 0
	s, c := signInServer(t, Options{Restart: func() { restarts++ }})
	auth := signIn(t, s)
	do := func(method, path, body string) *httptest.ResponseRecorder {
		return from(s, "192.0.2.1", method, path, body, auth)
	}
	pending := filepath.Join(c.Opt.DataDir, "restore")

	if w := do("PUT", "/api/serverbackup", `{"enabled":true,"time":"25:00","keep":7}`); w.Code != 422 {
		t.Errorf("plan: %d %s", w.Code, w.Body)
	}
	if w := do("PUT", "/api/serverbackup", `{"enabled":false,"time":"02:15","keep":5}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"time":"02:15"`) {
		t.Errorf("plan: %d %s", w.Code, w.Body)
	}
	w := do("POST", "/api/serverbackup/run", "")
	var info core.ServerBackupInfo
	if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil || w.Code != 200 || len(info.Files) != 1 {
		t.Fatalf("run: %d %s", w.Code, w.Body)
	}
	file := "/api/serverbackup/files/" + info.Files[0].Name

	// A stolen session alone gets neither the secrets nor another database into the server.
	for _, p := range []string{file + "/download", file + "/restore"} {
		w := do("POST", p, `{"password":"falsch","file_password":"datei-passwort"}`)
		if w.Code != 422 || !strings.Contains(w.Body.String(), `"password"`) {
			t.Errorf("%s with a wrong password: %d %s", p, w.Code, w.Body)
		}
	}
	if w := do("POST", file+"/download", fmt.Sprintf(`{"password":%q,"file_password":"kurz"}`, testPassword)); w.Code != 422 {
		t.Errorf("short file password: %d", w.Code)
	}
	for _, n := range []string{"..%2F..%2Fpk95monitoring.db", "pk95mon-20200101-000000-auto.tar.gz"} {
		if w := do("POST", "/api/serverbackup/files/"+n+"/download", fmt.Sprintf(`{"password":%q,"file_password":"datei-passwort"}`, testPassword)); w.Code != 404 {
			t.Errorf("%s: %d", n, w.Code)
		}
	}
	w = do("POST", file+"/download", fmt.Sprintf(`{"password":%q,"file_password":"datei-passwort"}`, testPassword))
	enc := w.Body.Bytes()
	if w.Code != 200 || !bytes.HasPrefix(enc, []byte("PK95BKP1")) || w.Header().Get("Content-Length") != strconv.Itoa(len(enc)) {
		t.Fatalf("download: %d, %d bytes, %v", w.Code, len(enc), w.Header())
	}

	if w := upload(s, "/api/serverbackup/restore", auth, enc, "password", "falsch", "file_password", "datei-passwort"); w.Code != 422 {
		t.Errorf("restore with a wrong account password: %d", w.Code)
	}
	if w := upload(s, "/api/serverbackup/restore", auth, enc, "password", testPassword, "file_password", "falsch"); w.Code != 422 || !strings.Contains(w.Body.String(), `"file_password"`) {
		t.Errorf("restore with a wrong file password: %d %s", w.Code, w.Body)
	}
	if w := upload(s, "/api/serverbackup/restore", auth, nil, "password", testPassword); w.Code != 422 {
		t.Errorf("restore without a file: %d", w.Code)
	}
	if _, err := os.Stat(pending); err == nil || restarts != 0 {
		t.Fatal("refused restore prepared")
	}
	if w := upload(s, "/api/serverbackup/restore", auth, enc, "password", testPassword, "file_password", "datei-passwort", "cert", "1"); w.Code != 200 {
		t.Fatalf("restore: %d %s", w.Code, w.Body)
	}
	if _, err := os.Stat(pending); err != nil || restarts != 1 {
		t.Errorf("restore not prepared: %v, %d restarts", err, restarts)
	}
	if w := do("POST", file+"/restore", fmt.Sprintf(`{"password":%q}`, testPassword)); w.Code != 200 || restarts != 2 {
		t.Errorf("restore from the list: %d %s", w.Code, w.Body)
	}
	if w := do("DELETE", file, ""); w.Code != 200 {
		t.Errorf("delete: %d", w.Code)
	}
	// no room for the state before: the page shows the reason
	dir := backup.Dir(c.Opt.DataDir)
	if err := errors.Join(os.RemoveAll(dir), os.WriteFile(dir, nil, 0o600)); err != nil {
		t.Fatal(err)
	}
	if w := upload(s, "/api/serverbackup/restore", auth, enc, "password", testPassword, "file_password", "datei-passwort"); w.Code != 422 || restarts != 2 ||
		!strings.Contains(w.Body.String(), "nichts wiederhergestellt: ") {
		t.Errorf("restore without a backup of the state before: %d %s", w.Code, w.Body)
	}
	for _, title := range []string{"Sicherung heruntergeladen", "Sicherung gelöscht"} {
		if l := eventsWith(t, c, title); len(l) != 1 || !strings.Contains(l[0].Body, "admin") {
			t.Errorf("event %q: %+v", title, l)
		}
	}
	// everybody else gets nothing
	for _, role := range []string{store.RoleOperator, store.RoleViewer} {
		for _, rt := range s.routeList {
			if strings.Contains(rt.pattern, "/api/serverbackup") && allowed(store.User{Role: role}, rt.pattern) {
				t.Errorf("%s may use %s", role, rt.pattern)
			}
		}
	}
}

func TestSetupRestore(t *testing.T) {
	fastKeys(t)
	src, sc := signInServer(t, Options{})
	auth := signIn(t, src)
	w := from(src, "192.0.2.1", "POST", "/api/serverbackup/run", "", auth)
	if w.Code != 200 {
		t.Fatal(w.Body)
	}
	list, _ := backup.List(sc.Opt.DataDir)
	data, err := os.ReadFile(filepath.Join(backup.Dir(sc.Opt.DataDir), list[0].Name))
	if err != nil {
		t.Fatal(err)
	}
	if w := upload(src, "/api/setup/restore", nil, data, "code", "ABCD-EFGH"); w.Code != http.StatusConflict {
		t.Errorf("restore over an existing account without a sign-in: %d", w.Code)
	}

	restarts := 0
	s, c := signInServer(t, Options{Restart: func() { restarts++ }})
	if err := os.WriteFile(SetupCodePath(c.Opt.DataDir), []byte("ABCD-EFGH\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if w := upload(s, "/api/setup/restore", nil, data, "code", "AAAA-AAAA"); w.Code != 422 || !strings.Contains(w.Body.String(), `"code"`) {
		t.Errorf("wrong code: %d %s", w.Code, w.Body)
	}
	if w := upload(s, "/api/setup/restore", map[string]string{"X-PK95": ""}, data, "code", "ABCD-EFGH"); w.Code != http.StatusForbidden {
		t.Errorf("without the CSRF header: %d", w.Code)
	}
	if restarts != 0 {
		t.Fatal("restarted")
	}
	if w := upload(s, "/api/setup/restore", nil, data, "code", "abcd-efgh"); w.Code != 200 || restarts != 1 {
		t.Fatalf("restore: %d %s", w.Code, w.Body)
	}
	if l, _ := backup.List(c.Opt.DataDir); len(l) != 0 {
		t.Errorf("backup of an empty server: %v", l)
	}
}
