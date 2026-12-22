package proxmox

import (
	"context"
	"errors"
	"net/url"
	"slices"
	"strconv"
	"time"

	"pk95monitoring/internal/model"
)

const (
	// snapTTL is how often the snapshot list of a guest is read again.
	snapTTL = 30 * time.Minute
	// maxSnapReads bounds the snapshot lists read per poll (large clusters spread them).
	maxSnapReads = 25
)

// snapshotInfo is an entry of /nodes/<node>/<qemu|lxc>/<vmid>/snapshot; the entry "current"
// (the running state, no snaptime) is not a snapshot.
type snapshotInfo struct {
	Name     string `json:"name"`
	SnapTime num    `json:"snaptime"`
}

type snapEntry struct {
	list []snapshotInfo
	at   time.Time
}

func (c *client) snapshots(ctx context.Context, node, kind, vmid string) ([]snapshotInfo, error) {
	var all []snapshotInfo
	if err := c.get(ctx, nodePath(node)+"/"+url.PathEscape(kind)+"/"+url.PathEscape(vmid)+"/snapshot", nil, &all); err != nil {
		return nil, err
	}
	out := all[:0]
	for _, s := range all {
		if s.Name != "current" {
			out = append(out, s)
		}
	}
	return out, nil
}

// guestSnapshots returns the snapshots of a guest, read every snapTTL and at most
// maxSnapReads lists per poll (reads counts them). The error tells why the list is unknown.
func (c *Collector) guestSnapshots(ctx context.Context, cl *client, devID string, g resource, now time.Time, reads *int) ([]snapshotInfo, error) {
	key := g.Type + "/" + g.vmid()
	c.mu.Lock()
	e, ok := c.dev(devID).snaps[key]
	c.mu.Unlock()
	if ok && now.Sub(e.at) < snapTTL {
		return e.list, nil
	}
	if *reads >= maxSnapReads {
		if ok {
			return e.list, nil // keep the older list until it is read again
		}
		return nil, errNotRead
	}
	*reads++
	list, err := cl.snapshots(ctx, g.Node, g.Type, g.vmid())
	if err != nil {
		if ok {
			return e.list, nil
		}
		return nil, err
	}
	c.mu.Lock()
	c.dev(devID).snaps[key] = snapEntry{list: list, at: now}
	c.mu.Unlock()
	return list, nil
}

var errNotRead = errors.New("noch nicht gelesen")

// addSnapshots adds the age of the oldest snapshot (snapshot.age, days) and the facts
// "Snapshots" and "Ältester Snapshot" to a guest check. Snapshots are no backup: while one
// exists, the disks keep every change since it (thin pools, ZFS and Ceph fill up).
func addSnapshots(ch *model.Check, inst string, list []snapshotInfo, now time.Time) {
	if len(list) == 0 {
		return
	}
	ch.Facts["Snapshots"] = strconv.Itoa(len(list))
	var dated []snapshotInfo
	for _, s := range list {
		if s.SnapTime > 0 {
			dated = append(dated, s)
		}
	}
	if len(dated) == 0 {
		return
	}
	oldest := slices.MinFunc(dated, func(a, b snapshotInfo) int { return int(a.SnapTime - b.SnapTime) })
	at := time.Unix(int64(oldest.SnapTime), 0)
	days := round2(max(0, now.Sub(at).Hours()/24)) // the message counts whole days of the metric value
	ch.Facts["Ältester Snapshot"] = oldest.Name + " vom " + at.Local().Format("02.01.2006")
	ch.Metrics = append(ch.Metrics, model.Metric{Name: "snapshot.age", Instance: inst, Value: days, Unit: "d"})
	n := "1 Snapshot" // "1 Snapshot von gestern", "3 Snapshots, ältester 12 Tage alt"
	if len(list) > 1 {
		n = strconv.Itoa(len(list)) + " Snapshots, ältester"
	}
	switch d := int(days); {
	case d < 1:
		ch.Message += " · " + n + " von heute"
	case d == 1:
		ch.Message += " · " + n + " von gestern"
	case len(list) == 1:
		ch.Message += " · " + n + ", " + strconv.Itoa(d) + " Tage alt"
	default:
		ch.Message += " · " + n + " " + strconv.Itoa(d) + " Tage alt"
	}
}
