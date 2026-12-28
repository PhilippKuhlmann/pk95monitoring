package store

import (
	"database/sql"
	"errors"
)

// Kinds of an anomaly.
const (
	AnomalyHours = "hours" // one or more hours in a row
	AnomalyDay   = "day"   // the total of a day (rates only)
)

// Anomaly is a stretch of time in which a metric was far above what is usual for it.
type Anomaly struct {
	ID         int64  `json:"id"`
	DeviceID   string `json:"device_id"`
	DeviceName string `json:"device"`
	CheckKey   string `json:"check_key"`
	CheckName  string `json:"check_name"`
	Metric     string `json:"metric"`
	Instance   string `json:"instance"`
	Unit       string `json:"unit"`
	Kind       string `json:"kind"`
	Started    int64  `json:"started"`
	Ended      int64  `json:"ended"`
	// Value is the highest hourly average (AnomalyHours) or the total of the day, Usual the median
	// of comparable times and High the highest value among them.
	Value   float64 `json:"value"`
	Usual   float64 `json:"usual"`
	High    float64 `json:"high"`
	Created int64   `json:"created"`
}

const anomalyCols = "id, device_id, device_name, check_key, check_name, metric, instance, unit, kind, started, ended, value, usual, high, created"

func scanAnomaly(row interface{ Scan(...any) error }) (a Anomaly, err error) {
	err = row.Scan(&a.ID, &a.DeviceID, &a.DeviceName, &a.CheckKey, &a.CheckName, &a.Metric, &a.Instance, &a.Unit, &a.Kind,
		&a.Started, &a.Ended, &a.Value, &a.Usual, &a.High, &a.Created)
	return a, err
}

// SaveAnomalies stores what a run found. One that touches a stored anomaly of the same series and
// kind continues it: the same hours are looked at several times, and a long one grows.
func (s *Store) SaveAnomalies(list []Anomaly) (created int, err error) {
	if len(list) == 0 {
		return 0, nil
	}
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	for _, a := range list {
		old, err := scanAnomaly(tx.QueryRow("SELECT "+anomalyCols+` FROM anomalies WHERE device_id = ? AND metric = ? AND instance = ? AND kind = ?
			AND ended >= ? AND started <= ? ORDER BY started LIMIT 1`, a.DeviceID, a.Metric, a.Instance, a.Kind, a.Started, a.Ended))
		switch {
		case errors.Is(err, sql.ErrNoRows) || err == nil && a.Kind == AnomalyDay && old.Started != a.Started: // days touch each other
			created++
			_, err = tx.Exec("INSERT INTO anomalies (device_id, device_name, check_key, check_name, metric, instance, unit, kind, started, ended, value, usual, high, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				a.DeviceID, a.DeviceName, a.CheckKey, a.CheckName, a.Metric, a.Instance, a.Unit, a.Kind, a.Started, a.Ended, a.Value, a.Usual, a.High, a.Created)
		case err == nil:
			if a.Value < old.Value {
				a.Value, a.Usual, a.High = old.Value, old.Usual, old.High
			}
			_, err = tx.Exec("UPDATE anomalies SET started = MIN(started, ?), ended = MAX(ended, ?), value = ?, usual = ?, high = ?, device_name = ?, check_name = ? WHERE id = ?",
				a.Started, a.Ended, a.Value, a.Usual, a.High, a.DeviceName, a.CheckName, old.ID)
		}
		if err != nil {
			return 0, err
		}
	}
	return created, tx.Commit()
}

// Anomalies lists the anomalies that touch from..to, newest first (at most limit).
func (s *Store) Anomalies(from, to int64, limit int) ([]Anomaly, error) {
	rows, err := s.db.Query("SELECT "+anomalyCols+" FROM anomalies WHERE ended >= ? AND started <= ? ORDER BY started DESC, id DESC LIMIT ?", from, to, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Anomaly{}
	for rows.Next() {
		a, err := scanAnomaly(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// Anomaly returns one anomaly (ErrNotFound when unknown).
func (s *Store) Anomaly(id int64) (Anomaly, error) {
	a, err := scanAnomaly(s.db.QueryRow("SELECT "+anomalyCols+" FROM anomalies WHERE id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return a, ErrNotFound
	}
	return a, err
}

// PruneAnomalies deletes anomalies that ended before the given time.
func (s *Store) PruneAnomalies(olderThan int64) error {
	_, err := s.db.Exec("DELETE FROM anomalies WHERE ended < ?", olderThan)
	return err
}
