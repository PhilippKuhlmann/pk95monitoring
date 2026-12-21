package agent

import (
	"testing"

	"pk95monitoring/internal/smart"
)

func TestDiskHealthChecks(t *testing.T) {
	answer := func(serial string, pending string) string {
		return `{"model_name":"WDC WD40","serial_number":"` + serial + `","rotation_rate":5400,"smart_status":{"passed":true},
			"ata_smart_attributes":{"table":[{"id":197,"name":"Current_Pending_Sector","value":100,"raw":{"string":"` + pending + `"}}]}}`
	}
	const asleep = `{"smartctl":{"messages":[{"string":"Device is in STANDBY mode, exit(2)"}]}}`
	dev := smart.Device{Path: "/dev/sdc"}
	if _, ok := nextDisk(knownDisk{}, dev, "{}"); ok {
		t.Error("a disk without SMART is reported")
	}
	if _, ok := nextDisk(knownDisk{}, dev, asleep); ok {
		t.Error("an unknown sleeping disk is reported")
	}
	k, ok := nextDisk(knownDisk{}, dev, answer("W1", "2"))
	k.removable = "USB"
	ch := diskHealthChecks(map[smart.Device]knownDisk{dev: k, {Path: "/dev/sdd"}: k})
	if !ok || len(ch) != 1 || ch[0].Key != "smart:W1" || ch[0].Name != "Platte WDC WD40 (W1)" || !ch[0].Removable || ch[0].Facts["Gerät"] != "sdc" || ch[0].Unreadable {
		t.Fatalf("checks %+v", ch)
	}
	// Asleep: the last values stay. Not readable: the disk stays without values.
	if k, ok := nextDisk(k, dev, asleep); !ok || k.unread || k.disk.Values.V["disk.pending"] != 2 {
		t.Errorf("asleep: %+v %v", k, ok)
	}
	k, ok = nextDisk(k, dev, "")
	ch = diskHealthChecks(map[smart.Device]knownDisk{dev: k})
	if !ok || len(ch) != 1 || ch[0].Key != "smart:W1" || !ch[0].Unreadable || len(ch[0].Metrics) != 0 {
		t.Fatalf("unreadable: %+v", ch)
	}
	// readable again, and another disk at the same place
	if k, ok := nextDisk(k, dev, answer("W2", "0")); !ok || k.unread || k.disk.Serial != "W2" {
		t.Errorf("new disk: %+v %v", k, ok)
	}
	if _, ok := nextDisk(k, dev, `{"serial_number":"STICK"}`); ok {
		t.Error("a USB stick inherits the values of the disk before it")
	}
}

func TestWindowsDisks(t *testing.T) {
	temp := func(v float64) *float64 { return &v }
	nvme := smart.WinDisk{Number: "0", Model: "Samsung SSD 980 PRO 1TB", Serial: "S5GX", Bus: 17, Health: 0, Temp: temp(38), Wear: temp(3)}
	usb := smart.WinDisk{Number: "2", Model: "WD Elements 25A3", Serial: "WX12", Media: 3, Bus: 7, Temp: temp(30)}
	vm := smart.WinDisk{Number: "1", Model: "Virtual Disk", Serial: "", Bus: 10}
	known := mergeWinDisks(nil, []smart.WinDisk{nvme, usb, vm})
	ch := diskHealthChecks(known)
	if len(ch) != 2 || ch[0].Key != "smart:S5GX" || ch[0].Facts["Gerät"] != "Datenträger 0" || ch[0].Removable ||
		ch[1].Key != "smart:WX12" || !ch[1].Removable || ch[1].Facts["Wechseldatenträger"] != "USB" {
		t.Fatalf("checks %+v", ch)
	}
	// the NVMe disk answers nothing any more: it stays without values
	nvme.Temp, nvme.Wear = nil, nil
	ch = diskHealthChecks(mergeWinDisks(known, []smart.WinDisk{nvme, usb}))
	if len(ch) != 2 || !ch[0].Unreadable || len(ch[0].Metrics) != 0 {
		t.Errorf("unreadable %+v", ch)
	}
}
