package store

import (
	"math"

	"pk95monitoring/internal/model"
)

// WriteHistory stores the metrics at(ts) of every time of times (ascending) in one transaction.
// It is WriteMetrics for a whole back-filled history: only the first sample of a series looks
// the series up, so a week of samples takes a fraction of the time.
func (s *Store) WriteHistory(deviceID string, times []int64, at func(ts int64) []model.Check) error {
	if len(times) == 0 {
		return nil
	}
	s.wmu.Lock()
	defer s.wmu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	upsert, err := tx.Prepare(`INSERT INTO series (device_id, name, instance, unit, check_key, last_ts, last_value)
		VALUES (?, ?, ?, ?, ?, 0, 0)
		ON CONFLICT (device_id, name, instance) DO UPDATE SET unit = excluded.unit
		RETURNING id`)
	if err != nil {
		return err
	}
	insert, err := tx.Prepare("INSERT OR REPLACE INTO samples (series_id, ts, value) VALUES (?, ?, ?)")
	if err != nil {
		return err
	}
	type last struct {
		id, ts int64
		value  float64
	}
	known := map[string]*last{}
	for _, ts := range times {
		for _, c := range at(ts) {
			for _, m := range c.Metrics {
				if math.IsNaN(m.Value) || math.IsInf(m.Value, 0) {
					continue
				}
				inst := SeriesInstance(c.Key, m.Instance)
				key := seriesCacheKey(deviceID, m.Name, inst)
				l := known[key]
				if l == nil {
					if len(known) >= MaxSeriesPerDevice {
						continue
					}
					l = &last{}
					if err := upsert.QueryRow(deviceID, m.Name, inst, m.Unit, c.Key).Scan(&l.id); err != nil {
						return err
					}
					known[key] = l
				}
				if _, err := insert.Exec(l.id, ts, m.Value); err != nil {
					return err
				}
				l.ts, l.value = ts, m.Value
			}
		}
	}
	for _, l := range known {
		if _, err := tx.Exec("UPDATE series SET last_ts = ?1, last_value = ?2 WHERE id = ?3 AND last_ts <= ?1", l.ts, l.value, l.id); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	for key, l := range known {
		s.series[key] = l.id
	}
	delete(s.nseries, deviceID) // counted again by the next WriteMetrics
	if len(known) == 0 {
		return nil
	}
	return s.markDirty(times[0])
}
