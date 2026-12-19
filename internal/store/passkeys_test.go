package store

import (
	"bytes"
	"errors"
	"testing"
	"time"
)

func TestPasskeys(t *testing.T) {
	s := newStore(t)
	alice, _ := s.CreateUser("alice", "h")
	bob, _ := s.CreateUser("bob", "h")

	h1, err := s.PasskeyHandle(alice)
	if err != nil || len(h1) != 32 {
		t.Fatalf("handle %x %v", h1, err)
	}
	if again, _ := s.PasskeyHandle(alice); !bytes.Equal(h1, again) {
		t.Error("handle changed")
	}
	if other, _ := s.PasskeyHandle(bob); bytes.Equal(h1, other) {
		t.Error("two accounts share a handle")
	}
	if _, err := s.PasskeyHandle(999); !errors.Is(err, ErrNotFound) {
		t.Errorf("handle of an unknown account: %v", err)
	}

	if has, err := s.HasPasskeys(""); has || err != nil {
		t.Errorf("HasPasskeys on an empty table: %v %v", has, err)
	}
	p, err := s.AddPasskey(Passkey{UserID: alice, Name: "Laptop", RPID: "mon.example", CredentialID: []byte{1, 2}, Data: []byte("{}"), SignCount: 4})
	if err != nil || p.ID == 0 || p.Created == 0 {
		t.Fatalf("%+v %v", p, err)
	}
	if _, err := s.AddPasskey(Passkey{UserID: bob, Name: "Kopie", RPID: "mon.example", CredentialID: []byte{1, 2}, Data: []byte("{}")}); err == nil {
		t.Error("the same credential was stored twice")
	}
	for rp, want := range map[string]bool{"": true, "mon.example": true, "other.example": false} {
		if has, _ := s.HasPasskeys(rp); has != want {
			t.Errorf("HasPasskeys(%q) = %v", rp, has)
		}
	}
	if list, _ := s.Passkeys(bob); len(list) != 0 {
		t.Errorf("bob sees %+v", list)
	}

	// The counter guards against two sign-ins that read the same state.
	if err := s.UsePasskey(p, []byte(`{"n":5}`), 5); err != nil {
		t.Fatal(err)
	}
	if err := s.UsePasskey(p, []byte(`{"n":5}`), 5); !errors.Is(err, ErrNotFound) {
		t.Errorf("stale use: %v", err)
	}
	got, err := s.PasskeyByCredential([]byte{1, 2})
	if err != nil || got.SignCount != 5 || string(got.Data) != `{"n":5}` || got.LastUsed == 0 || got.UserID != alice {
		t.Errorf("%+v %v", got, err)
	}

	// Removing it ends the sessions started with it, except the caller's own.
	for tok, pk := range map[string]int64{"current": p.ID, "lost": p.ID, "password": 0} {
		if err := s.CreateSession(tok, alice, pk, time.Hour); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.DeletePasskey(bob, p.ID, "x"); !errors.Is(err, ErrNotFound) {
		t.Errorf("bob removed the passkey of alice: %v", err)
	}
	if old, err := s.DeletePasskey(alice, p.ID, "current"); err != nil || old.Name != "Laptop" {
		t.Fatalf("%+v %v", old, err)
	}
	for tok, want := range map[string]bool{"current": true, "lost": false, "password": true} {
		if _, err := s.Session(tok, SessionLimits{}); (err == nil) != want {
			t.Errorf("session %s: %v", tok, err)
		}
	}
	if _, err := s.PasskeyByCredential([]byte{1, 2}); !errors.Is(err, ErrNotFound) {
		t.Errorf("removed passkey found: %v", err)
	}
	if err := s.CreateSession("late", alice, p.ID, time.Hour); err == nil {
		t.Error("session with a removed passkey")
	}
}
