package backup

import (
	"archive/tar"
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crypto/x509"
	"encoding/pem"

	"pk95monitoring/internal/store"
)

func TestMain(m *testing.M) {
	KeyIter = 1000
	os.Exit(m.Run())
}

func TestCrypt(t *testing.T) {
	for _, n := range []int{0, 1, chunkLen - 1, chunkLen, chunkLen + 1, 3*chunkLen + 5} {
		data := bytes.Repeat([]byte("pk95"), n/4+1)[:n]
		var enc bytes.Buffer
		if err := Encrypt(&enc, bytes.NewReader(data), "geheim"); err != nil {
			t.Fatal(err)
		}
		if int64(enc.Len()) != EncryptedSize(int64(n)) {
			t.Errorf("%d bytes: size %d, want %d", n, enc.Len(), EncryptedSize(int64(n)))
		}
		dec := func(b []byte, pw string) ([]byte, error) {
			d, err := newDecrypter(bufReader(b), pw)
			if err != nil {
				return nil, err
			}
			return io.ReadAll(d)
		}
		if got, err := dec(enc.Bytes(), "geheim"); err != nil || !bytes.Equal(got, data) {
			t.Fatalf("%d bytes: %v", n, err)
		}
		if _, err := dec(enc.Bytes(), "falsch"); !errors.Is(err, ErrPassword) {
			t.Errorf("wrong password: %v", err)
		}
		if n > chunkLen { // cut off after a whole chunk
			if _, err := dec(enc.Bytes()[:headerLen+chunkLen+tagLen], "geheim"); err == nil {
				t.Error("truncated file accepted")
			}
			bad := bytes.Clone(enc.Bytes())
			bad[len(bad)-1] ^= 1
			if _, err := dec(bad, "geheim"); !errors.Is(err, ErrDamaged) {
				t.Errorf("changed file: %v", err)
			}
		}
	}
	// a crafted iteration count must not keep the server busy
	var enc bytes.Buffer
	_ = Encrypt(&enc, strings.NewReader("x"), "geheim")
	copy(enc.Bytes()[len(magic):], []byte{0xff, 0xff, 0xff, 0xff})
	if _, err := newDecrypter(bufReader(enc.Bytes()), "geheim"); !errors.Is(err, ErrDamaged) {
		t.Errorf("iterations: %v", err)
	}
}

// server creates a data directory with an account, a session, a setting and a certificate.
func server(t *testing.T, value string) (string, *store.Store) {
	t.Helper()
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, DBFile))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	if _, err := st.CreateUser("admin", "hash"); err != nil {
		t.Fatal(err)
	}
	if err := st.SetSetting("x", value); err != nil {
		t.Fatal(err)
	}
	return dir, st
}

func writeCert(t *testing.T, dir string) string {
	t.Helper()
	srv := httptest.NewTLSServer(nil)
	defer srv.Close()
	c := srv.TLS.Certificates[0]
	key, err := x509.MarshalPKCS8PrivateKey(c.PrivateKey)
	if err != nil {
		t.Fatal(err)
	}
	cert := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.Certificate[0]})
	os.WriteFile(filepath.Join(dir, certFile), cert, 0o644)
	os.WriteFile(filepath.Join(dir, keyFile), pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: key}), 0o600)
	return string(cert)
}

func create(t *testing.T, st *store.Store, dir, kind string, now time.Time) File {
	t.Helper()
	f, err := Create(context.Background(), st, dir, kind, Manifest{Version: "1.0.0", Instance: "Muster GmbH"}, now)
	if err != nil {
		t.Fatal(err)
	}
	return f
}

func TestCreateListPrune(t *testing.T) {
	dir, st := server(t, "a")
	base := time.Date(2026, 12, 20, 3, 0, 0, 0, time.Local)
	for i := range 4 {
		create(t, st, dir, KindAuto, base.AddDate(0, 0, i))
	}
	m := create(t, st, dir, KindManual, base)
	if again := create(t, st, dir, KindManual, base); again.Name == m.Name {
		t.Error("two backups with one name")
	}
	os.WriteFile(filepath.Join(Dir(dir), "notes.txt"), nil, 0o600)
	os.WriteFile(filepath.Join(Dir(dir), "db.tmp"), nil, 0o600)
	if err := Prune(dir, KindAuto, 2); err != nil {
		t.Fatal(err)
	}
	list, err := List(dir)
	if err != nil || len(list) != 4 || list[0].Created != base.AddDate(0, 0, 3).Unix() || list[1].Created != base.AddDate(0, 0, 2).Unix() || list[0].Size == 0 {
		t.Fatalf("list %+v %v", list, err)
	}
	for _, p := range []string{Dir(dir), filepath.Join(Dir(dir), m.Name)} {
		if fi, err := os.Stat(p); err != nil || fi.Mode().Perm()&0o077 != 0 {
			t.Errorf("%s: %v %v", p, fi.Mode(), err)
		}
	}
	for _, n := range []string{"notes.txt", "../" + DBFile, "", "pk95mon-20261220-030000-auto.tar.gz/../../" + DBFile} {
		if err := Remove(dir, n); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("remove %q: %v", n, err)
		}
		if _, _, err := Open(dir, n); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("open %q: %v", n, err)
		}
	}
	Clean(dir)
	if _, err := os.Stat(filepath.Join(Dir(dir), "db.tmp")); !errors.Is(err, fs.ErrNotExist) {
		t.Error("leftover not removed")
	}
}

func value(t *testing.T, dir string) (v string, sessions bool) {
	t.Helper()
	st, err := store.Open(filepath.Join(dir, DBFile))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if err := st.GetSetting("x", &v); err != nil {
		t.Fatal(err)
	}
	_, err = st.Session("token", store.SessionLimits{})
	return v, err == nil
}

func TestRestore(t *testing.T) {
	src, st := server(t, "backup")
	if err := st.CreateSession("token", 1, 0, time.Hour); err != nil {
		t.Fatal(err)
	}
	cert := writeCert(t, src)
	f := create(t, st, src, KindManual, time.Now())
	h, _, err := Open(src, f.Name)
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()
	var enc bytes.Buffer
	if err := Encrypt(&enc, h, "geheim"); err != nil {
		t.Fatal(err)
	}

	for _, withCert := range []bool{true, false} {
		dst, old := server(t, "current")
		mine := writeCert(t, dst)
		os.WriteFile(filepath.Join(dst, certFile), []byte(mine+"\n"), 0o600)
		if _, err := Stage(context.Background(), dst, bytes.NewReader(enc.Bytes()), "falsch", withCert); !errors.Is(err, ErrPassword) {
			t.Fatalf("wrong password: %v", err)
		}
		s, err := Stage(context.Background(), dst, bytes.NewReader(enc.Bytes()), "geheim", withCert)
		if err != nil {
			t.Fatal(err)
		}
		if s.Version != "1.0.0" || s.Cert != withCert {
			t.Errorf("info %+v", s.Info)
		}
		// not committed: the next start changes nothing
		if i, err := Apply(dst); i != nil || err != nil {
			t.Fatalf("applied without commit: %+v %v", i, err)
		}
		if s, err = Stage(context.Background(), dst, bytes.NewReader(enc.Bytes()), "geheim", withCert); err != nil {
			t.Fatal(err)
		}
		if err := s.Commit("Von mir"); err != nil {
			t.Fatal(err)
		}
		old.Close()
		// the log of a server that was killed must not get into the restored database
		os.WriteFile(filepath.Join(dst, DBFile+"-wal"), []byte("old"), 0o600)
		i, err := Apply(dst)
		if err != nil || i == nil || i.By != "Von mir" || i.Cert != withCert {
			t.Fatalf("apply: %+v %v", i, err)
		}
		if _, err := os.Stat(filepath.Join(dst, DBFile+"-wal")); err == nil {
			t.Error("old write-ahead log kept")
		}
		if v, sess := value(t, dst); v != "backup" || sess {
			t.Errorf("value %q, old session valid: %v", v, sess)
		}
		b, _ := os.ReadFile(filepath.Join(dst, certFile))
		if want := map[bool]string{true: cert, false: mine + "\n"}[withCert]; string(b) != want {
			t.Errorf("certificate (from the backup: %v) wrong", withCert)
		}
		if i, err := Apply(dst); i != nil || err != nil {
			t.Errorf("applied twice: %+v %v", i, err)
		}
	}
}

// An interrupted Apply goes on at the next start.
func TestApplyInterrupted(t *testing.T) {
	dir, st := server(t, "backup")
	f := create(t, st, dir, KindManual, time.Now())
	st.SetSetting("x", "current")
	h, _, _ := Open(dir, f.Name)
	defer h.Close()
	s, err := Stage(context.Background(), dir, h, "", false)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("x"); err != nil {
		t.Fatal(err)
	}
	st.Close()
	if err := os.Rename(filepath.Join(staging(dir), DBFile), filepath.Join(dir, DBFile)); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(dir, DBFile+"-wal"), []byte("old"), 0o600)
	if i, err := Apply(dir); err != nil || i == nil {
		t.Fatalf("%+v %v", i, err)
	}
	if v, _ := value(t, dir); v != "backup" {
		t.Errorf("value %q", v)
	}
}

func archive(t *testing.T, entries ...any) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := gzip.NewWriter(&b)
	tw := tar.NewWriter(zw)
	for i := 0; i < len(entries); i += 2 {
		var data []byte
		switch v := entries[i+1].(type) {
		case []byte:
			data = v
		case Manifest:
			data, _ = json.Marshal(v)
		}
		tw.WriteHeader(&tar.Header{Name: entries[i].(string), Size: int64(len(data)), Typeflag: tar.TypeReg, Mode: 0o600})
		tw.Write(data)
	}
	tw.Close()
	zw.Close()
	return b.Bytes()
}

func TestStageRefuses(t *testing.T) {
	src, st := server(t, "x")
	db := filepath.Join(src, "copy")
	if err := st.CopyTo(context.Background(), db); err != nil {
		t.Fatal(err)
	}
	good, _ := os.ReadFile(db)
	empty := t.TempDir()
	es, err := store.Open(filepath.Join(empty, DBFile))
	if err != nil {
		t.Fatal(err)
	}
	es.CopyTo(context.Background(), filepath.Join(empty, "copy"))
	es.Close()
	noAdmin, _ := os.ReadFile(filepath.Join(empty, "copy"))
	m := Manifest{Format: format, Version: "9.9.9", Schema: store.SchemaVersion()}
	newer := m
	newer.Schema++
	broken := bytes.Clone(good)
	for i := 4096; i < 4096*4; i++ {
		broken[i] = 0x55
	}
	ok := archive(t, manifestFile, m, DBFile, good)
	for name, c := range map[string]struct {
		data []byte
		want string
	}{
		"no archive":    {[]byte("hello"), "beschädigt"},
		"empty":         {nil, "beschädigt"},
		"cut off":       {ok[:len(ok)-20], "beschädigt"},
		"no manifest":   {archive(t, DBFile, good), "beschädigt"},
		"no database":   {archive(t, manifestFile, m), "beschädigt"},
		"foreign file":  {archive(t, manifestFile, m, "../evil", good), "beschädigt"},
		"twice":         {archive(t, manifestFile, m, DBFile, good, DBFile, good), "beschädigt"},
		"newer":         {archive(t, manifestFile, newer, DBFile, good), "neueren Version 9.9.9"},
		"not a db":      {archive(t, manifestFile, m, DBFile, []byte("hello")), "beschädigt"},
		"broken db":     {archive(t, manifestFile, m, DBFile, broken), "beschädigt"},
		"without admin": {archive(t, manifestFile, m, DBFile, noAdmin), "kein Konto"},
	} {
		dir := t.TempDir()
		_, err := Stage(context.Background(), dir, bytes.NewReader(c.data), "", true)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v", name, err)
		}
		if left, _ := os.ReadDir(dir); len(left) != 0 {
			t.Errorf("%s: left %v", name, left)
		}
	}
	if s, err := Stage(context.Background(), t.TempDir(), bytes.NewReader(ok), "", true); err != nil || s.Cert {
		t.Errorf("good one refused: %+v %v", s, err)
	}
}

func bufReader(b []byte) *bufio.Reader {
	return bufio.NewReaderSize(bytes.NewReader(b), chunkLen+tagLen+1)
}
