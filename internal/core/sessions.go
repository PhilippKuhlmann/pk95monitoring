package core

import (
	"time"

	"pk95monitoring/internal/store"
)

// SessionSettings say when a sign-in ends: after IdleMinutes without use, at the latest
// MaxHours after signing in. 0 = never.
type SessionSettings struct {
	IdleMinutes int `json:"idle_minutes"` // default 60
	MaxHours    int `json:"max_hours"`    // default 12
}

func validateSessions(s SessionSettings, errs map[string]string) {
	if s.MaxHours < 0 || s.MaxHours > 720 {
		errs["sessions.max_hours"] = "0 (nie) oder 1 bis 720 Stunden."
	}
	switch {
	case s.IdleMinutes != 0 && (s.IdleMinutes < 5 || s.IdleMinutes > 1440):
		errs["sessions.idle_minutes"] = "0 (nie) oder 5 bis 1440 Minuten."
	case s.IdleMinutes > 0 && s.MaxHours > 0 && s.IdleMinutes >= s.MaxHours*60:
		errs["sessions.idle_minutes"] = "Muss kürzer sein als die Höchstdauer."
	}
}

func (s SessionSettings) limits() store.SessionLimits {
	return store.SessionLimits{Idle: time.Duration(s.IdleMinutes) * time.Minute, Max: time.Duration(s.MaxHours) * time.Hour}
}

// Sessions returns the settings that end sign-ins (asked with every request, so without the
// copies Settings makes).
func (c *Core) Sessions() SessionSettings {
	c.smu.RLock()
	defer c.smu.RUnlock()
	return c.settings.Sessions
}

// SessionLimits are the limits of Sessions for the store.
func (c *Core) SessionLimits() store.SessionLimits { return c.Sessions().limits() }
