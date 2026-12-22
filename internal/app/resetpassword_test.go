package app

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/api"
	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/store"
)

func TestResetPassword(t *testing.T) {
	dir := t.TempDir()
	var out strings.Builder
	if err := ResetPassword(dir, []string{"admin"}, &out); err == nil {
		t.Error("without a database: no error")
	}
	if _, err := os.Stat(filepath.Join(dir, backup.DBFile)); err == nil {
		t.Error("created a database")
	}

	// the server has the database open, too
	st, err := store.Open(filepath.Join(dir, backup.DBFile))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if err := ResetPassword(dir, nil, &out); err == nil || !strings.Contains(err.Error(), "Einrichtungscode") {
		t.Errorf("without accounts: %v", err)
	}
	old, _ := api.HashPassword("altes-passwort")
	id, err := st.CreateUser("Chef", old)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.SetTOTP(id, "SECRET", 1, []string{"code"}); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateSession("tok", id, 0, time.Hour); err != nil {
		t.Fatal(err)
	}
	lim := store.SessionLimits{}
	if _, err := st.Session("tok", lim); err != nil {
		t.Fatal(err)
	}

	out.Reset()
	if err := ResetPassword(dir, nil, &out); err != nil || !strings.Contains(out.String(), "Chef (Administrator)") {
		t.Errorf("list: %v %s", err, out.String())
	}
	for _, args := range [][]string{{"nobody"}, {"--force", "Chef"}, {"Chef", "Chef2"}} {
		if err := ResetPassword(dir, args, &out); err == nil {
			t.Errorf("%v: no error", args)
		}
	}
	if u, _ := st.UserByName("Chef"); u.Hash != old {
		t.Error("password changed by a wrong call")
	}

	out.Reset()
	if err := ResetPassword(dir, []string{"chef"}, &out); err != nil {
		t.Fatal(err)
	}
	pw := regexp.MustCompile(`([a-z2-9]{5}-){3}[a-z2-9]{5}`).FindString(out.String())
	got, _ := st.UserByName("Chef")
	if pw == "" || !api.CheckPassword(got.Hash, pw) || got.TOTP == "" || !strings.Contains(out.String(), "--reset-2fa") {
		t.Errorf("reset: %+v %s", got.TOTP, out.String())
	}
	if _, err := st.Session("tok", lim); err == nil {
		t.Error("the session goes on")
	}
	if err := ResetPassword(dir, []string{"--reset-2fa", "Chef"}, &out); err != nil {
		t.Fatal(err)
	}
	if again, _ := st.UserByName("Chef"); again.TOTP != "" || api.CheckPassword(again.Hash, pw) {
		t.Error("two-factor sign-in or the first password still there")
	}
	evs, err := st.Events(t.Context(), "", 0, 10)
	if err != nil || len(evs) != 2 || evs[0].Title != "Passwort zurückgesetzt" || !strings.Contains(evs[0].Body, "Zwei-Faktor-Anmeldung wurde abgeschaltet") || strings.Contains(evs[1].Body, pw) {
		t.Errorf("events: %v %+v", err, evs)
	}
}
