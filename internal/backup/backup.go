// Package backup writes and restores backups of the server itself: the database and the HTTPS
// certificate in one archive (tar.gz), encrypted with a password when it leaves the server.
//
// The archives lie in <data>/backups. A restore is unpacked and checked next to the data
// (Stage), and replaces it at the next start before the database is opened (Apply).
package backup

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/disk"

	"pk95monitoring/internal/store"
)

// Kinds of backups, part of the file name.
const (
	KindAuto    = "auto"    // the daily one
	KindManual  = "manual"  // "Jetzt sichern"
	KindRestore = "restore" // the state before a restore
)

// Names in the archive (and, except the manifest, in the data directory).
const (
	DBFile       = "pk95monitoring.db"
	certFile     = "cert.pem"
	keyFile      = "key.pem"
	manifestFile = "manifest.json"
)

const (
	format     = 1
	ext        = ".tar.gz"
	timeLayout = "20060102-150405"
	// reserve stays free on the volume: the running database lies on the same one.
	reserve = 64 << 20
)

// Manifest describes an archive; it is its first entry.
type Manifest struct {
	Format   int    `json:"format"`
	Version  string `json:"version"` // server version
	Schema   int    `json:"schema"`  // schema of the database
	Instance string `json:"instance"`
	Created  int64  `json:"created"`
}

// File is a backup in the backup directory.
type File struct {
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Created int64  `json:"created"`
	Size    int64  `json:"size"`
}

// Dir is the directory of the backups.
func Dir(dataDir string) string { return filepath.Join(dataDir, "backups") }

var fileName = regexp.MustCompile(`^pk95mon-(\d{8}-\d{6})-(auto|manual|restore)\.tar\.gz$`)

// parseName reads a file name; anything else is none of ours (and no path).
func parseName(name string) (File, bool) {
	m := fileName.FindStringSubmatch(name)
	if m == nil {
		return File{}, false
	}
	t, err := time.ParseInLocation(timeLayout, m[1], time.Local)
	if err != nil {
		return File{}, false
	}
	return File{Name: name, Kind: m[2], Created: t.Unix()}, true
}

// List returns the backups, newest first.
func List(dataDir string) ([]File, error) {
	entries, err := os.ReadDir(Dir(dataDir))
	if errors.Is(err, fs.ErrNotExist) {
		return []File{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := []File{}
	for _, e := range entries {
		f, ok := parseName(e.Name())
		if !ok || !e.Type().IsRegular() {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue // deleted meanwhile
		}
		f.Size = fi.Size()
		out = append(out, f)
	}
	slices.SortFunc(out, func(a, b File) int { return strings.Compare(b.Name, a.Name) })
	return out, nil
}

// Open opens a backup by its name; fs.ErrNotExist for anything that is not one.
func Open(dataDir, name string) (*os.File, File, error) {
	f, ok := parseName(name)
	if !ok {
		return nil, f, fs.ErrNotExist
	}
	path := filepath.Join(Dir(dataDir), name)
	if fi, err := os.Lstat(path); err != nil {
		return nil, f, err
	} else if !fi.Mode().IsRegular() {
		return nil, f, fs.ErrNotExist
	}
	h, err := os.Open(path)
	if err != nil {
		return nil, f, err
	}
	fi, err := h.Stat()
	if err != nil {
		h.Close()
		return nil, f, err
	}
	f.Size = fi.Size()
	return h, f, nil
}

// Remove deletes a backup by its name.
func Remove(dataDir, name string) error {
	if _, ok := parseName(name); !ok {
		return fs.ErrNotExist
	}
	return os.Remove(filepath.Join(Dir(dataDir), name))
}

// Prune keeps the newest keep backups of a kind, always with written, the one just made. A date in
// the future comes from a clock that was wrong: such a backup counts as the oldest, or it would
// push out every new one.
func Prune(dataDir, kind string, keep int, written string, now time.Time) error {
	list, err := List(dataDir)
	if err != nil {
		return err
	}
	rank := func(f File) int {
		switch {
		case f.Name == written:
			return 0
		case f.Created > now.Unix()+60: // two within one second are dated a little ahead
			return 2
		}
		return 1
	}
	slices.SortStableFunc(list, func(a, b File) int { return rank(a) - rank(b) })
	var errs []error
	for _, f := range list {
		if f.Kind != kind {
			continue
		}
		if keep--; keep < 0 {
			errs = append(errs, Remove(dataDir, f.Name))
		}
	}
	return errors.Join(errs...)
}

// Clean removes what an interrupted backup or restore left behind.
func Clean(dataDir string) {
	left, _ := filepath.Glob(filepath.Join(Dir(dataDir), "*.tmp"))
	for _, p := range append(left, stagingTmp(dataDir)) {
		_ = os.RemoveAll(p)
	}
}

// free is the space a new file may use on the volume of dir.
func free(dir string) (int64, error) {
	u, err := disk.Usage(dir)
	if err != nil {
		return 0, err
	}
	return int64(u.Free) - reserve, nil
}

func mib(n int64) string { return fmt.Sprintf("%d MiB", max(n, 0)>>20) }

// Create writes a backup of the running server into the backup directory.
func Create(ctx context.Context, st *store.Store, dataDir, kind string, m Manifest, now time.Time) (File, error) {
	dir := Dir(dataDir)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return File{}, err
	}
	size, err := st.Size()
	if err != nil {
		return File{}, err
	}
	// The copy of the database and the compressed archive lie side by side for a moment.
	// Running full would stop the monitoring itself.
	if avail, err := free(dir); err != nil {
		return File{}, err
	} else if need := size + size/2; avail < need {
		return File{}, refuse("Zu wenig Speicherplatz: Es werden %s gebraucht, frei sind %s.", mib(need), mib(avail))
	}
	db := filepath.Join(dir, "db.tmp")
	defer os.Remove(db)
	if err := st.CopyTo(ctx, db); err != nil {
		return File{}, err
	}
	// After a rollback to an older version the schema is newer than the one this server knows.
	schema, err := st.Schema()
	if err != nil {
		return File{}, err
	}
	m.Format, m.Schema, m.Created = format, schema, now.Unix()
	tmp := filepath.Join(dir, "archive.tmp")
	defer os.Remove(tmp)
	if err := writeArchive(ctx, tmp, db, dataDir, m); err != nil {
		return File{}, err
	}
	path := ""
	for { // two within one second
		path = filepath.Join(dir, "pk95mon-"+now.Local().Format(timeLayout)+"-"+kind+ext)
		if _, err := os.Lstat(path); errors.Is(err, fs.ErrNotExist) {
			break
		} else if err != nil {
			return File{}, err
		}
		now = now.Add(time.Second)
	}
	if err := os.Rename(tmp, path); err != nil {
		return File{}, err
	}
	f, _ := parseName(filepath.Base(path))
	if fi, err := os.Stat(path); err == nil {
		f.Size = fi.Size()
	}
	return f, nil
}

// KeepDamaged copies the files of a damaged database as they are into a directory of their own
// next to the backups and returns its path within the data directory. That is no backup: it is not
// listed and cannot be restored, only repaired by hand.
func KeepDamaged(ctx context.Context, st *store.Store, dataDir string, now time.Time) (string, error) {
	dir := Dir(dataDir)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	if avail, err := free(dir); err != nil {
		return "", err
	} else if need := st.RawSize(); avail < need {
		return "", refuse("Zu wenig Speicherplatz: Es werden %s gebraucht, frei sind %s.", mib(need), mib(avail))
	}
	tmp := filepath.Join(dir, "damaged.tmp")
	defer os.RemoveAll(tmp)
	if err := os.RemoveAll(tmp); err != nil {
		return "", err
	}
	if err := os.Mkdir(tmp, 0o700); err != nil {
		return "", err
	}
	if err := st.CopyRaw(ctx, tmp); err != nil {
		return "", err
	}
	for { // two within one second
		name := "damaged-" + now.Local().Format(timeLayout)
		if _, err := os.Lstat(filepath.Join(dir, name)); errors.Is(err, fs.ErrNotExist) {
			return filepath.Join(filepath.Base(dir), name), os.Rename(tmp, filepath.Join(dir, name))
		} else if err != nil {
			return "", err
		}
		now = now.Add(time.Second)
	}
}

func writeArchive(ctx context.Context, path, db, dataDir string, m Manifest) (err error) {
	_ = os.Remove(path)
	out, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer func() {
		if cerr := out.Close(); err == nil {
			err = cerr
		}
	}()
	zw, _ := gzip.NewWriterLevel(out, gzip.BestSpeed)
	tw := tar.NewWriter(zw)
	mb, err := json.Marshal(m)
	if err != nil {
		return err
	}
	add := func(name string, size int64, r io.Reader) error {
		if err := tw.WriteHeader(&tar.Header{Typeflag: tar.TypeReg, Name: name, Size: size, Mode: 0o600, ModTime: time.Unix(m.Created, 0)}); err != nil {
			return err
		}
		_, err := io.Copy(tw, ctxReader{ctx, r})
		return err
	}
	if err := add(manifestFile, int64(len(mb)), strings.NewReader(string(mb))); err != nil {
		return err
	}
	for name, p := range map[string]string{DBFile: db, certFile: filepath.Join(dataDir, certFile), keyFile: filepath.Join(dataDir, keyFile)} {
		if err := func() error {
			f, err := os.Open(p)
			if errors.Is(err, fs.ErrNotExist) && name != DBFile { // no certificate behind a reverse proxy
				return nil
			}
			if err != nil {
				return err
			}
			defer f.Close()
			fi, err := f.Stat()
			if err != nil {
				return err
			}
			return add(name, fi.Size(), f)
		}(); err != nil {
			return err
		}
	}
	if err := tw.Close(); err != nil {
		return err
	}
	if err := zw.Close(); err != nil {
		return err
	}
	return out.Sync()
}

// ctxReader stops a long copy when the server stops.
type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (c ctxReader) Read(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(p)
}
