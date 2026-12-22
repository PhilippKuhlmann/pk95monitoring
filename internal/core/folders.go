package core

import (
	"fmt"
	"slices"
	"strings"

	"pk95monitoring/internal/store"
)

// FolderRename counts what a renamed folder changed.
type FolderRename struct {
	Devices int `json:"devices"`
	Rules   int `json:"rules"`
	Windows int `json:"windows"`
	Pages   int `json:"pages"`
	Boards  int `json:"boards"`
}

// movedFolder returns path g after folder from was renamed to to; false when g is not in it.
func movedFolder(g, from, to string) (string, bool) {
	if !inGroup(g, from) {
		return g, false
	}
	return to + strings.TrimPrefix(g, from), true
}

// movedFolders applies movedFolder to a list (without duplicates, sorted when it changed).
func movedFolders(list []string, from, to string) ([]string, bool) {
	changed := false
	out := make([]string, 0, len(list))
	for _, f := range list {
		n, ok := movedFolder(f, from, to)
		changed = changed || ok
		if !slices.Contains(out, n) {
			out = append(out, n)
		}
	}
	if !changed {
		return list, false
	}
	slices.Sort(out)
	return out, true
}

// RenameFolder renames a folder with its subfolders (onto an existing one: both become one).
// Everything that names it goes along: devices, notification rules, maintenance windows, status
// pages and dashboard tiles. A rule left behind would match nothing and its alerts would reach
// nobody. store.ErrNotFound when nothing uses the folder.
func (c *Core) RenameFolder(from, to string) (FolderRename, map[string]string, error) {
	var n FolderRename
	from, to = NormalizeGroup(from), NormalizeGroup(to)
	if to == "" {
		return n, map[string]string{"to": "Name des Ordners angeben."}, nil
	}
	if from == "" {
		return n, nil, store.ErrNotFound
	}
	if inGroup(to, from) && to != from {
		return n, map[string]string{"to": "Ein Ordner lässt sich nicht in sich selbst verschieben."}, nil
	}

	c.mu.Lock()
	found := false
	for _, d := range c.devices {
		if g, ok := movedFolder(d.Group, from, to); ok {
			found = true
			if len([]rune(g)) > maxGroupLen {
				c.mu.Unlock()
				return n, map[string]string{"to": fmt.Sprintf("Mit den Unterordnern höchstens %d Zeichen.", maxGroupLen)}, nil
			}
		}
	}
	if !found {
		c.mu.Unlock()
		return n, nil, store.ErrNotFound
	}
	if from == to {
		c.mu.Unlock()
		return n, nil, nil
	}
	err := c.renameInStore(from, to, &n)
	c.mu.Unlock()
	if err == nil {
		err = c.renameInPages(from, to, &n)
	}
	if err != nil {
		return n, nil, err
	}
	body := fmt.Sprintf("„%s“ heißt jetzt „%s“ (%d %s).", from, to, n.Devices, plural1(n.Devices, "Gerät", "Geräte"))
	if n.Rules+n.Windows+n.Pages+n.Boards > 0 {
		body += " Regeln, Wartungsfenster, Statusseiten und Dashboards mit dem Ordner sind angepasst."
	}
	c.Event("info", "Geräte", "Ordner umbenannt", body, nil, false)
	return n, nil, nil
}

// renameInStore changes the rules, windows, dashboards and devices, in this order: after an
// error the folder still exists and the rename can be repeated. Caller holds c.mu.
func (c *Core) renameInStore(from, to string, n *FolderRename) error {
	now := c.Now().Unix()
	for id, r := range c.nrules {
		list, ok := movedFolders(r.Folders, from, to)
		if !ok {
			continue
		}
		r.Folders, r.Updated = list, now
		if err := c.St.Put(KindNotifyRule, id, r); err != nil {
			return err
		}
		c.nrules[id] = r
		n.Rules++
	}
	for id, w := range c.windows {
		list, ok := movedFolders(w.Folders, from, to)
		if !ok {
			continue
		}
		w.Folders, w.Updated = list, now
		if err := c.St.Put(KindWindow, id, w); err != nil {
			return err
		}
		c.windows[id] = w
		n.Windows++
	}
	boards, err := store.List[Board](c.St, KindBoard)
	if err != nil {
		return err
	}
	for _, b := range boards {
		changed := false
		for i := range b.Tiles {
			list, ok := movedFolders(b.Tiles[i].Folders, from, to)
			if ok {
				b.Tiles[i].Folders, changed = list, true
			}
		}
		if !changed {
			continue
		}
		b.Rev, b.Updated = b.Rev+1, now
		if err := c.St.Put(KindBoard, b.ID, b); err != nil {
			return err
		}
		n.Boards++
	}
	for id, d := range c.devices {
		g, ok := movedFolder(d.Group, from, to)
		if !ok {
			continue
		}
		d.Group, d.Updated, d.Rev = g, now, d.Rev+1
		if err := c.St.Put(KindDevice, id, d); err != nil {
			return err
		}
		c.devices[id] = d.Clone()
		n.Devices++
	}
	return nil
}

// renameInPages changes the status pages.
func (c *Core) renameInPages(from, to string, n *FolderRename) error {
	c.spMu.Lock()
	defer c.spMu.Unlock()
	pages := make([]StatusPage, 0, len(c.status))
	for _, p := range c.status {
		p = p.clone()
		changed := false
		for i := range p.Components {
			if list, ok := movedFolders(p.Components[i].Folders, from, to); ok {
				p.Components[i].Folders, changed = list, true
			}
		}
		if changed {
			n.Pages++
			delete(c.spCache, p.ID)
		}
		pages = append(pages, p)
	}
	if n.Pages == 0 {
		return nil
	}
	if err := c.St.SetSetting(keyStatusPages, pages); err != nil {
		return err
	}
	c.status = pages
	return nil
}
