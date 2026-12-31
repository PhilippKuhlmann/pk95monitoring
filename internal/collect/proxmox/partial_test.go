package proxmox

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/collect/httpx"
	"pk95monitoring/internal/model"
)

func TestFailedAreasArePartial(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetCephHealth("HEALTH_OK", "")
	all := collect(t, c, d)
	for _, tt := range []struct {
		path string
		area string
	}{
		{"/cluster/ha/status/current", "pve:ha"},
		{"/cluster/ceph/status", "pve:ceph"},
		{"/nodes/pve3/disks/zfs", "pve:zfs:pve3:"},
		{"/nodes/pve1/disks/list", "pve:disk:pve1:"},
		{"/nodes/pve1/replication", "pve:repl:"},
		{"/nodes/pve2/certificates/info", "pve:cert:pve2"},
	} {
		srv.Advance(certTTL + time.Minute) // nothing comes from a cache
		srv.Fail(http.StatusInternalServerError, tt.path)
		m := collectPartial(t, c, d, tt.area)
		missing := 0
		for key := range all {
			if _, ok := m[key]; ok {
				continue
			}
			missing++
			if !strings.HasPrefix(key, tt.area) {
				t.Errorf("%s failed: %s is missing, not named", tt.path, key)
			}
		}
		if missing == 0 {
			t.Errorf("%s failed: no check is missing", tt.path)
		}
		// the failure is not cached
		srv.SetHook(nil)
		if m := collect(t, c, d); len(m) != len(all) {
			t.Errorf("%s works again: %d checks, want %d", tt.path, len(m), len(all))
		}
	}
	// A cut connection is a failure too.
	srv.Fail(0, "/cluster/ha/status/current")
	collectPartial(t, c, d, "pve:ha")
}

// Features that are not installed and rights the token lacks are no failure.
func TestLastingStatesAreNoFailure(t *testing.T) {
	for _, tt := range []struct {
		err  error
		want bool
	}{
		{&APIError{Status: 403}, true},
		{&APIError{Status: 501}, true},
		{&APIError{Status: 500, Message: "binary not installed: /usr/bin/ceph-mon"}, true},
		{&APIError{Status: 500, Message: "pveceph configuration not initialized"}, true},
		{&APIError{Status: 500, Message: "rados_connect failed - got timeout"}, false},
		{&APIError{Status: 595, Message: "no route to host"}, false},
		{&connError{err: context.DeadlineExceeded}, false},
		{nil, false},
	} {
		if lasting(tt.err) != tt.want {
			t.Errorf("lasting(%v) = %v", tt.err, !tt.want)
		}
	}
	srv, c, d := setup(t)
	for _, p := range []string{"/ha/", "/disks/zfs", "/replication", "/certificates", "/status"} {
		srv.SetForbidden(p, true)
	}
	if ch := want(t, collect(t, c, d), "pve:node:pve1", model.StateOK, "", ""); ch.Unreadable {
		t.Errorf("missing rights: %+v", ch)
	}
}

func TestNodeStatusFailure(t *testing.T) {
	srv, c, d := setup(t)
	srv.Fail(http.StatusBadGateway, "/nodes/pve1/status")
	m := collect(t, c, d)
	if ch := want(t, m, "pve:node:pve1", model.StateOK, "", ""); !ch.Unreadable { // the core keeps load, swap and IO delay
		t.Errorf("node %+v", ch)
	}
	if m["pve:node:pve2"].Unreadable {
		t.Error("pve2 was read")
	}
}

func TestSnapshotFailure(t *testing.T) {
	srv, c, d := setup(t)
	srv.Fail(http.StatusInternalServerError, "/snapshot")
	m := collect(t, c, d)
	if ch := want(t, m, "pve:vm:102", model.StateOK, "", ""); !ch.Unreadable {
		t.Errorf("snapshots unread: %+v", ch)
	}
	srv.SetHook(nil)
	collect(t, c, d)
	srv.Advance(snapTTL + time.Minute)
	srv.Fail(http.StatusInternalServerError, "/snapshot")
	ch := want(t, collect(t, c, d), "pve:vm:102", model.StateOK, "", "")
	if _, ok := metric(ch, "snapshot.age"); !ok || ch.Unreadable {
		t.Errorf("last list not kept: %+v", ch)
	}
}

func TestBackupTasksUnreadable(t *testing.T) {
	srv, c, d := setup(t)
	// A failure on a readable node counts, whatever the others say.
	srv.Fail(http.StatusInternalServerError, "/nodes/pve1/tasks")
	want(t, collectPartial(t, c, d, "pve:backup"), "pve:backup", model.StateCrit, "", "")
	// The node with the failed backup cannot be read: not "all successful".
	srv.Fail(http.StatusInternalServerError, "/nodes/pve2/tasks")
	ch := want(t, collectPartial(t, c, d, "pve:backup"), "pve:backup", model.StateUnknown, "", "")
	if !strings.HasPrefix(ch.Message, "Aufgaben von pve2 nicht lesbar: Abfrage fehlgeschlagen") {
		t.Errorf("message %q", ch.Message)
	}
	srv.SetHook(nil)
	srv.SetNodeOnline("pve2", false)
	checks, err := c.Collect(context.Background(), d)
	if _, ok := model.FailedPart(err); !ok {
		t.Fatal(err)
	}
	for _, ch := range checks {
		if ch.Key == "pve:backup" && (ch.State != model.StateUnknown || ch.Message != "Aufgaben von pve2 nicht lesbar: offline") {
			t.Errorf("node offline: %+v", ch)
		}
	}
}

func TestJobHistorySurvivesFailures(t *testing.T) {
	srv, c, d := setup(t)
	// Between 00:00 and 01:45 the fake moves its nightly runs along with the clock (lastBackupRun),
	// so every poll would see new tasks. Real ones keep their time: start at noon.
	now := srv.Now()
	srv.Advance(time.Date(now.Year(), now.Month(), now.Day()+1, 12, 0, 0, 0, now.Location()).Sub(now))
	for range 4 {
		collect(t, c, d)
	}
	runs := func(ch model.Check) int {
		n := 0
		for _, j := range ch.Jobs {
			n += len(j.Runs)
		}
		return n
	}
	before := collect(t, c, d)["pve:backup"]
	for _, path := range []string{"/cluster/backup", "/tasks?"} {
		srv.Advance(jobsTTL + time.Second)
		srv.Fail(http.StatusInternalServerError, path)
		checks, _ := c.Collect(context.Background(), d)
		for _, ch := range checks {
			if ch.Key == "pve:backup" && (len(ch.Jobs) != len(before.Jobs) || runs(ch) != runs(before)) {
				t.Errorf("%s failed: %d jobs with %d runs, want %d with %d", path, len(ch.Jobs), runs(ch), len(before.Jobs), runs(before))
			}
		}
	}
	// The next poll tries again: per node the tasks of the last 24 hours and those of the history.
	srv.SetHook(nil)
	n := srv.Requests("since=")
	collect(t, c, d)
	if got := srv.Requests("since=") - n; got != 6 {
		t.Errorf("%d task lists read, want 6 (failed history cached?)", got)
	}
}

// A backup storage that cannot be read must not make an older backup elsewhere count.
func TestGuestBackupStorageFailure(t *testing.T) {
	srv, c, d := setup(t)
	old := `{"data":[{"volid":"local:backup/x","vmid":100,"ctime":` + strconv.FormatInt(srv.Now().Add(-20*24*time.Hour).Unix(), 10) + `}]}`
	broken := func(w http.ResponseWriter, r *http.Request) bool {
		switch {
		case strings.Contains(r.URL.Path, "/storage/backup/content"):
			w.WriteHeader(http.StatusInternalServerError)
		case strings.Contains(r.URL.Path, "/pve1/storage/local/content"):
			_, _ = w.Write([]byte(old))
		default:
			return false
		}
		return true
	}
	check := func(when string) {
		t.Helper()
		checks, err := c.Collect(context.Background(), d)
		areas, ok := model.FailedPart(err)
		if !ok {
			t.Fatalf("%s: %v", when, err)
		}
		found := false
		for _, a := range areas {
			found = found || a.Prefix == "pve:bak:100"
		}
		for _, ch := range checks {
			if ch.Key == "pve:bak:100" && (ch.State != model.StateUnknown || len(ch.Metrics) != 0) || !found {
				t.Errorf("%s: %+v %v", when, ch, err)
			}
		}
	}
	srv.SetHook(broken)
	check("never read")
	srv.SetHook(nil)
	want(t, collect(t, c, d), "pve:bak:100", model.StateOK, "", "") // not cached
	srv.SetHook(broken)
	srv.Advance(guestBackupTTL + time.Second)
	checks, _ := c.Collect(context.Background(), d)
	for _, ch := range checks { // still fresh: a newer one changes nothing
		if ch.Key == "pve:bak:100" && ch.State != model.StateOK {
			t.Errorf("fresh: %+v", ch)
		}
	}
	srv.Advance(48 * time.Hour)
	check("read before")
	srv.SetHook(nil)
	collect(t, c, d)

	// The list of guests without a job: the last one stays, an unknown one is no "in order".
	srv.Advance(guestBackupTTL + time.Second)
	srv.Fail(http.StatusInternalServerError, "/not-backed-up")
	want(t, collect(t, c, d), "pve:bak:106", model.StateWarn, "", "")
	c.Forget(d.ID)
	checks, err := c.Collect(context.Background(), d)
	if areas, _ := model.FailedPart(err); len(areas) == 0 {
		t.Errorf("unknown job list: %v", err)
	}
	for _, ch := range checks {
		if strings.HasPrefix(ch.Key, "pve:bak:") && ch.State != model.StateUnknown {
			t.Errorf("unknown job list: %+v", ch)
		}
	}
}

// A storage that is switched off has a check of its own: no second alert, and guests with a fresh
// backup on another storage stay in order.
func TestGuestBackupStorageDown(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetStorageDown("backup", true)
	vol := func(vmid string, age time.Duration, verify string) string {
		return `{"volid":"local:backup/` + vmid + `","vmid":` + vmid + `,"ctime":` + strconv.FormatInt(srv.Now().Add(-age).Unix(), 10) +
			`,"verification":{"state":"` + verify + `"}}`
	}
	list := `{"data":[` + vol("100", 10*time.Hour, "ok") + `,` + vol("104", 72*time.Hour, "ok") + `,` + vol("200", 10*time.Hour, "failed") + `]}`
	srv.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		if !strings.Contains(r.URL.Path, "/pve1/storage/local/content") {
			return false
		}
		_, _ = w.Write([]byte(list))
		return true
	})
	checks, err := c.Collect(context.Background(), d)
	m := map[string]model.Check{}
	for _, ch := range checks {
		m[ch.Key] = ch
	}
	want(t, m, "pve:storage:pve1:backup", model.StateCrit, "", "")
	if ch := want(t, m, "pve:bak:100", model.StateOK, "", ""); !strings.HasSuffix(ch.Message, "auf local") {
		t.Errorf("fresh backup elsewhere: %+v", ch)
	}
	want(t, m, "pve:bak:104", model.StateUnknown, "", "") // the newer one may be on the other storage
	want(t, m, "pve:bak:200", model.StateUnknown, "", "") // so may a verified one
	areas, _ := model.FailedPart(err)
	if len(areas) == 0 {
		t.Fatal("no unread areas")
	}
	for _, a := range areas {
		if !a.Known || a.Prefix == "pve:bak:100" {
			t.Errorf("area %+v", a)
		}
	}
}

type panicking struct {
	http.RoundTripper
	path string
}

func (p panicking) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.Contains(r.URL.Path, p.path) {
		panic("odd answer")
	}
	return p.RoundTripper.RoundTrip(r)
}

// A panic while reading a node must not end the server.
func TestPanicInNodeDetails(t *testing.T) {
	_, c, d := setup(t)
	cl := c.clientFor(d)
	cl.http.Transport = panicking{cl.http.Transport, "/nodes/pve1/replication"}
	m := collectPartial(t, c, d, "pve:zfs:pve1:", "pve:disk:pve1:", "pve:repl:", "pve:cert:pve1", "pve:updates:pve1", "pve:backup")
	if ch := want(t, m, "pve:node:pve1", model.StateOK, "", ""); !strings.Contains(ch.Facts["Hinweis"], httpx.ErrPanic.Error()) {
		t.Errorf("node %+v", ch)
	}
	want(t, m, "pve:disk:pve3:sdc", model.StateOK, "", "")
}

func TestOddNumbers(t *testing.T) {
	var v struct {
		A, B num
		C    optNum
		D    errNum
	}
	if err := json.Unmarshal([]byte(`{"A":"Infinity","B":"NaN","C":"inf","D":"1e308K"}`), &v); err != nil {
		t.Fatal(err)
	}
	if v.A != 0 || v.B != 0 || v.C.OK || v.C.V != 0 || v.D != 0 {
		t.Errorf("%+v", v)
	}
}

func TestLongErrorTextIsCut(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetHook(func(w http.ResponseWriter, _ *http.Request) bool {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"message":"` + strings.Repeat("x", 1<<20) + `"}`))
		return true
	})
	if _, err := c.Collect(context.Background(), d); err == nil || len(err.Error()) > 1000 {
		t.Errorf("error of %d bytes", len(err.Error()))
	}

}
