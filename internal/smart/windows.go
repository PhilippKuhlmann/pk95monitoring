package smart

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// WindowsScript reads the physical disks on Windows without extra software (agent, run as
// LocalSystem): health, temperature, wear and power-on hours from the storage API
// (Get-PhysicalDisk, Get-StorageReliabilityCounter; NVMe, SATA and SAS on Windows Server 2012
// and newer), and for ATA disks the raw SMART attributes with their thresholds and the
// failure prediction from the disk driver (root/wmi MSStorageDriver_*). The WMI classes are
// matched to the disk number over Win32_DiskDrive (PNP device ID = instance name without
// "_0"). Attributes go out as base64 of the driver's 512-byte table and are read by
// ParseWindows.
const WindowsScript = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Key($s) { ("$s" -replace '_\d+$', '').ToUpperInvariant() }
$data = @{}; $thr = @{}; $pred = @{}
try { foreach ($x in @(Get-CimInstance -Namespace root/wmi -ClassName MSStorageDriver_FailurePredictData)) { $data[(Key $x.InstanceName)] = [Convert]::ToBase64String([byte[]]$x.VendorSpecific) } } catch {}
try { foreach ($x in @(Get-CimInstance -Namespace root/wmi -ClassName MSStorageDriver_FailurePredictThresholds)) { $thr[(Key $x.InstanceName)] = [Convert]::ToBase64String([byte[]]$x.VendorSpecific) } } catch {}
try { foreach ($x in @(Get-CimInstance -Namespace root/wmi -ClassName MSStorageDriver_FailurePredictStatus)) { $pred[(Key $x.InstanceName)] = [bool]$x.PredictFailure } } catch {}
$pnp = @{}
try { foreach ($d in @(Get-CimInstance -ClassName Win32_DiskDrive)) { $pnp["$($d.Index)"] = Key $d.PNPDeviceID } } catch {}
$disks = @()
foreach ($p in @(Get-PhysicalDisk)) {
  $o = [ordered]@{ number = "$($p.DeviceId)"; model = "$($p.Model)".Trim(); name = "$($p.FriendlyName)".Trim(); serial = "$($p.SerialNumber)".Trim()
    media = [int]$p.MediaType; bus = [int]$p.BusType; size = [int64]$p.Size; health = [int]$p.HealthStatus }
  try {
    $r = Get-StorageReliabilityCounter -PhysicalDisk $p
    $o.temp = $r.Temperature; $o.wear = $r.Wear; $o.hours = $r.PowerOnHours
    $o.read_unc = $r.ReadErrorsUncorrected; $o.write_unc = $r.WriteErrorsUncorrected
  } catch {}
  $k = $pnp["$($p.DeviceId)"]
  if ($k -and $data.ContainsKey($k)) { $o.attrs = $data[$k]; $o.thresholds = $thr[$k] }
  if ($k -and $pred.ContainsKey($k)) { $o.predict = $pred[$k] }
  $disks += [pscustomobject]$o
}
Write-Output (@{ disks = $disks } | ConvertTo-Json -Compress -Depth 3)
`

// WinDisk is a physical disk as WindowsScript reports it.
type WinDisk struct {
	Number     string   `json:"number"` // disk number of the Disk Management
	Model      string   `json:"model"`
	Name       string   `json:"name"` // FriendlyName
	Serial     string   `json:"serial"`
	Media      int      `json:"media"`  // MediaType: 3 HDD, 4 SSD, 5 SCM
	Bus        int      `json:"bus"`    // BusType: 7 USB, 8 RAID, 14–16 virtual and Storage Spaces, 17 NVMe
	Size       float64  `json:"size"`   // bytes
	Health     int      `json:"health"` // HealthStatus: 0 healthy, 1 warning, 2 unhealthy, 5 unknown
	Temp       *float64 `json:"temp"`   // °C
	Wear       *float64 `json:"wear"`   // % used
	Hours      *float64 `json:"hours"`
	ReadUnc    *float64 `json:"read_unc"`
	WriteUnc   *float64 `json:"write_unc"`
	Attrs      string   `json:"attrs"`      // base64 of MSStorageDriver_FailurePredictData.VendorSpecific
	Thresholds string   `json:"thresholds"` // base64 of MSStorageDriver_FailurePredictThresholds.VendorSpecific
	Predict    *bool    `json:"predict"`    // MSStorageDriver_FailurePredictStatus.PredictFailure
}

// Bus types of MSFT_PhysicalDisk.
const (
	winBusUSB         = 7
	winBusVirtual     = 14 // through 16: file-backed virtual disk, Storage Spaces
	winBusStorSpaces  = 16
	winBusNVMe        = 17
	winMediaHDD       = 3
	winMediaSSD       = 4
	winHealthy        = 0
	winHealthWarning  = 1
	winHealthUnhealty = 2
)

// ParseWindows reads the output of WindowsScript.
func ParseWindows(out string) ([]WinDisk, error) {
	s := strings.TrimSpace(out)
	if i := strings.IndexByte(s, '{'); i > 0 {
		s = s[i:] // PowerShell may write warnings before
	}
	var r struct {
		Disks []WinDisk `json:"disks"`
	}
	if err := json.Unmarshal([]byte(s), &r); err != nil {
		if len(out) > 100 {
			out = out[:100] + "…"
		}
		return nil, fmt.Errorf("unerwartete Ausgabe %q", out)
	}
	return r.Disks, nil
}

// Label names the disk like the Disk Management does.
func (w WinDisk) Label() string { return "Datenträger " + w.Number }

// USB reports a disk on a USB bus.
func (w WinDisk) USB() bool { return w.Bus == winBusUSB }

// Disk turns the report into a disk. NoSMART: virtual disks, disks without serial number and
// disks Windows knows nothing about but the state (logical drives of a RAID controller, USB
// sticks) – that state is the controller's, not the disk's.
func (w WinDisk) Disk() (Disk, Result) {
	model := w.Model
	if model == "" {
		model = w.Name
	}
	if (w.Bus >= winBusVirtual && w.Bus <= winBusStorSpaces) || strings.Contains(strings.ToLower(model), "virtual") {
		return Disk{}, NoSMART
	}
	d := Disk{Model: model, Serial: w.Serial, Health: "UNKNOWN", Values: newValues()}
	if w.Size > 0 {
		d.Size = size(w.Size)
	}
	switch {
	case w.Bus == winBusNVMe:
		d.Type = "NVME"
	case w.Media == winMediaHDD:
		d.Type = "HDD"
	case w.Media == winMediaSSD:
		d.Type = "SSD"
	}
	sv := &d.Values
	if attrs := winAttrs(w.Attrs, w.Thresholds); len(attrs) > 0 {
		plain := make([]Attr, len(attrs))
		for i, a := range attrs {
			plain[i] = a.Attr
		}
		*sv = ATA(plain)
		if d.Type == "SSD" {
			for _, a := range attrs {
				if a.value > 0 && a.value <= 100 && wearIDs[a.ID] {
					sv.V["disk.wearout"] = float64(100 - a.value)
				}
			}
		}
	} else if w.ReadUnc != nil || w.WriteUnc != nil {
		sv.V["disk.uncorrectable"] = val(w.ReadUnc) + val(w.WriteUnc)
	}
	if t := val(w.Temp); t > 0 && t < 150 {
		sv.V["disk.temp"] = t
	}
	if w.Wear != nil && d.Type != "HDD" {
		sv.V["disk.wearout"] = *w.Wear
	}
	if h := val(w.Hours); h > 0 {
		sv.Facts["Betriebsstunden"] = hoursText(h)
	}
	if d.Serial == "" || (w.Predict == nil && sv.Empty()) {
		return d, NoSMART
	}
	switch {
	case (w.Predict != nil && *w.Predict) || w.Health == winHealthUnhealty:
		d.Health = "FAILED"
	case w.Health == winHealthWarning:
		d.Health = "WARNUNG"
	case w.Health == winHealthy:
		d.Health = "OK"
	}
	return d, Read
}

func val(p *float64) float64 {
	if p == nil {
		return 0
	}
	return *p
}

// wearIDs are the ATA attributes whose normalized value is the remaining life of an SSD
// (wearAttrs by number: the driver's table has no names).
var wearIDs = map[int]bool{233: true, 231: true, 202: true, 177: true}

// attrNames name the attributes ATA reads and the usual pre-fail ones, for the message of a
// failing attribute.
var attrNames = map[int]string{1: "Raw_Read_Error_Rate", 3: "Spin_Up_Time", 5: "Reallocated_Sector_Ct", 7: "Seek_Error_Rate",
	9: "Power_On_Hours", 10: "Spin_Retry_Count", 12: "Power_Cycle_Count", 177: "Wear_Leveling_Count", 184: "End-to-End_Error",
	187: "Reported_Uncorrect", 190: "Airflow_Temperature_Cel", 194: "Temperature_Celsius", 196: "Reallocated_Event_Count",
	197: "Current_Pending_Sector", 198: "Offline_Uncorrectable", 199: "UDMA_CRC_Error_Count", 202: "Percent_Lifetime_Remain",
	231: "SSD_Life_Left", 233: "Media_Wearout_Indicator"}

// winAttr is an attribute of the driver's table with its normalized value.
type winAttr struct {
	Attr
	value int
}

// winAttrs reads the attribute table of the disk driver: after 2 bytes of version 30 entries
// of 12 bytes (ID, 2 bytes flags, normalized value, worst, 6 bytes raw value, reserved); the
// thresholds have the same layout with the threshold in the second byte. Raw values are taken
// from their low 4 bytes (some disks keep other counters in the high ones), temperatures from
// the low byte (minimum and maximum follow).
func winAttrs(data, thresholds string) []winAttr {
	b, err := base64.StdEncoding.DecodeString(data)
	if err != nil || len(b) < 2+12 {
		return nil
	}
	thr := map[int]int{}
	if t, err := base64.StdEncoding.DecodeString(thresholds); err == nil {
		for i := 2; i+12 <= len(t) && i < 2+30*12; i += 12 {
			if t[i] != 0 {
				thr[int(t[i])] = int(t[i+1])
			}
		}
	}
	var out []winAttr
	for i := 2; i+12 <= len(b) && i < 2+30*12; i += 12 {
		e := b[i : i+12]
		id := int(e[0])
		if id == 0 {
			continue
		}
		raw := uint64(binary.LittleEndian.Uint32(e[5:9]))
		if id == 194 || id == 190 {
			raw = uint64(e[5])
		}
		name := attrNames[id]
		if name == "" {
			name = "Attribut " + strconv.Itoa(id)
		}
		a := winAttr{Attr{ID: id, Name: name, Raw: strconv.FormatUint(raw, 10)}, int(e[3])}
		if t := thr[id]; t > 0 && a.value <= t {
			a.Fail = "FAILING_NOW"
		}
		out = append(out, a)
	}
	return out
}
