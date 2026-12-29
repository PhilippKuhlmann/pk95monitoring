package proxmox

import (
	"cmp"
	"context"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"pk95monitoring/internal/model"
	"pk95monitoring/internal/usual"
)

// Last backup per guest: the backup storages (content "backup", e.g. NFS, PBS) are listed and
// the newest backup of every guest is taken; /cluster/backup-info/not-backed-up names the
// guests no backup job covers. Listing a PBS storage can take a while, so the result is
// cached (guestBackupTTL). Checks "pve:bak:<vmid>" (group Sicherungen) with the metric
// backup.age (hours) – the age thresholds judge it. backup.shrink compares its size with the earlier
// backups on the same storage (sizes differ between storages: compressed files, or the size of the
// disks on a PBS), backup.longer its duration with the earlier runs in the task logs.

const guestBackupTTL = 15 * time.Minute

// freshBackup is the age (hours) up to which a known backup counts although another storage cannot
// be read: a backup there could only be newer. It is the default warning threshold of backup.age.
const freshBackup = 30

// backupVol is a backup volume of a storage (/nodes/{node}/storage/{storage}/content).
type backupVol struct {
	Volid        string `json:"volid"`
	VMID         num    `json:"vmid"`
	Ctime        num    `json:"ctime"`
	Size         num    `json:"size"`
	Subtype      string `json:"subtype"`
	Verification *struct {
		State string `json:"state"` // ok, failed
	} `json:"verification"`
}

func (c *client) backupContent(ctx context.Context, node, storage string) ([]backupVol, error) {
	var out []backupVol
	err := c.get(ctx, nodePath(node)+"/storage/"+url.PathEscape(storage)+"/content", url.Values{"content": {"backup"}}, &out)
	return out, err
}

// notBackedUp lists the guests no backup job covers.
func (c *client) notBackedUp(ctx context.Context) ([]resource, error) {
	var out []resource
	err := c.get(ctx, "/cluster/backup-info/not-backed-up", nil, &out)
	return out, err
}

// lastBackup is the newest backup of a guest.
type lastBackup struct {
	at, size float64
	storage  string
	verify   string    // ok, failed, "" = not verified
	earlier  []float64 // sizes of the ones before it on the same storage, newest first
}

// storeBackups are the backups of one storage, cached for guestBackupTTL.
type storeBackups struct {
	key    string                // storage, or node/storage when it is not shared
	node   string                // "" = shared
	last   map[string]lastBackup // VMID -> newest backup
	at     time.Time             // zero: never read
	denied bool                  // no permission (cached as well)
	err    error                 // the last try failed; last is from before
	down   bool                  // with err: the check of the storage or its node reports the cause
}

type guestBackups struct {
	stores []storeBackups
	// notInJob are the VMIDs without a backup job (nil = unknown), read at jobAt; jobErr like storeBackups.err.
	notInJob map[string]bool
	jobAt    time.Time
	jobErr   error
}

// guestBackupsFor returns the backups of the guests per storage. What could not be read keeps
// its last good state and is read again on the next poll.
func (c *Collector) guestBackupsFor(ctx context.Context, cl *client, devID string, inv inventory, now time.Time) guestBackups {
	c.mu.Lock()
	old := c.dev(devID).guestBak
	c.mu.Unlock()
	out := guestBackups{}
	cached := map[string]storeBackups{}
	if old != nil {
		out.notInJob, out.jobAt = old.notInJob, old.jobAt
		for _, s := range old.stores {
			cached[s.key] = s
		}
	}
	// One entry per storage: the content of a shared one is the same on every node.
	type source struct {
		storage, node string
		shared        bool
	}
	sources := map[string]source{}
	var keys []string
	for _, s := range inv.storages {
		if !slices.Contains(strings.Split(s.Content, ","), "backup") {
			continue
		}
		key := s.Node + "/" + s.Storage
		if s.Shared == 1 {
			key = s.Storage
		}
		src, ok := sources[key]
		if !ok {
			keys = append(keys, key)
		}
		// a node that reaches the storage is better than one that is only online
		if !ok || !storageUp(inv, src.node, src.storage) && (storageUp(inv, s.Node, s.Storage) || !inv.online[src.node]) {
			sources[key] = source{storage: s.Storage, node: s.Node, shared: s.Shared == 1}
		}
	}
	for _, key := range keys {
		sb, src := cached[key], sources[key]
		sb.key, sb.err, sb.down = key, nil, !storageUp(inv, src.node, src.storage)
		if !src.shared {
			sb.node = src.node
		}
		if !inv.online[src.node] {
			sb.err = offlineError(src.node)
		} else if now.Sub(sb.at) >= guestBackupTTL {
			vols, err := cl.backupContent(ctx, src.node, src.storage)
			switch {
			case err == nil || lasting(err):
				sb.last, sb.at, sb.denied = newestBackups(vols, src.storage), now, err != nil
			default:
				sb.err = friendly(err)
			}
		}
		out.stores = append(out.stores, sb)
	}
	if now.Sub(out.jobAt) >= guestBackupTTL {
		list, err := cl.notBackedUp(ctx)
		switch {
		case err == nil:
			out.notInJob, out.jobAt = map[string]bool{}, now
			for _, g := range list {
				out.notInJob[g.vmid()] = true
			}
		case lasting(err):
			out.notInJob, out.jobAt = nil, now
		default:
			out.jobErr = friendly(err)
		}
	}
	c.mu.Lock()
	c.dev(devID).guestBak = &out
	c.mu.Unlock()
	return out
}

func newestBackups(vols []backupVol, storage string) map[string]lastBackup {
	out := map[string]lastBackup{}
	kinds := map[string]string{} // VMID -> subtype of the newest one
	sorted := slices.Clone(vols)
	slices.SortStableFunc(sorted, func(a, b backupVol) int { return cmp.Compare(b.Ctime, a.Ctime) })
	for _, v := range sorted {
		id := strconv.Itoa(int(v.VMID))
		if v.VMID <= 0 {
			continue
		}
		if cur, ok := out[id]; ok {
			// a guest of the other kind had this VMID before; 0 or 1 byte = not known (still running)
			if v.Subtype == kinds[id] && v.Size > 1 && len(cur.earlier) < usual.Backups {
				cur.earlier = append(cur.earlier, float64(v.Size))
				out[id] = cur
			}
			continue
		}
		kinds[id] = v.Subtype
		lb := lastBackup{at: float64(v.Ctime), size: float64(v.Size), storage: storage}
		if v.Verification != nil {
			lb.verify = v.Verification.State
		}
		out[id] = lb
	}
	return out
}

// newest returns the newest known backup of a guest on node. The error tells that a storage
// that cannot be read now may hold a newer one: it did before, or it was never read (one that
// is not shared only matters to the guests of its node). Judging the guest by the other
// storages would raise a false alarm, unless their backup is fresh. known: every such storage
// has a check that reports the cause.
func (gb guestBackups) newest(id, node string) (lb lastBackup, ok, known bool, err error) {
	known = true
	for _, s := range gb.stores {
		cur, has := s.last[id]
		if has && (!ok || cur.at > lb.at) {
			lb, ok, known, err = cur, true, s.down, s.err
		}
	}
	for _, s := range gb.stores {
		if s.err != nil && s.at.IsZero() && (s.node == "" || s.node == node) {
			known = s.down && (err == nil || known)
			err = s.err
		}
	}
	return lb, ok, known, err
}

// guestBackupChecks builds one check per guest (templates and ignored guests left out). Guests
// whose last backup is on a storage that cannot be read now go to part.
// durations are the finished backups per VMID, newest first.
func guestBackupChecks(inv inventory, gb guestBackups, durations map[string][]float64, ignore []string, now time.Time, part *model.Partial) []model.Check {
	if len(gb.stores) == 0 && gb.notInJob == nil && gb.jobErr == nil {
		return nil // no backup storage at all
	}
	var denied []string
	for _, s := range gb.stores {
		if s.denied {
			denied = append(denied, s.key+": keine Berechtigung (Datastore.Audit)")
		}
	}
	var out []model.Check
	for _, g := range inv.guests {
		id := g.vmid()
		if slices.ContainsFunc(ignore, func(s string) bool { return strings.TrimSpace(s) == id }) {
			continue
		}
		kind, label, _, _ := guestKind(g.Type)
		ch := model.Check{Key: "pve:bak:" + id, Name: strings.TrimSpace("Sicherung " + label + " " + id + " " + g.Name), Group: "Sicherungen",
			State: model.StateOK, Facts: map[string]string{"Knoten": g.Node}}
		noJob := gb.notInJob[id]
		lb, ok, known, err := gb.newest(id, g.Node)
		age := max(0, now.Sub(time.Unix(int64(lb.at), 0)).Hours())
		if ok && age <= freshBackup && lb.verify != "failed" {
			err = nil
		}
		if err == nil && gb.jobErr != nil && gb.jobAt.IsZero() {
			err, known = gb.jobErr, false
		}
		if err != nil {
			if known {
				part.AddKnown(err, ch.Key)
			} else {
				part.Add(err, ch.Key)
			}
			// Unknown as well: there may be no earlier check.
			ch.State, ch.Message = model.StateUnknown, "Sicherungen nicht lesbar: "+err.Error()
			out = append(out, ch)
			continue
		}
		switch {
		case ok:
			ch.Metrics = []model.Metric{{Name: "backup.age", Instance: kind + "/" + id, Value: round2(age), Unit: "h"},
				{Name: "backup.size", Instance: kind + "/" + id, Value: lb.size, Unit: "B"}}
			ch.Facts["Letzte Sicherung"] = fmtTime(lb.at)
			ch.Facts["Ziel"] = lb.storage
			if lb.size > 0 {
				ch.Facts["Größe"] = fmtBytes(lb.size)
			}
			ch.Message = "Letzte Sicherung " + fmtTime(lb.at) + " (vor " + fmtDuration(age*3600) + ") auf " + lb.storage
			if pct, med, ok := usual.Smaller(lb.size, lb.earlier); ok && lb.size > 1 {
				ch.Metrics = append(ch.Metrics, model.Metric{Name: "backup.shrink", Instance: kind + "/" + id, Value: round2(pct), Unit: "%"})
				ch.Facts["Übliche Größe"] = fmtBytes(med)
				if pct >= usual.NoteSmaller {
					ch.Message += " · nur " + fmtBytes(lb.size) + " statt üblich " + fmtBytes(med)
				}
			}
			if d := durations[id]; len(d) > 0 {
				ch.Metrics = append(ch.Metrics, model.Metric{Name: "backup.duration", Instance: kind + "/" + id, Value: d[0], Unit: "s"})
				ch.Facts["Dauer"] = usual.Span(d[0])
				if pct, med, ok := usual.Longer(d[0], d[1:]); ok {
					ch.Metrics = append(ch.Metrics, model.Metric{Name: "backup.longer", Instance: kind + "/" + id, Value: round2(pct), Unit: "%"})
					ch.Facts["Übliche Dauer"] = usual.Span(med)
					if pct >= usual.MuchLonger {
						ch.State = model.StateInfo
						ch.Message = "Dauerte " + usual.Span(d[0]) + " statt üblich " + usual.Span(med) + " – " + ch.Message
					}
				}
			}
			switch lb.verify {
			case "ok":
				ch.Facts["Verifiziert"] = "ja"
			case "failed":
				ch.Facts["Verifiziert"] = "fehlgeschlagen"
				ch.State, ch.Message = model.StateWarn, "Verifizierung der letzten Sicherung fehlgeschlagen – "+ch.Message
			}
			if noJob {
				ch.State, ch.Message = model.StateWarn, "In keinem Sicherungsjob – "+ch.Message
			}
		case noJob && len(denied) > 0:
			ch.State, ch.Message = model.StateWarn, "In keinem Sicherungsjob, Sicherungen nicht lesbar: "+strings.Join(denied, "; ")
		case noJob:
			ch.State, ch.Message = model.StateWarn, "In keinem Sicherungsjob, keine Sicherung vorhanden"
		case len(denied) > 0:
			ch.State, ch.Message = model.StateUnknown, "Sicherungen nicht lesbar: "+strings.Join(denied, "; ")
		default:
			ch.State, ch.Message = model.StateWarn, "Keine Sicherung gefunden"
		}
		if noJob {
			ch.Facts["Sicherungsjob"] = "keiner"
		}
		out = append(out, ch)
	}
	return out
}
