// Reports, events, updates, backups, expiry dates and system logs.
"use strict";

// ---------- reports (availability, GET /api/report) ----------
const RPERIODS = [["7d", "7 Tage"], ["30d", "30 Tage"], ["month", "Dieser Monat"], ["lastmonth", "Letzter Monat"], ["custom", "Zeitraum"]];
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// reportRange returns [from, to) in unix seconds; custom "to" is the last day (inclusive).
function reportRange(p, from, to) {
  const now = new Date(), sec = (d) => Math.floor(d.getTime() / 1000);
  switch (p) {
    case "7d": return [sec(now) - 7 * 86400, sec(now)];
    case "month": return [sec(new Date(now.getFullYear(), now.getMonth(), 1)), sec(now)];
    case "lastmonth": return [sec(new Date(now.getFullYear(), now.getMonth() - 1, 1)), sec(new Date(now.getFullYear(), now.getMonth(), 1))];
    case "custom": {
      const a = from ? new Date(from + "T00:00") : new Date(now.getTime() - 30 * 86400e3);
      const b = to ? new Date(to + "T00:00") : dayStart(now);
      b.setDate(b.getDate() + 1);
      return [sec(a), sec(b)];
    }
  }
  return [sec(now) - 30 * 86400, sec(now)];
}
const fmtDay = (ts) => new Date(ts * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
// fmtAvail: "99,95 %" – never rounds a gap up to 100 %.
function fmtAvail(v) {
  if (!isNum(v)) return "—";
  if (v >= 100) return "100" + NNBSP + "%";
  return (Math.floor(v * 100) / 100).toFixed(2).replace(".", ",") + NNBSP + "%";
}
const availTone = (v) => (!isNum(v) || v >= 99.9 ? "" : v >= 99 ? "yellow" : "red");
const durOrDash = (s) => (s > 0 ? esc(fmtUptime(s)) : DASH);
const zeroOr = (n) => (n ? String(n) : '<span class="pk-muted">0</span>');
const availBar = (v) => `<div class="pk-usage"><div class="${tone("pk-bar", availTone(v))}" style="--pk-value:${isNum(v) ? Math.max(0, Math.min(100, v)).toFixed(2) : 0}%"><span></span></div><span>${fmtAvail(v)}</span></div>`;
// statTiles: the key figures above a list, [label, value, sub, tone, symbol]. sub is a few words: the
// numbers stand on one line whatever its length, but a long one makes all tiles high.
const statTiles = (list) => `<div class="pk-grid mo-tiles">${list.map(([label, value, sub, t, ic]) => tileHTML({ ic, tone: t, value, label: `<span class="mo-tiles__name">${esc(label)}</span>${sub}` })).join("")}</div>`;
// listPanel: a table in its card, with a title and what stands beside it.
const listPanel = (title, actions, body, foot = "") => `<section class="pk-panel pk-panel--flush">${title ? `<div class="pk-panel__head"><h2 class="pk-panel__title">${esc(title)}</h2>${actions ? `<div class="pk-actions">${actions}</div>` : ""}</div>` : ""}${body}${foot ? `<div class="pk-panel__foot"><span>${foot}</span></div>` : ""}</section>`;
const filterSeg = (label, attr, cur, list) => `<div class="pk-segments" role="group" aria-label="${esc(label)}">${list.map(([k, l, n]) => `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}">${esc(l)}${n === undefined ? "" : ` (${n})`}</button>`).join("")}</div>`;
const ackOr = (r) => (r.acked ? pill("Quittiert", "green") : statePill(r.state));
const clamped = (text) => (text ? `<div class="mo-cell"><span class="pk-clamp" data-pk-tip="${esc(text)}">${esc(text)}</span></div>` : "—"); // two lines at most
const stateVal = (r) => 9 - (r.acked ? 0 : RANK[r.state] || 0); // problems come first

PAGES["/reports"] = async (el, token) => {
  const q = new URLSearchParams(location.search);
  let p = RPERIODS.some(([k]) => k === q.get("p")) ? q.get("p") : "30d";
  let cFrom = q.get("from") || isoDay(new Date(Date.now() - 30 * 86400e3)), cTo = q.get("to") || isoDay(new Date());
  let seq = 0;
  el.innerHTML = pageHead("Berichte", "Verfügbarkeit, Ausfälle und Beeinträchtigungen aller Geräte in einem Zeitraum – zum Drucken oder als PDF speichern.",
    `<button class="pk-btn pk-btn--plain" type="button" data-print>${icon("printer")} Drucken / PDF</button>`) +
    `<div class="pk-actions mo-noprint">${filterSeg("Zeitraum", "data-p", p, RPERIODS)}
      <div class="pk-actions" data-custom ${p === "custom" ? "" : "hidden"}><div class="mo-jump"><input class="pk-input" type="date" data-from value="${esc(cFrom)}" aria-label="Von"></div><span class="pk-muted">bis</span><div class="mo-jump"><input class="pk-input" type="date" data-to value="${esc(cTo)}" aria-label="Bis"></div></div></div>
    <div class="pk-stack" data-rep>${loadingPanel()}</div>`;
  const box = qs("[data-rep]", el);
  const syncUrl = () => {
    const u = new URLSearchParams({ p });
    if (p === "custom") { u.set("from", cFrom); u.set("to", cTo); }
    history.replaceState({}, "", "/reports?" + u);
  };
  const draw = (r) => {
    const devs = r.devices || [];
    const period = `${fmtDay(r.from)} – ${fmtDay(r.to - 1)}`;
    // counted: a business-critical check was critical by itself (a guest: an outage, else an
    // impairment); a warning, a value above a threshold or a check that is not business-critical is a note
    const kind = (d, c) => c.counted > 0 ? pill(d.guest ? "Ausfall" : "Beeinträchtigung", "red")
      : !c.critical ? `<span data-pk-tip="Nicht betriebskritisch, einstellbar auf der Seite des Checks">${pill("Hinweis")}</span>`
      : c.crit > 0 ? `<span data-pk-tip="Kritisch nur durch einen Schwellwert (z. B. CPU, Arbeitsspeicher, Platte)">${pill("Hinweis: Schwellwert")}</span>` : pill("Hinweis");
    const detail = (d, i) => d.checks.length ? tableOf("report-" + i, ["Check", "Einstufung", "#Alarme", "#Kritisch", "#Warnung", "#Längster"], d.checks.map((c) =>
      `<tr><td><a href="${checkPath(d.id, c.key)}" data-go>${esc(c.name)}</a></td>${td("Einstufung", kind(d, c))}${td("Alarme", String(c.alerts), "pk-table__num")}${td("Kritisch", durOrDash(c.crit), "pk-table__num", c.crit)}${td("Warnung", durOrDash(c.warn), "pk-table__num", c.warn)}${td("Längster", durOrDash(c.longest), "pk-table__num", c.longest)}</tr>`), false)
      : `<p class="mo-none">Keine Alarme der Checks, ${d.outages ? "nur Ausfälle der Erreichbarkeit." : "alles in Ordnung."}</p>`;
    const has = (d) => d.checks.length || d.outages;
    const subOf = (d) => [d.guest ? `${guestLabel(d.guest)} auf ${d.host}` : TYPE_LABELS[d.type] || d.type, d.guest ? "" : d.group, d.enabled ? "" : "deaktiviert", d.covered < r.to - r.from - 60 ? `erfasst seit ${fmtDay(r.to - d.covered)}` : ""].filter(Boolean).join(", ");
    const rows = devs.map((d, i) => `<tr><td><a href="${d.guest ? checkPath(d.id, d.guest) : `/devices/${enc(d.id)}`}" data-go><b>${esc(d.name)}</b></a><small class="pk-break--any">${esc(subOf(d))}</small></td>
      ${td("Verfügbarkeit", availBar(d.availability), "", d.availability)}
      ${td("Ausfälle", zeroOr(d.outages), "pk-table__num")}${td("Ausfallzeit", durOrDash(d.downtime) + (d.impaired ? `<small class="pk-alt-1280">beeinträchtigt ${esc(fmtUptime(d.impaired))}</small>` : ""), "pk-table__num", d.downtime)}${td("Längster Ausfall", durOrDash(d.longest), "pk-table__num pk-col-1440", d.longest)}
      ${td("Beeinträchtigt", durOrDash(d.impaired) + (d.impairments ? `<small>${d.impairments}-mal</small>` : ""), "pk-table__num pk-col-1280", d.impaired)}${td("Hinweise", zeroOr(d.notes), "pk-table__num pk-col-800")}
      <td class="pk-table__act">${has(d) ? `<button class="pk-iconbtn" type="button" data-rp-more="${i}" data-pk-tip="Einzelheiten" aria-label="Einzelheiten zu ${esc(d.name)}">${icon("list")}</button>` : ""}</td></tr>`);
    // more shows the checks of a device; its problems are notes on a test system: mark the device
    // (model.Device.Test) or the guest (Impact)
    const more = (d, i) => {
      const dl = openDialog(dialogHTML({ title: d.name,
        body: `<p class="pk-muted">${esc(subOf(d))}, ${esc(period)}</p>${detail(d, i)}${can("admin") ? `<div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-rp-test>${d.test ? "Doch betriebskritisch" : "Als Testsystem markieren"}</button>
          <span class="pk-muted">${d.test ? "Zählt zurzeit nur als Hinweis." : d.guest ? `Dann zählt ein Stillstand dieser ${esc(guestLabel(d.guest))} nur als Hinweis.` : "Dann zählen Ausfälle und Fehler des Geräts nur als Hinweis."}</span></div>` : ""}`,
        foot: '<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>' }), "pk-dialog--wide");
      qsa("[data-go]", dl).forEach((a) => a.addEventListener("click", () => dl.close()));
      const b = qs("[data-rp-test]", dl);
      if (b) b.onclick = () => run(b, async () => {
        const cur = (await GET(`/api/devices/${enc(d.id)}`)).device;
        if (d.guest) {
          // back to the default (guests are business-critical by kind), unless a pattern says otherwise
          const rest = setImpact(cur.impact || [], d.guest, "");
          cur.impact = !d.test ? setImpact(rest, d.guest, "low") : impactMode(rest, d.guest) === "low" ? setImpact(rest, d.guest, "high") : rest;
        }
        else cur.test = !d.test;
        await PUT(`/api/devices/${enc(d.id)}`, cur);
        dl.close();
        await load();
      }, "Gespeichert.");
    };
    const worst = devs.filter((d) => d.availability < 100).length, nGuests = devs.filter((d) => d.guest).length, nDevs = devs.length - nGuests;
    const impaired = r.impaired > 0 ? esc(fmtUptime(r.impaired)) : "0";
    box.innerHTML = `<h1 class="mo-printonly">PK95 Monitoring${r.instance ? ", " + esc(r.instance) : ""}: Verfügbarkeitsbericht ${esc(period)}</h1>
      <p class="pk-muted">Zeitraum ${esc(fmtTime(r.from, true))} bis ${esc(fmtTime(r.to, true))}, ${plural(nDevs, "Gerät", "Geräte")}${nGuests ? ` und ${nGuests} VMs, Container und UniFi-Geräte` : ""}, erstellt ${esc(fmtTime(nowSec(), true))}${r.instance ? `, ${esc(r.instance)}` : ""}</p>
      ${statTiles([
        ["Verfügbarkeit", fmtAvail(r.availability), worst ? `${worst} von ${plural(devs.length, "System", "Systemen")} betroffen` : "alles ohne Ausfall", availTone(r.availability) || "green", "chart"],
        ["Ausfälle", String(r.outages || 0), r.outages ? `zusammen ${esc(fmtUptime(r.downtime))}` : "keine", r.outages ? "red" : "", "x"],
        ["Beeinträchtigungen", String(r.impairments || 0), r.impairments ? `zusammen ${impaired}` : "keine", r.impairments ? "yellow" : "", "warn"],
        ["Hinweise", String(r.notes || 0), "zählen nicht zur Verfügbarkeit", "", "info"]])}
      ${devs.length ? listPanel("", "", tableOf("report", ["Gerät", "Verfügbarkeit", "#Ausfälle", "#Ausfallzeit", "#Längster Ausfall@1440", "#Beeinträchtigt@1280", "#Hinweise@800"], rows))
        : `<div class="pk-panel">${empty("Keine Geräte im Zeitraum", "Geräte erscheinen ab dem Tag, an dem sie angelegt wurden.", "", "chart")}</div>`}
      <div class="mo-printonly">${devs.map((d, i) => (has(d) ? `<h2>${esc(d.name)}</h2>${detail(d, "p" + i)}` : "")).join("")}</div>
      <details class="mo-more"><summary>So wird die Verfügbarkeit berechnet</summary><div class="pk-stack mo-prose">
        <p>Verfügbarkeit ist der Anteil der Zeit, in der das Gerät erreichbar war und kein betriebskritischer Check durch einen Fehler kritisch war (Beeinträchtigung). VMs, Container und UniFi-Geräte stehen in eigenen Zeilen: Ist eine betriebskritische VM gestoppt oder ein Access Point getrennt, ist das ihr Ausfall, nicht der des Hosts.</p>
        <p>Betriebskritisch sind von sich aus Erreichbarkeit, Dienste, Datenbankserver, VMs, Container, Verbindungen, Internet und VPN. Testsysteme und Unwichtiges stellt man auf der Seite des Checks auf „Nicht betriebskritisch“.</p>
        <p>Warnungen (z. B. Speicher fast voll), Werte über einem Schwellwert (CPU, Arbeitsspeicher, Platte) und Checks, die nicht betriebskritisch sind, stehen als Hinweise im Bericht, senken die Verfügbarkeit aber nicht. Was erst während einer Wartung ausfällt, zählt als verfügbar, ein Ausfall von davor zählt weiter.</p>
        <p>Nicht enthalten sind deaktivierte Geräte und solche mit „Keine Alarme“${r.left_out ? ` (zurzeit ${plural(r.left_out, "Gerät", "Geräte")})` : ""}. Alarme werden 400 Tage aufbewahrt.</p></div></details>`;
    qsa("[data-rp-more]", box).forEach((b) => b.onclick = () => more(devs[+b.dataset.rpMore], b.dataset.rpMore));
  };
  const load = async () => {
    const my = ++seq;
    const [a, b] = reportRange(p, cFrom, cTo);
    if (b <= a) { box.innerHTML = callout("yellow", "Zeitraum prüfen", "Das Ende muss nach dem Beginn liegen."); return; }
    box.innerHTML = loadingPanel();
    try {
      const r = await GET(`/api/report?from=${a}&to=${b}`);
      if (token === pageToken && my === seq) draw(r);
    } catch (e) { if (token === pageToken && my === seq) box.innerHTML = callout("red", "Bericht nicht möglich", esc(e.message)); }
  };
  qsa("[data-p]", el).forEach((b) => b.onclick = () => {
    p = b.dataset.p;
    qsa("[data-p]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    qs("[data-custom]", el).hidden = p !== "custom";
    syncUrl(); load();
  });
  const fromI = qs("[data-from]", el), toI = qs("[data-to]", el);
  fromI.onchange = toI.onchange = () => { cFrom = fromI.value; cTo = toI.value; if (cFrom && cTo) { syncUrl(); load(); } };
  // printing shows the details of every device with problems
  qs("[data-print]", el).onclick = () => window.print();
  await load();
};

// ---------- events ----------
PAGES["/events"] = async (el, token) => {
  const SEVS = [["", "Alle"], ["warning", "Ab Warnung"], ["critical", "Nur Kritisch"]];
  const open = new Set(); // ids of the open events, kept across the refresh
  const p0 = new URLSearchParams(location.search);
  let sev = SEVS.some(([k]) => k === p0.get("severity")) ? p0.get("severity") : "";
  el.innerHTML = pageHead("Ereignisse", "Was der Server beobachtet hat: Alarme, „Wieder OK“, neue Agents, Verbindungsprobleme und Systemmeldungen. Benachrichtigungen dafür stellst du unter Einstellungen ein.",
    `<div class="pk-segments" role="group" aria-label="Schweregrad">${SEVS.map(([k, l]) => `<button type="button" data-sev="${k}" aria-pressed="${k === sev}">${l}</button>`).join("")}</div>${jumpField()}
     <button class="pk-btn pk-btn--plain" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) + `<div data-list>${loadingPanel()}</div>`;
  const box = qs("[data-list]", el);
  const toggle = (tr) => {
    const id = Number(tr.dataset.ev), on = !open.has(id), det = tr.nextElementSibling;
    if (on) open.add(id); else open.delete(id);
    if (det && det.hasAttribute("data-ev-more")) det.hidden = !on;
    // the same state as eventsTable draws: the arrow turns, a long text shows in full
    qs("[data-ev-open]", tr).setAttribute("aria-expanded", on);
    qs("[data-ev-body]", tr).className = on ? "mo-prewrap" : "mo-clamp";
  };
  const pl = pagedList(box, { url: () => `/api/events?severity=${enc(sev)}`, key: "events", noun: "Ereignisse", alive: () => token === pageToken,
    html: (list, foot) => eventsTable(list, open, foot), emptyHTML: () => empty("Keine Ereignisse", "", "", "bell"),
    moved: (page, jumped) => {
      const u = new URLSearchParams();
      if (sev) u.set("severity", sev);
      if (page > 1) u.set("page", page);
      history.replaceState({}, "", "/events" + (u.toString() ? "?" + u : ""));
      if (!jumped) date.value = "";
    },
    bind: () => qsa("tr[data-ev-can]", box).forEach((tr) => tr.onclick = (e) => {
      if (!e.target.closest("[data-ev-open]") && (e.target.closest("a, button") || String(getSelection() || ""))) return;
      toggle(tr);
    }) });
  const date = bindJump(el, pl.jump);
  qsa("[data-sev]", el).forEach((b) => b.onclick = () => {
    sev = b.dataset.sev;
    qsa("[data-sev]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    box.innerHTML = loadingPanel();
    pl.load(1).catch(toastErr);
  });
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, pl.refresh);
  if (!state.ov) await loadOverview().catch(() => {}); // the device types
  await pl.load(Math.max(1, parseInt(p0.get("page"), 10) || 1));
  every(30000, token, pl.tick);
};

// ---------- update overview ----------
// UPD_SOURCES: whose updates can be monitored (settings.updates): key, label, hint.
const UPD_SOURCES = [["windows", "Windows", "Alle Windows-Rechner mit Agent."],
  ["linux", "Linux", "Alle Linux-Rechner mit Agent, auch Proxmox-Hosts mit Agent."],
  ["proxmox", "Proxmox-Knoten", "Über die Proxmox-API."]];
// set: the settings; next to the sources it chooses whether updates to install are an information or a warning.
function updateSourcesDialog(set, done) {
  const cur = set.updates || {}, below = findThr(belowGlobal(set), UPD_PENDING), thr = findThr(set.thresholds, UPD_PENDING) || below;
  const secBelow = findThr(belowGlobal(set), UPD_SECURITY), mode = updMode(thr, findThr(set.thresholds, UPD_SECURITY) || secBelow);
  return formDialog({
    title: "Updates überwachen", button: "Speichern", cls: "",
    text: "Kümmert sich ein Patch-Management um die Updates, schalte sie hier aus. Dann gibt es dafür keine Anzeige und keine Alarme mehr – auch nicht für einen ausstehenden Neustart nach Updates.",
    fields: [...UPD_SOURCES.map(([k, l, h]) => ({ name: k, label: l, type: "checkbox", value: cur[k], hint: h, wide: true })),
      { name: "pending", label: "Offene Updates melden als", type: "select", value: mode, wide: true,
        options: [["info", "Nur Info – kein Alarm, auch nicht bei Sicherheitsupdates"], ["sec", "Info – nur Sicherheitsupdates als Warnung"], ["warn", "Warnung – Alarm schon ab einem offenen Update"], ...(mode === "own" ? [["own", `Eigener Schwellwert – ${thrText(thr)}`]] : [])],
        hint: "Gilt für alle Geräte, auch für Firewalls. Für ein einzelnes Gerät stellst du es auf der Seite seines Update-Checks um. Ein nötiger Neustart, fehlgeschlagene Updates und zu lange keine Installation (Windows) warnen weiterhin." }],
    submit: async (v) => {
      const body = { updates: Object.fromEntries(UPD_SOURCES.map(([k]) => [k, !!v[k]])) };
      if (v.pending !== mode) {
        const list = (await GET("/api/settings")).thresholds; // the current ones: they may have changed since the page was opened
        body.thresholds = setUpdMode(list, "", v.pending, !!secBelow && !secBelow.disabled, true);
        if (v.pending !== "warn" && pendingMode(below) === "info") body.thresholds = setPending(body.thresholds, UPD_PENDING, "");
      }
      const r = await PUT("/api/settings", body);
      const back = UPD_SOURCES.some(([k]) => r.updates[k] && !cur[k]);
      toast(back ? "Gespeichert – eingeschaltete Systeme erscheinen mit ihrer nächsten Meldung." : "Gespeichert.");
      done();
    },
  });
}

PAGES["/updates"] = async (el, token) => {
  const UF_KEY = "pk95mon-upd-filter";
  let filter = ["open", "all"].includes(lsGet(UF_KEY)) ? lsGet(UF_KEY) : "todo";
  const want = location.hash.slice(1); // a link names the filter that lists what was clicked
  if (["todo", "open", "all"].includes(want)) filter = want;
  const [data, set] = await Promise.all([GET("/api/updates"), GET("/api/settings")]);
  if (token !== pageToken) return;
  const rows = data.rows || [], watch = set.updates || {};
  const off = UPD_SOURCES.filter(([k]) => !watch[k]).map(([, l]) => l), allOff = off.length === UPD_SOURCES.length;
  const offText = off.length > 1 ? `${off.slice(0, -1).join(", ")} und ${off[off.length - 1]}` : off[0] || "";
  const n = (v) => (v == null ? null : Math.round(v));
  const open = (r) => (n(r.pending) || 0) > 0;
  const todo = (r) => !["ok", "info"].includes(r.state) || r.reboot || (n(r.security) || 0) > 0 || (n(r.failed) || 0) > 0;
  const count = (f) => rows.filter(f).length;
  const sec = count((r) => (n(r.security) || 0) > 0), reboot = count((r) => r.reboot), old = count((r) => (n(r.age) ?? 0) >= 35), failed = count((r) => (n(r.failed) || 0) > 0);
  const draw = () => {
    const list = filter === "todo" ? rows.filter(todo) : filter === "open" ? rows.filter(open) : rows;
    const body = list.map((r) => {
      const pend = n(r.pending), secN = n(r.security), age = n(r.age), fail = n(r.failed), path = checkPath(r.device_id, r.check_key);
      const what = r.titles ? esc(r.titles) : esc(r.message);
      return `<tr class="mo-rowlink" data-href="${path}"><td><a href="${path}" data-go>${oneName(r.check_key === "updates" ? r.device : r.device + ", " + r.name.replace(/^Updates /, ""))}</a>${oneLine([r.platform || TYPE_LABELS[r.type] || r.type, r.group].filter(Boolean).join(", "))}</td>
        ${td("Zustand", ackOr(r), "", stateVal(r))}
        ${td("Ausstehend", pend == null ? DASH : zeroOr(pend) + (secN ? ` ${pill(`${secN} Sicherheit`, "yellow")}` : ""), "pk-table__num", pend ?? "")}
        ${td("Letzte Installation", r.last_install ? `${esc(r.last_install.slice(0, 10))}<small${age >= 35 ? ' class="mo-red"' : ""}>vor ${age} ${age === 1 ? "Tag" : "Tagen"}</small>` : DASH, "pk-nowrap pk-col-800", age ?? "")}
        ${td("Fehlgeschlagen", fail == null ? DASH : fail ? `<span class="mo-red">${fail}</span>` : zeroOr(0), "pk-table__num pk-col-1280", fail ?? "")}
        ${td("Neustart", r.reboot ? pill("Erforderlich", "yellow") : DASH, "", r.reboot ? 0 : 1)}
        ${td("Ausstehende Updates", `<span class="mo-clamp" data-pk-tip="${what}">${what}</span>`, "pk-col-1280")}</tr>`;
    });
    qs("[data-ulist]", el).innerHTML = list.length
      ? listPanel("", "", evenRows(tableOf("updates", ["System", "Zustand", "#Ausstehend", "Letzte Installation@800", "#Fehlgeschlagen@1280", "Neustart", "Ausstehende Updates@1280"], body, false)),
        `${list.length} von ${rows.length} Systemen. Windows meldet die letzte Installation (ohne Defender-Signaturen) und fehlgeschlagene Updates, Linux und Proxmox nur die ausstehenden.`)
      : `<div class="pk-panel">${empty(rows.length ? "Kein Handlungsbedarf" : allOff ? "Updates werden nicht überwacht" : "Noch keine Daten", !rows.length && allOff ? "Windows, Linux und Proxmox sind ausgeschaltet. Einschalten kannst du sie oben unter „Überwachung einstellen“." : rows.length ? "Alle Systeme sind aktuell: keine Sicherheitsupdates, keine Fehler, kein Neustart offen." : "Agents und Proxmox-Knoten melden ihre Updates, sobald sie verbunden sind (Windows sucht alle 6 Stunden).", "", "shield")}</div>`;
    bindRowLinks(qs("[data-ulist]", el));
    qsa("[data-uf]", el).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.uf === filter)));
  };
  el.innerHTML = pageHead("Updates", "Update-Stand aller Windows- und Linux-Server, Proxmox-Knoten und Firewalls.", `<button class="pk-btn pk-btn--plain" type="button" data-upd-set>${icon("cog")} Überwachung einstellen</button>`) +
    (off.length && rows.length ? `<p class="pk-muted pk-small">Nicht überwacht: ${esc(offText)}.</p>` : "") +
    (!rows.length && allOff ? `<div data-ulist></div>` : `${statTiles([
      ["Sicherheitsupdates offen", sec, `von ${rows.length} Systemen`, sec ? "yellow" : "green", "shield"],
      ["Neustart erforderlich", reboot, "nach installierten Updates", reboot ? "yellow" : "green", "restore"],
      ["Länger als 35 Tage nicht gepatcht", old, "seit der letzten Installation", old ? "red" : "green", "clock"],
      ["Fehlgeschlagene Updates", failed, "in den letzten 30 Tagen", failed ? "red" : "green", "x"]])}
    <div class="pk-actions">${filterSeg("Filter", "data-uf", filter, [["todo", "Handlungsbedarf", count(todo)], ["open", "Offene Updates", count(open)], ["all", "Alle", rows.length]])}</div>
    <div data-ulist></div>`);
  qs("[data-upd-set]", el).onclick = () => updateSourcesDialog(set, () => { if (token === pageToken) render(); });
  qsa("[data-uf]", el).forEach((b) => b.onclick = () => { filter = b.dataset.uf; lsSet(UF_KEY, filter); history.replaceState({}, "", "/updates"); draw(); });
  draw();
};

// ---------- backups ----------
const BAK_KINDS = { guest: "Proxmox – Gast", tasks: "Proxmox – Sicherungsaufgaben", job: "Veeam-Job", group: "PBS – Sicherungsgruppe", pbsjob: "PBS – Job", verify: "PBS – Verifizierung", log: "Systemprotokoll" };
const BAK_SERVER_TYPES = ["veeam", "pbs"];
const BAK_JOB_KINDS = ["job", "pbsjob"]; // shown in the jobs table, not with the backups
const JOB_RUNS = 10;
const RUN_WORDS = { ok: "erfolgreich", warn: "mit Warnungen", crit: "fehlgeschlagen" };
// jobRunBars: the latest runs of a backup job (index ji in the jobs list) as bars like an uptime
// monitor – oldest left, empty slots while a job has fewer runs; time, duration and result as
// tooltip; a click opens the run (runDialog).
function jobRunBars(runs, ji) {
  const list = (runs || []).slice(-JOB_RUNS);
  const tip = (r) => [fmtTime(r.start, true), r.end > r.start ? fmtUptime(r.end - r.start) : "", r.msg].filter(Boolean).join(" · ");
  const counts = Object.keys(RUN_WORDS).map((k) => [list.filter((r) => r.state === k).length, RUN_WORDS[k]]).filter(([n]) => n);
  const label = list.length ? `Letzte ${list.length} ${list.length === 1 ? "Lauf" : "Läufe"}: ${counts.map(([n, w]) => `${n} ${w}`).join(", ")}` : "Noch keine Läufe";
  return `<div class="mo-runs" role="group" aria-label="${esc(label)}">${'<span class="mo-run mo-run--none"></span>'.repeat(JOB_RUNS - list.length)}${list.map((r, i) => `<button type="button" class="mo-run mo-run--${RUN_WORDS[r.state] ? r.state : "unknown"}" data-run="${ji}:${i}" data-pk-tip="${esc(tip(r))}" aria-label="${esc(`Lauf ${tip(r)}, Einzelheiten`)}"></button>`).join("")}</div>`;
}

// runDialog shows one run of a backup job: times, result and – Proxmox – every guest with its
// result from the task logs, failed ones first.
const RUN_ITEM_RANK = { crit: 0, warn: 1, unknown: 2, ok: 3 };
function runDialog(j, r) {
  const items = (r.items || []).map((x, i) => ({ ...x, i })).sort((a, b) => (RUN_ITEM_RANK[a.state] ?? 2) - (RUN_ITEM_RANK[b.state] ?? 2) || a.i - b.i);
  const bad = items.filter((x) => x.state !== "ok").length, nodes = new Set(items.map((x) => x.node || "")).size > 1;
  const kv = [["Beginn", fmtTime(r.start, true)], ["Ende", r.end ? fmtTime(r.end, true) : "läuft noch"], ["Dauer", r.end > r.start ? fmtUptime(r.end - r.start) : "—"],
    ["Ergebnis", r.msg || RUN_WORDS[r.state] || "unbekannt"], ...(items.length ? [["Gäste", `${items.length}${bad ? `, davon ${bad} fehlgeschlagen` : ", alle erfolgreich"}`]] : [])];
  const table = items.length ? tableOf("run", ["Gast", "Zustand", ...(nodes ? ["Knoten"] : []), "#Dauer"], items.map((x) =>
      `<tr><td><b>${esc(x.name)}</b>${x.msg ? `<small>${esc(x.msg)}</small>` : ""}</td>${td("Zustand", statePill(x.state), "", 9 - (RANK[x.state] || 0))}${nodes ? td("Knoten", esc(x.node || "—")) : ""}${td("Dauer", x.secs ? esc(fmtUptime(x.secs)) : DASH, "pk-table__num pk-nowrap", x.secs || 0)}</tr>`), false)
    : j.type === "proxmox" ? `<p class="pk-muted">Für diesen Lauf liegen die Aufgabenprotokolle noch nicht vor, sie werden nach und nach gelesen.</p>` : "";
  const d = openDialog(dialogHTML({ title: j.name,
    body: `<p>${statePill(r.state)} <span class="pk-muted">Lauf vom ${esc(fmtTime(r.start, true))}, ${esc(j.device)}${j.target ? `, Ziel ${esc(j.target)}` : ""}</span></p>${factsHTML(kv.map(([k, v]) => [k, esc(v)]))}${table}`,
    foot: `<a class="pk-btn pk-btn--plain mo-foot-left" href="${checkPath(j.device_id, j.check_key)}" data-go>Zum Check</a><button class="pk-btn pk-btn--plain" type="button" data-pk-close>Schließen</button>` }), "pk-dialog--wide");
  qs("[data-go]", d).addEventListener("click", () => d.close());
}

PAGES["/backups"] = async (el, token) => {
  const BF_KEY = "pk95mon-bak-filter";
  let filter = lsGet(BF_KEY) === "all" ? "all" : "todo";
  let data = await GET("/api/backups");
  if (token !== pageToken) return;
  every(60000, token, async () => { data = await GET("/api/backups"); if (token === pageToken) draw(); });
  const reload = async () => { data = await GET("/api/backups"); if (token === pageToken) draw(); };
  const draw = () => {
    const rows = data.rows || [], stores = data.storages || [], servers = data.servers || [], jobs = data.jobs || [];
    const backups = rows.filter((r) => !BAK_JOB_KINDS.includes(r.kind));
    const source = (r) => `<a class="pk-clamp pk-clamp--1 mo-full" href="/devices/${enc(r.device_id)}" data-go data-pk-tip="${esc(r.device)}">${esc(r.device)}</a>`;
    const live = (r) => !r.acked && !r.mode;
    const failed = rows.filter((r) => r.state === "crit" && live(r)).length, warned = rows.filter((r) => r.state === "warn" && live(r)).length;
    const noJob = rows.filter((r) => /^In keinem Sicherungsjob/.test(r.message || "")).length, okN = rows.filter((r) => r.state === "ok").length;
    const todo = (r) => r.state !== "ok";
    const list = filter === "todo" ? backups.filter(todo) : backups;
    const age = (r) => {
      if (r.age == null) return DASH;
      const h = r.age, txt = h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`;
      const cls = r.kind === "guest" && h >= 30 ? (h >= 54 ? "mo-red" : "mo-yellow") : "";
      return `${r.last ? esc(fmtTime(r.last)) : ""}<small${cls ? ` class="${cls}"` : ""}>${txt}</small>`;
    };
    const quiet = (r) => (!r.acked && r.mode === "quiet" ? pill("Nur Anzeige") : ackOr(r));
    const msgOf = (r) => (r.state !== "ok" && r.message ? `<small>${esc(r.message)}</small>` : "");
    const subOf = (r, sub) => oneLine([r.state !== "ok" ? r.message : "", ...sub].filter(Boolean).join(" · ")); // what is wrong first
    const body = list.map((r) => {
      const path = checkPath(r.device_id, r.check_key);
      return `<tr class="mo-rowlink" data-href="${path}"><td><a href="${path}" data-go>${oneName(r.name)}</a>${subOf(r, [BAK_KINDS[r.kind] || r.kind, r.job_type])}</td>
        ${td("Zustand", quiet(r), "", stateVal(r))}
        ${td("Quelle", `${source(r)}${oneLine(r.group)}`, "pk-break--any")}
        ${td("Letzte Sicherung", age(r), "pk-nowrap", r.age ?? "")}
        ${td("Ergebnis", clamped(r.result), "pk-col-1280")}
        ${td("Ziel", clamped(r.target), "pk-col-800")}
        ${td("Größe", r.size ? esc(fmtBytes(r.size)) : DASH, "pk-table__num pk-nowrap pk-col-1280", r.size || 0)}
        ${td("Nächster Lauf", esc(r.next || "—"), "pk-nowrap pk-col-1440")}</tr>`;
    });
    const jobBody = jobs.map((j, ji) => {
      const path = checkPath(j.device_id, j.check_key);
      const sub = [j.type === "proxmox" ? "Proxmox-Sicherungsjob" : j.type === "veeam" ? j.job_type : "", j.selection && j.selection !== j.name ? j.selection : "", j.schedule ? `Zeitplan ${j.schedule}` : ""].filter(Boolean);
      return `<tr class="mo-rowlink" data-href="${path}"><td><a href="${path}" data-go>${oneName(j.name, !sub.length && (!j.enabled || j.state === "ok"))}</a>${j.enabled ? subOf(j, sub) : oneLine(sub.join(" · "))}</td>
        ${td("Zustand", j.enabled ? quiet(j) : pill("Aus"), "", j.enabled ? stateVal(j) : 10)}
        ${td("Quelle", source(j), "pk-col-800")}
        ${td("Letzter Lauf", j.last ? `${esc(fmtTime(j.last))}<small>${esc(fmtAgo(j.last))}</small>` : DASH, "pk-nowrap", j.last || 0)}
        ${td(`Letzte ${JOB_RUNS} Läufe`, jobRunBars(j.runs, ji), "", (j.runs || []).filter((x) => x.state !== "ok").length)}
        ${td("Ziel", clamped(j.target), "pk-col-1280")}
        ${td("Nächster Lauf", esc(j.next_ts ? fmtTime(j.next_ts, true) : j.next || "—"), "pk-nowrap pk-col-1280", j.next_ts || "")}</tr>`;
    });
    const html = pageHead("Sicherungen", "Sicherungsjobs mit ihren letzten Läufen, die letzte Sicherung jedes Proxmox-Gasts und der Backup-Server und die Sicherungsziele – was fehlschlägt oder zu alt ist, steht oben.",
      `<button class="pk-btn pk-btn--plain" type="button" data-bs-add="pbs">${icon("plus")} Proxmox Backup Server</button><button class="pk-btn" type="button" data-bs-add="veeam">${icon("plus")} Veeam-Server</button>`) +
      statTiles([
        ["Fehlgeschlagen", failed, "kritisch", failed ? "red" : "green", "x"],
        ["Warnungen", warned, "zu alt, mit Warnung, Lauf ausgefallen", warned ? "yellow" : "green", "warn"],
        ["Ohne Sicherungsjob", noJob, "Proxmox-Gäste", noJob ? "yellow" : "green", "archive"],
        ["In Ordnung", okN, `von ${rows.length} Sicherungen${rows.length > backups.length ? " und Jobs" : ""}`, "green", "check"]]) +
      (jobs.length ? listPanel("Jobs", `<ul class="mo-runlegend">${Object.keys(RUN_WORDS).map((k) => `<li><span class="mo-run mo-run--${k}"></span>${RUN_WORDS[k]}</li>`).join("")}</ul>`,
        evenRows(tableOf("backup-jobs", ["Job", "Zustand", "Quelle@800", "Letzter Lauf", `Letzte ${JOB_RUNS} Läufe`, "Ziel@1280", "Nächster Lauf@1280"], jobBody, false))) : "") +
      `<div class="pk-actions">${filterSeg("Filter", "data-bf", filter, [["todo", "Handlungsbedarf", backups.filter(todo).length], ["all", "Alle", backups.length]])}</div>` +
      (list.length ? listPanel("Sicherungen", "", evenRows(tableOf("backups", ["Sicherung", "Zustand", "Quelle", "Letzte Sicherung", "Ergebnis@1280", "Ziel@800", "#Größe@1280", "Nächster Lauf@1440"], body, false))) +
        `<details class="mo-more" data-keep="bak-help"><summary>Wann eine Sicherung auffällig ist</summary><div class="pk-stack mo-prose">
          <p>Proxmox: neueste Sicherung je Gast aus den Sicherungsspeichern. Warnung ab 30, kritisch ab 54 Stunden, änderbar unter „Schwellwerte“ (Messwert „backup.age“). Bei wöchentlichen Sicherungen am Gerät höher setzen.</p>
          <p>Größe: Ist eine Sicherung weniger als halb so groß wie üblich, ist das eine Warnung („backup.shrink“). Verglichen wird mit den Sicherungen davor auf demselben Speicher. Bei VMs auf einem Proxmox Backup Server zählt die Größe der Platten: Es fällt auf, wenn eine Platte fehlt, nicht, wenn darauf Daten fehlen.</p>
          <p>Dauer: Dauert eine Sicherung mindestens dreimal so lange wie üblich, steht das als Hinweis dabei, ohne Alarm.</p>
          <p>Veeam: letztes Ergebnis je Job, ein ausgefallener geplanter Lauf ist eine Warnung.</p>
          <p>Proxmox Backup Server: neueste Sicherung je Gruppe, fehlgeschlagene Verifizierung (kritisch), Verify-, Sync-, Prune- und Garbage-Collection-Jobs der letzten 7 Tage. Host-Sicherungen werden wie Gäste nach Alter bewertet.</p></div></details>`
        : `<div class="pk-panel">${empty(backups.length ? "Kein Handlungsbedarf" : "Noch keine Sicherungen", backups.length ? "Alle Sicherungen sind in Ordnung." : "Proxmox VE liefert die letzte Sicherung je Gast automatisch (der Token braucht dafür Leserechte auf die Sicherungsspeicher, Rolle PVEAuditor). Veeam-Server und Proxmox Backup Server fügst du oben rechts hinzu.", "", "archive")}</div>`) +
      (stores.length ? listPanel("Sicherungsziele", "", tableOf("backup-stores", ["Ziel", "Server", "Belegung", "#Frei"], stores.map((x) => `<tr class="mo-rowlink" data-href="${checkPath(x.device_id, x.check_key)}"><td><a href="${checkPath(x.device_id, x.check_key)}" data-go><b>${esc(x.name)}</b></a>${x.state !== "ok" ? ` ${statePill(x.state)}` : ""}</td>
          ${td("Server", esc(x.device), "pk-break--any")}${td("Belegung", x.usage != null ? pctBar(x.usage) : `<span class="pk-muted">${x.absent ? "nicht angesteckt" : "unbekannt"}</span>`, "", x.usage ?? "")}
          ${td("Frei", x.total != null && x.used != null ? `${esc(fmtBytes(Math.max(0, x.total - x.used)))}<small>von ${esc(fmtBytes(x.total))}</small>` : DASH, "pk-table__num pk-nowrap", x.total != null && x.used != null ? x.total - x.used : "")}</tr>`), false)) : "") +
      listPanel("Backup-Server", "", servers.length ? tableOf("backup-servers", ["Server", "Zustand", "Version@800", "Letzte Abfrage"], servers.map((v) => `<tr><td><a href="/devices/${enc(v.id)}" data-go><b>${esc(v.name)}</b></a><small><span class="pk-mono pk-nowrap">${esc(v.host)}</span>, ${esc(TYPE_LABELS[v.type] || v.type)}</small>${msgOf(v)}</td>
            ${td("Zustand", statePill(v.state), "", stateVal(v))}${td("Version", esc(v.version || "—"), "pk-col-800")}${td("Letzte Abfrage", v.last_poll ? esc(fmtAgo(v.last_poll)) : DASH, "pk-nowrap", v.last_poll || 0)}
            <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-vbr-poll="${esc(v.id)}" data-pk-tip="Jetzt abfragen" aria-label="${esc(v.name)} jetzt abfragen">${icon("refresh")}</button><button class="pk-iconbtn" type="button" data-vbr-edit="${esc(v.id)}" data-pk-tip="Bearbeiten" aria-label="${esc(v.name)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-vbr-del="${esc(v.id)}" data-pk-tip="Löschen" aria-label="${esc(v.name)} löschen">${icon("trash")}</button></td></tr>`))
        : empty("Kein Backup-Server", "Proxmox Backup Server über einen API-Token (Port 8007): Datastores, Sicherungsgruppen, Verifizierung und Jobs. Veeam Backup & Replication ab Version 12 über die REST-API (Port 9419): Jobs und Repositories.", "", "archive"));
    keepView(el, () => { el.innerHTML = html; });
    bindRowLinks(el);
    qsa("[data-run]", el).forEach((b) => b.onclick = () => {
      const [ji, ri] = b.dataset.run.split(":").map(Number), j = jobs[ji], r = j && (j.runs || []).slice(-JOB_RUNS)[ri];
      if (r) runDialog(j, r);
    });
    qsa("[data-bf]", el).forEach((b) => b.onclick = () => { filter = b.dataset.bf; lsSet(BF_KEY, filter); draw(); });
    qsa("[data-bs-add]", el).forEach((b) => b.onclick = () => deviceForm(null, b.dataset.bsAdd, reload));
    qsa("[data-vbr-edit]", el).forEach((b) => b.onclick = () => run(b, async () => editDevice(b.dataset.vbrEdit, reload)));
    qsa("[data-vbr-poll]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/devices/${enc(b.dataset.vbrPoll)}/poll`); await reload(); }, "Abgefragt."));
    qsa("[data-vbr-del]", el).forEach((b) => b.onclick = () => {
      const v = servers.find((x) => x.id === b.dataset.vbrDel);
      deleteDevice({ id: v.id, name: v.name, type: v.type }, reload);
    });
  };
  draw();
};

// ---------- certificate and domain expiry ----------
PAGES["/expiry"] = async (el, token) => {
  const data = await GET("/api/expiry");
  if (token !== pageToken) return;
  const rows = data.rows || [];
  const days = (r) => (r.days == null ? null : Math.round(r.days));
  const soon = (r, lim) => days(r) != null && days(r) < lim;
  const expired = rows.filter((r) => soon(r, 0)).length, in30 = rows.filter((r) => soon(r, 30) && !soon(r, 0)).length;
  const certs = rows.filter((r) => r.kind === "cert").length, doms = rows.filter((r) => r.kind === "domain").length, full = rows.filter((r) => r.kind === "storage").length;
  const apps = rows.filter((r) => r.kind === "app").length, lics = rows.filter((r) => r.kind === "license").length;
  const KIND_WORD = { cert: "Zertifikat", domain: "Domain", storage: "Speicher", app: "App-Geheimnis", license: "Abonnement" };
  const left = (r) => {
    const d = days(r);
    if (d == null) return '<span class="pk-muted">kein Datum</span>';
    const txt = r.kind === "storage" ? (d < 1 ? "voll in unter einem Tag" : `voll in ${d} ${d === 1 ? "Tag" : "Tagen"}`) :
      r.kind === "license" ? (d < 0 ? "beendet" : `endet in ${d} ${d === 1 ? "Tag" : "Tagen"}`) :
      d < 0 ? `seit ${-d} ${d === -1 ? "Tag" : "Tagen"} abgelaufen` : d === 0 ? "läuft heute ab" : `noch ${d} ${d === 1 ? "Tag" : "Tage"}`;
    return `<span class="${d < 14 ? "mo-red" : d < 30 ? "mo-yellow" : ""}">${txt}</span>`;
  };
  el.innerHTML = pageHead("Ablaufdaten", "Zertifikate, Domains, App-Geheimnisse und Abonnements von Microsoft 365 und Speicher, der bald voll ist – was als Nächstes abläuft, steht oben.") +
    statTiles([
      ["Abgelaufen", expired, "Zertifikate, Domains, Geheimnisse", expired ? "red" : "green", "x"],
      ["In den nächsten 30 Tagen", in30, "verlängern oder Platz schaffen", in30 ? "yellow" : "green", "calendar"],
      [apps + lics ? "Überwacht" : "Zertifikate und Domains", certs + doms + apps + lics, `${certs} Zertifikate, ${doms} Domains${apps + lics ? `, ${apps} App-Geheimnisse${lics ? `, ${lics} Abonnements` : ""}` : ""}`, "", "lock"],
      ["Speicher läuft voll", full, "in den nächsten 90 Tagen", full ? "yellow" : "green", "database"]]) +
    (rows.length ? listPanel("", "", evenRows(tableOf("expiry", ["Was", "Zustand", "Gerät", "Restlaufzeit", "Gültig bis@800", "Details@1280"], rows.map((r) => {
      const path = checkPath(r.device_id, r.check_key);
      return `<tr class="mo-rowlink" data-href="${path}"><td><a href="${path}" data-go>${oneName(r.name)}</a>${oneLine((KIND_WORD[r.kind] || KIND_WORD.cert) + (r.state !== "ok" ? `: ${r.message}` : ""))}</td>
        ${td("Zustand", ackOr(r), "", stateVal(r))}
        ${td("Gerät", `<span class="pk-clamp pk-clamp--1 mo-full" data-pk-tip="${esc(r.device)}">${esc(r.device)}</span>${oneLine(r.group)}`, "pk-break--any")}
        ${td("Restlaufzeit", left(r), "pk-nowrap", days(r) == null ? 1e6 : 5e5 + days(r))}
        ${td(r.kind === "storage" ? "Voll am" : "Gültig bis", `${r.until ? esc(r.until.slice(0, 10)) : DASH}${r.kind === "storage" ? "<small>Prognose</small>" : ""}`, "pk-nowrap pk-col-800", days(r) == null ? 1e6 : 5e5 + days(r))}
        ${td("Details", clamped(r.detail), "pk-col-1280")}</tr>`;
    }), false))) + `<details class="mo-more"><summary>Woher diese Daten kommen</summary><div class="pk-stack mo-prose">
        <p>Zertifikate prüfen HTTP(S)- und TLS-Checks, Domains der Check „Domain-Ablauf“ (unter Gerät → Bearbeiten → Netzwerk-Checks). Warnung ab 21 bzw. 30 Tagen, kritisch ab 7 bzw. 14 Tagen.</p>
        <p>Speicher: Prognose aus dem Trend der letzten 14 Tage (Festplatten, Proxmox-Speicher, ZFS, Repositories), Warnung unter 30, kritisch unter 7 Tagen.</p>
        <p>Microsoft 365: Geheimnisse und Zertifikate von App-Registrierungen (Warnung unter 30, kritisch unter 7 Tagen) sowie Testversionen und auslaufende Abonnements (14 bzw. 3 Tage).</p>
        <p>Alle Grenzen sind unter „Schwellwerte“ änderbar.</p></div></details>`
      : `<div class="pk-panel">${empty("Nichts läuft ab", "Zertifikate und Domains erscheinen hier, sobald ein Gerät einen Netzwerk-Check „HTTP(S)“, „TLS-Zertifikat“ oder „Domain-Ablauf“ hat. Speicher erscheint, wenn er nach dem Trend der letzten 14 Tage in weniger als 90 Tagen voll ist.", "", "calendar")}</div>`);
  bindRowLinks(el);
};

// ---------- system logs (Windows event log, Linux journal) ----------
const EV_LEVELS = [[1, "Kritisch"], [2, "Fehler"], [3, "Warnung"], [4, "Information"], [0, "Überwachung"]];
const LX_LEVELS = [[0, "Notfall"], [1, "Alarm"], [2, "Kritisch"], [3, "Fehler"], [4, "Warnung"], [5, "Hinweis"], [6, "Info"], [7, "Debug"]];
const OS_NAMES = { windows: "Windows", linux: "Linux" };
const ruleOS = (r) => (r && r.os === "linux" ? "linux" : "windows");
// evLinux: the event comes from the Linux journal.
const evLinux = (e) => e.log === "journal" || e.log === "kernel";
const evLevelName = (l, linux) => ((linux ? LX_LEVELS : EV_LEVELS).find(([v]) => v === l) || [0, linux ? "Info" : "Information"])[1];
const evLevelPill = (l, linux) => pill(evLevelName(l, linux), linux ? (l <= 3 ? "red" : l === 4 ? "yellow" : "") : l === 1 || l === 2 ? "red" : l === 3 ? "yellow" : "");
const evIDs = (s) => [...new Set(String(s || "").split(/[\s,;]+/).filter((x) => /^\d+$/.test(x)).map(Number))];
const evList = (s) => String(s || "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
const evFirstLine = (s) => String(s || "").trim().split(/\r?\n/)[0];
const evGlob = (p, s) => new RegExp("^" + String(p).toLowerCase().split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$").test(String(s || "").toLowerCase());
const evAlts = (t) => String(t || "").split("|").map((x) => x.trim()).filter(Boolean);
const evText = (msg, t) => !evAlts(t).length || evAlts(t).some((a) => String(msg || "").toLowerCase().includes(a.toLowerCase()));
const evSource = (p, e) => evGlob(p, e.src) || (!!e.unit && (evGlob(p, e.unit) || evGlob(p, String(e.unit).replace(/\.service$/, ""))));
// evIgnored: does an exception (the dialog's values) drop the event? (as eventrules.Ignored)
function evIgnored(ig, e) {
  if (!ig.source && !(ig.ids || []).length && !ig.text) return false;
  if (ig.source && !evSource(ig.source, e)) return false;
  if ((ig.ids || []).length && !ig.ids.includes(e.id)) return false;
  return evText(e.msg, ig.text);
}
function evIgnoreText(ig) {
  return [ig.source ? `Quelle ${ig.source}` : "", (ig.ids || []).length ? `ID ${ig.ids.join(", ")}` : "", ig.text ? `Text „${evAlts(ig.text).join("“ oder „")}“` : ""].filter(Boolean).join(" · ");
}

function evDescribe(r) {
  const linux = ruleOS(r) === "linux";
  const logs = linux ? ((r.logs || []).includes("kernel") && !(r.logs || []).includes("journal") ? "Kernel-Meldungen" : "Journal") : (r.logs || []).join(", ");
  return [logs, (r.sources || []).length ? `${r.sources.length === 1 ? "Quelle" : "Quellen"} ${r.sources.join(", ")}` : "",
    (r.ids || []).length ? `ID ${r.ids.join(", ")}` : "", (r.levels || []).map((l) => evLevelName(l, linux)).join(", "),
    r.text ? `Text „${evAlts(r.text).join("“ oder „")}“` : ""].filter(Boolean).join(" · ");
}
function evTrigger(r) {
  const h = int(r.hours || 24), w = h === 1 ? "in der letzten Stunde" : h > 24 && h % 24 === 0 ? `in ${h / 24} Tagen` : `in ${h} Std.`;
  const sev = r.severity === "crit" ? "kritisch" : "Warnung";
  return int(r.count || 1) <= 1 ? `jedes Ereignis ${w}: ${sev}` : `ab ${int(r.count)} Ereignissen ${w}: ${sev}`;
}

// eventTable renders events; with ignore every row gets an "Ignorieren" button.
function eventTable(events, { device = true, rule = true, ignore = false } = {}) {
  return evenRows(tableOf("eventlog", ["Zeit", device && "Gerät", rule && "Regel@1280", "Quelle@800", "Stufe", "Meldung"].filter(Boolean), events.map((e, i) => {
    const first = evFirstLine(e.msg), more = String(e.msg || "").trim() !== first || first.length > 90, lx = evLinux(e);
    const sub = lx ? [e.log === "kernel" ? "Kernel" : "", e.unit || ""].filter(Boolean).join(", ") || "Journal" : `ID ${int(e.id)}, ${e.log}`;
    const fk = esc([e.device_id, e.check_key, e.t, e.id, first].join("|")); // the event, however the list moves
    return `<tr><td class="pk-nowrap" data-value="${int(e.t)}">${esc(fmtTime(e.t))}<small>${esc(fmtAgo(e.t))}</small></td>
      ${device ? td("Gerät", `<a href="/devices/${enc(e.device_id)}" data-go>${esc(e.device)}</a>`) : ""}
      ${rule ? td("Regel", `<a href="${checkPath(e.device_id, e.check_key)}" data-go><span class="pk-clamp" data-pk-tip="${esc(e.rule)}">${esc(e.rule)}</span></a>`, "pk-col-1280") : ""}
      ${td("Quelle", `<div><span class="pk-clamp pk-clamp--1 mo-full" data-pk-tip="${esc(e.src)}">${esc(e.src)}</span>${oneLine(sub)}</div>`, "pk-col-800")}
      ${td("Stufe", evLevelPill(e.lvl, lx), "", lx ? int(e.lvl) : int(e.lvl) || 9)}
      ${td("Meldung", `${!e.msg ? DASH : more ? `<details data-keep="${fk}"><summary data-fk="msg:${fk}">${esc(first)}</summary><div class="mo-prewrap">${esc(e.msg)}</div></details>` : `<span class="pk-clamp mo-full">${esc(first)}</span>`}<small class="pk-alt-800">${esc(e.src)}, ${esc(sub)}</small>`, "mo-msg")}
      <td class="pk-table__act">${ignore ? `<button class="pk-iconbtn" type="button" data-ev-ign="${i}" data-fk="ign:${fk}" data-pk-tip="Ignorieren: diese und gleichartige Meldungen künftig nicht mehr zählen" aria-label="Ignorieren: ${esc(first)}">${icon("eye-off")}</button>` : ""}</td></tr>`;
  }), ignore ? undefined : false));
}

// eventRuleDialog edits a rule (r = null: new). save(body) stores it and may throw field errors.
// os fixes the system (a device's own rules); without it a new rule asks for it.
function eventRuleDialog(r, save, { scope = "", os = "" } = {}) {
  const isNew = !r;
  const fixed = os || (r ? ruleOS(r) : "");
  r = r || { enabled: true, os: os === "linux" ? "linux" : "", logs: os === "linux" ? ["journal"] : ["System"], sources: [], ids: [], levels: os === "linux" ? [0, 1, 2, 3] : [2], count: 1, hours: 24, severity: "warn" };
  // a new rule whose system is still open gets the defaults of each system: Fehler (Windows), 0–3 (Linux)
  const choose = isNew && !fixed;
  const chips = (list, attr, levels) => `<div class="pk-stack mo-checks">${list.map(([v, l]) => `<label class="pk-check"><input type="checkbox" ${attr} value="${v}" ${levels.includes(v) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;
  const lxLog = (r.logs || []).includes("kernel") && !(r.logs || []).includes("journal") ? "kernel" : "journal";
  return formDialog({
    title: isNew ? "Neue Regel" : `Regel „${r.name}“`,
    text: (scope ? esc(scope) + " " : "") + "Gezählt werden die Meldungen im Zeitraum, die zu <b>allen</b> ausgefüllten Filtern passen. Ausnahmen werden vorher abgezogen.",
    fields: [
      { name: "name", label: "Name", value: r.name, required: true, wide: true, placeholder: "z. B. SQL-Server-Fehler" },
      fixed ? { type: "html", name: "os_fixed", wide: true, html: `<span class="pk-label">System</span><div>${pill(OS_NAMES[fixed])}</div>` }
        : { name: "os", label: "System", type: "select", value: ruleOS(r), options: [["windows", "Windows – Ereignisanzeige"], ["linux", "Linux – systemd-Journal"]], wide: true },
      { name: "logs", label: "Protokolle", value: ruleOS(r) === "windows" ? (r.logs || []).join(", ") : "System", mono: true, wide: true, hintHTML: true,
        hint: "Mehrere mit Komma. <code>System</code>, <code>Application</code> (Anwendung), <code>Security</code> (Sicherheit) oder der Name eines Anwendungsprotokolls wie <code>Microsoft-Windows-Backup</code>." },
      { name: "lxlog", label: "Meldungen", type: "select", value: lxLog, options: [["journal", "Ganzes Journal"], ["kernel", "Nur Kernel-Meldungen (dmesg)"]], wide: true },
      { name: "sources", label: "Quellen", value: (r.sources || []).join(", "), mono: true, wide: true, hintHTML: true, hint: "Leer = jede Quelle." }, // the hint is set per system in show()
      { name: "ids", label: "Ereignis-IDs", value: (r.ids || []).join(", "), mono: true, placeholder: "z. B. 7, 11, 51", hint: "Leer = jede ID (höchstens 20)." },
      { name: "text", label: "Meldung enthält", value: r.text, placeholder: "optional", hintHTML: true, hint: "Mehrere Möglichkeiten mit <code>|</code> trennen, z. B. <code>Failed password|Invalid user</code>." },
      { type: "html", name: "levels", wide: true, html: `<span class="pk-label">Stufen</span><div data-lv-win>${chips(EV_LEVELS, "data-lvl-win", choose ? [2] : r.levels || [])}</div><div data-lv-lx>${chips(LX_LEVELS, "data-lvl-lx", choose ? [0, 1, 2, 3] : r.levels || [])}</div>
        <span class="pk-help" data-lv-hint></span><span class="pk-error" hidden></span>` },
      { name: "count", label: "Alarm ab Anzahl", type: "number", min: 1, max: 500, value: r.count || 1 },
      { name: "hours", label: "Im Zeitraum (Std.)", type: "number", min: 1, max: 720, value: r.hours || 24, hint: "Meldungen fallen danach wieder heraus." },
      { name: "severity", label: "Zustand bei Alarm", type: "select", value: r.severity || "warn", options: [["warn", "Warnung"], ["crit", "Kritisch"]] },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: r.enabled !== false, wide: true },
    ],
    extra: r.hint ? `<div class="pk-help"><b>Was tun bei Alarm:</b> ${esc(r.hint)}</div>` : "",
    onMount: (dl) => {
      const f = qs("form", dl);
      const curOS = () => fixed || formValues(f).os;
      const show = () => {
        const lx = curOS() === "linux";
        qs('[data-field="logs"]', dl).hidden = lx;
        qs('[data-field="ids"]', dl).hidden = lx;
        qs('[data-field="lxlog"]', dl).hidden = !lx;
        qs("[data-lv-win]", dl).hidden = lx;
        qs("[data-lv-lx]", dl).hidden = !lx;
        qs("[data-lv-hint]", dl).textContent = lx ? "Keine gewählt = jede Priorität. Kernel-Meldungen haben oft keine verlässliche Priorität – dafür besser „Meldung enthält“." : "Keine gewählt = jede Stufe. Ereignisse der Sicherheitsüberwachung (z. B. 4625) haben die Stufe „Überwachung“.";
        qs('[data-field="sources"] .pk-help', dl).innerHTML = lx ? "Kennung (<code>sshd</code>, <code>smartd</code>, <code>kernel</code>) oder systemd-Unit (<code>nginx.service</code>); <code>*</code> als Platzhalter. Leer = jede Quelle."
          : "Wie in der Ereignisanzeige unter „Quelle“, z. B. <code>disk</code>, <code>Service Control Manager</code>; <code>*</code> als Platzhalter. Leer = jede Quelle.";
      };
      const sel = qs('[name="os"]', dl);
      if (sel) sel.addEventListener("input", show);
      show();
    },
    submit: async (v, dl) => {
      const lx = (fixed || v.os) === "linux";
      const body = { ...r, os: lx ? "linux" : "", name: v.name.trim(), enabled: v.enabled, sources: evList(v.sources), text: v.text.trim(),
        logs: lx ? [v.lxlog] : evList(v.logs), ids: lx ? [] : evIDs(v.ids),
        levels: qsa(lx ? "[data-lvl-lx]:checked" : "[data-lvl-win]:checked", dl).map((x) => Number(x.value)), count: v.count || 1, hours: v.hours || 24, severity: v.severity };
      await save(body);
    },
  });
}

// eventIgnoreDialog adds an exception, prefilled from an event. devices: [{id, name}] to pick
// from (empty: only "all"); deviceId preselects one. events: shown events for the preview.
function eventIgnoreDialog(pre, { deviceId = "", devices = [], events = [], done }) {
  const scopes = [["", "Alle Geräte"], ...devices.map((d) => [d.id, `Nur ${d.name}`])];
  const lx = evLinux(pre);
  return formDialog({
    title: "Meldungen ignorieren",
    text: "Passende Meldungen zählen künftig für keine Regel mehr. Alle ausgefüllten Felder müssen passen – je genauer, desto weniger wird versehentlich ausgeblendet. Wirksam ab der nächsten Meldung des Agents (spätestens nach einer Minute).",
    fields: [
      { name: "device_id", label: "Gilt für", type: "select", value: deviceId, options: scopes, wide: true },
      { name: "source", label: "Quelle", value: pre.src || "", mono: true, hintHTML: true, hint: lx ? "Kennung oder systemd-Unit; <code>*</code> als Platzhalter." : "<code>*</code> als Platzhalter." },
      { name: "ids", label: "Ereignis-IDs", value: !lx && pre.id != null ? String(pre.id) : "", mono: true, placeholder: lx ? "nur Windows" : "z. B. 10016" },
      { name: "text", label: "Meldung enthält", value: pre.text || "", wide: true, placeholder: "optional, z. B. der Dienstname", hintHTML: true, hint: "Nur Meldungen, die diesen Text enthalten; mehrere Möglichkeiten mit <code>|</code> trennen." },
      { name: "note", label: "Notiz", value: "", wide: true, placeholder: "z. B. bekannt, harmlos" },
      { type: "html", name: "preview", wide: true, html: '<div data-ev-prev></div>' },
    ],
    button: "Ignorieren",
    onMount: (dl) => {
      const f = qs("form", dl);
      const upd = () => {
        const v = formValues(f), ig = { source: v.source.trim(), ids: evIDs(v.ids), text: v.text.trim() };
        const n = events.filter((e) => (!v.device_id || e.device_id === v.device_id) && evIgnored(ig, e)).length;
        qs("[data-ev-prev]", dl).innerHTML = callout("", "", evIgnoreText(ig) ? `Trifft ${n} der ${events.length} angezeigten Meldungen.` : "Quelle, ID oder Text angeben.");
      };
      qsa("input, select", f).forEach((x) => x.addEventListener("input", upd));
      upd();
    },
    submit: async (v) => {
      await POST("/api/eventlog/ignore", { device_id: v.device_id, source: v.source.trim(), ids: evIDs(v.ids), text: v.text.trim(), note: v.note.trim() });
      toast("Gespeichert – gilt ab der nächsten Meldung des Agents.");
      await done();
    },
  });
}

PAGES["/eventlog"] = async (el, token) => {
  let data = await GET("/api/eventlog");
  if (token !== pageToken) return;
  let find = "";
  const OSF_KEY = "pk95mon-ev-os";
  let osf = ["windows", "linux"].includes(lsGet(OSF_KEY)) ? lsGet(OSF_KEY) : "all";
  const reload = async () => { data = await GET("/api/eventlog"); if (token === pageToken) draw(); };
  // refresh while shown (an exception counts with the agents' next report), not while typing
  every(30000, token, () => (document.activeElement && document.activeElement.matches("[data-ev-find]") ? null : reload()));
  const draw = () => {
    const rows = data.rows || [], rules = data.rules || [], ign = data.ignore || [], events = data.events || [];
    const bad = rows.filter((r) => (r.state === "warn" || r.state === "crit") && !r.mode);
    const open = bad.filter((r) => !r.acked).length;
    const devices = [...new Map(rows.map((r) => [r.device_id, { id: r.device_id, name: r.device }])).values()].sort(byName);
    const words = find.trim().toLowerCase();
    const shown = words ? events.filter((e) => [e.device, e.rule, e.src, String(e.id), e.msg].join(" ").toLowerCase().includes(words)) : events;
    const ruleTag = (r) => pill(r.builtin ? (r.changed ? "Standard, geändert" : "Standard") : "Eigene");
    const listed = osf === "all" ? rules : rules.filter((r) => ruleOS(r) === osf);
    const html = pageHead("Systemprotokolle", "Der Agent liest alle 5 Minuten die Ereignisanzeige (Windows) bzw. das systemd-Journal (Linux) und meldet nur, was eine Regel trifft. Harmlose Meldungen blendest du mit „Ignorieren“ aus. Die Seite aktualisiert sich alle 30 Sekunden.") +
      (data.agents ? "" : callout("", "Noch kein Agent", "Sobald ein Windows- oder Linux-Server mit dem Agent verbunden ist, erscheinen hier seine Meldungen.", `<a class="pk-btn pk-btn--plain" href="/agents" data-go>Agent installieren</a>`)) +
      statTiles([
        ["Auffällig", open, `${bad.length - open ? `${bad.length - open} quittiert, ` : ""}Regeln mit Alarm`, open ? "yellow" : "green", "warn"],
        ["Gemeldete Ereignisse", events.length, "in den Zeiträumen der Regeln", "", "eventlog"],
        ["Aktive Regeln", rules.filter((r) => r.enabled).length, `von ${rules.length}, ${int(data.windows)} Windows, ${int(data.linux)} Linux`, "", "check"],
        ["Ausnahmen", ign.length, "ignorierte Meldungen", "", "eye-off"]]) +
      (bad.length ? listPanel("Auffällig", "", tableOf("eventlog-bad", ["Regel", "Zustand", "Gerät", "Meldung"], bad.map((r) => `<tr class="mo-rowlink" data-href="${checkPath(r.device_id, r.check_key)}"><td><a href="${checkPath(r.device_id, r.check_key)}" data-go><b>${esc(r.name)}</b></a></td>
          ${td("Zustand", ackOr(r), "", stateVal(r))}${td("Gerät", `${esc(r.device)}${r.group ? `<small>${esc(r.group)}</small>` : ""}`, "pk-break--any")}${td("Meldung", esc(r.message))}</tr>`), false)) : "") +
      listPanel("Gemeldete Ereignisse", `<label class="pk-search">${icon("search")}<span class="pk-sr">Ereignisse durchsuchen</span><input class="pk-input" type="search" data-ev-find placeholder="Ereignisse suchen" value="${esc(find)}"></label>`,
        shown.length ? eventTable(shown, { ignore: true }) : empty(events.length ? "Nichts gefunden" : "Keine Ereignisse", events.length ? "" : "Keine Regel hat zurzeit Ereignisse gefunden, oder alle gefundenen sind ignoriert.", "", "eventlog"),
        "Gezeigt werden die letzten Ereignisse je Regel (höchstens 10), die nicht ignoriert sind.") +
      listPanel("Regeln", `${filterSeg("System", "data-osf", osf, [["all", "Alle"], ["windows", "Windows"], ["linux", "Linux"]])}<button class="pk-btn" type="button" data-rule-new>${icon("plus")} Eigene Regel</button>`,
        tableOf("eventlog-rules", ["Regel", "Aktiv", "Filter@1280", "Alarm@800"], listed.map((r) => `<tr class="${r.enabled ? "" : "pk-table__off"}"><td><b>${esc(r.name)}</b> ${pill(OS_NAMES[ruleOS(r)])} ${ruleTag(r)}${r.off ? `<small>auf ${int(r.off)} ${r.off === 1 ? "Gerät" : "Geräten"} abgeschaltet</small>` : ""}</td>
          ${td("Aktiv", `<label class="pk-check"><input type="checkbox" ${can("admin") ? "" : "disabled"} data-rule-on="${esc(r.id)}" ${r.enabled ? "checked" : ""}><span class="pk-sr">${esc(r.name)} aktiv</span></label>`, "", r.enabled ? 0 : 1)}
          ${td("Filter", esc(r.filter), "pk-col-1280")}${td("Alarm", esc(r.trigger), "pk-col-800")}
          <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-rule-edit="${esc(r.id)}" data-pk-tip="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button>${r.builtin ? (r.changed ? `<button class="pk-iconbtn" type="button" data-rule-del="${esc(r.id)}" data-pk-tip="Auf Standard zurücksetzen" aria-label="${esc(r.name)} zurücksetzen">${icon("restore")}</button>` : "")
            : `<button class="pk-iconbtn pk-iconbtn--red" type="button" data-rule-del="${esc(r.id)}" data-pk-tip="Löschen" aria-label="${esc(r.name)} löschen">${icon("trash")}</button>`}</td></tr>`)),
        "Regeln gelten für alle Server des jeweiligen Systems. Am einzelnen Gerät (Einstellungen → Systemprotokoll) lassen sie sich abschalten und durch eigene ergänzen. „Alle Fehler“ ist absichtlich aus, denn kein Protokoll ist je fehlerfrei.") +
      listPanel("Ausnahmen", `<button class="pk-btn pk-btn--plain" type="button" data-ign-new>${icon("plus")} Ausnahme</button>`, ign.length ? tableOf("eventlog-ignore", ["Ignoriert", "Gilt für", "Notiz@800", "Angelegt@1280"], ign.map((g, i) => `<tr><td>${esc(evIgnoreText(g))}</td>
          ${td("Gilt für", g.device_id ? `<a href="/devices/${enc(g.device_id)}" data-go>${esc(g.device)}</a>` : "Alle Geräte")}${td("Notiz", esc(g.note || "—"), "pk-col-800")}${td("Angelegt", g.created ? esc(fmtTime(g.created, true)) : DASH, "pk-nowrap pk-col-1280", g.created || 0)}
          <td class="pk-table__act"><button class="pk-iconbtn pk-iconbtn--red" type="button" data-ign-del="${i}" data-fk="ign-del:${esc(g.id)}" data-pk-tip="Löschen" aria-label="Ausnahme löschen: ${esc(evIgnoreText(g))}">${icon("trash")}</button></td></tr>`))
        : empty("Keine Ausnahmen", "Mit „Ignorieren“ an einem Ereignis blendest du harmlose Meldungen aus, z. B. die DCOM-Meldung 10016, die fast jeder Server schreibt.", "", "eye-off"));
    keepView(el, () => { el.innerHTML = html; });
    bindRowLinks(el);
    qsa("[data-osf]", el).forEach((b) => b.onclick = () => { osf = b.dataset.osf; lsSet(OSF_KEY, osf); draw(); });
    const fi = qs("[data-ev-find]", el);
    fi.oninput = () => { find = fi.value; const pos = fi.selectionStart; draw(); const n = qs("[data-ev-find]", el); n.focus(); n.setSelectionRange(pos, pos); };
    qsa("[data-ev-ign]", el).forEach((b) => b.onclick = () => {
      const e = shown[+b.dataset.evIgn];
      eventIgnoreDialog(e, { deviceId: e.device_id, devices, events, done: reload });
    });
    qs("[data-ign-new]", el).onclick = () => eventIgnoreDialog({}, { devices, events, done: reload });
    qsa("[data-ign-del]", el).forEach((b) => b.onclick = async () => {
      const g = ign[+b.dataset.ignDel];
      if (!await confirmDialog({ title: "Ausnahme löschen?", text: `${esc(evIgnoreText(g))} – passende Ereignisse zählen wieder.` })) return;
      await run(b, async () => { await DEL(`/api/eventlog/ignore/${enc(g.id)}${g.device_id ? `?device_id=${enc(g.device_id)}` : ""}`); await reload(); }, "Ausnahme gelöscht.");
    });
    const saveRule = async (body) => { body.id ? await PUT(`/api/eventlog/rules/${enc(body.id)}`, body) : await POST("/api/eventlog/rules", body); toast("Regel gespeichert – gilt ab der nächsten Meldung der Agents."); await reload(); };
    qs("[data-rule-new]", el).onclick = () => eventRuleDialog(null, saveRule);
    qsa("[data-rule-edit]", el).forEach((b) => b.onclick = () => eventRuleDialog(rules.find((r) => r.id === b.dataset.ruleEdit), saveRule));
    qsa("[data-rule-on]", el).forEach((cb) => cb.onchange = () => {
      const r = rules.find((x) => x.id === cb.dataset.ruleOn), on = cb.checked;
      run(null, async () => {
        try { await PUT(`/api/eventlog/rules/${enc(r.id)}`, { ...r, enabled: on }); }
        catch (e) { cb.checked = !on; throw e; }
        await reload();
      }, on ? `„${r.name}“ eingeschaltet.` : `„${r.name}“ ausgeschaltet.`);
    });
    qsa("[data-rule-del]", el).forEach((b) => b.onclick = async () => {
      const r = rules.find((x) => x.id === b.dataset.ruleDel);
      const ok = r.builtin ? await confirmDialog({ title: `„${r.name}“ zurücksetzen?`, text: "Die Regel bekommt wieder ihre Standardeinstellungen.", button: "Zurücksetzen", tone: "" })
        : await confirmDialog({ title: `„${r.name}“ löschen?`, text: "Der Check verschwindet auf allen Geräten mit der nächsten Meldung." });
      if (!ok) return;
      await run(b, async () => { await DEL(`/api/eventlog/rules/${enc(r.id)}`); await reload(); }, r.builtin ? "Zurückgesetzt." : "Regel gelöscht.");
    });
  };
  draw();
};
