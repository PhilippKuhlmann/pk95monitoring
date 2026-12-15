// Package smart evaluates the SMART values of disks for the Proxmox VE collector and the agent.
package smart

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"pk95monitoring/internal/model"
)

// Group is the UI section of the disk checks.
const Group = "Platten"

// NoValues is the hint of a disk without SMART values.
const NoValues = "Die SMART-Werte sind nicht lesbar (z. B. hinter einem RAID-Controller). Ein drohender Ausfall wird hier nicht erkannt."

// Attr is a SMART attribute of an ATA disk.
type Attr struct {
	ID   int
	Name string
	Raw  string
	Fail string // FAILING_NOW: at or below the threshold of the manufacturer
}

// Disk is a physical disk with its SMART result.
type Disk struct {
	Key, Name, Instance string // of the check and its metrics
	Model, Serial       string
	Type                string // HDD, SSD, NVME …
	Size                string
	Health              string // PASSED, OK, FAILED, UNKNOWN …
	Values              Values
}

// metricNames are the metrics of a disk check in their order.
var metricNames = []string{"disk.temp", "disk.wearout", "disk.spare", "disk.reallocated", "disk.pending", "disk.uncorrectable", "disk.media_errors", "disk.crc_errors"}

// Check reports the disk. The thresholds of the disk.* metrics decide warn/crit; the native
// state covers SMART FAILED, attributes failing now and NVMe critical warnings. A disk without
// values is marked Unreadable (the core warns when it had some before); it is unknown unless its
// health is known.
func (d Disk) Check() model.Check {
	health, sv := strings.ToUpper(strings.TrimSpace(d.Health)), d.Values
	ch := model.Check{Key: d.Key, Name: d.Name, Group: Group, State: model.StateOK, Facts: map[string]string{}}
	for k, v := range map[string]string{"Modell": d.Model, "Seriennummer": d.Serial, "Typ": strings.ToUpper(d.Type), "Größe": d.Size} {
		if v = strings.TrimSpace(v); v != "" {
			ch.Facts[k] = v
		}
	}
	var msg []string
	switch health {
	case "PASSED", "OK":
		msg = append(msg, "SMART "+health)
	case "FAILED":
		ch.State = model.StateCrit
		msg = append(msg, "SMART FAILED – Platte tauschen")
	case "", "UNKNOWN":
		if sv.Empty() {
			ch.State = model.StateUnknown
			msg = append(msg, "SMART nicht verfügbar")
		} else {
			msg = append(msg, "SMART-Status unbekannt")
		}
	default:
		ch.State = model.StateWarn
		msg = append(msg, "SMART "+health)
	}
	if sv.Empty() {
		ch.Unreadable, ch.Facts["Hinweis"] = true, NoValues
	}
	if len(sv.Failing) > 0 {
		ch.State = model.StateCrit
		msg = append(msg, "SMART-Wert unter Grenze: "+strings.Join(sv.Failing, ", "))
	}
	if len(sv.Critical) > 0 {
		ch.State = model.StateCrit
		msg = append(msg, "NVMe-Warnung: "+strings.Join(sv.Critical, ", "))
	}
	if t, ok := sv.V["disk.temp"]; ok {
		msg = append(msg, strconv.Itoa(int(t))+" °C")
	}
	if w, ok := sv.V["disk.wearout"]; ok {
		ch.Facts["Verschleiß"] = percent(w)
		msg = append(msg, "Verschleiß "+percent(w))
	}
	if sp, ok := sv.V["disk.spare"]; ok {
		ch.Facts["Reserve"] = percent(sp)
	}
	msg = append(msg, problems(sv.V)...)
	if n := sv.V["disk.crc_errors"]; n > 0 {
		ch.Facts["CRC-Fehler (Kabel)"] = Thousands(int64(n))
	}
	for k, v := range sv.Facts {
		ch.Facts[k] = v
	}
	for _, name := range metricNames {
		v, ok := sv.V[name]
		if !ok {
			continue
		}
		m := model.Metric{Name: name, Instance: d.Instance, Value: math.Round(v*100) / 100}
		switch name {
		case "disk.temp":
			m.Unit = "°C"
		case "disk.wearout", "disk.spare":
			m.Unit = "%"
		}
		ch.Metrics = append(ch.Metrics, m)
	}
	if m := strings.TrimSpace(d.Model); m != "" {
		msg = append(msg, m)
	}
	ch.Message = strings.Join(msg, " · ")
	return ch
}

func percent(p float64) string { return strconv.Itoa(int(p+0.5)) + " %" }

// Values are the SMART values of a disk.
type Values struct {
	V        map[string]float64 // metric name -> value
	Facts    map[string]string
	Failing  []string // attributes at or below their threshold now
	Critical []string // NVMe critical warning bits
}

// Empty reports that nothing was read.
func (v Values) Empty() bool { return len(v.V) == 0 && len(v.Facts) == 0 }

func newValues() Values {
	return Values{V: map[string]float64{}, Facts: map[string]string{}}
}

var leadingNum = regexp.MustCompile(`^\s*([0-9][0-9,.]*)`)

// rawNumber is the leading number of a SMART raw value ("36 (Min/Max 22/45)", "12345h+12m",
// "4,321"); commas are thousands separators.
func rawNumber(s string) (float64, bool) {
	m := leadingNum.FindStringSubmatch(s)
	if m == nil {
		return 0, false
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", ""), 64)
	return f, err == nil
}

// ATA reads the attributes of an ATA disk.
func ATA(attrs []Attr) Values {
	sv := newValues()
	byID := map[int]Attr{}
	for _, a := range attrs {
		byID[a.ID] = a
		if strings.EqualFold(strings.TrimSpace(a.Fail), "FAILING_NOW") {
			sv.Failing = append(sv.Failing, strings.ReplaceAll(a.Name, "_", " "))
		}
	}
	raw := func(id int) (float64, bool) {
		a, ok := byID[id]
		if !ok {
			return 0, false
		}
		return rawNumber(a.Raw)
	}
	sum := func(name string, ids ...int) {
		for _, id := range ids {
			if v, ok := raw(id); ok {
				sv.V[name] += v
			}
		}
	}
	if v, ok := raw(194); ok && v > 0 && v < 150 {
		sv.V["disk.temp"] = v
	} else if v, ok := raw(190); ok && v > 0 && v < 150 {
		sv.V["disk.temp"] = v
	}
	sum("disk.reallocated", 5)
	sum("disk.pending", 197)
	sum("disk.uncorrectable", 198, 187)
	sum("disk.crc_errors", 199)
	if h, ok := raw(9); ok {
		sv.Facts["Betriebsstunden"] = hoursText(h)
	}
	if n, ok := raw(12); ok {
		sv.Facts["Einschaltvorgänge"] = Thousands(int64(n))
	}
	return sv
}

// nvmeLine matches "Key:   value" lines of smartctl's NVMe health log.
var nvmeLine = regexp.MustCompile(`^\s*([A-Za-z][A-Za-z /]+?):\s+(.+?)\s*$`)

// Text reads the text smartctl prints for an NVMe or a SAS disk.
func Text(txt string) Values {
	sv := newValues()
	kv := map[string]string{}
	for line := range strings.Lines(txt) {
		if m := nvmeLine.FindStringSubmatch(line); m != nil {
			kv[strings.ToLower(m[1])] = m[2]
		}
	}
	val := func(k string) (float64, bool) { return rawNumber(strings.TrimSuffix(kv[k], "%")) }
	if v, ok := val("temperature"); ok && v > 0 && v < 150 {
		sv.V["disk.temp"] = v
	}
	if v, ok := val("current drive temperature"); ok && v > 0 && v < 150 { // SAS from here
		sv.V["disk.temp"] = v
	}
	if v, ok := val("elements in grown defect list"); ok {
		sv.V["disk.reallocated"] = v
	}
	if v, ok := val("percentage used endurance indicator"); ok {
		sv.V["disk.wearout"] = v
	}
	if v, ok := val("available spare"); ok {
		sv.V["disk.spare"] = v
	}
	if v, ok := val("percentage used"); ok {
		sv.V["disk.wearout"] = v
	}
	if v, ok := val("media and data integrity errors"); ok {
		sv.V["disk.media_errors"] = v
	}
	if v, ok := val("power on hours"); ok {
		sv.Facts["Betriebsstunden"] = hoursText(v)
	}
	if v, ok := val("unsafe shutdowns"); ok {
		sv.Facts["Unsichere Abschaltungen"] = Thousands(int64(v))
	}
	if w := kv["data units written"]; w != "" {
		if i := strings.Index(w, "["); i >= 0 {
			sv.Facts["Geschrieben"] = strings.Trim(w[i:], "[]")
		}
	}
	if cw := strings.TrimSpace(kv["critical warning"]); cw != "" {
		if bits, err := strconv.ParseUint(strings.TrimPrefix(strings.ToLower(cw), "0x"), 16, 8); err == nil {
			sv.Critical = nvmeWarnings(bits)
		}
	}
	return sv
}

// nvmeWarnings names the bits of the NVMe critical warning.
func nvmeWarnings(bits uint64) []string {
	var out []string
	for i, msg := range []string{"Reserve unter Grenzwert", "Temperatur außerhalb des Bereichs", "Zuverlässigkeit eingeschränkt", "nur noch lesbar", "Pufferspeicher ausgefallen"} {
		if bits&(1<<i) != 0 {
			out = append(out, msg)
		}
	}
	return out
}

// hoursText formats power-on hours ("23.456 h (2,7 Jahre)").
func hoursText(h float64) string {
	s := Thousands(int64(h)) + " h"
	if y := h / 8766; y >= 1 {
		s += " (" + strings.Replace(fmt.Sprintf("%.1f", y), ".", ",", 1) + " Jahre)"
	} else if d := h / 24; d >= 1 {
		s += " (" + strconv.Itoa(int(d)) + " Tage)"
	}
	return s
}

// Thousands formats a count with German thousands separators.
func Thousands(n int64) string {
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return s
}

// problems names the SMART counters that are not zero (the thresholds decide the state).
func problems(v map[string]float64) []string {
	var out []string
	add := func(name, one, many string) {
		if n := int(v[name]); n == 1 {
			out = append(out, one)
		} else if n > 1 {
			out = append(out, Thousands(int64(n))+" "+many)
		}
	}
	add("disk.pending", "1 ausstehender Sektor", "ausstehende Sektoren")
	add("disk.reallocated", "1 neu zugewiesener Sektor", "neu zugewiesene Sektoren")
	add("disk.uncorrectable", "1 nicht korrigierbarer Fehler", "nicht korrigierbare Fehler")
	add("disk.media_errors", "1 Medienfehler", "Medienfehler")
	return out
}
