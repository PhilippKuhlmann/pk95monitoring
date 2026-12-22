package veeam

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/collect/partialtest"
	"pk95monitoring/internal/model"
)

func TestRepositoryFailureIsPartial(t *testing.T) {
	srv, c, d := setup(t)
	for _, status := range []int{http.StatusInternalServerError, http.StatusTooManyRequests, 0} {
		srv.Fail(status, "/repositories/states")
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, "veeam:repo:")
		if m := byKey(checks); len(m) != 6 || m["veeam:job:a1f0c3e2-0004"].State != model.StateCrit {
			t.Errorf("status %d: the jobs are missing: %d checks", status, len(m))
		}
	}
	srv.Fail(http.StatusForbidden, "/repositories/states") // the role is not granted: a hint
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if h := byKey(checks)["veeam:server"].Facts["Hinweis"]; !strings.HasPrefix(h, "Repositories nicht lesbar: Keine Berechtigung") {
		t.Errorf("hint %q", h)
	}
}

// The repository is 99 % full although the backups on it only take up 30 %.
func TestRepositoryUsageIsCapacityMinusFree(t *testing.T) {
	srv, c, d := setup(t)
	srv.SetRepo("Repo NAS", 1000, 10, 300)
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	nas := byKey(checks)["veeam:repo:b2e1-0001"]
	if len(nas.Metrics) != 3 || nas.Metrics[0].Value != 99 || nas.Metrics[1].Value != 990*(1<<30) || nas.Message != "99 % belegt · 10 GiB frei von 1000 GiB" ||
		nas.Facts["Belegt durch Sicherungen"] != "300 GiB" {
		t.Errorf("repo %+v", nas)
	}
	if ch := repoCheck(repoState{ID: "x", Name: "x", Capacity: 1000}); len(ch.Metrics) != 0 || ch.Message != "Kapazität unbekannt" {
		t.Errorf("free space not reported: %+v", ch)
	}
}

func TestRunsSurviveFailedSessions(t *testing.T) {
	srv, c, d := setup(t)
	now := time.Now()
	c.now = func() time.Time { return now }
	const key = "veeam:job:a1f0c3e2-0001"
	runs := func() int {
		t.Helper()
		checks, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err)
		return len(byKey(checks)[key].Runs)
	}
	srv.Fail(http.StatusInternalServerError, "/sessions")
	if n := runs(); n != 0 {
		t.Fatalf("%d runs without sessions", n)
	}
	srv.SetHook(nil)
	if n := runs(); n != model.MaxJobRuns { // the failure must not be cached
		t.Fatalf("%d runs after the failure", n)
	}
	now = now.Add(sessionTTL + time.Minute)
	srv.Fail(http.StatusInternalServerError, "/sessions")
	if n := runs(); n != model.MaxJobRuns {
		t.Fatalf("%d runs when the sessions fail later", n)
	}
}

func TestCutListsAreShown(t *testing.T) {
	srv, c, d := setup(t)
	srv.Answer("/jobs/states", `{"data":[{"id":"a","name":"A","type":"Backup","status":"inactive"}],"pagination":{"total":1200}}`)
	checks, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if h := byKey(checks)["veeam:server"].Facts["Hinweis"]; h != "Nur 1 von 1200 Jobs ausgewertet" {
		t.Errorf("hint %q", h)
	}
}
