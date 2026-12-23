package core

import (
	"cmp"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/store"
)

// Boards are the dashboards users build themselves: named pages of tiles placed freely on a grid.
// A tile shows one metric of the chosen devices as bars, columns, pie, donut, gauge, scale, line or number,
// a part of the overview (infotile.go), or a text or the time. Boards are shared by all users. The page "Übersicht" is the built-in one
// (dashboard.go) until somebody arranges it their own way: then it is the board HomeBoard.

// KindBoard is the object kind of Board.
const KindBoard = "board"

// HomeBoard is the ID of the board shown as the page "Übersicht". It is created by saving it with
// this ID; deleting it brings the built-in page back.
const HomeBoard = "home"

// Kinds of a tile.
const (
	TileBar    = "bar"    // horizontal bars, one per entry
	TileColumn = "column" // vertical bars
	TilePie    = "pie"    // a percentage: used/free per entry; anything else: shares of the sum
	TileDonut  = "donut"  // like pie, as a ring
	TileGauge  = "gauge"  // a dial with a needle and the ranges of the threshold
	TileScale  = "scale"  // like gauge, as a straight bar with a mark at the value
	TileLine   = "line"   // history
	TileNumber = "number" // large figures
	TileText   = "text"   // a text of the user's own
	TileClock  = "clock"  // the time, and whether the dashboard is live
	// parts of the overview, see infotile.go
	TileStatus   = "status"   // how many devices and services are fine
	TileProblems = "problems" // the open problems
	TileOutlook  = "outlook"  // backups, storage, expiry dates and updates
	TileEvents   = "events"   // what happened in the last hours
	TileMap      = "map"      // the network map (netmap.go)
)

// What one entry of a tile stands for.
const (
	GroupSeries = "series" // every disk, port, … on its own
	GroupDevice = "device" // one entry per device
	GroupAll    = "all"    // everything in one entry
)

const (
	maxBoards       = 50
	maxTiles        = 40
	maxBoardName    = 80
	maxTileText     = 4000
	boardCols       = 24 // columns of the grid; a row is 24 px high
	maxTileRows     = 60
	maxBoardRow     = 5000
	maxTileEntries  = 50
	maxTileLines    = 100 // of a list of problems or events
	maxLineEntries  = 8   // as many as there are colours that can be told apart
	maxTileExclude  = 100
	maxTileSeries   = 150       // series read for the history of one tile
	tileMaxAge      = 24 * 3600 // "last": values older than this are not shown
	tileStatBuckets = 48        // buckets read for average, maximum and minimum of a range
)

// ErrBoardChanged is returned when a board was saved by somebody else in the meantime.
var ErrBoardChanged = errors.New("Das Dashboard wurde inzwischen an anderer Stelle geändert. Bitte die Seite neu laden.")

var (
	tileKinds  = []string{TileBar, TileColumn, TilePie, TileDonut, TileGauge, TileScale, TileLine, TileNumber, TileText, TileClock, TileStatus, TileProblems, TileOutlook, TileEvents, TileMap}
	tileGroups = []string{GroupSeries, GroupDevice, GroupAll}
	tileAggs   = []string{"max", "min", "avg", "sum"}
	tileStats  = []string{"last", "avg", "max", "min"}
	tileSorts  = []string{"value", "value_asc", "name"}
	tileSizes  = []string{"s", "m", "l", "xl"}
	tileAligns = []string{"left", "center", "right"}
	mapFlows   = []string{"down", "right"}
	mapGuests  = []string{"map", "below", "right", "closed"}
	tileColors = []string{"state", "multi", "c0", "c1", "c2", "c3", "c4", "c5"}
)

// tileRanges are the time ranges of a tile with their bucket size for a line.
var tileRanges = map[string]struct{ span, step int64 }{
	"5m":  {300, 60},
	"15m": {900, 60},
	"30m": {1800, 60},
	"1h":  {3600, 60},
	"6h":  {6 * 3600, 120},
	"24h": {24 * 3600, 300},
	"7d":  {7 * 86400, 1800},
	"30d": {30 * 86400, 7200},
	"1y":  {365 * 86400, 86400},
}

// Tile is one field of a board.
type Tile struct {
	ID     string `json:"id"`
	Title  string `json:"title"` // "" = the name of the metric
	Kind   string `json:"kind"`
	Metric string `json:"metric"` // metric name, e.g. "cpu.usage"
	// Devices and Folders choose the devices (attached agents included); both empty = all.
	Devices []string `json:"devices"`
	Folders []string `json:"folders"`
	// Own leaves out agents attached to the chosen devices (one on a Proxmox node shows it twice).
	Own bool `json:"own,omitempty"`
	// Exclude are entries left out, by TileItem.Key.
	Exclude []string `json:"exclude"`
	Group   string   `json:"group"` // series, device, all
	Agg     string   `json:"agg"`   // how values are combined with group device or all: max, min, avg, sum
	Stat    string   `json:"stat"`  // last, or avg, max, min over Range (not for a line)
	Range   string   `json:"range"`
	Sort    string   `json:"sort"`  // value (highest first), value_asc, name
	Limit   int      `json:"limit"` // entries shown
	Color   string   `json:"color"` // state (by threshold), multi, c0 … c5
	// Place and size on the grid. Tiles never overlap, see settleTiles.
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h"`
	// Gauge and scale only: ends of the scale (nil = chosen by the values) and limits of the yellow and red
	// range (both nil = the threshold of the device). Crit below Warn: low values are bad.
	Min  *float64 `json:"min,omitempty"`
	Max  *float64 `json:"max,omitempty"`
	Warn *float64 `json:"warn,omitempty"`
	Crit *float64 `json:"crit,omitempty"`
	Size string   `json:"size,omitempty"` // of the letters of a text or list: s, m, l, xl
	// Text only.
	Text  string `json:"text,omitempty"`
	Align string `json:"align,omitempty"` // left, center, right
	// Show lists what a clock shows besides hours and minutes, or the parts of the overview the tile
	// shows (tileShows).
	Show []string `json:"show,omitempty"`
	// Map only: the way it runs from the internet on, and where the VMs of a host stand (closed: only
	// their number).
	Flow   string `json:"flow,omitempty"`   // down, right
	Guests string `json:"guests,omitempty"` // map (as arranged there), below, right, closed
}

// hasData reports whether the tile shows anything of the monitoring.
func (t Tile) hasData() bool { return t.Kind != TileText && t.Kind != TileClock }

// limits are the limits of a gauge's or scale's own, if it has any.
func (t Tile) limits() (model.Threshold, bool) {
	if t.Kind != TileGauge && t.Kind != TileScale || (t.Warn == nil && t.Crit == nil) {
		return model.Threshold{}, false
	}
	return model.Threshold{Metric: t.Metric, Warn: t.Warn, Crit: t.Crit, Below: t.Warn != nil && t.Crit != nil && *t.Crit < *t.Warn}, true
}

// Board is a dashboard.
type Board struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Tiles   []Tile `json:"tiles"`
	Rev     int    `json:"rev"` // counts the changes, see ErrBoardChanged
	Created int64  `json:"created"`
	Updated int64  `json:"updated"`
}

// TileItem is one entry of a tile.
type TileItem struct {
	Key      string        `json:"key"` // device id, "|" and instance (group series), device id or "all"
	DeviceID string        `json:"device_id,omitempty"`
	Device   string        `json:"device,omitempty"`
	Instance string        `json:"instance,omitempty"`
	Name     string        `json:"name,omitempty"` // of a guest or job, where Instance is only its number
	CheckKey string        `json:"check_key,omitempty"`
	Count    int           `json:"count"` // series combined in it
	Value    *float64      `json:"value"`
	State    string        `json:"state"`          // ok, warn, crit by the thresholds, "" without one
	Warn     *float64      `json:"warn,omitempty"` // limits State follows
	Crit     *float64      `json:"crit,omitempty"`
	Below    bool          `json:"below,omitempty"` // low values are bad
	TS       int64         `json:"ts"`              // time of the latest value
	Off      bool          `json:"off,omitempty"`
	Points   []store.Point `json:"points,omitempty"`
}

// TileData is what a tile shows.
type TileData struct {
	From   int64      `json:"from"`
	To     int64      `json:"to"`
	Step   int64      `json:"step"`
	Unit   string     `json:"unit"`
	Total  int        `json:"total"`  // entries before the limit
	Rest   float64    `json:"rest"`   // sum of the entries beyond the limit (shares of a pie)
	Capped bool       `json:"capped"` // more series than are read (maxTileSeries)
	Items  []TileItem `json:"items"`
	// Instead of Items, by the kind of the tile (infotile.go).
	Status   *TileStatusData `json:"status,omitempty"`
	Problems []DashCheck     `json:"problems,omitempty"`
	Outlook  *Outlook        `json:"outlook,omitempty"`
	Events   []store.Event   `json:"events,omitempty"`
	Map      *NetworkMap     `json:"map,omitempty"` // Unplaced is empty, Total its length
}

// BoardMetric is a metric a tile can show.
type BoardMetric struct {
	Name    string `json:"name"`
	Unit    string `json:"unit"`
	Series  int    `json:"series"`
	Devices int    `json:"devices"`
}

// validateTile normalizes a tile; errors are keyed prefix+field.
func validateTile(t *Tile, prefix string, errs map[string]string) {
	t.Title = strings.Join(strings.Fields(t.Title), " ")
	if len([]rune(t.Title)) > maxBoardName {
		errs[prefix+"title"] = fmt.Sprintf("Höchstens %d Zeichen.", maxBoardName)
	}
	oneOf := func(field string, v *string, def string, allowed []string) {
		if *v == "" {
			*v = def
		}
		if !slices.Contains(allowed, *v) {
			errs[prefix+field] = "Ungültige Auswahl."
		}
	}
	number := func(field string, v *int, def, low, top int, msg string) {
		if *v == 0 {
			*v = def
		}
		if *v < low || *v > top {
			errs[prefix+field] = msg
		}
	}
	oneOf("kind", &t.Kind, TileBar, tileKinds)
	number("w", &t.W, 12, 2, boardCols, "Ungültige Breite.")
	number("h", &t.H, 16, 2, maxTileRows, "Ungültige Höhe.")
	number("x", &t.X, 0, 0, max(0, boardCols-t.W), "Ungültige Position.")
	number("y", &t.Y, 0, 0, maxBoardRow, "Ungültige Position.")
	if !t.hasData() || t.isInfo() {
		// nothing but what belongs to the kind
		n := Tile{ID: t.ID, Title: t.Title, Kind: t.Kind, X: t.X, Y: t.Y, W: t.W, H: t.H, Devices: []string{}, Folders: []string{}, Exclude: []string{}}
		for _, s := range tileShows[t.Kind] {
			if slices.Contains(t.Show, s) {
				n.Show = append(n.Show, s)
			}
		}
		if t.Kind == TileMap { // always the whole network
			n.Flow, n.Guests = t.Flow, t.Guests
		} else if t.isInfo() {
			n.Devices, n.Folders = tileTargets(*t)
			if t.isList() {
				n.Limit, n.Size = t.Limit, t.Size
			}
		} else if t.Kind == TileText {
			n.Text, n.Size, n.Align = strings.TrimSpace(strings.ReplaceAll(t.Text, "\r\n", "\n")), t.Size, t.Align
		}
		*t = n
		if t.isList() {
			number("limit", &t.Limit, maxTileLines, 1, maxTileLines, fmt.Sprintf("Zwischen 1 und %d angeben.", maxTileLines))
		}
		if t.Kind == TileMap {
			oneOf("flow", &t.Flow, "down", mapFlows)
			oneOf("guests", &t.Guests, "map", mapGuests)
			return
		}
		if t.isInfo() && t.Kind != TileEvents && (len(t.Show) == 0 || slices.Equal(t.Show, []string{"acked"})) {
			errs[prefix+"show"] = "Mindestens eine Angabe wählen."
		}
		if t.Kind == TileText || t.isList() {
			oneOf("size", &t.Size, "m", tileSizes)
		}
		if t.Kind == TileText {
			oneOf("align", &t.Align, "left", tileAligns)
			if t.Text == "" {
				errs[prefix+"text"] = "Text fehlt."
			} else if len([]rune(t.Text)) > maxTileText {
				errs[prefix+"text"] = fmt.Sprintf("Höchstens %d Zeichen.", maxTileText)
			}
		}
		return
	}
	t.Text, t.Size, t.Align, t.Show, t.Flow, t.Guests = "", "", "", nil, "", ""
	if t.Metric = strings.TrimSpace(t.Metric); len(t.Metric) > 64 || !metricRe.MatchString(t.Metric) {
		errs[prefix+"metric"] = "Messwert wählen."
	}
	oneOf("group", &t.Group, GroupSeries, tileGroups)
	oneOf("agg", &t.Agg, "max", tileAggs)
	oneOf("stat", &t.Stat, "last", tileStats)
	oneOf("sort", &t.Sort, "value", tileSorts)
	oneOf("color", &t.Color, "state", tileColors)
	if t.Range == "" {
		t.Range = "24h"
	}
	if _, ok := tileRanges[t.Range]; !ok {
		errs[prefix+"range"] = "Unbekannter Zeitraum."
	}
	top := maxTileEntries
	if t.Kind == TileLine {
		top = maxLineEntries
	}
	number("limit", &t.Limit, min(10, top), 1, top, fmt.Sprintf("Zwischen 1 und %d angeben.", top))
	if t.Min != nil && t.Max != nil && *t.Max <= *t.Min {
		errs[prefix+"max"] = "Muss größer sein als der Anfang der Skala."
	}
	t.Devices, t.Folders = tileTargets(*t)
	if t.Exclude = uniq(t.Exclude); len(t.Exclude) > maxTileExclude {
		errs[prefix+"exclude"] = fmt.Sprintf("Höchstens %d Einträge ausblenden.", maxTileExclude)
	}
}

// tileTargets are the normalized devices and folders of a tile. A deleted device stays in the list:
// without it a tile of only that device would show all.
func tileTargets(t Tile) (devices, folders []string) {
	for _, f := range t.Folders {
		folders = append(folders, NormalizeGroup(f))
	}
	return uniq(t.Devices), uniq(folders)
}

// settleTiles moves tiles down that overlap one further up (or further left in the same row).
func settleTiles(tiles []Tile) {
	order := make([]*Tile, len(tiles))
	for i := range tiles {
		order[i] = &tiles[i]
	}
	slices.SortStableFunc(order, func(a, b *Tile) int { return cmp.Or(cmp.Compare(a.Y, b.Y), cmp.Compare(a.X, b.X)) })
	for i, t := range order {
		for again := true; again; {
			again = false
			for _, o := range order[:i] {
				if t.X < o.X+o.W && o.X < t.X+t.W && t.Y < o.Y+o.H && o.Y < t.Y+t.H {
					t.Y, again = o.Y+o.H, true
				}
			}
		}
	}
}

// uniq drops empty and repeated strings; never nil.
func uniq(list []string) []string {
	out := []string{}
	seen := map[string]bool{"": true}
	for _, s := range list {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// Boards lists the dashboards by name.
func (c *Core) Boards() ([]Board, error) {
	list, err := store.List[Board](c.St, KindBoard)
	if err != nil {
		return nil, err
	}
	slices.SortStableFunc(list, func(a, b Board) int {
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return list, nil
}

// Board returns one dashboard or store.ErrNotFound.
func (c *Core) Board(id string) (Board, error) {
	var b Board
	err := c.St.Get(KindBoard, id, &b)
	return b, err
}

// SaveBoard creates (empty ID) or updates a dashboard. A change must carry the Rev it is based on.
func (c *Core) SaveBoard(b Board) (Board, map[string]string, error) {
	c.mu.Lock() // one change at a time: Rev is compared and written
	defer c.mu.Unlock()
	now := c.Now().Unix()
	if b.ID != "" {
		old, err := c.Board(b.ID)
		if errors.Is(err, store.ErrNotFound) && b.ID == HomeBoard && b.Rev == 0 {
			old, err = Board{Created: now}, nil
		}
		if err != nil {
			return Board{}, nil, err
		}
		if b.Rev != old.Rev {
			return Board{}, nil, ErrBoardChanged
		}
		b.Created = old.Created
	}
	if b.ID == HomeBoard {
		b.Name = "Übersicht"
	}
	errs := map[string]string{}
	b.Name = strings.Join(strings.Fields(b.Name), " ")
	switch {
	case b.Name == "":
		errs["name"] = "Name fehlt."
	case len([]rune(b.Name)) > maxBoardName:
		errs["name"] = fmt.Sprintf("Höchstens %d Zeichen.", maxBoardName)
	}
	if len(b.Tiles) > maxTiles {
		errs["tiles"] = fmt.Sprintf("Höchstens %d Kacheln je Dashboard.", maxTiles)
		return Board{}, errs, nil
	}
	b.Tiles = append([]Tile{}, b.Tiles...)
	ids := map[string]bool{}
	for i := range b.Tiles {
		t := &b.Tiles[i]
		validateTile(t, fmt.Sprintf("tiles.%d.", i), errs)
		if t.ID == "" || len(t.ID) > 16 || ids[t.ID] {
			t.ID = newID(8)
		}
		ids[t.ID] = true
	}
	if b.ID == "" {
		list, err := store.List[Board](c.St, KindBoard)
		if err != nil {
			return Board{}, nil, err
		}
		list = slices.DeleteFunc(list, func(o Board) bool { return o.ID == HomeBoard })
		if len(list) >= maxBoards {
			errs["name"] = fmt.Sprintf("Höchstens %d Dashboards.", maxBoards)
		}
	}
	if len(errs) > 0 {
		return Board{}, errs, nil
	}
	settleTiles(b.Tiles)
	if b.ID == "" {
		b.ID, b.Created, b.Rev = newID(8), now, 0
	}
	b.Rev++
	b.Updated = now
	if err := c.St.Put(KindBoard, b.ID, b); err != nil {
		return Board{}, nil, err
	}
	return b, nil, nil
}

// DeleteBoard removes a dashboard.
func (c *Core) DeleteBoard(id string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if _, err := c.Board(id); err != nil {
		return err
	}
	return c.St.Delete(KindBoard, id)
}

// BoardMetrics lists the metrics with values of the last day, by name.
func (c *Core) BoardMetrics() ([]BoardMetric, error) {
	all, err := c.St.LatestSeries()
	if err != nil {
		return nil, err
	}
	enabled := map[string]bool{}
	for _, d := range c.Devices() {
		enabled[d.ID] = d.Enabled
	}
	cut := c.Now().Unix() - tileMaxAge
	by, devs := map[string]*BoardMetric{}, map[string]map[string]bool{}
	for _, se := range all {
		if !enabled[se.DeviceID] || se.LastTS < cut {
			continue
		}
		m := by[se.Name]
		if m == nil {
			m = &BoardMetric{Name: se.Name, Unit: se.Unit}
			by[se.Name], devs[se.Name] = m, map[string]bool{}
		}
		m.Series++
		devs[se.Name][se.DeviceID] = true
	}
	out := []BoardMetric{}
	for n, m := range by {
		m.Devices = len(devs[n])
		out = append(out, *m)
	}
	slices.SortFunc(out, func(a, b BoardMetric) int { return cmp.Compare(a.Name, b.Name) })
	return out, nil
}

// PreviewTile validates a tile and returns its data; excluded entries are included (Off), so the
// editor can offer them.
func (c *Core) PreviewTile(t Tile) (TileData, map[string]string, error) {
	errs := map[string]string{}
	if validateTile(&t, "", errs); len(errs) > 0 {
		return TileData{}, errs, nil
	}
	if !t.hasData() {
		return TileData{Items: []TileItem{}}, nil, nil
	}
	d, err := c.tileData(t, true)
	return d, nil, err
}

// BoardData returns the data of the tiles that show anything of the monitoring by tile id.
func (c *Core) BoardData(id string) (map[string]TileData, error) {
	b, err := c.Board(id)
	if err != nil {
		return nil, err
	}
	out := make(map[string]TileData, len(b.Tiles))
	for _, t := range b.Tiles {
		if !t.hasData() {
			continue
		}
		if out[t.ID], err = c.tileData(t, false); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// tileEntry collects the series of one entry.
type tileEntry struct {
	item   TileItem
	series []store.Series
}

// tileData reads what a tile shows; withOff also returns the excluded entries.
func (c *Core) tileData(t Tile, withOff bool) (TileData, error) {
	if t.isInfo() {
		return c.infoTile(t)
	}
	now := c.Now().Unix()
	rg := tileRanges[t.Range]
	out := TileData{From: now - rg.span, To: now, Items: []TileItem{}}
	all, err := c.St.LatestSeries(t.Metric)
	if err != nil {
		return out, err
	}
	devs := map[string]model.Device{}
	c.mu.Lock()
	for id, d := range c.devices {
		if t.Own && d.ParentID != "" && !slices.Contains(t.Devices, id) {
			continue
		}
		if d.Enabled && (len(t.Devices)+len(t.Folders) == 0 || c.targetMatches(t.Devices, t.Folders, d)) {
			devs[id] = d.Clone()
		}
	}
	c.mu.Unlock()

	line := t.Kind == TileLine
	history := line || t.Stat != "last"
	// cut is the oldest latest value of a series that still counts. A device polled less often than
	// a short range is long keeps its entry: its last value is the current one until the next poll.
	cut := func(d model.Device) int64 {
		switch {
		case line:
			return out.From
		case history:
			return min(out.From, now-2*int64(d.PollInterval()))
		}
		return now - tileMaxAge
	}
	entries, byKey := []*tileEntry{}, map[string]*tileEntry{}
	for _, se := range all {
		d, ok := devs[se.DeviceID]
		if !ok || se.LastTS < cut(d) || math.IsNaN(se.LastValue) || math.IsInf(se.LastValue, 0) {
			continue
		}
		it := TileItem{Key: se.DeviceID + "|" + se.Instance, DeviceID: d.ID, Device: d.Name, Instance: se.Instance, CheckKey: se.CheckKey}
		switch t.Group {
		case GroupDevice:
			it.Key, it.Instance, it.CheckKey = d.ID, "", ""
		case GroupAll:
			it = TileItem{Key: GroupAll}
		}
		if it.Off = slices.Contains(t.Exclude, it.Key); it.Off && !withOff {
			continue
		}
		if out.Unit == "" {
			out.Unit = se.Unit
		}
		e := byKey[it.Key]
		if e == nil {
			e = &tileEntry{item: it}
			byKey[it.Key], entries = e, append(entries, e)
		}
		e.series = append(e.series, se)
		e.item.Count++
		e.item.TS = max(e.item.TS, se.LastTS)
	}

	points := map[int64][]store.Point{}
	if history {
		ids, interval := []int64{}, int64(60)
		for _, e := range entries {
			for _, se := range e.series {
				if len(ids) == maxTileSeries {
					out.Capped = true
					break
				}
				ids = append(ids, se.ID)
				d := devs[se.DeviceID]
				interval = max(interval, (int64(d.PollInterval())+59)/60*60)
			}
		}
		step := rg.step
		if !line {
			step = rg.span / tileStatBuckets
		}
		out.Step = max(step, interval, c.St.Resolution(out.From))
		if len(ids) > 0 {
			if points, err = c.St.Query(ids, out.From, out.To, out.Step); err != nil {
				return out, err
			}
		}
	}

	settings := c.Settings()
	own, hasOwn := t.limits()
	for _, e := range entries {
		vals := []float64{}
		for _, se := range e.series {
			v, ok := se.LastValue, true
			if !line && t.Stat != "last" {
				if pts, read := points[se.ID]; !read {
					ok = false // beyond maxTileSeries
				} else if x, found := pointStat(pts, t.Stat); found {
					v = x
				} else {
					ok = se.LastTS < out.From
				}
			}
			if !ok {
				continue
			}
			vals = append(vals, v)
			if hasOwn {
				continue
			}
			d := devs[se.DeviceID]
			lists := append(append([][]model.Threshold{d.Thresholds}, settings.SharedThresholds(d)...), model.DefaultThresholds())
			if th, ok := findThreshold(model.Metric{Name: se.Name, Instance: se.Instance}, lists...); ok {
				if st, _ := judge(th, v); e.item.State == "" || model.Rank(st) > model.Rank(e.item.State) {
					e.item.State, e.item.Warn, e.item.Crit, e.item.Below = st, th.Warn, th.Crit, th.Below
				}
			}
		}
		if len(vals) > 0 {
			v := aggregate(vals, t.Agg)
			e.item.Value = &v
			if hasOwn {
				e.item.State, _ = judge(own, v)
				e.item.Warn, e.item.Crit, e.item.Below = own.Warn, own.Crit, own.Below
			}
		}
		if line {
			lists := make([][]store.Point, len(e.series))
			for i, se := range e.series {
				lists[i] = points[se.ID]
			}
			e.item.Points = mergePoints(lists, t.Agg)
		}
	}
	entries = slices.DeleteFunc(entries, func(e *tileEntry) bool {
		return e.item.Value == nil || (line && len(e.item.Points) == 0)
	})
	if t.Group == GroupSeries {
		c.nameEntries(entries)
	}
	sortEntries(entries, t.Sort)

	// the limit counts the entries shown; the excluded ones come on top in the editor
	for _, e := range entries {
		if e.item.Off {
			e.item.Points = nil
			out.Items = append(out.Items, e.item)
			continue
		}
		if out.Total++; out.Total <= t.Limit {
			out.Items = append(out.Items, e.item)
		} else {
			out.Rest = finite(out.Rest + *e.item.Value)
		}
	}
	return out, nil
}

// nameEntries sets the names of Proxmox guests ("vm/101" → "VM 101 fs01") and replication jobs from
// the checks that stand for them.
func (c *Core) nameEntries(entries []*tileEntry) {
	c.mu.Lock()
	defer c.mu.Unlock()
	names := map[string]map[string]string{} // device → check key → name
	for _, e := range entries {
		key, name := "", ""
		if kind, id, ok := strings.Cut(e.item.Instance, "/"); ok && (kind == "vm" || kind == "ct") {
			key, name = "pve:"+kind+":"+id, strings.ToUpper(kind)+" "+id
		} else if strings.HasPrefix(e.item.CheckKey, "pve:repl:") {
			key = e.item.CheckKey
		} else {
			continue
		}
		byKey := names[e.item.DeviceID]
		if byKey == nil {
			byKey = map[string]string{}
			names[e.item.DeviceID] = byKey
			if rt := c.rt[e.item.DeviceID]; rt != nil {
				for _, cs := range rt.st.Checks {
					byKey[cs.Key] = cs.Name
				}
			}
		}
		e.item.Name = cmp.Or(strings.TrimPrefix(byKey[key], "Replikation "), name)
	}
}

// sortEntries orders by value or name; equal values by name.
func sortEntries(entries []*tileEntry, by string) {
	slices.SortStableFunc(entries, func(a, b *tileEntry) int {
		val := 0
		switch by {
		case "value":
			val = cmp.Compare(*b.item.Value, *a.item.Value)
		case "value_asc":
			val = cmp.Compare(*a.item.Value, *b.item.Value)
		}
		return cmp.Or(val,
			cmp.Compare(strings.ToLower(a.item.Device), strings.ToLower(b.item.Device)),
			cmp.Compare(strings.ToLower(cmp.Or(a.item.Name, a.item.Instance)), strings.ToLower(cmp.Or(b.item.Name, b.item.Instance))),
			cmp.Compare(a.item.Key, b.item.Key))
	})
}

// finite limits an overflow to the largest number: JSON has no infinity, one absurd value would
// cost the whole dashboard.
func finite(v float64) float64 { return max(-math.MaxFloat64, min(v, math.MaxFloat64)) }

// aggregate combines values: max, min, sum or else the average. vals is not empty.
func aggregate(vals []float64, how string) float64 {
	switch how {
	case "max":
		return slices.Max(vals)
	case "min":
		return slices.Min(vals)
	}
	sum := 0.0
	for _, v := range vals {
		sum += v
	}
	if how == "sum" {
		return finite(sum)
	}
	return finite(sum / float64(len(vals)))
}

// pointStat is the average, maximum or minimum of a history; false without a value.
func pointStat(pts []store.Point, stat string) (float64, bool) {
	vals := []float64{}
	for _, p := range pts {
		v := p.Avg
		switch stat {
		case "max":
			v = p.Max
		case "min":
			v = p.Min
		}
		if !math.IsNaN(v) && !math.IsInf(v, 0) {
			vals = append(vals, v)
		}
	}
	if len(vals) == 0 {
		return 0, false
	}
	return aggregate(vals, stat), true
}

// mergePoints combines several histories bucket by bucket. A single one is kept as it is; a
// combined one has no minimum and maximum of its own (they are set to the value).
func mergePoints(lists [][]store.Point, how string) []store.Point {
	if len(lists) == 1 {
		return lists[0]
	}
	by := map[int64][]float64{}
	for _, l := range lists {
		for _, p := range l {
			if !math.IsNaN(p.Avg) {
				by[p.TS] = append(by[p.TS], p.Avg)
			}
		}
	}
	out := make([]store.Point, 0, len(by))
	for ts, vals := range by {
		v := aggregate(vals, how)
		out = append(out, store.Point{TS: ts, Avg: v, Min: v, Max: v})
	}
	slices.SortFunc(out, func(a, b store.Point) int { return cmp.Compare(a.TS, b.TS) })
	return out
}
