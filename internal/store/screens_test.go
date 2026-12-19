package store

import (
	"errors"
	"regexp"
	"slices"
	"testing"
)

func TestScreens(t *testing.T) {
	s := newStore(t)
	tok, sc, err := s.CreateScreen(Screen{Name: "Büro", Boards: []string{"b", "a"}, Seconds: 30, Theme: "dark"})
	if err != nil || !regexp.MustCompile(`^[a-kmnp-z2-9]{24}$`).MatchString(tok) {
		t.Fatalf("token %q %v", tok, err)
	}
	if n := count(t, s, "SELECT COUNT(*) FROM screens WHERE token_hash = ?", tok); n != 0 {
		t.Error("the secret is stored in plain text")
	}
	got, err := s.CheckScreen(tok)
	if err != nil || got.ID != sc.ID || !slices.Equal(got.Boards, []string{"b", "a"}) {
		t.Fatalf("check: %+v %v", got, err)
	}
	if got, _ = s.Screen(sc.ID); got.LastSeen == 0 {
		t.Error("use not noted")
	}
	sc.Name = "Flur"
	if err := s.SaveScreen(sc); err != nil {
		t.Fatal(err)
	}
	if got, err := s.CheckScreen(tok); err != nil || got.Name != "Flur" {
		t.Errorf("a change must keep the link: %+v %v", got, err)
	}
	tok2, err := s.RotateScreen(sc.ID)
	if err != nil || tok2 == tok {
		t.Fatalf("rotate: %v", err)
	}
	if _, err := s.CheckScreen(tok); !errors.Is(err, ErrNotFound) {
		t.Errorf("old link after a new one: %v", err)
	}
	if err := s.DeleteScreen(sc.ID); err != nil {
		t.Fatal(err)
	}
	for _, x := range []string{tok2, ""} {
		if _, err := s.CheckScreen(x); !errors.Is(err, ErrNotFound) {
			t.Errorf("link %q after deleting: %v", x, err)
		}
	}
	if _, err := s.RotateScreen(sc.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("rotate a missing screen: %v", err)
	}
}
