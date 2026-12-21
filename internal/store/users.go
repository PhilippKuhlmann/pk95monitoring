package store

import (
	"database/sql"
	"errors"
	"time"
)

// Roles of an account.
const (
	RoleViewer   = "viewer"   // sees everything but settings, changes nothing
	RoleOperator = "operator" // day-to-day work: alerts, maintenance, dashboards
	RoleAdmin    = "admin"    // everything
)

// ErrLastAdmin is returned when a change would leave no administrator.
var ErrLastAdmin = errors.New("Das ist das letzte Administrator-Konto – mindestens eines muss bleiben.")

const userColumns = "id, username, password_hash, role, created_at, last_login, totp_secret"

func scanUser(row interface{ Scan(...any) error }) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Username, &u.Hash, &u.Role, &u.Created, &u.LastLogin, &u.TOTP)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

// Users lists the accounts by name.
func (s *Store) Users() ([]User, error) {
	rows, err := s.db.Query("SELECT " + userColumns + " FROM users ORDER BY username")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// NoteLogin stores the time of a sign-in.
func (s *Store) NoteLogin(userID int64) error {
	_, err := s.db.Exec("UPDATE users SET last_login = ? WHERE id = ?", time.Now().Unix(), userID)
	return err
}

// otherAdmin is true when the change of account ? (twice) leaves an administrator. It is part of
// the changing statement, so two changes at the same time cannot remove the last two.
const otherAdmin = "(role <> 'admin' OR EXISTS (SELECT 1 FROM users a WHERE a.role = 'admin' AND a.id <> ?))"

// SetUserRole changes the role of an account and ends its sessions. The last administrator keeps
// the role (ErrLastAdmin).
func (s *Store) SetUserRole(userID int64, role string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	err = affected(tx.Exec("UPDATE users SET role = ? WHERE id = ? AND (? = 'admin' OR "+otherAdmin+")", role, userID, role, userID))
	if err != nil {
		return s.lastAdmin(tx, userID, err)
	}
	if _, err := tx.Exec("DELETE FROM sessions WHERE user_id = ?", userID); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteUser removes an account with its sessions and passkeys, but never the last
// administrator (ErrLastAdmin).
func (s *Store) DeleteUser(userID int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := affected(tx.Exec("DELETE FROM users WHERE id = ? AND "+otherAdmin, userID, userID)); err != nil {
		return s.lastAdmin(tx, userID, err)
	}
	return tx.Commit()
}

// lastAdmin tells an account that exists (so it is the last administrator) from a missing one.
func (s *Store) lastAdmin(tx *sql.Tx, userID int64, err error) error {
	var n int
	if errors.Is(err, ErrNotFound) && tx.QueryRow("SELECT COUNT(*) FROM users WHERE id = ?", userID).Scan(&n) == nil && n > 0 {
		return ErrLastAdmin
	}
	return err
}

// DeletePasskeys removes all passkeys of an account and ends its sessions (a lost device).
func (s *Store) DeletePasskeys(userID int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, q := range []string{"DELETE FROM passkeys WHERE user_id = ?", "DELETE FROM sessions WHERE user_id = ?"} {
		if _, err := tx.Exec(q, userID); err != nil {
			return err
		}
	}
	return tx.Commit()
}
