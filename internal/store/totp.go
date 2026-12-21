package store

import (
	"database/sql"
	"errors"
)

// Two-factor sign-in with an authenticator app (TOTP, see internal/api/totp.go): the secret of an
// account, the last time step whose code was used, and recovery codes that each work once.

// SetTOTP turns the two-factor sign-in of an account on: the secret, the time step of the code that
// confirmed it (that code cannot sign in again) and the recovery codes, which replace earlier ones.
func (s *Store) SetTOTP(userID int64, secret string, step int64, codes []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := affected(tx.Exec("UPDATE users SET totp_secret = ?, totp_last = ? WHERE id = ?", secret, step, userID)); err != nil {
		return err
	}
	if err := replaceRecovery(tx, userID, codes); err != nil {
		return err
	}
	return tx.Commit()
}

// SetRecoveryCodes replaces the recovery codes of an account with the two-factor sign-in
// (ErrNotFound without it).
func (s *Store) SetRecoveryCodes(userID int64, codes []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var n int
	if err := tx.QueryRow("SELECT COUNT(*) FROM users WHERE id = ? AND totp_secret <> ''", userID).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	if err := replaceRecovery(tx, userID, codes); err != nil {
		return err
	}
	return tx.Commit()
}

func replaceRecovery(tx *sql.Tx, userID int64, codes []string) error {
	if _, err := tx.Exec("DELETE FROM totp_recovery WHERE user_id = ?", userID); err != nil {
		return err
	}
	for _, c := range codes {
		if _, err := tx.Exec("INSERT OR IGNORE INTO totp_recovery (user_id, code_hash) VALUES (?, ?)", userID, hashToken(c)); err != nil {
			return err
		}
	}
	return nil
}

// DeleteTOTP turns the two-factor sign-in of an account off and removes its recovery codes.
// endSessions also ends all sessions of the account (an administrator resets it for a lost phone).
func (s *Store) DeleteTOTP(userID int64, endSessions bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := affected(tx.Exec("UPDATE users SET totp_secret = '', totp_last = 0 WHERE id = ?", userID)); err != nil {
		return err
	}
	q := []string{"DELETE FROM totp_recovery WHERE user_id = ?"}
	if endSessions {
		q = append(q, "DELETE FROM sessions WHERE user_id = ?")
	}
	for _, q := range q {
		if _, err := tx.Exec(q, userID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// UseTOTPStep notes that the code of time step was used. False when the code of this or a later
// step was used before (a code works once, even within its 30 seconds) or the sign-in is off.
func (s *Store) UseTOTPStep(userID, step int64) (bool, error) {
	err := affected(s.db.Exec("UPDATE users SET totp_last = ? WHERE id = ? AND totp_last < ? AND totp_secret <> ''", step, userID, step))
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

// UseRecoveryCode removes a recovery code of an account; false when it has no such code.
func (s *Store) UseRecoveryCode(userID int64, code string) (bool, error) {
	err := affected(s.db.Exec("DELETE FROM totp_recovery WHERE user_id = ? AND code_hash = ?", userID, hashToken(code)))
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

// RecoveryCodesLeft counts the unused recovery codes of an account.
func (s *Store) RecoveryCodesLeft(userID int64) (int, error) {
	var n int
	err := s.db.QueryRow("SELECT COUNT(*) FROM totp_recovery WHERE user_id = ?", userID).Scan(&n)
	return n, err
}
