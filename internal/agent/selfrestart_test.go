package agent

import (
	"testing"

	"pk95monitoring/internal/eventrules"
	"pk95monitoring/internal/model"
)

func TestDropSelfRestarts(t *testing.T) {
	own := model.EventEntry{Time: 1000, Log: "System", Source: "Service Control Manager", ID: 7031, Level: 2,
		Message: "The PK95 Monitoring Agent service terminated unexpectedly. It has done this 3 time(s)."}
	other := own
	other.Message = "The Windows Search service terminated unexpectedly."
	noMsg := own
	noMsg.Message, noMsg.Time = "", 1010
	later := own
	later.Time = 5000 // a real crash, not after an update
	res := map[string]eventrules.Result{"service_crash": {Events: []model.EventEntry{own, other, noMsg, later}}}
	got := dropSelfRestarts(res, []int64{998})["service_crash"].Events
	if len(got) != 2 || got[0].Message != other.Message || got[1].Time != 5000 {
		t.Fatalf("got %+v", got)
	}
	if len(res["service_crash"].Events) != 4 {
		t.Fatal("input changed")
	}
	if r := dropSelfRestarts(res, nil); len(r["service_crash"].Events) != 4 {
		t.Fatal("dropped without restarts")
	}
}

func TestParseJournal(t *testing.T) {
	out := `{"__REALTIME_TIMESTAMP":"1763100000123456","PRIORITY":"3","_TRANSPORT":"kernel","MESSAGE":"blk_update_request: I/O error, dev sda"}
{"__REALTIME_TIMESTAMP":"1763100100000000","PRIORITY":"6","SYSLOG_IDENTIFIER":"sshd-session","_COMM":"sshd-session","_UID":"0","_SYSTEMD_UNIT":"ssh.service","MESSAGE":"Failed password for root from 203.0.113.9"}
{"__REALTIME_TIMESTAMP":"1763100200000000","PRIORITY":"4","SYSLOG_IDENTIFIER":"systemd","_COMM":"systemd","_UID":"0","_SYSTEMD_UNIT":"init.scope","UNIT":"nginx.service","MESSAGE":"nginx.service: Main process exited, code=dumped"}
{"__REALTIME_TIMESTAMP":"1763100300000000","_COMM":"app","_UID":"1000","MESSAGE":[72,105,255]}
{"__REALTIME_TIMESTAMP":"1763100400000000","PRIORITY":"2","SYSLOG_IDENTIFIER":"smartd","_COMM":"logger","_UID":"1000","UNIT":"sshd.service","_SYSTEMD_UNIT":"user@1000.service","MESSAGE":"Device: /dev/sda, FAILED SMART self-check"}
{"__REALTIME_TIMESTAMP":"1763100500000000","PRIORITY":"6","SYSLOG_IDENTIFIER":"postfix/smtpd","_COMM":"smtpd","_UID":"107","MESSAGE":"connect from x"}
{"__REALTIME_TIMESTAMP":"1763100600000000","PRIORITY":"0","SYSLOG_IDENTIFIER":"smartd","_COMM":"smartd","_UID":"1000","MESSAGE":"Device: /dev/sda, FAILED SMART self-check"}
{"__REALTIME_TIMESTAMP":"1763100700000000","PRIORITY":"6","SYSLOG_IDENTIFIER":"x","_COMM":"SSHD","_UID":"1000","MESSAGE":"Failed password for root"}
-- No entries --
`
	l := parseJournal(out)
	if len(l) != 8 {
		t.Fatalf("%+v", l)
	}
	if l[0].Log != eventrules.LogKernel || l[0].Source != "kernel" || l[0].Level != 3 || l[0].Time != 1763100000 {
		t.Errorf("kernel %+v", l[0])
	}
	if l[1].Log != eventrules.LogJournal || l[1].Source != "sshd-session" || l[1].Unit != "ssh.service" {
		t.Errorf("sshd %+v", l[1])
	}
	if l[2].Unit != "nginx.service" || l[2].Level != 4 {
		t.Errorf("systemd %+v", l[2])
	}
	if l[3].Source != "app" || l[3].Level != 6 || l[3].Message != "Hi?" {
		t.Errorf("binary %+v", l[3])
	}
	// A normal user cannot log in the name of smartd or about another unit.
	if l[4].Source != "logger" || l[4].Unit != "user@1000.service" {
		t.Errorf("spoofed entry believed: %+v", l[4])
	}
	// A non-root daemon under its own name keeps it.
	if l[5].Source != "postfix/smtpd" {
		t.Errorf("own name lost: %+v", l[5])
	}
	// The command name is chosen by the sender as well: a copied binary named smartd is not
	// the root service the built-in rule listens to.
	rule, _ := eventrules.Default("smart")
	for _, e := range l[6:] {
		if eventrules.RootSource(e.Source) || eventrules.Match(rule, e) {
			t.Errorf("another user's process passed as a system service: %+v", e)
		}
	}
}
