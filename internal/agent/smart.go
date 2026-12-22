package agent

import (
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/smart"
)

// knownDisk is a disk as last read.
type knownDisk struct {
	disk      smart.Disk
	label     string // device, e.g. "sdc"
	removable string // "USB", "ja" or ""
	unread    bool   // smartctl could not read it the last time
}

// smartWait is how long the first report waits for the disks: without them an agent restart
// would drop their checks for one report and close their alerts.
const smartWait = 45 * time.Second

// nextDisk merges the answer of smartctl for dev with what was known of it; false = not a disk
// with SMART (virtual, USB stick).
func nextDisk(old knownDisk, dev smart.Device, out string) (knownDisk, bool) {
	d, res := smart.ParseSmartctl(out)
	return mergeDisk(old, dev.Label(), d, res)
}

// mergeDisk merges what was read of a disk (smartctl, Windows) with what was known of it.
func mergeDisk(old knownDisk, label string, d smart.Disk, res smart.Result) (knownDisk, bool) {
	known := old.disk.Serial != ""
	switch {
	case res == smart.Read:
		return knownDisk{disk: d, label: label}, true
	case !known || (d.Serial != "" && d.Serial != old.disk.Serial): // never read, or another disk now
		return knownDisk{}, false
	case res == smart.NoSMART:
		old.unread = true
	}
	return old, true
}

// unreadDisks marks every known disk as unreadable: reading the disks has failed for so long
// that their last values say nothing any more.
func unreadDisks(known map[smart.Device]knownDisk) map[smart.Device]knownDisk {
	out := make(map[smart.Device]knownDisk, len(known))
	for dev, k := range known {
		k.unread = true
		out[dev] = k
	}
	return out
}

// diskHealthChecks builds the checks. The key is the serial number: USB disks change their
// device name. A disk seen twice (two paths) is reported once.
func diskHealthChecks(known map[smart.Device]knownDisk) []model.Check {
	byKey := map[string]model.Check{}
	for _, k := range known {
		d := k.disk
		d.Key, d.Instance = "smart:"+d.Serial, d.Serial
		d.Name = strings.TrimSpace("Platte "+d.Model) + " (" + d.Serial + ")"
		if k.unread {
			d.Values, d.Health = smart.Values{}, "UNKNOWN"
		}
		ch := d.Check()
		ch.Facts["Gerät"] = k.label
		if k.removable != "" {
			ch.Facts["Wechseldatenträger"], ch.Removable = k.removable, true
		}
		if old, ok := byKey[ch.Key]; !ok || ch.Facts["Gerät"] < old.Facts["Gerät"] {
			byKey[ch.Key] = ch
		}
	}
	out := make([]model.Check, 0, len(byKey))
	for _, ch := range byKey {
		out = append(out, ch)
	}
	slices.SortFunc(out, func(a, b model.Check) int { return strings.Compare(a.Key, b.Key) })
	return out
}

// mergeWinDisks merges a report of the disks of Windows (smart.WindowsScript) with what was
// known of them.
func mergeWinDisks(prev map[smart.Device]knownDisk, disks []smart.WinDisk) map[smart.Device]knownDisk {
	next := map[smart.Device]knownDisk{}
	for _, w := range disks {
		dev := smart.Device{Path: w.Label()}
		d, res := w.Disk()
		if k, ok := mergeDisk(prev[dev], dev.Label(), d, res); ok {
			if w.USB() {
				k.removable = "USB"
			}
			next[dev] = k
		}
	}
	return next
}
