package core

import (
	"context"
	"slices"
	"testing"

	"pk95monitoring/internal/model"
)

// The tiles of the overview count and list what the overview does, for the chosen devices only.
func TestInfoTiles(t *testing.T) {
	e := newEnv(t, Options{})
	in := func(g string) func(*model.Device) { return func(d *model.Device) { d.Group = g } }
	a, b := e.agentDevice(t, "alpha", in("Server")), e.agentDevice(t, "beta", in("Clients"))
	e.report(t, a, diskCheck(10), model.Check{Key: "svc:x", Name: "Dienst x", State: model.StateCrit, Message: "steht"},
		model.Check{Key: "svc:y", Name: "Dienst y", State: model.StateWarn}, model.Check{Key: "pve:bak:1", Name: "Sicherung", State: model.StateOK})
	e.report(t, b, model.Check{Key: "svc:z", Name: "Dienst z", State: model.StateCrit})
	e.c.Event("warning", "System", "Anmeldung fehlgeschlagen", "Benutzer geheim", nil, false)

	keys := func(tl Tile) string {
		out := ""
		for _, p := range e.tile(t, tl).Problems {
			out += p.DeviceID + "/" + p.Key + " "
		}
		return out
	}
	all := []string{"offline", "crit", "warn"}
	if got := keys(Tile{Kind: TileProblems, Show: all, Folders: []string{"Server"}}); got != "alpha/svc:x alpha/svc:y " {
		t.Errorf("folder: %q", got)
	}
	if got := keys(Tile{Kind: TileProblems, Show: []string{"warn"}}); got != "alpha/svc:y " {
		t.Errorf("only warnings: %q", got)
	}
	if d := e.tile(t, Tile{Kind: TileProblems, Show: all, Limit: 2}); d.Total != 3 || len(d.Problems) != 2 {
		t.Errorf("limit: %d of %d", len(d.Problems), d.Total)
	}
	s := e.tile(t, Tile{Kind: TileStatus, Show: []string{"online", "crit", "warn"}, Devices: []string{a}}).Status
	if s == nil || s.Online == nil || *s.Online != 1 || *s.Crit != 1 || *s.Warn != 1 || s.OK != nil || s.Offline != nil {
		t.Errorf("status: %+v", s)
	}

	// an acknowledged problem is not open any more
	alerts, _ := e.st.ActiveAlerts()
	for _, al := range alerts {
		if al.CheckKey == "svc:x" {
			if err := e.c.AckAlert(al.ID, "admin", AckOptions{}); err != nil {
				t.Fatal(err)
			}
		}
	}
	if s = e.tile(t, Tile{Kind: TileStatus, Show: []string{"crit"}}).Status; *s.Crit != 1 {
		t.Errorf("acknowledged counted: %d", *s.Crit)
	}
	if got := keys(Tile{Kind: TileProblems, Show: all}); got != "beta/svc:z alpha/svc:y " {
		t.Errorf("without acknowledged: %q", got)
	}
	if got := keys(Tile{Kind: TileProblems, Show: append(slices.Clone(all), "acked")}); got != "beta/svc:z alpha/svc:y alpha/svc:x " {
		t.Errorf("with acknowledged: %q", got)
	}

	if o := e.tile(t, Tile{Kind: TileOutlook, Show: []string{"backups", "storage"}}).Outlook; o.Backups == nil || o.Storage == nil || o.Expiry != nil {
		t.Errorf("outlook: %+v", o)
	}
	if o := e.tile(t, Tile{Kind: TileOutlook, Show: []string{"backups", "storage"}, Devices: []string{b}}).Outlook; o.Backups != nil || o.Storage != nil {
		t.Errorf("outlook of another device: %+v", o)
	}

	// events of the devices, never those of the system (sign-ins, settings)
	d := e.tile(t, Tile{Kind: TileEvents, Show: []string{"info"}})
	if len(d.Events) == 0 {
		t.Fatal("no events")
	}
	for _, ev := range append(d.Events, e.tile(t, Tile{Kind: TileEvents, Devices: []string{a}}).Events...) {
		if ev.Source == "System" || ev.Details != nil {
			t.Errorf("event %+v", ev)
		}
	}
	for _, ev := range e.tile(t, Tile{Kind: TileEvents, Devices: []string{a}}).Events {
		if ev.Source != "alpha" || ev.Severity == "info" {
			t.Errorf("filtered event %+v", ev)
		}
	}

	for _, tl := range []Tile{{Kind: TileStatus}, {Kind: TileOutlook, Show: []string{"nope"}}, {Kind: TileProblems, Show: []string{"acked"}}} {
		if _, errs, _ := e.c.PreviewTile(tl); errs["show"] == "" {
			t.Errorf("%+v accepted: %v", tl, errs)
		}
	}
	saved, errs, err := e.c.SaveBoard(Board{Name: "Wand", Tiles: []Tile{{Kind: TileProblems, Show: all, Folders: []string{"/Server/"}, Metric: "cpu.usage"}, {Kind: TileStatus, Show: all}}})
	if err != nil || len(errs) > 0 || saved.Tiles[0].Limit != maxTileLines || saved.Tiles[0].Folders[0] != "Server" || saved.Tiles[0].Metric != "" {
		t.Fatalf("saved %+v %v %v", saved, errs, err)
	}
	if data, err := e.c.BoardData(saved.ID); err != nil || len(data) != 2 {
		t.Errorf("data %v %v", data, err)
	}
}

// Updates to install are no problem, but the overview and its tile list them after the problems;
// those shown only (quiet) and those of a device in maintenance are left out.
func TestInfosOnOverview(t *testing.T) {
	e := newEnv(t, Options{})
	upd := model.Check{Key: "updates", Name: "Updates", Group: "Updates", State: model.StateOK, Message: "3 Updates verfügbar",
		Metrics: []model.Metric{{Name: "updates.pending", Value: 3}}}
	b, a := e.agentDevice(t, "beta", nil), e.agentDevice(t, "alpha", nil)
	quiet := e.agentDevice(t, "gamma", func(d *model.Device) { d.Rules = []model.CheckRule{{Match: "updates", Mode: model.ModeQuiet}} })
	maint := e.agentDevice(t, "delta", func(d *model.Device) { d.Maintenance = &model.Maintenance{Until: e.clk.Now().Unix() + 3600} })
	for _, id := range []string{b, a, quiet, maint} {
		e.report(t, id, upd)
	}
	e.report(t, b, upd, model.Check{Key: "svc:x", Name: "Dienst x", State: model.StateWarn, Message: "steht"})
	keys := func(list []DashCheck) (out string) {
		for _, p := range list {
			out += p.DeviceID + "/" + p.Key + "=" + p.State + " "
		}
		return out
	}
	ov, err := e.c.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got := keys(ov.Infos); got != "alpha/updates=info beta/updates=info " || ov.Infos[0].Message != "3 Updates verfügbar" {
		t.Errorf("infos: %+v", ov.Infos)
	}
	if got := keys(ov.Problems); got != "beta/svc:x=warn " {
		t.Errorf("problems: %q", got)
	}
	if got := keys(e.tile(t, Tile{Kind: TileProblems, Show: []string{"warn"}}).Problems); got != "beta/svc:x=warn alpha/updates=info beta/updates=info " {
		t.Errorf("tile: %q", got)
	}
	if got := keys(e.tile(t, Tile{Kind: TileProblems, Show: []string{"crit"}}).Problems); got != "" {
		t.Errorf("tile with critical ones only: %q", got)
	}
	if s := e.tile(t, Tile{Kind: TileStatus, Show: []string{"warn"}}).Status; *s.Warn != 1 {
		t.Errorf("counted as a warning: %d", *s.Warn)
	}
}
