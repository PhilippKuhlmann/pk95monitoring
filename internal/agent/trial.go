package agent

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// A new version runs on trial until it has proven itself: the updater keeps the old binary
// (<exe>.old) and notes the update next to the configuration. The new version comes back to the
// old one when it is started more than trialStarts times without having proven itself (it
// crashes) or when it could not deliver a report within trialLimit after its start.
const (
	trialStarts = 3
	trialLimit  = 10 * time.Minute
	// trialSettle is how long the new version must run before a delivered report ends the trial:
	// the slow probes start in the background and may crash after the first report.
	trialSettle = 5 * time.Minute
	// rolledBackRetry is how long a version that was taken back is not installed again.
	rolledBackRetry = 24 * time.Hour
)

// updateState is the note about the last update, for the starts after it.
type updateState struct {
	Exe    string `json:"exe"`
	From   string `json:"from"`
	To     string `json:"to"`
	At     int64  `json:"at"`
	Starts int    `json:"starts"`
	// Failed is why the version To was taken back; empty while it is on trial.
	Failed   string `json:"failed,omitempty"`
	Reported bool   `json:"reported,omitempty"` // the server knows about Failed
}

// UpdateStatePath is the note about the last update, next to the config.
func UpdateStatePath(configPath string) string {
	return filepath.Join(filepath.Dir(configPath), "update.json")
}

func oldBinary(exe string) string { return exe + ".old" }

func loadUpdateState(path string) (updateState, bool) {
	var st updateState
	if path == "" {
		return st, false
	}
	b, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(b, &st) != nil || st.Exe == "" || st.To == "" {
		return updateState{}, false
	}
	return st, true
}

func (st updateState) save(path string) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	os.Remove(tmp)
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	return replaceFile(f, path, append(b, '\n'))
}

// ClearUpdate forgets the last update and its old binary: another program is installed by hand.
func ClearUpdate(configPath, exe string) {
	_ = os.Remove(UpdateStatePath(configPath))
	removeOldBinary(exe)
}

// Trial watches a new version until it has proven itself. All methods work on nil: no trial.
type Trial struct {
	path string
	log  *slog.Logger
	// restart starts exe instead of this process (default: RestartSelf, else end the process).
	restart func(exe string)
	now     func() time.Time

	mu      sync.Mutex
	st      updateState
	started time.Time
	timer   *time.Timer
	done    bool
}

// BeginTrial must be the first thing the service does: it counts the start of a new version and
// brings the old one back when it is due. It returns nil when no new version is on trial.
func BeginTrial(configPath, exe string, log *slog.Logger) *Trial {
	return beginTrial(configPath, exe, log, trialLimit, func(exe string) {
		if err := RestartSelf(exe); err != nil {
			log.Error("restart failed", "err", err)
			os.Exit(1) // the service manager starts the old version
		}
	})
}

func beginTrial(configPath, exe string, log *slog.Logger, limit time.Duration, restart func(string)) *Trial {
	path := UpdateStatePath(configPath)
	st, ok := loadUpdateState(path)
	if !ok || !sameDir(st.Exe, exe) { // sameDir compares any two paths
		return nil
	}
	t := &Trial{path: path, log: log, restart: restart, now: time.Now, st: st, started: time.Now()}
	if st.To != Version {
		if st.Failed == "" { // the binary was not replaced (power cut) or replaced by hand
			ClearUpdate(configPath, exe)
		}
		return nil
	}
	if st.Failed != "" { // interrupted on the way back
		t.rollBack(st.Failed)
		return nil
	}
	t.st.Starts++
	if t.st.Starts > trialStarts {
		t.rollBack(fmt.Sprintf("%d-mal gestartet und jedes Mal abgebrochen", trialStarts))
		return nil
	}
	if err := t.st.save(path); err != nil {
		log.Error("cannot count the start of the new version", "err", err)
	}
	log.Info("new version on trial", "version", st.To, "old", st.From, "start", t.st.Starts)
	t.timer = time.AfterFunc(limit, func() {
		t.rollBack(fmt.Sprintf("%d Minuten nach dem Start noch keine Meldung beim Server", int(limit.Minutes())))
	})
	return t
}

// delivered notes a report the server accepted: the time limit is met, and once the new version
// has run for trialSettle the trial is over and the old binary goes.
func (t *Trial) delivered() {
	if t == nil {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.done {
		return
	}
	if t.timer != nil {
		t.timer.Stop()
	}
	if t.now().Sub(t.started) < trialSettle {
		return
	}
	t.done = true
	if err := os.Remove(t.path); err != nil && !errors.Is(err, os.ErrNotExist) {
		t.log.Error("cannot end the trial of the new version", "err", err)
		return
	}
	removeOldBinary(t.st.Exe)
	t.log.Info("new version works, trial ended", "version", t.st.To)
}

// rollBack brings the old version back and starts it.
func (t *Trial) rollBack(reason string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.done {
		return
	}
	t.done = true
	if _, err := os.Stat(oldBinary(t.st.Exe)); err != nil {
		t.log.Error("new version fails, but the old one is gone", "version", t.st.To, "reason", reason, "err", err)
		_ = os.Remove(t.path)
		return
	}
	// The note first: interrupted here, the next start finishes the way back.
	t.st.Failed, t.st.At = reason, t.now().Unix()
	if err := t.st.save(t.path); err != nil {
		t.log.Error("cannot note the return to the old version", "err", err)
	}
	if err := restoreBinary(t.st.Exe); err != nil {
		t.log.Error("cannot bring the old version back", "err", err)
		return
	}
	t.log.Error("new version taken back, starting the old one", "version", t.st.To, "old", t.st.From, "reason", reason)
	t.restart(t.st.Exe)
}
