package pbs

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/collect/partialtest"
	"pk95monitoring/internal/model"
)

func hasPrefix(list []model.Check, prefix string) bool {
	for _, ch := range list {
		if strings.HasPrefix(ch.Key, prefix) {
			return true
		}
	}
	return false
}

func TestSnapshotFailureIsPartial(t *testing.T) {
	srv, c, d := setup(t)
	now := time.Now()
	c.now = func() time.Time { return now }
	for _, broken := range []string{"/admin/datastore/backup/snapshots", "/admin/datastore/backup/snapshots?ns=kunde-a", "/admin/datastore/backup/namespace"} {
		c.Forget(d.ID)
		srv.Fail(http.StatusInternalServerError, broken)
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, "pbs:verify:backup", "pbs:group:backup:")
		if hasPrefix(checks, "pbs:verify:backup") || hasPrefix(checks, "pbs:group:backup:") {
			t.Errorf("%s: checks of an incomplete list are shown", broken)
		}
		if m := byKey(checks); m["pbs:ds:backup"].State != model.StateOK || !hasPrefix(checks, "pbs:group:offsite:") || !hasPrefix(checks, "pbs:task:syncjob:") {
			t.Errorf("%s: the readable parts are missing", broken)
		}
	}

	// the failure is not cached: the next poll reads this datastore again, and only this one
	before := srv.Requests("/offsite/snapshots")
	srv.SetHook(nil)
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if m := byKey(checks); m["pbs:verify:backup"].State != model.StateCrit {
		t.Errorf("verification after the failure: %+v", m["pbs:verify:backup"])
	}
	if n := srv.Requests("/offsite/snapshots"); n != before {
		t.Errorf("the readable datastore was listed %d more times", n-before)
	}

	// a list within its time is used although the server would fail now, an expired one is not
	srv.Fail(http.StatusBadGateway, "/snapshots")
	_, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	now = now.Add(snapshotTTL + time.Minute)
	_, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err, "pbs:verify:backup", "pbs:group:backup:", "pbs:verify:offsite", "pbs:group:offsite:")

	// a missing permission is a lasting state, not a failed read
	srv.Fail(http.StatusForbidden, "/snapshots")
	_, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err)
}

func TestTaskFailureIsPartial(t *testing.T) {
	srv, c, d := setup(t)
	srv.Fail(http.StatusInternalServerError, "typefilter=syncjob")
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err, "pbs:task:syncjob:")
	if hasPrefix(checks, "pbs:task:syncjob:") || !hasPrefix(checks, "pbs:task:prunejob:") {
		t.Error("only the sync jobs must be missing")
	}
	srv.Fail(http.StatusInternalServerError, "/tasks")
	checks, err = c.Collect(context.Background(), d)
	var want []string
	for typ := range taskKinds {
		want = append(want, "pbs:task:"+typ+":")
	}
	partialtest.Want(t, err, want...)
	if ch := byKey(checks)["pbs:tasks"]; ch.State != model.StateUnknown {
		t.Errorf("tasks %+v", ch)
	}
}

func TestBackupTasksDoNotHideJobs(t *testing.T) {
	srv, c, d := setup(t)
	srv.AddTasks(2500)
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	m := byKey(checks)
	if s := m["pbs:task:syncjob:backup:offsite:s-nightly"]; s.State != model.StateCrit {
		t.Errorf("failed sync job behind 2500 backup tasks: %+v", s)
	}
	if s := m["pbs:server"]; s.Facts["Hinweis"] != "" {
		t.Errorf("nothing was cut: %+v", s.Facts)
	}
}

func TestCutListsAreShown(t *testing.T) {
	srv, c, d := setup(t)
	ns := make([]string, 30)
	for i := range ns {
		ns[i] = fmt.Sprintf("kunde-%02d", i)
	}
	srv.SetNamespaces("backup", ns)
	list := make([]string, maxTasks)
	for i := range list {
		list[i] = fmt.Sprintf(`{"upid":"U%d","worker_type":"prune","worker_id":"x","starttime":1,"endtime":%d,"status":"OK"}`, i, 2+i)
	}
	srv.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		if r.URL.Query().Get("typefilter") != "prune" {
			return false
		}
		fmt.Fprintf(w, `{"data":[%s]}`, strings.Join(list, ","))
		return true
	})
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	m := byKey(checks)
	if h := m["pbs:ds:backup"].Facts["Hinweis"]; h != "Nur 20 von 31 Namespaces ausgewertet" {
		t.Errorf("namespace hint %q", h)
	}
	if h := m["pbs:ds:offsite"].Facts["Hinweis"]; h != "" {
		t.Errorf("hint without a cut: %q", h)
	}
	if h := m["pbs:server"].Facts["Hinweis"]; !strings.HasSuffix(h, ": Prune") {
		t.Errorf("task hint %q", h)
	}
}

func TestOddAnswers(t *testing.T) {
	srv, c, d := setup(t)
	srv.Answer("/datastore-usage", `{"data":[{"store":"backup","total":"Inf","used":"NaN","avail":"-Infinity"}]}`)
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if ds := byKey(checks)["pbs:ds:backup"]; ds.State != model.StateUnknown || len(ds.Metrics) != 0 {
		t.Errorf("infinite size: %+v", ds)
	}
	srv.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		w.WriteHeader(http.StatusInternalServerError)
		fmt.Fprintf(w, `{"message":%q}`, strings.Repeat("x", 1<<20))
		return true
	})
	if _, err := c.Collect(context.Background(), d); err == nil || len(err.Error()) > 1000 {
		t.Errorf("error message of %d bytes", len(err.Error()))
	}
}
