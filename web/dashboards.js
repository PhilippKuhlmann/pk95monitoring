// Dashboards of the user's own, also on a TV.
"use strict";

// ---------- dashboards of the user's own (/dashboards/<id>) ----------
// A dashboard is a grid of tiles, each showing one metric, a text or the time (Board and Tile in
// internal/core/boards.go). Tiles lie where the user puts them; they never overlap.
// Saving is immediate: every change in edit mode sends the whole dashboard; rev keeps two people
// from overwriting each other.
const TILE_KINDS = [["bar", "Balken"], ["column", "Säulen"], ["pie", "Torte"], ["donut", "Ring"], ["gauge", "Tacho"], ["scale", "Ampelbalken"], ["line", "Verlauf"], ["number", "Zahl"], ["problems", "Probleme"], ["status", "Zustand"], ["outlook", "Hinweise"], ["events", "Ereignisse"], ["map", "Netzwerkkarte"], ["text", "Text"], ["clock", "Uhr"]];
const TILE_KIND_ART = { // small pictures for the choice of the kind, 32 × 24
  bar: '<path d="M4 5h22M4 12h15M4 19h9" stroke-width="4"/>',
  column: '<path d="M7 21V11M16 21V4M25 21v-6" stroke-width="5"/>',
  pie: '<circle cx="16" cy="12" r="9.5" stroke-width="1.5"/><path d="M16 12V2.5A9.5 9.5 0 0125.5 12z" fill="currentColor" stroke-width="1.5"/>',
  donut: '<circle cx="16" cy="12" r="8" stroke-width="4" opacity="0.35"/><path d="M16 4a8 8 0 010 16" stroke-width="4"/>',
  gauge: '<path d="M6.5 19a11 11 0 1119 0" stroke-width="3"/><path d="M16 14.5l5-6" stroke-width="2"/><circle cx="16" cy="14.5" r="1.8" fill="currentColor" stroke="none"/>',
  scale: '<path d="M3 13h13" stroke-width="5"/><path d="M16.8 13h6" stroke-width="5" opacity="0.6"/><path d="M23.6 13h5.4" stroke-width="5" opacity="0.3"/><path d="M12 6v14" stroke="var(--ink)" stroke-width="2.4"/>',
  line: '<path d="M3 18l7-7 6 4 12-11" stroke-width="2.5"/>',
  number: '<text x="16" y="18" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" stroke="none">42</text>',
  problems: '<path d="M11 5h16M11 12h16M11 19h10" stroke-width="2"/><path d="M5 5h.01M5 12h.01M5 19h.01" stroke-width="4"/>',
  status: '<rect x="3" y="6" width="11" height="12" rx="1.5" stroke-width="1.5"/><path d="M6 12l2 2 3-4" stroke-width="1.8"/><rect x="18" y="6" width="11" height="12" rx="1.5" stroke-width="1.5"/><path d="M21.5 10l4 4M25.5 10l-4 4" stroke-width="1.8"/>',
  outlook: '<rect x="5" y="5" width="22" height="16" rx="1.5" stroke-width="1.5"/><path d="M5 10h22M11 2.5v5M21 2.5v5M16 13v3" stroke-width="1.8"/><path d="M16 18.6h.01" stroke-width="2.2"/>',
  events: '<circle cx="10" cy="12" r="7" stroke-width="1.8"/><path d="M10 8v4l2.5 1.5M21 6h7M22 12h6M21 18h7" stroke-width="1.8"/>',
  map: '<rect x="12" y="2.5" width="8" height="5" rx="1" stroke-width="1.8"/><path d="M16 7.5V12M6 16v-4h20v4M16 12v4" stroke-width="1.8"/><rect x="2.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/><rect x="12.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/><rect x="22.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/>',
  text: '<path d="M5 5h22M5 10h22M5 15h22M5 20h12" stroke-width="2"/>',
  clock: '<circle cx="16" cy="12" r="9.5" stroke-width="2"/><path d="M16 6.5V12l4 2.5" stroke-width="2"/>',
};
const GRID = 24, GRID_ROW = 24; // columns, and height of a row in px (as in app.css)
const GRID_MIN = 720; // px: below, the tiles stand one below the other
const TILE_SIZE = { number: [6, 10], line: [24, 16], text: [12, 6], clock: [6, 6], problems: [24, 18], status: [24, 5], outlook: [24, 5], events: [24, 14], map: [24, 30] }; // of a new tile, else 12 × 16
const tileSize = (kind) => TILE_SIZE[kind] || [12, 16];
// INFO_TILES show parts of the overview instead of a metric (internal/core/infotile.go): title, what is said about them.
const INFO_TILES = {
  problems: ["Offene Probleme", "Was gerade nicht in Ordnung ist: nicht erreichbare Geräte, Fehler und Warnungen, wie auf der Übersicht."],
  status: ["Zustand", "Wie viele Geräte und Dienste in Ordnung sind und wie viele nicht. Quittierte Probleme zählen nicht mit."],
  outlook: ["Hinweise", "Ob die Sicherungen gelaufen sind und was als Nächstes voll wird, abläuft oder Updates braucht."],
  events: ["Letzte 12 Stunden", "Was bei deinen Geräten zuletzt passiert ist. Anmeldungen und geänderte Einstellungen stehen nicht darin."],
  map: ["Netzwerkkarte", "Was hinter was hängt, vom Internet bis zum letzten Gerät. Die Karte wächst mit der Kachel und passt immer ganz hinein. Reihenfolge und Verbindungen änderst du auf der Seite Netzwerkkarte."],
};
const isInfo = (t) => !!INFO_TILES[t.kind], isList = (t) => t.kind === "problems" || t.kind === "events";
const isChart = (t) => !isInfo(t) && t.kind !== "text" && t.kind !== "clock";
const isMap = (t) => t.kind === "map";
const hasScale = (t) => t.kind === "gauge" || t.kind === "scale"; // with ends and limits of its own
const hasHead = (t) => isChart(t) || isList(t) || isMap(t) || !!t.title;
const tileMin = (t) => (isChart(t) ? [4, 7] : isMap(t) ? [6, 8] : isList(t) ? [6, 6] : isInfo(t) ? [4, 4] : [3, 3]);
const TEXT_SIZES = [["s", "Klein"], ["m", "Normal"], ["l", "Groß"], ["xl", "Sehr groß"]];
const TEXT_ALIGNS = [["left", "Links"], ["center", "Mittig"], ["right", "Rechts"]];
// what can be switched on and off in a tile: name, label, whether a new tile has it
const TILE_SHOW = {
  clock: [["seconds", "Sekunden", 1], ["date", "Wochentag und Datum", 1], ["live", "Anzeigen, ob das Dashboard live ist", 1]],
  problems: [["offline", "Nicht erreichbare Geräte", 1], ["crit", "Kritisch", 1], ["warn", "Warnungen und offene Updates (Info)", 1], ["acked", "Auch quittierte, am Ende der Liste"]],
  status: [["online", "Geräte online", 1], ["offline", "Geräte offline", 1], ["ok", "Dienste OK", 1], ["warn", "Warnungen", 1], ["crit", "Kritisch", 1]],
  outlook: [["backups", "Sicherungen", 1], ["storage", "Speicher, der voll wird", 1], ["expiry", "Ablaufdaten (Zertifikate, Domains, Lizenzen)", 1], ["updates", "Updates", 1]],
  events: [["info", "Auch Hinweise und „Wieder OK“, nicht nur Warnungen und Fehler", 1]],
};
const newShow = (kind) => (TILE_SHOW[kind] || []).filter((x) => x[2]).map((x) => x[0]);
const TILE_COLORS = [["state", "Nach Zustand (grün, gelb, rot)"], ["multi", "Verschiedene Farben"], ["c0", "Blau"], ["c1", "Orange"], ["c2", "Türkis"], ["c3", "Gelb"], ["c4", "Pink"], ["c5", "Grün"]];
const TILE_RANGES = [["5m", "5 Min."], ["15m", "15 Min."], ["30m", "30 Min."], ...RANGES];
const TILE_STATS = [["last", "Aktuell (letzte Messung)"], ["avg", "Durchschnitt"], ["max", "Höchster Wert"], ["min", "Niedrigster Wert"]];
const TILE_GROUPS = [["series", "Jeder Wert einzeln (z. B. jede Platte)"], ["device", "Ein Wert je Gerät"], ["all", "Alles in einem Wert"]];
const TILE_AGGS = [["max", "Höchster"], ["min", "Niedrigster"], ["avg", "Durchschnitt"], ["sum", "Summe"]];
const N_TILE_COLORS = 8; // .q0 … .q7 in app.css; further slices of a pie are gray ("Weitere"), elsewhere the name stands at the entry
const isPie = (t) => t.kind === "pie" || t.kind === "donut";
// isShare: a pie of anything but percentages shows the parts of the sum
const isShare = (t, unit) => isPie(t) && unit !== "%";
const tileTitle = (t) => t.title || (isInfo(t) ? INFO_TILES[t.kind][0] : t.kind === "text" ? "Text" : t.kind === "clock" ? "Uhr" : metricLabel(t.metric));

// Layouts are lists of {id, x, y, w, h} in grid units.
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const byPlace = (a, b) => a.y - b.y || a.x - b.x;
const place = ({ id, x, y, w, h }) => ({ id, x, y, w, h });
// settle keeps the tile id where it is and moves others down that it (or one moved before) covers.
function settle(list, id) {
  const out = list.filter((t) => t.id === id).map(place);
  for (const t of list.filter((t) => t.id !== id).map(place).sort(byPlace)) {
    for (let o; (o = out.find((x) => overlap(x, t)));) t.y = o.y + o.h;
    out.push(t);
  }
  return out;
}
// freeSpot finds the first place for w × h, from row y on.
function freeSpot(list, w, h, y = 0) {
  for (;; y++) for (let x = 0; x + w <= GRID; x++) if (!list.some((t) => overlap(t, { x, y, w, h }))) return { x, y, w, h };
}
// closeGaps moves every tile up as far as it goes.
function closeGaps(list) {
  const out = [];
  for (const t of list.map(place).sort(byPlace)) {
    while (t.y > 0 && !out.some((o) => overlap(o, { ...t, y: t.y - 1 }))) t.y--;
    out.push(t);
  }
  return out;
}

// tileLabels names the entries: the device is left out when all are of the same one (it is in the subtitle).
const oneDevice = (items) => (items.length && items.every((x) => x.instance && x.device_id === items[0].device_id) ? items[0].device : "");
const tileLabel = (x, one) => (x.key === "all" ? "Alle zusammen" : !x.instance ? x.device : one ? x.name || x.instance : `${x.device} · ${x.name || x.instance}`);
const tileHref = (x) => (!x.device_id ? "" : `/devices/${enc(x.device_id)}` + (x.check_key ? `/checks/${enc(x.check_key)}` : ""));

// tileClasses gives every entry its colour class. Different colours follow the name of the entry, not
// its rank, so a colour stays with its entry when the values change.
function tileClasses(t, d, items) {
  const share = isShare(t, d.unit), multi = t.color === "multi" || ((t.kind === "line" || share) && items.length > 1);
  if (multi) {
    const keys = items.map((x) => x.key).sort();
    return items.map((x) => { const i = keys.indexOf(x.key); return share && i >= N_TILE_COLORS ? "mo-qx" : "mo-q" + (i % N_TILE_COLORS); });
  }
  if (t.color === "state") return items.map((x) => (t.kind === "line" ? "mo-q0" : { ok: "mo-qok", warn: "mo-qwarn", crit: "mo-qcrit" }[x.state] || "mo-q0"));
  return items.map(() => "mo-q" + String(t.color || "c0").slice(1));
}

function tileSub(t, d) {
  if (t.kind === "problems" && d) {
    const open = (d.problems || []).filter((p) => !p.acked), n = (f) => open.filter(f).length, off = n((p) => p.key === "reach"), crit = n((p) => p.key !== "reach" && p.state === "crit"), info = n((p) => p.state === "info"), warn = open.length - off - crit - info;
    if (d.total > (d.problems || []).length) return `${d.problems.length} von ${d.total}`;
    return [off && `${off} offline`, crit && `${crit} kritisch`, warn && plural(warn, "Warnung", "Warnungen"), info && `${info} Info`].filter(Boolean).join(" · ");
  }
  if (isMap(t) && d && d.total) return `${plural(d.total, "Gerät", "Geräte")} noch ohne Platz`;
  if (!isChart(t)) return "";
  const parts = [];
  if (t.title && t.title !== metricLabel(t.metric)) parts.push(metricLabel(t.metric));
  if (d) { const one = oneDevice(d.items.filter((x) => !x.off)); if (one) parts.push(one); }
  const range = (TILE_RANGES.find(([k]) => k === t.range) || [])[1] || t.range;
  if (t.kind === "line") parts.push(range);
  else if (t.stat !== "last") parts.push(`${(TILE_STATS.find(([k]) => k === t.stat) || [])[1]}, ${range}`);
  return parts.join(" · ");
}

// ringPath is a slice from angle fraction a to b (0–1, clockwise from the top) of a pie (ri = 0) or ring.
function ringPath(a, b, r, ri) {
  if (b - a > 0.9999) b = a + 0.9999;
  const p = (f, q) => `${(50 + q * Math.sin(2 * Math.PI * f)).toFixed(2)} ${(50 - q * Math.cos(2 * Math.PI * f)).toFixed(2)}`;
  const big = b - a > 0.5 ? 1 : 0;
  return ri ? `M${p(a, r)}A${r} ${r} 0 ${big} 1 ${p(b, r)}L${p(b, ri)}A${ri} ${ri} 0 ${big} 0 ${p(a, ri)}Z` : `M50 50L${p(a, r)}A${r} ${r} 0 ${big} 1 ${p(b, r)}Z`;
}

const stateMark = (st) => (st === "warn" || st === "crit" ? `<span class="${st === "crit" ? "mo-red" : "mo-yellow"} mo-tv-mark" data-pk-tip="${STATES[st][0]}">${icon("warn")}<span class="pk-sr">${STATES[st][0]}</span></span>` : "");

// drawTile draws the data d of tile t into box (which must be in the page: the charts follow its size).
function drawTile(box, t, d) {
  const free = !!box.closest(".mo-board.free"); // there the tile has a fixed height, else the content may be higher
  const tall = Math.max(isChart(t) || isList(t) || isMap(t) ? 110 : 40, t.h * GRID_ROW - (hasHead(t) ? 108 : 58));
  box.style.height = free ? "" : t.kind === "text" ? "auto" : tall + "px";
  const H = free ? box.clientHeight : tall;
  box.onpointermove = box.onpointerleave = null;
  delete box.dataset.pages;
  if (isInfo(t)) { drawInfo(box, t, d, H, free); return; }
  if (t.kind === "text") { drawText(box, t); return; }
  if (t.kind === "clock") { drawClock(box, t, H); return; }
  const items = d ? d.items.filter((x) => !x.off) : [];
  if (!d) { box.innerHTML = `<div class="mo-tile__empty"><span class="pk-spinner"></span></div>`; return; }
  if (!items.length) { box.innerHTML = `<div class="mo-tile__empty">${icon("chart")}<span>Keine Werte für diese Auswahl</span></div>`; return; }
  const one = oneDevice(items), cls = tileClasses(t, d, items), label = (x) => tileLabel(x, one), val = (v) => fmtVal(v, d.unit);
  const link = (x, c, html, extra = "") => { const h = tileHref(x); return h ? `<a class="${c}" href="${esc(h)}" data-go ${extra}>${html}</a>` : `<div class="${c}" ${extra}>${html}</div>`; };
  const W = box.clientWidth || 400;
  if (t.kind === "line") { tileLine(box, d, items, cls, label, H); return; }
  if (t.kind === "bar") {
    const hi0 = Math.max(0, ...items.map((x) => x.value)), lo = Math.min(0, ...items.map((x) => x.value));
    const hi = d.unit === "%" && hi0 <= 100 ? 100 : hi0 > lo ? hi0 : lo + 1;
    const at = (v) => ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * 100;
    const rh = Math.max(27, Math.min(46, Math.floor(H / items.length))); // few bars are thicker
    const narrow = W < 420; // the name above the bar, or it would be cut off
    if (narrow && !free) box.style.height = "auto";
    box.innerHTML = `<div class="mo-tv-bars${narrow ? " narrow" : ""}" style="${narrow ? "" : `grid-auto-rows:${rh}px;`}--bh:${narrow ? 10 : Math.round(rh * 0.45)}px">${items.map((x, i) => link(x, "mo-tv-bar", `<span class="mo-tv-l">${esc(label(x))}</span><span class="mo-tv-track"><span class="mo-tv-fill ${cls[i]}" style="left:${Math.min(at(0), at(x.value)).toFixed(2)}%;width:${Math.abs(at(x.value) - at(0)).toFixed(2)}%"></span></span><span class="mo-tv-v">${stateMark(x.state)}${esc(val(x.value))}</span>`, `data-tip="${i}"`)).join("")}</div>`;
  } else if (t.kind === "column") tileColumns(box, d, items, cls, label, W, H);
  else if (t.kind === "gauge") tileGauges(box, t, d, items, cls, label, link, W, H);
  else if (t.kind === "scale") tileScales(box, t, d, items, cls, label, link, W, H, free);
  else if (t.kind === "number") {
    box.innerHTML = `<div class="mo-tv-nums${items.length === 1 ? " one" : ""}">${items.map((x, i) => link(x, "mo-tv-num", `<b>${t.color === "state" ? "" : `<i class="mo-key ${cls[i]}"></i>`}${esc(val(x.value))}${stateMark(x.state)}</b><span>${esc(items.length === 1 && x.key === "all" ? (x.count > 1 ? `aus ${x.count} Werten` : "") : label(x))}</span>`, `data-tip="${i}"`)).join("")}</div>`;
  } else if (isShare(t, d.unit)) tileShare(box, t, d, items, cls, label, W, H);
  else {
    // one pie per entry, as large as they fit
    const n = items.length, gap = 10, text = 42;
    let size = 0;
    for (let cols = 1; cols <= n; cols++) {
      const w = (W - 8 - gap * (cols - 1)) / cols, h = (H - 4) / Math.ceil(n / cols) - text - gap;
      if (w >= 84 || cols === 1) size = Math.max(size, Math.min(w, h));
    }
    size = Math.round(Math.max(60, Math.min(size, 190)));
    const ri = t.kind === "donut" ? 33 : 0;
    box.innerHTML = `<div class="mo-tv-pies">${items.map((x, i) => {
      const f = Math.max(0, Math.min(100, x.value)) / 100;
      return link(x, "mo-tv-pie", `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><path class="mo-tv-rest" d="${ringPath(0, 1, 48, ri)}"/>${f > 0 ? `<path class="mo-tv-slice ${cls[i]}" d="${ringPath(0, f, 48, ri)}"/>` : ""}${ri ? `<text x="50" y="56" text-anchor="middle">${esc(val(x.value))}</text>` : ""}</svg><span class="mo-tv-l">${esc(label(x))}</span><span class="mo-tv-v">${stateMark(x.state)}${ri ? "" : esc(val(x.value))}</span>`, `data-tip="${i}" style="width:${Math.max(84, size)}px" aria-label="${esc(`${label(x)}: ${val(x.value)}`)}"`);
    }).join("")}</div>`;
  }
  bindTileTip(box, items, d, label);
}

const INFO_ZOOM = { s: 0.85, m: 1, l: 1.25, xl: 1.6 }; // size of the letters in lists

// drawInfo draws a tile that shows a part of the overview.
function drawInfo(box, t, d, H, free) {
  if (!d) { box.innerHTML = `<div class="mo-tile__empty"><span class="pk-spinner"></span></div>`; return; }
  const W = box.clientWidth || 400, z = INFO_ZOOM[t.size] || 1;
  if (isMap(t)) { drawMapTile(box, t, d.map, W, H, free); return; }
  if (!free && !isList(t)) box.style.height = "auto";
  if (t.kind === "status") {
    const s = d.status || {}, all = [["online", "ok", "check", "Online", "/devices"], ["offline", "crit", "power", "Offline", "/devices"], ["ok", "ok", "check", "OK", "/devices"], ["warn", "warn", "warn", "Warnung", "/alerts"], ["crit", "crit", "x", "Kritisch", "/alerts"]].filter(([k]) => isNum(s[k]));
    // as many beside each other as makes them largest
    let k = 0, cols = 1;
    for (let c = 1; c <= all.length; c++) {
      const r = Math.ceil(all.length / c), x = Math.min((W - 12 * (c - 1)) / c / 195, (H - 12 * (r - 1)) / r / 66);
      if (x > k) { k = x; cols = c; }
    }
    if (!free) { cols = Math.max(1, Math.min(all.length, Math.floor(W / 165))); k = Math.min(1, (W - 12 * (cols - 1)) / cols / 195); }
    box.innerHTML = `<div class="mo-tv-status" style="grid-template-columns:repeat(${cols},minmax(0,1fr));font-size:${(10 * Math.max(0.7, Math.min(3, k))).toFixed(1)}px">${all.map(([key, tone, ic, word, href]) =>
      `<a class="mo-stat mo-stat--${(key === "offline" ? s.offline_open : s[key]) ? tone : "off"}" href="${href}" data-go>${icon(ic)}<b>${s[key]}</b><span>${word}</span></a>`).join("")}</div>`;
    return;
  }
  if (t.kind === "outlook") {
    box.innerHTML = outlookRow(d.outlook || {}) || `<div class="mo-tile__empty">${icon("chart")}<span>Keine Werte für diese Auswahl</span></div>`;
    const nav = qs(".pk-outlook", box), n = nav ? nav.children.length : 0;
    if (n && free) {
      // as many beside each other as makes them largest; they grow with the tile
      let k = 0, cols = 1;
      for (let c = 1; c <= n; c++) {
        const r = Math.ceil(n / c), x = Math.min(W / (c * 240 + 12 * (c - 1)), H / (r * 96 + 12 * (r - 1)));
        if (x > k) { k = x; cols = c; }
      }
      nav.style.zoom = Math.max(0.8, Math.min(2.5, k)).toFixed(2);
      nav.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    }
    return;
  }
  // open alerts can be acknowledged from here, but not on a TV, while editing or in the preview
  const ack = t.kind === "problems" && !screenOn && can("operator") && !!box.closest(".mo-board:not(.edit)");
  const alertOf = new Map(ack ? ((state.ov && state.ov.alerts) || []).map((a) => [`${a.device_id}|${a.check_key}`, a]) : []);
  const ackBtn = (p) => { const a = alertOf.get(`${p.device_id}|${p.key}`), what = `${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name}`; return a && !a.acked_by ? `<button class="pk-iconbtn" type="button" data-pk-tip="Quittieren" aria-label="${esc(what)} quittieren" data-ack="${esc(a.id)}" data-ack-label="${esc(what)}">${icon("check")}</button>` : ""; };
  const row = (tone, st, href, dev, name, msg, when, title, btn = "") => `<div class="mo-tv-line ${tone}"><span class="mo-tl-st">${st}</span><b class="mo-tl-dev">${esc(dev)}</b><a class="mo-tl-name" href="${esc(href)}" data-go data-pk-tip="${esc(msg)}">${esc(name)}</a><span class="mo-tl-msg">${esc(msg)}</span><span class="mo-tl-when" data-pk-tip="${esc(title)}">${esc(when)}</span>${ack ? `<span class="mo-tl-act">${btn}</span>` : ""}</div>`;
  const rows = t.kind === "problems"
    ? (d.problems || []).map((p) => { const off = p.key === "reach"; return row(p.acked ? "done" : p.state, p.acked ? pill("Quittiert", "green") : off ? pill("Offline", "red") : sevPill(p.state), problemHref(p), p.device, off ? "Gerät nicht erreichbar" : p.name, p.message || "", fmtSince(p.since), "Seit " + fmtTime(p.since, true), ackBtn(p)); })
    : (d.events || []).map((ev) => { const x = eventParts(ev); return row("", x.st, "/events", ev.source, x.title, ev.body || "", fmtAgo(ev.ts), fmtTime(ev.ts, true)); });
  if (!rows.length) {
    box.innerHTML = t.kind === "problems" ? empty("Alles in Ordnung", "Es gibt keine offenen Probleme.", "", "check") : `<div class="mo-tile__empty"><span>In den letzten 12 Stunden ist nichts passiert.</span></div>`;
    return;
  }
  const narrow = W / z < 860, mid = W / z >= 480, rh = (narrow ? 58 : 38) * z;
  let list = rows, foot = d.total > rows.length ? `${rows.length} von ${d.total}` : "";
  // nobody scrolls on a TV: the problems that do not fit come page by page, of the events the last ones are enough
  if (screenOn && rows.length * rh > H && t.kind === "events") { list = rows.slice(0, Math.max(1, Math.floor(H / rh))); foot = ""; }
  else if (screenOn && rows.length * rh > H) {
    const per = Math.max(1, Math.floor((H - 26 * z) / rh)), n = Math.ceil(rows.length / per), i = screenPage.no() % n;
    box.dataset.pages = n;
    list = rows.slice(i * per, (i + 1) * per);
    foot = `Seite ${i + 1} von ${n}${foot ? " · " + foot : ""}`;
  }
  box.innerHTML = `<div class="mo-tv-list${narrow ? " narrow" : ""}${narrow && mid ? " mid" : ""}${ack ? " ack" : ""}" style="zoom:${z}">${list.join("")}</div>${foot ? `<div class="mo-tv-foot" style="zoom:${z}">${foot}</div>` : ""}`;
}

const mapTileTree = (t, m) => netMapTree(m, { flow: t.flow || "down", guests: t.guests === "right" || t.guests === "below" ? t.guests : "", open: () => t.guests !== "closed" });
// drawMapTile draws the network map as large as it fits, in a narrow tile as a list. On a TV it
// is always the whole picture.
function drawMapTile(box, t, m, W, H, free) {
  if (!m || !m.nodes.length) { box.innerHTML = `<div class="mo-tile__empty">${icon("link")}<span>Noch kein Gerät hat einen Platz auf der Karte.</span></div>`; return; }
  const root = mapTileTree(t, m);
  if (box.closest("dialog")) { H = Math.round(W * 0.65); box.style.height = H + "px"; } // the preview shows the picture, however small
  else if (W < 420 && !box.closest(".mo-scr-view")) { if (!free) box.style.height = "auto"; box.innerHTML = netMapHTML(root, null, true); return; }
  const { L, scale } = netMapBest(root, W - 4, H - 4);
  box.innerHTML = `<div class="mo-nm-tile"><div style="width:${Math.floor(L.w * scale)}px;height:${Math.floor(L.h * scale)}px"><div style="transform:scale(${scale.toFixed(4)});transform-origin:0 0">${netMapCanvas(L, true)}</div></div></div>`;
}

// drawText shows a text as it was typed; addresses become links.
function drawText(box, t) {
  const html = String(t.text || "").split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)])/).map((s, i) => (i % 2 ? `<a href="${esc(s)}" target="_blank" rel="noopener noreferrer">${esc(s)}</a>` : esc(s))).join("");
  box.innerHTML = `<div class="mo-tv-text s-${esc(t.size || "m")} a-${esc(t.align || "left")}"><div>${html}</div></div>`;
}

// boardLive: when the values on the page were last read, and whether the last attempt failed.
let boardLive = { at: 0, err: false };
const CLOCK_F = { t: new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }), s: new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), d: new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), k: new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }) };
function drawClock(box, t, H) {
  const on = (k) => (t.show || []).includes(k), W = box.clientWidth || 200;
  const size = Math.max(20, Math.min(150, (H - (on("date") ? 22 : 0) - (on("live") ? 24 : 0)) / 1.2, W / (on("seconds") ? 4.9 : 3.1)));
  box.innerHTML = `<div class="mo-tv-clock${W < 220 ? " pk-small" : ""}"><b style="font-size:${Math.round(size)}px"></b>${on("date") ? "<span data-c-date></span>" : ""}${on("live") ? `<span class="mo-tc-live" data-c-live><i></i><span></span></span>` : ""}</div>`;
  tickClock(box, t);
}
function tickClock(box, t) {
  const now = new Date(), put = (n, s) => { if (n && n.textContent !== s) n.textContent = s; };
  put(qs(".mo-tv-clock b", box), CLOCK_F[(t.show || []).includes("seconds") ? "s" : "t"].format(now));
  const small = !!qs(".mo-tv-clock.small", box); // no room for the long texts
  put(qs("[data-c-date]", box), CLOCK_F[small ? "k" : "d"].format(now));
  const l = qs("[data-c-live]", box);
  if (!l) return;
  const ok = boardLive.at && !boardLive.err && now - boardLive.at < 150000; // read every 60 s
  l.classList.toggle("off", !ok);
  put(qs("span", l), boardLive.at ? `${ok ? "Live" : "Nicht live"} · ${small ? "" : "Stand "}${CLOCK_F[small ? "t" : "s"].format(boardLive.at)}` : boardLive.err ? "Nicht live" : "Lädt …");
}

// tileColumns draws vertical bars with an axis; the names stand slanted when there is no room.
function tileColumns(box, d, items, cls, label, W, H) {
  const hi0 = Math.max(0, ...items.map((x) => x.value)), lo0 = Math.min(0, ...items.map((x) => x.value));
  const PL = 62, PR = 8, PT = 18, n = items.length, bw = (W - PL - PR) / n;
  const flat = bw >= 70, chars = flat ? Math.floor(bw / 6.4) : 15, PB = flat ? 24 : Math.min(78, 26 + Math.max(...items.map((x) => label(x).length)) * 4);
  const ih = Math.max(60, H - PT - PB);
  const ticks = niceTicks(lo0, d.unit === "%" && hi0 <= 100 ? 100 : hi0, ih < 150 ? 3 : 5, d.unit);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1], Y = (v) => PT + ih - ((v - y0) / (y1 - y0)) * ih, f1 = (v) => v.toFixed(1);
  const cw = Math.min(56, bw * 0.64), cut = (s) => (s.length > chars ? s.slice(0, Math.max(1, chars - 1)) + "…" : s);
  let s = ticks.map((v) => `<line class="pk-chart__grid" x1="${PL}" x2="${W - PR}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text x="${PL - 6}" y="${f1(Y(v) + 3.5)}" text-anchor="end">${esc(fmtAxis(v, d.unit, ticks[1] - ticks[0], Math.max(Math.abs(y0), Math.abs(y1))))}</text>`).join("");
  items.forEach((x, i) => {
    const cx = PL + bw * (i + 0.5), ya = Math.min(Y(x.value), Y(0)), h = Math.max(1, Math.abs(Y(x.value) - Y(0))), l = label(x), ly = H - PB + 15;
    const g = `<rect class="mo-tv-hit" x="${f1(PL + bw * i)}" y="0" width="${f1(bw)}" height="${H}"/><rect class="mo-tv-slice ${cls[i]}" x="${f1(cx - cw / 2)}" y="${f1(ya)}" width="${f1(cw)}" height="${f1(h)}" rx="2"/>` +
      (bw >= 46 ? `<text class="mo-tv-top" x="${f1(cx)}" y="${f1(ya - 5)}" text-anchor="middle">${esc(fmtVal(x.value, d.unit))}</text>` : "") +
      (flat ? `<text x="${f1(cx)}" y="${ly}" text-anchor="middle">${esc(cut(l))}</text>` : `<text x="${f1(cx + 4)}" y="${ly}" text-anchor="end" transform="rotate(-42 ${f1(cx + 4)} ${ly})">${esc(cut(l))}</text>`);
    const h1 = tileHref(x), al = `aria-label="${esc(`${l}: ${fmtVal(x.value, d.unit)}${["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : ""}`)}"`;
    s += h1 ? `<a class="mo-tv-col" href="${esc(h1)}" data-go data-tip="${i}" ${al}>${g}</a>` : `<g class="mo-tv-col" data-tip="${i}" role="img" ${al}>${g}</g>`;
  });
  box.innerHTML = `<svg class="mo-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s}</svg>`;
}

// gaugeScale is the scale of all gauges of a tile: its own ends, or from 0 to a round number that holds
// the values and the limits (100 for percentages and temperatures, when that is enough).
function gaugeScale(t, unit, items) {
  const v = items.map((x) => x.value), lim = items.flatMap((x) => [x.warn, x.crit]).filter(isNum);
  let lo = isNum(t.min) ? t.min : Math.min(0, ...v), hi = isNum(t.max) ? t.max : Math.max(...v, ...lim.map((x) => x * 1.15));
  if (!isNum(t.max)) hi = (unit === "%" || unit === "°C") && Math.max(...v, ...lim) <= 100 && lo < 100 ? 100 : niceTicks(lo, hi, 5, unit).pop();
  if (!isNum(t.min) && lo < 0) lo = niceTicks(lo, hi, 5, unit)[0];
  if (!(hi > lo)) hi = lo + 1;
  return [lo, hi];
}

// tileGauges draws a dial per entry, from left to right: the green, yellow and red range (with the colour
// "Nach Zustand" and limits) or the value as a coloured arc, and the needle.
function tileGauges(box, t, d, items, cls, label, link, W, H) {
  const [lo, hi] = gaugeScale(t, d.unit, items), n = items.length, VW = 200, VH = 136, gap = 10, text = 24;
  let w = 0;
  for (let cols = 1; cols <= n; cols++) {
    const a = (W - 8 - gap * (cols - 1)) / cols, b = ((H - 4) / Math.ceil(n / cols) - text - gap) * (VW / VH);
    if (a >= 120 || cols === 1) w = Math.max(w, Math.min(a, b));
  }
  w = Math.round(Math.max(120, Math.min(w, 360)));
  const frac = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const pt = (f, r) => { const a = ((-110 + 220 * f) * Math.PI) / 180; return `${(100 + r * Math.sin(a)).toFixed(2)} ${(94 - r * Math.cos(a)).toFixed(2)}`; };
  const arc = (a, b, c) => { const big = (b - a) * 220 > 180 ? 1 : 0; return b - a < 0.002 ? "" : `<path class="${c}" d="M${pt(a, 86)}A86 86 0 ${big} 1 ${pt(b, 86)}L${pt(b, 70)}A70 70 0 ${big} 0 ${pt(a, 70)}Z"/>`; };
  const ticks = niceTicks(lo, hi, 5, d.unit).filter((v) => v >= lo && v <= hi), st = ticks.length > 1 ? ticks[1] - ticks[0] : 0, top = Math.max(Math.abs(lo), Math.abs(hi));
  const scale = ticks.map((v) => { const f = frac(v), [x, y] = pt(f, 53).split(" "); return `<path class="mo-tg-tick" d="M${pt(f, 69)}L${pt(f, 64)}"/><text class="mo-tg-num" x="${x}" y="${(+y + 3).toFixed(2)}" text-anchor="middle">${esc(fmtAxis(v, d.unit, st, top).replace(/[\s\u202f]?(°C|%)$/, ""))}</text>`; }).join("");
  box.innerHTML = `<div class="mo-tv-pies">${items.map((x, i) => {
    const zones = t.color === "state" && (isNum(x.warn) || isNum(x.crit)), f = frac(x.value);
    let band;
    if (zones) {
      const yel = isNum(x.warn) ? frac(x.warn) : null, red = isNum(x.crit) ? frac(x.crit) : null;
      band = x.below ? arc(0, red ?? 0, "mo-tv-slice mo-qcrit") + arc(red ?? 0, yel ?? red ?? 0, "mo-tv-slice mo-qwarn") + arc(yel ?? red ?? 0, 1, "mo-tv-slice mo-qok")
        : arc(0, yel ?? red ?? 1, "mo-tv-slice mo-qok") + (yel === null ? "" : arc(yel, Math.max(yel, red ?? 1), "mo-tv-slice mo-qwarn")) + (red === null ? "" : arc(red, 1, "mo-tv-slice mo-qcrit"));
    } else band = arc(0, 1, "mo-tv-rest") + arc(0, f, `mo-tv-slice ${cls[i]}`);
    const v = fmtVal(x.value, d.unit), bad = ["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : "";
    return link(x, "mo-tv-pie mo-tv-gauge", `<svg viewBox="0 0 ${VW} ${VH}" width="${w}" height="${Math.round((w * VH) / VW)}" aria-hidden="true">${band}${scale}<path class="mo-tg-needle" d="M${pt(f, 66)}L${pt(f, -12)}"/><circle class="mo-tg-hub" cx="100" cy="94" r="6"/><text class="mo-tg-val" x="100" y="130" text-anchor="middle">${esc(v)}</text></svg><span class="mo-tv-l">${stateMark(x.state)}${esc(x.key === "all" ? `aus ${plural(x.count, "Wert", "Werten")}` : label(x))}</span>`, `data-tip="${i}" style="width:${w}px" aria-label="${esc(`${label(x)}: ${v}${bad}`)}"`);
  }).join("")}</div>`;
}

// tileScales draws a straight bar per entry with the ranges of tileGauges, the limits below it and a
// mark at the value, which slides there from where it was.
function tileScales(box, t, d, items, cls, label, link, W, H, free) {
  const [lo, hi] = gaugeScale(t, d.unit, items), n = items.length, gap = 28;
  // as many beside each other as makes them largest; k = size of the letters
  let k = 0, cols = 1;
  for (let c = 1; c <= n; c++) {
    const x = Math.min((W - 8 - gap * (c - 1)) / c / 250, H / Math.ceil(n / c) / 74);
    if (x > k + 0.01 && (c === 1 || (W - 8 - gap * (c - 1)) / c >= 200)) { k = x; cols = c; }
  }
  k = Math.max(0.85, Math.min(2.2, k));
  if (!free && Math.ceil(n / cols) * 74 * k > H) box.style.height = "auto";
  const w = (W - 8 - gap * (cols - 1)) / cols, at = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100, pc = (v) => v.toFixed(2) + "%";
  const zone = (a, b, c) => (b - a < 0.1 ? "" : `<i class="${c}" style="left:${pc(a)};width:${pc(b - a)}"></i>`);
  const wide = (text) => text.length * 6.6 * k + 8; // px a number takes
  const was = new Map(qsa("[data-ts]", box).map((x) => [x.dataset.ts, x.style.left]));
  box.innerHTML = `<div class="mo-tv-scales" style="grid-template-columns:repeat(${cols},minmax(0,1fr));font-size:${(13 * k).toFixed(1)}px">${items.map((x, i) => {
    const zones = t.color === "state" && (isNum(x.warn) || isNum(x.crit)), yel = zones && isNum(x.warn) ? at(x.warn) : null, red = zones && isNum(x.crit) ? at(x.crit) : null, f = at(x.value);
    const band = !zones ? zone(0, 100, "rest") + zone(0, f, cls[i])
      : x.below ? zone(0, red ?? 0, "mo-qcrit") + zone(red ?? 0, yel ?? red, "mo-qwarn") + zone(yel ?? red, 100, "mo-qok")
        : zone(0, yel ?? red, "mo-qok") + (yel === null ? "" : zone(yel, Math.max(yel, red ?? 100), "mo-qwarn")) + (red === null ? "" : zone(red, 100, "mo-qcrit"));
    // the numbers: the limits, moved apart when they are close together, and the ends where there is room
    const num = (p, v, name) => { const text = fmtVal(v, d.unit), half = wide(text) / 2; return { text, half, name, x: Math.max(half, Math.min(w - half, (p / 100) * w)) }; };
    const lim = [[yel, x.warn, "Gelb"], [red, x.crit, "Rot"]].filter(([p]) => p !== null).sort((a, b) => a[0] - b[0]).map((a) => num(...a));
    if (lim.length > 1) {
      const [a, b] = lim, miss = a.half + b.half - (b.x - a.x);
      if (miss > 0) {
        b.x = Math.min(w - b.half, Math.max(b.x + miss / 2, 2 * a.half + b.half));
        a.x = b.x - a.half - b.half;
      }
    }
    const ends = [num(0, lo), num(100, hi)].filter((e) => !lim.some((l) => Math.abs(l.x - e.x) < l.half + e.half));
    const nums = [...ends, ...lim].map((l) => `<span${l.name ? ` class="lim" data-pk-tip="${l.name} ${x.below ? "unter" : "ab"} ${esc(l.text)}"` : ""} style="left:${pc((l.x / w) * 100)}">${esc(l.text)}</span>`).join("");
    const bad = ["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : "";
    return link(x, "mo-tv-scale", `<span class="mo-ts-head"><span class="mo-tv-l">${esc(label(x))}</span><span class="mo-tv-v">${stateMark(x.state)}${esc(fmtVal(x.value, d.unit))}</span></span><span class="mo-ts-bar">${band}<b data-ts="${esc(x.key)}" style="left:${pc(f)}"></b></span><span class="mo-ts-nums" aria-hidden="true">${nums}</span>`, `data-tip="${i}" aria-label="${esc(`${label(x)}: ${fmtVal(x.value, d.unit)}${bad}`)}"`);
  }).join("")}</div>`;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  qsa("[data-ts]", box).forEach((x) => { const old = was.get(x.dataset.ts); if (old && old !== x.style.left) x.animate([{ left: old }, { left: x.style.left }], { duration: 700, easing: "ease-out" }); });
}

// tileShare draws the parts of the sum: the largest entries and the rest as "Weitere".
function tileShare(box, t, d, items, cls, label, W, H) {
  const pos = items.map((x, i) => ({ i, v: Math.max(0, x.value), l: label(x), c: cls[i], x })).sort((a, b) => b.v - a.v);
  const colored = pos.filter((p) => p.c !== "mo-qx"), gray = pos.filter((p) => p.c === "mo-qx");
  const rest = gray.reduce((a, p) => a + p.v, 0) + Math.max(0, d.rest || 0), more = gray.length + Math.max(0, d.total - items.length);
  const parts = more ? [...colored, { i: -1, v: rest, l: plural(more, "weiterer", "weitere"), c: "mo-qx" }] : colored;
  const sum = parts.reduce((a, p) => a + p.v, 0), side = W >= 400, size = Math.round(Math.max(60, side ? Math.min(H - 6, W * 0.46, 320) : Math.min(H * 0.56, W - 20)));
  const ri = t.kind === "donut" ? 31 : 0;
  if (!side && !box.closest(".mo-board.free")) box.style.height = "auto"; // the names stand below the pie, all of them
  let a = 0;
  const slices = parts.map((p) => { const f = sum ? p.v / sum : 0, s = f > 0.0005 ? `<path class="mo-tv-slice ${p.c}" d="${ringPath(a, a + f, 48, ri)}" ${p.i >= 0 ? `data-tip="${p.i}"` : ""}/>` : ""; a += f; return s; }).join("");
  const total = fmtVal(sum, d.unit);
  box.innerHTML = `<div class="mo-tv-share${side ? "" : " stack"}"><svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc("Summe " + total)}">${sum ? slices : `<path class="mo-tv-rest" d="${ringPath(0, 1, 48, ri)}"/>`}${ri ? `<text x="50" y="49" text-anchor="middle">${esc(total)}</text><text class="sub" x="50" y="59" text-anchor="middle">gesamt</text>` : ""}</svg>
    <div class="mo-tv-leg">${parts.map((p) => { const h = p.x ? tileHref(p.x) : "", c = `<i class="mo-key ${p.c}"></i><span class="mo-tv-l">${esc(p.l)}</span><span class="mo-tv-v">${esc(fmtVal(p.v, d.unit))}</span><span class="mo-tv-p">${sum ? fmtPct((p.v * 100) / sum) : "—"}</span>`; return h ? `<a href="${esc(h)}" data-go data-tip="${p.i}">${c}</a>` : `<div>${c}</div>`; }).join("")}${ri ? "" : `<div class="mo-tv-sum"><i></i><span class="mo-tv-l">Gesamt</span><span class="mo-tv-v">${esc(total)}</span><span class="mo-tv-p"></span></div>`}</div></div>`;
}

function tileLine(box, d, items, cls, label, H) {
  const list = items.map((x, i) => ({ name: "", points: x.points, cls: cls[i], label: label(x), x }));
  const avg = (s) => { const v = s.points.map((p) => p[1]).filter(isNum); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const leg = legendHTML(list.map((s) => ({ cls: s.cls, html: `${esc(s.label)} <b>${esc(fmtVal(s.x.value, d.unit))}</b> <span class="pk-muted" data-pk-tip="Durchschnitt im gezeigten Zeitraum">Ø ${esc(fmtVal(avg(s), d.unit))}</span>` })));
  box.innerHTML = `<div class="pk-chart pk-chart--lines">${leg}<div class="mo-chartbox" tabindex="0" role="img" aria-label="${esc("Verlauf: " + list.map((s) => `${s.label} ${fmtVal(s.x.value, d.unit)}`).join(", "))}"></div></div>`;
  drawChart(qs(".mo-chartbox", box), list, d.unit, d.from, d.to, d.step, undefined, null, { h: Math.max(110, H - qs(".pk-legend", box).offsetHeight - 18) });
}

// bindTileTip shows the details of the entry under the mouse.
function bindTileTip(box, items, d, label) {
  const host = box.parentElement;
  let tip = qs(":scope > .mo-chart__tip", host);
  if (!tip) { tip = document.createElement("div"); tip.className = "mo-chart__tip"; host.appendChild(tip); }
  tip.hidden = true;
  box.onpointermove = (e) => {
    const m = e.pointerType === "touch" ? null : e.target.closest("[data-tip]"), x = m && items[+m.dataset.tip];
    if (!x) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(x.instance ? `${x.device} · ${x.name || x.instance}` : label(x))}</b><div class="mo-chart__row"><span>${x.state === "warn" || x.state === "crit" ? STATES[x.state][0] : "Wert"}</span><b>${esc(fmtVal(x.value, d.unit))}</b></div><small>${x.count > 1 ? `aus ${x.count} Werten · ` : ""}${esc(fmtTime(x.ts))}</small>${isNum(x.warn) || isNum(x.crit) ? `<small>${[[x.warn, "Gelb"], [x.crit, "Rot"]].filter(([v]) => isNum(v)).map(([v, l]) => `${l} ${x.below ? "bis" : "ab"} ${esc(fmtVal(v, d.unit))}`).join(", ")}</small>` : ""}`;
    tip.hidden = false;
    const r = host.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, px + 14 + w > r.width ? px - 14 - w : px + 14) + "px";
    tip.style.top = Math.max(4, Math.min(py + 12, r.height - h - 4)) + "px";
  };
  box.onpointerleave = () => { tip.hidden = true; };
}

const tileNote = (d) => (!d ? "" : d.capped ? "Zu viele Werte: nicht alle sind eingerechnet. Wähle weniger Geräte." : "");
function tilePreviewURL(t) { return "/api/dashboards/preview?tile=" + enc(JSON.stringify(t)); }

// SERVER_TILES is the template "Hardware-Server".
const SERVER_TILES = [
  { title: "CPU-Auslastung", kind: "column", metric: "cpu.usage", group: "device", sort: "name" },
  { title: "Arbeitsspeicher", kind: "bar", metric: "mem.usage", group: "device" },
  { title: "Vollste Festplatten", kind: "donut", metric: "disk.usage", limit: 8 },
  { title: "Belegter Speicher je Server", kind: "pie", metric: "disk.used", group: "device", agg: "sum" },
  { title: "Speicherbereiche", kind: "bar", metric: "storage.usage" },
  { title: "Temperaturen", kind: "gauge", metric: "temp", limit: 6, warn: 70, crit: 85 },
  { title: "CPU-Verlauf", kind: "line", metric: "cpu.usage", group: "device", limit: 8 },
];

// PVE_TILES are the templates for Proxmox. They start with the whole cluster, or with each server, then
// show the nodes, storage, guests, disks and backups. own: agents on the nodes would show them twice.
const PVE_TILES = (cluster) => {
  const G = [6, 12], M = [12, 14], S = [6, 8];
  const whole = cluster ? (agg) => ({ group: "all", agg }) : () => ({ group: "device", agg: "max" });
  return [
    { title: cluster ? "CPU im Cluster (Durchschnitt)" : "CPU", kind: "gauge", metric: "cpu.usage", ...whole("avg"), at: G },
    { title: cluster ? "Arbeitsspeicher im Cluster (Durchschnitt)" : "Arbeitsspeicher", kind: "gauge", metric: "mem.usage", ...whole("avg"), at: G },
    { title: "Vollster Speicher", kind: "gauge", metric: "storage.usage", ...whole("max"), at: G },
    { title: cluster ? "Höchste IO-Wartezeit" : "IO-Wartezeit", kind: "gauge", metric: "cpu.iowait", ...whole("max"), min: 0, max: 50, at: G },
    ...(cluster ? [
      { title: "CPU je Knoten", kind: "column", metric: "cpu.usage", sort: "name", at: M },
      { title: "Arbeitsspeicher je Knoten", kind: "bar", metric: "mem.usage", sort: "name", at: M },
    ] : []),
    { title: "CPU-Verlauf", kind: "line", metric: "cpu.usage", limit: 8, at: M },
    { title: "Arbeitsspeicher-Verlauf", kind: "line", metric: "mem.usage", limit: 8, at: M },
    { title: "Speicherbereiche", kind: "bar", metric: "storage.usage", limit: 8, at: M },
    { title: "ZFS-Pools", kind: "donut", metric: "zfs.usage", limit: 8, at: M },
    { title: "CPU der VMs und Container", kind: "bar", metric: "guest.cpu", stat: "avg", range: "15m", limit: 8, at: M },
    { title: "Arbeitsspeicher der VMs und Container", kind: "bar", metric: "guest.mem", limit: 8, at: M },
    { title: "Vollste Container (Root-Platte)", kind: "bar", metric: "guest.disk", limit: 8, at: M },
    { title: "Netzwerk der VMs und Container (Empfang)", kind: "line", metric: "guest.netin", limit: 5, at: M },
    { title: "Schreiblast der VMs und Container", kind: "line", metric: "guest.diskwrite", limit: 5, at: M },
    { title: "Plattentemperaturen", kind: "gauge", metric: "disk.temp", limit: 6, min: 0, max: 100, at: M },
    { title: "Verschleiß der Platten", kind: "bar", metric: "disk.wearout", limit: 8, at: M },
    { title: "Älteste Sicherungen", kind: "bar", metric: "backup.age", limit: 8, at: M },
    ...(cluster ? [{ title: "Letzte Replikation", kind: "bar", metric: "repl.age", limit: 8, at: M }] : []),
    { title: "Älteste Snapshots", kind: "bar", metric: "snapshot.age", limit: 8, at: M },
    { title: "Offene Updates", kind: "number", metric: "updates.pending", ...whole("sum"), at: S },
    { title: "Davon Sicherheitsupdates", kind: "number", metric: "updates.security", ...whole("sum"), at: S },
  ].map((t) => ({ ...t, own: true }));
};

// templateTiles keeps the tiles of a template that have something to show for the devices and places them.
async function templateTiles(list, targets) {
  const all = list.map(({ at, ...t }) => ({ t: { ...t, ...targets }, at: at || tileSize(t.kind) }));
  const has = await Promise.all(all.map(({ t }) => isInfo(t) || GET(tilePreviewURL(t)).then((d) => d.items.length > 0)));
  const taken = [];
  const tiles = (has.some(Boolean) ? all.filter((_, i) => has[i]) : all).map(({ t, at }) => { const p = freeSpot(taken, ...at); taken.push(p); return { ...t, ...p }; });
  // where a tile is missing, the others of its row share the room
  for (const y of new Set(tiles.map((t) => t.y))) {
    const row = tiles.filter((t) => t.y === y).sort(byPlace), w = GRID / row.length, last = row[row.length - 1];
    if (last.x + last.w >= GRID || !Number.isInteger(w) || row.some((t) => t.h !== last.h)) continue;
    const even = row.map((t, i) => ({ x: i * w, y, w, h: t.h }));
    if (!tiles.some((o) => !row.includes(o) && even.some((t) => overlap(o, t)))) row.forEach((t, i) => Object.assign(t, even[i]));
  }
  return tiles;
}

// OVERVIEW_TILES is the template "Übersicht": the built-in overview as tiles.
const OVERVIEW_TILES = ["status", "outlook", "problems", "events"].map((kind) => ({ kind, show: newShow(kind), limit: 100 }));

const BOARD_TEMPLATES = [
  ["overview", "Übersicht", "Wie die Übersichtsseite: Zustand, Hinweise, offene Probleme und die letzten Ereignisse."],
  ["cluster", "Proxmox-Cluster", "Der ganze Cluster und jeder Knoten, Speicher, VMs und Container, Platten, Sicherungen und Replikation."],
  ["pve", "Proxmox-Server", "Ein einzelner Proxmox-Server (Standalone): Auslastung, Speicher, VMs und Container, Platten und Sicherungen."],
  ["server", "Hardware-Server", "CPU, Arbeitsspeicher, Festplatten, Temperaturen und Verlauf."],
  ["empty", "Leer", "Alle Kacheln selbst zusammenstellen."],
];
async function newBoardDialog(devices, groups, done) {
  const pve = devices.filter((d) => d.type === "proxmox" && d.enabled !== false), nodes = {};
  if (pve.length) {
    try {
      const d = await GET(tilePreviewURL({ metric: "cpu.usage", devices: pve.map((x) => x.id), own: true, limit: 50 }));
      d.items.forEach((x) => { nodes[x.device_id] = (nodes[x.device_id] || 0) + 1; });
    } catch (e) { /* only the description of the servers is missing */ }
  }
  const isCluster = (d) => nodes[d.id] > 1, fits = (k) => pve.filter((d) => (k === "cluster" ? isCluster(d) : nodes[d.id] === 1));
  const first = fits("cluster").length ? "cluster" : pve.length ? "pve" : "server", label = (k) => BOARD_TEMPLATES.find((x) => x[0] === k)[1];
  const pveList = pve.map((d) => ({ id: d.id, name: d.name, group: !nodes[d.id] ? "zurzeit keine Werte" : isCluster(d) ? `Cluster · ${nodes[d.id]} Knoten` : "Einzelner Server" }));
  const part = (dl, n) => qs(`[data-field="${n}"]`, dl), chosen = (dl) => qs('[name="template"]:checked', dl).value, isPve = (k) => k === "cluster" || k === "pve";
  const autoName = (dl) => {
    const k = chosen(dl), ids = isPve(k) ? pickedTargets(part(dl, "pve")).devices : [];
    return ids.length === 1 ? pve.find((d) => d.id === ids[0]).name : k === "empty" ? "Mein Dashboard" : label(k);
  };
  let touched = false;
  const sync = (dl) => {
    const k = chosen(dl), fit = fits(k);
    part(dl, "targets").hidden = k !== "server" && k !== "overview";
    if (pve.length) {
      part(dl, "pve").hidden = !isPve(k);
      // the only server it can be is already chosen
      if (isPve(k) && !touched) qsa("[data-t]", part(dl, "pve")).forEach((x) => { x.checked = fit.length === 1 && x.dataset.t === "d:" + fit[0].id; x.dispatchEvent(new Event("change")); });
    }
    qs('[name="name"]', dl).placeholder = autoName(dl);
  };
  formDialog({
    title: "Neues Dashboard", cls: "wide", button: "Anlegen",
    fields: [
      { name: "template", label: "Vorlage", type: "radio", value: first, options: BOARD_TEMPLATES.filter(([k]) => pve.length || !isPve(k)), hint: "Alles lässt sich danach ändern: Kacheln verschieben, anpassen, entfernen oder ergänzen." },
      ...(pve.length ? [{ type: "html", name: "pve", wide: true, html: targetPicker(pveList, [], new Set(), "Welcher Proxmox?", { hint: "Mehrere sind möglich." }) }] : []),
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, new Set(), "Welche Geräte?", { optional: true, hint: "Ohne Auswahl gilt das Dashboard für alle Geräte." }) },
      { name: "name", label: "Name", wide: true },
    ],
    onMount: (dl) => {
      bindTargetPicker(part(dl, "targets"));
      if (pve.length) {
        bindTargetPicker(part(dl, "pve"));
        part(dl, "pve").addEventListener("change", (e) => { if (e.isTrusted) touched = true; qs('[name="name"]', dl).placeholder = autoName(dl); });
      }
      qsa('[name="template"]', dl).forEach((r) => r.onchange = () => sync(dl));
      sync(dl);
    },
    submit: async (v, dl) => {
      const k = v.template, targets = k === "empty" ? null : pickedTargets(part(dl, isPve(k) ? "pve" : "targets"));
      if (isPve(k) && !targets.devices.length) throw Object.assign(new Error("Server wählen."), { fields: { pve: "Mindestens einen Proxmox-Server oder Cluster auswählen." } });
      const tiles = k === "empty" ? [] : await templateTiles(k === "overview" ? OVERVIEW_TILES : k === "server" ? SERVER_TILES : PVE_TILES(k === "cluster"), targets);
      done(await POST("/api/dashboards", { name: v.name.trim() || autoName(dl), tiles }));
    },
  });
}

// tileDialog creates (t = null) or edits a tile, with a live preview. submit(tile) stores it.
function tileDialog(t, metrics, devices, groups, submit) {
  const isNew = !t;
  const metric0 = (metrics.find((m) => m.name === "cpu.usage") || metrics[0] || { name: "cpu.usage" }).name;
  if (t && !isChart(t)) t = { id: t.id, title: t.title, kind: t.kind, x: t.x, y: t.y, w: t.w, h: t.h, text: t.text, size: t.size || "m", align: t.align || "left", show: t.show || [], ...(isInfo(t) ? { devices: t.devices, folders: t.folders } : {}), ...(isList(t) ? { limit: t.limit } : {}), ...(isMap(t) ? { flow: t.flow, guests: t.guests } : {}) }; // the rest starts with the defaults
  t = { title: "", kind: "bar", metric: metric0, devices: [], folders: [], exclude: [], group: "series", agg: "max", stat: "last", range: "24h", sort: "value", limit: 8, color: "state", w: 12, h: 16, min: null, max: null, warn: null, crit: null, text: "", size: "m", align: "left", flow: "down", guests: "map", ...t };
  const showOf = (kind) => (kind === t.kind && t.show) || newShow(kind);
  let exclude = new Set(t.exclude), data = null, seq = 0, timer = null, offered = hasScale(t);
  const unitOf = (n) => (metrics.find((m) => m.name === n) || { unit: metricUnitOf(n) }).unit;
  const opts = metrics.slice().sort((a, b) => metricLabel(a.name).localeCompare(metricLabel(b.name), "de"));
  if (!opts.some((m) => m.name === t.metric)) opts.unshift({ name: t.metric, series: 0, devices: 0 });
  const read = (dl) => {
    const v = formValues(qs("form", dl)), num = (n) => { const x = qs(`[name="${n}"]`, dl).value; return x === "" ? null : Number(x); };
    return { ...t, min: num("min"), max: num("max"), warn: num("warn"), crit: num("crit"), title: v.title, kind: v.kind, metric: v.metric, group: v.group, agg: v.agg, stat: v.stat, range: v.range, sort: v.sort, limit: v.limit, color: v.color, own: !v.attached, text: v.text, size: v.size, align: v.align, flow: v.flow, guests: v.guests, show: (TILE_SHOW[v.kind] || []).map(([k]) => k).filter((k) => v[`show_${v.kind}_${k}`]), ...pickedTargets(dl), exclude: [...exclude] };
  };
  const drawPreview = (dl) => {
    const c = read(dl), box = qs("[data-pv-body]", dl);
    qs("[data-pv-title]", dl).textContent = tileTitle(c);
    qs("[data-pv-sub]", dl).textContent = tileSub(c, data);
    qs(".mo-tile__head", dl).hidden = !hasHead(c);
    if (data || !(isChart(c) || isInfo(c))) drawTile(box, c, data);
    if (!isChart(c)) { qs("[data-pv-note]", dl).textContent = ""; return; }
    qs("[data-pv-note]", dl).textContent = data ? tileNote(data) || (data.total > c.limit ? `${c.limit} von ${data.total} Einträgen` : "") : "";
  };
  const drawEntries = (dl) => {
    const box = qs("[data-entries]", dl), items = data.items, one = oneDevice(items);
    qs("[data-ent]", dl).hidden = items.length < 2 && !exclude.size;
    box.innerHTML = items.slice().sort((a, b) => tileLabel(a, one).localeCompare(tileLabel(b, one), "de", { numeric: true })).map((x) => `<label class="pk-check"><input type="checkbox" data-ek="${esc(x.key)}" ${x.off ? "" : "checked"}><span>${esc(tileLabel(x, one))} <span class="pk-muted pk-small">${esc(fmtVal(x.value, data.unit))}</span></span></label>`).join("");
    qsa("[data-ek]", box).forEach((b) => b.onchange = () => { if (b.checked) exclude.delete(b.dataset.ek); else exclude.add(b.dataset.ek); load(dl); });
  };
  const load = async (dl) => {
    const my = ++seq, c = read(dl);
    if (!isChart(c) && !isInfo(c)) { data = null; showErrors(dl, null); drawPreview(dl); return; }
    if (data && !!data.info !== isInfo(c)) data = null; // of another kind
    try {
      const d = await GET(tilePreviewURL(c));
      if (my !== seq || !dl.open) return;
      if (isInfo(c)) { data = { ...d, info: true }; showErrors(dl, null); drawPreview(dl); return; }
      const lim = d.items.find((x) => isNum(x.warn) || isNum(x.crit));
      if (hasScale(c) && !offered) {
        offered = true; // temperatures have no threshold of their own by default: suggest limits to start with
        if (!lim && d.unit === "°C") { qs('[name="warn"]', dl).value = 70; qs('[name="crit"]', dl).value = 85; load(dl); return; }
      }
      const own = isNum(c.warn) || isNum(c.crit);
      for (const n of ["warn", "crit"]) qs(`[name="${n}"]`, dl).placeholder = !own && lim && isNum(lim[n]) ? `Schwellwert: ${fmtVal(lim[n], d.unit)}` : "keine";
      data = d; showErrors(dl, null); drawPreview(dl); drawEntries(dl);
    } catch (err) { if (my === seq && dl.open) showErrors(dl, err); }
  };
  // sync shows only the fields that matter for the choice
  const sync = (dl) => {
    const c = read(dl), share = isShare(c, unitOf(c.metric)), show = (n, on) => { qs(`[data-field="${n}"]`, dl).hidden = !on; };
    const chart = isChart(c), info = isInfo(c);
    for (const n of ["metric", "attached", "group", "sort", "exclude"]) show(n, chart);
    for (const n of ["flow", "guests"]) show(n, isMap(c));
    show("targets", chart || (info && !isMap(c))); show("limit", chart || isList(c));
    for (const n of ["text", "align"]) show(n, c.kind === "text");
    show("size", c.kind === "text" || isList(c));
    show("show", !!TILE_SHOW[c.kind]);
    qsa("[data-show]", dl).forEach((x) => { x.hidden = x.dataset.show !== c.kind; });
    qs('[name="title"]', dl).placeholder = chart ? "Leer = Name des Messwerts" : isList(c) || isMap(c) ? `Leer = „${INFO_TILES[c.kind][0]}“` : "Leer = ohne Überschrift";
    show("agg", chart && c.group !== "series");
    show("stat", chart && c.kind !== "line");
    show("range", chart && (c.kind === "line" || c.stat !== "last"));
    show("color", chart && c.kind !== "line" && !share);
    const u = unitOf(c.metric);
    for (const n of ["min", "max", "warn", "crit"]) {
      show(n, hasScale(c));
      qs(`label[for="f-${n}"]`, dl).textContent = { min: "Skala von", max: "Skala bis", warn: "Gelb ab", crit: "Rot ab" }[n] + (u ? ` (${u})` : "");
    }
    const lim = qs('[name="limit"]', dl), top = c.kind === "line" ? 8 : isList(c) ? 100 : 50;
    lim.max = top;
    if (+lim.value > top) lim.value = top;
    qs("[data-kind-hint]", dl).textContent = info ? INFO_TILES[c.kind][1] : c.kind === "text" ? "Freier Text, zum Beispiel eine Überschrift, ein Hinweis oder eine Telefonnummer. Internetadressen werden zu Links." : c.kind === "clock" ? "Die Uhrzeit dieses Geräts. Auf Wunsch steht darunter, ob das Dashboard aktuelle Werte zeigt." : c.kind === "line" ? "Eine Linie je Eintrag, höchstens 8." : c.kind === "scale" ? "Ein Balken je Eintrag mit grünem, gelbem und rotem Bereich, der Strich zeigt den Wert. Die Bereiche folgen den Schwellwerten, oder du legst eigene Grenzen fest. Ist Rot kleiner als Gelb, sind niedrige Werte schlecht (z. B. beim Akku)." : c.kind === "gauge" ? "Ein Tacho je Eintrag. Grün, Gelb und Rot folgen den Schwellwerten des Geräts oder den Grenzen, die du hier einträgst. Ist Rot kleiner als Gelb, sind niedrige Werte schlecht." : !isPie(c) ? "" : share ? "Zeigt, wer welchen Anteil an der Summe hat. Sinnvoll für Mengen wie belegten Speicher oder Datenverkehr." : "Bei Prozentwerten bekommt jeder Eintrag ein eigenes Diagramm: belegt und frei.";
  };
  const sel = (name, label, options, value, hint) => ({ name, label, type: "select", options, value, hint });
  formDialog({
    title: isNew ? "Kachel hinzufügen" : "Kachel bearbeiten", cls: "wide", button: isNew ? "Hinzufügen" : "Speichern",
    fields: [
      { type: "html", name: "kind", wide: true, html: `<span class="pk-label">Darstellung</span><div class="mo-kinds" role="radiogroup" aria-label="Darstellung">${TILE_KINDS.map(([k, l]) => `<label class="mo-kind"><input class="pk-sr" type="radio" name="kind" value="${k}" ${k === t.kind ? "checked" : ""}><svg viewBox="0 0 32 24" aria-hidden="true">${TILE_KIND_ART[k]}</svg><b>${l}</b></label>`).join("")}</div><span class="pk-help" data-kind-hint></span>` },
      { name: "text", label: "Text", type: "textarea", rows: 6, wide: true, value: t.text },
      sel("size", "Schriftgröße", TEXT_SIZES, t.size), sel("align", "Ausrichtung", TEXT_ALIGNS, t.align),
      sel("flow", "Ausrichtung", NM_FLOWS, t.flow), sel("guests", "VMs und Container", NM_AS_MAP, t.guests),
      { type: "html", name: "show", wide: true, html: Object.entries(TILE_SHOW).map(([kind, list]) => `<div data-show="${kind}" hidden><span class="pk-label">${kind === "clock" || kind === "events" ? "Außerdem zeigen" : "Anzeigen"}</span>${list.map(([k, l]) => `<label class="pk-check"><input type="checkbox" name="show_${kind}_${k}" ${showOf(kind).includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`).join("") + '' },
      { type: "html", name: "metric", wide: true, html: `<label class="pk-label" for="f-metric">Messwert</label><select class="pk-input" id="f-metric" name="metric">${opts.map((m) => `<option value="${esc(m.name)}" data-sub="${esc(m.devices ? `${plural(m.devices, "Gerät", "Geräte")} · ${plural(m.series, "Wert", "Werte")}` : "zurzeit keine Werte")}" ${m.name === t.metric ? "selected" : ""}>${esc(metricLabel(m.name))}</option>`).join("")}</select>` },
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, targetSet(t), "Geräte", { optional: true, hint: "Ohne Auswahl gilt die Kachel für alle Geräte. Ein Ordner gilt auch für Geräte, die später hineinkommen." }) },
      { name: "attached", label: "Angehängte Agents einbeziehen", type: "checkbox", value: !t.own, wide: true, hint: "Zum Beispiel den Agent auf einem Proxmox-Knoten. Aus = nur die Werte des gewählten Geräts selbst." },
      sel("group", "Aufteilung", TILE_GROUPS, t.group), sel("agg", "Werte zusammenfassen", TILE_AGGS, t.agg),
      sel("stat", "Wert", TILE_STATS, t.stat), sel("range", "Zeitraum", TILE_RANGES, t.range),
      sel("sort", "Reihenfolge", [["value", "Höchster Wert zuerst"], ["value_asc", "Niedrigster Wert zuerst"], ["name", "Nach Name"]], t.sort),
      { name: "limit", label: "Höchstens anzeigen", type: "number", min: 1, max: 50, value: t.limit },
      { name: "title", label: "Titel", value: t.title, placeholder: "Leer = Name des Messwerts" },
      sel("color", "Farben", TILE_COLORS, t.color),
      ...["warn", "crit", "min", "max"].map((n) => ({ name: n, label: n, type: "number", step: "any", value: t[n] ?? "", placeholder: n === "min" || n === "max" ? "automatisch" : "keine" })),
      { type: "html", name: "exclude", wide: true, html: `<details class="pk-more" data-ent hidden><summary>${icon("chevron-down")}Einzelne Einträge ausblenden</summary><div class="mo-picklist" data-entries></div></details>` },
    ],
    extra: `<div class="mo-tile__pv"><span class="pk-label">Vorschau</span><section class="mo-tile"><div class="mo-tile__head"><div><h2 data-pv-title></h2><div class="pk-muted pk-small" data-pv-sub></div></div></div><div class="mo-tile__body" data-pv-body></div></section><span class="pk-help" data-pv-note></span></div>`,
    onMount: (dl) => {
      bindTargetPicker(dl);
      drawTile(qs("[data-pv-body]", dl), t, null);
      sync(dl); load(dl);
      const changed = (e) => {
        const n = e.target.name;
        if (e.target.dataset.ek !== undefined || e.target.dataset.tfind !== undefined || (!n && e.target.dataset.t === undefined)) return;
        if (["metric", "group"].includes(n) && e.type === "change") exclude = new Set(); // the entries are other ones now
        if (n === "kind" && e.type === "change" && isNew) { const k = qs('[name="kind"]:checked', dl).value, l = qs('[name="limit"]', dl); if (isList({ kind: k })) l.value = 100; else if (+l.value === 100) l.value = 8; }
        sync(dl);
        if (["title", "color", "text", "size", "align", "flow", "guests"].includes(n) || n.startsWith("show_clock_")) { drawPreview(dl); return; }
        clearTimeout(timer);
        timer = setTimeout(() => load(dl), 250);
      };
      const form = qs("form", dl);
      form.addEventListener("change", changed);
      form.addEventListener("input", (e) => { if (["title", "text", "limit", "min", "max", "warn", "crit"].includes(e.target.name)) changed(e); });
      const ro = () => drawPreview(dl), clock = setInterval(() => { const c = read(dl); if (c.kind === "clock") tickClock(qs("[data-pv-body]", dl), c); }, 1000);
      addEventListener("resize", ro);
      dl.addEventListener("close", () => { clearTimeout(timer); clearInterval(clock); removeEventListener("resize", ro); });
    },
    submit: (v, dl) => submit(read(dl)),
  });
}

// tileSection is the frame of a tile, fillTile draws its values (failed: why there are none).
const tileSection = (t, tools = "") => `<section class="pk-panel mo-tile${isInfo(t) && !hasHead(t) ? " bare" : ""}" data-tile="${esc(t.id)}">${hasHead(t) ? `<div class="mo-tile__head${isChart(t) || isList(t) || isMap(t) ? "" : " only"}"><div><h2 data-pk-tip="${esc(tileTitle(t))}">${esc(tileTitle(t))}</h2><div class="pk-muted pk-small" data-t-sub></div></div><span class="mo-yellow" data-t-note hidden>${icon("warn")}</span></div>` : ""}${tools}<div class="mo-tile__body"></div></section>`;
function fillTile(sec, t, d, failed) {
  const box = qs(".mo-tile__body", sec);
  if (isChart(t) || isInfo(t)) {
    const sub = qs("[data-t-sub]", sec), note = qs("[data-t-note]", sec);
    if (sub) {
      sub.textContent = sub.title = tileSub(t, d);
      note.hidden = !tileNote(d); note.title = tileNote(d);
    }
    if (!d && failed) { box.innerHTML = `<div class="mo-tile__empty">${icon("warn")}<span>${esc(failed)}</span></div>`; return; }
  }
  drawTile(box, t, d);
}

// ---------- dashboards on a TV (/screen#<secret>) ----------
// The page of a screen has no account: the secret behind the # opens only its dashboards
// (internal/api/screens.go). It runs for months without anybody touching it, so it keeps trying
// when the server is away, shows how old its values are and reloads itself after an update.
let screenOn = false;
function screenPage() {
  if (screenOn) return;
  screenOn = true;
  addEventListener("hashchange", () => location.reload());
  const token = location.hash.slice(1).trim(), root = document.documentElement;
  const EVERY = 60000, STALE = 150000; // as on the page of the dashboards
  let cfg = null, at = 0, ok = 0, locked = "", failed = "", turn = 0, values = new Map(), shown = "";
  const PAGE = 10000; // a page of a long list
  let since = Date.now(), page = 0;
  screenPage.no = () => Math.floor((Date.now() - since) / PAGE);
  let pose = "", roll = null, due = Infinity; // what stands on the screen and how, its scrolling, when the next dashboard comes
  document.body.classList.add("screen");
  app.className = "mo-screen";
  app.innerHTML = `<header class="mo-scr-bar"><img src="/ui/logos/monitoring.svg" alt=""><b data-s-inst></b><span data-s-name></span><span class="mo-scr-dots" data-s-dots></span><span class="mo-scr-next" data-s-next></span>
    <span class="mo-scr-state" data-s-state></span><time data-s-time></time></header><main class="mo-scr-view" data-s-view><div class="mo-scr-msg"><span class="pk-spinner"></span></div></main>`;
  const put = (sel, html) => { const n = qs(sel, app); if (n.innerHTML !== html) n.innerHTML = html; };
  const get = async (path) => {
    let res;
    try { res = await fetch(path, { headers: { Authorization: "Bearer " + token }, credentials: "omit", cache: "no-store" }); } catch (e) { throw new Error("Server nicht erreichbar."); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { status: res.status });
    return data;
  };
  const message = (title, text) => { shown = ""; put("[data-s-view]", `<div class="mo-scr-msg">${icon("desktop")}<b>${esc(title)}</b><p>${esc(text)}</p></div>`); };

  // count shows how long it takes until the next dashboard comes: as a time, and as the bar of this one, which runs empty
  // (it takes a second to get to its length)
  const count = (now) => {
    const on = qs("[data-s-dots] .on b", app), left = Math.max(0, due - now), s = Math.ceil(left / 1000);
    if (!on) { put("[data-s-next]", ""); return; }
    if (due === Infinity) return; // it is just being read
    put("[data-s-next]", `<span>Wechsel in</span> <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</b>`);
    on.style.transform = `scaleX(${(Math.max(0, left - 1000) / Math.max(1, due - since)).toFixed(3)})`;
  };
  const bar = () => {
    const now = Date.now(), b = cfg && cfg.boards[at], stale = ok && (now - ok > STALE);
    put("[data-s-inst]", esc(cfg ? cfg.instance || "PK95 Monitoring" : "PK95 Monitoring"));
    put("[data-s-name]", b ? esc(b.name) : "");
    put("[data-s-dots]", cfg && cfg.boards.length > 1 ? cfg.boards.map((_, i) => (i === at ? '<i class="on"><b></b></i>' : "<i></i>")).join("") : "");
    count(now);
    const n = (v, one, many, tone) => (v ? pill(`${v} ${v === 1 ? one : many}`, tone, true) : "");
    put("[data-s-state]", locked || !cfg ? "" : stale ? pill(`Nicht live · Stand ${CLOCK_F.t.format(ok)}`, "red", true)
      : n(cfg.crit, "kritischer Alarm", "kritische Alarme", "red") + n(cfg.warn, "Warnung", "Warnungen", "yellow") || pill("Keine offenen Alarme", "green", true));
    put("[data-s-time]", esc(CLOCK_F.t.format(now)));
    if (b) b.tiles.forEach((t) => { const s = t.kind === "clock" && qs(`[data-tile="${CSS.escape(t.id)}"]`, app); if (s && qs(".mo-tv-clock", s)) tickClock(s, t); });
  };
  // arrange starts what stands on the screen anew when it changed: scrolls by dist px (0 = it
  // fits) and says when the next dashboard comes, never in the middle of a pass.
  const arrange = (now, dist) => {
    if (pose === now) return;
    pose = now; since = Date.now(); page = 0;
    if (roll) { roll.cancel(); roll = null; }
    let stay = (cfg ? cfg.seconds : 30) * 1000;
    if (dist > 0) {
      const HOLD = 6000, BACK = 1500, down = (dist / qs("[data-s-view]", app).clientHeight) * 25000, all = HOLD + down + HOLD + BACK;
      const top = { transform: "translateY(0)" }, end = { transform: `translateY(${-dist}px)` };
      roll = qs(".mo-scr-roll", app).animate([top, { ...top, offset: HOLD / all }, { ...end, offset: (HOLD + down) / all }, { ...end, offset: (all - BACK) / all, easing: "ease-in-out" }, top], { duration: all, iterations: Infinity });
      stay = Math.max(1, Math.ceil(stay / all)) * all - BACK;
    }
    due = Date.now() + stay;
  };
  // draw fits the whole dashboard on the screen: it is laid out in its usual size on a page just
  // wide enough for the shape of the screen, which is then enlarged or reduced. A long one would
  // become too small to read (page wider than 2200 px): it keeps a readable size and scrolls. One
  // with a network map from left to right gets smaller before it scrolls (3000 px), and then the map
  // still fits on the screen as a whole. A map alone fills the screen, however large its tile is; only
  // one from top to bottom scrolls when it would become too small to read.
  const draw = () => {
    bar();
    const none = cfg && cfg.boards[at];
    if (!none || !none.tiles.length) arrange("msg:" + (none ? none.id : ""), 0);
    if (locked) return message(locked, "Ein Administrator bekommt unter Dashboards → Fernseher einen neuen Link.");
    if (!cfg) return failed ? message("Noch keine Verbindung", failed + " Es wird weiter versucht.") : undefined;
    const b = cfg.boards[at], view = qs("[data-s-view]", app);
    if (!b) return message("Kein Dashboard ausgewählt", "Ein Administrator wählt sie unter Dashboards → Fernseher aus.");
    if (!b.tiles.length) return message(b.name, "Dieses Dashboard hat noch keine Kacheln.");
    const key = b.id + ":" + b.rev, maps = b.tiles.filter((t) => isMap(t) && t.flow === "right"), alone = b.tiles.length === 1 && isMap(b.tiles[0]);
    if (shown !== key) {
      view.innerHTML = `<div class="mo-scr-roll"><div class="mo-board free">${b.tiles.map((t) => tileSection(t)).join("")}</div></div>`;
      b.tiles.forEach((t, i) => { qsa(".mo-tile", view)[i].style.gridArea = `${t.y + 1} / ${t.x + 1} / span ${t.h} / span ${t.w}`; });
      if (alone) { qs(".mo-board", view).style.gridTemplateRows = "minmax(0, 1fr)"; qs(".mo-tile", view).style.gridArea = "1 / 1 / 2 / -1"; }
      shown = key;
    }
    const grid = qs(".mo-board", view), high = (alone ? TILE_SIZE.map[1] : Math.max(...b.tiles.map((t) => t.y + t.h))) * GRID_ROW;
    const W = view.clientWidth, H = view.clientHeight, fit = Math.min(H / high, W / 960);
    const scale = alone || W / fit <= (maps.length ? 3000 : 2200) ? fit : Math.min(W / 1700, ...maps.map((t) => H / (t.h * GRID_ROW)));
    grid.style.width = W / scale + "px";
    grid.style.height = alone ? H / scale + "px" : "";
    grid.style.transform = `scale(${scale})`;
    let dist = scale > fit ? Math.round(high * scale - H) : 0;
    const m = alone && !maps.length && ((values.get(b.id) || {})[b.tiles[0].id] || {}).map;
    if (m && m.nodes.length) {
      const box = qs(".mo-tile__body", grid), px = Math.max(W, H) / scale;
      const more = netMapMore(mapTileTree(b.tiles[0], m), box.clientWidth - 4, box.clientHeight - 4, px / 2200, px / 1700);
      grid.style.height = H / scale + more + "px";
      dist = Math.round(more * scale);
    }
    arrange([key, scale, dist, cfg.seconds].join(":"), dist);
    fill();
    const pages = Math.max(0, ...qsa("[data-pages]", view).map((x) => +x.dataset.pages));
    due = Math.max(due, since + pages * PAGE); // long lists are shown to their end
    count(Date.now());
  };
  const fill = (only) => {
    const b = cfg.boards[at], d = values.get(b.id) || {}, secs = qsa("[data-s-view] .mo-tile", app);
    b.tiles.forEach((t, i) => { if (secs[i] && (!only || qs(only, secs[i]))) fillTile(secs[i], t, d[t.id], failed); });
  };
  // show reads the values of a dashboard and then changes to it
  const show = async (i) => {
    const my = ++turn, b = cfg.boards[i];
    if (b) {
      try { values.set(b.id, (await get("/api/screen/boards/" + enc(b.id))).tiles || {}); ok = Date.now(); failed = ""; boardLive = { at: ok, err: false }; }
      catch (e) { if (e.status === 401) throw e; failed = e.message; boardLive.err = true; }
    }
    if (my !== turn) return;
    at = i; draw();
  };
  // trouble: without access the values disappear, otherwise the last ones stay
  const trouble = (e) => {
    if (e.status === 401) { locked = e.message; cfg = null; values = new Map(); turn++; } else failed = e.message;
    draw();
  };
  const load = async () => {
    try {
      const n = await get("/api/screen");
      if (cfg && n.version !== cfg.version) { location.reload(); return; }
      const cur = cfg && cfg.boards[at], i = cur ? n.boards.findIndex((b) => b.id === cur.id) : 0;
      cfg = n; locked = failed = "";
      root.setAttribute("data-theme", cfg.theme);
      document.title = ["PK95 Monitoring", cfg.name, cfg.instance].filter(Boolean).join(" - ");
      await show(Math.max(0, i));
    } catch (e) { trouble(e); }
  };
  const loop = async () => { await load(); setTimeout(loop, EVERY); };
  const rotate = async () => {
    due = Infinity;
    try { await show((at + 1) % cfg.boards.length); } catch (e) { trouble(e); }
    if (due === Infinity) due = Date.now() + 2000; // load() came in between
  };
  const tick = () => {
    bar();
    if (page !== screenPage.no()) { page = screenPage.no(); if (cfg && shown) fill("[data-pages]"); }
    if (cfg && cfg.boards.length > 1 && Date.now() >= due) rotate();
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  let hide = 0;
  const mouse = () => { document.body.classList.remove("idle"); clearTimeout(hide); hide = setTimeout(() => document.body.classList.add("idle"), 4000); };
  addEventListener("pointermove", mouse);
  let size = 0;
  addEventListener("resize", () => { clearTimeout(size); size = setTimeout(draw, 150); });
  const awake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(() => {}); }; // a tablet or TV browser
  document.addEventListener("visibilitychange", awake);
  mouse(); awake(); tick();
  loop();
}

// The list of the screens (administrators).
PAGES["/screens"] = async (el, token) => {
  if (!can("admin")) return errorView(el, 403, "„Fernseher“ braucht die Rolle „Administrator“.");
  const [sl, bl] = await Promise.all([GET("/api/screens"), GET("/api/dashboards")]);
  if (token !== pageToken) return;
  const boards = (bl.dashboards || []).map((b) => (b.id === HOME ? { ...b, name: "Übersicht (Startseite)" } : b)), nameOf = (id) => { const b = boards.find((x) => x.id === id); return b ? esc(b.name) : '<span class="pk-muted">gelöscht</span>'; };
  const linkDialog = (r, name) => setTimeout(() => {
    const link = (r.base || location.origin) + r.path;
    // Chromium takes the pin only together with a profile folder of its own
    const pin = r.pin ? ` --user-data-dir=$HOME/.config/pk95-tv --ignore-certificate-errors-spki-list=${r.pin}` : "";
    openDialog(dialogHTML({ title: `Link für „${name}“`,
      body: `<p class="pk-muted">Öffne ihn im Browser des Fernsehers. Er wird nur dieses eine Mal angezeigt, später bekommst du nur einen neuen.</p>${codeBlock(link)}
        <details class="pk-more"><summary>${icon("chevron-down")}Raspberry Pi: beim Einschalten im Vollbild starten</summary><div class="pk-stack">
          <p>Raspberry Pi OS mit Desktop und automatischer Anmeldung. Im Terminal des Raspberry Pi einfügen und neu starten:</p>
          ${codeBlock(`mkdir -p ~/.config/labwc\necho "chromium '${link}' --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic${pin} &" >> ~/.config/labwc/autostart\nsudo raspi-config nonint do_blanking 1\nsudo reboot`)}
          ${r.pin ? "<p>Chromium vertraut damit genau dem selbst erzeugten Zertifikat dieses Servers. Bekommt der Server ein neues, erzeuge auch den Befehl neu.</p>" : ""}</div></details>
        ${callout("yellow", "Wie ein Passwort behandeln", "Wer den Link hat, sieht die gewählten Dashboards mit Gerätenamen und Werten, sonst nichts. Ist er in falsche Hände geraten, erzeuge einen neuen.")}`,
      foot: `<a class="pk-btn pk-btn--plain mo-foot-left" href="${esc(link)}" target="_blank" rel="noopener">${icon("eye")} Ansehen</a><button class="pk-btn" type="button" data-pk-close>Fertig</button>` }), "pk-dialog--wide");
  }, 0);
  const edit = (s) => formDialog({
    title: s ? `${s.name} bearbeiten` : "Fernseher einrichten", cls: "", button: s ? "Speichern" : "Weiter",
    fields: [{ name: "name", label: "Name", required: true, wide: true, value: s ? s.name : "", placeholder: "z. B. Büro" },
      { type: "html", name: "boards", wide: true, html: `<span class="pk-label">Dashboards</span><div class="mo-picklist">${boards.map((b) => `<label class="pk-check"><input type="checkbox" data-sb="${esc(b.id)}" ${(s ? s.boards.includes(b.id) : boards.length === 1) ? "checked" : ""}><span>${esc(b.name)}</span></label>`).join("")}</div><span class="pk-help">Mehrere wechseln sich ab.</span>` },
      { name: "seconds", label: "Wechsel nach (Sekunden)", type: "number", min: 10, max: 3600, value: s ? s.seconds : 30 },
      { name: "theme", label: "Erscheinungsbild", type: "select", value: s ? s.theme : "dark", options: [["dark", "Dunkel"], ["light", "Hell"]] }],
    submit: async (v, d) => {
      const body = { name: v.name.trim(), boards: qsa("[data-sb]", d).filter((x) => x.checked).map((x) => x.dataset.sb), seconds: Number(v.seconds) || 0, theme: v.theme };
      const r = s ? await PUT(`/api/screens/${enc(s.id)}`, body) : await POST("/api/screens", body);
      draw(r.screens);
      if (s) toast("Gespeichert – auf dem Fernseher spätestens in einer Minute."); else linkDialog(r, body.name);
    },
  });
  const draw = (list) => {
    if (token !== pageToken) return;
    const add = boards.length ? `<button class="pk-btn" type="button" data-s-add>${icon("plus")} Fernseher einrichten</button>` : "";
    el.innerHTML = pageHead("Fernseher", "Dashboards im Vollbild, ohne Anmeldung: Jeder Fernseher hat seinen eigenen geheimen Link und zeigt nur die gewählten Dashboards.", list.length ? add : "", ["/dashboards", "Dashboards"]) +
      (list.length ? listPanel("", "", tableOf("screens", ["Name", "Dashboards", "Wechsel@800", "Zuletzt gesehen"], list.map((x) => {
        const on = x.last_seen && nowSec() - x.last_seen < 180;
        const ib = (act, ic, l, red) => `<button class="pk-iconbtn${red ? " pk-iconbtn--red" : ""}" type="button" data-s-${act}="${esc(x.id)}" data-pk-tip="${l}" aria-label="${esc(`${x.name}: ${l}`)}">${icon(ic)}</button>`;
        return `<tr><td><b>${esc(x.name)}</b></td>${td("Dashboards", x.boards.map(nameOf).join(", "))}${td("Wechsel", x.boards.length > 1 ? `alle ${int(x.seconds)} s` : DASH, "pk-nowrap pk-col-800", x.seconds)}
          ${td("Zuletzt gesehen", on ? pill("Läuft", "green") : x.last_seen ? esc(fmtAgo(x.last_seen)) : '<span class="pk-muted">noch nie</span>', "pk-nowrap", x.last_seen || 0)}
          <td class="pk-table__act">${ib("edit", "pencil", "Bearbeiten")}${ib("link", "link", "Neuer Link")}${ib("del", "trash", "Löschen", true)}</td></tr>`;
      })))
        : `<div class="pk-panel">${boards.length ? empty("Noch kein Fernseher", "Zeige deine Dashboards dauerhaft im Büro, zum Beispiel mit einem Raspberry Pi am Fernseher.", add, "desktop")
          : empty("Erst ein Dashboard bauen", "Ein Fernseher zeigt deine eigenen Dashboards. Lege zuerst eines an.", `<a class="pk-btn" href="/dashboards" data-go>Zu den Dashboards</a>`, "apps")}</div>`);
    const by = (b, k) => list.find((s) => String(s.id) === b.getAttribute("data-s-" + k));
    const on = (k, fn) => qsa(`[data-s-${k}]`, el).forEach((b) => b.onclick = () => fn(by(b, k), b));
    on("add", () => edit(null));
    on("edit", edit);
    on("link", async (s, b) => {
      if (!await confirmDialog({ title: `Neuer Link für „${s.name}“?`, text: "Der bisherige Link gilt sofort nicht mehr. Auf dem Fernseher musst du den neuen eintragen.", button: "Neuer Link", tone: "" })) return;
      run(b, async () => { const r = await POST(`/api/screens/${enc(s.id)}/link`); draw(r.screens); linkDialog(r, s.name); });
    });
    on("del", async (s, b) => {
      if (await confirmDialog({ title: `„${s.name}“ löschen?`, text: "Der Link gilt sofort nicht mehr, der Fernseher zeigt dann keine Daten mehr. Die Dashboards bleiben." }))
        run(b, async () => draw((await DEL(`/api/screens/${enc(s.id)}`)).screens), "Fernseher gelöscht.");
    });
  };
  draw(sl.screens || []);
};

let boardEdit = ""; // id of the dashboard in edit mode
PAGES["/dashboards"] = (el, token) => boardPage(el, token, false);
// boardPage shows the dashboards, or with home the one that is the overview.
async function boardPage(el, token, home) {
  const intro = "Eigene Übersichten aus Kacheln: Messwerte deiner Geräte als Diagramm, Tacho oder Zahl, offene Probleme, Text und Uhrzeit. Alle Benutzer sehen dieselben Dashboards.";
  const wanted = decodeURIComponent(location.pathname.split("/")[2] || "");
  const [bl, dv] = await Promise.all([GET("/api/dashboards"), GET("/api/devices")]);
  if (token !== pageToken) return;
  const boards = (bl.dashboards || []).filter((x) => (x.id === HOME) === home), devices = (dv.devices || []).slice().sort(byName), groups = devices.map((d) => d.group);
  const open = (b, edit) => { boardEdit = edit ? b.id : ""; go("/dashboards/" + enc(b.id)); };
  const create = () => newBoardDialog(devices, groups, (b) => open(b, !b.tiles.length));
  let b = boards.find((x) => x.id === wanted) || boards.find((x) => x.id === lsGet("pk95mon-board")) || boards[0];
  if (!b && home) return render(); // put back meanwhile
  if (!b) {
    if (wanted) history.replaceState({}, "", "/dashboards");
    el.innerHTML = pageHead("Dashboards", intro) + empty("Noch kein Dashboard", "Baue dir eine Übersicht, zum Beispiel über deine Hardware-Server: CPU, Arbeitsspeicher und Festplatten auf einen Blick.", `<button class="pk-btn" type="button" data-b-new>${icon("plus")} Neues Dashboard</button>`, "apps");
    qs("[data-b-new]", el).onclick = create;
    return;
  }
  if (!home) {
    if (b.id !== wanted) history.replaceState({}, "", "/dashboards/" + enc(b.id));
    lsSet("pk95mon-board", b.id);
  }
  if (boardEdit !== b.id) boardEdit = "";
  const url = `/api/dashboards/${enc(b.id)}`;
  let data = {}, failed = "", metrics = null, dragId = "", chain = Promise.resolve();
  let lay = [], layTimer = 0, watch = null; // lay: the places on the page, ahead of b while they are being saved
  boardLive = { at: 0, err: false };

  const section = (id) => qs(`[data-tile="${CSS.escape(id)}"]`, el);
  const drawOne = (t) => {
    const sec = section(t.id);
    if (!sec) return;
    const at = lay.find((x) => x.id === t.id) || t;
    fillTile(sec, { ...t, h: at.h }, data[t.id], failed);
    bindAck(sec, refresh);
  };
  const drawFrame = () => {
    if (!home || !state.ov || !qs("[data-ov]", el)) return;
    const f = ovFrame(state.ov);
    qs(".pk-pagehead p", el).innerHTML = f.sub;
    qs("[data-ov]", el).innerHTML = f.notice + f.meta;
  };
  const drawTiles = () => b.tiles.forEach(drawOne);
  const refresh = async () => {
    const rev = b.rev;
    // the alerts behind the problems, to acknowledge them
    const ov = (home || b.tiles.some((t) => t.kind === "problems")) && Date.now() - state.ovAt > 5000 ? loadOverview().catch(() => {}) : null;
    try { const [r] = await Promise.all([GET(url + "/data"), ov]); failed = ""; if (rev === b.rev) data = r.tiles || {}; boardLive = { at: Date.now(), err: false }; }
    catch (e) {
      if (home && e.status === 404 && token === pageToken) return render(); // put back by somebody else
      failed = e.message; boardLive.err = true;
    }
    if (token === pageToken && !dragId) { drawTiles(); drawFrame(); }
  };
  // change stores new tiles (or a new name): one request after the other, each based on the last answer
  const change = (fn) => {
    flushLayout();
    const p = chain.then(async () => {
      const nb = await PUT(url, fn({ ...b, tiles: b.tiles.slice() }));
      if (token !== pageToken) return;
      b = nb;
      draw(); drawTiles(); await refresh();
    });
    chain = p.catch(() => {});
    return p;
  };
  // saveLayout stores the places without drawing the page again
  const saveLayout = () => {
    const want = new Map(lay.map((t) => [t.id, t])), moved = (t) => { const n = want.get(t.id); return n && ["x", "y", "w", "h"].some((k) => n[k] !== t[k]); };
    chain = chain.then(async () => {
      if (!b.tiles.some(moved)) return;
      const nb = await PUT(url, { ...b, tiles: b.tiles.map((t) => ({ ...t, ...want.get(t.id) })) });
      if (token === pageToken) b = nb;
    }).catch((e) => { toastErr(e); if (token === pageToken) { draw(); drawTiles(); } });
  };
  function flushLayout() { if (layTimer) { clearTimeout(layTimer); layTimer = 0; saveLayout(); } }
  const quick = (fn, focus) => change(fn).then(() => { const f = focus && qs(focus, el); if (f) f.focus(); }, (e) => { toastErr(e); if (token === pageToken) { draw(); drawTiles(); } });
  const editTile = async (t) => {
    let list = devices;
    try {
      if (!metrics) metrics = (await GET("/api/dashboards/metrics")).metrics || [];
      // the list of devices has no attached ones: offer those the tile already has, or saving would drop them
      const extra = t ? t.devices.filter((id) => !devices.some((d) => d.id === id)) : [];
      const got = await Promise.all(extra.map((id) => GET("/api/devices/" + enc(id)).then((r) => r.device || r, (e) => { if (e.status === 404) return null; throw e; })));
      list = [...devices, ...got.filter((d) => d && d.id)].sort(byName);
    } catch (e) { toastErr(e); return; }
    if (token !== pageToken) return;
    tileDialog(t, metrics, list, groups, async (nt) => {
      const at = (tiles) => (t ? tiles.findIndex((x) => x.id === t.id) : tiles.length);
      let idx = 0;
      const known = new Set(b.tiles.map((x) => x.id));
      try {
        await change((nb) => {
          idx = at(nb.tiles);
          const old = nb.tiles[idx];
          if (!old) { idx = nb.tiles.length; nb.tiles.push({ ...nt, id: "", ...freeSpot(nb.tiles, ...tileSize(nt.kind)) }); return nb; }
          const [mw, mh] = tileMin(nt), w = Math.max(old.w, mw), h = Math.max(old.h, mh);
          nb.tiles[idx] = { ...nt, x: Math.min(old.x, GRID - w), y: old.y, w, h };
          return { ...nb, tiles: withLayout(nb.tiles, settle(nb.tiles, old.id)) };
        });
      }
      catch (err) { throw stripErr(err, `tiles.${idx}`); }
      const added = !t && b.tiles.find((x) => !known.has(x.id));
      if (added && section(added.id)) section(added.id).scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  const withLayout = (tiles, list) => tiles.map((t) => ({ ...t, ...list.find((x) => x.id === t.id) }));
  const tools = (t) => {
    const ib = (act, ic, l, dis, red) => `<button class="pk-iconbtn${red ? " pk-iconbtn--red" : ""}" type="button" data-act="${act}" data-pk-tip="${l}" aria-label="${esc(`${tileTitle(t)}: ${l}`)}" ${dis ? "disabled" : ""}>${icon(ic)}</button>`;
    return `<div class="mo-tile__tools">${ib("move", "move", "Verschieben: ziehen oder Pfeiltasten, mit Umschalt die Größe")}${ib("copy", "copy", "Duplizieren")}${ib("edit", "pencil", "Bearbeiten")}${ib("del", "trash", "Entfernen", false, true)}</div><span class="mo-tile__size" data-size data-pk-tip="Größe ändern"></span>`;
  };
  const draw = () => {
    const edit = boardEdit === b.id;
    const list = boards.map((x) => (x.id === b.id ? b : x));
    if (!home && token === pageToken) drawTitle(b.name);
    el.innerHTML = pageHead(home ? "Übersicht" : "Dashboards", home ? "&nbsp;" : intro, home && !edit ? ovActions(true) : edit
      ? `<button class="pk-btn pk-btn--plain" type="button" data-b-tile>${icon("plus")} Kachel hinzufügen</button><button class="pk-btn" type="button" data-b-edit>${icon("check")} Fertig</button>`
      : `<a class="pk-btn pk-btn--plain mo-need-admin" href="/screens" data-go>${icon("desktop")} Fernseher</a><button class="pk-btn pk-btn--plain" type="button" data-b-edit>${icon("pencil")} Bearbeiten</button><button class="pk-btn" type="button" data-b-new>${icon("plus")} Neues Dashboard</button>`) +
      (home ? "<div data-ov></div>" : `<nav class="pk-tabs" aria-label="Dashboards" role="tablist">${list.map((x) => `<button type="button" role="tab" data-b="${esc(x.id)}" aria-selected="${x.id === b.id}" tabindex="${x.id === b.id ? 0 : -1}">${esc(x.name)}</button>`).join("")}</nav>`) +
      (edit ? `<div class="mo-tools mo-tools--head"><span class="pk-muted" data-b-hint></span><div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-b-gaps>${icon("reduce")} Lücken schließen</button>${home ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-b-del>${icon("refresh")} Standard wiederherstellen</button></div></div>` : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-b-name>${icon("pencil")} Umbenennen</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-b-copy>${icon("copy")} Duplizieren</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-b-del>${icon("trash")} Löschen</button></div>`}` : "") +
      (b.tiles.length ? `<div class="mo-board-wrap"><div class="mo-board${edit ? " edit" : ""}">${b.tiles.slice().sort(byPlace).map((t) => tileSection(t, edit ? tools(t) : "")).join("")}</div></div>`
        : empty(home ? "Die Übersicht ist leer" : "Dieses Dashboard ist leer", "Füge die erste Kachel hinzu: ein Diagramm, einen Text oder die Uhrzeit.", `<button class="pk-btn" type="button" data-b-tile>${icon("plus")} Kachel hinzufügen</button>`, "chart"));
    lay = b.tiles.map(place);
    applyLayout();
    if (watch) watch.disconnect();
    const wrap = qs(".mo-board-wrap", el);
    if (wrap) {
      let w = wrap.clientWidth;
      watch = new ResizeObserver(() => { if (token !== pageToken) { watch.disconnect(); return; } if (Math.abs(wrap.clientWidth - w) < 2) return; w = wrap.clientWidth; applyLayout(); drawTiles(); });
      watch.observe(wrap);
    }
    const on = (s, fn) => qsa(s, el).forEach((x) => x.onclick = () => fn(x));
    on("[data-b-gaps]", () => { lay = closeGaps(lay); applyLayout(); saveLayout(); });
    on("[data-b]", (x) => { if (x.dataset.b !== b.id) go("/dashboards/" + enc(x.dataset.b)); });
    drawFrame();
    on("[data-refresh]", (x) => run(x, () => { state.ovAt = 0; return refresh(); }));
    on("[data-add]", () => addDevice());
    if (!home) qs(".pk-tabs", el).onkeydown = (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], tabs = qsa("[data-b]", el), i = tabs.indexOf(document.activeElement);
      if (d && i >= 0) { e.preventDefault(); tabs[(i + d + tabs.length) % tabs.length].focus(); }
    };
    on("[data-b-new]", create);
    on("[data-b-edit]", async () => { flushLayout(); await chain; if (token !== pageToken) return; boardEdit = edit ? "" : b.id; draw(); drawTiles(); qs("[data-b-edit]", el).focus(); });
    on("[data-b-tile]", () => { boardEdit = b.id; editTile(null); });
    on("[data-b-name]", () => formDialog({ title: "Dashboard umbenennen", cls: "", fields: [{ name: "name", label: "Name", value: b.name, required: true, wide: true }], submit: (v) => change((nb) => ({ ...nb, name: v.name })) }));
    on("[data-b-copy]", (x) => run(x, async () => open(await POST("/api/dashboards", { name: `${b.name} (Kopie)`.slice(0, 80), tiles: b.tiles }), true), "Dashboard dupliziert."));
    on("[data-b-del]", async (x) => {
      if (home) {
        if (await confirmDialog({ title: "Standard wiederherstellen?", text: "Die Übersicht sieht dann für alle Benutzer wieder aus wie am Anfang. Deine Anordnung geht verloren.", button: "Wiederherstellen" }))
          run(x, async () => { await DEL(url); await render(); }, "Die Übersicht ist wieder im Standard.");
        return;
      }
      if (!await confirmDialog({ title: "Dashboard löschen?", text: `„${esc(b.name)}“ wird für alle Benutzer gelöscht. Messwerte und Geräte bleiben erhalten.` })) return;
      run(x, async () => { await DEL(url); go("/dashboards"); }, "Dashboard gelöscht.");
    });
    if (edit) bindEdit();
  };
  // applyLayout puts the tiles where lay says; on a narrow page they follow each other
  const isFree = () => { const g = qs(".mo-board", el); return !!g && g.classList.contains("free"); };
  const applyLayout = () => {
    const g = qs(".mo-board", el);
    if (!g) return;
    g.classList.toggle("free", g.clientWidth >= GRID_MIN);
    lay.forEach((t) => { const s = section(t.id); if (s) { s.style.gridArea = `${t.y + 1} / ${t.x + 1} / span ${t.h} / span ${t.w}`; s.style.order = t.y * GRID + t.x; } });
    const hint = qs("[data-b-hint]", el);
    if (hint) hint.textContent = isFree() ? `Kacheln mit der Maus verschieben, an der Ecke unten rechts größer oder kleiner ziehen. Änderungen werden sofort${home ? " für alle Benutzer" : ""} gespeichert.` : "Zum Verschieben und Ändern der Größe ist das Fenster zu schmal. Andere Änderungen werden sofort gespeichert.";
    const gaps = qs("[data-b-gaps]", el);
    if (gaps) gaps.hidden = !isFree();
  };
  // moveTile gives a tile a new place or size, starting from the layout list
  const moveTile = (list, n) => {
    const t = b.tiles.find((x) => x.id === n.id), o = list.find((x) => x.id === n.id), [mw, mh] = tileMin(t), lim = (v, a, z) => Math.max(a, Math.min(z, v));
    const x = lim(n.x, 0, GRID - o.w), w = lim(n.w, Math.min(mw, o.w), GRID - x), h = lim(n.h, Math.min(mh, o.h), 60), at = { id: n.id, x, y: Math.max(0, n.y), w, h };
    const old = lay.find((x) => x.id === n.id);
    if (["x", "y", "w", "h"].every((k) => old[k] === at[k])) return;
    lay = settle(list.map((x) => (x.id === n.id ? at : x)), n.id);
    applyLayout();
    if (old.w !== w || old.h !== h) drawOne(t);
  };
  const bindEdit = () => {
    const grid = qs(".mo-board", el);
    if (!grid) return;
    grid.onclick = async (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const id = btn.closest("[data-tile]").dataset.tile, act = btn.dataset.act, t = b.tiles.find((x) => x.id === id);
      if (act === "move") return;
      if (act === "edit") { editTile(t); return; }
      if (act === "del" && !await confirmDialog({ title: "Kachel entfernen?", text: `„${esc(tileTitle(t))}“ wird aus diesem Dashboard entfernt.`, button: "Entfernen" })) return;
      quick((nb) => {
        const i = nb.tiles.findIndex((x) => x.id === id), o = nb.tiles[i];
        if (i < 0) return nb;
        if (act === "del") nb.tiles.splice(i, 1);
        else if (act === "copy") nb.tiles.push({ ...o, id: "", ...freeSpot(nb.tiles, o.w, o.h, o.y) });
        return nb;
      }, act === "del" ? "" : `[data-tile="${CSS.escape(id)}"] [data-act="${act}"]`);
    };
    grid.onkeydown = (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || !isFree() || !e.target.closest('[data-act="move"]')) return;
      e.preventDefault();
      const t = lay.find((x) => x.id === e.target.closest("[data-tile]").dataset.tile);
      moveTile(lay, e.shiftKey ? { ...t, w: t.w + d[0], h: t.h + d[1] } : { ...t, x: t.x + d[0], y: t.y + d[1] });
      clearTimeout(layTimer);
      layTimer = setTimeout(flushLayout, 600);
    };
    // A tile follows the pointer in steps of the grid; the others make room and go back when it
    // moves on, as every step starts from the layout before. With a finger only the handles move it.
    grid.onpointerdown = (e) => {
      const sec = e.target.closest("[data-tile]"), size = e.target.closest("[data-size]"), handle = e.target.closest('[data-act="move"]');
      if (!sec || !isFree() || e.button || dragId || (!size && !handle && (e.pointerType === "touch" || e.target.closest("button")))) return;
      e.preventDefault();
      if (handle) handle.focus();
      flushLayout();
      const id = sec.dataset.tile, before = lay, o = lay.find((x) => x.id === id), sx = e.clientX, sy = e.clientY + scrollY, pid = e.pointerId;
      let px = e.clientX, py = e.clientY, timer = 0;
      const step = () => {
        const dx = px - sx, dy = py + scrollY - sy;
        if (!dragId) {
          if (Math.hypot(dx, dy) < 5) return;
          dragId = id;
          sec.classList.add("drag"); grid.classList.add(size ? "sizing" : "moving");
          timer = setInterval(() => { const v = py > innerHeight - 50 ? 14 : py < 110 ? -14 : 0; if (v) { scrollBy(0, v); step(); } }, 16);
        }
        const c = Math.round(dx / (grid.clientWidth / GRID)), r = Math.round(dy / GRID_ROW);
        moveTile(before, size ? { ...o, w: o.w + c, h: o.h + r } : { ...o, x: o.x + c, y: o.y + r });
      };
      const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
      const end = (keep) => {
        for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]]) removeEventListener(n, f, true);
        clearInterval(timer);
        if (!dragId) return;
        dragId = "";
        sec.classList.remove("drag"); grid.classList.remove("moving", "sizing");
        if (token !== pageToken) return;
        if (keep) saveLayout(); else { lay = before; applyLayout(); drawOne(b.tiles.find((t) => t.id === id)); }
      };
      const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = () => end(false), esc1 = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); end(false); } };
      for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]]) addEventListener(n, f, true);
    };
  };
  draw(); drawTiles();
  const tick = () => {
    if (token !== pageToken) return;
    b.tiles.forEach((t) => { const s = t.kind === "clock" && section(t.id); if (s) tickClock(s, t); });
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  tick();
  await refresh();
  if (token !== pageToken) return;
  onResize = () => { applyLayout(); drawTiles(); };
  every(home ? 30000 : 60000, token, refresh);
}
