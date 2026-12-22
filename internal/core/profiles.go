package core

import (
	"fmt"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
)

const maxProfiles = 50

// cloneProfiles deep-copies the profiles (the threshold lists are cloned, never nil).
func cloneProfiles(list []ThresholdProfile) []ThresholdProfile {
	out := make([]ThresholdProfile, len(list))
	for i, p := range list {
		p.Thresholds = slices.Clone(p.Thresholds)
		if p.Thresholds == nil {
			p.Thresholds = []model.Threshold{}
		}
		out[i] = p
	}
	return out
}

// validateProfiles checks the threshold profiles and gives new ones (without ID) an ID; errors
// are keyed "threshold_profiles.N.name" and "threshold_profiles.N.thresholds.M.field".
func validateProfiles(list []ThresholdProfile, errs map[string]string) {
	if len(list) > maxProfiles {
		errs["threshold_profiles"] = fmt.Sprintf("Höchstens %d Profile.", maxProfiles)
	}
	names, ids := map[string]int{}, map[string]bool{}
	for i := range list {
		p := &list[i]
		key := fmt.Sprintf("threshold_profiles.%d.", i)
		p.Name = strings.Join(strings.Fields(p.Name), " ")
		switch n := strings.ToLower(p.Name); {
		case p.Name == "":
			errs[key+"name"] = "Namen angeben."
		case len([]rune(p.Name)) > maxGroupLen:
			errs[key+"name"] = fmt.Sprintf("Höchstens %d Zeichen.", maxGroupLen)
		default:
			if j, dup := names[n]; dup {
				errs[key+"name"] = fmt.Sprintf("Den Namen hat schon Profil %d.", j+1)
			}
			names[n] = i
		}
		p.ID = strings.TrimSpace(p.ID)
		if p.ID == "" || ids[p.ID] {
			p.ID = "p" + newID(8)
		}
		ids[p.ID] = true
		if p.Thresholds == nil {
			p.Thresholds = []model.Threshold{}
		}
		sub := map[string]string{}
		validateThresholds(p.Thresholds, sub)
		for k, v := range sub {
			errs[key+k] = v
		}
	}
}

// dropStaleProfiles clears the profile of devices whose profile no longer exists (after a
// profile was deleted); the caller holds no lock.
func (c *Core) dropStaleProfiles(s Settings) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.Now().Unix()
	for id, d := range c.devices {
		if d.ThresholdProfile == "" {
			continue
		}
		if _, ok := s.Profile(d.ThresholdProfile); ok {
			continue
		}
		d.ThresholdProfile, d.Updated, d.Rev = "", now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			return err
		}
		c.devices[id] = d.Clone()
	}
	return nil
}

// AssignProfile puts the devices into a threshold profile ("" = none) and returns how many
// changed. The new thresholds apply from the next evaluation of each device.
func (c *Core) AssignProfile(ids []string, profile string) (int, map[string]string, error) {
	p, ok := c.Settings().Profile(profile)
	if profile != "" && !ok {
		return 0, map[string]string{"profile": "Unbekanntes Profil."}, nil
	}
	c.mu.Lock()
	now := c.Now().Unix()
	n := 0
	for _, id := range ids {
		d, ok := c.devices[id]
		if !ok || d.ThresholdProfile == profile {
			continue
		}
		d.ThresholdProfile, d.Updated, d.Rev = profile, now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			c.mu.Unlock()
			return n, nil, err
		}
		c.devices[id] = d.Clone()
		n++
	}
	c.mu.Unlock()
	if n > 0 {
		msg := fmt.Sprintf("%d %s dem Profil „%s“ zugeordnet.", n, plural1(n, "Gerät", "Geräte"), p.Name)
		if profile == "" {
			msg = fmt.Sprintf("%d %s ohne Schwellwert-Profil.", n, plural1(n, "Gerät", "Geräte"))
		}
		c.Event("info", "Geräte", "Schwellwert-Profil geändert", msg, nil, false)
	}
	return n, nil, nil
}

// PromoteThreshold moves the device's own threshold for metric (name or name:instance) to the
// global thresholds (profile "") or to a profile, replacing an entry for the same metric there;
// the device then follows the shared value.
func (c *Core) PromoteThreshold(deviceID, metric, profile string) (map[string]string, error) {
	d, err := c.Device(deviceID)
	if err != nil {
		return nil, err
	}
	i := slices.IndexFunc(d.Thresholds, func(t model.Threshold) bool { return t.Metric == metric })
	if i < 0 {
		return map[string]string{"metric": "Das Gerät hat keinen eigenen Schwellwert für diesen Messwert."}, nil
	}
	t := d.Thresholds[i]
	put := func(list []model.Threshold) []model.Threshold {
		list = slices.DeleteFunc(slices.Clone(list), func(x model.Threshold) bool { return x.Metric == metric })
		return append(list, t)
	}
	s := c.Settings()
	target := "alle Geräte"
	if profile == "" {
		s.Thresholds = put(s.Thresholds)
	} else {
		j := slices.IndexFunc(s.Profiles, func(p ThresholdProfile) bool { return p.ID == profile })
		if j < 0 {
			return map[string]string{"profile": "Unbekanntes Profil."}, nil
		}
		s.Profiles[j].Thresholds = put(s.Profiles[j].Thresholds)
		target = "Profil „" + s.Profiles[j].Name + "“"
	}
	if errs, err := c.SaveSettings(s); err != nil || len(errs) > 0 {
		return errs, err
	}
	c.mu.Lock()
	cur, ok := c.devices[deviceID]
	if ok {
		cur.Thresholds = slices.DeleteFunc(slices.Clone(cur.Thresholds), func(x model.Threshold) bool { return x.Metric == metric })
		cur.Updated, cur.Rev = c.Now().Unix(), cur.Rev+1
		if err := c.St.Put(KindDevice, deviceID, cur); err != nil {
			c.mu.Unlock()
			return nil, err
		}
		c.devices[deviceID] = cur.Clone()
	}
	c.mu.Unlock()
	if ok {
		c.Event("info", "Geräte", "Schwellwert übernommen", fmt.Sprintf("%s: %s gilt jetzt für %s.", cur.Name, metric, target), nil, false)
	}
	return nil, nil
}
