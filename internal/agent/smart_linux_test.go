package agent

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestQuerySMART runs the probe against a simulated smartctl.
func TestQuerySMART(t *testing.T) {
	dir := t.TempDir()
	script := `#!/bin/sh
case "$*" in
"--scan --json") echo '{"devices":[{"name":"/dev/sda","type":"scsi"},{"name":"/dev/sdc","type":"sat"},{"name":"/dev/bus/0","type":"megaraid,4"}]}' ;;
*"/dev/sda") echo '{"scsi_model_name":"QEMU HARDDISK","smart_support":{"available":false}}' ;;
*"-A /dev/sdc") cat "` + dir + `/sdc.json"; exit 4 ;;
*"-d megaraid,4 /dev/bus/0") echo '{"model_name":"ST4000","serial_number":"R4","smart_status":{"passed":true},"temperature":{"current":35}}' ;;
*) exit 1 ;;
esac
`
	write := func(name, text string, mode os.FileMode) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), mode); err != nil {
			t.Fatal(err)
		}
	}
	write("smartctl", script, 0o755)
	write("sdc.json", `{"model_name":"INTEL","serial_number":"U1","smart_status":{"passed":true},"temperature":{"current":25}}`, 0o644)
	t.Setenv("PATH", dir+":"+os.Getenv("PATH"))

	var p platformState
	known, err := p.querySMART(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	ch := diskHealthChecks(known)
	if len(ch) != 2 || ch[0].Key != "smart:R4" || ch[0].Facts["Gerät"] != "bus/0 megaraid,4" || ch[1].Key != "smart:U1" || ch[1].Unreadable {
		t.Fatalf("checks %+v", ch)
	}
	write("sdc.json", "", 0o644) // the disk stops answering
	if known, err = p.querySMART(context.Background()); err != nil {
		t.Fatal(err)
	}
	if ch = diskHealthChecks(known); len(ch) != 2 || !ch[1].Unreadable {
		t.Fatalf("after the failure %+v", ch)
	}
	// Asleep when the agent starts: woken once to learn which disk it is, then left alone.
	const asleep = `{"smartctl":{"messages":[{"string":"Device is in STANDBY mode, exit(2)"}]}}`
	write("smartctl", `#!/bin/sh
case "$*" in
"--scan --json") echo '{"devices":[{"name":"/dev/sdd","type":"sat"},{"name":"/dev/sde","type":"sat"}]}' ;;
--nocheck=standby*) echo '`+asleep+`' ;;
*"/dev/sdd") echo woken >> "`+dir+`/woken"; echo '{"model_name":"INTEL","serial_number":"U2","smart_status":{"passed":true},"temperature":{"current":25}}' ;;
*) echo woken >> "`+dir+`/woken"; echo '{}' ;;
esac
`, 0o755)
	p = platformState{}
	for range 3 {
		if known, err = p.querySMART(context.Background()); err != nil {
			t.Fatal(err)
		}
		if ch = diskHealthChecks(known); len(ch) != 1 || ch[0].Key != "smart:U2" || ch[0].Unreadable {
			t.Fatalf("asleep at the start %+v", ch)
		}
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "woken")); strings.Count(string(b), "woken") != 2 { // each disk once
		t.Errorf("woken: %q", b)
	}
	if got := blockDisks(filepath.Join(dir, "missing")); len(got) != 0 {
		t.Errorf("disks %v", got)
	}
}
