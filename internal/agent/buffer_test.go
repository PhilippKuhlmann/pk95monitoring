package agent

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

func rep(t int64) model.AgentReport {
	return model.AgentReport{AgentID: "a", Time: t, Checks: []model.Check{{Key: "cpu", State: model.StateOK}}}
}

func times(t *testing.T, b *Buffer) []int64 {
	t.Helper()
	var out []int64
	_, err := b.Flush(0, func(r model.AgentReport) error {
		if !r.Buffered {
			t.Error("flushed report without buffered flag")
		}
		out = append(out, r.Time)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestBufferPersistsInOrder(t *testing.T) {
	path := filepath.Join(t.TempDir(), "buffer.jsonl")
	b, err := OpenBuffer(path, 10)
	if err != nil {
		t.Fatal(err)
	}
	for i := int64(1); i <= 3; i++ {
		if err := b.Add(rep(i)); err != nil {
			t.Fatal(err)
		}
	}
	b2, err := OpenBuffer(path, 10)
	if err != nil {
		t.Fatal(err)
	}
	if b2.Len() != 3 {
		t.Fatalf("reloaded %d reports, want 3", b2.Len())
	}
	got := times(t, b2)
	if len(got) != 3 || got[0] != 1 || got[2] != 3 {
		t.Fatalf("order %v", got)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Error("empty buffer should remove its file")
	}
}

func TestBufferCapDropsOldest(t *testing.T) {
	path := filepath.Join(t.TempDir(), "buffer.jsonl")
	b, err := OpenBuffer(path, 5)
	if err != nil {
		t.Fatal(err)
	}
	for i := int64(1); i <= 12; i++ {
		if err := b.Add(rep(i)); err != nil {
			t.Fatal(err)
		}
	}
	if b.Len() != 5 {
		t.Fatalf("len %d, want 5", b.Len())
	}
	// The file may hold a few more lines until compaction; reloading must still give the newest 5.
	b2, err := OpenBuffer(path, 5)
	if err != nil {
		t.Fatal(err)
	}
	got := times(t, b2)
	want := []int64{8, 9, 10, 11, 12}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v, want %v", got, want)
		}
	}
}

func TestBufferSkipsCorruptLines(t *testing.T) {
	path := filepath.Join(t.TempDir(), "buffer.jsonl")
	data := `{"agent_id":"a","time":1,"checks":[]}` + "\n" + `{broken` + "\n\n" + `{"agent_id":"a","time":2,"checks":[]}` + "\n"
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	b, err := OpenBuffer(path, 10)
	if err != nil {
		t.Fatal(err)
	}
	if b.Len() != 2 {
		t.Fatalf("len %d, want 2", b.Len())
	}
	raw, _ := os.ReadFile(path)
	if strings.Contains(string(raw), "broken") {
		t.Error("corrupt line not compacted away")
	}
}

func TestBufferFlushStopsOnRetryableError(t *testing.T) {
	b, err := OpenBuffer(filepath.Join(t.TempDir(), "buffer.jsonl"), 10)
	if err != nil {
		t.Fatal(err)
	}
	for i := int64(1); i <= 4; i++ {
		_ = b.Add(rep(i))
	}
	calls := 0
	n, err := b.Flush(0, func(r model.AgentReport) error {
		calls++
		switch r.Time {
		case 2:
			return &StatusError{Code: 400, Msg: "ungültig"} // permanent: dropped
		case 3:
			return errors.New("connection refused") // retry later
		}
		return nil
	})
	if err == nil || n != 1 || calls != 3 {
		t.Fatalf("n=%d calls=%d err=%v", n, calls, err)
	}
	got := times(t, b)
	if len(got) != 2 || got[0] != 3 || got[1] != 4 {
		t.Fatalf("remaining %v, want [3 4]", got)
	}
}

func TestBufferFlushLimit(t *testing.T) {
	b, _ := OpenBuffer(filepath.Join(t.TempDir(), "buffer.jsonl"), 10)
	for i := int64(1); i <= 5; i++ {
		_ = b.Add(rep(i))
	}
	n, err := b.Flush(2, func(model.AgentReport) error { return nil })
	if err != nil || n != 2 || b.Len() != 3 {
		t.Fatalf("n=%d len=%d err=%v", n, b.Len(), err)
	}
	if got := times(t, b); got[0] != 3 {
		t.Errorf("remaining start at %d, want 3", got[0])
	}
}

func TestBufferUnauthorizedIsRetryable(t *testing.T) {
	b, _ := OpenBuffer(filepath.Join(t.TempDir(), "buffer.jsonl"), 10)
	_ = b.Add(rep(1))
	_, err := b.Flush(0, func(model.AgentReport) error { return ErrUnauthorized })
	if err == nil || b.Len() != 1 {
		t.Fatalf("401 must keep the report: err=%v len=%d", err, b.Len())
	}
}

// TestBufferByteLimit: large reports are limited by size too, in memory and in the file, and a
// file written before the limit existed is cut when it is opened.
func TestBufferByteLimit(t *testing.T) {
	path := filepath.Join(t.TempDir(), "buffer.jsonl")
	big := func(i int64) model.AgentReport {
		r := rep(i)
		r.Hostname = strings.Repeat("x", 1000)
		return r
	}
	held := func(b *Buffer) (out []int64) { // times empties the buffer
		for _, it := range b.items {
			var r model.AgentReport
			if err := json.Unmarshal(it, &r); err != nil {
				t.Fatal(err)
			}
			out = append(out, r.Time)
		}
		return out
	}
	const limit = 10_000
	b, err := openBuffer(path, 1000, limit)
	if err != nil {
		t.Fatal(err)
	}
	size := func() int64 {
		st, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		return st.Size()
	}
	for i := int64(1); i <= 50; i++ {
		if err := b.Add(big(i)); err != nil {
			t.Fatal(err)
		}
		if size() > limit+limit/10 || b.bytes > limit {
			t.Fatalf("after %d: file %d, memory %d bytes", i, size(), b.bytes)
		}
	}
	got := held(b)
	if len(got) < 5 || got[len(got)-1] != 50 || got[0] != 51-int64(len(got)) {
		t.Fatalf("kept %v, want the newest", got)
	}
	small, err := openBuffer(path, 1000, 3000)
	if err != nil {
		t.Fatal(err)
	}
	if got := held(small); len(got) != 2 || got[1] != 50 || size() > 3000 {
		t.Errorf("reopened with a smaller limit: %v, file %d bytes", got, size())
	}
	if n, err := small.Flush(0, func(model.AgentReport) error { return nil }); n != 2 || err != nil || small.bytes != 0 {
		t.Errorf("flush %d %v, %d bytes left", n, err, small.bytes)
	}
	// a single report beyond the limit is kept
	tiny, _ := openBuffer(filepath.Join(t.TempDir(), "b"), 10, 100)
	if _ = tiny.Add(big(1)); tiny.Len() != 1 {
		t.Error("newest report dropped")
	}
}

// TestFilesSyncedBeforeRename: config and buffer are on disk before they replace the old file.
func TestFilesSyncedBeforeRename(t *testing.T) {
	defer func(f func(*os.File) error) { syncFile = f }(syncFile)
	dir := t.TempDir()
	cfg, buf := filepath.Join(dir, "agent.json"), filepath.Join(dir, "buffer.jsonl")
	fail := false
	var synced []string
	syncFile = func(f *os.File) error {
		st, err := f.Stat()
		if err != nil || st.Size() == 0 {
			t.Errorf("%s synced before it was written (%v)", f.Name(), err)
		}
		synced = append(synced, filepath.Base(f.Name()))
		if fail {
			return errors.New("disk error")
		}
		return nil
	}
	if err := Save(cfg, Config{Server: "https://x", Token: "old"}); err != nil {
		t.Fatal(err)
	}
	b, _ := OpenBuffer(buf, 1)
	for i := int64(1); i <= 3; i++ {
		_ = b.Add(rep(i))
	}
	if !slices.Contains(synced, "agent.json.tmp") || !slices.Contains(synced, "buffer.jsonl.tmp") {
		t.Errorf("synced %v", synced)
	}
	fail = true
	if err := Save(cfg, Config{Server: "https://x", Token: "new"}); err == nil {
		t.Error("failed sync ignored")
	}
	if c, err := Load(cfg); err != nil || c.Token != "old" {
		t.Errorf("old config lost: %+v %v", c, err)
	}
	if _, err := os.Stat(cfg + ".tmp"); err == nil {
		t.Error("temp file left")
	}
}
