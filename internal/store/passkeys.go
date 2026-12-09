package store

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"time"
)

// Passkey is a WebAuthn credential of an account.
type Passkey struct {
	ID       int64  `json:"id"`
	UserID   int64  `json:"-"`
	Name     string `json:"name"`
	RPID     string `json:"rp_id"` // host name it was registered for; it only works there
	Created  int64  `json:"created"`
	LastUsed int64  `json:"last_used"`

	CredentialID []byte `json:"-"`
	// Data is the credential record of the WebAuthn library as JSON (public key, flags, transports,
	// sign counter). It holds no secret: the private key never leaves the authenticator.
	Data      []byte `json:"-"`
	SignCount uint32 `json:"-"` // the counter in Data, to detect concurrent use
}

const passkeyColumns = "id, user_id, name, rp_id, credential_id, data, sign_count, created, last_used"

func scanPasskey(row interface{ Scan(...any) error }) (Passkey, error) {
	var p Passkey
	err := row.Scan(&p.ID, &p.UserID, &p.Name, &p.RPID, &p.CredentialID, &p.Data, &p.SignCount, &p.Created, &p.LastUsed)
	if errors.Is(err, sql.ErrNoRows) {
		return p, ErrNotFound
	}
	return p, err
}

// PasskeyHandle returns the WebAuthn user handle of an account and creates it on first use. It is
// random instead of the user ID: several instances can run on one host name (different ports),
// and an authenticator replaces a passkey with the same host name and handle.
func (s *Store) PasskeyHandle(userID int64) ([]byte, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	if _, err := s.db.Exec("UPDATE users SET passkey_handle = ? WHERE id = ? AND passkey_handle IS NULL", b, userID); err != nil {
		return nil, err
	}
	var h []byte
	err := s.db.QueryRow("SELECT passkey_handle FROM users WHERE id = ?", userID).Scan(&h)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	return h, err
}

// AddPasskey stores a new passkey and returns it with ID and creation time.
func (s *Store) AddPasskey(p Passkey) (Passkey, error) {
	p.Created, p.LastUsed = time.Now().Unix(), 0
	res, err := s.db.Exec("INSERT INTO passkeys (user_id, name, rp_id, credential_id, data, sign_count, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
		p.UserID, p.Name, p.RPID, p.CredentialID, p.Data, p.SignCount, p.Created)
	if err != nil {
		return p, err
	}
	p.ID, err = res.LastInsertId()
	return p, err
}

// Passkeys lists the passkeys of an account in creation order.
func (s *Store) Passkeys(userID int64) ([]Passkey, error) {
	rows, err := s.db.Query("SELECT "+passkeyColumns+" FROM passkeys WHERE user_id = ? ORDER BY id", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Passkey{}
	for rows.Next() {
		p, err := scanPasskey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// HasPasskeys reports whether any account has a passkey for the host name rpID ("" = any host name).
func (s *Store) HasPasskeys(rpID string) (bool, error) {
	var has bool
	err := s.db.QueryRow("SELECT EXISTS (SELECT 1 FROM passkeys WHERE ? IN ('', rp_id))", rpID).Scan(&has)
	return has, err
}

// PasskeyByCredential finds a passkey by its credential ID.
func (s *Store) PasskeyByCredential(credentialID []byte) (Passkey, error) {
	return scanPasskey(s.db.QueryRow("SELECT "+passkeyColumns+" FROM passkeys WHERE credential_id = ?", credentialID))
}

// UsePasskey records a sign-in: the new credential record and sign counter. It returns ErrNotFound
// when the passkey was removed or used by another sign-in since p was read (the counter changed).
func (s *Store) UsePasskey(p Passkey, data []byte, signCount uint32) error {
	return affected(s.db.Exec("UPDATE passkeys SET data = ?, sign_count = ?, last_used = ? WHERE id = ? AND sign_count = ?",
		data, signCount, time.Now().Unix(), p.ID, p.SignCount))
}

// DeletePasskey removes a passkey of an account and ends the sessions started with it (a lost
// device must not stay signed in), except keepToken. It returns the removed passkey.
func (s *Store) DeletePasskey(userID, id int64, keepToken string) (Passkey, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return Passkey{}, err
	}
	defer tx.Rollback()
	p, err := scanPasskey(tx.QueryRow("SELECT "+passkeyColumns+" FROM passkeys WHERE id = ? AND user_id = ?", id, userID))
	if err != nil {
		return p, err
	}
	// Only for this passkey: the session may belong to another one that is removed later.
	if _, err := tx.Exec("UPDATE sessions SET passkey_id = NULL WHERE token_hash = ? AND passkey_id = ?", hashToken(keepToken), id); err != nil {
		return p, err
	}
	// sessions.passkey_id cascades
	if _, err := tx.Exec("DELETE FROM passkeys WHERE id = ?", id); err != nil {
		return p, err
	}
	return p, tx.Commit()
}
