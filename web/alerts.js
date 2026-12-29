// The alerts: table, page and what a check page shows of them.
"use strict";

// ---------- alerts table (alerts page, device tab and check page) ----------
// dayLabel names the day of a time: "Heute", "Gestern" or "Di., 08.12.2026".
function dayLabel(ts) {
  const d = new Date(ts * 1000), t = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((day(t) - day(d)) / 864e5);
  return n === 0 ? "Heute" : n === 1 ? "Gestern" : d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
}
// alertSpan is the period of an alert below the heading of its first day: "06:05 – 06:25".
function alertSpan(a) {
  const hm = (ts) => fmtTime(ts).slice(-5);
  if (!a.ended) return `seit ${hm(a.started)}`;
  return `${hm(a.started)} – ${dayLabel(a.started) === dayLabel(a.ended) ? hm(a.ended) : fmtTime(a.ended)}`;
}
// An ended alert is shown as it was at its worst: a critical one often ends as a warning.
const alertWorst = (a) => (a.ended && a.crit_from ? { severity: "crit", message: a.crit_message } : a);
const alertWord = (a) => (a.check_key === "reach" ? "Offline" : alertWorst(a).severity === "crit" ? "Kritisch" : "Warnung");

// problemTd is what is wrong: the check, below it its message in one line (the hint shows all of it).
const problemTd = (href, name, msg, more = "") => td("Problem", `<span class="pk-clamp pk-clamp--1"><a href="${href}" data-go>${esc(name)}</a></span>${msg ? `<small class="pk-clamp pk-clamp--1" data-pk-tip="${esc(msg)}">${esc(msg)}</small>` : ""}${more}`, "mo-problem");
// alertIcon is the symbol of the device of an alert, from the data of the overview.
function alertIcon(a) {
  const ov = state.ov || {}, p = (ov.problems || []).concat(ov.offline || []).find((x) => x.device_id === a.device_id);
  return devIcon((ov.devices || []).find((d) => d.id === a.device_id) || (p ? { icon: p.icon, type: p.device_type } : {}));
}

// alertsTable shows alerts like the problems of the overview. opts.mode "open" and "acked" list the
// active alerts, each kind under its heading and sortable; "all" is the history by day. device and check false
// leave out these columns; foot (the pages) goes below the table; ai: the AI can be asked (bindAlertAI).
function alertsTable(list, opts) {
  const now = nowSec(), mode = opts.mode || "all", hist = mode === "all", hasDev = !!opts.device, hasCheck = opts.check !== false;
  const rank = (a) => ({ Offline: 0, Kritisch: 1, Warnung: 2 })[alertWord(a)];
  const line = (a) => {
    const off = a.check_key === "reach", href = off && hasDev ? `/devices/${enc(a.device_id)}` : alertHref(a), name = off ? "Gerät nicht erreichbar" : a.check_name || a.check_key;
    const label = esc(`${a.device_name} · ${off ? "Erreichbarkeit" : name}`), running = hist && !a.ended, msg = esc(alertWorst(a).message || "");
    const when = `<span data-pk-tip="${esc(`Beginn ${fmtTime(a.started, true)}${a.ended ? `, Ende ${fmtTime(a.ended, true)}` : ""}`)}">${esc(hist ? alertSpan(a) : fmtSince(a.started))}</span>`;
    const dur = running ? "läuft noch" : esc(fmtUptime((a.ended || now) - a.started));
    const acked = a.acked_by ? `<span data-pk-tip="Quittiert am ${esc(fmtTime(a.acked_at, true))}">${esc(a.acked_by)}</span><small>${esc(ackWhen(a))}</small>${ackNoteHTML(a)}` : "";
    const stateCell = td("Zustand", pill(alertWord(a), rank(a) < 2 ? "red" : "yellow"), "", rank(a));
    const cells = [
      !hist && stateCell,
      hasDev && !hist && `<td data-label="Gerät"><span class="pk-withicon">${icon(alertIcon(a))}<a href="/devices/${enc(a.device_id)}" data-go>${esc(a.device_name)}</a></span></td>`,
      hasDev && hist && `<td><a href="/devices/${enc(a.device_id)}" data-go>${oneName(a.device_name)}</a><small class="pk-clamp pk-clamp--1 mo-full" data-pk-tip="${esc(name)}"><a href="${href}" data-go>${esc(name)}</a></small></td>`,
      !hist && problemTd(href, name, alertWorst(a).message),
      hist && stateCell,
      hist && td("Meldung", `<span class="mo-clamp" data-pk-tip="${msg}">${msg}</span>${a.acked_by ? `<small>Quittiert von ${esc(a.acked_by)} am ${esc(fmtTime(a.acked_at, true))}</small>${ackNoteHTML(a)}` : ""}`),
      td(hist ? "Zeit" : "Seit", when + (hist ? `<small class="pk-alt-800">${dur}</small>` : ""), "pk-nowrap", -a.started),
      hist && td("Dauer", dur, "pk-nowrap pk-col-800"),
      mode === "acked" && td("Quittiert", acked, "mo-acked"),
    ].filter(Boolean);
    const act = alertAIButton(a, opts.ai) + (a.ended ? "" : a.acked_by
      ? `<button class="pk-iconbtn" type="button" data-unack="${esc(a.id)}" data-pk-tip="Quittierung aufheben, der Alarm zählt wieder als offen" aria-label="Quittierung aufheben: ${label}">${icon("restore")}</button>`
      : `<button class="pk-iconbtn" type="button" data-ack="${esc(a.id)}" data-ack-label="${label}" data-pk-tip="Quittieren" aria-label="${label} quittieren">${icon("check")}</button>`);
    return `<tr${hasCheck ? ` class="mo-rowlink" data-href="${href}"` : ""}>${cells.join("")}<td class="pk-table__act">${act}</td></tr>`;
  };
  const head = (hist ? [hasDev && "Gerät und Dienst", "Zustand", "Meldung", "Zeit", "Dauer@800"] : ["Zustand", hasDev && "Gerät", "Problem", "Seit", mode === "acked" && "Quittiert"]).filter(Boolean);
  const foot = opts.foot || "";
  if (!hist) {
    const groups = [["Offline", "red"], ["Kritisch", "red"], ["Warnung", "yellow"]]
      .map(([title, tone], i) => ({ title, tone, rows: list.filter((a) => rank(a) === i).sort((a, b) => b.started - a.started).map(line) })).filter((g) => g.rows.length);
    return `<div class="pk-panel pk-panel--flush">${tableOf("alerts-" + mode, head, groups)}${foot}</div>`;
  }
  const th = (h) => { const [l, col] = h.split("@"); return `<th${col ? ` class="pk-col-${col}"` : ""}>${esc(l)}</th>`; };
  return `<div class="pk-panel pk-panel--flush"><div class="pk-tablewrap"><table class="pk-table pk-table--stack pk-table--even"><thead><tr>${head.map(th).join("")}<th><span class="pk-sr">Aktionen</span></th></tr></thead>
    ${groupBy(list, (a) => dayLabel(a.started)).map(([l, g]) => `<tbody><tr class="mo-svc__group pk-table__folder" data-day="${esc(l)}"><th colspan="${head.length + 1}" scope="rowgroup">${esc(l)}</th></tr>${g.map(line).join("")}</tbody>`).join("")}</table></div>${foot}</div>`;
}

// pagerHTML is the line below a paged list; r is the answer of the API.
function pagerHTML(r, noun) {
  const btn = (p, label) => `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-pg="${p}" data-pg-k="${label}" ${p < 1 || p > r.pages || p === r.page ? "disabled" : ""}>${label}</button>`;
  return `<div class="pk-panel__foot"><span>${fmtNum(r.total, 0)} ${noun}${r.keep_days ? `, <a href="/settings#general" data-go data-pk-tip="In den Einstellungen ändern">${fmtNum(r.keep_days, 0)} Tage aufbewahrt</a>` : ""}${r.pages > 1 ? `, <span aria-live="polite">Seite ${fmtNum(r.page, 0)} von ${fmtNum(r.pages, 0)}</span>` : ""}</span>
    ${r.pages > 1 ? `<nav class="pk-pager" aria-label="Seiten">${r.page > 2 ? btn(1, "Neueste") : ""}${btn(r.page - 1, "Neuere")}${btn(r.page + 1, "Ältere")}</nav>` : ""}</div>`;
}

// pagedList shows a list of the API in pages of 100, newest first. o: url() without the paging, key
// and noun of the entries, html(list, foot, answer), emptyHTML(), bind(), alive() and moved(page), called
// when another page is shown. load(page) shows a page, jump("2026-12-08") the one with that day.
function pagedList(box, o) {
  let page = 1, busy = 0, seq = 0;
  const show = async (p, at) => {
    const my = ++seq;
    busy++;
    let r;
    try { r = await GET(`${o.url()}&limit=100&${at ? `at=${at}` : `page=${p}`}`); } finally { busy--; }
    if (!o.alive() || my !== seq) return null;
    const list = r[o.key] || [], old = qs("table", box), same = !at && r.page === page && !!old;
    // the focus stays on the same control of the new list
    const act = box.contains(document.activeElement) ? document.activeElement : null;
    const ev = act && act.closest("[data-ev]");
    const sel = !act ? "" : act.dataset.pgK ? `[data-pg-k="${act.dataset.pgK}"]:not(:disabled)` : act.dataset.ack ? `[data-ack="${act.dataset.ack}"]` : act.dataset.unack ? `[data-unack="${act.dataset.unack}"]` : ev ? `[data-ev="${ev.dataset.ev}"] [data-ev-open]` : "";
    page = r.page;
    box.innerHTML = list.length ? o.html(list, pagerHTML(r, o.noun), r) : o.emptyHTML();
    const back = act && sel && qs(sel, box);
    if (back) back.focus({ preventScroll: true });
    if (!same && old && box.getBoundingClientRect().top < 64) box.scrollIntoView({ block: "start" });
    o.bind();
    qsa("[data-pg]", box).forEach((b) => b.onclick = () => show(Number(b.dataset.pg)).catch(toastErr)); // not run(): a disabled button loses the focus
    if (!same && o.moved) o.moved(page, !!at);
    return list;
  };
  return {
    load: (p) => show(p, 0),
    refresh: () => show(page, 0),
    // tick is the refresh by the timer: only the first page, older ones would move under the reader
    tick: () => (page === 1 && !busy ? show(1, 0) : null),
    async jump(day) {
      const [y, m, d] = day.split("-").map(Number), from = new Date(y, m - 1, d).getTime() / 1000, want = dayLabel(from);
      const list = await show(0, new Date(y, m - 1, d + 1).getTime() / 1000);
      if (!list || !list.length) return;
      // the heading of the day, or of the next older day with entries
      const heads = qsa("[data-day]", box), ts = list.map((x) => x.ts || x.started), older = ts.find((t) => t < from + 86400);
      const label = older === undefined ? "" : dayLabel(older), head = heads.find((h) => h.dataset.day === label);
      if (head) head.scrollIntoView({ block: "start" });
      if (label !== want) toast(label ? `Für ${want} gibt es nichts – hier geht es mit ${label} weiter.` : `So weit zurück gibt es nichts – das sind die ältesten ${o.noun}.`);
    },
  };
}
// jumpField is the date field that jumps to a day in a paged list.
const jumpField = (hidden) => `<div class="mo-jump" data-jump-box ${hidden ? "hidden" : ""}><input class="pk-input" type="date" data-jump aria-label="Zum Datum springen"></div>`;
function bindJump(el, jump) {
  const i = qs("[data-jump]", el), d = new Date(), p = (x) => String(x).padStart(2, "0");
  i.max = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  // while a year is typed the field passes 0002, 0020 and 0202
  i.onchange = () => { if (i.value >= "2000" && i.value <= i.max) jump(i.value).catch(toastErr); };
  return i;
}

// alertsBlock loads alerts into box: the active ones always completely, the history in pages.
async function alertsBlock(box, query, opts, alive) {
  if (!box.innerHTML.trim()) box.innerHTML = loadingPanel();
  const emptyHTML = () => empty(opts.emptyTitle, opts.emptyText || "", "", "bell");
  let shown = [], ai = false;
  if (opts.mode !== "open" && opts.mode !== "acked") {
    const pl = pagedList(box, { url: () => `/api/alerts?${query}`, key: "alerts", noun: "Alarme", alive, emptyHTML, moved: opts.moved,
      html: (list, foot, r) => { shown = list; ai = !!r.ai; return alertsTable(list, { ...opts, foot, ai }); }, bind: () => { bindAck(box, pl.refresh); bindAlertAI(box, shown, ai, pl.refresh); bindRowLinks(box); } });
    await pl.load(opts.page || 1);
    return pl;
  }
  const refresh = async () => {
    let list = [], r;
    do {
      r = await GET(`/api/alerts?${query}&limit=500${list.length ? `&before=${enc(list[list.length - 1].id)}` : ""}`);
      if (!alive()) return;
      list = list.concat(r.alerts || []);
    } while (r.more && (r.alerts || []).length);
    keepView(box, () => { box.innerHTML = list.length ? alertsTable(list, { ...opts, ai: r.ai }) : emptyHTML(); });
    bindAck(box, refresh);
    bindAlertAI(box, list, r.ai, refresh);
    bindRowLinks(box);
  };
  await refresh();
  return { refresh, tick: refresh };
}

// ---------- alerts ----------
// Alerts page: open (not acknowledged), acknowledged, history; the tab is ?tab=acked|history.
const ATABS = [["open", "Offen", "open"], ["acked", "Quittiert", "acked"], ["all", "Verlauf", "history"]];
PAGES["/alerts"] = async (el, token) => {
  const t0 = new URLSearchParams(location.search).get("tab");
  let tab = (ATABS.find(([, , u]) => u === t0) || ATABS[0])[0];
  let block = null, first = Math.max(1, parseInt(new URLSearchParams(location.search).get("page"), 10) || 1); // the page of the history in the address
  const alive = () => token === pageToken;
  const url = (page) => {
    const u = ATABS.find(([k]) => k === tab)[2];
    history.replaceState({}, "", "/alerts" + (u === "open" ? "" : "?tab=" + u) + (tab === "all" && page > 1 ? "&page=" + page : ""));
  };
  const segs = () => {
    const all = (state.ov && state.ov.alerts) || [], acked = all.filter((x) => x.acked_by).length, n = { open: all.length - acked, acked };
    return ATABS.map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${tab === k}">${l}${k in n && state.ov ? ` (${n[k]})` : ""}</button>`).join("");
  };
  el.innerHTML = pageHead("Alarme", "Ein Alarm entsteht, wenn ein Check auf Warnung oder Kritisch wechselt, und endet, wenn er wieder OK ist. Quittieren heißt: jemand kümmert sich – der Check zählt als OK und es kommen keine Erinnerungen, bis er schlimmer wird.",
    `<div class="pk-segments" role="group" aria-label="Ansicht" data-segs>${segs()}</div>${jumpField(tab !== "all")}
     <button class="pk-btn pk-btn--plain" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) + `<div data-list>${loadingPanel()}</div>`;
  const box = qs("[data-list]", el);
  const date = bindJump(el, async (day) => { if (block && block.jump) await block.jump(day); });
  const opts = {
    open: { mode: "open", device: true, emptyTitle: "Keine offenen Alarme", emptyText: "Alles im grünen Bereich – oder quittiert." },
    acked: { mode: "acked", device: true, emptyTitle: "Nichts quittiert", emptyText: "Hier stehen die offenen Alarme, um die sich schon jemand kümmert. „Aufheben“ macht sie wieder offen." },
    all: { mode: "all", device: true, moved: (page, jumped) => { url(page); if (!jumped) date.value = ""; }, emptyTitle: "Noch keine Alarme", emptyText: "Hier steht später, wann welcher Check auffällig war." },
  };
  const bind = () => qsa("[data-t]", el).forEach((b) => b.onclick = () => {
    tab = b.dataset.t;
    qsa("[data-t]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    first = 1;
    url(1);
    date.value = "";
    qs("[data-jump-box]", el).hidden = tab !== "all";
    box.innerHTML = loadingPanel();
    block = null;
    load().catch(toastErr);
  });
  // the tab counts follow the overview (the bell's data)
  const drawSegs = () => { const s0 = qs("[data-segs]", el); if (s0 && !s0.contains(document.activeElement)) { s0.innerHTML = segs(); bind(); } };
  const load = async () => {
    const mine = tab; // a late answer must not replace the list of another tab
    if (!state.ov) await loadOverview().catch(() => {}); // the device types
    const r = await alertsBlock(box, `state=${mine}`, { ...opts[mine], page: first }, () => alive() && tab === mine);
    if (tab === mine) block = r;
    loadOverview().catch(() => {});
  };
  const onOverview = () => { if (alive()) drawSegs(); else document.removeEventListener("pk95-overview", onOverview); };
  document.addEventListener("pk95-overview", onOverview);
  bind();
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => (block ? block.refresh() : load()));
  await load();
  every(30000, token, async () => { if (block) { await block.tick(); await loadOverview().catch(() => {}); } });
};
