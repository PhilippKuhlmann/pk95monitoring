package core

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// boardEnv has two servers in the folder "Server" and one device outside, each with disks and
// CPU values every five minutes of the last hour.
func boardEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t, Options{})
	in := func(g string) func(*model.Device) { return func(d *model.Device) { d.Group = g } }
	e.agentDevice(t, "alpha", in("Server/Hardware"))
	e.agentDevice(t, "beta", in("Server"))
	e.agentDevice(t, "client", in("Clients"))
	now := e.clk.Now().Unix()
	write := func(dev string, cpu func(i int) float64, disks map[string]float64) {
		for i := range 12 {
			checks := []model.Check{metricCheck("cpu", "CPU", model.Metric{Name: "cpu.usage", Value: cpu(i), Unit: "%"})}
			for inst, v := range disks {
				checks = append(checks, metricCheck("disk:"+inst, "Platte", model.Metric{Name: "disk.usage", Instance: inst, Value: v, Unit: "%"}))
			}
			if err := e.st.WriteMetrics(dev, now-int64(11-i)*300, checks); err != nil {
				t.Fatal(err)
			}
		}
	}
	flat := func(v float64) func(int) float64 { return func(int) float64 { return v } }
	write("alpha", func(i int) float64 { return float64(i * 2) }, map[string]float64{"/": 40, "/data": 96})
	write("beta", flat(50), map[string]float64{"C:": 70})
	write("client", flat(99), map[string]float64{"C:": 10})
	return e
}

func (e *env) tile(t *testing.T, tl Tile) TileData {
	t.Helper()
	d, errs, err := e.c.PreviewTile(tl)
	if err != nil || len(errs) > 0 {
		t.Fatalf("%+v: %v %v", tl, errs, err)
	}
	return d
}

func show(d TileData) string {
	var out []string
	for _, it := range d.Items {
		s := fmt.Sprintf("%s=%g", it.Key, *it.Value)
		if it.State != "" && it.State != model.StateOK {
			s += " " + it.State
		}
		if it.Off {
			s += " off"
		}
		out = append(out, s)
	}
	return strings.Join(out, ", ")
}

func TestTileData(t *testing.T) {
	e := boardEnv(t)
	for _, tc := range []struct {
		name string
		tile Tile
		want string
	}{
		{"all devices, highest first, state by threshold", Tile{Metric: "disk.usage"}, "alpha|/data=96 crit, beta|C:=70, alpha|/=40, client|C:=10"},
		{"folder with subfolder", Tile{Metric: "disk.usage", Folders: []string{"Server"}, Sort: "name"}, "alpha|/=40, alpha|/data=96 crit, beta|C:=70"},
		{"device, lowest first", Tile{Metric: "disk.usage", Devices: []string{"alpha"}, Sort: "value_asc"}, "alpha|/=40, alpha|/data=96 crit"},
		{"one entry per device: highest", Tile{Metric: "disk.usage", Group: GroupDevice}, "alpha=96 crit, beta=70, client=10"},
		{"one entry per device: average", Tile{Metric: "disk.usage", Group: GroupDevice, Agg: "avg"}, "beta=70, alpha=68 crit, client=10"},
		{"everything: sum", Tile{Metric: "disk.usage", Group: GroupAll, Agg: "sum"}, "all=216 crit"},
		{"limit", Tile{Metric: "disk.usage", Limit: 1}, "alpha|/data=96 crit"},
		{"excluded entries are offered, but do not count", Tile{Metric: "disk.usage", Limit: 1, Exclude: []string{"alpha|/data"}}, "alpha|/data=96 crit off, beta|C:=70"},
		{"average of the range", Tile{Metric: "cpu.usage", Devices: []string{"alpha"}, Stat: "avg", Range: "6h"}, "alpha|=11"},
		{"maximum of the range", Tile{Metric: "cpu.usage", Devices: []string{"alpha"}, Stat: "max", Range: "6h"}, "alpha|=22"},
		{"deleted device only", Tile{Metric: "disk.usage", Devices: []string{"gone"}}, ""},
		{"unknown metric", Tile{Metric: "nope.x"}, ""},
	} {
		if got := show(e.tile(t, tc.tile)); got != tc.want {
			t.Errorf("%s:\n got %s\nwant %s", tc.name, got, tc.want)
		}
	}
	if d := e.tile(t, Tile{Metric: "disk.usage", Limit: 1}); d.Total != 4 || d.Rest != 120 || d.Unit != "%" {
		t.Errorf("total %d rest %g unit %q", d.Total, d.Rest, d.Unit)
	}
}

// A gauge shows the limits of the threshold, or its own.
func TestTileGauge(t *testing.T) {
	e := boardEnv(t)
	one := func(tl Tile) TileItem {
		t.Helper()
		tl.Kind, tl.Devices = TileGauge, []string{"beta"}
		return e.tile(t, tl).Items[0]
	}
	if it := one(Tile{Metric: "disk.usage"}); it.State != model.StateOK || it.Warn == nil || *it.Warn != 85 || *it.Crit != 95 || it.Below {
		t.Errorf("threshold: %+v", it)
	}
	if it := one(Tile{Metric: "disk.usage", Warn: ptr(60), Crit: ptr(80)}); it.State != model.StateWarn || *it.Warn != 60 || *it.Crit != 80 || it.Below {
		t.Errorf("own limits: %+v", it)
	}
	if it := one(Tile{Metric: "disk.usage", Warn: ptr(90), Crit: ptr(75)}); it.State != model.StateCrit || !it.Below {
		t.Errorf("low values are bad: %+v", it)
	}
	if it := one(Tile{Metric: "disk.usage", Crit: ptr(70)}); it.State != model.StateCrit || it.Warn != nil {
		t.Errorf("red only: %+v", it)
	}
	if d := e.tile(t, Tile{Metric: "disk.usage", Devices: []string{"beta"}, Crit: ptr(1)}); d.Items[0].State != model.StateOK {
		t.Errorf("bars ignore the limits of a gauge: %+v", d.Items[0])
	}
	if d := e.tile(t, Tile{Metric: "disk.usage", Kind: TileScale, Devices: []string{"beta"}, Warn: ptr(10), Crit: ptr(20)}); *d.Items[0].Warn != 10 || *d.Items[0].Crit != 20 {
		t.Errorf("a scale has limits of its own like a gauge: %+v", d.Items[0])
	}
	if _, errs, _ := e.c.PreviewTile(Tile{Metric: "disk.usage", Kind: TileGauge, Min: ptr(50), Max: ptr(50)}); errs["max"] == "" {
		t.Errorf("empty scale: %v", errs)
	}
}

func TestTileLine(t *testing.T) {
	e := boardEnv(t)
	d := e.tile(t, Tile{Metric: "cpu.usage", Kind: TileLine, Folders: []string{"Server"}, Range: "1h"})
	if len(d.Items) != 2 || len(d.Items[0].Points) < 11 || d.Step < 60 {
		t.Fatalf("line: %d items, step %d", len(d.Items), d.Step)
	}
	d = e.tile(t, Tile{Metric: "cpu.usage", Kind: TileLine, Folders: []string{"Server"}, Range: "1h", Group: GroupAll, Agg: "sum"})
	if len(d.Items) != 1 {
		t.Fatalf("combined: %d items", len(d.Items))
	}
	if p := d.Items[0].Points; p[len(p)-1].Avg != 72 || !slices.IsSortedFunc(p, func(a, b store.Point) int { return int(a.TS - b.TS) }) {
		t.Errorf("combined: last %v", p[len(p)-1])
	}
}

// Old values: "last" shows what came in during the last day, a history what its range covers;
// a disabled device is left out.
// Short ranges, also for a device that is polled less often.
func TestTileShortRange(t *testing.T) {
	e := boardEnv(t)
	for rg, want := range map[string]string{"5m": "beta|=50, alpha|=21", "15m": "beta|=50, alpha|=19", "30m": "beta|=50, alpha|=16"} {
		if got := show(e.tile(t, Tile{Metric: "cpu.usage", Folders: []string{"Server"}, Stat: "avg", Range: rg})); got != want {
			t.Errorf("average of %s: %s, want %s", rg, got, want)
		}
	}
	start := e.clk.Now()
	e.c.Now = func() time.Time { return start.Add(20 * time.Minute) }
	e.c.mu.Lock()
	dv := e.c.devices["beta"]
	dv.Interval = 3600
	e.c.devices["beta"] = dv
	e.c.mu.Unlock()
	if got := show(e.tile(t, Tile{Metric: "cpu.usage", Folders: []string{"Server"}, Stat: "avg", Range: "15m"})); got != "beta|=50" {
		t.Errorf("hourly device keeps its value, a silent one does not: %s", got)
	}
	if _, errs, _ := e.c.PreviewTile(Tile{Metric: "cpu.usage", Range: "2m"}); errs["range"] == "" {
		t.Errorf("unknown range: %v", errs)
	}
}

func TestTileOldValues(t *testing.T) {
	e := boardEnv(t)
	start := e.clk.Now()
	e.c.Now = func() time.Time { return start.Add(30 * time.Hour) }
	if got := show(e.tile(t, Tile{Metric: "cpu.usage"})); got != "" {
		t.Errorf("last after 30 h: %s", got)
	}
	if got := show(e.tile(t, Tile{Metric: "cpu.usage", Stat: "max", Range: "7d"})); got != "client|=99 crit, beta|=50, alpha|=22" {
		t.Errorf("maximum of 7 days: %s", got)
	}
	e = boardEnv(t)
	e.c.mu.Lock()
	dv := e.c.devices["client"]
	dv.Enabled = false
	e.c.devices["client"] = dv
	e.c.mu.Unlock()
	if got := show(e.tile(t, Tile{Metric: "cpu.usage"})); got != "beta|=50, alpha|=22" {
		t.Errorf("with a disabled device: %s", got)
	}
	ms, err := e.c.BoardMetrics()
	if err != nil || len(ms) != 2 || ms[1] != (BoardMetric{Name: "disk.usage", Unit: "%", Series: 3, Devices: 2}) {
		t.Errorf("metrics: %+v %v", ms, err)
	}
}

// Text and time need no metric and keep only their own fields; tiles never overlap.
func TestBoardTextClockPlace(t *testing.T) {
	e := boardEnv(t)
	b, errs, err := e.c.SaveBoard(Board{Name: "Wand", Tiles: []Tile{
		{ID: "a", Metric: "cpu.usage", X: 0, Y: 4, W: 12, H: 10},
		{ID: "b", Kind: TileText, Text: " Serverraum\r\nEG ", Metric: "cpu.usage", Limit: 5, X: 6, Y: 0, W: 10, H: 6},
		{ID: "c", Kind: TileClock, Show: []string{"live", "x", "seconds"}, Text: "nein", X: 18, Y: 2, W: 6, H: 4},
		{ID: "d", Metric: "cpu.usage", X: 12, Y: 5, W: 12, H: 10}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if x := b.Tiles[1]; x.Text != "Serverraum\nEG" || x.Size != "m" || x.Align != "left" || x.Metric != "" || x.Limit != 0 || x.Devices == nil {
		t.Errorf("text: %+v", x)
	}
	if x := b.Tiles[2]; strings.Join(x.Show, " ") != "seconds live" || x.Text != "" {
		t.Errorf("clock: %+v", x)
	}
	if a, b1, c, d := b.Tiles[0].Y, b.Tiles[1].Y, b.Tiles[2].Y, b.Tiles[3].Y; a != 6 || b1 != 0 || c != 2 || d != 6 {
		t.Errorf("rows: %d %d %d %d", a, b1, c, d)
	}
	if data, err := e.c.BoardData(b.ID); err != nil || len(data) != 2 {
		t.Errorf("data: %v %v", data, err)
	}
	if d, errs, err := e.c.PreviewTile(Tile{Kind: TileClock}); err != nil || len(errs) > 0 || d.Items == nil {
		t.Errorf("preview: %+v %v %v", d, errs, err)
	}
	for field, tl := range map[string]Tile{"text": {Kind: TileText, Text: " "}, "size": {Kind: TileText, Text: "a", Size: "xxl"}, "x": {Kind: TileClock, W: 6, X: 19}, "y": {Kind: TileClock, Y: -1}} {
		if _, errs, _ := e.c.PreviewTile(tl); len(errs) != 1 || errs[field] == "" {
			t.Errorf("%s: %v", field, errs)
		}
	}
}

// Guests have their names; agents attached to a device can be left out.
func TestTileGuestsOwn(t *testing.T) {
	e := boardEnv(t)
	now := e.clk.Now().Unix()
	if err := e.st.WriteMetrics("alpha", now, []model.Check{
		metricCheck("pve:vm:101", "VM 101 fs01", model.Metric{Name: "guest.cpu", Instance: "vm/101", Value: 5, Unit: "%"}),
		metricCheck("pve:ct:7", "CT 7", model.Metric{Name: "guest.cpu", Instance: "ct/7", Value: 3, Unit: "%"}),
		metricCheck("pve:repl:101-0", "Replikation VM 101 → pve2", model.Metric{Name: "repl.age", Instance: "101-0", Value: 4, Unit: "min"})}); err != nil {
		t.Fatal(err)
	}
	e.c.mu.Lock()
	st := &devState{}
	st.st.Checks = []model.CheckStatus{{Check: model.Check{Key: "pve:vm:101", Name: "VM 101 fs01"}}, {Check: model.Check{Key: "pve:repl:101-0", Name: "Replikation VM 101 → pve2"}}}
	e.c.rt["alpha"] = st
	dv := e.c.devices["beta"]
	dv.ParentID = "alpha"
	e.c.devices["beta"] = dv
	e.c.mu.Unlock()
	d := e.tile(t, Tile{Metric: "guest.cpu"})
	if len(d.Items) != 2 || d.Items[0].Name != "VM 101 fs01" || d.Items[0].Key != "alpha|vm/101" || d.Items[1].Name != "CT 7" {
		t.Errorf("guests: %+v", d.Items)
	}
	if d := e.tile(t, Tile{Metric: "repl.age"}); len(d.Items) != 1 || d.Items[0].Name != "VM 101 → pve2" {
		t.Errorf("job: %+v", d.Items)
	}
	for want, tl := range map[string]Tile{
		"beta|=50, alpha|=22": {Devices: []string{"alpha"}},
		"alpha|=22":           {Devices: []string{"alpha"}, Own: true},
		"beta|=50":            {Devices: []string{"beta"}, Own: true},
	} {
		tl.Metric = "cpu.usage"
		if got := show(e.tile(t, tl)); got != want {
			t.Errorf("%v own %v: %s, want %s", tl.Devices, tl.Own, got, want)
		}
	}
}

func TestSaveBoard(t *testing.T) {
	e := boardEnv(t)
	b, errs, err := e.c.SaveBoard(Board{Name: "  Hardware   Server ", Tiles: []Tile{{Metric: "cpu.usage"}, {ID: "x", Metric: "disk.usage", Kind: TilePie}, {ID: "x", Metric: "disk.usage"}}})
	if err != nil || len(errs) > 0 {
		t.Fatal(errs, err)
	}
	if b.Name != "Hardware Server" || b.ID == "" || b.Rev != 1 || b.Tiles[0].Kind != TileBar || b.Tiles[0].Limit != 10 || b.Tiles[0].Devices == nil {
		t.Errorf("defaults: %+v", b)
	}
	if b.Tiles[0].ID == "" || b.Tiles[1].ID != "x" || b.Tiles[2].ID == "x" {
		t.Errorf("tile ids: %q %q %q", b.Tiles[0].ID, b.Tiles[1].ID, b.Tiles[2].ID)
	}
	data, err := e.c.BoardData(b.ID)
	if err != nil || len(data) != 3 || len(data["x"].Items) != 4 {
		t.Errorf("data: %v %v", data, err)
	}

	// somebody else saved in the meantime
	first, second := b, b
	first.Name = "Eins"
	if first, _, err = e.c.SaveBoard(first); err != nil || first.Rev != 2 || first.Created != b.Created {
		t.Fatalf("update: %+v %v", first, err)
	}
	if _, _, err = e.c.SaveBoard(second); !errors.Is(err, ErrBoardChanged) {
		t.Errorf("outdated change: %v", err)
	}

	bad := first
	bad.Name = ""
	bad.Tiles = []Tile{{Metric: "cpu.usage"},
		{Metric: "Nö", Kind: "3d", Range: "2h", Limit: 51, W: 25, H: -1, Color: "red", Group: "x", Agg: "x", Stat: "x", Sort: "x", Title: strings.Repeat("a", 81)},
		{Metric: "cpu.usage", Kind: TileLine, Limit: 9}}
	_, errs, err = e.c.SaveBoard(bad)
	if err != nil || len(errs) != 14 || errs["name"] == "" || errs["tiles.1.metric"] == "" || errs["tiles.2.limit"] == "" {
		t.Errorf("errors (%d): %v %v", len(errs), errs, err)
	}
	if _, errs, _ = e.c.SaveBoard(Board{Name: "x", Tiles: make([]Tile, maxTiles+1)}); errs["tiles"] == "" {
		t.Errorf("too many tiles: %v", errs)
	}

	if err := e.c.DeleteBoard(first.ID); err != nil {
		t.Fatal(err)
	}
	if err := e.c.DeleteBoard(first.ID); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("deleted twice: %v", err)
	}
	if _, _, err := e.c.SaveBoard(first); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("change of a deleted one: %v", err)
	}
	if list, err := e.c.Boards(); err != nil || list == nil || len(list) != 0 {
		t.Errorf("list: %v %v", list, err)
	}
}

// The board HomeBoard replaces the built-in overview: it is created by saving it and put back by deleting it.
func TestHomeBoard(t *testing.T) {
	e := boardEnv(t)
	home := Board{ID: HomeBoard, Name: "egal", Tiles: []Tile{{Kind: TileStatus, Show: []string{"crit"}, Size: "l"}, {Kind: TileProblems, Show: []string{"crit"}}, {Kind: TileOutlook, Show: []string{"updates"}, Size: "xl"}}}
	b, errs, err := e.c.SaveBoard(home)
	if err != nil || len(errs) > 0 || b.ID != HomeBoard || b.Name != "Übersicht" || b.Rev != 1 || b.Created == 0 {
		t.Fatalf("created %+v %v %v", b, errs, err)
	}
	if b.Tiles[0].Size != "" || b.Tiles[1].Size != "m" || b.Tiles[2].Size != "" {
		t.Errorf("sizes %q %q %q", b.Tiles[0].Size, b.Tiles[1].Size, b.Tiles[2].Size)
	}
	if _, _, err = e.c.SaveBoard(home); !errors.Is(err, ErrBoardChanged) { // somebody else started at the same time
		t.Errorf("created twice: %v", err)
	}
	if b, _, err = e.c.SaveBoard(b); err != nil || b.Rev != 2 {
		t.Errorf("changed: %+v %v", b, err)
	}
	if err = e.c.DeleteBoard(HomeBoard); err != nil {
		t.Fatal(err)
	}
	if _, _, err = e.c.SaveBoard(b); !errors.Is(err, store.ErrNotFound) { // a page still open does not bring it back
		t.Errorf("saved after it was put back: %v", err)
	}
	if _, errs, _ = e.c.SaveBoard(Board{Name: "x", Tiles: []Tile{{Kind: TileEvents, Size: "huge"}}}); errs["tiles.0.size"] == "" {
		t.Errorf("size accepted: %v", errs)
	}
}

// JSON has no infinity: absurd values of one agent must not cost the whole dashboard.
func TestTileOverflow(t *testing.T) {
	e := newEnv(t, Options{})
	id := e.agentDevice(t, "broken", nil)
	var ms []model.Metric
	for i := range 4 {
		ms = append(ms, model.Metric{Name: "cpu.usage", Instance: fmt.Sprint(i), Value: 1.7e308, Unit: "%"})
	}
	e.report(t, id, metricCheck("cpu", "CPU", ms...))
	for _, tl := range []Tile{
		{Kind: TileNumber, Metric: "cpu.usage", Group: GroupAll, Agg: "sum"},
		{Kind: TileNumber, Metric: "cpu.usage", Group: GroupAll, Agg: "avg"},
		{Kind: TileLine, Metric: "cpu.usage", Group: GroupAll, Agg: "sum"},
		{Kind: TilePie, Metric: "cpu.usage", Group: GroupSeries, Limit: 1}, // the rest is a sum too
	} {
		d := e.tile(t, tl)
		if _, err := json.Marshal(d); err != nil || len(d.Items) != 1 {
			t.Errorf("%s %s: %d items, %v", tl.Kind, tl.Agg, len(d.Items), err)
		}
	}
}
