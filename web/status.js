// Status page: the public page behind /status/<token> loads /api/status/<token> every minute
// and renders it into #stp. setup.js reuses PK95Status.render for the preview on "Statusseite".
"use strict";
(function () {
  const ICONS = {
    check: "M4.5 12.75l6 6 9-13.5",
    warn: "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z",
    info: "M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z",
    wrench: "M21.75 6.75a4.5 4.5 0 01-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 11-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 016.336-4.486l-3.276 3.276a3.004 3.004 0 002.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852z",
  };
  const icon = (name) => `<svg class="pk-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const p2 = (x) => String(x).padStart(2, "0");
  const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const NNBSP = " ";

  const dateText = (d, year) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${year ? d.getFullYear() : ""}`;
  const clock = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  const fmtTime = (ts) => { const d = new Date(ts * 1000); return `${dateText(d, true)}, ${clock(d)} Uhr`; };
  // "14:05 Uhr" today, else "13.11., 22:10 Uhr"
  function fmtShort(ts) {
    const d = new Date(ts * 1000);
    return sameDay(d, new Date()) ? `${clock(d)} Uhr` : `${dateText(d)}, ${clock(d)} Uhr`;
  }
  // "Sa, 15.11. 22:00–02:00 Uhr" (an end on the next day is clear from the times)
  function fmtRange(s, e) {
    const a = new Date(s * 1000), b = new Date(e * 1000);
    const head = `${WD[a.getDay()]}, ${dateText(a, a.getFullYear() !== new Date().getFullYear())}`;
    if (sameDay(a, b) || (e - s < 86400 && b.getHours() * 60 + b.getMinutes() <= a.getHours() * 60 + a.getMinutes())) return `${head} ${clock(a)}–${clock(b)} Uhr`;
    return `${head} ${clock(a)} Uhr bis ${WD[b.getDay()]}, ${dateText(b)} ${clock(b)} Uhr`;
  }
  function fmtDur(s) {
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))}${NNBSP}Min.`;
    if (s < 86400) return `${(s / 3600).toFixed(1).replace(".", ",")}${NNBSP}Std.`;
    const d = Math.round(s / 86400);
    return `${d} ${d === 1 ? "Tag" : "Tage"}`;
  }
  const dayLabel = (iso) => { const [y, m, d] = String(iso).split("-"); return `${d}.${m}.${y}`; };
  const pct = (v) => (v >= 99.995 ? "100" : v.toFixed(2).replace(".", ",")) + NNBSP + "%";

  const TONES = { ok: "green", warn: "yellow", crit: "red", maint: "yellow" }; // the colours of the package
  const BANNER_ICON = { ok: "check", warn: "warn", crit: "warn", maint: "wrench", unknown: "info" };
  const NOTICE = { info: "Hinweis", warn: "Einschränkung", crit: "Störung" };

  // period of the history: [heading, left end of the axis, right end]
  const RANGES = { "1h": ["Letzte Stunde", "vor 1 Stunde", "Jetzt"], "24h": ["Letzte 24 Stunden", "vor 24 Stunden", "Jetzt"], "30d": ["Letzte 30 Tage", "vor 30 Tagen", "Heute"] };
  // "14.11.2026" for a day, "14:00–14:30 Uhr" (with the date when not today) for a shorter bar
  function barLabel(b) {
    if (b.day) return dayLabel(b.day);
    const a = new Date(b.from * 1000), e = new Date(b.to * 1000);
    return `${sameDay(a, new Date()) ? "" : dateText(a) + ", "}${clock(a)}–${clock(e)} Uhr`;
  }

  function bars(c, range) {
    let crit = 0, warn = 0, down = 0, limited = 0;
    const cells = (c.history || []).map((d) => {
      let t = barLabel(d) + ": ";
      down += d.down || 0; limited += d.limited || 0;
      if (d.state === "none") t += "keine Daten";
      else if (d.state === "crit") { crit++; t += `Störung, ${fmtDur(d.down)}`; }
      else if (d.state === "warn") { warn++; t += `eingeschränkt, ${fmtDur(d.limited)}`; }
      else t += "ohne Störung";
      return `<span class="${TONES[d.state] || ""}" data-pk-tip="${esc(t)}"></span>`;
    }).join("");
    const label = `Verlauf, ${range[0]}: ${crit ? `Störung, zusammen ${fmtDur(down)}` : "keine Störung"}${warn ? `, eingeschränkt, zusammen ${fmtDur(limited)}` : ""}`;
    return `<div class="pk-history" role="img" aria-label="${esc(label)}">${cells}</div>`;
  }

  function component(c, range, preview) {
    const sub = c.since ? `seit ${fmtShort(c.since)}` : c.until ? `bis ${fmtShort(c.until)}` : "";
    return `<li>
      <div class="mo-status__head">
        <div><h3>${esc(c.name)}</h3>${c.note ? `<div class="pk-muted">${esc(c.note)}</div>` : ""}
          ${preview ? `<div class="pk-muted">${c.members ? `${c.members} ${c.members === 1 ? "Gerät" : "Geräte"}${c.units ? ` · ${c.units} ${c.units === 1 ? "Check" : "Checks"}` : ""}` : "Keine aktiven Geräte"}</div>` : ""}</div>
        <div><span class="pk-badge${TONES[c.state] ? " pk-badge--" + TONES[c.state] : ""}">${esc(c.text)}</span>${sub ? `<div class="pk-muted pk-small">${esc(sub)}</div>` : ""}</div>
      </div>
      ${bars(c, range)}
      <div class="mo-status__axis"><span>${range[1]}</span><span>${c.availability != null ? `${pct(c.availability)} verfügbar` : ""}</span><span>${range[2]}</span></div>
    </li>`;
  }

  const panel = (title, list) => `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">${title}</h2></div><ul class="mo-status__list">${list.join("")}</ul></section>`;

  function maintenance(list) {
    if (!list || !list.length) return "";
    return panel("Wartungsarbeiten", list.map((m) => `<li>
      <div class="mo-status__head"><h3>${esc(m.name)}</h3><span class="pk-badge pk-badge--${m.running ? "yellow" : "blue"}">${m.running ? "Läuft" : "Geplant"}</span></div>
      <div>${esc(fmtRange(m.start, m.end))}</div>
      ${m.note ? `<div class="pk-muted">${esc(m.note)}</div>` : ""}
      ${m.components && m.components.length ? `<div class="pk-muted">Betrifft: ${m.components.map(esc).join(", ")}</div>` : ""}
    </li>`));
  }

  // render draws status s into el. opts.preview adds the device counts and leaves out the
  // title and footer; opts.stale marks data that could not be refreshed.
  function render(el, s, opts = {}) {
    const range = RANGES[s.range] || RANGES["30d"], n = s.notice;
    el.classList.add("pk-stack", "mo-status");
    el.innerHTML = `${opts.preview ? "" : `<header class="pk-pagehead"><div><h1>${esc(s.title || "Systemstatus")}</h1>${s.intro ? `<p class="mo-prewrap">${esc(s.intro)}</p>` : ""}</div></header>`}
      <div class="pk-panel mo-status__all${TONES[s.state] ? " mo-status__all--" + TONES[s.state] : ""}" role="status">${icon(BANNER_ICON[s.state] || "info")}<b>${esc(s.text)}</b></div>
      ${n ? `<div class="pk-note${{ warn: " pk-note--yellow", crit: " pk-note--red" }[n.level] || ""}"><div><b>${NOTICE[n.level] || "Hinweis"}</b><span class="mo-prewrap">${esc(n.text)}</span>${n.at ? `<div class="pk-small">${esc(fmtTime(n.at))}</div>` : ""}</div></div>` : ""}
      ${(s.components || []).length ? panel(`Dienste · ${range[0]}`, s.components.map((c) => component(c, range, opts.preview))) : ""}
      ${maintenance(s.maintenance)}
      ${opts.preview ? "" : `<footer class="pk-muted pk-small">Stand: ${esc(fmtTime(s.updated))} · aktualisiert sich jede Minute${opts.stale ? " · <b>Verbindung unterbrochen – zeigt den letzten Stand</b>" : ""}</footer>`}`;
  }

  window.PK95Status = { render };

  // ---- the public page ----
  const root = document.getElementById("stp");
  if (!root) return;
  const token = location.pathname.split("/").filter(Boolean)[1] || "";
  let last = null, timer = null;
  const message = (title, text) => `<div class="pk-empty">${icon("info")}<div><h1>${esc(title)}</h1><p>${esc(text)}</p></div></div>`;
  async function load() {
    let stale = false;
    try {
      const r = await fetch(`/api/status/${encodeURIComponent(token)}`, { cache: "no-store", headers: { Accept: "application/json" } });
      if (r.status === 404) {
        clearInterval(timer);
        document.title = "Statusseite nicht gefunden";
        root.innerHTML = message("Diese Statusseite gibt es nicht", "Der Link ist falsch oder nicht mehr gültig, oder die Statusseite ist ausgeschaltet.");
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      last = await r.json();
    } catch (e) {
      stale = true;
      if (!last) {
        root.innerHTML = message("Statusseite nicht erreichbar", "Bitte in ein paar Minuten erneut versuchen.");
        return;
      }
    }
    document.title = `${last.title ? last.title + " – " : ""}Systemstatus`;
    render(root, last, { stale });
  }
  load();
  timer = setInterval(load, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && last) load(); });
})();
