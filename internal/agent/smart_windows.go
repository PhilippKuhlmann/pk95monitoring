package agent

import (
	"context"
	"fmt"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/smart"
)

// smartChecks reports the SMART values of the physical disks, read with the storage API of
// Windows every 30 minutes (smart.WindowsScript; no smartmontools needed). Virtual machines
// and logical drives of a RAID controller report nothing.
func (c *Collector) smartChecks(ctx context.Context) []model.Check {
	if c.plat.smart == nil {
		c.plat.smart = newPeriodic(30*time.Minute, 5*time.Minute, 5*time.Minute, c.plat.querySMART)
	}
	wctx, cancel := context.WithTimeout(ctx, smartWait)
	defer cancel()
	known, _, _ := firstResult(wctx, c.plat.smart)
	return diskHealthChecks(known)
}

// querySMART reads every physical disk. One that cannot be read any more stays known without
// values, so the server notices.
func (p *platformState) querySMART(ctx context.Context) (map[smart.Device]knownDisk, error) {
	out, err := powershell(ctx, smart.WindowsScript)
	disks, perr := smart.ParseWindows(out)
	if perr != nil {
		if err != nil {
			perr = err
		}
		return nil, fmt.Errorf("Platten: %w", perr)
	}
	p.disks = mergeWinDisks(p.disks, disks)
	return p.disks, nil
}
