package proxmox

import (
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/smart"
)

func zfsChecks(node string, pools []zfsPool, details map[string]zfsDetail, now time.Time) []model.Check {
	var checks []model.Check
	for _, p := range pools {
		health := strings.ToUpper(strings.TrimSpace(p.Health))
		inst := node + "/" + p.Name
		ch := model.Check{
			Key:   "pve:zfs:" + node + ":" + p.Name,
			Name:  "ZFS " + p.Name + " (" + node + ")",
			Group: "Speicher",
			Facts: map[string]string{"Größe": fmtBytes(float64(p.Size))},
		}
		switch health {
		case "ONLINE":
			ch.State = model.StateOK
		case "DEGRADED":
			ch.State = model.StateWarn
		default:
			ch.State = model.StateCrit
		}
		msg := []string{health}
		if p.Size > 0 {
			u := pct(float64(p.Alloc), float64(p.Size))
			msg = append(msg, fmtPct(u)+" belegt")
			ch.Metrics = append(ch.Metrics, model.Metric{Name: "zfs.usage", Instance: inst, Value: round2(u), Unit: "%"})
			ch.Facts["Frei"] = fmtBytes(float64(p.Free))
		}
		if p.Frag > 0 {
			msg = append(msg, "Fragmentierung "+fmtPct(float64(p.Frag)))
		}
		ch.Metrics = append(ch.Metrics, model.Metric{Name: "zfs.frag", Instance: inst, Value: float64(p.Frag), Unit: "%"})
		ch.Message = strings.Join(msg, " · ")
		if d, ok := details[p.Name]; ok {
			applyZFSDetail(&ch, inst, d, now)
		} else {
			// errors, data errors and scrubs are unknown: the core warns when it knew them before
			ch.Unreadable, ch.State = true, model.Worst(ch.State, model.StateUnknown)
			ch.Facts["Hinweis"] = "Fehlerzähler und Scrub des Pools sind nicht lesbar."
		}
		checks = append(checks, ch)
	}
	return checks
}

// diskChecks reports every physical disk: SMART health from /disks/list and, when PVE
// answers /disks/smart, its values (temperature, sector and media errors, spare, wear).
func diskChecks(node string, disks []disk, info map[string]smartEntry) []model.Check {
	var checks []model.Check
	for _, d := range disks {
		dev := strings.TrimPrefix(d.DevPath, "/dev/")
		if dev == "" {
			continue
		}
		sd := smart.Disk{
			Key: "pve:disk:" + node + ":" + dev, Name: "Platte " + dev + " (" + node + ")", Instance: node + "/" + dev,
			Model: d.Model, Serial: d.Serial, Type: d.Type, Health: d.Health,
		}
		if d.Size > 0 {
			sd.Size = fmtBytes(float64(d.Size))
		}
		if e, ok := info[d.DevPath]; ok && e.err == nil {
			if len(e.info.Attributes) > 0 {
				sd.Values = smart.ATA(e.info.attrs())
			} else if e.info.Text != "" {
				sd.Values = smart.Text(e.info.Text)
			}
		}
		read := !sd.Values.Empty()
		// PVE reports the remaining life (100 = new) for SSDs and NVMe; the metric is the used part.
		if d.Wearout.OK && d.Type != "hdd" {
			if sd.Values.V == nil {
				sd.Values.V = map[string]float64{}
			}
			sd.Values.V["disk.wearout"] = 100 - d.Wearout.V
		}
		ch := sd.Check()
		if !read { // the wear level alone comes from the disk list
			ch.Unreadable, ch.Facts["Hinweis"] = true, smart.NoValues
		}
		checks = append(checks, ch)
	}
	return checks
}

func updatesCheck(node string, e aptEntry) model.Check {
	ch := model.Check{Key: "pve:updates:" + node, Name: "Updates " + node, Group: "Updates"}
	if e.err != nil {
		ch.State, ch.Message = model.StateUnknown, permMessage(e.err, "Sys.Modify auf /nodes")
		return ch
	}
	ch.State = model.StateOK
	ch.Facts = map[string]string{"Stand": e.at.Format("02.01.2006 15:04")}
	ch.Metrics = []model.Metric{
		{Name: "updates.pending", Instance: node, Value: float64(e.pending)},
		{Name: "updates.security", Instance: node, Value: float64(e.security)},
	}
	switch {
	case e.pending == 0:
		ch.Message = "System aktuell"
	case e.pending == 1:
		ch.Message = "1 Update verfügbar"
	default:
		ch.Message = strconv.Itoa(e.pending) + " Updates verfügbar"
	}
	if e.security > 0 {
		ch.Message += ", davon " + strconv.Itoa(e.security) + " Sicherheitsupdate"
		if e.security > 1 {
			ch.Message += "s"
		}
	}
	return ch
}
