package store

import (
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// TestMigrateRoles: the accounts of an installation without roles become administrators.
func TestMigrateRoles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	n := -1
	for i, m := range migrations {
		if strings.Contains(m, "ADD COLUMN role") {
			n = i
			break
		}
		if _, err := db.Exec(m); err != nil {
			t.Fatal(err)
		}
	}
	if n < 0 {
		t.Fatal("no migration adds the role")
	}
	if _, err := db.Exec(fmt.Sprintf("PRAGMA user_version = %d", n)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("INSERT INTO users (username, password_hash, created_at) VALUES ('admin', 'h', 5), ('second', 'h', 6)"); err != nil {
		t.Fatal(err)
	}
	db.Close()
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	users, err := s.Users()
	if err != nil || len(users) != 2 || users[0].Role != RoleAdmin || users[1].Role != RoleAdmin || users[0].Created != 5 {
		t.Fatalf("after the migration: %+v %v", users, err)
	}
}

func TestLastAdmin(t *testing.T) {
	s := newStore(t)
	a, _ := s.CreateUser("admin", "h")
	v, _ := s.CreateUserRole("viewer", "h", RoleViewer)
	if err := s.SetUserRole(a, RoleViewer); !errors.Is(err, ErrLastAdmin) {
		t.Errorf("demote the last administrator: %v", err)
	}
	if err := s.DeleteUser(a); !errors.Is(err, ErrLastAdmin) {
		t.Errorf("delete the last administrator: %v", err)
	}
	if err := s.SetUserRole(a, RoleAdmin); err != nil {
		t.Errorf("the last administrator stays one: %v", err)
	}
	if err := s.DeleteUser(99); !errors.Is(err, ErrNotFound) {
		t.Errorf("delete a missing account: %v", err)
	}
	if err := s.SetUserRole(v, RoleAdmin); err != nil {
		t.Fatal(err)
	}
	// both administrators remove each other at the same time: one must stay
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i, id := range []int64{a, v} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if i == 0 {
				errs[i] = s.DeleteUser(id)
			} else {
				errs[i] = s.SetUserRole(id, RoleOperator)
			}
		}()
	}
	wg.Wait()
	users, _ := s.Users()
	admins := 0
	for _, u := range users {
		if u.Role == RoleAdmin {
			admins++
		}
	}
	if admins != 1 {
		t.Errorf("%d administrators left: %+v %v", admins, users, errs)
	}
}

// TestUserChangesEndSessions: a changed account has to sign in again, others stay signed in.
func TestUserChangesEndSessions(t *testing.T) {
	s := newStore(t)
	s.CreateUser("admin", "h")
	for name, change := range map[string]func(id int64) error{
		"role":     func(id int64) error { return s.SetUserRole(id, RoleOperator) },
		"password": func(id int64) error { return s.SetPassword(id, "", "h2", "") },
		"passkeys": s.DeletePasskeys,
		"delete":   s.DeleteUser,
	} {
		id, err := s.CreateUserRole("u-"+name, "h", RoleViewer)
		if err != nil {
			t.Fatal(err)
		}
		other, _ := s.CreateUserRole("o-"+name, "h", RoleViewer)
		for tok, uid := range map[string]int64{"a" + name: id, "b" + name: id, "c" + name: other} {
			if err := s.CreateSession(tok, uid, 0, time.Hour); err != nil {
				t.Fatal(err)
			}
		}
		if err := change(id); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		for _, tok := range []string{"a" + name, "b" + name} {
			if _, err := s.Session(tok, SessionLimits{}); !errors.Is(err, ErrNotFound) {
				t.Errorf("%s: session %s still valid (%v)", name, tok, err)
			}
		}
		if _, err := s.Session("c"+name, SessionLimits{}); err != nil {
			t.Errorf("%s ended the session of another account: %v", name, err)
		}
	}
}
