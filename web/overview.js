// The overview: problems first, then key figures.
"use strict";

// ---------- overview ----------

// The overview answers one question first: what is broken. On top a notice with the worst open problem,
// then two groups of status cards: devices (online, offline) and services (OK, warning, critical). A card
// is filled with its colour, one with nothing to report stays white. An offline device is counted as a
// device, its services are left out. Below them the outlook (backups, storage, expiry, updates), then the
// problems, which offline, warning and critical filter, and the last events.
const DASH_EVENTS = 15; // events shown before "Alle Ereignisse"; open problems are always all there
// tileHTML is a key figure: a link to its page, or with only a filter button. word = the value is text.
function tileHTML({ href, only, on, off, ic, tone: t = "", value, label, word, hint = "" }) {
  const inner = `<span class="${tone("pk-tile__icon", t)}">${icon(ic)}</span><span><b${word ? ' class="mo-word"' : ""}>${value}</b><small>${label}</small></span>`;
  if (!href && !only) return `<div class="pk-tile">${inner}</div>`;
  return href ? `<a class="pk-tile" href="${href}" data-go>${inner}</a>`
    : `<button class="pk-tile" type="button" data-only="${only}" aria-pressed="${!!on}" ${off ? "disabled" : ""} ${hint ? `data-pk-tip="${esc(hint)}"` : ""}>${inner}</button>`;
}
// statHTML is a status card: a link to its page, or with only a filter button; without a tone it has no colour.
function statHTML({ href, only, on, off, ic, tone: t = "", value, word, sub, hint = "" }) {
  const inner = `${icon(ic)}<b>${value}</b><span>${word}<small>${sub}</small></span>`;
  return href ? `<a class="${tone("pk-stat", t)}" href="${href}" data-go>${inner}</a>`
    : `<button class="${tone("pk-stat", t)}" type="button" data-only="${only}" aria-pressed="${!!on}" ${off ? "disabled" : ""} ${hint ? `data-pk-tip="${esc(hint)}"` : ""}>${inner}</button>`;
}
// the row of cards below the status cards: did the backups run, what runs out next, pending updates.
// A field leads to its page and is gray as long as there is nothing to do; without data it is missing.
function outlookRow(o) {
  const days = (n) => `${n} ${n === 1 ? "Tag" : "Tage"}`, inDays = (n) => `${n} ${n === 1 ? "Tag" : "Tagen"}`;
  const tile = (href, ic, label, state, value, sub, more = 0) => `<a class="${tone("pk-outlook__card", { crit: "red", warn: "yellow" }[state])}" href="${href}" data-go data-pk-tip="${esc(`${sub}${more ? `, ${more} weitere` : ""}`)}">${icon(ic)}<span><small>${label}</small><b>${value}${more ? ` <i>+${more}<span class="pk-sr"> weitere</span></i>` : ""}</b><small>${esc(sub)}</small></span></a>`;
  const tiles = [], b = o.backups, st = o.storage, ex = o.expiry, u = o.updates;
  if (b) {
    const rest = [b.crit && b.warn ? `${int(b.warn)} ${b.warn === 1 ? "Warnung" : "Warnungen"}` : "", `${int(b.ok)} von ${int(b.total)} OK`].filter(Boolean).join(" · ");
    tiles.push(tile("/backups", "archive", "Sicherungen", b.state, b.crit ? `${int(b.crit)} fehlgeschlagen` : b.warn ? `${int(b.warn)} ${b.warn === 1 ? "Warnung" : "Warnungen"}` : b.ok === b.total ? "Alle OK" : "Nichts offen", rest));
  }
  const what = (r) => `${r.device} · ${r.name}`, handled = (n) => `${int(n)} quittiert oder nur Anzeige`;
  if (st) {
    const r = st.next, d = r && Math.round(r.days);
    tiles.push(r ? tile("/expiry", "database", "Speicher", st.state, d < 1 ? "voll in unter einem Tag" : `voll in ${inDays(d)}`, what(r), int(st.more))
      : tile("/expiry", "database", "Speicher", "", st.handled ? "Nichts offen" : "Nichts läuft voll", st.handled ? handled(st.handled) : "in den nächsten 90 Tagen"));
  }
  if (ex) {
    const r = ex.next, d = r && Math.round(r.days);
    tiles.push(r ? tile("/expiry", "calendar", "Ablaufdaten", ex.state, d < 0 ? `seit ${inDays(-d)} abgelaufen` : d === 0 ? "läuft heute ab" : `noch ${days(d)}`, what(r), int(ex.more))
      : tile("/expiry", "calendar", "Ablaufdaten", "", ex.handled ? "Nichts offen" : "Kein Datum bekannt", ex.handled ? handled(ex.handled) : `${int(ex.total)} überwacht`));
  }
  if (u) {
    const n = int(u.pending), todo = u.state === "warn" || u.state === "crit";
    tiles.push(tile("/updates", "shield", "Updates", u.state, n ? `${n} ${n === 1 ? "System" : "Systeme"} offen` : todo ? "Bitte prüfen" : "Alle aktuell",
      u.security ? `${int(u.security)} mit Sicherheitsupdates` : n ? `von ${int(u.total)}, keine Sicherheitsupdates` : todo ? "Neustart, Fehler oder lange nicht gepatcht" : `${int(u.total)} ${u.total === 1 ? "System" : "Systeme"}`));
  }
  return tiles.length ? `<nav class="pk-outlook" aria-label="Sicherungen, Speicher, Ablaufdaten und Updates">${tiles.join("")}</nav>` : "";
}

// ovFrame is what the overview says above its content: when it was checked last, that notifications
// fail (the monitoring itself has a problem: everything may look green while no alert arrives) and
// what is neither good nor bad.
function ovFrame(r) {
  const t = r.totals || {}, failed = r.notify_failed || [], lastPoll = (r.devices || []).reduce((a, d) => Math.max(a, d.last_poll || 0), 0);
  const notice = failed.length ? callout("red", `Benachrichtigungen kommen nicht an: ${failed.map((f) => f.channel).join(", ")}`,
    failed.map((f) => `${failed.length > 1 ? `<b>${esc(f.channel)}</b> ` : ""}Seit ${esc(fmtTime(f.since))}: ${esc(f.error)}`).join("<br>"), `<a class="pk-btn pk-btn--plain pk-btn--small" href="/settings#notify" data-go>Einstellungen prüfen</a>`) : r.mail_key_ends ? callout("yellow", "Der Schlüssel für E-Mails über Microsoft 365 läuft ab", `Er gilt bis zum ${esc(graphDay(r.mail_key_ends))}. Danach kommt keine E-Mail mehr an.`, `<a class="pk-btn pk-btn--plain pk-btn--small" href="/settings#notify" data-go>Neuen Schlüssel holen</a>`) : "";
  const noData = int(t.devices) - int(t.online) - int(t.devices_offline) - int(t.maintenance);
  const more = [
    noData > 0 ? `<span data-pk-tip="Noch nicht abgefragt oder noch keine Meldung seit dem Start">${plural(noData, "Gerät", "Geräte")} ohne Daten</span>` : "",
    int(t.checks_unknown) ? `<span data-pk-tip="Dienste ohne aktuelle Werte">${plural(int(t.checks_unknown), "Dienst", "Dienste")} ohne Werte</span>` : "",
    int(t.maintenance) ? `<a href="/devices?state=maintenance" data-go>${plural(int(t.maintenance), "Gerät", "Geräte")} in Wartung</a>` : "",
    int(t.disabled) ? `<a href="/devices?state=disabled" data-go>${plural(int(t.disabled), "Gerät", "Geräte")} deaktiviert</a>` : "",
  ].filter(Boolean);
  return { notice, sub: `${state.instance ? esc(state.instance) + " · " : ""}<span data-pk-tip="${esc(fmtTime(lastPoll, true))}">Zuletzt geprüft ${esc(fmtAgo(lastPoll))}</span>`,
    meta: more.length ? `<p class="pk-muted mo-counts">${more.join("")}</p>` : "" };
}
const ovActions = (custom) => `<button class="pk-iconbtn" type="button" data-refresh data-pk-tip="Aktualisieren" aria-label="Aktualisieren">${icon("refresh")}</button>${custom ? `<button class="pk-btn pk-btn--plain" type="button" data-b-edit>${icon("pencil")} Anpassen</button>` : ""}<button class="pk-btn mo-need-admin" type="button" data-add>${icon("plus")} Gerät hinzufügen</button>`;

// HOME is the dashboard shown as the overview once somebody has arranged it their own way
// (internal/core/boards.go); until then, and without devices, it is the built-in page.
const HOME = "home";
let homeEdit = false; // open it in edit mode, once
async function customizeHome() {
  const tiles = await templateTiles(OVERVIEW_TILES, { devices: [], folders: [] });
  try { await PUT("/api/dashboards/" + HOME, { name: "Übersicht", rev: 0, tiles }); }
  catch (e) { if (e.status !== 409) throw e; } // somebody else was faster: go on with theirs
  homeEdit = true;
  await render();
}

PAGES["/"] = async (el, token) => {
  el.innerHTML = pageHead("Übersicht", "Lade …");
  const [bl, ov] = await Promise.all([GET("/api/dashboards"), Date.now() - state.ovAt > 5000 || !state.ov ? loadOverview() : state.ov]);
  if (token !== pageToken) return;
  if ((bl.dashboards || []).some((b) => b.id === HOME) && (ov.devices || []).length) {
    boardEdit = homeEdit ? HOME : ""; homeEdit = false;
    return boardPage(el, token, true);
  }
  let evFilter = lsGet("pk95mon-dash-ev") === "warn" ? "warn" : "all";
  let only = "", ackedOpen = false; // filter ("offline", "warn", "crit"), acknowledged part
  const draw = async (fresh) => {
    const r = fresh || Date.now() - state.ovAt > 5000 || !state.ov ? await loadOverview() : state.ov;
    if (token !== pageToken) return;
    const devs = r.devices || [], alerts = r.alerts || [];
    const head = (sub) => pageHead("Übersicht", sub, ovActions(devs.length));
    if (!devs.length) {
      el.innerHTML = head("Noch nichts eingerichtet.") +
        empty("Noch keine Geräte", "Proxmox VE (über die API), SNMP-Geräte wie Switches, USVs und Drucker sowie Netzwerk-Checks fügst du hier hinzu. Linux- und Windows-Server meldest du mit dem Agent an.",
          `<div class="pk-actions"><button class="pk-btn mo-need-admin" type="button" data-add2>${icon("plus")} Gerät hinzufügen</button><a class="pk-btn pk-btn--plain" href="/agents" data-go>${icon("download")} Agent installieren</a></div>`, "server") +
        `<div class="pk-panel mo-need-admin"><div class="pk-panel__head"><h2 class="pk-panel__title">Erste Schritte</h2></div><ol class="mo-steps">
          <li><span><b>Proxmox VE</b> – API-Token anlegen (nur Leserechte) und über „Gerät hinzufügen“ eintragen. Knoten, VMs, Container, Speicher, Platten, Updates und Sicherungen werden dann überwacht.</span></li>
          <li><span><b>Server mit dem Agent</b> – unter <a href="/agents" data-go>Agents</a> den Befehl für Linux oder Windows kopieren und auf dem Server ausführen.</span></li>
          <li><span><b>Netzwerk</b> – Switches, USV und Drucker per SNMP, Websites und Dienste per Ping, HTTP, TCP, DNS oder TLS.</span></li>
          <li><span><b>Benachrichtigungen</b> unter <a href="/settings#notify" data-go>Einstellungen → Benachrichtigungen</a> einrichten – per E-Mail, Telegram oder Push.</span></li></ol></div>`;
      qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => addDevice());
      qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
      return;
    }
    const t = r.totals || {}, offline = r.offline || [], problems = r.problems || [], infos = r.infos || [], recent = r.recent || [];
    // acknowledged problems count as OK: they are listed apart (green "Quittiert"), not as errors
    const open = problems.filter((p) => !p.acked), ackedProb = problems.filter((p) => p.acked);
    const openOff = offline.filter((p) => !p.acked), ackedOff = offline.filter((p) => p.acked);
    const nCrit = open.filter((p) => p.state === "crit").length, nWarn = open.length - nCrit;
    if (only && !{ offline: offline.length, warn: nWarn, crit: nCrit }[only]) only = "";
    // the open alert of a line (device and check), to acknowledge it from here
    const alertOf = new Map(alerts.map((a) => [`${a.device_id}|${a.check_key}`, a]));
    const ackBtn = (p) => { const a = alertOf.get(`${p.device_id}|${p.key}`); return a && !a.acked_by ? `<button class="pk-iconbtn" type="button" data-pk-tip="Quittieren" aria-label="${esc(`${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name} quittieren`)}" data-ack="${esc(a.id)}" data-ack-label="${esc(`${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name}`)}">${icon("check")}</button>` : ""; };
    const filter = (key, t, ic, n, word, sub) => statHTML({ only: key, on: only === key, off: !n, ic, tone: t, value: n, word, sub, hint: only === key ? "Wieder alle Probleme zeigen" : `Nur „${word}“ zeigen` });
    const nOff = int(t.offline), offAtt = nOff - int(t.devices_offline);
    const offSub = [ackedOff.length ? `${ackedOff.length === nOff ? "" : ackedOff.length + " "}quittiert` : "", offAtt > 0 ? `${offAtt} angehängt` : ""].filter(Boolean).join(", ") || "nicht erreichbar";
    const good = (n, word, sub) => statHTML({ href: "/devices", ic: "check", tone: n ? "green" : "", value: n, word, sub });
    const stats = `<div class="pk-stats">
      <section><h2>${plural(int(t.devices), "Gerät", "Geräte")}</h2><div>
        ${good(int(t.online), "Online", "erreichbar")}
        ${filter("offline", openOff.length ? "red" : "", "power", nOff, "Offline", offSub)}</div></section>
      <section><h2>${plural(int(t.checks), "Dienst", "Dienste")}</h2><div>
        ${good(int(t.checks_ok), "OK", "in Ordnung")}
        ${filter("warn", nWarn ? "yellow" : "", "warn", nWarn, "Warnung", "beobachten")}
        ${filter("crit", nCrit ? "red" : "", "x", nCrit, "Kritisch", "mit Fehler")}</div></section></div>`;
    const frame = ovFrame(r);

    // a problem as a table line; an acknowledged one says who acknowledged it instead of the button
    const HEAD = ["Zustand", "Gerät", "Problem", "Seit"];
    const line = (p, done) => {
      const off = p.key === "reach", a = alertOf.get(`${p.device_id}|${p.key}`), href = problemHref(p);
      const what = off ? "Offline" : p.state === "crit" ? "Kritisch" : "Warnung", name = off ? "Gerät nicht erreichbar" : p.name;
      const note = done ? `<small>${what}, quittiert${a && a.acked_by ? ` von ${esc(a.acked_by)} ${esc(ackWhen(a))}` : ""}</small>${ackNoteHTML(a)}` : "";
      return `<tr class="mo-rowlink" data-href="${href}"><td data-value="${off ? 0 : { crit: 1, warn: 2 }[p.state] || 3}">${done ? pill("Quittiert", "green") : off ? pill("Offline", "red") : sevPill(p.state)}</td>
        <td><span class="pk-withicon">${icon(devIcon({ icon: p.icon, type: p.device_type }))}<a href="/devices/${enc(p.device_id)}" data-go>${esc(p.device)}</a></span></td>
        ${problemTd(href, name, p.message, note)}
        ${td("Seit", `<span data-pk-tip="Seit ${esc(fmtTime(p.since, true))}${p.last_ok ? `, letzter Kontakt ${esc(fmtTime(p.last_ok, true))}` : ""}">${esc(fmtSince(p.since))}</span>`, "pk-nowrap", -int(p.since))}<td class="pk-table__act">${done ? "" : ackBtn(p)}</td></tr>`;
    };
    const shown = (offs, probs) => [...(!only || only === "offline" ? offs : []), ...probs.filter((p) => !only || p.state === only)];
    // offline devices first, then critical, then warnings; at the end what is only worth knowing
    const rank = (p) => (p.key === "reach" ? 0 : p.state === "crit" ? 1 : 2);
    const lines = shown(openOff, open).sort((a, b) => rank(a) - rank(b)), acked = shown(ackedOff, ackedProb), info = only ? [] : infos;
    // each kind under its own heading; with a filter there is only one, the title names it
    const groups = [["Offline", "red", lines.filter((p) => rank(p) === 0)], ["Kritisch", "red", lines.filter((p) => rank(p) === 1)], ["Warnung", "yellow", lines.filter((p) => rank(p) === 2)], ["Info", "blue", info]]
      .filter(([, , l]) => l.length).map(([title, tone, l]) => ({ title: only ? "" : title, tone, rows: l.map((p) => line(p, false)) }));
    const sum = [openOff.length ? `${openOff.length} offline` : "", nCrit ? `${nCrit} kritisch` : "", nWarn ? plural(nWarn, "Warnung", "Warnungen") : ""].filter(Boolean).join(", ");
    // the worst open problem as a notice on top, with the button that leads to it
    const worst = [...openOff, ...open].sort((a, b) => rank(a) - rank(b))[0];
    const alarm = worst && rank(worst) < 2 ? callout("red", worst.key === "reach" ? `${worst.device} antwortet nicht` : `${worst.device}: ${worst.name}`,
      `${esc(worst.message || "")}${worst.message ? " " : ""}<span class="pk-muted">Seit ${esc(fmtTime(worst.since))}${sum.includes(",") || openOff.length + nCrit > 1 ? `. Insgesamt offen: ${sum}.` : "."}</span>`, `<a class="pk-btn pk-btn--plain pk-btn--small" href="${problemHref(worst)}" data-go>Ansehen</a>`) : "";
    const probPanel = `<section class="pk-panel pk-panel--flush" aria-label="Offene Probleme"><div class="pk-panel__head"><h2 class="pk-panel__title">${{ offline: "Geräte offline", warn: "Warnungen", crit: "Kritisch" }[only] || "Offene Probleme"} <span class="pk-muted pk-small">${only ? lines.length || acked.length : esc(sum)}</span></h2>
        <div class="pk-actions">${only ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-only="">${icon("x")} Filter aufheben</button>` : `<a class="pk-btn pk-btn--plain pk-btn--small" href="/alerts" data-go>Alle Alarme</a>`}</div></div>
        ${lines.length || only ? "" : `<p class="mo-none">${icon("check")} <b>Alles in Ordnung.</b> ${acked.length ? "Es gibt keine offenen Probleme." : "Alle Geräte sind erreichbar, kein Dienst hat ein Problem."}</p>`}
        ${groups.length ? tableOf("problems", HEAD, groups) : ""}</section>
        ${acked.length ? foldPanel({ id: "acked", title: "Quittiert", count: acked.length, open: ackedOpen || (only && !lines.length), attrs: "data-acked", body: tableOf("acked", HEAD, acked.map((p) => line(p, true))) }) : ""}`;
    const evList = recent.filter((ev) => evFilter === "all" || ["warning", "critical"].includes(ev.severity));
    const evPanel = `<section class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Letzte 12 Stunden <span class="pk-muted pk-small">${evList.length}</span></h2>
        <div class="pk-actions"><div class="pk-segments" role="group" aria-label="Ereignisse filtern">${[["all", "Alle"], ["warn", "Nur Probleme"]].map(([k, l]) => `<button type="button" data-evf="${k}" aria-pressed="${evFilter === k}">${l}</button>`).join("")}</div><a class="pk-btn pk-btn--plain pk-btn--small" href="/events" data-go>Alle Ereignisse</a></div></div>
        ${evList.length ? evenRows(tableOf("dash-events", ["Ereignis", "Zustand", "Meldung", "Zeit"], evList.slice(0, DASH_EVENTS).map(dashEvent))) : `<p class="mo-none">${recent.length ? "Keine Warnungen oder Fehler in den letzten 12 Stunden." : "In den letzten 12 Stunden ist nichts passiert."}</p>`}</section>`;

    keepView(el, () => { el.innerHTML = head(frame.sub) + frame.notice + alarm + stats + frame.meta + outlookRow(r.outlook || {}) + probPanel + evPanel; });
    // redraw after a click and keep the keyboard focus on the control (or on the first badge button)
    const redraw = async (sel) => { await draw(false); const x = qs(sel, el) || qs("button[data-only]:not(:disabled)", el); if (x) x.focus({ preventScroll: true }); };
    qsa("[data-only]", el).forEach((b) => b.onclick = () => { const prev = only; only = b.dataset.only === only ? "" : b.dataset.only; redraw(`[data-only="${only || prev}"]`); });
    const ad = qs("[data-acked]", el);
    if (ad) qs("summary", ad).onclick = () => { ackedOpen = !ad.open; }; // not ontoggle: a filter opens it too
    qsa("[data-evf]", el).forEach((b) => b.onclick = () => { evFilter = b.dataset.evf; lsSet("pk95mon-dash-ev", evFilter); redraw(`[data-evf="${evFilter}"]`); });
    qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
    qs("[data-add]", el).onclick = () => addDevice();
    qs("[data-b-edit]", el).onclick = (e) => run(e.currentTarget, customizeHome);
    bindAck(el, () => draw(true));
    bindRowLinks(el);
  };
  await draw(false);
  every(15000, token, () => draw(false));
};
