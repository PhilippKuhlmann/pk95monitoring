package snmp

import (
	"context"
	"errors"
	"fmt"
	"net"
	"testing"
	"time"

	"github.com/gosnmp/gosnmp"

	"pk95monitoring/internal/model"
)

// endlessAgent answers every GETBULK/GETNEXT under root with further, ever increasing OIDs
// and a 200-byte string each: a table that never ends.
func endlessAgent(t *testing.T, root string) string {
	t.Helper()
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pc.Close() })
	dec := &gosnmp.GoSNMP{Version: gosnmp.Version2c, Community: "public", Logger: gosnmp.NewLogger(nil)}
	value := make([]byte, 200) // 25 per packet stay below the 9 KiB UDP limit of macOS
	go func() {
		buf := make([]byte, 65535)
		next := 0
		for {
			n, addr, err := pc.ReadFrom(buf)
			if err != nil {
				return
			}
			req, err := dec.SnmpDecodePacket(buf[:n])
			if err != nil {
				continue
			}
			count := 1
			if req.PDUType == gosnmp.GetBulkRequest {
				count = int(req.MaxRepetitions)
			}
			resp := &gosnmp.SnmpPacket{Version: gosnmp.Version2c, Community: "public", PDUType: gosnmp.GetResponse,
				RequestID: req.RequestID}
			for range count {
				next++
				resp.Variables = append(resp.Variables, gosnmp.SnmpPDU{Name: fmt.Sprintf("%s.%d", root, next), Type: gosnmp.OctetString, Value: value})
			}
			out, err := resp.MarshalMsg()
			if err != nil {
				continue
			}
			_, _ = pc.WriteTo(out, addr)
		}
	}()
	return pc.LocalAddr().String()
}

// TestWalkStopsAtLimit: a walk that never ends is cut off with ErrWalkTooLarge instead of
// buffering until the poll deadline.
func TestWalkStopsAtLimit(t *testing.T) {
	root := ".1.3.6.1.2.1.2.2.1.2"
	addr := endlessAgent(t, root)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	s, err := Dial(ctx, addr, model.SNMPConfig{Version: "2c", Community: "public"}, 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	start := time.Now()
	pdus, err := s.Walk(root)
	if !errors.Is(err, ErrWalkTooLarge) || pdus != nil {
		t.Fatalf("walk: %d PDUs, %v", len(pdus), err)
	}
	if d := time.Since(start); d > 30*time.Second {
		t.Errorf("walk took %v", d)
	}
}
