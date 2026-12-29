// Package veeam polls Veeam Backup & Replication 12 or newer over its REST API (HTTPS, port
// 9419): the server version, the state of every job (last result, last and next run, the
// latest runs from the job sessions) and the fill level of the backup repositories.
package veeam

import (
	"cmp"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/collect/httpx"
	"pk95monitoring/internal/model"
	"pk95monitoring/internal/netguard"
	"pk95monitoring/internal/usual"
)

// DefaultPort is the port of the Veeam REST API.
const DefaultPort = 9419

// apiVersion is sent with every request; Veeam 12.0 and newer accept it.
const apiVersion = "1.1-rev0"

const requestTimeout = 30 * time.Second

// Collector polls Veeam servers. It keeps a token per device between polls.
type Collector struct {
	mu       sync.Mutex
	now      func() time.Time
	clients  map[string]*client
	sessions map[string]sessionCache // device ID -> latest runs per job
}

// sessionCache holds the runs per job ID read from the sessions at a time.
type sessionCache struct {
	at   time.Time
	runs map[string][]model.JobRun
	secs map[string][]float64 // durations of the successful runs per job ID, newest first
}

const (
	// sessionWindow is how far back job sessions are read for the latest runs of a job.
	sessionWindow = 35 * 24 * time.Hour
	// sessionTTL is how often the sessions are read again.
	sessionTTL = 10 * time.Minute
	// maxItems is how many jobs and repositories are read.
	maxItems = 1000
)

// New returns a Collector.
func New() *Collector {
	return &Collector{now: time.Now, clients: map[string]*client{}, sessions: map[string]sessionCache{}}
}

// Forget drops the connection of a device (deleted or changed).
func (c *Collector) Forget(deviceID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if cl := c.clients[deviceID]; cl != nil {
		cl.http.CloseIdleConnections()
	}
	delete(c.clients, deviceID)
	delete(c.sessions, deviceID)
}

type client struct {
	base    string
	user    string
	pass    string
	http    *http.Client
	sig     string
	mu      sync.Mutex
	token   string
	expires time.Time
}

func port(p int) int {
	if p <= 0 {
		return DefaultPort
	}
	return p
}

// normFingerprint is a SHA-256 fingerprint as lower-case hex without separators.
func normFingerprint(f string) string {
	return strings.ToLower(strings.NewReplacer(":", "", " ", "", "-", "").Replace(strings.TrimSpace(f)))
}

func newClient(host string, cfg model.VeeamConfig) *client {
	tr := &http.Transport{Proxy: nil, TLSHandshakeTimeout: 10 * time.Second, IdleConnTimeout: 90 * time.Second,
		DialContext: netguard.DialContext(&net.Dialer{Timeout: 8 * time.Second}), TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}}
	if want := normFingerprint(cfg.Fingerprint); want != "" {
		tr.TLSClientConfig.InsecureSkipVerify = true //nolint:gosec // verified below by pinning
		tr.TLSClientConfig.VerifyPeerCertificate = func(raw [][]byte, _ [][]*x509.Certificate) error {
			if len(raw) == 0 {
				return errors.New("kein Zertifikat")
			}
			sum := sha256.Sum256(raw[0])
			if hex.EncodeToString(sum[:]) != want {
				return errors.New("Zertifikat passt nicht zum hinterlegten Fingerabdruck")
			}
			return nil
		}
	}
	p := port(cfg.Port)
	return &client{base: "https://" + net.JoinHostPort(host, strconv.Itoa(p)), user: strings.TrimSpace(cfg.Username), pass: cfg.Password,
		http: &http.Client{Transport: tr, Timeout: requestTimeout, CheckRedirect: httpx.SameOrigin},
		sig:  strings.Join([]string{host, strconv.Itoa(p), cfg.Username, cfg.Password, normFingerprint(cfg.Fingerprint)}, "\x00")}
}

func (c *Collector) clientFor(d model.Device) *client {
	c.mu.Lock()
	defer c.mu.Unlock()
	cl := newClient(d.Host, *d.Veeam)
	if old := c.clients[d.ID]; old != nil {
		if old.sig == cl.sig {
			return old
		}
		old.http.CloseIdleConnections()
	}
	c.clients[d.ID] = cl
	return cl
}

// friendly turns transport errors into German messages.
func friendly(err error) error {
	var cert *tls.CertificateVerificationError
	switch {
	case err == nil:
		return nil
	case errors.As(err, &cert) || strings.Contains(err.Error(), "certificate") || strings.Contains(err.Error(), "Fingerabdruck"):
		return errors.New("Zertifikat nicht vertrauenswürdig – Fingerabdruck des Veeam-Servers übernehmen (" + err.Error() + ")")
	case strings.Contains(err.Error(), "connection refused"):
		return errors.New("Verbindung abgelehnt – läuft der Veeam-REST-Dienst (Port 9419)?")
	case strings.Contains(err.Error(), "Client.Timeout") || strings.Contains(err.Error(), "i/o timeout"):
		return errors.New("Zeitüberschreitung – Host und Port 9419 erreichbar (Firewall)?")
	}
	return err
}

type apiError struct {
	status int
	msg    string
}

func (e *apiError) Error() string {
	switch e.status {
	case http.StatusUnauthorized:
		return "Anmeldung abgelehnt – Benutzer und Kennwort prüfen"
	case http.StatusForbidden:
		return "Keine Berechtigung – der Benutzer braucht in Veeam mindestens die Rolle „Restore Operator“"
	}
	if e.msg != "" {
		return fmt.Sprintf("Veeam antwortet mit HTTP %d: %s", e.status, e.msg)
	}
	return fmt.Sprintf("Veeam antwortet mit HTTP %d", e.status)
}

func readErr(resp *http.Response) error {
	var body struct {
		Message string `json:"message"`
	}
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	_ = json.Unmarshal(b, &body)
	return &apiError{status: resp.StatusCode, msg: httpx.Clip(body.Message)}
}

// login gets a token (password grant).
func (cl *client) login(ctx context.Context) error {
	form := url.Values{"grant_type": {"password"}, "username": {cl.user}, "password": {cl.pass}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, cl.base+"/api/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("x-api-version", apiVersion)
	resp, err := cl.http.Do(req)
	if err != nil {
		return friendly(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnauthorized {
		return &apiError{status: http.StatusUnauthorized}
	}
	if resp.StatusCode != http.StatusOK {
		return readErr(resp)
	}
	var tok struct {
		Token   string `json:"access_token"`
		Expires int    `json:"expires_in"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&tok); err != nil || tok.Token == "" {
		return errors.New("Antwort der Anmeldung nicht lesbar – ist das wirklich die Veeam-REST-API?")
	}
	cl.token, cl.expires = tok.Token, time.Now().Add(time.Duration(max(60, tok.Expires-60))*time.Second)
	return nil
}

// get calls GET path (with a fresh token when needed) and decodes the answer.
func (cl *client) get(ctx context.Context, path string, out any) error {
	cl.mu.Lock()
	defer cl.mu.Unlock()
	for attempt := 0; ; attempt++ {
		if cl.token == "" || time.Now().After(cl.expires) {
			if err := cl.login(ctx); err != nil {
				return err
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, cl.base+path, nil)
		if err != nil {
			return err
		}
		req.Header.Set("x-api-version", apiVersion)
		req.Header.Set("Authorization", "Bearer "+cl.token)
		req.Header.Set("Accept", "application/json")
		resp, err := cl.http.Do(req)
		if err != nil {
			return friendly(err)
		}
		if resp.StatusCode == http.StatusUnauthorized && attempt == 0 {
			resp.Body.Close()
			cl.token = "" // expired early: log in again once
			continue
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return readErr(resp)
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(out); err != nil {
			return fmt.Errorf("Antwort von %s nicht lesbar: %w", path, err)
		}
		return nil
	}
}

type serverInfo struct {
	Name         string `json:"name"`
	BuildVersion string `json:"buildVersion"`
	Database     string `json:"databaseVendor"`
}

type jobState struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Type       string `json:"type"`
	Status     string `json:"status"` // running, inactive, disabled
	LastRun    string `json:"lastRun"`
	NextRun    string `json:"nextRun"`
	LastResult string `json:"lastResult"` // None, Success, Warning, Failed
	Workload   string `json:"workload"`
	Objects    int    `json:"objectsCount"`
	Repository string `json:"repositoryName"`
}

type repoState struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	HostName string   `json:"hostName"`
	Path     string   `json:"path"`
	Capacity float64  `json:"capacityGB"`
	Free     *float64 `json:"freeGB"`
	Used     float64  `json:"usedSpaceGB"` // by the backups, not everything on the volume
}

type page[T any] struct {
	Data       []T `json:"data"`
	Pagination struct {
		Total int `json:"total"`
	} `json:"pagination"`
}

// cut describes a list that is longer than what was read ("" when it is complete).
func (p page[T]) cut(what string) string {
	if p.Pagination.Total <= len(p.Data) {
		return ""
	}
	return fmt.Sprintf("Nur %d von %d %s ausgewertet", len(p.Data), p.Pagination.Total, what)
}

// unavailable reports whether err means that the user may not read something or the server
// does not have it (older version): a lasting state, unlike a failed read.
func unavailable(err error) bool {
	var ae *apiError
	return errors.As(err, &ae) && (ae.status == http.StatusForbidden || ae.status == http.StatusNotFound || ae.status == http.StatusNotImplemented)
}

// Collect polls one Veeam server. It returns an error when the server cannot be reached or
// the login fails; a failing repository list is reported as a *model.Partial along with the
// other checks.
func (c *Collector) Collect(ctx context.Context, d model.Device) ([]model.Check, error) {
	if d.Veeam == nil || strings.TrimSpace(d.Veeam.Username) == "" {
		return nil, errors.New("Veeam-Zugang fehlt (Benutzer und Kennwort)")
	}
	if strings.TrimSpace(d.Host) == "" {
		return nil, errors.New("Host fehlt")
	}
	cl := c.clientFor(d)
	var info serverInfo
	if err := cl.get(ctx, "/api/v1/serverInfo", &info); err != nil {
		return nil, err
	}
	var jobs page[jobState]
	if err := cl.get(ctx, "/api/v1/jobs/states?limit="+strconv.Itoa(maxItems), &jobs); err != nil {
		return nil, err
	}
	now := c.now()
	runs, secs := c.jobRuns(ctx, cl, d.ID, now)
	server := serverCheck(info, len(jobs.Data))
	checks := []model.Check{server}
	for _, j := range jobs.Data {
		ch := jobCheck(j, now)
		ch.Runs = slices.Clone(runs[j.ID])
		durationNote(&ch, j, secs[j.ID])
		checks = append(checks, ch)
	}
	var part model.Partial
	var repos page[repoState]
	hints := []string{jobs.cut("Jobs")}
	switch err := cl.get(ctx, "/api/v1/backupInfrastructure/repositories/states?limit="+strconv.Itoa(maxItems), &repos); {
	case err == nil:
		for _, r := range repos.Data {
			checks = append(checks, repoCheck(r))
		}
		hints = append(hints, repos.cut("Repositories"))
	case unavailable(err):
		hints = append(hints, "Repositories nicht lesbar: "+err.Error())
	default:
		part.Add(fmt.Errorf("Repositories: %w", err), "veeam:repo:")
	}
	if h := strings.Join(slices.DeleteFunc(hints, func(s string) bool { return s == "" }), " · "); h != "" {
		server.Facts["Hinweis"] = h
	}
	return checks, part.Err()
}

type session struct {
	JobID        string `json:"jobId"`
	ParentID     string `json:"parentSessionId"`
	CreationTime string `json:"creationTime"`
	EndTime      string `json:"endTime"`
	State        string `json:"state"` // Stopped when finished
	Result       struct {
		Result  string `json:"result"` // Success, Warning, Failed, None
		Message string `json:"message"`
	} `json:"result"`
}

// jobRuns returns the latest finished runs per job ID (oldest first, at most
// model.MaxJobRuns), read from the sessions of the last sessionWindow every sessionTTL. If
// the server does not offer the sessions (older version, no permission), the jobs have no
// runs; after a failed read the last known runs stay and the next poll tries again.
// secs are the durations of all successful runs in the window, newest first.
func (c *Collector) jobRuns(ctx context.Context, cl *client, devID string, now time.Time) (runs map[string][]model.JobRun, secs map[string][]float64) {
	c.mu.Lock()
	sc, ok := c.sessions[devID]
	c.mu.Unlock()
	if ok && now.Sub(sc.at) < sessionTTL {
		return sc.runs, sc.secs
	}
	q := url.Values{"createdAfterFilter": {now.Add(-sessionWindow).UTC().Format(time.RFC3339)},
		"orderColumn": {"CreationTime"}, "orderAsc": {"false"}, "limit": {"5000"}}
	var list page[session]
	if err := cl.get(ctx, "/api/v1/sessions?"+q.Encode(), &list); err != nil && !unavailable(err) {
		return sc.runs, sc.secs
	}
	sc = sessionCache{at: now}
	sc.runs, sc.secs = runsOf(list.Data)
	c.mu.Lock()
	c.sessions[devID] = sc
	c.mu.Unlock()
	return sc.runs, sc.secs
}

// durationNote adds how long the latest successful run took, and a hint when that is much longer than
// usual. Backup copies are left out: such a session lasts until the next one, not as long as the work.
func durationNote(ch *model.Check, j jobState, secs []float64) {
	if len(secs) == 0 || j.Type == "BackupCopy" || strings.EqualFold(j.Status, "disabled") {
		return
	}
	ch.Metrics = append(ch.Metrics, model.Metric{Name: "backup.duration", Instance: j.Name, Value: secs[0], Unit: "s"})
	ch.Facts["Dauer"] = usual.Span(secs[0])
	pct, med, ok := usual.Longer(secs[0], secs[1:])
	if !ok {
		return
	}
	ch.Metrics = append(ch.Metrics, model.Metric{Name: "backup.longer", Instance: j.Name, Value: math.Round(pct), Unit: "%"})
	ch.Facts["Übliche Dauer"] = usual.Span(med)
	if pct >= usual.MuchLonger {
		if ch.State == model.StateOK {
			ch.State = model.StateInfo
		}
		ch.Message += " · dauerte " + usual.Span(secs[0]) + " statt üblich " + usual.Span(med)
	}
}

// runsOf turns sessions (any order) into the latest finished runs per job, oldest first.
// Child sessions (one per machine of an agent policy) are left out. secs are the durations of the
// successful ones, newest first.
func runsOf(list []session) (out map[string][]model.JobRun, secs map[string][]float64) {
	out, secs = map[string][]model.JobRun{}, map[string][]float64{}
	for _, s := range list {
		start, end := parseTime(s.CreationTime), parseTime(s.EndTime)
		if s.JobID == "" || s.ParentID != "" || start.IsZero() || !strings.EqualFold(s.State, "Stopped") {
			continue
		}
		r := model.JobRun{Start: start.Unix(), State: model.StateOK, Message: "Erfolgreich"}
		if !end.IsZero() {
			r.End = end.Unix()
		}
		switch s.Result.Result {
		case "Warning":
			r.State, r.Message = model.StateWarn, "Mit Warnungen"
		case "Failed":
			r.State, r.Message = model.StateCrit, "Fehlgeschlagen"
		case "Success":
		default:
			r.State, r.Message = model.StateUnknown, "Ohne Ergebnis"
		}
		if m := strings.TrimSpace(s.Result.Message); m != "" && r.State != model.StateOK {
			r.Message += ": " + firstLine(m)
		}
		out[s.JobID] = append(out[s.JobID], r)
	}
	for id, rs := range out {
		slices.SortFunc(rs, func(a, b model.JobRun) int { return cmp.Compare(a.Start, b.Start) })
		for _, r := range slices.Backward(rs) {
			if r.End > r.Start && (r.State == model.StateOK || r.State == model.StateWarn) {
				secs[id] = append(secs[id], float64(r.End-r.Start))
			}
		}
		if len(rs) > model.MaxJobRuns {
			rs = rs[len(rs)-model.MaxJobRuns:]
		}
		out[id] = rs
	}
	return out, secs
}

func firstLine(s string) string {
	s, _, _ = strings.Cut(s, "\n")
	if r := []rune(s); len(r) > 200 {
		s = string(r[:200]) + "…"
	}
	return strings.TrimSpace(s)
}

// TestResult is the answer of a connection test.
type TestResult struct {
	Version string   `json:"version"`
	Name    string   `json:"name"`
	Jobs    []string `json:"jobs"` // job names
}

// Test logs in and lists the jobs.
func Test(ctx context.Context, host string, cfg model.VeeamConfig) (TestResult, error) {
	cl := newClient(host, cfg)
	defer cl.http.CloseIdleConnections()
	var info serverInfo
	if err := cl.get(ctx, "/api/v1/serverInfo", &info); err != nil {
		return TestResult{}, err
	}
	var jobs page[jobState]
	if err := cl.get(ctx, "/api/v1/jobs/states?limit="+strconv.Itoa(maxItems), &jobs); err != nil {
		return TestResult{}, err
	}
	res := TestResult{Version: info.BuildVersion, Name: info.Name, Jobs: []string{}}
	for _, j := range jobs.Data {
		res.Jobs = append(res.Jobs, j.Name)
	}
	return res, nil
}

func serverCheck(info serverInfo, jobs int) model.Check {
	ch := model.Check{Key: "veeam:server", Name: "Veeam-Server", Group: "Server", State: model.StateOK,
		Message: "Veeam Backup & Replication " + info.BuildVersion + " · " + strconv.Itoa(jobs) + " Jobs",
		Facts:   map[string]string{"Version": info.BuildVersion}}
	if info.Name != "" {
		ch.Facts["Name"] = info.Name
	}
	if info.Database != "" {
		ch.Facts["Datenbank"] = info.Database
	}
	return ch
}

var jobTypes = map[string]string{
	"Backup": "VM-Sicherung", "BackupCopy": "Sicherungskopie", "Replica": "Replikation", "EntraIDTenantBackup": "Entra ID",
	"WindowsAgentBackup": "Agent (Windows)", "LinuxAgentBackup": "Agent (Linux)", "WindowsAgentBackupWorkstationPolicy": "Agent-Richtlinie (Windows)",
	"LinuxAgentBackupWorkstationPolicy": "Agent-Richtlinie (Linux)", "FileBackup": "Dateifreigaben", "ObjectStorageBackup": "Objektspeicher",
	"SureBackup": "SureBackup", "CloudDirectorBackup": "Cloud Director",
}

func parseTime(s string) time.Time {
	if s == "" {
		return time.Time{}
	}
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil || t.Year() < 2000 {
		return time.Time{}
	}
	return t
}

func fmtTime(t time.Time) string { return t.Local().Format("02.01.2006 15:04") }

func fmtAge(d time.Duration) string {
	switch {
	case d >= 48*time.Hour:
		return strconv.Itoa(int(d.Hours()/24)) + " Tagen"
	case d >= 24*time.Hour:
		return "1 Tag"
	case d >= time.Hour:
		return strconv.Itoa(int(d.Hours())) + " Std."
	}
	return strconv.Itoa(int(d.Minutes())) + " Min."
}

// overdueAfter: a scheduled run this long in the past that did not start is reported.
const overdueAfter = 2 * time.Hour

// jobCheck turns a job state into the check "veeam:job:<id>": the last result decides (Failed
// crit, Warning warn), a scheduled run that did not start is a warning. The metric job.age is
// the age of the last run in hours.
func jobCheck(j jobState, now time.Time) model.Check {
	ch := model.Check{Key: "veeam:job:" + j.ID, Name: j.Name, Group: "Jobs", State: model.StateOK, Facts: map[string]string{}}
	typ := jobTypes[j.Type]
	if typ == "" {
		typ = j.Type
	}
	ch.Facts["Typ"] = typ
	if j.Repository != "" {
		ch.Facts["Ziel"] = j.Repository
	}
	if j.Objects > 0 {
		ch.Facts["Objekte"] = strconv.Itoa(j.Objects)
	}
	last, next := parseTime(j.LastRun), parseTime(j.NextRun)
	if !last.IsZero() {
		ch.Facts["Letzter Lauf"] = fmtTime(last)
		ch.Metrics = []model.Metric{{Name: "job.age", Instance: j.Name, Value: max(0, float64(int(now.Sub(last).Minutes()))/60), Unit: "h"}}
	}
	if !next.IsZero() {
		ch.Facts["Nächster Lauf"] = fmtTime(next)
	}
	result := map[string]string{"Success": "Erfolgreich", "Warning": "Mit Warnungen", "Failed": "Fehlgeschlagen"}[j.LastResult]
	if result != "" {
		ch.Facts["Ergebnis"] = result
	}
	if strings.EqualFold(j.Status, "disabled") {
		ch.Message = "Deaktiviert"
		if result != "" {
			ch.Message += " · zuletzt " + strings.ToLower(result)
		}
		ch.Metrics = nil
		return ch
	}
	var parts []string
	switch {
	case strings.EqualFold(j.Status, "running"):
		parts = append(parts, "Läuft gerade")
		if result != "" {
			parts = append(parts, "zuletzt "+strings.ToLower(result))
		}
	case result != "":
		parts = append(parts, result)
	default:
		parts = append(parts, "Noch nicht gelaufen")
	}
	if !last.IsZero() {
		parts = append(parts, fmtTime(last)+" (vor "+fmtAge(now.Sub(last))+")")
	}
	if !next.IsZero() && next.After(now) {
		parts = append(parts, "nächster Lauf "+fmtTime(next))
	}
	ch.Message = strings.Join(parts, " · ")
	switch j.LastResult {
	case "Failed":
		ch.State = model.StateCrit
	case "Warning":
		ch.State = model.StateWarn
	}
	if !next.IsZero() && now.Sub(next) > overdueAfter && !strings.EqualFold(j.Status, "running") {
		ch.State = model.Worst(ch.State, model.StateWarn)
		ch.Message = "Geplanter Lauf am " + fmtTime(next) + " ist nicht gestartet · " + ch.Message
	}
	return ch
}

// repoCheck turns a repository into "veeam:repo:<id>" with its fill level (storage.usage);
// repositories without a known capacity (object storage) have no metrics. The fill level is
// capacity minus free space: usedSpaceGB only counts the backups, not what else is on the volume.
func repoCheck(r repoState) model.Check {
	ch := model.Check{Key: "veeam:repo:" + r.ID, Name: "Repository " + r.Name, Group: "Repositories", State: model.StateOK, Facts: map[string]string{}}
	if r.Path != "" {
		ch.Facts["Pfad"] = r.Path
	}
	if r.HostName != "" {
		ch.Facts["Host"] = r.HostName
	}
	if r.Type != "" {
		ch.Facts["Typ"] = r.Type
	}
	if r.Used > 0 {
		ch.Facts["Belegt durch Sicherungen"] = fmtGiB(r.Used)
	}
	if r.Capacity <= 0 || r.Free == nil {
		ch.Message = "Kapazität unbekannt"
		return ch
	}
	free := min(max(*r.Free, 0), r.Capacity)
	used := r.Capacity - free
	gb := float64(1 << 30)
	usage := 100 * used / r.Capacity
	ch.Metrics = []model.Metric{{Name: "storage.usage", Instance: r.Name, Value: float64(int(usage*100)) / 100, Unit: "%"},
		{Name: "storage.used", Instance: r.Name, Value: used * gb, Unit: "B"}, {Name: "storage.total", Instance: r.Name, Value: r.Capacity * gb, Unit: "B"}}
	ch.Message = fmt.Sprintf("%.0f %% belegt · %s frei von %s", usage, fmtGiB(free), fmtGiB(r.Capacity))
	return ch
}

func fmtGiB(v float64) string {
	if v >= 1024 {
		return strings.Replace(fmt.Sprintf("%.1f TiB", v/1024), ".", ",", 1)
	}
	return fmt.Sprintf("%.0f GiB", v)
}
