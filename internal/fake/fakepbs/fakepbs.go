// Package fakepbs simulates the REST API of Proxmox Backup Server 3 (version, datastore usage,
// namespaces, snapshots, tasks) for tests and the demo. It must not import core.
package fakepbs

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"pk95monitoring/internal/fake/fakehook"
	"pk95monitoring/internal/model"
)

// Token of the simulated server.
const (
	TokenID = "monitoring@pbs!pk95"
	Secret  = "c0ffee00-1234-4abc-9def-0123456789ab"
)

// Store is a simulated datastore. FullInDays > 0: it grows steadily and is full in that many
// days (sent as PBS's "estimated-full-date" too; the demo back-fills the trend, see Growth).
type Store struct {
	Name              string
	TotalGiB, UsedGiB float64
	FullInDays        int
	Namespaces        []string // besides the root namespace
	Error             string
	// Removable is a removable datastore (USB disk); Unplugged: its disk is not attached.
	Removable, Unplugged bool
}

// Snapshot is a simulated snapshot; times are relative to the last full hour.
type Snapshot struct {
	Store, NS, Type, ID, Comment string
	Ago                          time.Duration
	SizeGiB                      float64
	Verify                       string // "", "ok", "failed"
}

// Task is a simulated task.
type Task struct {
	Type, ID, Status string
	Ago              time.Duration
	Running          bool
}

// Server is the fake PBS API.
type Server struct {
	fakehook.Hook // tests break single requests with it

	mu     sync.Mutex
	srv    *httptest.Server
	stores []Store
	snaps  []Snapshot
	tasks  []Task
	now    func() time.Time
}

// New starts the server with two datastores, VM, container and host backups (one group whose
// newest snapshot failed verification), and jobs (a failed sync job, a prune job with warnings).
func New() *Server {
	s := &Server{now: time.Now}
	s.stores = []Store{
		{Name: "backup", TotalGiB: 7450, UsedGiB: 5120, FullInDays: 120, Namespaces: []string{"kunde-a"}},
		{Name: "offsite", TotalGiB: 3725, UsedGiB: 3390, FullInDays: 18},
		{Name: "usb-wechsel", TotalGiB: 1863, UsedGiB: 640, Removable: true, Unplugged: true},
	}
	day := 24 * time.Hour
	for _, g := range []struct {
		store, ns, typ, id, comment string
		ago                         time.Duration
		size                        float64
		verify                      string
		count                       int
	}{
		{"backup", "", "vm", "100", "dc01", 3 * time.Hour, 64, "ok", 14},
		{"backup", "", "vm", "101", "fileserver", 3 * time.Hour, 512, "failed", 14},
		{"backup", "", "ct", "200", "proxy", 3 * time.Hour, 4, "ok", 14},
		{"backup", "", "host", "nas01", "", 26 * time.Hour, 220, "", 7},
		{"backup", "kunde-a", "vm", "100", "app01", 5 * time.Hour, 48, "ok", 7},
		{"offsite", "", "vm", "100", "dc01", 20 * time.Hour, 64, "ok", 4},
		{"offsite", "", "vm", "101", "fileserver", 20 * time.Hour, 512, "", 4},
		{"offsite", "", "host", "laptop-gf", "", 9 * day, 80, "ok", 3},
	} {
		for i := range g.count {
			v := "ok"
			if i == 0 {
				v = g.verify
			}
			s.snaps = append(s.snaps, Snapshot{Store: g.store, NS: g.ns, Type: g.typ, ID: g.id, Comment: g.comment,
				Ago: g.ago + time.Duration(i)*day, SizeGiB: g.size, Verify: v})
		}
	}
	s.tasks = []Task{
		{Type: "verificationjob", ID: "backup:v-daily", Status: "OK", Ago: 2 * time.Hour},
		{Type: "verificationjob", ID: "backup:v-daily", Status: "OK", Ago: 26 * time.Hour},
		{Type: "syncjob", ID: "backup:offsite:s-nightly", Status: "connection error: Connection timed out (os error 110)", Ago: 4 * time.Hour},
		{Type: "syncjob", ID: "backup:offsite:s-nightly", Status: "OK", Ago: 28 * time.Hour},
		{Type: "prunejob", ID: "backup:p-daily", Status: "WARNINGS: 1", Ago: 5 * time.Hour},
		{Type: "garbage_collection", ID: "backup", Status: "OK", Ago: 30 * time.Hour},
		{Type: "garbage_collection", ID: "offsite", Status: "OK", Ago: 50 * time.Hour},
		{Type: "garbage_collection", ID: "offsite", Running: true},
		{Type: "backup", ID: "backup:vm/100", Status: "OK", Ago: 3 * time.Hour},
	}
	// earlier nights of the daily jobs (their runs); the sync failed once 4 nights ago
	for n := 2; n <= 6; n++ {
		ago := time.Duration(n-1) * day
		sync := "OK"
		if n == 4 {
			sync = "connection error: Connection refused (os error 111)"
		}
		s.tasks = append(s.tasks,
			Task{Type: "verificationjob", ID: "backup:v-daily", Status: "OK", Ago: 26*time.Hour + ago},
			Task{Type: "syncjob", ID: "backup:offsite:s-nightly", Status: sync, Ago: 28*time.Hour + ago},
			Task{Type: "prunejob", ID: "backup:p-daily", Status: "OK", Ago: 5*time.Hour + ago})
	}
	s.srv = httptest.NewTLSServer(http.HandlerFunc(s.handle))
	return s
}

// Growth returns the growth of the datastores that fill up, in percentage points per day by
// store name.
func (s *Server) Growth() map[string]float64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[string]float64{}
	for _, st := range s.stores {
		if st.FullInDays > 0 && st.TotalGiB > 0 {
			out[st.Name] = (100 - 100*st.UsedGiB/st.TotalGiB) / float64(st.FullInDays)
		}
	}
	return out
}

// Close stops the server.
func (s *Server) Close() { s.srv.Close() }

// Host returns the address of the server.
func (s *Server) Host() string {
	h, _, _ := net.SplitHostPort(s.srv.Listener.Addr().String())
	return h
}

// Port returns the port of the server.
func (s *Server) Port() int {
	_, p, _ := net.SplitHostPort(s.srv.Listener.Addr().String())
	n, _ := strconv.Atoi(p)
	return n
}

// Fingerprint returns the SHA-256 fingerprint of the server certificate with colons, as the
// PBS dashboard shows it.
func (s *Server) Fingerprint() string {
	sum := sha256.Sum256(s.srv.Certificate().Raw)
	h := hex.EncodeToString(sum[:])
	parts := make([]string, 0, len(h)/2)
	for i := 0; i < len(h); i += 2 {
		parts = append(parts, h[i:i+2])
	}
	return strings.Join(parts, ":")
}

// Config returns a working configuration.
func (s *Server) Config() model.PBSConfig {
	return model.PBSConfig{Port: s.Port(), TokenID: TokenID, Secret: Secret, Fingerprint: s.Fingerprint()}
}

// SetPlugged attaches (true) or detaches the disk of a removable datastore.
func (s *Server) SetPlugged(store string, plugged bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.stores {
		if s.stores[i].Name == store {
			s.stores[i].Unplugged = !plugged
		}
	}
}

// SetTaskStatus sets the status of the newest finished task of a job (type and ID).
func (s *Server) SetTaskStatus(typ, id, status string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.tasks {
		if s.tasks[i].Type == typ && s.tasks[i].ID == id && !s.tasks[i].Running {
			s.tasks[i].Status = status
			return
		}
	}
}

// AddTasks adds n finished backup tasks of the last hours, newer than all other tasks.
func (s *Server) AddTasks(n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range n {
		s.tasks = append(s.tasks, Task{Type: "backup", ID: fmt.Sprintf("backup:vm/%d", 1000+i), Status: "OK", Ago: time.Minute})
	}
}

// SetNamespaces replaces the namespaces of a datastore.
func (s *Server) SetNamespaces(store string, ns []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.stores {
		if s.stores[i].Name == store {
			s.stores[i].Namespaces = ns
		}
	}
}

// byAge returns the indexes of the tasks, newest first (running ones before all others).
func (s *Server) byAge() []int {
	ix := make([]int, len(s.tasks))
	for i := range ix {
		ix[i] = i
	}
	slices.SortStableFunc(ix, func(a, b int) int { return cmp.Compare(s.tasks[a].Ago, s.tasks[b].Ago) })
	return ix
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func data(w http.ResponseWriter, v any) { writeJSON(w, http.StatusOK, map[string]any{"data": v}) }

const gib = 1 << 30

func (s *Server) handle(w http.ResponseWriter, r *http.Request) {
	if s.Intercept(w, r) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if r.Header.Get("Authorization") != "PBSAPIToken="+TokenID+":"+Secret {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"data": nil, "message": "authentication failed - invalid token"})
		return
	}
	hour := s.now().Truncate(time.Hour)
	path := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api2/json"), "/")
	switch {
	case path == "/version":
		data(w, map[string]string{"version": "3.4.2", "release": "3.4", "repoid": "1a2b3c4d"})
	case path == "/status/datastore-usage":
		out := []map[string]any{}
		for _, st := range s.stores {
			if st.Unplugged {
				out = append(out, map[string]any{"store": st.Name, "mount-status": "notmounted"})
				continue
			}
			m := map[string]any{"store": st.Name, "total": int64(st.TotalGiB * gib), "used": int64(st.UsedGiB * gib),
				"avail": int64((st.TotalGiB - st.UsedGiB) * gib), "gc-status": map[string]any{}, "mount-status": "nonremovable"}
			if st.Removable {
				m["mount-status"] = "mounted"
			}
			if st.FullInDays > 0 {
				m["estimated-full-date"] = hour.Add(time.Duration(st.FullInDays) * 24 * time.Hour).Unix()
			}
			if st.Error != "" {
				m["error"] = st.Error
			}
			out = append(out, m)
		}
		data(w, out)
	case path == "/nodes/localhost/tasks":
		since, _ := strconv.ParseInt(r.URL.Query().Get("since"), 10, 64)
		typ, limit := r.URL.Query().Get("typefilter"), 50
		if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil {
			limit = n
		}
		out := []map[string]any{}
		for _, i := range s.byAge() { // newest first
			t := s.tasks[i]
			if len(out) >= limit || !strings.Contains(t.Type, typ) {
				continue
			}
			start := hour.Add(-t.Ago - 10*time.Minute)
			if t.Running {
				start = hour.Add(-5 * time.Minute)
			}
			if start.Unix() < since {
				continue
			}
			upid := fmt.Sprintf("UPID:pbs01:%08X:%08X:%08X:%08X:%s:%s:root@pam:", 1000+i, 2000+i, i, start.Unix(), t.Type, t.ID)
			m := map[string]any{"upid": upid, "node": "pbs01", "pid": 1000 + i, "pstart": 2000 + i, "starttime": start.Unix(),
				"worker_type": t.Type, "worker_id": t.ID, "user": "root@pam"}
			if !t.Running {
				m["endtime"] = hour.Add(-t.Ago).Unix()
				m["status"] = t.Status
			}
			out = append(out, m)
		}
		data(w, out)
	case strings.HasPrefix(path, "/admin/datastore/"):
		name, sub, _ := strings.Cut(strings.TrimPrefix(path, "/admin/datastore/"), "/")
		var st *Store
		for i := range s.stores {
			if s.stores[i].Name == name {
				st = &s.stores[i]
			}
		}
		if st == nil {
			writeJSON(w, http.StatusNotFound, map[string]any{"data": nil, "message": "no such datastore '" + name + "'"})
			return
		}
		if st.Unplugged {
			writeJSON(w, http.StatusBadRequest, map[string]any{"data": nil, "message": "datastore '" + name + "' is not mounted"})
			return
		}
		switch sub {
		case "namespace":
			out := []map[string]any{{"ns": ""}}
			for _, ns := range st.Namespaces {
				out = append(out, map[string]any{"ns": ns})
			}
			data(w, out)
		case "snapshots":
			ns := r.URL.Query().Get("ns")
			out := []map[string]any{}
			for _, sn := range s.snaps {
				if sn.Store != name || sn.NS != ns {
					continue
				}
				m := map[string]any{"backup-type": sn.Type, "backup-id": sn.ID, "backup-time": hour.Add(-sn.Ago).Unix(),
					"size": int64(sn.SizeGiB * gib), "owner": "root@pam", "protected": false,
					"files": []map[string]any{{"filename": "index.json.blob", "size": 512}}}
				if sn.Comment != "" {
					m["comment"] = sn.Comment
				}
				if sn.Verify != "" {
					m["verification"] = map[string]string{"state": sn.Verify, "upid": "UPID:pbs01:verify"}
				}
				out = append(out, m)
			}
			data(w, out)
		default:
			writeJSON(w, http.StatusNotImplemented, map[string]any{"data": nil, "message": "Method not implemented"})
		}
	default:
		writeJSON(w, http.StatusNotImplemented, map[string]any{"data": nil, "message": "Method not implemented"})
	}
}
