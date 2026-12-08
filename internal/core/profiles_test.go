package core

import (
	"testing"

	"pk95monitoring/internal/model"
)

// saveProfiles stores the profiles and returns them with their IDs.
func (e *env) saveProfiles(t *testing.T, ps ...ThresholdProfile) []ThresholdProfile {
	t.Helper()
	s := e.c.Settings()
	s.Profiles = ps
	if errs, err := e.c.SaveSettings(s); err != nil || len(errs) > 0 {
		t.Fatalf("save profiles: %v %v", errs, err)
	}
	return e.c.Settings().Profiles
}

// A profile's thresholds apply to its devices between the device's own and the global ones;
// deleting the profile releases its devices.
func TestThresholdProfile(t *testing.T) {
	e := newEnv(t, Options{})
	srv := e.agentDevice(t, "srv01", nil)
	cli := e.agentDevice(t, "pc01", nil)
	ps := e.saveProfiles(t, ThresholdProfile{Name: "Server", Thresholds: []model.Threshold{{Metric: "disk.usage", Warn: ptr(60), Crit: ptr(70)}}})
	if len(ps) != 1 || ps[0].ID == "" {
		t.Fatalf("profiles: %+v", ps)
	}
	if n, errs, err := e.c.AssignProfile([]string{srv, "nope"}, ps[0].ID); n != 1 || errs != nil || err != nil {
		t.Fatalf("assign: %d %v %v", n, errs, err)
	}
	if _, errs, _ := e.c.AssignProfile([]string{cli}, "unknown"); errs["profile"] == "" {
		t.Error("unknown profile assigned")
	}
	e.report(t, srv, diskCheck(65))
	e.report(t, cli, diskCheck(65))
	if cs := mustCheck(t, e.c.Status(srv), "disk:/"); cs.State != model.StateWarn {
		t.Errorf("profile device: %s", cs.State)
	}
	if cs := mustCheck(t, e.c.Status(cli), "disk:/"); cs.State != model.StateOK {
		t.Errorf("device without profile: %s", cs.State)
	}

	// the device's own threshold wins over the profile
	d, _ := e.c.Device(srv)
	d.Thresholds = []model.Threshold{{Metric: "disk.usage", Warn: ptr(90)}}
	if _, errs, err := e.c.SaveDevice(d); err != nil || len(errs) > 0 {
		t.Fatalf("save device: %v %v", errs, err)
	}
	e.report(t, srv, diskCheck(65))
	if cs := mustCheck(t, e.c.Status(srv), "disk:/"); cs.State != model.StateOK {
		t.Errorf("own threshold: %s", cs.State)
	}

	// validation: names required and unique, thresholds checked with the profile's prefix
	s := e.c.Settings()
	s.Profiles = append(s.Profiles, ThresholdProfile{Name: " server "}, ThresholdProfile{Thresholds: []model.Threshold{{Metric: "disk.usage"}}})
	errs, _ := e.c.SaveSettings(s)
	if errs["threshold_profiles.1.name"] == "" || errs["threshold_profiles.2.name"] == "" || errs["threshold_profiles.2.thresholds.0.warn"] == "" {
		t.Errorf("validation: %v", errs)
	}
	d, _ = e.c.Device(cli)
	d.ThresholdProfile = "unknown"
	if _, errs, _ := e.c.SaveDevice(d); errs["threshold_profile"] == "" {
		t.Error("device with unknown profile saved")
	}

	// deleting the profile clears it at its devices
	e.saveProfiles(t)
	if d, _ := e.c.Device(srv); d.ThresholdProfile != "" {
		t.Errorf("stale profile kept: %q", d.ThresholdProfile)
	}
}

// "Übernehmen": a device's own threshold moves to all devices or to a profile.
func TestPromoteThreshold(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "srv01", func(d *model.Device) {
		d.Thresholds = []model.Threshold{{Metric: "disk.usage:/", Warn: ptr(70)}, {Metric: "cpu.usage", Warn: ptr(50)}}
	})
	ps := e.saveProfiles(t, ThresholdProfile{Name: "Server", Thresholds: []model.Threshold{{Metric: "cpu.usage", Warn: ptr(99)}}})

	if errs, err := e.c.PromoteThreshold(id, "disk.usage:/", ""); errs != nil || err != nil {
		t.Fatalf("to all: %v %v", errs, err)
	}
	s := e.c.Settings()
	if len(s.Thresholds) != 1 || s.Thresholds[0].Metric != "disk.usage:/" || *s.Thresholds[0].Warn != 70 {
		t.Errorf("global: %+v", s.Thresholds)
	}
	if errs, err := e.c.PromoteThreshold(id, "cpu.usage", ps[0].ID); errs != nil || err != nil {
		t.Fatalf("to profile: %v %v", errs, err)
	}
	if p, _ := e.c.Settings().Profile(ps[0].ID); len(p.Thresholds) != 1 || *p.Thresholds[0].Warn != 50 {
		t.Errorf("profile (replaced): %+v", p.Thresholds)
	}
	if d, _ := e.c.Device(id); len(d.Thresholds) != 0 {
		t.Errorf("device keeps: %+v", d.Thresholds)
	}
	if errs, _ := e.c.PromoteThreshold(id, "cpu.usage", ""); errs["metric"] == "" {
		t.Error("promoted a threshold the device does not have")
	}
}
