package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"pk95monitoring/internal/model"
)

// ---- alerts ----

const alertCols = "id, device_id, device_name, check_key, check_name, severity, message, started, ended, acked_by, acked_at, ack_until, ack_note, held, crit_from, crit_to, crit_message, metrics, counters, crit_threshold, progress"

// OpenAlert stores a new active alert (Started 0 = now) and returns its id.
func (s *Store) OpenAlert(a model.Alert) (int64, error) {
	if a.Started == 0 {
		a.Started = time.Now().Unix()
	}
	a.SetState(a.Severity, a.Message, a.Started)
	res, err := s.db.Exec(`INSERT INTO alerts (device_id, device_name, check_key, check_name, severity, message, started, ended, held, crit_from, crit_message, metrics, crit_threshold)
		VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`, a.DeviceID, a.DeviceName, a.CheckKey, a.CheckName, a.Severity, a.Message, a.Started, a.Held,
		a.CritFrom, a.CritMessage, metricsJSON(a.Metrics), a.CritThreshold)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func metricsJSON(list []model.AlertMetric) string {
	if len(list) == 0 {
		return ""
	}
	b, err := json.Marshal(list)
	if err != nil {
		return "" // a limit that is no number: the alert matters more than its chart
	}
	return string(b)
}

func affected(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateAlert stores the state (model.Alert.SetState) and the metrics of an alert, e.g. after an
// escalation warn → crit.
func (s *Store) UpdateAlert(a model.Alert) error {
	return affected(s.db.Exec("UPDATE alerts SET severity = ?, message = ?, crit_from = ?, crit_to = ?, crit_message = ?, metrics = ?, crit_threshold = ? WHERE id = ?",
		a.Severity, a.Message, a.CritFrom, a.CritTo, a.CritMessage, metricsJSON(a.Metrics), a.CritThreshold, a.ID))
}

// SetAlertCounters stores the error counters of an alert as last reported or acknowledged.
func (s *Store) SetAlertCounters(id int64, counters map[string]float64) error {
	b, err := json.Marshal(counters)
	if err != nil {
		return err
	}
	return affected(s.db.Exec("UPDATE alerts SET counters = ? WHERE id = ?", string(b), id))
}

// SetAlertProgress stores what was notified about an alert.
func (s *Store) SetAlertProgress(id int64, p model.AlertProgress) error {
	b, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return affected(s.db.Exec("UPDATE alerts SET progress = ? WHERE id = ?", string(b), id))
}

// ReleaseAlert marks the notification of a held alert as due (sent or no longer needed).
func (s *Store) ReleaseAlert(id int64) error {
	return affected(s.db.Exec("UPDATE alerts SET held = 0 WHERE id = ?", id))
}

// CloseAlert ends an alert at time ended (0 = now). Closing an ended alert changes nothing.
func (s *Store) CloseAlert(id, ended int64) error {
	if ended == 0 {
		ended = time.Now().Unix()
	}
	_, err := s.db.Exec("UPDATE alerts SET ended = ? WHERE id = ? AND ended = 0", ended, id)
	return err
}

// UnackAlert removes the acknowledgement of an alert (it got worse).
func (s *Store) UnackAlert(id int64) error {
	return affected(s.db.Exec("UPDATE alerts SET acked_by = '', acked_at = 0, ack_until = 0, ack_note = '' WHERE id = ?", id))
}

// AckAlert marks an alert as acknowledged by user at time at (0 = now), until the time until
// (0 = until it gets worse) with a note.
func (s *Store) AckAlert(id int64, user string, at, until int64, note string) error {
	if at == 0 {
		at = time.Now().Unix()
	}
	return affected(s.db.Exec("UPDATE alerts SET acked_by = ?, acked_at = ?, ack_until = ?, ack_note = ? WHERE id = ?", user, at, until, note, id))
}

func (s *Store) queryAlerts(ctx context.Context, q string, args ...any) ([]model.Alert, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+alertCols+" FROM alerts "+q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Alert{}
	for rows.Next() {
		var a model.Alert
		var metrics, counters, progress string
		if err := rows.Scan(&a.ID, &a.DeviceID, &a.DeviceName, &a.CheckKey, &a.CheckName, &a.Severity, &a.Message,
			&a.Started, &a.Ended, &a.AckedBy, &a.AckedAt, &a.AckUntil, &a.AckNote, &a.Held, &a.CritFrom, &a.CritTo, &a.CritMessage, &metrics, &counters, &a.CritThreshold, &progress); err != nil {
			return nil, err
		}
		if metrics != "" {
			if err := json.Unmarshal([]byte(metrics), &a.Metrics); err != nil {
				return nil, fmt.Errorf("alert %d: %w", a.ID, err)
			}
		}
		if counters != "" {
			if err := json.Unmarshal([]byte(counters), &a.Counters); err != nil {
				return nil, fmt.Errorf("alert %d: %w", a.ID, err)
			}
		}
		if progress != "" {
			if err := json.Unmarshal([]byte(progress), &a.Progress); err != nil {
				return nil, fmt.Errorf("alert %d: %w", a.ID, err)
			}
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// ActiveAlerts returns all alerts that are not ended, newest first.
func (s *Store) ActiveAlerts() ([]model.Alert, error) {
	return s.queryAlerts(context.Background(), "WHERE ended = 0 ORDER BY id DESC")
}

// AlertQuery filters Alerts.
type AlertQuery struct {
	DeviceID   string   // empty = all devices
	DeviceIDs  []string // more devices besides DeviceID (a parent and its attached devices)
	ActiveOnly bool
	Acked      string // "yes": only acknowledged, "no": only unacknowledged, "" = both
	Before     int64  // only alerts with a smaller id (paging), 0 = newest
	Limit      int    // default 100, at most 1000
}

// Alerts lists alerts newest first.
func (s *Store) Alerts(ctx context.Context, q AlertQuery) ([]model.Alert, error) {
	where, args := alertWhere(q)
	if q.Before > 0 {
		where += " AND id < ?"
		args = append(args, q.Before)
	}
	limit := q.Limit
	if limit <= 0 {
		limit = 100
	}
	args = append(args, min(limit, 1000))
	return s.queryAlerts(ctx, where+" ORDER BY id DESC LIMIT ?", args...)
}

// AlertsPage returns one page of the alerts, newest first (q.Before is not used).
func (s *Store) AlertsPage(ctx context.Context, q AlertQuery, at PageAt) ([]model.Alert, Page, error) {
	where, args := alertWhere(q)
	p, err := s.findPage(ctx, "alerts", "started", where, args, at)
	if err != nil {
		return nil, p, err
	}
	list, err := s.queryAlerts(ctx, where+" ORDER BY id DESC LIMIT ? OFFSET ?", append(args, p.Size, p.offset())...)
	return list, p, err
}

// alertWhere is the filter of q without the paging.
func alertWhere(q AlertQuery) (string, []any) {
	where := "WHERE 1=1"
	args := []any{}
	if ids := deviceIDs(q); len(ids) > 0 {
		where += " AND device_id IN (?" + strings.Repeat(",?", len(ids)-1) + ")"
		for _, id := range ids {
			args = append(args, id)
		}
	}
	if q.ActiveOnly {
		where += " AND ended = 0"
	}
	switch q.Acked {
	case "yes":
		where += " AND acked_by <> ''"
	case "no":
		where += " AND acked_by = ''"
	}
	return where, args
}

// deviceIDs is the device filter of q: DeviceID and DeviceIDs without empty ones.
func deviceIDs(q AlertQuery) []string {
	var out []string
	for _, id := range append([]string{q.DeviceID}, q.DeviceIDs...) {
		if id != "" {
			out = append(out, id)
		}
	}
	return out
}

// AlertsBetween lists the alerts that overlap the period [from, to) – open ones included –
// oldest first.
func (s *Store) AlertsBetween(ctx context.Context, from, to int64) ([]model.Alert, error) {
	return s.queryAlerts(ctx, "WHERE started < ? AND (ended = 0 OR ended > ?) ORDER BY started, id", to, from)
}

// Alert returns one alert (ErrNotFound when unknown).
func (s *Store) Alert(ctx context.Context, id int64) (model.Alert, error) {
	list, err := s.queryAlerts(ctx, "WHERE id = ?", id)
	if err == nil && len(list) == 0 {
		err = ErrNotFound
	}
	if err != nil {
		return model.Alert{}, err
	}
	return list[0], nil
}

// AlertsOfCheck lists the alerts of a check that started in from..to, newest first, without the one with the ID not.
func (s *Store) AlertsOfCheck(ctx context.Context, device, check string, from, to, not int64) ([]model.Alert, error) {
	return s.queryAlerts(ctx, "WHERE device_id = ? AND check_key = ? AND started >= ? AND started <= ? AND id != ? ORDER BY id DESC", device, check, from, to, not)
}

// PruneAlerts deletes alerts that ended before olderThan (unix seconds). Active alerts stay.
func (s *Store) PruneAlerts(olderThan int64) error {
	_, err := s.db.Exec("DELETE FROM alerts WHERE ended > 0 AND ended < ?", olderThan)
	return err
}

// ---- device statuses ----

// SaveStatus persists the runtime status of a device.
func (s *Store) SaveStatus(st model.DeviceStatus) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	_, err = s.db.Exec("INSERT INTO statuses (device_id, data) VALUES (?, ?) ON CONFLICT (device_id) DO UPDATE SET data = excluded.data",
		st.DeviceID, string(b))
	return err
}

// LoadStatuses returns all persisted statuses by device id.
func (s *Store) LoadStatuses() (map[string]model.DeviceStatus, error) {
	rows, err := s.db.Query("SELECT device_id, data FROM statuses")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]model.DeviceStatus{}
	for rows.Next() {
		var id, raw string
		if err := rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		var st model.DeviceStatus
		if err := json.Unmarshal([]byte(raw), &st); err != nil {
			return nil, fmt.Errorf("status %s: %w", id, err)
		}
		st.DeviceID = id
		out[id] = st
	}
	return out, rows.Err()
}

// DeleteStatus removes the persisted status of a device.
func (s *Store) DeleteStatus(deviceID string) error {
	_, err := s.db.Exec("DELETE FROM statuses WHERE device_id = ?", deviceID)
	return err
}
