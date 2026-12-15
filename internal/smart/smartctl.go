package smart

import (
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
)

// Result says what smartctl could read from a disk.
type Result int

const (
	NoSMART Result = iota // not readable, or a disk without SMART
	Asleep                // in standby: not asked, so it keeps sleeping
	Read
)

// Device is a disk found by "smartctl --scan". Type is set only where smartctl needs it as -d:
// disks behind a RAID controller ("megaraid,4").
type Device struct{ Path, Type string }

// Label names the device for facts ("sdc", "bus/0 megaraid,4").
func (d Device) Label() string {
	return strings.TrimSpace(strings.TrimPrefix(d.Path, "/dev/") + " " + d.Type)
}

// ParseScan reads "smartctl --scan --json".
func ParseScan(out string) ([]Device, error) {
	var r struct {
		Devices []struct {
			Name string `json:"name"`
			Type string `json:"type"`
		} `json:"devices"`
	}
	if err := json.Unmarshal([]byte(out), &r); err != nil {
		return nil, fmt.Errorf("smartctl --scan: %w", err)
	}
	var list []Device
	for _, d := range r.Devices {
		// the names become arguments of smartctl
		if !strings.HasPrefix(d.Name, "/dev/") || strings.HasPrefix(d.Type, "-") {
			continue
		}
		if !strings.Contains(d.Type, ",") {
			d.Type = "" // smartctl recognises plain disks and USB bridges itself
		}
		list = append(list, Device{d.Name, d.Type})
	}
	return list, nil
}

// smartctlJSON is the part of "smartctl --json -i -H -A" (7.0 and newer) that is used.
type smartctlJSON struct {
	Smartctl struct {
		Messages []struct {
			Text string `json:"string"`
		} `json:"messages"`
	} `json:"smartctl"`
	Device struct {
		Protocol string `json:"protocol"` // ATA, NVMe, SCSI
	} `json:"device"`
	Model     string `json:"model_name"`
	SCSIModel string `json:"scsi_model_name"`
	Serial    string `json:"serial_number"`
	Capacity  struct {
		Bytes float64 `json:"bytes"`
	} `json:"user_capacity"`
	Rotation *int `json:"rotation_rate"`
	Status   *struct {
		Passed bool `json:"passed"`
	} `json:"smart_status"`
	Temperature struct {
		Current float64 `json:"current"`
	} `json:"temperature"`
	PowerOn struct {
		Hours float64 `json:"hours"`
	} `json:"power_on_time"`
	Endurance *struct {
		Percent float64 `json:"current_percent"`
	} `json:"endurance_used"`
	Spare *struct {
		Percent float64 `json:"current_percent"`
	} `json:"spare_available"`
	ATA struct {
		Table []struct {
			ID     int    `json:"id"`
			Name   string `json:"name"`
			Value  int    `json:"value"`
			Failed string `json:"when_failed"` // now, past
			Raw    struct {
				Text string `json:"string"`
			} `json:"raw"`
		} `json:"table"`
	} `json:"ata_smart_attributes"`
	NVMe *struct {
		Warning  uint64  `json:"critical_warning"`
		Spare    float64 `json:"available_spare"`
		Used     float64 `json:"percentage_used"`
		Written  float64 `json:"data_units_written"`
		Hours    float64 `json:"power_on_hours"`
		Unsafe   float64 `json:"unsafe_shutdowns"`
		MediaErr float64 `json:"media_errors"`
	} `json:"nvme_smart_health_information_log"`
	Defects       *float64 `json:"scsi_grown_defect_list"`
	SCSIEndurance *float64 `json:"scsi_percentage_used_endurance_indicator"`
}

// wearAttrs are the ATA attributes whose normalized value is the remaining life of an SSD.
var wearAttrs = []string{"Media_Wearout_Indicator", "SSD_Life_Left", "Percent_Lifetime_Remain", "Wear_Leveling_Count"}

// ParseSmartctl reads "smartctl --json --nocheck=standby -i -H -A <device>". The disk has no
// check key, name and instance yet. Virtual disks have no SMART and no serial number to know
// them by.
func ParseSmartctl(out string) (Disk, Result) {
	var r smartctlJSON
	if json.Unmarshal([]byte(out), &r) != nil {
		return Disk{}, NoSMART
	}
	for _, m := range r.Smartctl.Messages {
		if strings.HasPrefix(m.Text, "Device is in ") && strings.Contains(m.Text, "mode") {
			return Disk{}, Asleep // "Device is in STANDBY mode, exit(2)"
		}
	}
	d := Disk{Model: r.Model, Serial: strings.TrimSpace(r.Serial), Health: "UNKNOWN", Values: newValues()}
	if d.Model == "" {
		d.Model = r.SCSIModel
	}
	if r.Capacity.Bytes > 0 {
		d.Size = size(r.Capacity.Bytes)
	}
	if r.Status != nil {
		d.Health = "PASSED"
		if !r.Status.Passed {
			d.Health = "FAILED"
		}
	}
	switch {
	case r.Device.Protocol == "NVMe":
		d.Type = "NVME"
	case r.Rotation != nil && *r.Rotation == 0:
		d.Type = "SSD"
	case r.Rotation != nil:
		d.Type = "HDD"
	}
	sv := &d.Values
	switch {
	case len(r.ATA.Table) > 0:
		attrs := make([]Attr, 0, len(r.ATA.Table))
		for _, a := range r.ATA.Table {
			x := Attr{ID: a.ID, Name: a.Name, Raw: a.Raw.Text}
			if a.Failed == "now" {
				x.Fail = "FAILING_NOW"
			}
			attrs = append(attrs, x)
			if d.Type == "SSD" && r.Endurance == nil && a.Value > 0 && a.Value <= 100 && slices.Contains(wearAttrs, a.Name) {
				sv.V["disk.wearout"] = float64(100 - a.Value)
			}
		}
		wear, ok := sv.V["disk.wearout"]
		if *sv = ATA(attrs); ok {
			sv.V["disk.wearout"] = wear
		}
	case r.NVMe != nil:
		n := r.NVMe
		sv.V["disk.spare"], sv.V["disk.wearout"], sv.V["disk.media_errors"] = n.Spare, n.Used, n.MediaErr
		sv.Facts["Betriebsstunden"] = hoursText(n.Hours)
		sv.Facts["Unsichere Abschaltungen"] = Thousands(int64(n.Unsafe))
		sv.Facts["Geschrieben"] = strings.Replace(strconv.FormatFloat(n.Written*512000/1e12, 'f', 1, 64), ".", ",", 1) + " TB"
		sv.Critical = nvmeWarnings(n.Warning)
	}
	if t := r.Temperature.Current; t > 0 && t < 150 {
		sv.V["disk.temp"] = t
	}
	if r.Endurance != nil {
		sv.V["disk.wearout"] = r.Endurance.Percent
	}
	if r.SCSIEndurance != nil {
		sv.V["disk.wearout"] = *r.SCSIEndurance
	}
	if r.Spare != nil {
		sv.V["disk.spare"] = r.Spare.Percent
	}
	if r.Defects != nil {
		sv.V["disk.reallocated"] = *r.Defects
	}
	if h := r.PowerOn.Hours; h > 0 {
		sv.Facts["Betriebsstunden"] = hoursText(h)
	}
	if d.Serial == "" || (r.Status == nil && sv.Empty()) {
		return d, NoSMART
	}
	return d, Read
}

// size formats the capacity of a disk (base 1024).
func size(b float64) string {
	units := []string{"B", "KiB", "MiB", "GiB", "TiB", "PiB"}
	i := 0
	for ; b >= 1000 && i < len(units)-1; i++ {
		b /= 1024
	}
	prec := 0
	if b < 10 {
		prec = 1
	}
	return strings.Replace(strconv.FormatFloat(b, 'f', prec, 64), ".", ",", 1) + " " + units[i]
}
