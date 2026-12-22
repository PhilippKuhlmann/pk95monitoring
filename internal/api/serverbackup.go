package api

import (
	"context"
	"crypto/subtle"
	"errors"
	"io"
	"io/fs"
	"log"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/backup"
	"pk95monitoring/internal/core"
	"pk95monitoring/internal/store"
)

// Backups of the server (Einstellungen → Sicherung). A backup holds every secret of the
// monitoring: it leaves the server only encrypted, and download and restore ask for the password
// of the account, so an open browser is not enough.

// transferTime replaces the timeouts of the server for large files on slow lines.
const transferTime = 2 * time.Hour

func (s *Server) sendServerBackup(w http.ResponseWriter) {
	info, err := s.C.ServerBackup()
	if err != nil {
		internalErr(w, "backups", err)
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) getServerBackup(w http.ResponseWriter, r *http.Request) { s.sendServerBackup(w) }

// putServerBackup stores the plan: {enabled, time, keep}.
func (s *Server) putServerBackup(w http.ResponseWriter, r *http.Request) {
	var p core.ServerBackupPlan
	if !decode(w, r, &p) {
		return
	}
	errs, err := s.C.SetServerBackup(p)
	if err != nil {
		internalErr(w, "backup plan", err)
		return
	}
	if fieldErrs(w, errs) {
		return
	}
	s.sendServerBackup(w)
}

func (s *Server) runServerBackup(w http.ResponseWriter, r *http.Request) {
	extendTimeouts(w)
	// A reverse proxy may give up waiting before a large database is written.
	if _, err := s.C.BackupNow(context.WithoutCancel(r.Context())); err != nil {
		backupErr(w, "backup", err)
		return
	}
	s.sendServerBackup(w)
}

func (s *Server) deleteBackup(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if err := backup.Remove(s.C.Opt.DataDir, name); err != nil {
		backupErr(w, "delete backup", err)
		return
	}
	s.C.Event("info", "System", "Sicherung gelöscht", name+", von "+s.actor(r)+".", nil, false)
	s.sendServerBackup(w)
}

// downloadBackup sends a backup encrypted: {password (of the account), file_password}.
func (s *Server) downloadBackup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password     string `json:"password"`
		FilePassword string `json:"file_password"`
	}
	if !decode(w, r, &req) {
		return
	}
	if m := validPassword(req.FilePassword); m != "" {
		fieldErrs(w, map[string]string{"file_password": m})
		return
	}
	if !s.ownPassword(w, r, currentUser(r), req.Password) {
		return
	}
	f, info, err := backup.Open(s.C.Opt.DataDir, r.PathValue("name"))
	if err != nil {
		backupErr(w, "backup download", err)
		return
	}
	defer f.Close()
	extendTimeouts(w)
	s.C.Event("info", "System", "Sicherung heruntergeladen", info.Name+", von "+s.actor(r)+".", nil, false)
	h := w.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Content-Disposition", `attachment; filename="`+strings.TrimSuffix(info.Name, ".tar.gz")+`.pk95backup"`)
	h.Set("Content-Length", strconv.FormatInt(backup.EncryptedSize(info.Size), 10))
	h.Set("Cache-Control", "no-store")
	if err := backup.Encrypt(w, f, req.FilePassword); err != nil {
		log.Printf("backup download: %v", err)
		panic(http.ErrAbortHandler) // the browser must not take the part for the whole
	}
}

// restoreFile restores a backup of the list: {password, cert}.
func (s *Server) restoreFile(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password string `json:"password"`
		Cert     bool   `json:"cert"`
	}
	if !decode(w, r, &req) || !s.ownPassword(w, r, currentUser(r), req.Password) {
		return
	}
	f, _, err := backup.Open(s.C.Opt.DataDir, r.PathValue("name"))
	if err != nil {
		backupErr(w, "restore", err)
		return
	}
	defer f.Close()
	s.restore(w, r, f, "", req.Cert, "Von "+s.actor(r))
}

// restoreUpload restores an uploaded backup; multipart form with the fields password (of the
// account), file_password and cert before the file.
func (s *Server) restoreUpload(w http.ResponseWriter, r *http.Request) {
	extendTimeouts(w)
	defer drain(r)
	file, v, ok := readUpload(w, r)
	if !ok || !s.ownPassword(w, r, currentUser(r), v["password"]) {
		return
	}
	s.restore(w, r, file, v["file_password"], v["cert"] == "1", "Von "+s.actor(r))
}

// setupRestore restores an uploaded backup into a new installation, with the setup code (field
// code) instead of a sign-in.
func (s *Server) setupRestore(w http.ResponseWriter, r *http.Request) {
	defer drain(r)
	file, v, ok := readUpload(w, r)
	if !ok {
		return
	}
	s.setupMu.Lock() // no first account meanwhile
	defer s.setupMu.Unlock()
	if !s.checkSetupCode(w, r, v["code"]) {
		return
	}
	extendTimeouts(w)
	s.restore(w, r, file, v["file_password"], true, "Bei der Ersteinrichtung von "+s.clientIP(r))
}

func (s *Server) restore(w http.ResponseWriter, r *http.Request, file io.Reader, password string, cert bool, by string) {
	extendTimeouts(w)
	// See runServerBackup; when the upload itself breaks off, reading it fails.
	if err := s.C.RestoreBackup(context.WithoutCancel(r.Context()), file, password, cert, by); err != nil {
		backupErr(w, "restore", err)
		return
	}
	ok(w)
	if s.Opt.Restart != nil {
		s.Opt.Restart()
	}
}

// checkSetupCode answers and returns false unless the server has no account and code is the setup
// code (setupMu held).
func (s *Server) checkSetupCode(w http.ResponseWriter, r *http.Request, code string) bool {
	n, err := s.C.St.UserCount()
	if err != nil {
		internalErr(w, "setup: user count", err)
		return false
	}
	if n > 0 {
		writeErr(w, http.StatusConflict, "Die Einrichtung ist bereits abgeschlossen.")
		return false
	}
	done := s.attempt(s.limitKey(r))
	if done == nil {
		writeErr(w, http.StatusTooManyRequests, tooMany)
		return false
	}
	want := s.setupCode()
	if want == "" || subtle.ConstantTimeCompare([]byte(strings.ToUpper(strings.TrimSpace(code))), []byte(want)) != 1 {
		fieldErrs(w, map[string]string{"code": "Einrichtungscode stimmt nicht. Er steht im Protokoll des Containers (docker logs) und in der Datei setup-code im Datenverzeichnis."})
		return false
	}
	done(true)
	return true
}

// actor names the signed-in account and its address for an event.
func (s *Server) actor(r *http.Request) string {
	return "„" + currentUser(r).Username + "“ (" + s.clientIP(r) + ")"
}

// readUpload reads the fields of a multipart form up to its file, which is read from the
// connection: it may be larger than the memory. It has answered when ok is false.
func readUpload(w http.ResponseWriter, r *http.Request) (file *multipart.Part, fields map[string]string, ok bool) {
	mr, err := r.MultipartReader()
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Ungültige Anfrage.")
		return nil, nil, false
	}
	fields = map[string]string{}
	for range 10 {
		p, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			writeErr(w, http.StatusBadRequest, "Ungültige Anfrage.")
			return nil, nil, false
		}
		if p.FormName() == "file" {
			return p, fields, true
		}
		b, err := io.ReadAll(io.LimitReader(p, 4<<10))
		if err != nil {
			writeErr(w, http.StatusBadRequest, "Ungültige Anfrage.")
			return nil, nil, false
		}
		fields[p.FormName()] = string(b)
	}
	fieldErrs(w, map[string]string{"file": "Bitte eine Sicherung auswählen."})
	return nil, nil, false
}

// drain reads what is left of an upload that was refused: a browser shows the answer only once
// it has sent everything.
func drain(r *http.Request) { _, _ = io.Copy(io.Discard, io.LimitReader(r.Body, 4<<30)) }

func extendTimeouts(w http.ResponseWriter) {
	rc, until := http.NewResponseController(w), time.Now().Add(transferTime)
	_, _ = rc.SetReadDeadline(until), rc.SetWriteDeadline(until)
}

// backupErr answers with the reason; unexpected errors only reach the log.
func backupErr(w http.ResponseWriter, what string, err error) {
	switch {
	case errors.Is(err, core.ErrStateNotSaved): // whatever the reason is, the administrator needs it
		log.Printf("%s: %v", what, err)
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
	case errors.Is(err, fs.ErrNotExist):
		writeErr(w, http.StatusNotFound, "Diese Sicherung gibt es nicht mehr.")
	case errors.Is(err, core.ErrBackupBusy):
		writeErr(w, http.StatusConflict, err.Error())
	case errors.Is(err, backup.ErrPassword):
		fieldErrs(w, map[string]string{"file_password": err.Error()})
	case errors.Is(err, backup.ErrRefused), errors.Is(err, store.ErrNotRestorable):
		log.Printf("%s: %v", what, err)
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
	default:
		internalErr(w, what, err)
	}
}
