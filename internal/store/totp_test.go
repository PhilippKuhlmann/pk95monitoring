package store

import (
	"errors"
	"testing"
	"time"
)

func TestTOTP(t *testing.T) {
	s := newStore(t)
	id, err := s.CreateUser("anna", "hash")
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := s.UseTOTPStep(id, 5); ok || err != nil {
		t.Fatalf("step without TOTP: %v %v", ok, err)
	}
	if err := s.SetRecoveryCodes(id, []string{"a"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("recovery codes without TOTP: %v", err)
	}
	if err := s.SetTOTP(id, "SECRET", 10, []string{"one", "two"}); err != nil {
		t.Fatal(err)
	}
	if u, _ := s.UserByID(id); u.TOTP != "SECRET" {
		t.Fatalf("secret %q", u.TOTP)
	}
	// the step that confirmed it and earlier ones are used up, a later one works once
	for _, c := range []struct {
		step int64
		ok   bool
	}{{10, false}, {9, false}, {11, true}, {11, false}, {13, true}, {12, false}} {
		if ok, err := s.UseTOTPStep(id, c.step); ok != c.ok || err != nil {
			t.Errorf("step %d: %v %v, want %v", c.step, ok, err, c.ok)
		}
	}
	if ok, _ := s.UseRecoveryCode(id, "one"); !ok {
		t.Error("recovery code refused")
	}
	if ok, _ := s.UseRecoveryCode(id, "one"); ok {
		t.Error("recovery code works twice")
	}
	if n, _ := s.RecoveryCodesLeft(id); n != 1 {
		t.Errorf("%d codes left, want 1", n)
	}
	if err := s.SetRecoveryCodes(id, []string{"x", "y", "z"}); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.UseRecoveryCode(id, "two"); ok {
		t.Error("an old recovery code works after new ones")
	}

	// turning it off keeps the sessions, a reset by an administrator ends them
	if err := s.CreateSession("tok", id, 0, time.Hour); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteTOTP(id, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Session("tok", SessionLimits{}); err != nil {
		t.Errorf("session ended: %v", err)
	}
	if u, _ := s.UserByID(id); u.TOTP != "" {
		t.Error("secret still there")
	}
	if n, _ := s.RecoveryCodesLeft(id); n != 0 {
		t.Errorf("%d recovery codes left", n)
	}
	if err := s.SetTOTP(id, "NEW", 0, nil); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.UseTOTPStep(id, 1); !ok {
		t.Error("the steps of the earlier secret still count")
	}
	if err := s.DeleteTOTP(id, true); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Session("tok", SessionLimits{}); !errors.Is(err, ErrNotFound) {
		t.Errorf("session still valid after a reset: %v", err)
	}
	if err := s.DeleteTOTP(999, false); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
}
