package smart

import (
	"os"
	"reflect"
	"strings"
	"testing"

	"pk95monitoring/internal/model"
)

func read(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestParseScan(t *testing.T) {
	got, err := ParseScan(`{"devices":[{"name":"/dev/sda","type":"sat"},{"name":"/dev/nvme0","type":"nvme"},
		{"name":"/dev/bus/0","type":"megaraid,4"},{"name":"-x","type":""},{"name":"/dev/sdb","type":"-s off,"}]}`)
	want := []Device{{"/dev/sda", ""}, {"/dev/nvme0", ""}, {"/dev/bus/0", "megaraid,4"}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("devices %v, %v", got, err)
	}
	if l := got[2].Label(); l != "bus/0 megaraid,4" {
		t.Errorf("label %q", l)
	}
	if _, err := ParseScan("smartctl: unrecognized option"); err == nil {
		t.Error("no error for text output")
	}
}

func TestParseSmartctl(t *testing.T) {
	// an enterprise SSD behind a USB bridge
	d, res := ParseSmartctl(read(t, "usb_ssd.json"))
	if res != Read || d.Serial != "BTYF000000000001XX" || d.Model != "INTEL SSDSC2KB960G8" || d.Type != "SSD" || d.Size != "894 GiB" || d.Health != "PASSED" {
		t.Fatalf("disk %+v (%v)", d, res)
	}
	for name, want := range map[string]float64{"disk.temp": 25, "disk.wearout": 1, "disk.spare": 100, "disk.reallocated": 0, "disk.pending": 0} {
		if v, ok := d.Values.V[name]; !ok || v != want {
			t.Errorf("%s = %v %v, want %v", name, v, ok, want)
		}
	}
	if ch := d.Check(); ch.State != model.StateOK || ch.Unreadable || ch.Facts["Betriebsstunden"] != "30.017 h (3,4 Jahre)" {
		t.Errorf("check %+v", ch)
	}

	if d, res := ParseSmartctl(read(t, "virtual.json")); res != NoSMART {
		t.Errorf("virtual disk: %+v", d)
	}
	if _, res := ParseSmartctl(`{"smartctl":{"messages":[{"string":"Device is in STANDBY mode, exit(2)","severity":"information"}],"exit_status":2}}`); res != Asleep {
		t.Errorf("standby: %v", res)
	}
	if _, res := ParseSmartctl("not JSON"); res != NoSMART {
		t.Errorf("text: %v", res)
	}

	d, res = ParseSmartctl(`{"device":{"protocol":"NVMe"},"model_name":"Samsung SSD 990 PRO","serial_number":"N1","smart_status":{"passed":false},
		"temperature":{"current":48},"nvme_smart_health_information_log":{"critical_warning":4,"available_spare":90,"percentage_used":27,
		"data_units_written":1000000,"power_on_hours":100,"unsafe_shutdowns":3,"media_errors":2}}`)
	ch := d.Check()
	if res != Read || ch.State != model.StateCrit || !strings.Contains(ch.Message, "SMART FAILED") ||
		!strings.Contains(ch.Message, "NVMe-Warnung: Zuverlässigkeit eingeschränkt") || !strings.Contains(ch.Message, "2 Medienfehler") || ch.Facts["Geschrieben"] != "0,5 TB" {
		t.Errorf("nvme: %v %+v", res, ch)
	}

	d, res = ParseSmartctl(`{"device":{"protocol":"SCSI"},"scsi_model_name":"SEAGATE ST1200MM0099","serial_number":"S1","rotation_rate":10500,
		"smart_status":{"passed":true},"temperature":{"current":33},"scsi_grown_defect_list":7,"power_on_time":{"hours":9000}}`)
	if res != Read || d.Type != "HDD" || d.Model != "SEAGATE ST1200MM0099" || d.Values.V["disk.reallocated"] != 7 || d.Values.V["disk.temp"] != 33 {
		t.Errorf("sas: %v %+v", res, d)
	}
}

func TestTextSAS(t *testing.T) {
	v := Text("SMART Health Status: OK\nPercentage used endurance indicator: 3%\nCurrent Drive Temperature:     31 C\nDrive Trip Temperature:        60 C\nElements in grown defect list: 2\n")
	if v.V["disk.temp"] != 31 || v.V["disk.reallocated"] != 2 || v.V["disk.wearout"] != 3 {
		t.Errorf("values %v", v.V)
	}
}

func TestUnreadable(t *testing.T) {
	ch := Disk{Key: "k", Name: "Platte sda", Health: "UNKNOWN"}.Check()
	if !ch.Unreadable || ch.State != model.StateUnknown || ch.Facts["Hinweis"] == "" {
		t.Errorf("check %+v", ch)
	}
}
