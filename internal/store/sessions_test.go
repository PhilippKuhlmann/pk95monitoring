package store

import (
	"errors"
	"path/filepath"
	"testing"
	"time"
)

func TestSessionLimits(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	uid, err := s.CreateUser("admin", "x")
	if err != nil {
		t.Fatal(err)
	}
	const day = 24 * time.Hour
	lim := SessionLimits{Idle: time.Hour, Max: 12 * time.Hour}
	// session stores one that began and was last used that long ago.
	session := func(tok string, created, seen time.Duration) {
		t.Helper()
		if err := s.CreateSession(tok, uid, 0, 400*day); err != nil {
			t.Fatal(err)
		}
		now := time.Now()
		if _, err := s.db.Exec("UPDATE sessions SET created_at = ?, last_seen = ? WHERE token_hash = ?",
			now.Add(-created).Unix(), now.Add(-seen).Unix(), hashToken(tok)); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		name          string
		created, seen time.Duration
		lim           SessionLimits
		left          time.Duration // 0 = ended
		max           bool
	}{
		{"fresh", 0, 0, lim, time.Hour, false},
		{"quiet", 2 * time.Hour, 59 * time.Minute, lim, time.Minute, false},
		{"idle", 2 * time.Hour, 61 * time.Minute, lim, 0, false},
		{"late", 12*time.Hour - time.Minute, 0, lim, time.Minute, true},
		{"too long", 12*time.Hour + time.Minute, 0, lim, 0, false},
		{"never idle", 11 * time.Hour, 10 * time.Hour, SessionLimits{Max: 12 * time.Hour}, time.Hour, true},
		{"no maximum", 30 * day, 30 * time.Minute, SessionLimits{Idle: time.Hour}, 30 * time.Minute, false},
		{"never", 30 * day, 29 * day, SessionLimits{}, 400 * day, true},
	} {
		session(tc.name, tc.created, tc.seen)
		// touching one that has ended must not bring it back
		if tc.left == 0 {
			if err := s.TouchSession(tc.name, tc.lim); err != nil {
				t.Fatal(err)
			}
		}
		ss, err := s.Session(tc.name, tc.lim)
		if tc.left == 0 {
			if !errors.Is(err, ErrNotFound) {
				t.Errorf("%s: still valid: %+v %v", tc.name, ss, err)
			}
			continue
		}
		if d := int64(tc.left.Seconds()) - ss.Left; err != nil || ss.User.ID != uid || d < -1 || d > 2 || ss.Max != tc.max {
			t.Errorf("%s: %+v %v, want %v left", tc.name, ss, err, tc.left)
		}
	}

	if err := s.TouchSession("quiet", lim); err != nil {
		t.Fatal(err)
	}
	if ss, err := s.Session("quiet", lim); err != nil || ss.Left < 3590 {
		t.Errorf("use did not renew: %+v %v", ss, err)
	}

	// pruned sessions stay ended when the limits are lifted later
	if err := s.PruneSessions(lim); err != nil {
		t.Fatal(err)
	}
	for tok, want := range map[string]bool{"fresh": true, "quiet": true, "late": true, "idle": false, "too long": false, "never": false} {
		if _, err := s.Session(tok, SessionLimits{}); (err == nil) != want {
			t.Errorf("%s after pruning: %v, want valid %v", tok, err, want)
		}
	}
}
