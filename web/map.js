// The network map.
"use strict";

// ---------- network map ----------
// The server sends the devices as a tree that starts at the internet (core/netmap.go). A wide page
// draws it from top to bottom or from left to right: on one side of the internet what is in it, on
// the other the routers and what is behind them. The VMs of a host stand in a group below or beside
// it, which folds up to their number. To fit into the width from top to bottom, neighbours with
// nothing behind them stand in blocks; the blocks get higher, the boxes narrower, and then neighbours
// with something behind them join the blocks too, theirs indented below them. From left to right only
// the boxes and gaps get smaller. A narrow page shows the same tree as an indented list.
const NM = { h: 46, gh: 28, gg: 6, pad: 8, gapX: 24, gapY: 10, row: 40, in: 16, fold: 150, narrow: 620, hg: 17 }; // px; gh = height of a VM and of the head of its group, hg = gap between the nodes of a cluster, in = room for the line at a block, fold = width of a folded group
// NM_FITS are the pictures of a tile from top to bottom, from wide to narrow: w = width of a box, cap = nodes in
// a block, hang = how many levels a neighbour in a block may have behind it, top = highest block above
// the internet. NM_FITS_RIGHT: the ones from left to right, row = gap for the lines, rows = VMs in
// a column, lead = a device stands level with the first one behind it, so that a long map starts at the top.
const NM_FITS = [[0, [[212, 1], [212, 2], [212, 3], [212, 4], [180, 3], [180, 5], [150, 4], [150, 7]]], [1, [[212, 8], [180, 10], [150, 12], [180, 20], [150, 20], [180, 32], [150, 32], [212, 1e6]]],
  [2, [[212, 20], [180, 32], [150, 32], [212, 1e6], [180, 1e6]]], [99, [[212, 1e6], [150, 1e6]]]].flatMap(([hang, l]) => l.map(([w, cap]) => ({ w, cap, hang, top: 1, rows: Math.max(6, cap * 2) })));
const NM_FITS_RIGHT = [[212, 40, 8], [212, 28, 8], [212, 28, 1e6], [180, 28, 8], [180, 28, 1e6], [150, 24, 8], [150, 24, 1e6]].map(([w, row, rows]) => ({ w, row, rows, lead: true }));
// NM_PAGE are the pictures of the page, which scrolls and zooms: everything on a level side by side.
const NM_PAGE = { down: { w: 212, cap: 1, hang: -1, top: 1, rows: 8 }, right: { w: 212, row: 40, rows: 8, lead: true } }, NM_ZOOMS = [0.2, 0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 2];
const NM_GUESTS_KEY = "pk95mon-map-guests", NM_VIEW_KEY = "pk95mon-map-view"; // the first one is of versions before the second
const NM_FLOWS = [["down", "Von oben nach unten"], ["right", "Von links nach rechts"]], NM_PLACES = [["below", "Darunter"], ["right", "Rechts daneben"]], NM_AS_MAP = [["map", "Wie auf der Netzwerkkarte"], ...NM_PLACES, ["closed", "Eingeklappt (nur die Anzahl)"]];

// netMapTree returns the internet as {root, kids, top, view, line = the device that checks it}, devices as {n: node, kids, up, p}, p =
// the group of its VMs {p: device, guests, open}. top = the devices in the internet itself; k names a
// node on the page. side = where everything behind a device stands, "right", "below" or "" = the way
// the map runs. view = {flow, guests, open(device id)}, guests = side of all devices with VMs instead
// of their own. A VM that is a device of its own (guest_of) goes into the group of its host as well,
// as an entry with dev = its node. One with a place elsewhere (guest_ref) has that and an entry with
// ref = icon that refers to it: an arrow to a device the host is behind, else a link. The open group of
// a cluster has its nodes, p.hosts = {host, guests}. root.hosts = ids of the devices with VMs.
function netMapTree(data, view) {
  const root = { root: true, k: "", kids: [], top: [], view, line: data.internet, hosts: [] }, by = new Map([["", root]]), own = new Map();
  for (const n of data.nodes) {
    const t = { n, k: "n:" + n.id, kids: [], up: by.get(n.up), side: n.internet ? "" : n.side || "" };
    by.set(n.id, t);
    const host = n.guest_of || (n.guest_ref ? n.guest_at.id : "");
    if (host) own.set(host, [...(own.get(host) || []), n]);
    if (n.guest_of) continue;
    (n.internet ? root.top : t.up.kids).push(t); // up comes first, see NetworkMap.Nodes
  }
  for (const t of by.values()) {
    if (t.root || t.n.guest_of) continue;
    const above = (n) => { for (let u = t.up; u && !u.root; u = u.up) if (u.n === n) return true; return false; };
    const seen = new Set(), devs = (own.get(t.n.id) || []).map((n) => {
      const g = n.guest_check, twice = seen.has(g.key), st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : netMapWorst([g, n]);
      seen.add(g.key); // two devices for the same VM are told apart by their names
      return { ...g, name: twice ? `${g.name} · ${n.name}` : g.name, state: st, monitor: n.monitor, dev: n, ref: !n.guest_ref ? "" : above(n) ? (view.flow === "right" ? "arrow-left" : "arrow-up") : "link" };
    });
    const all = [...t.n.guests, ...devs];
    if (!all.length) continue;
    if (devs.length) all.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    t.p = { up: t, p: t.n, k: "p:" + t.n.id, all, open: view.open(t.n.id) };
    t.p.guests = t.p.open ? all : all.filter((g) => g.monitor);
    if (t.p.open && t.n.hosts) {
      t.p.hosts = [...t.n.hosts].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })).map((h) => ({ host: h, guests: all.filter((g) => g.node === h.name) }));
      const rest = all.filter((g) => !t.n.hosts.some((h) => h.name === g.node));
      if (rest.length) t.p.hosts.push({ host: { name: "Knoten unbekannt", state: "unknown" }, guests: rest });
    }
    if (!t.n.internet) t.side = view.guests || t.side;
    root.hosts.push(t.n.id);
  }
  return root;
}
const netMapWorst = (list) => ["crit", "warn", "unknown", "info"].find((s) => list.some((g) => g.state === s)) || "ok";
// netMapWord names a state, also the one behind a problem that is not drawn as one.
const NM_WHY = { acked: "quittiert", test: "Testsystem" };
const netMapWord = (x) => (x.was ? `${(STATES[x.was] || STATES.unknown)[0]}, ${NM_WHY[x.why] || x.why}` : x.state === "disabled" ? "Deaktiviert" : x.state === "maintenance" ? "In Wartung" : (STATES[x.state] || STATES.unknown)[0]);
// netMapPeers are the devices that share the line up with t, the ones it can change places with.
const netMapPeers = (t) => (!t.n ? [] : t.n.internet ? t.up.top : t.up.kids);

// netMapLayout sets x, y (the corner), w and h of every node and returns the size and the lines.
// A line runs from a node to the next level (bus = where it branches), down the side of a block
// (side = where) or to what stands to the right of a device (fork = where it branches).
function netMapLayout(root, fit) {
  const right = root.view.flow === "right", row = fit.row || NM.row, { w, hang } = fit;
  let all = [], lines = [], cap = fit.cap, bottom = 0;
  const rows = (h) => (h + NM.gapY) / (NM.h + NM.gapY), high = (k) => k.size * (NM.h + NM.gapY) - NM.gapY; // height of a block in nodes, and back
  const slot = (p) => (p.guests.length ? p.h : NM.h); // height a group takes next to a device
  const size = (t) => {
    t.w = w; t.h = NM.h;
    const p = t.p;
    t.to = t.side || (right ? "right" : "below");
    t.has = !!p || t.kids.length > 0;
    if (p) {
      const n = p.guests.length, grid = (x, n) => { x.rows = Math.ceil(n / Math.ceil(n / fit.rows || 1)); x.cols = n ? Math.ceil(n / x.rows) : 1; return x.cols * (w - 2 * NM.pad - 2) + (x.cols - 1) * NM.gg; };
      let inner;
      if (p.hosts) { // the nodes of a cluster side by side, each with a head of its own
        inner = p.hosts.reduce((a, h) => a + (h.w = grid(h, h.guests.length)), (p.hosts.length - 1) * NM.hg);
        p.rows = 1 + Math.max(...p.hosts.map((h) => h.rows || 0));
      } else inner = grid(p, n);
      p.w = n ? inner + 2 * NM.pad + 2 : Math.min(w, NM.fold);
      p.h = n ? NM.gh + p.rows * (NM.gh + NM.gg) - NM.gg + NM.pad + 2 : NM.gh;
    }
    for (const k of t.kids) size(k);
    // in a block: everything behind the device in one stack, to the right of it or below
    const kids = t.kids.reduce((a, k) => a + k.size, 0);
    if (t.to === "right" && t.has) {
      t.block = NM.in + w + NM.gapX + Math.max(p ? p.w : 0, ...t.kids.map((k) => k.block - NM.in));
      t.size = Math.max(1, (p ? rows(slot(p)) : 0) + kids);
      t.deep = 1;
    } else {
      t.block = NM.in + Math.max(w, p ? NM.in + p.w : 0, ...t.kids.map((k) => k.block));
      t.size = 1 + (p ? rows(p.h) : 0) + kids;
      t.deep = Math.max(0, ...t.kids.map((k) => k.deep + 1), p ? 1 : 0);
    }
  };
  // centre puts a node in the middle of its next level, which gets its places: at = middle of the node, room = all
  const centre = (t, list, gap, half, unit) => {
    let x = 0;
    list.forEach((c, i) => { if (i) x += gap(list[i - 1], c); c.from = x; x += c.room; });
    const last = list[list.length - 1], mid = !last ? half : fit.lead ? list[0].at : (list[0].at + last.from + last.at) / 2, off = Math.max(0, half - mid);
    for (const c of list) c.from += off;
    t.at = mid + off;
    t.room = Math.max(off + x, t.at - half + unit);
  };

  // block puts a node and what is behind it into a block, x = where its line runs down
  const block = (t, l, x, y) => {
    t.x = x + NM.in; t.y = y;
    all.push(t); lines.push(l.fork === undefined ? { ...l, to: t, side: x + 4 } : { ...l, to: t });
    return behind(t);
  };
  // behind places what is behind a node in a block and returns where the next one goes
  const behind = (t) => {
    const p = t.p, aside = t.to === "right" && t.has;
    const x = aside ? t.x + w + NM.gapX : t.x + NM.in, l = aside ? { from: t, fork: x - NM.gapX / 2 } : { from: t, in: true }, next = t.y + NM.h + NM.gapY;
    let y = aside ? t.y : next;
    if (p) {
      const h = aside ? slot(p) : p.h;
      p.x = x; p.y = y + (h - p.h) / 2;
      all.push(p); lines.push(aside ? { ...l, to: p } : { ...l, to: p, side: t.x + 4 });
      y += h + NM.gapY;
    }
    for (const k of t.kids) y = block(k, l, x - NM.in, y);
    y = Math.max(y, next);
    bottom = Math.max(bottom, y - NM.gapY);
    return y;
  };

  // --- from top to bottom ---
  // the columns below a node: one for each neighbour with much behind it, blocks for the others
  const columns = (kids) => {
    const cols = [], small = (k) => k.deep <= hang;
    for (let i = 0; i < kids.length;) {
      if (!small(kids[i])) { cols.push([kids[i++]]); continue; }
      let j = i, rows = 0;
      while (j < kids.length && small(kids[j])) rows += kids[j++].size;
      const max = rows / Math.ceil(rows / cap) + 0.99;
      for (let list = null, n = 0; i < j; i++) {
        if (!list || n + kids[i].size > max) { cols.push(list = []); n = 0; }
        list.push(kids[i]); n += kids[i].size;
      }
    }
    return cols;
  };
  const measure = (t) => {
    t.cols = [];
    if (t.to === "right" && t.has) { t.at = w / 2; t.room = t.block - NM.in; return; }
    t.cols = columns(t.kids).map((list) => {
      if (list.length > 1) return { list, at: NM.in + w / 2, room: Math.max(...list.map((k) => k.block)) };
      measure(list[0]);
      return { list, at: list[0].at, room: list[0].room };
    });
    if (t.p) t.cols.push({ list: [t.p], at: t.p.w / 2, room: t.p.w });
    centre(t, t.cols, () => NM.gapX, w / 2, w);
  };
  const place = (t, x0, y) => {
    t.x = x0 + t.at - w / 2; t.y = y;
    all.push(t);
    if (t.to === "right" && t.has) { behind(t); return; }
    const low = y + NM.h, bus = low + row / 2;
    bottom = Math.max(bottom, low);
    for (const c of t.cols) {
      const x = x0 + c.from;
      let ky = low + row;
      if (c.list.length > 1) { for (const k of c.list) ky = block(k, { from: t, bus }, x, ky); continue; }
      const k = c.list[0];
      if (k.p && !k.n) { k.x = x; k.y = ky; all.push(k); bottom = Math.max(bottom, ky + k.h); } else place(k, x, ky);
      lines.push({ from: t, to: k, bus });
    }
  };

  // --- from left to right ---
  const depths = []; // the widest of every level
  const measureRight = (t, d) => {
    if (t.to === "below") { t.next = []; t.at = NM.h / 2; t.room = high(t); depths[d] = Math.max(depths[d] || 0, t.block - NM.in); return; }
    t.next = t.kids.concat(t.p || []);
    t.kids.forEach((k) => measureRight(k, d + 1));
    if (t.p) { t.p.at = t.p.h / 2; t.p.room = t.p.h; t.p.next = []; depths[d + 1] = Math.max(depths[d + 1] || 0, t.p.w); }
    depths[d] = Math.max(depths[d] || 0, w);
    centre(t, t.next, (a, b) => (a.next.length || b.next.length || a.p || b.p ? 2 : 1) * NM.gapY, NM.h / 2, NM.h);
  };
  const placeRight = (t, y0, x, d) => {
    t.x = x; t.y = y0 + t.at - t.h / 2;
    all.push(t);
    if (t.to === "below") { behind(t); return; }
    bottom = Math.max(bottom, x + depths[d]);
    const next = x + depths[d] + row;
    for (const k of t.next) { placeRight(k, y0 + k.from, next, d + 1); lines.push({ from: t, to: k, bus: next - row / 2 }); }
  };

  // each side of the internet on its own; the first one is turned over. mid and wide are across the
  // flow, long is along it.
  const half = (kids, turn) => {
    const t = { root: true, kids };
    all = []; lines = []; bottom = 0; depths.length = 0;
    size(t);
    if (right) { measureRight(t, 0); placeRight(t, 0, 0, 0); bottom = Math.max(...all.map((x) => x.x + x.w)); } else { measure(t); place(t, 0, 0); }
    return { all: all.slice(1), lines: lines.map((l) => ({ ...l, from: l.from === t ? root : l.from, turn })), long: bottom, mid: t.at, wide: t.room };
  };
  const b = half(root.kids, false);
  cap = fit.top;
  const a = half(root.top, true);
  const mid = Math.max(a.mid, b.mid), wide = mid + Math.max(a.wide - a.mid, b.wide - b.mid);
  root.w = w; root.h = NM.h; root.p = null;
  const box = right ? w : NM.h, start = a.long - box;
  const [cross, along, len] = right ? ["y", "x", "w"] : ["x", "y", "h"];
  root[cross] = mid - (right ? NM.h : w) / 2; root[along] = start;
  for (const p of [a, b]) {
    const shift = mid - p.mid, turned = (v, l) => (p === a ? start + box - v - l : start + v);
    for (const t of p.all) { t[cross] += shift; t[along] = turned(t[along], t[len]); }
    for (const l of p.lines) {
      if (l.bus !== undefined) l.bus = turned(l.bus, 0);
      for (const k of ["side", "fork"]) if (l[k] !== undefined) l[k] = right ? turned(l[k], 0) : l[k] + shift;
    }
  }
  const long = start + b.long;
  return { all: [root, ...a.all, ...b.all], lines: [...a.lines, ...b.lines], fit, right, w: right ? long : wide, h: right ? wide : long, mid: right ? 0 : mid, below: right ? long : b.wide };
}
// netMapBest returns the picture that is largest in W × H, and its scale; wider boxes show more of a name.
function netMapBest(root, W, H) {
  const right = root.view.flow === "right", fits = right ? [4, 0].flatMap((n) => NM_FITS_RIGHT.map((f) => ({ ...f, rows: n || f.rows, lead: false }))) : NM_FITS.flatMap((f) => [1, 2, 4].filter((n) => n === 1 || n / 2 < root.top.length).map((top) => ({ ...f, top })));
  let best = null, score = 0;
  for (const fit of fits) {
    const L = netMapLayout(root, fit), scale = Math.min(1.8, W / L.w, H / L.h), sc = scale * (0.7 + (0.3 * fit.w) / 212);
    if (sc > score + 0.001) { score = sc; best = { fit, scale }; }
  }
  return { L: netMapLayout(root, best.fit), scale: best.scale };
}
// netMapMore returns how much higher than H a map from top to bottom has to be to be readable in the
// width W: 0 = its picture in W × H has at least the scale min, else it is drawn in the scale good.
function netMapMore(root, W, H, min, good) {
  if (netMapBest(root, W, H).scale >= min) return 0;
  const all = NM_FITS.map((fit) => { const L = netMapLayout(root, fit), scale = Math.min(good, W / L.w); return { scale, h: L.h * scale }; });
  const top = Math.max(...all.map((x) => x.scale));
  return Math.max(0, Math.ceil(Math.min(...all.filter((x) => x.scale > top - 0.001).map((x) => x.h))) - H);
}
// netMapPaths draws the lines with rounded corners.
function netMapPaths(L) {
  const f = (v) => Math.round(v * 10) / 10;
  const poly = (pts) => {
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(8, la / 2, lb / 2);
      if (r < 0.5) { d += `L${f(p[0])} ${f(p[1])}`; continue; }
      d += `L${f(p[0] + (a[0] - p[0]) / la * r)} ${f(p[1] + (a[1] - p[1]) / la * r)}Q${f(p[0])} ${f(p[1])} ${f(p[0] + (b[0] - p[0]) / lb * r)} ${f(p[1] + (b[1] - p[1]) / lb * r)}`;
    }
    return d + `L${f(pts[pts.length - 1][0])} ${f(pts[pts.length - 1][1])}`;
  };
  return L.lines.map(({ from, to, side, bus, fork, turn, in: within }) => {
    const fx = from.x + from.w / 2, fy = from.y + from.h / 2, tx = to.x + to.w / 2, ty = to.y + to.h / 2;
    let pts;
    if (fork !== undefined) {
      const my = to.n ? ty : fy <= to.y + to.h ? fy : to.y + NM.gh / 2;
      pts = [[from.x + from.w, fy], [fork, fy], [fork, my], [to.x, my]];
    } else if (side !== undefined) {
      const my = to.n ? ty : to.y + NM.gh / 2, end = side < to.x ? to.x : to.x + to.w, y1 = turn && !L.right ? from.y : from.y + from.h;
      pts = within ? [[side, y1], [side, my], [end, my]] : [[fx, y1], [fx, bus], [side, bus], [side, my], [end, my]];
    } else if (L.right) pts = [[turn ? from.x : from.x + from.w, fy], [bus, fy], [bus, ty], [turn ? to.x + to.w : to.x, ty]];
    else pts = [[fx, turn ? from.y : from.y + from.h], [fx, bus], [tx, bus], [tx, turn ? to.y + to.h : to.y]];
    return `<path class="${to.n && to.n.loose ? "loose" : ""}" d="${poly(pts)}"/>`;
  }).join("");
}
const nmMonitor = `<span class="mo-nm-mon" data-pk-tip="Hier läuft das Monitoring">${icon("pulse")}</span>`;
// netMapGroup is the group of the VMs of a device; its head folds it, except in a tile (plain).
function netMapGroup(t, plain) {
  const all = t.all, keys = [...new Set(all.map((g) => g.key))], ct = keys.filter((k) => k.startsWith("pve:ct:")).length, vm = keys.length - ct;
  const worst = netMapWorst(all), bad = all.filter((g) => g.state === worst).length;
  const label = [vm && plural(vm, "VM", "VMs"), ct && `${ct} Container`].filter(Boolean).join(", "), tip = worst === "ok" ? label : `${label} · ${bad} × ${STATES[worst][0]}`;
  const head = `<span class="mo-nm-ic" aria-hidden="true"></span><span class="mo-nm-t">${label}</span>${worst === "ok" ? "" : `<span class="pk-sr"> (${esc(`${bad} × ${STATES[worst][0]}`)})</span>`}`;
  return `<div class="mo-nm-group${t.open ? "" : ` closed mo-nm-${worst}`}">${plain ? `<div class="mo-nm-gh mo-nm-${worst}" data-pk-tip="${esc(tip)}">${head}</div>`
    : `<button class="mo-nm-gh mo-nm-${worst}" type="button" data-nm-fold="${esc(t.p.id)}" data-fk="mo-nm-fold:${esc(t.p.id)}" aria-expanded="${t.open}" data-pk-tip="${esc(tip)} – ${t.open ? "einklappen" : "ausklappen"}">${head}${icon("chevron-down")}</button>`}
    ${t.hosts ? `<div class="mo-nm-hosts">${t.hosts.map((h) => netMapHost(h, plain)).join("")}</div>` : t.guests.length ? netMapGuests(t, plain) : ""}</div>`;
}
const netMapGuests = (t, plain) => `<div class="mo-nm-gs"${t.rows ? ` style="grid-template-rows:repeat(${t.rows},${NM.gh}px)"` : ""}>${t.guests.map((g) => netMapGuest(g, plain)).join("")}</div>`;
// netMapHost is a node of a cluster with the VMs that are on it now.
function netMapHost(t, plain) {
  const h = t.host, word = netMapWord(h), n = t.guests.length, tip = `${h.name}: ${h.key ? word : "Zustand nicht überwacht"}`;
  const body = `<span class="mo-nm-ic" aria-hidden="true"></span><span class="mo-nm-t">${esc(h.name)}</span><span class="mo-nm-num" data-pk-tip="VMs und Container">${n}</span>${h.key ? `<span class="pk-sr"> (${esc(word)})</span>` : ""}`;
  return `<div class="mo-nm-host"${t.w ? ` style="width:${t.w}px"` : ""}>${h.key ? `<a class="mo-nm-gh mo-nm-${esc(h.state)}" href="${checkPath(h.device_id, h.key)}" data-go draggable="false" data-pk-tip="${esc(tip)}">${body}</a>` : `<div class="mo-nm-gh mo-nm-unknown" data-pk-tip="${esc(tip)}">${body}</div>`}${n ? netMapGuests(t, plain) : ""}</div>`;
}
function netMapGuest(g, plain) {
  const word = netMapWord(g), n = g.dev, cls = `mo-nm-node mo-nm-guest mo-nm-${esc(g.state)}${g.monitor ? " mo-nm-here" : ""}`;
  const body = `<span class="mo-nm-ic" aria-hidden="true"></span><span class="mo-nm-t">${esc(g.name)}</span>${g.monitor ? nmMonitor : ""}<span class="pk-sr"> (${esc(word)})</span>`;
  if (!n) return `<a class="${cls}" href="${checkPath(g.device_id, g.key)}" data-go draggable="false" data-pk-tip="${esc(g.name)}: ${esc(word)}">${body}</a>`;
  const tip = [g.name, g.ref && "steht an eigener Stelle auf der Karte", `${n.name}: ${netMapWord({ ...n, state: !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state })}`, n.message, g.was && `VM: ${word}`].filter(Boolean).join(" · ");
  return `<div class="${cls}${g.ref ? " mo-nm-ref" : ""}"${g.ref ? ` data-nm-same="${esc(n.id)}"` : ""} data-nm-id="${esc(n.id)}"><a class="mo-nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" data-pk-tip="${esc(tip)}">${body}<span class="mo-nm-own">${icon(g.ref || devIcon({ icon: n.icon_set || n.icon_auto, type: n.type }))}</span></a>${plain || g.ref ? "" : `<span class="mo-nm-btns">${netMapBtn(n, "data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
}
const NM_EDIT = "Abhängigkeit, Platz und Symbol ändern";
const netMapBtn = (n, attr, ic, l) => `<button class="pk-iconbtn mo-need-admin" type="button" ${attr}="${esc(n.id)}" data-pk-tip="${l}" aria-label="${esc(n.name)}: ${l}">${icon(ic)}</button>`;
// netMapAt names the host of a device that is a VM, in a cluster with the node it is on now.
const netMapAt = (n) => (n.guest_check && n.guest_check.node ? `${n.guest_check.node} (${n.guest_at.name})` : n.guest_at.name);
function netMapNode(t, plain) {
  if (t.root && t.line) { // the device that checks the connection is the internet itself
    const n = t.line, st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state, word = netMapWord(st === n.state ? n : { state: st });
    const sub = st === "crit" || st === "warn" || (st === n.state && n.was) ? n.message || word : st === "ok" ? "Verbindung steht" : word;
    return `<div class="mo-nm-node mo-nm-root mo-nm-line mo-nm-${esc(st)}" data-nm-id=""><a class="mo-nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" data-pk-tip="${esc([n.name, word, n.message].filter(Boolean).join(" · "))}"><span class="mo-nm-ic">${icon("globe")}</span><span class="mo-nm-t"><b>Internet</b><small>${esc(sub)}</small></span><span class="pk-sr"> (${esc(word)})</span></a>
      ${plain ? "" : `<span class="mo-nm-btns">${netMapBtn(n, "data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
  }
  if (t.root) return `<div class="mo-nm-node mo-nm-root" data-nm-id=""><span class="mo-nm-l">${icon("globe")}<span class="mo-nm-t"><b>Internet</b></span></span></div>`;
  if (t.p && !t.n) return netMapGroup(t, plain);
  const n = t.n, st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state;
  const word = netMapWord(st === n.state ? n : { state: st });
  const sub = st === "crit" || st === "warn" || (st === n.state && n.was) ? n.message || word : n.guest_ref ? `läuft auf ${netMapAt(n)}` : [n.guest, n.router ? "Router" : TYPE_LABELS[n.type] || n.type].filter(Boolean).join(" · ");
  const btn = (attr, ic, l) => netMapBtn(n, attr, ic, l);
  return `<div class="mo-nm-node mo-nm-${esc(st)}${n.monitor ? " mo-nm-here" : ""}"${n.guest_ref ? ` data-nm-same="${esc(n.id)}"` : ""} data-nm-id="${esc(n.id)}"><a class="mo-nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" data-pk-tip="${esc([n.name, word, n.guest && n.guest_at ? `${n.guest} auf ${netMapAt(n)}` : n.guest, n.message].filter(Boolean).join(" · "))}"><span class="mo-nm-ic">${icon(devIcon({ icon: n.icon_set || n.icon_auto, type: n.type }))}</span><span class="mo-nm-t"><b>${esc(n.name)}</b><small>${esc(sub)}</small></span>${n.monitor ? nmMonitor : ""}<span class="pk-sr"> (${esc(word)})</span></a>
    ${plain ? "" : `<span class="mo-nm-btns">${t.up && netMapPeers(t).length > 1 ? btn("data-nm-move", "move", "Verschieben: ziehen oder Pfeiltasten") : ""}${t.to && !n.internet && (t.p || t.kids.length) ? btn("data-nm-side", t.to === "right" ? "arrow-down" : "arrow-right", t.to === "right" ? "Alles dahinter darunter anzeigen" : "Alles dahinter rechts daneben anzeigen") : ""}${btn("data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
}
const nmZoomed = (L, z) => `width:${Math.ceil(L.w * z)}px;height:${Math.ceil(L.h * z)}px`;
const nmAt = (t) => `left:${Math.round(t.x)}px;top:${Math.round(t.y)}px;width:${Math.round(t.w)}px;height:${t.h}px`;
const netMapCanvas = (L, plain) => `<div class="mo-nm-canvas" style="width:${Math.ceil(L.w)}px;height:${Math.ceil(L.h)}px">
    <svg aria-hidden="true">${netMapPaths(L)}</svg>
    ${L.all.map((t) => `<div class="mo-nm-at" data-k="${esc(t.k)}" style="${nmAt(t)}">${netMapNode(t, plain)}</div>`).join("")}</div>`;
function netMapHTML(root, L, plain, zoom) {
  if (!L) {
    const li = (t) => `<li data-k="${esc(t.k)}"${t.n && t.n.loose ? ' class="loose"' : ""}>${netMapNode(t, plain)}${t.kids && (t.kids.length || t.p) ? `<ul>${t.kids.map(li).join("")}${t.p ? li(t.p) : ""}</ul>` : ""}</li>`;
    return `<ul class="mo-nm-list"><li>${netMapNode(root, plain)}<ul>${root.top.map(li).join("")}${root.kids.map(li).join("")}</ul></li></ul>`;
  }
  return `<div class="mo-nm-scroll" tabindex="0" role="group" aria-label="Netzwerkkarte"><div class="mo-nm-zoomed" style="${nmZoomed(L, zoom)}"><div style="transform:scale(${zoom});transform-origin:0 0">${netMapCanvas(L, plain)}</div></div></div>`;
}
// netMapDrag moves a device among those with the same line up, with the mouse everywhere on it, with
// a finger on its handle. The others make room and the lines follow; what is behind the device moves
// with it. On the other side of the device they hang on, a device or the group of the VMs takes
// everything behind that device there. save gets the change for the server, null = as before.
function netMapDrag(box, root, L, zoom, token, save) {
  const nodes = new Map(), walk = (t) => { nodes.set(t.k, t); if (t.p) nodes.set(t.p.k, t.p); [...(t.top || []), ...t.kids].forEach(walk); };
  walk(root);
  let busy = false, saving = false;
  const setOrder = (t, list, side) => {
    if (!t.up.root) t.up.side = side;
    if (!t.n) return;
    if (t.n.internet) t.up.top = list; else t.up.kids = list;
  };
  const canvas = qs(".mo-nm-canvas", box), scroll = qs(".mo-nm-scroll", box);
  const el = (t) => qs(`[data-k="${CSS.escape(t.k)}"]`, box);
  const apply = () => {
    canvas.style.width = Math.ceil(L.w) + "px"; canvas.style.height = Math.ceil(L.h) + "px";
    qs(".mo-nm-zoomed", box).style.cssText = nmZoomed(L, zoom());
    for (const t of L.all) el(t).style.cssText = nmAt(t);
    qs("svg", canvas).innerHTML = netMapPaths(L);
  };
  const start = (e) => {
    const handle = e.target.closest("[data-nm-move]"), at = e.target.closest("[data-k]"), t = at && nodes.get(at.dataset.k);
    if (busy || e.button || !can("admin") || !t || t.root || !e.target.closest(".mo-nm-node, .mo-nm-group") || (!handle && (e.pointerType === "touch" || (t.n && e.target.closest("button"))))) return;
    const peers = netMapPeers(t), side0 = t.up.to, turns = L && !t.up.root;
    if (peers.length < 2 && !turns) return;
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId, rest = peers.filter((x) => x !== t), r0 = at.getBoundingClientRect();
    let px = sx, py = sy, on = false, timer = 0, now = peers, side = side0;
    const step = () => {
      if (!on) {
        if (Math.hypot(px - sx, py - sy) < 6) return;
        on = busy = true;
        at.classList.add("drag"); box.classList.add("mo-nm-moving");
        if (L) timer = setInterval(() => { const r = scroll.getBoundingClientRect(), by = (v, a, b) => (v > b - 30 ? 12 : v < a + 30 ? -12 : 0), x = by(px, r.left, r.right), y = by(py, r.top, r.bottom); if (x || y) { scroll.scrollLeft += x; scroll.scrollTop += y; step(); } }, 16);
      }
      if (!L) { // the list: behind every one whose middle is above the finger
        const li = (x) => el(x), mid = (x) => { const r = qs(".mo-nm-node", li(x)).getBoundingClientRect(); return r.top + r.height / 2; };
        const i = rest.filter((x) => mid(x) < py).length, list = [...rest.slice(0, i), t, ...rest.slice(i)];
        if (list.every((x, j) => x === now[j])) return;
        now = list;
        if (rest[i]) li(rest[i]).before(at); else li(rest[rest.length - 1]).after(at);
        return;
      }
      // the place whose picture has the device closest to the pointer
      const z = zoom(), sr = scroll.getBoundingClientRect(), left = (l) => sr.left - scroll.scrollLeft + Math.max(0, (scroll.clientWidth - l.w * z) / 2), top = canvas.getBoundingClientRect().top;
      const cx = px - sx + r0.left, cy = py - sy + r0.top;
      if (turns) { // next to the device it hangs on, or under it; elsewhere the side stays
        const ux = (cx - left(L)) / z - t.up.x, uy = (cy - top) / z - t.up.y, w = L.fit.w * 0.6;
        if (side === "right" ? ux < w && uy > NM.h * 0.4 : ux > w && uy < NM.h * 0.9) side = side === "right" ? "below" : "right";
      }
      let best = Infinity, list = now;
      for (let i = 0; i <= rest.length; i++) {
        const o = [...rest.slice(0, i), t, ...rest.slice(i)];
        setOrder(t, o, side);
        const l = netMapLayout(root, L.fit), d = Math.hypot(left(l) + t.x * z - cx, top + t.y * z - cy);
        if (d < best - 0.5) { best = d; list = o; }
      }
      now = list;
      setOrder(t, list, side);
      L = netMapLayout(root, L.fit);
      t.x = (cx - left(L)) / z; t.y = (cy - top) / z;
      apply();
    };
    const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
    const end = (keep) => {
      for (const [n, f] of evs) removeEventListener(n, f, true);
      clearInterval(timer);
      if (!on) return;
      addEventListener("click", stop, true); // the one that belongs to letting go
      setTimeout(() => removeEventListener("click", stop, true), 0);
      busy = false;
      at.classList.remove("drag"); box.classList.remove("mo-nm-moving");
      if (token !== pageToken) return;
      if (!keep) { now = peers; side = side0; }
      setOrder(t, now, side);
      if (L) { L = netMapLayout(root, L.fit); apply(); }
      const ch = {};
      if (t.n && now.some((x, i) => x !== peers[i])) ch.order = now.map((x) => x.n.id);
      if (side !== side0) ch.sides = { [t.up.n.id]: side };
      save(ch.order || ch.sides ? ch : null);
    };
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = (ev) => { if (ev.pointerId === pid) end(false); }, esc1 = (ev) => { if (on && ev.key === "Escape") { ev.preventDefault(); end(false); } };
    const evs = [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]];
    for (const [n, f] of evs) addEventListener(n, f, true);
  };
  const key = (e) => {
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], b = e.target.closest("[data-nm-move]");
    if (!d || !b) return;
    e.preventDefault();
    const t = nodes.get("n:" + b.dataset.nmMove), list = [...netMapPeers(t)], i = list.indexOf(t);
    if (busy || saving || !list[i + d]) return;
    [list[i], list[i + d]] = [list[i + d], list[i]];
    saving = true;
    save({ order: list.map((x) => x.n.id) }).finally(() => { saving = false; });
  };
  const part = qs(".mo-nm-scroll, .mo-nm-list", box);
  part.addEventListener("pointerdown", start);
  part.addEventListener("keydown", key);
  part.addEventListener("dragstart", (e) => e.preventDefault());
  return () => busy;
}
// netMapWire sets on the map what a device hangs behind: the two are clicked one after the other, or
// a line is drawn with the mouse from the device to the one before it. While it is on, a click on a
// device does not open it. connect(id, to) saves, to = "" is the internet; changed() shows how far it is.
function netMapWire(box, connect, changed) {
  let on = false, from = "", busy = false, skip = false;
  const hit = (x) => { const n = x && x.closest && x.closest("[data-nm-id]"); return n && box.contains(n) ? n : null; };
  const node = (id) => qs(`[data-nm-id="${CSS.escape(id)}"]`, box);
  const mark = (to) => qsa("[data-nm-id]", box).forEach((x) => {
    const id = x.dataset.nmId;
    x.classList.toggle("mo-nm-from", on && !!from && id === from);
    x.classList.toggle("mo-nm-to", on && !!to && id === to.dataset.nmId && id !== from);
  });
  const set = (id) => { from = id; mark(); changed(); };
  const toggle = (v) => { on = v; box.classList.toggle("mo-nm-wiring", v); set(""); };
  const finish = (id, to) => { set(""); connect(id, to); };
  box.addEventListener("click", (e) => {
    const x = on && hit(e.target);
    if (!x) return;
    e.preventDefault(); e.stopPropagation();
    const id = x.dataset.nmId;
    if (skip) return; // it belongs to letting go of a line
    if (!from) { if (id) set(id); } else if (id === from) set(""); else finish(from, id);
  }, true);
  box.addEventListener("pointerdown", (e) => {
    const x = on && hit(e.target);
    if (!x) return;
    e.stopPropagation(); // the device is not moved
    const id = x.dataset.nmId;
    if (!id || busy || e.button || e.pointerType === "touch") return;
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId, scroll = qs(".mo-nm-scroll", box);
    let px = sx, py = sy, line = null, to = null, timer = 0;
    const step = () => {
      if (!line) {
        if (Math.hypot(px - sx, py - sy) < 6) return;
        busy = true;
        set(id);
        document.body.insertAdjacentHTML("beforeend", `<svg class="mo-nm-wire" aria-hidden="true"><path/><circle r="5"/></svg>`);
        line = document.body.lastElementChild;
        timer = setInterval(() => {
          const r = scroll && scroll.getBoundingClientRect(), by = (v, a, b) => (v > b - 30 ? 12 : v < a + 30 ? -12 : 0);
          if (!r || px < r.left || px > r.right || py < r.top || py > r.bottom) return;
          const dx = by(px, r.left, r.right), dy = by(py, r.top, r.bottom);
          if (dx || dy) { scroll.scrollLeft += dx; scroll.scrollTop += dy; step(); }
        }, 16);
      }
      const r = x.getBoundingClientRect();
      qs("path", line).setAttribute("d", `M${r.left + r.width / 2} ${r.top + r.height / 2}L${px} ${py}`);
      qs("circle", line).setAttribute("cx", px); qs("circle", line).setAttribute("cy", py);
      to = hit(document.elementFromPoint(px, py));
      mark(to);
    };
    const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
    const end = (keep) => {
      for (const [n, f] of evs) removeEventListener(n, f, true);
      clearInterval(timer);
      if (!line) return;
      line.remove();
      busy = false; skip = true;
      setTimeout(() => { skip = false; }, 0);
      if (!on || !box.isConnected) return;
      if (keep && to && to.dataset.nmId !== id) finish(id, to.dataset.nmId); else set("");
    };
    const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = (ev) => { if (ev.pointerId === pid) end(false); }, esc1 = (ev) => { if (line && ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    const evs = [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]];
    for (const [n, f] of evs) addEventListener(n, f, true);
  }, true);
  box.addEventListener("dragstart", (e) => { if (on) e.preventDefault(); });
  box.addEventListener("keydown", (e) => {
    if (!on || busy || e.key !== "Escape") return;
    e.preventDefault();
    if (from) set(""); else toggle(false);
  });
  // sync goes on after the map was drawn again
  const sync = () => { if (!node(from)) from = ""; mark(); changed(); };
  return { toggle, sync, on: () => on, from: () => from, busy: () => busy };
}
// routerDialog asks for the device that stands right below the internet.
function routerDialog(data, done) {
  formDialog({
    title: "Welches Gerät ist dein Router?", cls: "", button: "Speichern",
    text: "Es steht dann direkt unter dem Internet. An den Alarmen ändert das nichts.",
    fields: [{ name: "place", label: "Router oder Firewall", type: "select", value: "", options: [["", "Bitte wählen"], ...[...data.nodes, ...data.unplaced].sort(byName).map((d) => [d.id, d.name])], wide: true }],
    submit: async (v) => {
      if (!v.place) return;
      await PUT("/api/map", { places: { [v.place]: "router" } });
      toast("Gespeichert.");
      await done();
    },
  });
}
// locationDialog sets where the monitoring runs: a device and, if it has any, one of its VMs.
function locationDialog(data, done) {
  const devs = [...data.nodes, ...data.unplaced].sort(byName), loc = data.location;
  formDialog({
    title: "Wo läuft das Monitoring?", cls: "", button: "Speichern",
    text: "Die Karte zeigt es an dieser Stelle. An den Alarmen ändert das nichts.",
    fields: [
      { name: "device", label: "Gerät", type: "select", value: loc.device, options: [["", "Nicht festgelegt"], ...devs.map((d) => [d.id, d.name])], wide: true, hint: "Der Server, auf dem das Monitoring läuft, z. B. der Proxmox-Host." },
      { name: "guest", label: "VM oder Container", type: "select", options: [["", "Direkt auf dem Gerät"]], wide: true, hint: "Ist die VM selbst als Gerät angelegt, wähle oben gleich dieses Gerät." },
    ],
    onMount: (dl) => {
      const dev = qs('[name="device"]', dl), guest = qs('[name="guest"]', dl);
      const fill = () => {
        const d = devs.find((x) => x.id === dev.value), gs = (d && d.guests) || [];
        guest.innerHTML = `<option value="">Direkt auf dem Gerät</option>` + gs.map((g) => `<option value="${esc(g.key)}">${esc(g.name)}</option>`).join("");
        guest.value = dev.value === loc.device && gs.some((g) => g.key === loc.guest) ? loc.guest : "";
        qs('[data-field="guest"]', dl).hidden = !gs.length;
      };
      dev.addEventListener("change", fill);
      fill();
    },
    submit: async (v) => {
      try { await PUT("/api/settings", { location: { device: v.device, guest: v.guest } }); } catch (e) { throw stripErr(e, "location"); }
      toast("Gespeichert.");
      await done();
    },
  });
}
// mapBoardDialog puts the map as it is shown on a dashboard, where a TV can show it too.
async function mapBoardDialog(look) {
  let list;
  try { list = ((await GET("/api/dashboards")).dashboards || []).filter((b) => b.id !== HOME); } catch (e) { toastErr(e); return; }
  formDialog({
    title: "Netzwerkkarte auf ein Dashboard", cls: "", button: "Hinzufügen",
    text: "Die Karte wird so übernommen, wie du sie gerade siehst. Auf einen Fernseher kommt das Dashboard unter Dashboards → Fernseher.",
    fields: [
      { name: "board", label: "Dashboard", type: "select", value: "", options: [["", "Neues Dashboard"], ...list.map((b) => [b.id, b.name])], wide: true },
      { name: "name", label: "Name", value: "Netzwerkkarte", wide: true },
    ],
    onMount: (dl) => {
      const b = qs('[name="board"]', dl), sync = () => { qs('[data-field="name"]', dl).hidden = !!b.value; };
      b.addEventListener("change", sync);
      sync();
    },
    submit: async (v) => {
      const [w, h] = tileSize("map"), b = list.find((x) => x.id === v.board), tiles = b ? b.tiles : [];
      const next = { name: b ? b.name : v.name.trim() || "Netzwerkkarte", rev: b ? b.rev : 0, tiles: [...tiles, { kind: "map", ...look, ...freeSpot(tiles, w, h) }] };
      const r = b ? await PUT("/api/dashboards/" + enc(b.id), next) : await POST("/api/dashboards", next);
      toast("Netzwerkkarte hinzugefügt.");
      go("/dashboards/" + enc(r.id));
    },
  });
}
PAGES["/map"] = async (el, token) => {
  let data = null, seen = "", shown = "", moving = () => false;
  // how this browser shows the map: open = whether the VMs are shown, but for the devices in flip
  let view = { flow: "down", zoom: 1, open: lsGet(NM_GUESTS_KEY) !== "off", flip: [] };
  try { view = { ...view, ...JSON.parse(lsGet(NM_VIEW_KEY) || "{}") }; } catch (e) { /* as at the first visit */ }
  if (!(view.zoom >= NM_ZOOMS[0] && view.zoom <= NM_ZOOMS[NM_ZOOMS.length - 1])) view.zoom = 1;
  let anchor = ""; // the device that stays where it is on the screen when the map is drawn again
  let guests = ""; // for those who may not change the map: side of all VMs, until the page is left
  const isOpen = (id) => view.flip.includes(id) !== view.open;
  const setView = (v) => { view = { ...view, ...v }; lsSet(NM_VIEW_KEY, JSON.stringify(view)); draw(); };
  const sel = new Set();
  el.innerHTML = pageHead("Netzwerkkarte", "Vom Internet über den Router bis zum letzten Gerät: was hinter was hängt.",
    `<button class="pk-btn pk-btn--plain mo-need-op" type="button" data-nm-board>${icon("desktop")} Auf ein Dashboard</button>
    <button class="pk-btn pk-btn--plain mo-need-admin" type="button" data-nm-loc>${icon("pulse")} Standort des Monitorings</button>`) + `<div data-map>${loadingPanel()}</div>`;
  const box = qs("[data-map]", el);
  const syncSel = () => {
    const b = qs("[data-nm-assign]", box);
    if (b) { b.disabled = !sel.size; b.lastChild.textContent = sel.size ? ` ${plural(sel.size, "Gerät", "Geräte")} zuordnen` : " Auswahl zuordnen"; }
  };
  const node = (id) => [...data.nodes, ...data.unplaced, ...(data.internet ? [data.internet] : [])].find((n) => n.id === id);
  const wire = netMapWire(box, async (id, to) => {
    const n = node(id), up = to ? node(to) : null;
    if (!n || (to && !up)) return;
    // the picture follows what was drawn: directly at the internet, or no longer there
    const place = !up ? (n.router || n.internet ? null : n.type === "net" || n.type === "m365" ? "internet" : "router") : n.internet ? "network" : n.place === "router" && !n.up ? "" : null;
    try {
      await POST("/api/devices/depends", { ids: [id], depends_on: to });
      if (place !== null) await PUT("/api/map", { places: { [id]: place } });
      toast(up ? `„${n.name}“ hängt jetzt hinter „${up.name}“.` : `„${n.name}“ ${n.internet || place === "internet" ? "steht jetzt im Internet" : "hängt jetzt direkt am Internet"}.`);
    } catch (e) { if (!e.demo) toast(e.fields ? Object.values(e.fields).join(" ") : e.message, "error"); }
    anchor = to && "n:" + to;
    await load().catch(toastErr);
  }, () => {
    const b = qs("[data-nm-wire]", box), h = qs("[data-nm-wirehint]", box), n = wire.from() && node(wire.from());
    if (!b) return;
    b.setAttribute("aria-pressed", wire.on());
    b.classList.toggle("pk-btn--plain", !wire.on());
    b.lastChild.textContent = wire.on() ? " Fertig" : " Verbinden";
    h.hidden = !wire.on();
    qs("span", h).textContent = n ? `Wohinter hängt „${n.name}“? Wähle das Gerät davor, z. B. den Switch, oder das Internet.` : matchMedia("(hover: hover)").matches ? "Ziehe eine Linie von einem Gerät zu dem Gerät davor. Oder klicke beide nacheinander an." : "Tippe zuerst das Gerät an, danach das Gerät davor.";
  });
  let pending = 0, queue = Promise.resolve(); // changes are sent one after the other, the last one brings the new map
  const change = (body) => {
    pending++;
    return (queue = queue.then(async () => {
      try { await PUT("/api/map", body); } catch (e) { toastErr(e); seen = ""; }
      if (!--pending) await load().catch(toastErr);
    }));
  };
  // zoomTo changes the size, the point x, y of the window (without: the middle of the map) stays.
  const zoomTo = (z, x, y) => {
    const sc = qs(".mo-nm-scroll", box), c = sc && qs(".mo-nm-canvas", sc);
    if (!c || moving()) return;
    const r = sc.getBoundingClientRect(), old = view.zoom, a = c.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight;
    if (x === undefined) { x = r.left + sc.clientWidth / 2; y = r.top + sc.clientHeight / 2; }
    view.zoom = z = Math.round(Math.max(NM_ZOOMS[0], Math.min(NM_ZOOMS[NM_ZOOMS.length - 1], z)) * 1000) / 1000;
    const ux = (x - a.left) / old, uy = (y - a.top) / old;
    qs(".mo-nm-zoomed", sc).style.cssText = nmZoomed({ w, h }, z);
    c.parentElement.style.transform = `scale(${z})`;
    const b = c.getBoundingClientRect();
    sc.scrollLeft += b.left + ux * z - x; sc.scrollTop += b.top + uy * z - y;
    qs('[data-nm-zoom="1"]', box).textContent = fmtPct(z * 100);
    lsSet(NM_VIEW_KEY, JSON.stringify(view));
  };
  const zoomFit = () => {
    const sc = qs(".mo-nm-scroll", box), c = qs(".mo-nm-canvas", sc);
    zoomTo(Math.min(1, sc.clientWidth / (c.offsetWidth + 2), (parseFloat(getComputedStyle(sc).maxHeight) - 28) / c.offsetHeight));
    sc.scrollTop = 0;
  };
  // the mouse on a free place moves the picture, the wheel with Ctrl or two fingers on a trackpad zoom
  const bindView = (sc) => {
    sc.addEventListener("wheel", (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(view.zoom * Math.exp(-Math.max(-25, Math.min(25, e.deltaY)) * 0.01), e.clientX, e.clientY);
    }, { passive: false });
    sc.addEventListener("pointerdown", (e) => {
      const r = sc.getBoundingClientRect();
      if (e.button || e.pointerType === "touch" || e.target.closest(".mo-nm-node, .mo-nm-group") || e.clientX > r.left + sc.clientWidth || e.clientY > r.top + sc.clientHeight) return;
      e.preventDefault();
      sc.focus({ preventScroll: true });
      const x = e.clientX + sc.scrollLeft, y = e.clientY + sc.scrollTop, move = (ev) => { sc.scrollLeft = x - ev.clientX; sc.scrollTop = y - ev.clientY; };
      const end = () => { sc.classList.remove("mo-nm-pan"); removeEventListener("pointermove", move); for (const n of ["pointerup", "pointercancel"]) removeEventListener(n, end); };
      sc.classList.add("mo-nm-pan");
      addEventListener("pointermove", move);
      for (const n of ["pointerup", "pointercancel"]) addEventListener(n, end);
    });
  };
  const draw = () => {
    const width = box.clientWidth - 24 - 32, root = netMapTree(data, { flow: view.flow, guests, open: isOpen });
    const L = width < NM.narrow ? null : netMapLayout(root, NM_PAGE[view.flow] || NM_PAGE.down);
    const old = qs(".mo-nm-scroll", box), place = (k) => { const x = qs(`.mo-nm-at[data-k="${CSS.escape(k)}"]`, box), r = x && x.getBoundingClientRect(); return r && [r.left, r.top]; };
    const at = old && shown === String(box.clientWidth) && [old.scrollLeft, old.scrollTop, place(anchor)];
    const hosts = root.hosts, anyOpen = hosts.some(isOpen), un = data.unplaced, order = L && L.all.some((t) => !t.root && (!t.n || !t.up.root || netMapPeers(t).length > 1));
    [...sel].forEach((id) => { if (!un.some((n) => n.id === id)) sel.delete(id); });
    // where the VMs stand, "" = not everywhere on the same side
    const at1 = L ? [...new Set(L.all.filter((t) => t.n && t.p).map((t) => t.to))] : [], look = { flow: view.flow, guests: at1.length === 1 ? at1[0] : "" };
    const seg = (label, key, list) => `<div class="pk-actions"><span class="pk-muted">${label}</span><div class="pk-segments" role="group" aria-label="${label}">${list.map(([k, l]) => `<button type="button" data-nm-view="${key}:${k}" data-fk="mo-nm-view:${key}:${k}" aria-pressed="${look[key] === k}">${l}</button>`).join("")}</div></div>`;
    keepView(box, () => {
      box.innerHTML = `${data.nodes.some((n) => n.router) || !(data.nodes.length + un.length) ? "" : `<div class="mo-need-admin">${callout("blue", "Welches Gerät ist dein Router?", "Es steht dann direkt unter dem Internet, alles Weitere hängt dahinter.", `<button class="pk-btn pk-btn--small" type="button" data-nm-router>Festlegen</button>`)}</div>`}
        ${data.location.device || !data.nodes.length ? "" : `<div class="mo-need-admin">${callout("blue", "Wo läuft das Monitoring?", "Leg fest, auf welchem Gerät es läuft, z. B. als VM auf einem Proxmox-Host. Die Karte zeigt es dann dort an.", `<button class="pk-btn pk-btn--small" type="button" data-nm-loc>Festlegen</button>`)}</div>`}
        <div class="pk-panel pk-stack"><div class="pk-actions">${L ? seg("Ausrichtung", "flow", NM_FLOWS) + (hosts.length ? seg("VMs", "guests", NM_PLACES) : "") : ""}
            ${hosts.length ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-nm-all data-fk="mo-nm-all">${anyOpen ? "Alle VMs einklappen" : "Alle VMs ausklappen"}</button>` : ""}
            ${data.nodes.length + un.length > 1 ? `<button class="pk-btn pk-btn--plain pk-btn--small mo-need-admin" type="button" data-nm-wire data-fk="mo-nm-wire" aria-pressed="false" data-pk-tip="Abhängigkeiten auf der Karte setzen">${icon("link")} Verbinden</button>` : ""}
            ${L ? `<div class="pk-actions"><div class="pk-segments" role="group" aria-label="Größe der Karte"><button type="button" data-nm-zoom="-" data-fk="mo-nm-zoom:-" data-pk-tip="Verkleinern" aria-label="Verkleinern">${icon("minus")}</button><button type="button" data-nm-zoom="1" data-fk="mo-nm-zoom:1" data-pk-tip="Auf 100 % setzen">${fmtPct(view.zoom * 100)}</button><button type="button" data-nm-zoom="+" data-fk="mo-nm-zoom:+" data-pk-tip="Vergrößern" aria-label="Vergrößern">${icon("plus")}</button><button type="button" data-nm-zoom="fit" data-fk="mo-nm-zoom:fit" data-pk-tip="Die ganze Karte zeigen">Einpassen</button></div></div>` : ""}
            ${data.ordered ? `<button class="pk-btn pk-btn--plain pk-btn--small mo-need-admin" type="button" data-nm-reset>${icon("sync")} Anordnung zurücksetzen</button>` : ""}</div>
          <div class="pk-note pk-note--blue mo-need-admin" data-nm-wirehint role="status" hidden><span></span></div>
          ${netMapHTML(root, L, false, view.zoom)}
          ${order ? `<p class="pk-help mo-need-admin">Ziehe ein Gerät, um die Reihenfolge zu ändern. Ziehst du VMs oder ein Gerät neben oder unter ihren Server, steht alles hinter ihm auf dieser Seite. Die Verbindungen bleiben, die änderst du mit „Verbinden“.</p>` : ""}
          ${L ? `<p class="pk-help">Zoomen: Strg oder ⌘ und Mausrad. Zieh an einer freien Stelle, um die Karte zu schieben.</p>` : ""}
          ${data.location.device ? `<p class="pk-help">${nmMonitor} Hier läuft das Monitoring.</p>` : ""}
          ${data.nodes.some((n) => n.loose) ? `<p class="pk-help">Gestrichelt: Es ist noch nicht festgelegt, hinter welchem Router dieses Gerät hängt.</p>` : ""}</div>
        ${un.length ? `<div class="pk-panel"><div class="pk-panel__head"><div><h2 class="pk-panel__title">Noch ohne Platz</h2><p class="pk-muted">Bei diesen Geräten ist nicht festgelegt, wovon sie abhängen.</p></div>
            <div class="pk-actions"><button class="pk-btn pk-btn--small mo-need-admin" type="button" data-nm-assign disabled>${icon("link")} Auswahl zuordnen</button></div></div>
          <ul class="mo-nm-free">${un.map((n) => `<li><label class="pk-check mo-need-admin"><input type="checkbox" data-nm-sel="${esc(n.id)}" ${sel.has(n.id) ? "checked" : ""}><span class="pk-sr">${esc(n.name)} auswählen</span></label>${netMapNode({ n, kids: [] })}
            ${n.on ? `<button class="pk-btn pk-btn--plain pk-btn--small mo-need-admin" type="button" data-nm-on="${esc(n.id)}" data-pk-tip="${esc(n.name)} hängt ab von ${esc(n.on.name)}">VM auf ${esc(n.on.name)}? Übernehmen</button>` : ""}</li>`).join("")}</ul></div>` : ""}`;
    });
    const sc = qs(".mo-nm-scroll", box);
    if (sc) {
      if (at) {
        [sc.scrollLeft, sc.scrollTop] = at;
        const now = at[2] && place(anchor);
        if (now) { sc.scrollLeft += now[0] - at[2][0]; sc.scrollTop += now[1] - at[2][1]; }
      } else sc.scrollLeft = L.mid * view.zoom - sc.clientWidth / 2;
      bindView(sc);
    }
    anchor = "";
    const drag = netMapDrag(box, root, L, () => view.zoom, token, (ch) => (ch ? change(ch) : load().catch(() => {})));
    moving = () => drag() || wire.busy();
    const wb = qs("[data-nm-wire]", box);
    if (wb) wb.onclick = () => wire.toggle(!wire.on());
    wire.sync();
    qsa("[data-nm-zoom]", box).forEach((b) => b.onclick = () => {
      const k = b.dataset.nmZoom, z = view.zoom;
      if (k === "fit") zoomFit(); else zoomTo(k === "1" ? 1 : k === "+" ? NM_ZOOMS.find((x) => x > z + 0.01) || z : [...NM_ZOOMS].reverse().find((x) => x < z - 0.01) || z);
    });
    // a device and the entry that refers to it light up together
    qsa("[data-nm-same]", box).forEach((x) => {
      const light = (on) => qsa(`[data-nm-same="${CSS.escape(x.dataset.nmSame)}"]`, box).forEach((y) => y.classList.toggle("mo-nm-lit", on));
      x.onmouseenter = () => light(true);
      x.onmouseleave = () => light(false);
      x.addEventListener("focusin", () => light(true));
      x.addEventListener("focusout", () => light(false));
    });
    qsa("[data-nm-loc]", el).forEach((b) => b.onclick = () => locationDialog(data, load));
    qsa("[data-nm-router]", box).forEach((b) => b.onclick = () => routerDialog(data, load));
    qsa("[data-nm-reset]", box).forEach((b) => b.onclick = () => change({ reset: true }));
    qsa("[data-nm-side]", box).forEach((b) => b.onclick = () => {
      const t = L.all.find((x) => x.n && x.n.id === b.dataset.nmSide);
      anchor = t.k;
      change({ sides: { [t.n.id]: t.to === "right" ? "below" : "right" } });
    });
    qsa("[data-nm-dep]", box).forEach((b) => b.onclick = () => { const n = node(b.dataset.nmDep); dependDialog([n.id], n.depends_on || "", load, n.name, n.place || "", { set: n.icon_set || "", auto: devIcon({ icon: n.icon_auto, type: n.type }) }, { data, set: n.guest_set || "" }); });
    qsa("[data-nm-on]", box).forEach((b) => b.onclick = () => run(b, async () => { const n = node(b.dataset.nmOn); await POST("/api/devices/depends", { ids: [n.id], depends_on: n.on.id }); await load(); }, "Gespeichert."));
    qsa("[data-nm-sel]", box).forEach((c) => c.onchange = () => { if (c.checked) sel.add(c.dataset.nmSel); else sel.delete(c.dataset.nmSel); syncSel(); });
    const as = qs("[data-nm-assign]", box), all = qs("[data-nm-all]", box);
    if (as) as.onclick = () => dependDialog([...sel], "", async () => { sel.clear(); await load(); }, "", "");
    if (all) all.onclick = () => setView({ open: !anyOpen, flip: [] });
    qsa("[data-nm-view]", box).forEach((b) => b.onclick = () => {
      const [k, v] = b.dataset.nmView.split(":");
      shown = "";
      if (k === "flow") { setView({ flow: v }); return; }
      if (!can("admin")) { guests = v; draw(); return; }
      const on = data.nodes.filter((n) => root.hosts.includes(n.id));
      on.forEach((n) => { n.side = v; });
      draw(); // at once, the server follows
      change({ sides: Object.fromEntries(on.map((n) => [n.id, v])) });
    });
    qsa("[data-nm-fold]", box).forEach((b) => b.onclick = () => { const id = b.dataset.nmFold; anchor = "n:" + id; setView({ flip: view.flip.includes(id) ? view.flip.filter((x) => x !== id) : [...view.flip, id] }); });
    qs("[data-nm-board]", el).onclick = () => mapBoardDialog({ flow: view.flow, guests: anyOpen || !hosts.length ? guests || "map" : "closed" });
    syncSel();
    shown = String(box.clientWidth);
  };
  const load = async () => {
    const r = await GET("/api/map");
    if (token !== pageToken || moving() || pending) return; // a device is being moved: the next round brings it
    const now = JSON.stringify(r);
    data = r;
    if (now !== seen) { seen = now; draw(); }
  };
  await load();
  if (token !== pageToken) return;
  // not only the window: folding the navigation changes the width too
  const sizes = new ResizeObserver(() => {
    if (token !== pageToken) sizes.disconnect();
    else if (String(box.clientWidth) !== shown && !moving()) draw();
  });
  sizes.observe(box);
  onPolled = () => { load().catch(() => {}); };
  every(30000, token, load);
};

async function deleteDevice(d, done) {
  if (!d) return;
  if (await confirmDialog({ title: `${d.name} löschen?`, text: "Das Gerät, seine Messwerte und seine Alarme werden gelöscht. Das lässt sich nicht rückgängig machen." + (d.type === "agent" ? " Der Agent auf dem Server meldet sich danach nicht mehr an – deinstalliere ihn dort mit <code>pk95agent uninstall</code>." : "") +
    (d.attached > 0 ? ` ${d.attached === 1 ? "Das angehängte Gerät bleibt" : `Die ${int(d.attached)} angehängten Geräte bleiben`} als eigenes Gerät erhalten.` : ""), button: "Löschen" }))
    await run(null, async () => { await DEL(`/api/devices/${enc(d.id)}`); state.ovAt = 0; if (done) await done(); }, `${d.name} gelöscht.`);
}
