// Charts over time of the web UI: drawn with the classes and colours of PK95 Design. pk95ui.chart
// has no time axis, zoom, limits, forecast or min/max band, so they are drawn here (see DESIGN.md).
// PK95 Zentrale has the same file: keep them identical.
"use strict";

// ---------- scales ----------
const RANGES = [["1h", "1 Std."], ["6h", "6 Std."], ["24h", "24 Std."], ["7d", "7 Tage"], ["30d", "30 Tage"], ["1y", "1 Jahr"]];
const RANGE_SECS = { "1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000, "1y": 31536000 };
const DEFAULT_SERIES = ["cpu.usage", "mem.usage", "disk.usage", "swap.usage", "net.rx", "net.tx", "if.rx", "if.tx", "storage.usage", "ping.rtt", "ping.loss", "http.time", "tcp.time", "dns.time", "cert.days", "ups.battery", "ups.load", "ups.runtime", "ups.power", "poe.power", "poe.usage", "printer.toner", "temp", "custom"];
const N_COLORS = 4; // more series repeat the colours with another stroke, see .mo-s0 in checks.css
const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

// defaultSelection picks the usual suspects; for many instances (switch ports, guests) only the busiest.
const MAX_CHART_SERIES = 16; // per /metrics request, see maxChartSeries in internal/api/devices.go

// Series carry uid "<device id>:<series id>" (a parent also lists its attached agents' series).
function defaultSelection(series) {
  const pick = series.filter((s) => DEFAULT_SERIES.includes(s.name));
  const out = new Set();
  const byN = groupBy(pick, (s) => s.name);
  const ifScore = {}, ik = (s) => (s.dev || "") + "|" + s.instance;
  for (const s of pick) if (s.name === "if.rx" || s.name === "if.tx" || s.name === "net.rx" || s.name === "net.tx") ifScore[ik(s)] = (ifScore[ik(s)] || 0) + (s.last_value || 0);
  const topIf = new Set(Object.entries(ifScore).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k));
  for (const [n, list] of byN) {
    if (/^(if|net)\.(rx|tx)$/.test(n)) list.filter((s) => topIf.has(ik(s))).forEach((s) => out.add(s.uid));
    else [...list].sort((a, b) => (b.last_value || 0) - (a.last_value || 0)).slice(0, 8).forEach((s) => out.add(s.uid));
  }
  if (!out.size) series.slice(0, 4).forEach((s) => out.add(s.uid));
  return out;
}

function niceTicks(lo, hi, n, unit, minBase = 1) {
  if (!(hi > lo)) hi = lo + 1;
  const bytes = unit === "B" || unit === "B/s";
  let base = minBase;
  if (bytes) while (hi / base >= 1024 && base < 1024 ** 5) base *= 1024;
  if (unit === "s") base = hi >= 2 * 86400 ? 86400 : hi >= 7200 ? 3600 : hi >= 120 ? 60 : 1;
  const l = lo / base, h = hi / base;
  const raw = (h - l) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const start = Math.floor(l / step + 1e-9) * step, end = Math.ceil(h / step - 1e-9) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2 && ticks.length < 20; v += step) ticks.push(+(v * base).toPrecision(12));
  if (ticks.length < 2) ticks.push(+((start + step) * base).toPrecision(12));
  // Rounding up can push the top tick into the next byte unit (e.g. 1000 KiB → 1500 KiB, labelled in MiB
  // as "1,4648"); pick the ticks again in that unit so all labels are round numbers.
  if (bytes && ticks[ticks.length - 1] / base >= 1024 && base < 1024 ** 5) return niceTicks(lo, hi, n, unit, base * 1024);
  return ticks;
}
// fmtAxis labels a y-axis tick. All ticks of an axis share one byte/time unit (picked from the
// largest tick) and as many decimals as the tick step needs, so labels never repeat or round off.
function fmtAxis(v, unit, step = 0, max = Math.abs(v)) {
  const dec = (x) => { for (let d = 0; d < 4; d++) { const y = x * 10 ** d; if (Math.abs(y - Math.round(y)) < 1e-6 * Math.max(1, y)) return d; } return 4; };
  const num = (x, div) => Number(x / div).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: dec(step / div) });
  if (unit === "B" || unit === "B/s") {
    const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
    let i = 0, b = 1;
    while (max / b >= 1024 && i < u.length - 1) { b *= 1024; i++; }
    return num(v, b) + " " + u[i] + (unit === "B/s" ? "/s" : "");
  }
  if (unit === "s") {
    const div = [86400, 3600, 60, 1].find((x) => step >= x && Math.abs(step / x - Math.round(step / x)) < 1e-6) || 1;
    const l = { 86400: " T.", 3600: " Std.", 60: " Min.", 1: " s" }[div];
    return num(v, div) + l;
  }
  if (unit === "d") return num(v, 1) + " T.";
  if (unit === "min") return num(v, 1) + " Min.";
  if (unit === "rpm") return num(v, 1) + NNBSP + "U/min";
  if (unit === "1/s") return num(v, 1) + "/s";
  return num(v, 1) + (unit ? NNBSP + unit : "");
}
const T_STEPS = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000, 7776000];
function timeTicks(from, to, max) {
  const span = to - from;
  const st = T_STEPS.find((s) => span / s <= max) || T_STEPS[T_STEPS.length - 1];
  const out = [];
  if (st >= 2592000) {
    const months = Math.round(st / 2592000), d0 = new Date(from * 1000);
    let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1);
    while (d.getTime() / 1000 <= to && out.length < 40) { out.push(d.getTime() / 1000); d = new Date(d.getFullYear(), d.getMonth() + months, 1); }
    return { ticks: out, st };
  }
  if (st > 3600) {
    // by the local clock and calendar: a day has 23 or 25 hours when the clock changes
    const d0 = new Date(from * 1000), y = d0.getFullYear(), m = d0.getMonth(), d = d0.getDate();
    const days = Math.max(1, st / 86400), perDay = Math.max(1, 86400 / st), off = (Date.UTC(y, m, d) / 86400000) % days;
    for (let k = 0; out.length < 60; k++) {
      const t = new Date(y, m, d - off + Math.floor(k / perDay) * days, 0, 0, (k % perDay) * st).getTime() / 1000;
      if (t > to) break;
      if (t >= from) out.push(t);
    }
    return { ticks: out, st };
  }
  const tz = new Date(from * 1000).getTimezoneOffset() * 60; // local = utc - tz
  for (let t = Math.ceil((from - tz) / st) * st + tz; t <= to && out.length < 60; t += st) out.push(t);
  return { ticks: out, st };
}
function timeLabel(t, st, span) {
  const d = new Date(t * 1000), p = (x) => String(x).padStart(2, "0");
  if (st >= 2592000) return `${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  if (st >= 86400) return `${p(d.getDate())}.${p(d.getMonth() + 1)}.`;
  if (d.getHours() === 0 && d.getMinutes() === 0 && span > 6 * 3600) return `${p(d.getDate())}.${p(d.getMonth() + 1)}.`;
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
// nearest returns the point closest to t (points are sorted by time).
function nearest(points, t) {
  let lo = 0, hi = points.length - 1;
  if (hi < 0) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (points[m][0] < t) lo = m; else hi = m; }
  return Math.abs(points[lo][0] - t) <= Math.abs(points[hi][0] - t) ? points[lo] : points[hi];
}

// avgOf is the average of a series over the window shown (null = none). Every point stands for the
// same time, so gaps do not count. Ages, running counters, totals and codes have none.
const NO_AVG = /\.(total|budget|pages|status|errors|crc_errors|media_errors|reallocated|uncorrectable)$|^disk\.pending$|[._]age$/;
const avgOK = (name, unit) => unit === "1/s" || (!["d", "h", "s"].includes(unit) && !NO_AVG.test(name));
function avgOf(x, unit) {
  const v = x.trend || !avgOK(x.name, unit) ? [] : (x.points || []).map((p) => p[1]).filter(isNum);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
// avgHTML is the average for the legend.
function avgHTML(x, unit) {
  const v = avgOf(x, unit);
  return v === null ? "" : ` <span class="pk-muted" data-pk-tip="Durchschnitt im gezeigten Zeitraum">Ø ${esc(fmtVal(v, unit))}</span>`;
}
// A chart with more averages than this shows them in the legend only: more lines would hide the values.
const MAX_AVG_LINES = 3;

// chartCls is the colour class of series i of a chart; a series with dash (a total next to the
// used value) is a gray dashed line, a trend (forecast) a yellow dashed one; cls sets another class.
const chartCls = (list, i) => (list[i] && list[i].cls ? list[i].cls : list[i] && list[i].trend ? "mo-strend" : list[i] && list[i].dash ? "mo-stotal"
  : `mo-s${i % N_COLORS}${i >= 2 * N_COLORS ? " mo-dots" : i >= N_COLORS ? " mo-dashes" : ""}`);
// legendHTML: items [{cls, html}] as the legend of a chart.
const legendHTML = (items) => `<ul class="pk-legend">${items.map((x) => `<li class="${x.cls}"><span>${x.html}</span></li>`).join("")}</ul>`;
// drawChart renders one chart (several series of one metric) into box and binds the hover crosshair.
// Series points: [ts, avg, min, max]; null avg or a jump in time is drawn as a gap. A trend series
// (trend: true, dash: true) is one straight line into the future: to is then later than now, and
// nowAt marks the present with a vertical line. win (a chartWindow) makes the chart zoomable:
// dragging over it with the mouse zooms into the marked span, a double click or "−" zooms out,
// "+" zooms in around the selected point. thr {warn, crit, below, h} draws the limits of a threshold
// as lines with the bands beyond them shaded (threshold preview); h overrides the height.
function drawChart(box, list, unit, from, to, step, nowAt, win, thr) {
  const W = Math.max(280, Math.round(box.clientWidth || 600)), H = thr && thr.h ? thr.h : box.closest(".mo-wide") ? 400 : W < 520 ? 190 : 230;
  const PL = 62, PR = 12, PT = 10, PB = 24;
  const iw = W - PL - PR, ih = H - PT - PB;
  const pts = list.map((s) => (s.points || []).filter((p) => p && isNum(p[0])).sort((a, b) => a[0] - b[0]));
  let lo = Infinity, hi = -Infinity;
  pts.forEach((ps) => ps.forEach((p) => {
    if (!isNum(p[1])) return;
    lo = Math.min(lo, p[1], isNum(p[2]) ? p[2] : p[1]);
    hi = Math.max(hi, p[1], isNum(p[3]) ? p[3] : p[1]);
  }));
  const lims = thr ? [thr.warn, thr.crit].filter(isNum) : [];
  lims.forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
  // a limit "unterhalb" is about the low values: values far above it are cut off at the top
  const cap = thr && thr.below && lims.length && Math.max(...lims) > 0 ? Math.max(...lims) * 3 : Infinity;
  const capped = hi > cap;
  if (capped) hi = cap;
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (lo >= 0 && unit !== "V" && unit !== "°C") lo = 0;
  if (unit === "%" && hi <= 100 && lo >= 0) hi = 100;
  if (hi <= lo) hi = lo + (Math.abs(lo) || 1);
  const ticks = niceTicks(lo, hi, ih < 170 ? 4 : 5, unit);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  if (!(to > from)) to = from + 1;
  const X = (t) => PL + ((t - from) / (to - from)) * iw;
  const Y = (v) => PT + ih - ((v - y0) / (y1 - y0)) * ih;
  const f1 = (n) => n.toFixed(1);
  const gapAfter = Math.max((step || 60) * 2.5, 1);
  let s = `<svg class="mo-chart" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" aria-hidden="true">`;
  const tStep = ticks[1] - ticks[0], tMax = Math.max(Math.abs(y0), Math.abs(y1));
  ticks.forEach((v) => { const y = f1(Y(v)); s += `<line class="pk-chart__grid" x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}"/><text x="${PL - 6}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end">${esc(fmtAxis(v, unit, tStep, tMax))}</text>`; });
  const tt = timeTicks(from, to, Math.max(2, Math.floor(iw / 84)));
  tt.ticks.forEach((t) => {
    const x = X(t);
    if (x < PL - 0.5 || x > W - PR + 0.5) return;
    s += `<line class="mo-chart__time" x1="${f1(x)}" x2="${f1(x)}" y1="${PT}" y2="${PT + ih}"/><text x="${f1(Math.min(Math.max(x, PL + 14), W - PR - 14))}" y="${H - 6}" text-anchor="middle">${esc(timeLabel(t, tt.st, to - from))}</text>`;
  });
  if (lims.length) {
    const yc = (v) => Math.max(PT, Math.min(PT + ih, Y(v)));
    const zone = (a, b, cls) => { const ya = yc(a), yb = yc(b); if (Math.abs(ya - yb) > 0.5) s += `<rect class="mo-chart__zone mo-${cls}" x="${PL}" y="${f1(Math.min(ya, yb))}" width="${iw}" height="${f1(Math.abs(ya - yb))}"/>`; };
    const edge = thr.below ? y0 : y1;
    if (isNum(thr.crit)) zone(thr.crit, edge, "crit");
    if (isNum(thr.warn)) zone(thr.warn, isNum(thr.crit) ? thr.crit : edge, "warn");
    for (const [v, cls, l] of [[thr.warn, "warn", "Warnung"], [thr.crit, "crit", "Kritisch"]]) {
      if (!isNum(v)) continue;
      const y = Y(v); // the label sits at the left (the recent values are at the right), inside the band
      s += `<line class="mo-chart__limit mo-${cls}" x1="${PL}" x2="${W - PR}" y1="${f1(y)}" y2="${f1(y)}"/><text class="mo-chart__limitname" ${cls === "crit" ? `x="${W - PR - 6}" text-anchor="end"` : `x="${PL + 6}"`} y="${f1(Math.max(PT + 10, Math.min(PT + ih - 3, thr.below ? y + 13 : y - 5)))}">${esc(l)} ${thr.below ? "≤" : "≥"} ${esc(fmtVal(v, unit))}</text>`;
    }
  }
  if (isNum(nowAt) && nowAt > from && nowAt < to) { const x = f1(X(nowAt)); s += `<line class="mo-chart__now" x1="${x}" x2="${x}" y1="${PT}" y2="${PT + ih}"/>`; }
  const clip = capped ? "cp-" + rid() : "";
  if (clip) s += `<clipPath id="${clip}"><rect x="${PL}" y="${PT}" width="${iw}" height="${ih}"/></clipPath><g clip-path="url(#${clip})">`;
  pts.forEach((ps, i) => {
    const segs = [];
    let cur = [];
    if (list[i].trend) { if (ps.length > 1) segs.push(ps); ps = []; }
    ps.forEach((p, k) => {
      if (!isNum(p[1])) { if (cur.length) segs.push(cur); cur = []; return; }
      if (cur.length && p[0] - ps[k - 1][0] > gapAfter) { segs.push(cur); cur = []; }
      cur.push(p);
    });
    if (cur.length) segs.push(cur);
    const c = chartCls(list, i), dash = !!list[i].dash;
    segs.forEach((g) => {
      const band = !dash && g.some((p) => isNum(p[2]) && isNum(p[3]) && p[2] !== p[3]);
      if (band && g.length > 1) {
        const up = g.map((p) => `${f1(X(p[0]))},${f1(Y(isNum(p[3]) ? p[3] : p[1]))}`), dn = g.slice().reverse().map((p) => `${f1(X(p[0]))},${f1(Y(isNum(p[2]) ? p[2] : p[1]))}`);
        s += `<polygon class="mo-chart__band ${c}" points="${up.concat(dn).join(" ")}"/>`;
      }
      if (g.length === 1) s += `<circle class="mo-chart__point ${c}" cx="${f1(X(g[0][0]))}" cy="${f1(Y(g[0][1]))}" r="2"/>`;
      else s += `<path class="pk-chart__line ${c}" d="M${g.map((p) => `${f1(X(p[0]))} ${f1(Y(p[1]))}`).join("L")}"/>`;
    });
  });
  if (clip) s += "</g>";
  // the averages as dotted lines up to now, not in the threshold preview (it has the lines of the limits)
  const avgs = thr ? [] : list.map((x, i) => [avgOf(x, unit), i]).filter(([v]) => v !== null);
  if (avgs.length <= MAX_AVG_LINES) avgs.forEach(([v, i]) => {
    if (!pts[i].some((p) => isNum(p[1]) && Math.abs(Y(p[1]) - Y(v)) > 2)) return; // a steady value: the line would only lie on it
    const y = f1(Y(v)); s += `<line class="mo-chart__avg ${chartCls(list, i)}" x1="${PL}" x2="${f1(X(isNum(nowAt) ? Math.min(to, nowAt) : to))}" y1="${y}" y2="${y}"/>`;
  });
  box.dataset.cut = capped ? y1 : "";
  s += `<rect class="mo-chart__mark" data-zsel x="0" y="${PT}" width="0" height="${ih}" visibility="hidden"/><line class="mo-chart__cross" data-xh x1="-10" x2="-10" y1="${PT}" y2="${PT + ih}" visibility="hidden"/><g data-dots${clip ? ` clip-path="url(#${clip})"` : ""}></g></svg><div class="mo-chart__tip" hidden></div>`;
  box.innerHTML = s;
  const svg = qs("svg", box), tip = qs(".mo-chart__tip", box), xh = qs("[data-xh]", box), dots = qs("[data-dots]", box), zsel = qs("[data-zsel]", box);
  let cur = null, drag = null;
  const tLast = isNum(nowAt) ? Math.min(to, nowAt) : to; // no zooming into a forecast
  const svgX = (e) => { const r = svg.getBoundingClientRect(); return ((e.clientX - r.left) * W) / r.width; };
  const tOf = (x) => from + ((Math.max(PL, Math.min(W - PR, x)) - PL) / iw) * (to - from);
  const placeTip = (x) => {
    const scale = svg.getBoundingClientRect().width / W || 1, px = x * scale, bw = box.clientWidth, tw = tip.offsetWidth;
    tip.style.left = (px + 14 + tw > bw ? Math.max(0, px - 14 - tw) : px + 14) + "px";
    tip.style.top = Math.round(PT * scale) + "px";
  };
  const hide = () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); dots.innerHTML = ""; };
  const show = (t) => {
    t = Math.max(from, Math.min(to, t));
    const rows = pts.map((ps, i) => {
      if (list[i].trend) { // the straight line at t, from now on
        const [a, b] = [ps[0], ps[ps.length - 1]];
        return a && b && b[0] > a[0] && t > a[0] + gapAfter && t <= b[0] ? { i, p: [t, a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0])] } : null;
      }
      const p = nearest(ps, t); return p && Math.abs(p[0] - t) <= gapAfter && isNum(p[1]) ? { i, p } : null;
    }).filter(Boolean);
    if (!rows.length) { hide(); return; }
    const at = rows.reduce((a, r) => (Math.abs(r.p[0] - t) < Math.abs(a - t) ? r.p[0] : a), rows[0].p[0]);
    cur = at;
    const x = X(at);
    xh.setAttribute("x1", f1(x)); xh.setAttribute("x2", f1(x)); xh.setAttribute("visibility", "visible");
    dots.innerHTML = rows.map((r) => `<circle class="mo-chart__at ${chartCls(list, r.i)}" cx="${f1(X(r.p[0]))}" cy="${f1(Y(r.p[1]))}" r="3.5"/>`).join("");
    const shown = rows.slice().sort((a, b) => b.p[1] - a.p[1]);
    tip.innerHTML = `<b>${esc(fmtTime(at, true))}</b>` + shown.slice(0, 12).map((r) => {
      const sr = list[r.i], mm = isNum(r.p[2]) && isNum(r.p[3]) && r.p[2] !== r.p[3];
      return `<div class="mo-chart__row"><i class="mo-swatch ${chartCls(list, r.i)}"></i><span>${esc(sr.label || sr.instance || metricLabel(sr.name))}</span><b>${esc(fmtVal(r.p[1], unit))}</b></div>${mm ? `<small>${esc(fmtVal(r.p[2], unit))} … ${esc(fmtVal(r.p[3], unit))}</small>` : ""}`;
    }).join("") + (shown.length > 12 ? `<small>und ${shown.length - 12} weitere</small>` : "");
    tip.hidden = false;
    placeTip(x);
  };
  // the marked span while dragging: a shaded band and its times in the tooltip
  const markSpan = (e) => {
    drag.t1 = Math.min(tOf(svgX(e)), tLast);
    const a = Math.min(drag.t0, drag.t1), b = Math.max(drag.t0, drag.t1);
    zsel.setAttribute("x", f1(X(a))); zsel.setAttribute("width", f1(X(b) - X(a))); zsel.setAttribute("visibility", "visible");
    xh.setAttribute("visibility", "hidden"); dots.innerHTML = "";
    tip.innerHTML = `<b>${esc(fmtTime(a, true))} bis ${esc(fmtTime(b, true))}</b><small>Loslassen zum Vergrößern</small>`;
    tip.hidden = false;
    placeTip(X(drag.t1));
  };
  const endDrag = () => { drag = null; zsel.setAttribute("visibility", "hidden"); hide(); };
  svg.addEventListener("pointermove", (e) => {
    if (drag) { markSpan(e); return; }
    const x = svgX(e);
    if (x < PL || x > W - PR) { hide(); return; }
    show(tOf(x));
  });
  svg.addEventListener("pointerleave", () => { if (!drag) hide(); });
  if (win) {
    svg.classList.add("mo-chart--zoom");
    svg.addEventListener("pointerdown", (e) => {
      const x = svgX(e);
      if (e.button !== 0 || e.pointerType === "touch" || x < PL || x > W - PR) return; // touch scrolls the page
      e.preventDefault(); // no text selection
      drag = { t0: Math.min(tOf(x), tLast), px: e.clientX };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const d = drag, moved = Math.abs(e.clientX - d.px) >= 6;
      endDrag();
      if (moved && isNum(d.t1)) win.zoom(Math.min(d.t0, d.t1), Math.max(d.t0, d.t1));
    });
    svg.addEventListener("pointercancel", endDrag);
    svg.addEventListener("dblclick", (e) => { e.preventDefault(); win.out(); });
  }
  box.onkeydown = (e) => {
    const st = step || (to - from) / 100;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show((cur ?? to) + (e.key === "ArrowRight" ? st : -st)); }
    else if (e.key === "Home") { e.preventDefault(); show(from); }
    else if (e.key === "End") { e.preventDefault(); show(to); }
    else if (e.key === "Escape") { if (drag) endDrag(); else hide(); }
    else if (win && e.key === "+") { e.preventDefault(); const c = Math.min(cur ?? tLast, tLast), q = (to - from) / 4; win.zoom(c - q, c + q); }
    else if (win && e.key === "-") { e.preventDefault(); win.out(); }
  };
  box.onfocus = () => show(cur ?? to);
  box.onblur = hide;
  const table = box.nextElementSibling;
  if (table && table.matches("[data-chart-table]")) bindChartTable(table, list, unit);
}

// ---------- the exact values as a table ----------
// openTables: the charts (by their first metric) whose table is open, kept when the charts reload.
const openTables = new Set();
const chartTableHTML = (key, label) => `<details data-chart-table="${esc(key)}"${openTables.has(key) ? " open" : ""}><summary>Als Tabelle zeigen</summary><div class="pk-tablewrap" tabindex="0" role="region" aria-label="${esc(label)} als Tabelle"></div></details>`;
// bindChartTable fills the table when it is open: one row per time (newest first), one column per series.
function bindChartTable(details, list, unit) {
  const fill = () => {
    if (!details.open) return;
    const cols = list.filter((x) => !x.trend), at = new Map();
    cols.forEach((x, i) => (x.points || []).forEach((p) => {
      if (!p || !isNum(p[0]) || !isNum(p[1])) return;
      if (!at.has(p[0])) at.set(p[0], []);
      at.get(p[0])[i] = p[1];
    }));
    qs(".pk-tablewrap", details).innerHTML = `<table class="pk-table"><thead><tr><th>Zeit</th>${cols.map((x) => `<th class="pk-table__num">${esc(x.label || x.instance || metricLabel(x.name))}</th>`).join("")}</tr></thead><tbody>${[...at].sort((a, b) => b[0] - a[0]).map(([t, vs]) =>
      `<tr><td class="pk-nowrap">${esc(fmtTime(t, true))}</td>${cols.map((_, i) => `<td class="pk-table__num">${isNum(vs[i]) ? esc(fmtVal(vs[i], unit)) : "keine Daten"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  };
  details.ontoggle = () => { if (details.open) openTables.add(details.dataset.chartTable); else openTables.delete(details.dataset.chartTable); fill(); };
  fill();
}

// ---------- charts over the full width ----------
// Where two charts fit side by side, each has a button that gives it the full width and more height.
// The choice is remembered per metric (its first name), so the next switch port opens the same way.
const CHART_MIN_W = 540; // the column width of .mo-charts in checks.css
const wideCharts = () => { try { const l = JSON.parse(lsGet(ckHost.store + "-wide") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const canWiden = (charts, n) => n > 1 && charts.clientWidth >= 2 * CHART_MIN_W + (parseFloat(getComputedStyle(charts).columnGap) || 0);
// chartPanelHTML is one chart panel: title, metric names, the button (can: see canWiden), legend, chart box.
function chartPanelHTML({ title, names, legend, aria, i, can }) {
  const wide = can && wideCharts().includes(names[0]), l = wide ? "Verkleinern" : "Auf volle Breite vergrößern";
  return `<section class="pk-panel pk-stack pk-chart pk-chart--lines${wide ? " mo-wide" : ""}" data-chart-panel><div class="pk-panel__head"><h2 class="pk-panel__title">${esc(title)}</h2>${can ? `<button class="pk-iconbtn" type="button" data-wide="${esc(names[0])}" data-pk-tip="${l}" aria-label="${esc(`${title}: ${l}`)}">${icon(wide ? "reduce" : "enlarge")}</button>` : ""}</div>${legend}
    <div class="mo-chartbox" tabindex="0" role="img" aria-label="${esc(aria)}" data-chart="${i}"></div>${chartTableHTML(names[0], title)}</section>`;
}
// bindWide binds the buttons; redraw draws all charts again.
function bindWide(charts, redraw) {
  qsa("[data-wide]", charts).forEach((b) => b.onclick = () => {
    const k = b.dataset.wide, l = wideCharts();
    lsSet(ckHost.store + "-wide", JSON.stringify(l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
    redraw();
    const n = qs(`[data-wide="${CSS.escape(k)}"]`, charts);
    if (n) { n.focus({ preventScroll: true }); n.closest("[data-chart-panel]").scrollIntoView({ block: "nearest" }); }
  });
}

// ---------- chart time window: a preset range ending now, or a window of the user's own ----------
// MIN_WIN/MAX_WIN bound a window of the user's own (the API takes 1 min … 400 days, see
// metricWindow in internal/api/devices.go).
const MIN_WIN = 600, MAX_WIN = 400 * 86400;
// rangeBarHTML: the preset ranges, "Zeitraum …" and – while zoomed – earlier, later, zoom out, back.
const rangeBarHTML = (range) => `<div class="pk-segments" role="group" aria-label="Zeitraum">${RANGES.map(([k, l]) => `<button type="button" data-range="${k}" aria-pressed="${k === range}">${l}</button>`).join("")}</div>
  <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-win-pick aria-pressed="false" data-pk-tip="Von und bis selbst wählen – oder im Diagramm mit der Maus einen Ausschnitt markieren">${icon("calendar")} Zeitraum …</button>
  <span class="pk-actions" data-zoom hidden><button class="pk-iconbtn" type="button" data-win-move="-1" ${tip("Früher")}>${icon("chevron-left")}</button><button class="pk-iconbtn" type="button" data-win-move="1" ${tip("Später")}>${icon("chevron-right")}</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-win-out data-pk-tip="Doppelter Zeitraum (oder Doppelklick ins Diagramm)">${icon("zoom-out")} Herauszoomen</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-win-back>${icon("back")} Zurück</button></span>`;

// chartWindow binds the controls of rangeBarHTML in bar and keeps the time window of a chart page:
// a preset range (w.win null, the charts follow now) or a window of the user's own {from, to} –
// marked in a chart, moved, zoomed out or picked as dates. hist is the zoom history of "Zurück".
// changed() reloads the charts; onPreset(range) remembers a picked preset.
function chartWindow(bar, range, changed, onPreset) {
  const w = { range, win: null, hist: [] };
  const sync = () => {
    qsa("[data-range]", bar).forEach((x) => x.setAttribute("aria-pressed", !w.win && x.dataset.range === w.range));
    qs("[data-win-pick]", bar).setAttribute("aria-pressed", !!w.win);
    qs("[data-zoom]", bar).hidden = !w.win;
    if (w.win) qs('[data-win-move="1"]', bar).disabled = w.win.to >= nowSec() - 60;
    qs("[data-win-back]", bar).disabled = !w.hist.length;
  };
  // fit keeps the span between MIN_WIN and MAX_WIN around its middle and not past now
  const fit = (from, to) => {
    const span = Math.round(Math.min(MAX_WIN, Math.max(MIN_WIN, to - from)));
    const end = Math.min(nowSec(), Math.round((from + to) / 2 + span / 2));
    return { from: end - span, to: end };
  };
  const go = (win, push) => {
    if (push) { w.hist.push(w.win ? w.win : { range: w.range }); if (w.hist.length > 30) w.hist.shift(); }
    w.win = win; sync(); changed();
  };
  w.cur = () => w.win || { from: nowSec() - RANGE_SECS[w.range], to: nowSec() };
  w.query = () => (w.win ? `from=${w.win.from}&to=${w.win.to}` : `range=${enc(w.range)}`);
  w.zoom = (from, to) => go(fit(from, to), true);
  w.out = () => { const c = w.cur(), h = (c.to - c.from) / 2; go(fit(c.from - h, c.to + h), true); };
  const move = (dir) => { const c = w.cur(), h = (dir * (c.to - c.from)) / 2; go(fit(c.from + h, c.to + h), false); };
  const back = () => { const p = w.hist.pop(); if (!p) return; if (p.range) { w.range = p.range; go(null, false); } else go(p, false); };
  qsa("[data-range]", bar).forEach((b) => b.onclick = () => { w.range = b.dataset.range; w.hist = []; onPreset(w.range); go(null, false); });
  qsa("[data-win-move]", bar).forEach((b) => b.onclick = () => move(+b.dataset.winMove));
  qs("[data-win-out]", bar).onclick = w.out;
  qs("[data-win-back]", bar).onclick = back;
  qs("[data-win-pick]", bar).onclick = () => {
    const c = w.cur();
    formDialog({
      title: "Zeitraum wählen", button: "Anzeigen", cls: "",
      text: "Von wann bis wann die Diagramme reichen. Einen Ausschnitt kannst du auch direkt im Diagramm mit der Maus markieren.",
      fields: [{ name: "from", label: "Von", type: "datetime-local", value: localInput(c.from) }, { name: "to", label: "Bis", type: "datetime-local", value: localInput(c.to) }],
      submit: (v) => {
        const f = Math.floor(new Date(v.from).getTime() / 1000), t = Math.floor(new Date(v.to).getTime() / 1000);
        const bad = (k, m) => Object.assign(new Error(m), { fields: { [k]: m } });
        if (!f) throw bad("from", "Bitte Datum und Uhrzeit angeben.");
        if (!t) throw bad("to", "Bitte Datum und Uhrzeit angeben.");
        if (f >= nowSec()) throw bad("from", "Liegt in der Zukunft.");
        if (t <= f) throw bad("to", "Muss nach dem Beginn liegen.");
        if (t - f > MAX_WIN) throw bad("to", "Höchstens 400 Tage.");
        w.zoom(f, t);
      },
    });
  };
  sync();
  return w;
}

// chartsTab: series picker and charts; att = attached agents [{device, status}] whose series a
// parent offers too (fetched with the agent's own id, labelled "<node> · …" unless the node is
// named like the parent).
async function chartsTab(box, dv, st, alive, att = []) {
  box.innerHTML = loadingPanel();
  const srcs = [{ dev: dv.id, prefix: "", st }, ...att.map((a) => ({ dev: a.device.id, prefix: attLabel(a.device, dv), st: a.status || {} }))];
  const res = await Promise.all(srcs.map((x, i) => GET(`${ckHost.api(x.dev)}/series`).catch((e) => { if (i === 0) throw e; return { series: [] }; })));
  if (!alive()) return;
  const series = [], names = {};
  srcs.forEach((src, i) => {
    const nm = Object.fromEntries((src.st.checks || []).map((c) => [c.key, c.name]));
    const list = (res[i].series || []).filter((x) => ownCheck(i === 0 ? dv.type : (att[i - 1].device || {}).type, x.check_key || "")).map((x) => ({ ...x, uid: `${src.dev}:${x.id}`, dev: src.dev, prefix: src.prefix, own: i === 0, gk: `${src.dev}|${x.check_key || ""}` }));
    list.forEach((x) => { names[x.gk] = (src.prefix ? src.prefix + " · " : "") + (nm[x.check_key] || x.check_key || "Weitere"); });
    list.sort((a, b) => String(names[a.gk]).localeCompare(String(names[b.gk]), "de", { numeric: true }) || metricLabel(a.name).localeCompare(metricLabel(b.name), "de") || String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    series.push(...list);
  });
  if (!series.length) {
    box.innerHTML = empty("Noch keine Messwerte", "Sobald das Gerät Werte liefert, stehen sie hier als Diagramm – bis zu einem Jahr zurück.", "", "chart");
    return;
  }
  const byUid = new Map(series.map((x) => [x.uid, x]));
  const skey = (x) => (x.own ? "" : "@" + x.dev + "|") + x.name + "|" + (x.instance || "");
  const selKey = ckHost.store + "-series:" + dv.id;
  let sel;
  try { const saved = JSON.parse(lsGet(selKey) || "null"); if (Array.isArray(saved)) sel = new Set(series.filter((x) => saved.includes(skey(x))).map((x) => x.uid)); } catch (e) { /* ignore */ }
  if (!sel || !sel.size) sel = defaultSelection(series);
  const range = RANGES.some(([k]) => k === lsGet(ckHost.store + "-range")) ? lsGet(ckHost.store + "-range") : "24h";
  const groups = groupBy(series, (x) => x.gk);
  box.innerHTML = `<div class="pk-actions" data-chart-bar>${rangeBarHTML(range)}<span class="pk-muted pk-small" data-ch-info></span></div>
    <details class="pk-panel mo-fold" data-sp><summary>${icon("list")}<b>Werte auswählen</b><span class="pk-muted pk-small" data-sp-count></span></summary>
      <div class="pk-stack"><div class="pk-grid pk-grid--s mo-picker">${groups.map(([k, list]) => `<fieldset class="pk-group"><legend class="pk-label">${esc(names[k] || "Weitere")}</legend>${list.map((x) => `<label class="pk-check"><input type="checkbox" data-sid="${esc(x.uid)}" ${sel.has(x.uid) ? "checked" : ""}><span>${esc(metricLabel(x.name))}${x.instance ? ` <span class="pk-muted">${esc(x.instance)}</span>` : ""}</span></label>`).join("")}</fieldset>`).join("")}</div>
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sp-def>Standardauswahl</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sp-none>Keine</button></div></div></details>
    <div class="mo-charts" data-charts></div>`;
  const charts = qs("[data-charts]", box);
  let cache = null, loadTimer = null, loadSeq = 0;
  const win = chartWindow(qs("[data-chart-bar]", box), range, () => load().catch(toastErr), (k) => lsSet(ckHost.store + "-range", k));
  const count = () => { qs("[data-sp-count]", box).textContent = `${sel.size} von ${series.length}`; };
  const save = () => { lsSet(selKey, JSON.stringify(series.filter((x) => sel.has(x.uid)).map(skey))); };
  const drawCharts = () => {
    if (!cache || !alive()) return;
    const by = groupBy(cache.series || [], (x) => x.name + "|" + (x.unit || metricUnitOf(x.name)));
    const di = (n) => { const i = DEFAULT_SERIES.indexOf(n); return i < 0 ? 99 : i; };
    by.sort(([a], [b]) => di(a.split("|")[0]) - di(b.split("|")[0]) || metricLabel(a.split("|")[0]).localeCompare(metricLabel(b.split("|")[0]), "de"));
    const from = cache.from || win.cur().from, to = cache.to || win.cur().to;
    qs("[data-ch-info]", box).textContent = `${fmtTime(from, true)} bis ${fmtTime(to, true)}${cache.step ? ` · ein Punkt je ${fmtUptime(cache.step)}` : ""}`;
    if (!by.length) { charts.innerHTML = empty("Keine Daten im Zeitraum", "", "", "chart"); return; }
    const lbl = (x) => x.label || x.instance || metricLabel(x.name);
    const can = canWiden(charts, by.length);
    charts.innerHTML = by.map(([k, list], gi) => {
      const [n, unit] = k.split("|");
      list.sort((a, b) => (a.label !== undefined) - (b.label !== undefined) || String(lbl(a)).localeCompare(String(lbl(b)), "de", { numeric: true }));
      const last = (x) => { for (let i = (x.points || []).length - 1; i >= 0; i--) if (isNum(x.points[i][1])) return x.points[i][1]; return null; };
      const legend = legendHTML(list.length > 1 || list[0].instance || list[0].label ? list.map((x, i) => ({ cls: chartCls(list, i), html: `${esc(lbl(x))} <b>${esc(fmtVal(last(x), unit))}</b>${avgHTML(x, unit)}` }))
        : [{ cls: chartCls(list, 0), html: `zuletzt <b>${esc(fmtVal(last(list[0]), unit))}</b>${avgHTML(list[0], unit)}` }]);
      return chartPanelHTML({ title: metricLabel(n), names: [n], legend, i: gi, can,
        aria: `Diagramm ${metricLabel(n)}, ${list.length} ${list.length === 1 ? "Reihe" : "Reihen"} – mit den Pfeiltasten durch die Werte gehen, mit + und − zoomen` });
    }).join("");
    bindWide(charts, drawCharts);
    qsa("[data-chart]", charts).forEach((cb) => { const [k, list] = by[+cb.dataset.chart]; drawChart(cb, list, k.split("|")[1], from, to, cache.step, undefined, win); });
  };
  const load = async () => {
    const chosen = series.filter((x) => sel.has(x.uid));
    if (!chosen.length) { cache = null; charts.innerHTML = empty("Keine Werte ausgewählt", "Oben unter „Werte auswählen“ ankreuzen, was du sehen möchtest.", "", "chart"); return; }
    charts.setAttribute("aria-busy", "true");
    const seq = ++loadSeq;
    try {
      // The API answers at most MAX_CHART_SERIES series of one device per request; larger selections are split.
      const reqs = [];
      for (const [dev, list] of groupBy(chosen, (x) => x.dev)) {
        for (let i = 0; i < list.length; i += MAX_CHART_SERIES) reqs.push([dev, list.slice(i, i + MAX_CHART_SERIES)]);
      }
      const parts = await Promise.all(reqs.map(([dev, list]) => GET(`${ckHost.api(dev)}/metrics?series=${list.map((x) => enc(x.id)).join(",")}&${win.query()}`)
        .then((r) => ({ ...r, series: (r.series || []).map((m) => { const x = byUid.get(`${dev}:${m.id}`); return x && x.prefix ? { ...m, label: `${x.prefix} · ${m.instance || metricLabel(m.name)}` } : m; }) }))));
      if (!alive() || seq !== loadSeq) return; // a newer load (range or selection change) wins
      const own = parts.find((p, i) => reqs[i][0] === dv.id) || parts[0];
      cache = { ...own, step: Math.max(...parts.map((p) => p.step || 0)) || own.step, series: parts.flatMap((p) => p.series || []) };
      drawCharts();
    } finally { if (seq === loadSeq) charts.removeAttribute("aria-busy"); }
  };
  const changed = () => { count(); save(); clearTimeout(loadTimer); loadTimer = setTimeout(() => load().catch(toastErr), 350); };
  qsa("[data-sid]", box).forEach((x) => x.onchange = () => { if (x.checked) sel.add(x.dataset.sid); else sel.delete(x.dataset.sid); changed(); });
  const setAll = (n) => { sel = n; qsa("[data-sid]", box).forEach((x) => { x.checked = sel.has(x.dataset.sid); }); changed(); };
  qs("[data-sp-def]", box).onclick = () => { lsSet(selKey, ""); setAll(defaultSelection(series)); };
  qs("[data-sp-none]", box).onclick = () => setAll(new Set());
  count();
  onResize = () => { if (alive()) drawCharts(); };
  await load();
}

// ---------- charts of one check ----------
// CHART_PAIRS: metrics drawn together in one chart [names, title, labels, second line dashed].
const CHART_PAIRS = [
  [["net.rx", "net.tx"], "Datenverkehr", ["Empfangen", "Gesendet"]],
  [["if.rx", "if.tx"], "Datenverkehr", ["Empfangen", "Gesendet"]],
  [["guest.netin", "guest.netout"], "Netzwerk", ["Empfangen", "Gesendet"]],
  [["guest.diskread", "guest.diskwrite"], "Datenträger", ["Lesen", "Schreiben"]],
  [["ups.input", "ups.output"], "Spannung", ["Eingang", "Ausgang"]],
  [["mem.used", "mem.total"], "Arbeitsspeicher belegt", ["Belegt", "Gesamt"], true],
  [["disk.used", "disk.total"], "Belegt", ["Belegt", "Gesamt"], true],
  [["storage.used", "storage.total"], "Belegt", ["Belegt", "Gesamt"], true],
  [["poe.power", "poe.budget"], "PoE-Leistung", ["Verbrauch", "Budget"], true],
];
const seriesUnit = (s) => s.unit || metricUnitOf(s.name);
// checkCharts groups the series of one check into charts: the pairs above, else one chart per
// metric name (several instances as several lines); ordered like the check's metrics.
function checkCharts(series, c) {
  const order = ((c && c.metrics) || []).map((m) => m.n);
  const rank = (n) => (n === "uptime" ? 9999 : order.includes(n) ? order.indexOf(n) : 100 + (DEFAULT_SERIES.includes(n) ? DEFAULT_SERIES.indexOf(n) : 900));
  const multi = new Set(series.map((s) => s.instance || "")).size > 1;
  const used = new Set(), out = [];
  for (const [names, title, labels, dash] of CHART_PAIRS) {
    const list = series.filter((s) => names.includes(s.name));
    if (!list.some((s) => s.name === names[0])) continue;
    list.forEach((s) => used.add(s));
    list.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name) || String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    out.push({ title, names, unit: seriesUnit(list[0]), rank: Math.min(...names.map(rank)),
      list: list.map((s) => ({ ...s, label: labels[names.indexOf(s.name)] + (multi && s.instance ? " " + s.instance : ""), dash: !!dash && names.indexOf(s.name) === 1 })) });
  }
  for (const [n, list] of groupBy(series.filter((s) => !used.has(s)), (s) => s.name)) {
    list.sort((a, b) => String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    out.push({ title: metricLabel(n), names: [n], unit: seriesUnit(list[0]), rank: rank(n), list: list.map((s) => ({ ...s, label: list.length > 1 && s.instance ? s.instance : metricLabel(n) })) });
  }
  return out.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, "de"));
}
// effThreshold returns the threshold that applies to a metric (see DESIGN.md "Evaluation"): device
// with instance > device > profile with instance > profile > global with instance > global >
// thresholds of the Zentrale > default; with its source. prof: the device's threshold profile (profileOf) or null.
function effThreshold(dev, settings, n, inst, prof) {
  const pick = (list) => (inst ? (list || []).find((t) => t.metric === `${n}:${inst}`) : null) || (list || []).find((t) => t.metric === n);
  for (const [list, src] of [[dev, "Dieses Gerät"], [prof && prof.thresholds, prof ? `Profil „${prof.name}“` : ""], [settings.thresholds, "Alle Geräte"], [settings.central_thresholds, "Zentrale"], [settings.defaults, "Standard"]]) { const t = pick(list); if (t) return { t, src }; }
  return null;
}
// profileOf returns the threshold profile of a device from the settings, or null.
const profileOf = (settings, dev) => ((settings && settings.threshold_profiles) || []).find((p) => dev && p.id === dev.threshold_profile) || null;
