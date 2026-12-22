package m365

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"pk95monitoring/internal/collect/partialtest"
	"pk95monitoring/internal/model"
)

func hasPrefix(cs []model.Check, prefix string) bool {
	for _, c := range cs {
		if strings.HasPrefix(c.Key, prefix) {
			return true
		}
	}
	return false
}

func TestFailedAreasArePartial(t *testing.T) {
	for _, tc := range []struct{ path, prefix, area string }{
		{"/v1.0/subscribedSkus", "m365:sku:", "Lizenzen"},
		{"/v1.0/directory/subscriptions", "m365:sku:", "Abonnements"},
		{"/v1.0/applications", "m365:app:", "App-Registrierungen"},
		{"page=2", "m365:app:", "App-Registrierungen"},
	} {
		c, g, d := newTest(t)
		now := time.Now()
		c.now = func() time.Time { return now }
		g.Fail(http.StatusTooManyRequests, tc.path)
		cs, err := c.Collect(context.Background(), d)
		partialtest.Want(t, err, tc.prefix)
		if hasPrefix(cs, tc.prefix) {
			t.Errorf("%s: checks of a failed area", tc.path)
		}
		if p := byKey(cs)["m365:perm"]; p.State != model.StateUnknown || !strings.Contains(p.Message, tc.area) {
			t.Errorf("%s: permissions %+v", tc.path, p)
		}

		// not cached: the next poll reads the area again, but not the ones it has
		domains := g.Requests("/v1.0/domains")
		g.SetHook(nil)
		cs, err = c.Collect(context.Background(), d)
		partialtest.Want(t, err)
		if m := byKey(cs); !hasPrefix(cs, tc.prefix) || m["m365:perm"].State != model.StateOK {
			t.Errorf("%s: still missing after the failure", tc.path)
		}
		if g.Requests("/v1.0/domains") != domains {
			t.Errorf("%s: a readable area was read again", tc.path)
		}

		// the cache expires while Graph fails
		now = now.Add(slowTTL + time.Minute)
		g.Fail(http.StatusBadGateway, tc.path)
		_, err = c.Collect(context.Background(), d)
		if tc.area == "Abonnements" { // the end dates are known
			partialtest.Want(t, err)
		} else {
			partialtest.Want(t, err, tc.prefix)
		}
	}
}

func TestDomainsStayWhenUnreadable(t *testing.T) {
	c, g, d := newTest(t)
	now := time.Now()
	c.now = func() time.Time { return now }
	g.Fail(http.StatusInternalServerError, "/v1.0/domains")
	cs, err := c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if tn := byKey(cs)["m365:tenant"]; tn.State != model.StateUnknown {
		t.Errorf("domains never read: %+v", tn)
	}
	g.SetHook(nil)
	mustCollect(t, c, d)
	now = now.Add(slowTTL + time.Minute)
	g.Fail(http.StatusInternalServerError, "/v1.0/domains")
	cs, err = c.Collect(context.Background(), d)
	partialtest.Want(t, err)
	if tn := byKey(cs)["m365:tenant"]; tn.State != model.StateWarn || !strings.Contains(tn.Message, "nicht verifiziert") {
		t.Errorf("the unverified domain is gone: %+v", tn)
	}
}

func TestHealthWithoutIssues(t *testing.T) {
	c, g, d := newTest(t)
	g.Fail(http.StatusInternalServerError, "/serviceAnnouncement/issues")
	if h := byKey(mustCollect(t, c, d))["m365:health"]; h.State != model.StateWarn || !strings.Contains(h.Message, "Exchange Online") {
		t.Errorf("known problem: %+v", h)
	}
	g.SetIncident(false)
	if h := byKey(mustCollect(t, c, d))["m365:health"]; h.State != model.StateUnknown {
		t.Errorf("no problem known: %+v", h)
	}
}

func TestClientSecretDoesNotFollowRedirects(t *testing.T) {
	var hits atomic.Int32
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hits.Add(1) }))
	t.Cleanup(other.Close)
	c, g, d := newTest(t)
	g.SetHook(func(w http.ResponseWriter, r *http.Request) bool {
		http.Redirect(w, r, other.URL+r.URL.Path, http.StatusTemporaryRedirect)
		return true
	})
	if _, err := c.Collect(context.Background(), d); err == nil || hits.Load() != 0 {
		t.Fatalf("sign-in redirected to another server: %v, %d requests", err, hits.Load())
	}
}

func TestManyAppsKeepTheOnesExpiringFirst(t *testing.T) {
	now := time.Now()
	var apps []application
	for i := range maxApps + 50 {
		apps = append(apps, application{AppID: fmt.Sprint(i), DisplayName: fmt.Sprint(i),
			Passwords: []credential{{End: now.Add(time.Duration(maxApps+50-i) * 24 * time.Hour).Format(time.RFC3339)}}})
	}
	cs, total := appChecks(apps, "", now)
	m := byKey(cs)
	if _, ok := m[fmt.Sprintf("m365:app:%d", maxApps+49)]; !ok || len(cs) != maxApps || total != maxApps+50 {
		t.Errorf("%d of %d apps, the one expiring first is listed: %v", len(cs), total, ok)
	}
	c, g, d := newTest(t)
	list := make([]string, len(apps))
	for i, a := range apps {
		list[i] = fmt.Sprintf(`{"appId":%q,"passwordCredentials":[{"endDateTime":%q}]}`, a.AppID, a.Passwords[0].End)
	}
	g.Answer("/v1.0/applications", `{"value":[`+strings.Join(list, ",")+`]}`)
	if h := byKey(mustCollect(t, c, d))["m365:tenant"].Facts["Hinweis"]; !strings.HasPrefix(h, "Nur die 300 von 350 ") {
		t.Errorf("hint %q", h)
	}
}

func TestConnectionTestReportsFailedAreas(t *testing.T) {
	c, g, d := newTest(t)
	g.Fail(http.StatusInternalServerError, "/v1.0/subscribedSkus")
	if res, err := c.Test(context.Background(), *d.M365); err == nil || !strings.Contains(err.Error(), "nicht lesbar: Lizenzen") {
		t.Errorf("test %+v %v", res, err)
	}
}
