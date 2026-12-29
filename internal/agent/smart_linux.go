package agent

import (
	"context"
	"os"
	"os/exec"
	"slices"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/smart"
)

// smartChecks reports the SMART values of the physical disks, read with smartctl
// (smartmontools) every 30 minutes and when a disk was attached or removed. Nothing is
// reported without smartctl, on Proxmox VE nodes (the server reads their disks over the API)
// and for virtual disks.
func (c *Collector) smartChecks(ctx context.Context) []model.Check {
	if _, err := exec.LookPath("smartctl"); err != nil {
		return nil
	}
	if _, err := exec.LookPath("pveversion"); err == nil {
		return nil
	}
	if c.plat.smart == nil {
		c.plat.smart = newPeriodic(30*time.Minute, 5*time.Minute, 5*time.Minute, c.plat.querySMART)
	}
	if disks := blockDisks("/sys/block"); !slices.Equal(disks, c.plat.blocks) {
		if c.plat.blocks != nil {
			c.plat.smart.Invalidate()
		}
		c.plat.blocks = disks
	}
	wctx, cancel := context.WithTimeout(ctx, smartWait)
	defer cancel()
	known, err, _ := firstResult(wctx, c.plat.smart)
	if err != nil {
		known = unreadDisks(known)
	}
	return diskHealthChecks(known)
}

// blockDisks lists the disks of the kernel.
func blockDisks(dir string) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return []string{}
	}
	out := []string{}
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "sd") || strings.HasPrefix(e.Name(), "nvme") {
			out = append(out, e.Name())
		}
	}
	return out
}

// querySMART asks every disk. A sleeping disk is left alone and keeps its last values. One that was
// never read (the agent was restarted, or the disk just attached) is woken once: without its serial
// number it would be missing from the reports as if it were gone. A disk that cannot be read any
// more stays known without values, so the server notices.
func (p *platformState) querySMART(ctx context.Context) (map[smart.Device]knownDisk, error) {
	out, err := run(ctx, time.Minute, "smartctl", "--scan", "--json")
	devs, perr := smart.ParseScan(out)
	if perr != nil {
		if err != nil {
			perr = err
		}
		return nil, perr
	}
	next, woken := map[smart.Device]knownDisk{}, map[smart.Device]bool{}
	for _, dev := range devs {
		args := []string{"--json", "-i", "-H", "-A"}
		if dev.Type != "" {
			args = append(args, "-d", dev.Type)
		}
		args = append(args, dev.Path)
		// the exit code has bits for a failing disk: the output decides
		out, _ := run(ctx, 30*time.Second, "smartctl", append([]string{"--nocheck=standby"}, args...)...)
		if _, known := p.disks[dev]; !known {
			woken[dev] = p.woken[dev]
			if _, res := smart.ParseSmartctl(out); res == smart.Asleep && !woken[dev] {
				woken[dev] = true
				out, _ = run(ctx, 30*time.Second, "smartctl", args...)
			}
		}
		if k, ok := nextDisk(p.disks[dev], dev, out); ok {
			if k.removable == "" {
				k.removable = diskRemovable(dev.Path, "")
			}
			next[dev] = k
		}
	}
	p.disks, p.woken = next, woken
	return next, nil
}
