package backup

import (
	"archive/tar"
	"bufio"
	"compress/gzip"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"time"

	"pk95monitoring/internal/store"
)

const (
	infoFile = "restore.json"
	maxSmall = 1 << 20 // manifest and certificate
)

func staging(dataDir string) string    { return filepath.Join(dataDir, "restore") }
func stagingTmp(dataDir string) string { return filepath.Join(dataDir, "restore.tmp") }

// Info tells the next start what it restored.
type Info struct {
	Manifest
	By   string `json:"by"`   // who asked for it
	Cert bool   `json:"cert"` // with the certificate
}

// Staged is an unpacked and checked backup that waits for Commit.
type Staged struct {
	Info
	dataDir string
}

// Discard removes it.
func (s *Staged) Discard() { _ = os.RemoveAll(stagingTmp(s.dataDir)) }

// Commit makes the next start restore it.
func (s *Staged) Commit(by string) error {
	s.By = by
	b, err := json.Marshal(s.Info)
	if err != nil {
		return err
	}
	tmp := stagingTmp(s.dataDir)
	if err := os.WriteFile(filepath.Join(tmp, infoFile), b, 0o600); err != nil {
		return err
	}
	if err := os.RemoveAll(staging(s.dataDir)); err != nil {
		return err
	}
	return os.Rename(tmp, staging(s.dataDir))
}

// Stage unpacks a backup (encrypted or not) next to the data and checks that a server can start
// with it. withCert also takes over its certificate.
func Stage(ctx context.Context, dataDir string, r io.Reader, password string, withCert bool) (*Staged, error) {
	dir := stagingTmp(dataDir)
	if err := os.RemoveAll(dir); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Staged{dataDir: dataDir}
	if err := s.unpack(ctx, dir, r, password); err != nil {
		s.Discard()
		return nil, err
	}
	if err := store.PrepareRestore(filepath.Join(dir, DBFile)); err != nil {
		s.Discard()
		if errors.Is(err, store.ErrNotRestorable) {
			return nil, err
		}
		log.Printf("restore: %v", err)
		return nil, ErrDamaged
	}
	s.Cert = withCert && usableCert(dir)
	if !s.Cert {
		_, _ = os.Remove(filepath.Join(dir, certFile)), os.Remove(filepath.Join(dir, keyFile))
	}
	return s, nil
}

// usableCert reports whether the backup has a certificate that still works. An expired one would
// only replace the current one with something worse.
func usableCert(dir string) bool {
	c, err := tls.LoadX509KeyPair(filepath.Join(dir, certFile), filepath.Join(dir, keyFile))
	return err == nil && c.Leaf != nil && time.Now().Before(c.Leaf.NotAfter)
}

// HasCert reports whether the server has a certificate of its own (not behind a reverse proxy).
func HasCert(dataDir string) bool {
	_, err := os.Stat(filepath.Join(dataDir, certFile))
	return err == nil
}

func (s *Staged) unpack(ctx context.Context, dir string, r io.Reader, password string) error {
	br := bufio.NewReaderSize(ctxReader{ctx, r}, chunkLen+tagLen+1)
	var plain io.Reader = br
	if isEncrypted(br) {
		d, err := newDecrypter(br, password)
		if err != nil {
			return err
		}
		plain = d
	}
	zr, err := gzip.NewReader(plain)
	if err != nil {
		return archiveErr(err)
	}
	limit, err := free(dir)
	if err != nil {
		return err
	}
	tr := tar.NewReader(zr)
	seen := map[string]bool{}
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return archiveErr(err)
		}
		if h.Typeflag != tar.TypeReg || seen[h.Name] || (len(seen) == 0) != (h.Name == manifestFile) {
			return ErrDamaged
		}
		seen[h.Name] = true
		switch h.Name {
		case manifestFile:
			b, err := io.ReadAll(io.LimitReader(tr, maxSmall))
			if err != nil {
				return archiveErr(err)
			}
			if json.Unmarshal(b, &s.Manifest) != nil || s.Format < 1 {
				return ErrDamaged
			}
			if s.Format > format || s.Schema > store.SchemaVersion() {
				return refuse("Die Sicherung stammt von der neueren Version %s. Bitte zuerst den Server aktualisieren.", s.Version)
			}
			continue
		case DBFile:
			if h.Size > limit {
				return refuse("Zu wenig Speicherplatz: Die Sicherung braucht %s, frei sind %s.", mib(h.Size), mib(limit))
			}
		case certFile, keyFile:
			if h.Size > maxSmall {
				return ErrDamaged
			}
		default:
			return ErrDamaged
		}
		if err := writeFile(filepath.Join(dir, h.Name), tr); err != nil {
			return err
		}
	}
	// Up to the end: only the last chunk tells that nothing was cut off.
	if _, err := io.Copy(io.Discard, zr); err != nil {
		return archiveErr(err)
	}
	if !seen[DBFile] {
		return ErrDamaged
	}
	return nil
}

func writeFile(path string, r io.Reader) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, r)
	if serr := f.Sync(); err == nil {
		err = serr
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return archiveErr(err)
}

// archiveErr turns the errors of a broken archive into ErrDamaged; a wrong password and errors
// of the disk or the connection stay.
func archiveErr(err error) error {
	var pe *fs.PathError
	switch {
	case err == nil, errors.Is(err, ErrPassword), errors.As(err, &pe), errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return err
	}
	log.Printf("restore: %v", err)
	return ErrDamaged
}

// Apply puts a committed restore in the place of the data. It runs before the database is
// opened; nil without one. Interrupted, it goes on at the next start: the staging directory goes
// last, and what is no longer in it has been moved.
func Apply(dataDir string) (*Info, error) {
	Clean(dataDir)
	dir := staging(dataDir)
	if _, err := os.Stat(dir); errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	info := &Info{}
	b, err := os.ReadFile(filepath.Join(dir, infoFile))
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, info); err != nil {
		return nil, err
	}
	db := filepath.Join(dataDir, DBFile)
	if err := os.Rename(filepath.Join(dir, DBFile), db); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err // nothing changed yet
	}
	// The write-ahead log of the old database must not be replayed into the new one.
	for _, p := range []string{db + "-wal", db + "-shm"} {
		if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return nil, err
		}
	}
	if info.Cert {
		if err := applyCert(dir, dataDir); err != nil {
			log.Printf("restore: the certificate stays as it is: %v", err)
			info.Cert = false
		}
	}
	return info, os.RemoveAll(dir)
}

// applyCert replaces both files or none (they may be mounted read-only from the host).
func applyCert(dir, dataDir string) error {
	names := []string{keyFile, certFile}
	old, repl := map[string][]byte{}, map[string][]byte{}
	for _, n := range names {
		b, err := os.ReadFile(filepath.Join(dir, n))
		if err != nil {
			return err
		}
		repl[n] = b
		if b, err = os.ReadFile(filepath.Join(dataDir, n)); err == nil {
			old[n] = b
		} else if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	for _, n := range names {
		err := os.WriteFile(filepath.Join(dataDir, n), repl[n], 0o600)
		if err == nil {
			continue
		}
		for _, m := range names {
			if b, ok := old[m]; ok {
				_ = os.WriteFile(filepath.Join(dataDir, m), b, 0o600)
			} else {
				_ = os.Remove(filepath.Join(dataDir, m))
			}
		}
		return err
	}
	return nil
}
