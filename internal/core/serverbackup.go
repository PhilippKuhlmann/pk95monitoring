package core

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/store"
)

// Backups of the server itself (Einstellungen → Sicherung): every day at the planned time, on
// request, and before a restore. See internal/backup for the files.

const (
	keyServerBackup    = "server_backup"
	keyServerBackupRun = "server_backup_run"
	backupRetry        = time.Hour // after a failed planned backup
	maxBackupKeep      = 90
	keepBeforeRestore  = 3 // backups made before a restore
)

// ErrBackupBusy: a backup or restore is running.
var ErrBackupBusy = errors.New("Es läuft bereits eine Sicherung oder Wiederherstellung.")

// ErrStateNotSaved: a restore was refused because the state before could not be kept.
var ErrStateNotSaved = errors.New("Der jetzige Stand ließ sich nicht sichern, deshalb wurde nichts wiederhergestellt")

// ServerBackupPlan says when the server backs itself up (local time).
type ServerBackupPlan struct {
	Enabled bool   `json:"enabled"`
	Time    string `json:"time"` // "03:00"
	Keep    int    `json:"keep"` // planned backups kept
}

// serverBackupRun is what happened last.
type serverBackupRun struct {
	Planned int64  `json:"planned"` // last successful planned backup
	Tried   int64  `json:"tried"`   // last attempt of a planned backup
	OK      int64  `json:"ok"`      // last successful backup of any kind
	Error   string `json:"error,omitempty"`
	Warned  int64  `json:"warned,omitempty"` // planned time a warning was sent for
	Newer   int    `json:"newer,omitempty"`  // schema newer than this server that was told
}

// ServerBackupInfo is what the settings page shows.
type ServerBackupInfo struct {
	ServerBackupPlan
	Next    int64         `json:"next,omitempty"`
	Last    int64         `json:"last,omitempty"` // last successful backup
	Error   string        `json:"error,omitempty"`
	Running bool          `json:"running"`
	Files   []backup.File `json:"files"`
}

type serverBackupState struct {
	busy sync.Mutex // held while a backup or restore runs

	mu     sync.Mutex // guards the rest
	loaded bool
	run    serverBackupRun // also in memory: the database may be what fails
	active bool
}

func (c *Core) serverBackupPlan() ServerBackupPlan {
	p := ServerBackupPlan{Enabled: true, Time: "03:00", Keep: 7}
	if err := c.St.GetSetting(keyServerBackup, &p); err != nil {
		log.Printf("backup plan: %v", err)
	}
	return p
}

func (c *Core) serverBackupRun() serverBackupRun {
	b := &c.bak
	b.mu.Lock()
	defer b.mu.Unlock()
	if !b.loaded {
		if err := c.St.GetSetting(keyServerBackupRun, &b.run); err != nil {
			log.Printf("backup run: %v", err)
			return b.run
		}
		b.loaded = true
	}
	return b.run
}

func (c *Core) editServerBackupRun(edit func(r *serverBackupRun)) {
	c.serverBackupRun() // loads it
	b := &c.bak
	b.mu.Lock()
	defer b.mu.Unlock()
	edit(&b.run)
	if err := c.St.SetSetting(keyServerBackupRun, b.run); err != nil {
		log.Printf("save backup run: %v", err)
	}
}

// lockBackup reserves backup and restore; false when one is running.
func (c *Core) lockBackup() bool {
	if !c.bak.busy.TryLock() {
		return false
	}
	c.setBackupActive(true)
	return true
}

func (c *Core) unlockBackup() {
	c.setBackupActive(false)
	c.bak.busy.Unlock()
}

func (c *Core) setBackupActive(on bool) {
	c.bak.mu.Lock()
	c.bak.active = on
	c.bak.mu.Unlock()
}

// lastPlanned is the newest planned time up to now, nextPlanned the one after it.
func (p ServerBackupPlan) lastPlanned(now time.Time) time.Time {
	h, m, _ := parseClock(p.Time)
	t := time.Date(now.Year(), now.Month(), now.Day(), h, m, 0, 0, now.Location())
	if t.After(now) {
		t = time.Date(now.Year(), now.Month(), now.Day()-1, h, m, 0, 0, now.Location())
	}
	return t
}

func (p ServerBackupPlan) nextPlanned(now time.Time) time.Time {
	l := p.lastPlanned(now)
	return time.Date(l.Year(), l.Month(), l.Day()+1, l.Hour(), l.Minute(), 0, 0, now.Location())
}

// ServerBackup returns plan, state and files.
func (c *Core) ServerBackup() (ServerBackupInfo, error) {
	r := c.serverBackupRun()
	info := ServerBackupInfo{ServerBackupPlan: c.serverBackupPlan(), Last: r.OK, Error: r.Error}
	if info.Enabled {
		info.Next = info.nextPlanned(c.Now().Local()).Unix()
	}
	c.bak.mu.Lock()
	info.Running = c.bak.active
	c.bak.mu.Unlock()
	var err error
	info.Files, err = backup.List(c.Opt.DataDir)
	return info, err
}

// SetServerBackup checks and stores the plan; field errors are keyed like the form.
func (c *Core) SetServerBackup(p ServerBackupPlan) (map[string]string, error) {
	errs := map[string]string{}
	if h, m, ok := parseClock(strings.TrimSpace(p.Time)); ok {
		p.Time = fmt.Sprintf("%02d:%02d", h, m)
	} else {
		errs["time"] = "Uhrzeit im Format HH:MM angeben."
	}
	if p.Keep < 1 || p.Keep > maxBackupKeep {
		errs["keep"] = fmt.Sprintf("1 bis %d.", maxBackupKeep)
	}
	if len(errs) > 0 {
		return errs, nil
	}
	return nil, c.St.SetSetting(keyServerBackup, p)
}

// serverBackupDue reports whether the planned backup has to run now. A time missed while the
// server was off is made up for.
func (c *Core) serverBackupDue() bool {
	if c.Opt.Public || c.Opt.DataDir == "" {
		return false
	}
	p := c.serverBackupPlan()
	if !p.Enabled {
		return false
	}
	now, r := c.Now().Local(), c.serverBackupRun()
	// times in the future: the clock was set back
	if r.Planned >= p.lastPlanned(now).Unix() && r.Planned <= now.Unix()+60 {
		return false
	}
	if since := now.Unix() - r.Tried; since >= 0 && since < int64(backupRetry.Seconds()) {
		return false
	}
	n, err := c.St.UserCount()
	return err != nil || n > 0 // nothing worth it before the setup
}

// serverBackupTick starts the planned backup in the background.
func (c *Core) serverBackupTick(ctx context.Context) {
	if !c.serverBackupDue() || !c.lockBackup() {
		return
	}
	c.running.Add(1)
	go func() {
		defer c.running.Done()
		defer c.unlockBackup()
		c.plannedBackup(ctx)
	}()
}

func (c *Core) plannedBackup(ctx context.Context) {
	p, now := c.serverBackupPlan(), c.Now().Local()
	due := p.lastPlanned(now).Unix()
	f, err := c.createBackup(ctx, backup.KindAuto)
	if ctx.Err() != nil {
		return // the server stops; the next start tries again
	}
	if err == nil {
		log.Printf("backup %s written (%d bytes)", f.Name, f.Size)
		if err := backup.Prune(c.Opt.DataDir, backup.KindAuto, p.Keep, f.Name, c.Now()); err != nil {
			log.Printf("backup: delete old ones: %v", err)
		}
		failed := false
		c.editServerBackupRun(func(r *serverBackupRun) {
			failed = r.Warned != 0
			r.Planned, r.Tried, r.Warned = now.Unix(), now.Unix(), 0
		})
		if failed {
			c.event("info", "PK95 Monitoring", "Sicherung des Monitorings funktioniert wieder", "", nil, true, "warning")
		}
		return
	}
	warn := false
	c.editServerBackupRun(func(r *serverBackupRun) {
		warn = r.Warned != due // once per planned time
		r.Tried, r.Error, r.Warned = now.Unix(), err.Error(), due
	})
	if warn {
		c.Event("warning", "PK95 Monitoring", "Sicherung des Monitorings fehlgeschlagen",
			fmt.Sprintf("%v Der Server versucht es stündlich wieder.", err), nil, true)
	}
}

// createBackup writes one backup (busy held).
func (c *Core) createBackup(ctx context.Context, kind string) (backup.File, error) {
	f, err := backup.Create(ctx, c.St, c.Opt.DataDir, kind, backup.Manifest{Version: c.Opt.Version, Instance: c.InstanceName()}, c.Now())
	if err != nil {
		return f, err
	}
	newer, tell := 0, false
	if v, err := c.St.Schema(); err == nil && v > store.SchemaVersion() {
		newer = v
	}
	c.editServerBackupRun(func(r *serverBackupRun) {
		tell = newer != 0 && r.Newer != newer // once per rollback, not every day
		r.OK, r.Error, r.Newer = c.Now().Unix(), "", newer
	})
	if tell {
		c.Event("warning", "PK95 Monitoring", "Sicherungen brauchen eine neuere Version",
			"Die Datenbank wurde schon von einer neueren Version des Servers geändert. Die Sicherungen sind vollständig, wiederherstellen kann sie aber nur diese neuere Version.", nil, true)
	}
	return f, nil
}

// BackupNow writes a backup on request; it stays until it is deleted.
func (c *Core) BackupNow(ctx context.Context) (backup.File, error) {
	if !c.lockBackup() {
		return backup.File{}, ErrBackupBusy
	}
	defer c.unlockBackup()
	return c.createBackup(ctx, backup.KindManual)
}

// RestoreBackup checks the backup in r and prepares it for the next start, which the caller has
// to bring about. The current state is backed up first. by is who asked for it, for the event.
func (c *Core) RestoreBackup(ctx context.Context, r io.Reader, password string, cert bool, by string) error {
	if !c.lockBackup() {
		return ErrBackupBusy
	}
	defer c.unlockBackup()
	s, err := backup.Stage(ctx, c.Opt.DataDir, r, password, cert)
	if err != nil {
		return err
	}
	n, err := c.St.UserCount()
	if err == nil && n > 0 {
		var f backup.File
		if f, err = c.createBackup(ctx, backup.KindRestore); err == nil {
			err = backup.Prune(c.Opt.DataDir, backup.KindRestore, keepBeforeRestore, f.Name, c.Now())
		}
	}
	if store.Damaged(err) { // no reason to refuse: a restore is the way out
		log.Printf("restore: the current database is damaged, keeping its files as they are: %v", err)
		s.Damaged, err = backup.KeepDamaged(ctx, c.St, c.Opt.DataDir, c.Now())
	}
	if err != nil {
		s.Discard()
		return fmt.Errorf("%w: %w", ErrStateNotSaved, err)
	}
	if err := s.Commit(by); err != nil {
		s.Discard()
		if s.Damaged != "" { // the database itself is still there
			_ = os.RemoveAll(filepath.Join(c.Opt.DataDir, s.Damaged))
		}
		return err
	}
	log.Printf("restore of the backup from %s prepared", time.Unix(s.Created, 0).Format(time.RFC3339))
	return nil
}

// Restored records a restore after the start that did it.
func (c *Core) Restored(i backup.Info) {
	body := fmt.Sprintf("Stand: %s, Version %s. %s. Agents, die erst danach installiert wurden, müssen neu angemeldet werden.",
		time.Unix(i.Created, 0).Local().Format("02.01.2006 15:04"), i.Version, i.By)
	if !i.Cert && backup.HasCert(c.Opt.DataDir) {
		body += " Das bisherige Zertifikat bleibt."
	}
	if i.Damaged != "" {
		body += fmt.Sprintf(" Die Datenbank davor war beschädigt und ließ sich nicht normal sichern. Ihre Dateien liegen im Datenordner unter %s; das ist keine Sicherung, die sich hier wiederherstellen lässt.", i.Damaged)
	}
	c.Event("warning", "PK95 Monitoring", "Sicherung wiederhergestellt", body, nil, true)
}
