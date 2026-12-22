package agent

import (
	"strings"

	"pk95monitoring/internal/model"
)

// lastChecks remembers the checks a probe reported when it last worked. The server closes the
// alert of a check that is missing from a report, so checks that could not be read this time
// are sent again as unknown (which keeps their alerts open) instead of being left out.
type lastChecks struct {
	known  bool // the probe worked at least once
	checks []model.Check
}

// update returns the checks to report. checks are those built from this result; with err (the
// probe failed) they are only its error message. unread are the keys or key prefixes that a
// probe that otherwise worked could not read ("mssql:db:erp/").
func (l *lastChecks) update(checks []model.Check, err error, unread ...string) []model.Check {
	have := make(map[string]model.Check, len(checks))
	for _, c := range checks {
		have[c.Key] = c
	}
	if err != nil {
		if !l.known {
			return checks // nothing known yet: the error itself
		}
		// Only former keys: a host that never had the role does not get an error check, and
		// no key appears that exists only while the probe fails.
		var out []model.Check
		for _, c := range l.checks {
			if fresh, ok := have[c.Key]; ok {
				out = append(out, fresh)
				continue
			}
			out = append(out, unknownCheck(c, "Nicht lesbar: "+truncate(err.Error(), 200)))
		}
		return out
	}
	out := checks
	keep := append([]model.Check(nil), checks...)
	for _, c := range l.checks {
		if _, ok := have[c.Key]; ok || !hasAnyPrefix(c.Key, unread) {
			continue
		}
		out = append(out, unknownCheck(c, "Derzeit nicht lesbar"))
		keep = append(keep, c)
	}
	l.known, l.checks = true, keep
	return out
}

// lost returns the check key as it was last reported, marked as not readable any more: the
// server keeps its last values for a while and then warns. False for one never reported, and
// for a removable medium, which the server handles as not attached.
func (l *lastChecks) lost(key string, err error) (model.Check, bool) {
	for _, c := range l.checks {
		if c.Key != key || c.Removable {
			continue
		}
		msg := "Derzeit nicht lesbar"
		if err != nil {
			msg = "Nicht lesbar: " + truncate(err.Error(), 200)
		}
		c = unknownCheck(c, msg)
		c.Unreadable = true
		return c, true
	}
	return model.Check{}, false
}

// unknownCheck is c without values: its last state is not known to be true any more.
func unknownCheck(c model.Check, msg string) model.Check {
	c.State, c.Message = model.StateUnknown, msg
	c.Metrics, c.Events = nil, nil
	return c
}

func hasAnyPrefix(s string, prefixes []string) bool {
	for _, p := range prefixes {
		if strings.HasPrefix(s, p) {
			return true
		}
	}
	return false
}
