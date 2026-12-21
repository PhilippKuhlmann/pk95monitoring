package smart

import (
	"encoding/base64"
	"encoding/binary"
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

// winTable builds the driver's attribute table from {id, normalized value, raw} and the
// thresholds table from id -> threshold.
func winTable(attrs [][3]uint64, thresholds map[int]int) (string, string) {
	data, thr := make([]byte, 512), make([]byte, 512)
	i := 2
	for _, a := range attrs {
		data[i], data[i+3], data[i+4] = byte(a[0]), byte(a[1]), byte(a[1])
		var raw [8]byte
		binary.LittleEndian.PutUint64(raw[:], a[2])
		copy(data[i+5:i+11], raw[:6])
		thr[i], thr[i+1] = byte(a[0]), byte(thresholds[int(a[0])])
		i += 12
	}
	return base64.StdEncoding.EncodeToString(data), base64.StdEncoding.EncodeToString(thr)
}

func num(f float64) *float64 { return &f }

func TestParseWindows(t *testing.T) {
	attrs, thr := winTable([][3]uint64{
		{5, 100, 8}, {9, 98, 21480 | 7<<32}, {194, 64, 35 | 22<<16 | 45<<32}, {197, 100, 2}, {199, 200, 0}, {12, 99, 77},
	}, map[int]int{5: 36, 197: 0})
	ssdAttrs, _ := winTable([][3]uint64{{177, 95, 30}}, nil)
	out := "WARNUNG: irgendwas\r\n" + `{"disks":[` +
		`{"number":"0","model":"WDC WD40EFRX-68N32N0","name":"WDC WD40EFRX","serial":"WD-WCC7K0000001","media":3,"bus":11,"size":4000787030016,"health":0,` +
		`"temp":null,"wear":null,"hours":21480,"read_unc":0,"write_unc":0,"attrs":"` + attrs + `","thresholds":"` + thr + `","predict":false},` +
		`{"number":"1","model":"Samsung SSD 980 PRO 1TB","name":"Samsung SSD 980 PRO 1TB","serial":"S5GXNF0R000001","media":4,"bus":17,"size":1000204886016,"health":0,` +
		`"temp":38,"wear":3,"hours":1200,"read_unc":0,"write_unc":0},` +
		`{"number":"2","model":"Virtual Disk","name":"Msft Virtual Disk","serial":"","media":0,"bus":10,"size":137438953472,"health":0},` +
		`{"number":"3","model":"PERC H730P Mini","name":"DELL PERC H730P Mini","serial":"00a1b2c3d4","media":0,"bus":8,"size":1199101181952,"health":0,"temp":null},` +
		`{"number":"4","model":"","name":"Samsung SSD 870 EVO 500GB","serial":"S62ANJ0R000001","media":4,"bus":11,"size":500107862016,"health":1,` +
		`"temp":31,"wear":null,"attrs":"` + ssdAttrs + `","predict":false}` +
		`]}`
	disks, err := ParseWindows(out)
	if err != nil || len(disks) != 5 {
		t.Fatalf("%d disks, %v", len(disks), err)
	}

	hdd, res := disks[0].Disk()
	if res != Read || hdd.Type != "HDD" || hdd.Size != "3,6 TiB" || hdd.Health != "OK" || hdd.Model != "WDC WD40EFRX-68N32N0" {
		t.Fatalf("hdd %+v (%v)", hdd, res)
	}
	v := hdd.Values.V
	if v["disk.temp"] != 35 || v["disk.reallocated"] != 8 || v["disk.pending"] != 2 || v["disk.crc_errors"] != 0 || len(hdd.Values.Failing) != 0 {
		t.Errorf("hdd values %v failing %v", v, hdd.Values.Failing)
	}
	if _, ok := v["disk.uncorrectable"]; ok {
		t.Error("the reliability counters replace the ATA attributes")
	}
	if f := hdd.Values.Facts; f["Betriebsstunden"] != "21.480 h (2,5 Jahre)" || f["Einschaltvorgänge"] != "77" {
		t.Errorf("hdd facts %v", f)
	}
	hdd.Key, hdd.Name = "smart:x", "Platte"
	// the thresholds of disk.reallocated decide in the core; the native state stays OK
	if ch := hdd.Check(); ch.State != model.StateOK || !strings.Contains(ch.Message, "8 neu zugewiesene Sektoren") {
		t.Errorf("hdd check %v %q", ch.State, ch.Message)
	}

	nvme, res := disks[1].Disk()
	if res != Read || nvme.Type != "NVME" || nvme.Health != "OK" || nvme.Values.V["disk.wearout"] != 3 || nvme.Values.V["disk.temp"] != 38 ||
		nvme.Values.V["disk.uncorrectable"] != 0 || nvme.Values.Facts["Betriebsstunden"] != "1.200 h (50 Tage)" {
		t.Errorf("nvme %+v (%v)", nvme, res)
	}
	if _, res := disks[2].Disk(); res != NoSMART {
		t.Error("a virtual disk is read")
	}
	if _, res := disks[3].Disk(); res != NoSMART {
		t.Error("a logical drive of a RAID controller is read")
	}
	ssd, res := disks[4].Disk()
	if res != Read || ssd.Model != "Samsung SSD 870 EVO 500GB" || ssd.Health != "WARNUNG" || ssd.Values.V["disk.wearout"] != 5 || ssd.Values.V["disk.temp"] != 31 {
		t.Errorf("ssd %+v (%v)", ssd, res)
	}
	ssd.Key, ssd.Name = "smart:y", "Platte"
	if ch := ssd.Check(); ch.State != model.StateWarn {
		t.Errorf("ssd check %v %q", ch.State, ch.Message)
	}
	if disks[0].Label() != "Datenträger 0" || disks[0].USB() {
		t.Error("label")
	}

	if _, err := ParseWindows("Get-PhysicalDisk : Der Begriff wurde nicht erkannt"); err == nil {
		t.Error("no error for text")
	}
	if d, err := ParseWindows(`{"disks":[]}`); err != nil || len(d) != 0 {
		t.Errorf("no disks: %v %v", d, err)
	}
}

func TestWindowsFailing(t *testing.T) {
	attrs, thr := winTable([][3]uint64{{5, 30, 1800}, {197, 100, 0}}, map[int]int{5: 36})
	yes, no := true, false
	d, res := WinDisk{Number: "0", Model: "ST4000NM", Serial: "Z1Z0", Media: 3, Bus: 11, Attrs: attrs, Thresholds: thr, Predict: &no}.Disk()
	if res != Read || len(d.Values.Failing) != 1 || d.Values.Failing[0] != "Reallocated Sector Ct" {
		t.Fatalf("failing %+v", d.Values)
	}
	d.Key, d.Name = "smart:Z1Z0", "Platte"
	if ch := d.Check(); ch.State != model.StateCrit || !strings.Contains(ch.Message, "SMART-Wert unter Grenze: Reallocated Sector Ct") {
		t.Errorf("check %v %q", ch.State, ch.Message)
	}
	// the driver predicts the failure: no values needed
	d, res = WinDisk{Number: "0", Model: "ST4000NM", Serial: "Z1Z0", Media: 3, Bus: 11, Predict: &yes}.Disk()
	if res != Read || d.Health != "FAILED" {
		t.Errorf("predict %+v (%v)", d, res)
	}
	// NVMe in a critical state
	d, res = WinDisk{Number: "1", Model: "KXG6", Serial: "K1", Bus: 17, Health: 2, Temp: num(40)}.Disk()
	if res != Read || d.Health != "FAILED" {
		t.Errorf("nvme %+v (%v)", d, res)
	}
	d.Key, d.Name = "smart:K1", "Platte"
	if ch := d.Check(); ch.State != model.StateCrit {
		t.Errorf("nvme check %v", ch.State)
	}
	// no serial number: nothing to know the disk by
	if _, res := (WinDisk{Model: "X", Bus: 17, Temp: num(40)}).Disk(); res != NoSMART {
		t.Error("a disk without serial number is read")
	}
	if winAttrs("kein base64", "") != nil {
		t.Error("bad base64")
	}
}
