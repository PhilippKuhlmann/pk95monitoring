// Package store keeps the monitoring state in SQLite: configuration objects as JSON documents,
// users and sessions, the event log, metric time series with rollups, alerts, device statuses
// and the API and agent tokens.
package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

const dsnOptions = "_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)" +
	"&_pragma=synchronous(NORMAL)&_txlock=immediate"

var migrations = []string{
	`
CREATE TABLE settings (
	key   TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
CREATE TABLE objects (
	kind       TEXT    NOT NULL,
	id         TEXT    NOT NULL,
	data       TEXT    NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (kind, id)
);
CREATE TABLE users (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
	password_hash TEXT    NOT NULL,
	created_at    INTEGER NOT NULL
);
CREATE TABLE sessions (
	token_hash TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
);
CREATE TABLE events (
	id       INTEGER PRIMARY KEY AUTOINCREMENT,
	ts       INTEGER NOT NULL,
	severity TEXT    NOT NULL,
	source   TEXT    NOT NULL,
	title    TEXT    NOT NULL,
	body     TEXT    NOT NULL DEFAULT '',
	details  TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX events_ts ON events (ts);

CREATE TABLE series (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	device_id  TEXT    NOT NULL,
	name       TEXT    NOT NULL,
	instance   TEXT    NOT NULL DEFAULT '',
	unit       TEXT    NOT NULL DEFAULT '',
	check_key  TEXT    NOT NULL DEFAULT '',
	last_ts    INTEGER NOT NULL DEFAULT 0,
	last_value REAL    NOT NULL DEFAULT 0,
	UNIQUE (device_id, name, instance)
);
CREATE INDEX series_name ON series (name);
CREATE TABLE samples (
	series_id INTEGER NOT NULL,
	ts        INTEGER NOT NULL,
	value     REAL    NOT NULL,
	PRIMARY KEY (series_id, ts)
) WITHOUT ROWID;
CREATE TABLE rollups (
	series_id INTEGER NOT NULL,
	res       INTEGER NOT NULL,
	ts        INTEGER NOT NULL,
	min       REAL    NOT NULL,
	max       REAL    NOT NULL,
	avg       REAL    NOT NULL,
	cnt       INTEGER NOT NULL,
	PRIMARY KEY (series_id, res, ts)
) WITHOUT ROWID;
CREATE TABLE alerts (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	device_id   TEXT    NOT NULL,
	device_name TEXT    NOT NULL DEFAULT '',
	check_key   TEXT    NOT NULL,
	check_name  TEXT    NOT NULL DEFAULT '',
	severity    TEXT    NOT NULL,
	message     TEXT    NOT NULL DEFAULT '',
	started     INTEGER NOT NULL,
	ended       INTEGER NOT NULL DEFAULT 0,
	acked_by    TEXT    NOT NULL DEFAULT '',
	acked_at    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX alerts_ended ON alerts (ended);
CREATE INDEX alerts_device ON alerts (device_id, id);
CREATE TABLE statuses (
	device_id TEXT PRIMARY KEY,
	data      TEXT NOT NULL
);
CREATE TABLE api_tokens (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	name       TEXT    NOT NULL,
	token_hash TEXT    NOT NULL UNIQUE,
	prefix     TEXT    NOT NULL,
	created    INTEGER NOT NULL,
	last_used  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE agent_tokens (
	device_id  TEXT    PRIMARY KEY,
	token_hash TEXT    NOT NULL UNIQUE,
	created    INTEGER NOT NULL
);
`,
	// acknowledgement for a period and with a note
	`
ALTER TABLE alerts ADD COLUMN ack_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE alerts ADD COLUMN ack_note  TEXT    NOT NULL DEFAULT '';
`,
	// network checks get one series each (instance = check ID, see SeriesInstance); until now
	// two ping checks of a device shared ping.rtt and the history goes to the last writer
	`
UPDATE series SET instance = substr(check_key, 5) WHERE check_key LIKE 'net:%' AND instance = '';
`,
	// alerts whose notification waits for the notification delay (core: settings.general.notify_delay_min)
	`
ALTER TABLE alerts ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
`,
	// passkeys (WebAuthn); removing one ends the sessions started with it
	`
CREATE TABLE passkeys (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	name          TEXT    NOT NULL,
	rp_id         TEXT    NOT NULL,
	credential_id BLOB    NOT NULL UNIQUE,
	data          BLOB    NOT NULL,
	sign_count    INTEGER NOT NULL DEFAULT 0,
	created       INTEGER NOT NULL,
	last_used     INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE users    ADD COLUMN passkey_handle BLOB;
ALTER TABLE sessions ADD COLUMN passkey_id INTEGER REFERENCES passkeys (id) ON DELETE CASCADE;
`,
	// the metrics that raised an alert (JSON list of model.AlertMetric, '' = none)
	`
ALTER TABLE alerts ADD COLUMN metrics TEXT NOT NULL DEFAULT '';
`,
	// the error counters of the check as last reported or acknowledged (JSON object, '' = not known)
	`
ALTER TABLE alerts ADD COLUMN counters TEXT NOT NULL DEFAULT '';
`,
	// last use of a session (sign-out after inactivity)
	`
ALTER TABLE sessions ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
UPDATE sessions SET last_seen = created_at;
`,
	// roles; the account of an existing installation is an administrator
	`
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'viewer';
ALTER TABLE users ADD COLUMN last_login INTEGER NOT NULL DEFAULT 0;
UPDATE users SET role = 'admin';
`,
	// screens: dashboards on a TV, behind a secret link (boards: JSON list of dashboard IDs)
	`
CREATE TABLE screens (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	name       TEXT    NOT NULL,
	token_hash TEXT    NOT NULL UNIQUE,
	boards     TEXT    NOT NULL,
	seconds    INTEGER NOT NULL,
	theme      TEXT    NOT NULL,
	created    INTEGER NOT NULL,
	last_seen  INTEGER NOT NULL DEFAULT 0
);
`,
	// since when, until when and how an alert was critical: severity and message are the last ones.
	// Of the alerts until now only those that ended as critical are known.
	`
ALTER TABLE alerts ADD COLUMN crit_from    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE alerts ADD COLUMN crit_to      INTEGER NOT NULL DEFAULT 0;
ALTER TABLE alerts ADD COLUMN crit_message TEXT    NOT NULL DEFAULT '';
UPDATE alerts SET crit_from = started, crit_message = message WHERE severity = 'crit';
`,
	// two-factor sign-in with an authenticator app (TOTP): the secret (base32, '' = off), the last
	// time step used (a code works once) and the recovery codes (SHA-256, each works once)
	`
ALTER TABLE users ADD COLUMN totp_secret TEXT    NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN totp_last   INTEGER NOT NULL DEFAULT 0;
CREATE TABLE totp_recovery (
	user_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	code_hash TEXT    NOT NULL,
	PRIMARY KEY (user_id, code_hash)
);
`,
	// whether an alert was critical only by thresholds (reports count it as a note); of the alerts
	// until now the metrics of the last state tell
	`
ALTER TABLE alerts ADD COLUMN crit_threshold INTEGER NOT NULL DEFAULT 0;
UPDATE alerts SET crit_threshold = 1 WHERE crit_from > 0 AND metrics != '';
`,
	// what was notified about an alert (JSON model.AlertProgress, '' = not known)
	`
ALTER TABLE alerts ADD COLUMN progress TEXT NOT NULL DEFAULT '';
`,
	// anomalies: values far above what is usual (core/anomaly.go); ai_analyses: everything that was
	// asked of an AI through the add-on, with the exact texts, tokens and cost (core/ai.go)
	`
CREATE TABLE anomalies (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	device_id   TEXT    NOT NULL,
	device_name TEXT    NOT NULL,
	check_key   TEXT    NOT NULL,
	check_name  TEXT    NOT NULL,
	metric      TEXT    NOT NULL,
	instance    TEXT    NOT NULL,
	unit        TEXT    NOT NULL,
	kind        TEXT    NOT NULL,
	started     INTEGER NOT NULL,
	ended       INTEGER NOT NULL,
	value       REAL    NOT NULL,
	usual       REAL    NOT NULL,
	high        REAL    NOT NULL,
	created     INTEGER NOT NULL
);
CREATE INDEX anomalies_series ON anomalies (device_id, metric, instance, kind, ended);
CREATE INDEX anomalies_ended ON anomalies (ended);
CREATE TABLE ai_analyses (
	id             INTEGER PRIMARY KEY AUTOINCREMENT,
	anomaly_id     INTEGER NOT NULL,
	title          TEXT    NOT NULL,
	facts          TEXT    NOT NULL,
	created        INTEGER NOT NULL,
	started        INTEGER NOT NULL DEFAULT 0,
	finished       INTEGER NOT NULL DEFAULT 0,
	created_by     TEXT    NOT NULL,
	state          TEXT    NOT NULL,
	model          TEXT    NOT NULL,
	messages       TEXT    NOT NULL,
	names          TEXT    NOT NULL,
	max_tokens     INTEGER NOT NULL,
	estimate       REAL    NOT NULL,
	cost           REAL    NOT NULL,
	cost_estimated INTEGER NOT NULL DEFAULT 1,
	input          INTEGER NOT NULL DEFAULT 0,
	cached         INTEGER NOT NULL DEFAULT 0,
	output         INTEGER NOT NULL DEFAULT 0,
	reasoning      INTEGER NOT NULL DEFAULT 0,
	duration_ms    INTEGER NOT NULL DEFAULT 0,
	answer         TEXT    NOT NULL DEFAULT '',
	error          TEXT    NOT NULL DEFAULT '',
	request        TEXT    NOT NULL DEFAULT '',
	response       TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX ai_analyses_created ON ai_analyses (created);
CREATE INDEX ai_analyses_anomaly ON ai_analyses (anomaly_id);
`,
	// analyses of alerts
	`
ALTER TABLE ai_analyses ADD COLUMN alert_id INTEGER NOT NULL DEFAULT 0;
CREATE INDEX ai_analyses_alert ON ai_analyses (alert_id);
`,
}

// ErrNotFound is returned when an object does not exist.
var ErrNotFound = errors.New("nicht gefunden")

// Store wraps the database.
type Store struct {
	db   *sql.DB
	path string

	// wmu serializes writes to series, samples and rollups (SQLite has one writer anyway;
	// waiting here instead of in busy_timeout keeps large batches from failing).
	wmu    sync.Mutex
	series map[string]int64 // series IDs by seriesCacheKey, guarded by wmu
	// nseries is the number of series per device (loaded on first write), guarded by wmu.
	nseries map[string]int
	// capWarned: devices whose series cap was hit and logged, guarded by wmu.
	capWarned map[string]bool

	// rollMu serializes Rollup calls; rmu guards the rollup watermarks (see rollup.go).
	rollMu   sync.Mutex
	rmu      sync.Mutex
	roll     rollState // progress of the rollup, persisted in settings
	done     rollState // watermarks of completed rollups, used by Query
	inflight int64     // start of the range the running Rollup works on (0 = none)
}

// Open opens (and migrates) the database file.
func Open(path string) (*Store, error) {
	// The database holds password hashes, tokens and device secrets: readable by its owner
	// only, whatever the umask (SQLite creates the file and its -wal/-shm with 0644).
	if f, err := os.OpenFile(path, os.O_RDONLY|os.O_CREATE, 0o600); err == nil {
		f.Close()
	}
	for _, p := range []string{path, path + "-wal", path + "-shm"} {
		if fi, err := os.Stat(p); err == nil && fi.Mode().Perm()&0o077 != 0 {
			os.Chmod(p, 0o600)
		}
	}
	db, err := sql.Open("sqlite", "file:"+path+"?"+dsnOptions)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	s := &Store{db: db, path: path, series: map[string]int64{}, nseries: map[string]int{}, capWarned: map[string]bool{}}
	if err := s.migrate(path); err != nil {
		db.Close()
		return nil, err
	}
	if err := s.GetSetting(rollKey, &s.roll); err != nil {
		db.Close()
		return nil, err
	}
	s.done = s.roll
	if d := s.roll.Dirty; d != 0 {
		// Rollups from d on are incomplete (e.g. a crash during Rollup): Query reads raw data there.
		s.done.Five = min(s.done.Five, floorTo(d, Res5m))
		s.done.Hour = min(s.done.Hour, floorTo(d, Res1h))
	}
	return s, nil
}

// Close closes the database.
func (s *Store) Close() error { return s.db.Close() }

// backupPath is the copy of the database made before the last schema change.
func backupPath(path string) string { return path + ".bak" }

// backup writes a consistent copy of the database next to it (replacing the previous one).
func (s *Store) backup(path string) error {
	tmp := backupPath(path) + ".tmp"
	if err := s.CopyTo(context.Background(), tmp); err != nil {
		return err
	}
	return os.Rename(tmp, backupPath(path))
}

// CopyTo writes a consistent copy of the running database to path (replacing a file there).
func (s *Store) CopyTo(ctx context.Context, path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	// Created here with the permissions of the database: it holds the same secrets. VACUUM INTO
	// accepts an existing empty file.
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	f.Close()
	if _, err := s.db.ExecContext(ctx, "VACUUM INTO ?", path); err != nil {
		os.Remove(path)
		return err
	}
	return nil
}

// CopyRaw copies the files of the database as they are into dir, for one too damaged for CopyTo.
// Writers wait meanwhile, so the database and its write-ahead log belong together as far as the
// damage allows.
func (s *Store) CopyRaw(ctx context.Context, dir string) error {
	if tx, err := s.db.BeginTx(ctx, nil); err == nil { // immediate, see dsnOptions
		defer tx.Rollback()
	} else if ctx.Err() != nil {
		return ctx.Err()
	} else {
		log.Printf("store: raw copy without a lock: %v", err)
	}
	for _, p := range []string{s.path, s.path + "-wal"} {
		if err := copyFile(ctx, p, filepath.Join(dir, filepath.Base(p))); err != nil && (p == s.path || !errors.Is(err, os.ErrNotExist)) {
			return err
		}
	}
	return nil
}

// RawSize is the size of the files CopyRaw copies; it does not ask the database, which may be damaged.
func (s *Store) RawSize() (n int64) {
	for _, p := range []string{s.path, s.path + "-wal"} {
		if fi, err := os.Stat(p); err == nil {
			n += fi.Size()
		}
	}
	return n
}

func copyFile(ctx context.Context, from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	for err == nil {
		if err = ctx.Err(); err == nil {
			_, err = io.CopyN(out, in, 16<<20)
		}
	}
	if err == io.EOF {
		err = out.Sync()
	}
	return errors.Join(err, out.Close())
}

// Damaged reports whether err says that the database file itself is broken.
func Damaged(err error) bool {
	var se *sqlite.Error
	if !errors.As(err, &se) {
		return false
	}
	code := se.Code() & 0xff // without the extended part
	return code == sqlite3.SQLITE_CORRUPT || code == sqlite3.SQLITE_NOTADB
}

// Size is the size of the database in bytes, without its free pages.
func (s *Store) Size() (int64, error) {
	var n int64
	err := s.db.QueryRow("SELECT (page_count - freelist_count) * page_size FROM pragma_page_count, pragma_freelist_count, pragma_page_size").Scan(&n)
	return n, err
}

// SchemaVersion is the schema this server knows.
func SchemaVersion() int { return len(migrations) }

// Schema is the schema the database has: newer than SchemaVersion after a rollback of the server.
func (s *Store) Schema() (v int, err error) {
	err = s.db.QueryRow("PRAGMA user_version").Scan(&v)
	return v, err
}

// ErrNotRestorable is a database a server cannot run with; the text is for the user.
var ErrNotRestorable = errors.New("Die Sicherung passt nicht")

// PrepareRestore checks the database of a backup and brings it to the current schema, so the
// server cannot fail to start with it. Sign-ins and undelivered messages of that time are over.
func PrepareRestore(path string) error {
	db, err := sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		return err
	}
	var v int
	var check string
	err = errors.Join(db.QueryRow("PRAGMA user_version").Scan(&v), db.QueryRow("PRAGMA quick_check(1)").Scan(&check), db.Close())
	if err != nil {
		return err
	}
	switch {
	case check != "ok":
		return fmt.Errorf("database damaged: %s", check)
	case v < 1:
		return fmt.Errorf("%w: Sie enthält keine Daten von PK95 Monitoring.", ErrNotRestorable)
	case v > len(migrations):
		return fmt.Errorf("%w: Sie stammt von einer neueren Version. Bitte zuerst den Server aktualisieren.", ErrNotRestorable)
	}
	s, err := Open(path)
	if err != nil {
		return err
	}
	defer os.Remove(backupPath(path))
	var admins int
	err = s.db.QueryRow("SELECT COUNT(*) FROM users WHERE role = ?", RoleAdmin).Scan(&admins)
	if err == nil && admins == 0 {
		err = fmt.Errorf("%w: Sie enthält kein Konto eines Administrators.", ErrNotRestorable)
	}
	for _, q := range []string{"DELETE FROM sessions", "DELETE FROM objects WHERE kind = 'outbox'"} {
		if err == nil {
			_, err = s.db.Exec(q)
		}
	}
	return errors.Join(err, s.Close())
}

func (s *Store) migrate(path string) error {
	var v int
	if err := s.db.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	if v > len(migrations) {
		// An older server on a newer database, e.g. after a rollback to the previous image.
		// Migrations only add to the schema, so it can run; the backup has the state before.
		log.Printf("store: the database was changed by a newer server version (schema %d, known %d); state before that update: %s",
			v, len(migrations), backupPath(path))
	}
	if v > 0 && v < len(migrations) {
		// The rollback of the update helper restores only the image, not the data.
		if err := s.backup(path); err != nil {
			log.Printf("store: backup before the schema change failed: %v", err)
		}
	}
	for i := v; i < len(migrations); i++ {
		tx, err := s.db.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(migrations[i]); err != nil {
			tx.Rollback()
			return fmt.Errorf("migration %d: %w", i+1, err)
		}
		if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", i+1)); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

// ---- settings ----

// GetSetting decodes the JSON value of key into v. Missing keys leave v unchanged.
func (s *Store) GetSetting(key string, v any) error {
	var raw string
	err := s.db.QueryRow("SELECT value FROM settings WHERE key = ?", key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(raw), v)
}

// SetSetting stores v as JSON under key.
func (s *Store) SetSetting(key string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = s.db.Exec("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, string(b))
	return err
}

// ---- objects ----

// Put inserts or replaces an object.
func (s *Store) Put(kind, id string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	now := time.Now().UnixNano()
	_, err = s.db.Exec(`INSERT INTO objects (kind, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`, kind, id, string(b), now, now)
	return err
}

// Get loads one object.
func (s *Store) Get(kind, id string, v any) error {
	var raw string
	err := s.db.QueryRow("SELECT data FROM objects WHERE kind = ? AND id = ?", kind, id).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(raw), v)
}

// Delete removes one object.
func (s *Store) Delete(kind, id string) error {
	_, err := s.db.Exec("DELETE FROM objects WHERE kind = ? AND id = ?", kind, id)
	return err
}

// List loads all objects of a kind in creation order.
func List[T any](s *Store, kind string) ([]T, error) {
	rows, err := s.db.Query("SELECT data FROM objects WHERE kind = ? ORDER BY created_at, id", kind)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []T{}
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var v T
		if err := json.Unmarshal([]byte(raw), &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// ---- users and sessions ----

// User is an account of the web UI.
type User struct {
	ID        int64
	Username  string
	Hash      string
	Role      string // RoleViewer, RoleOperator, RoleAdmin
	Created   int64
	LastLogin int64
	TOTP      string // secret of the two-factor sign-in (base32), "" = not set up
}

// UserCount returns the number of accounts.
func (s *Store) UserCount() (int, error) {
	var n int
	err := s.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&n)
	return n, err
}

// CreateUser adds an administrator (the first account).
func (s *Store) CreateUser(username, hash string) (int64, error) {
	return s.CreateUserRole(username, hash, RoleAdmin)
}

// CreateUserRole adds an account.
func (s *Store) CreateUserRole(username, hash, role string) (int64, error) {
	res, err := s.db.Exec("INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)", username, hash, role, time.Now().Unix())
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// UserByName finds an account by name.
func (s *Store) UserByName(username string) (User, error) {
	return scanUser(s.db.QueryRow("SELECT "+userColumns+" FROM users WHERE username = ?", username))
}

// UserByID finds an account by id.
func (s *Store) UserByID(id int64) (User, error) {
	return scanUser(s.db.QueryRow("SELECT "+userColumns+" FROM users WHERE id = ?", id))
}

// SetPassword replaces the password hash and ends all other sessions of the user, both or nothing.
// oldHash is the hash the old password was checked against ("" = an administrator sets a new one):
// ErrNotFound when it is no longer valid – somebody who only knows the old password must not undo
// a change made at the same time.
func (s *Store) SetPassword(userID int64, oldHash, hash, keepToken string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := affected(tx.Exec("UPDATE users SET password_hash = ? WHERE id = ? AND (? = '' OR password_hash = ?)", hash, userID, oldHash, oldHash)); err != nil {
		return err
	}
	if _, err := tx.Exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", userID, hashToken(keepToken)); err != nil {
		return err
	}
	return tx.Commit()
}

func hashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

// CreateSession stores a new session token. passkeyID is the passkey used to sign in, 0 for a
// password; the session ends when that passkey is removed (and cannot start once it is gone).
func (s *Store) CreateSession(token string, userID, passkeyID int64, ttl time.Duration) error {
	now := time.Now()
	_, err := s.db.Exec("INSERT INTO sessions (token_hash, user_id, passkey_id, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)",
		hashToken(token), userID, sql.NullInt64{Int64: passkeyID, Valid: passkeyID != 0}, now.Unix(), now.Add(ttl).Unix(), now.Unix())
	return err
}

// CreatePasswordSession stores a session for a user whose password was checked against u.Hash.
// ErrNotFound: the password was changed since – checking it (and waiting for the second factor)
// takes a while, and the change must end this sign-in like all others.
func (s *Store) CreatePasswordSession(token string, u User, ttl time.Duration) error {
	now := time.Now()
	return affected(s.db.Exec(`INSERT INTO sessions (token_hash, user_id, passkey_id, created_at, expires_at, last_seen)
		SELECT ?, id, NULL, ?, ?, ? FROM users WHERE id = ? AND password_hash = ?`,
		hashToken(token), now.Unix(), now.Add(ttl).Unix(), now.Unix(), u.ID, u.Hash))
}

// SessionLimits end a session after Idle without use and at the latest Max after sign-in
// (0: no limit of that kind).
type SessionLimits struct{ Idle, Max time.Duration }

// valid is the condition (with its arguments) of a session that has not ended at now.
func (lim SessionLimits) valid(now int64) (string, []any) {
	q, args := "expires_at > ?", []any{now}
	if lim.Max > 0 {
		q += " AND created_at > ?"
		args = append(args, now-int64(lim.Max.Seconds()))
	}
	if lim.Idle > 0 {
		q += " AND last_seen > ?"
		args = append(args, now-int64(lim.Idle.Seconds()))
	}
	return q, args
}

// Session is a valid session: its user and how long it still lasts.
type Session struct {
	User User
	Left int64 // seconds until it ends unless it is used
	Max  bool  // Left is bound by the maximum duration: using the session does not renew it
}

// Session returns a valid session.
func (s *Store) Session(token string, lim SessionLimits) (Session, error) {
	now := time.Now().Unix()
	q, args := lim.valid(now)
	var id, created, end, seen int64
	err := s.db.QueryRow("SELECT user_id, created_at, expires_at, last_seen FROM sessions WHERE token_hash = ? AND "+q,
		append([]any{hashToken(token)}, args...)...).Scan(&id, &created, &end, &seen)
	if errors.Is(err, sql.ErrNoRows) {
		return Session{}, ErrNotFound
	}
	if err != nil {
		return Session{}, err
	}
	u, err := s.UserByID(id)
	if err != nil {
		return Session{}, err
	}
	if lim.Max > 0 {
		end = min(end, created+int64(lim.Max.Seconds()))
	}
	ss := Session{User: u, Left: end - now, Max: true}
	if idle := seen + int64(lim.Idle.Seconds()) - now; lim.Idle > 0 && idle < ss.Left {
		ss.Left, ss.Max = idle, false
	}
	return ss, nil
}

// TouchSession notes that a session was used (a write at most every 15 seconds). One that has
// ended under lim is not renewed: it must never come back.
func (s *Store) TouchSession(token string, lim SessionLimits) error {
	now := time.Now().Unix()
	q, args := lim.valid(now)
	_, err := s.db.Exec("UPDATE sessions SET last_seen = ? WHERE token_hash = ? AND last_seen < ? AND "+q,
		append([]any{now, hashToken(token), now - 15}, args...)...)
	return err
}

// DeleteSession ends a session.
func (s *Store) DeleteSession(token string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE token_hash = ?", hashToken(token))
	return err
}

// PruneSessions removes the sessions that have ended under lim.
func (s *Store) PruneSessions(lim SessionLimits) error {
	q, args := lim.valid(time.Now().Unix())
	_, err := s.db.Exec("DELETE FROM sessions WHERE NOT ("+q+")", args...)
	return err
}

// ---- events ----

// Event is an entry of the event log.
type Event struct {
	ID       int64           `json:"id"`
	TS       int64           `json:"ts"`
	Severity string          `json:"severity"` // info, warning, critical
	Source   string          `json:"source"`
	Title    string          `json:"title"`
	Body     string          `json:"body"`
	Details  json.RawMessage `json:"details,omitempty"`
}

// AddEvent appends to the event log.
func (s *Store) AddEvent(e Event) (Event, error) {
	if e.TS == 0 {
		e.TS = time.Now().Unix()
	}
	res, err := s.db.Exec("INSERT INTO events (ts, severity, source, title, body, details) VALUES (?, ?, ?, ?, ?, ?)", e.TS, e.Severity, e.Source, e.Title, e.Body, string(e.Details))
	if err != nil {
		return e, err
	}
	e.ID, _ = res.LastInsertId()
	return e, nil
}

// Events lists the newest events, optionally only from a minimum severity, before an id (paging).
// limit <= 0 means 100.
func (s *Store) Events(ctx context.Context, minSeverity string, before int64, limit int) ([]Event, error) {
	if limit <= 0 {
		limit = 100
	}
	where, args := eventWhere(minSeverity), []any{}
	if before > 0 {
		where += " AND id < ?"
		args = append(args, before)
	}
	return s.queryEvents(ctx, where+" ORDER BY id DESC LIMIT ?", append(args, limit)...)
}

// EventsPage returns one page of the events from a minimum severity, newest first.
func (s *Store) EventsPage(ctx context.Context, minSeverity string, at PageAt) ([]Event, Page, error) {
	where := eventWhere(minSeverity)
	p, err := s.findPage(ctx, "events", "ts", where, nil, at)
	if err != nil {
		return nil, p, err
	}
	list, err := s.queryEvents(ctx, where+" ORDER BY id DESC LIMIT ? OFFSET ?", p.Size, p.offset())
	return list, p, err
}

func eventWhere(minSeverity string) string {
	switch minSeverity {
	case "warning":
		return "WHERE severity IN ('warning','critical')"
	case "critical":
		return "WHERE severity = 'critical'"
	}
	return "WHERE 1=1"
}

func (s *Store) queryEvents(ctx context.Context, q string, args ...any) ([]Event, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id, ts, severity, source, title, body, details FROM events "+q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Event{}
	for rows.Next() {
		var e Event
		var details string
		if err := rows.Scan(&e.ID, &e.TS, &e.Severity, &e.Source, &e.Title, &e.Body, &details); err != nil {
			return nil, err
		}
		if details != "" {
			e.Details = json.RawMessage(details)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// PageAt selects a page of a list that is sorted newest first.
type PageAt struct {
	Page   int   // from 1; beyond the end means the last page
	Before int64 // > 0: instead the page with the newest entry from before this time (unix seconds)
	Size   int   // entries per page
}

// Page is the page that was found.
type Page struct {
	Page, Pages int // from 1; an empty list has one page
	Size, Total int
}

func (p Page) offset() int { return (p.Page - 1) * p.Size }

// findPage counts the entries of table that match where and finds the page. tsCol is the column
// with the time of an entry; the order is that of the ids.
func (s *Store) findPage(ctx context.Context, table, tsCol, where string, args []any, at PageAt) (Page, error) {
	p := Page{Page: at.Page, Size: max(at.Size, 1)}
	if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table+" "+where, args...).Scan(&p.Total); err != nil {
		return p, err
	}
	if at.Before > 0 {
		var newer int
		q := "SELECT COUNT(*) FROM " + table + " " + where +
			" AND id > (SELECT COALESCE(MAX(id), 0) FROM " + table + " " + where + " AND " + tsCol + " < ?)"
		all := append(append(append([]any{}, args...), args...), at.Before)
		if err := s.db.QueryRowContext(ctx, q, all...).Scan(&newer); err != nil {
			return p, err
		}
		p.Page = newer/p.Size + 1
	}
	p.Pages = max((p.Total+p.Size-1)/p.Size, 1)
	p.Page = min(max(p.Page, 1), p.Pages)
	return p, nil
}

// PruneEvents keeps the event log at the given age.
func (s *Store) PruneEvents(maxAge time.Duration) error {
	_, err := s.db.Exec("DELETE FROM events WHERE ts < ?", time.Now().Add(-maxAge).Unix())
	return err
}
