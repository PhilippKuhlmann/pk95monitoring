package core

import (
	"testing"
	"time"

	"pk95monitoring/internal/model"
)

func usbSMART() model.Check {
	return model.Check{Key: "smart:SN1", Name: "Platte USB-SSD (SN1)", Group: "Platten", State: model.StateOK, Message: "SMART in Ordnung", Removable: true}
}

// An accepted USB disk that is not reported while the inventory gets a new baseline (update of
// the server or the agent) is still known when it comes back.
func TestRemovableDiskKnownAfterUpdate(t *testing.T) {
	for _, how := range []string{"server", "agent"} {
		t.Run(how, func(t *testing.T) {
			e := newEnv(t, Options{})
			id := e.discoveryAgent(t, "backup03")
			e.report(t, id, diskCheck(40), usbSMART())
			c := e.c
			if how == "server" {
				c.persist(true)
				opt := c.Opt
				opt.Version = "9.9.9"
				c2, err := New(e.st, opt)
				if err != nil {
					t.Fatal(err)
				}
				c2.Now = e.clk.Now
				c = c2
			} else {
				c.mu.Lock()
				c.rt[id].acceptUnseen, c.rt[id].acceptMax = true, maxAcceptUnseen // as after an update of the agent
				c.mu.Unlock()
			}
			report := func(checks ...model.Check) {
				t.Helper()
				e.clk.Add(time.Minute)
				if _, err := c.IngestReport(id, model.AgentReport{OS: "linux", Version: "1.2.0", Time: e.clk.Now().Unix(), Checks: checks}); err != nil {
					t.Fatal(err)
				}
			}
			for range 3 {
				report(diskCheck(40))
			}
			if cs := mustCheck(t, c.Status(id), "smart:SN1"); !cs.Absent || cs.State != model.StateOK {
				t.Errorf("while it is away: %+v", cs)
			}
			report(diskCheck(40), usbSMART())
			if cs := mustCheck(t, c.Status(id), "smart:SN1"); cs.Mode != "" || cs.Absent {
				t.Errorf("counts as new: %+v", cs)
			}
			if cs := mustCheck(t, c.Status(id), model.DiscoveryKey); cs.State != model.StateOK {
				t.Errorf("discovery: %s", cs.Message)
			}
		})
	}
}

// A USB disk that is unplugged before anybody accepted it can still be accepted, and is then known.
// One that is gone for good can be removed.
func TestRemovableDiskDecidedLater(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.discoveryAgent(t, "backup04")
	report := func(checks ...model.Check) {
		t.Helper()
		e.clk.Add(time.Minute)
		e.report(t, id, checks...)
	}
	report(diskCheck(40))
	report(diskCheck(40), usbSMART())
	for range 3 {
		report(diskCheck(40))
	}
	if cs := mustCheck(t, e.c.Status(id), "smart:SN1"); cs.Mode != model.ModeNew || !cs.Absent {
		t.Fatalf("unplugged before the decision: %+v", cs)
	}
	if acc, _, err := e.c.Discovery(id, []string{"smart:SN1"}, nil); err != nil || acc != 1 {
		t.Fatalf("accept: %d %v", acc, err)
	}
	if cs := mustCheck(t, e.c.Status(id), model.DiscoveryKey); cs.State != model.StateOK {
		t.Errorf("after accepting: %s", cs.Message)
	}
	report(diskCheck(40), usbSMART())
	if cs := mustCheck(t, e.c.Status(id), "smart:SN1"); cs.Mode != "" || cs.Absent {
		t.Errorf("attached again: %+v", cs)
	}
	if _, rm, _ := e.c.Discovery(id, nil, []string{"smart:SN1"}); rm != 0 {
		t.Error("removed a disk that is attached")
	}
	report(diskCheck(40))
	if _, rm, err := e.c.Discovery(id, nil, []string{"smart:SN1"}); err != nil || rm != 1 {
		t.Fatalf("remove: %d %v", rm, err)
	}
	report(diskCheck(40))
	for _, cs := range e.c.Status(id).Checks {
		if cs.Key == "smart:SN1" {
			t.Errorf("still there after removing: %+v", cs)
		}
	}
	report(diskCheck(40), usbSMART())
	if cs := mustCheck(t, e.c.Status(id), "smart:SN1"); cs.Mode != model.ModeNew {
		t.Errorf("back after removing: %+v", cs)
	}
}
