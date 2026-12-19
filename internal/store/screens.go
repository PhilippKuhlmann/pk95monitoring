package store

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"time"
)

// Screen shows dashboards on a TV without an account: whoever has its link sees them.
type Screen struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Boards   []string `json:"boards"`  // IDs of the dashboards, in the order shown
	Seconds  int      `json:"seconds"` // until the next dashboard
	Theme    string   `json:"theme"`   // dark, light
	Created  int64    `json:"created"`
	LastSeen int64    `json:"last_seen"`
}

const screenColumns = "id, name, boards, seconds, theme, created, last_seen"

func scanScreen(row interface{ Scan(...any) error }) (Screen, error) {
	var (
		s      Screen
		boards string
	)
	err := row.Scan(&s.ID, &s.Name, &boards, &s.Seconds, &s.Theme, &s.Created, &s.LastSeen)
	if errors.Is(err, sql.ErrNoRows) {
		return Screen{}, ErrNotFound
	}
	if err == nil {
		err = json.Unmarshal([]byte(boards), &s.Boards)
	}
	return s, err
}

// newScreenToken returns 24 characters (120 bits) that can be typed with a remote control:
// lower case and digits, without those that look alike.
func newScreenToken() (string, error) {
	const abc = "abcdefghijkmnpqrstuvwxyz23456789" // 32, so every character is equally likely
	out := make([]byte, 24)
	if _, err := rand.Read(out); err != nil {
		return "", err
	}
	for i, x := range out {
		out[i] = abc[int(x)%len(abc)]
	}
	return string(out), nil
}

// CreateScreen stores a screen and returns the secret of its link; only its hash is kept.
func (s *Store) CreateScreen(sc Screen) (string, Screen, error) {
	tok, err := newScreenToken()
	if err != nil {
		return "", sc, err
	}
	boards, err := json.Marshal(sc.Boards)
	if err != nil {
		return "", sc, err
	}
	sc.Created, sc.LastSeen = time.Now().Unix(), 0
	res, err := s.db.Exec("INSERT INTO screens (name, token_hash, boards, seconds, theme, created) VALUES (?, ?, ?, ?, ?, ?)",
		sc.Name, hashToken(tok), string(boards), sc.Seconds, sc.Theme, sc.Created)
	if err != nil {
		return "", sc, err
	}
	sc.ID, err = res.LastInsertId()
	return tok, sc, err
}

// SaveScreen changes name, dashboards, time and theme; the link stays.
func (s *Store) SaveScreen(sc Screen) error {
	boards, err := json.Marshal(sc.Boards)
	if err != nil {
		return err
	}
	return affected(s.db.Exec("UPDATE screens SET name = ?, boards = ?, seconds = ?, theme = ? WHERE id = ?",
		sc.Name, string(boards), sc.Seconds, sc.Theme, sc.ID))
}

// RotateScreen gives a screen a new link; the old one stops working.
func (s *Store) RotateScreen(id int64) (string, error) {
	tok, err := newScreenToken()
	if err != nil {
		return "", err
	}
	return tok, affected(s.db.Exec("UPDATE screens SET token_hash = ?, last_seen = 0 WHERE id = ?", hashToken(tok), id))
}

// DeleteScreen removes a screen; its link stops working.
func (s *Store) DeleteScreen(id int64) error {
	return affected(s.db.Exec("DELETE FROM screens WHERE id = ?", id))
}

// Screens lists the screens by name.
func (s *Store) Screens() ([]Screen, error) {
	rows, err := s.db.Query("SELECT " + screenColumns + " FROM screens ORDER BY name COLLATE NOCASE, id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Screen{}
	for rows.Next() {
		sc, err := scanScreen(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, sc)
	}
	return out, rows.Err()
}

// Screen finds a screen by its ID.
func (s *Store) Screen(id int64) (Screen, error) {
	return scanScreen(s.db.QueryRow("SELECT "+screenColumns+" FROM screens WHERE id = ?", id))
}

// CheckScreen finds a screen by the secret of its link (ErrNotFound when unknown) and notes its
// use (at most once per minute).
func (s *Store) CheckScreen(token string) (Screen, error) {
	sc, err := scanScreen(s.db.QueryRow("SELECT "+screenColumns+" FROM screens WHERE token_hash = ?", hashToken(token)))
	if err != nil {
		return sc, err
	}
	// bookkeeping: a busy database must not turn the screen away
	if now := time.Now().Unix(); now-sc.LastSeen >= 60 {
		_, _ = s.db.Exec("UPDATE screens SET last_seen = ? WHERE id = ?", now, sc.ID)
	}
	return sc, nil
}
