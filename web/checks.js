// What the web UI shows of checks: labels, states, cards, the service list and the switch ports.
// PK95 Zentrale has the same file: keep them identical.
"use strict";

// ---------- labels ----------
const TYPE_LABELS = { proxmox: "Proxmox VE", agent: "Agent", snmp: "SNMP", nut: "USV (NUT)", net: "Netzwerk", veeam: "Veeam", pbs: "Proxmox Backup Server", redfish: "Hardware (Redfish)", m365: "Microsoft 365", unifi: "UniFi-Konsole", opnsense: "OPNsense" };
// SYMBOLS are the symbols of devices (internal/core/icon.go): name, drawing.
const SYMBOLS = {
  server: ["Server", "server"], computer: ["Computer", "desktop"], laptop: ["Notebook", "laptop"], switch: ["Switch", "switch"], wifi: ["WLAN", "wifi"],
  firewall: ["Firewall / Router", "shield"], network: ["Netzwerkgerät", "signal"], printer: ["Drucker", "printer"], nas: ["NAS / Speicher", "disk"],
  backup: ["Backup", "archive"], database: ["Datenbank", "database"], ups: ["USV / Strom", "bolt"], hardware: ["Hardware", "cpu"], camera: ["Kamera", "camera"],
  phone: ["Telefon", "phone"], screen: ["Bildschirm", "tv"], cloud: ["Cloud", "cloud"], website: ["Webseite", "globe"], apps: ["Apps", "apps"], other: ["Sonstiges", "box"],
};
// devIcon is the drawing for a device: {icon, type}, icon as sent by the server.
const devIcon = (d) => (SYMBOLS[d.icon] || [])[1] || TYPE_ICONS[d.type] || "box";
// symbolField is the choice of a symbol for a form; auto = the drawing without a choice.
const symbolField = (value, auto) => ({ name: "icon", label: "Symbol", type: "select", value: value || "", hint: "Gilt überall, wo das Gerät steht.",
  options: [["", "Automatisch", false, auto], ...Object.entries(SYMBOLS).map(([k, [l, ic]]) => [k, l, false, ic])] });
const TYPE_ICONS = { proxmox: "server", agent: "desktop", snmp: "signal", nut: "bolt", net: "globe", veeam: "archive", pbs: "archive", redfish: "cpu", m365: "apps", unifi: "signal", opnsense: "shield" };
const STATES = { ok: ["OK", "green"], info: ["Info", "blue"], warn: ["Warnung", "yellow"], crit: ["Kritisch", "red"], unknown: ["Unbekannt", ""], maintenance: ["Wartung", "yellow"], disabled: ["Deaktiviert", ""] };
// stateDot: a state as a dot in its colour with words next to it (html).
const stateDot = (s, html) => `<span class="${tone("pk-state", (STATES[s] || STATES.unknown)[1])}">${html}</span>`;
const RANK = { ok: 0, disabled: 0, maintenance: 0, info: 1, unknown: 2, warn: 3, crit: 4 };
// srcText says where the data of a device with attached devices comes from ("API + Agent" for a
// Proxmox host with the agent on it); attTag is its badge in lists (DeviceRow.attached_types)
// and next to the name on the device page.
const SRC_LABELS = { agent: "Agent", snmp: "SNMP", net: "Netzwerk-Checks", nut: "NUT", redfish: "Redfish" };
const srcLabel = (typ) => SRC_LABELS[typ] || "API";
const srcName = (d) => SRC_LABELS[d.type] || TYPE_LABELS[d.type] || d.type;
const srcText = (typ, types) => [...new Set([typ, ...types].map(srcLabel))].join(" + ");
const attTag = (d, types = d.attached_types || []) => (int(d.attached) > 0 || types.length ? ` <span class="pk-badge" data-pk-tip="Ein Gerät, die Daten kommen über ${esc(srcText(d.type, types).replace(/ \+ /g, " und "))}">${esc(srcText(d.type, types))}</span>` : "");
const statePill = (s) => pill(...(STATES[s] || STATES.unknown));
const sevPill = (s) => (s === "crit" ? pill("Kritisch", "red") : s === "info" ? pill("Info", "blue") : pill("Warnung", "yellow"));
const OS_LABELS = { linux: "Linux", windows: "Windows", darwin: "macOS" };
const ARCH_LABELS = { amd64: "x86-64 (amd64)", arm64: "ARM64", "386": "x86 (32 Bit)", arm: "ARM (32 Bit)" };

// devState is the state a device row shows: deactivated and maintenance win over the check state.
function devState(d) {
  if (d.enabled === false) return "disabled";
  if (d.maintenance === true) return "maintenance";
  const mu = d.maintenance_until ?? (d.maintenance ? d.maintenance.until : 0);
  if (mu && mu > nowSec()) return "maintenance";
  return ["ok", "warn", "crit", "unknown"].includes(d.state) ? d.state : "unknown";
}

// METRIC_LABELS: German label and unit of every metric name in DESIGN.md.
const METRIC_LABELS = {
  "cpu.usage": ["CPU-Auslastung", "%"],
  "cpu.load1": ["Systemlast (1 Min.)", ""],
  "mem.usage": ["Arbeitsspeicher", "%"],
  "mem.used": ["Arbeitsspeicher belegt", "B"],
  "mem.total": ["Arbeitsspeicher gesamt", "B"],
  "swap.usage": ["Auslagerung", "%"],
  "disk.usage": ["Festplattenbelegung", "%"],
  "disk.used": ["Festplatte belegt", "B"],
  "disk.total": ["Festplatte gesamt", "B"],
  "disk.temp": ["Plattentemperatur", "°C"],
  "disk.wearout": ["Verschleiß", "%"],
  "disk.spare": ["Reserve (NVMe)", "%"],
  "disk.reallocated": ["Neu zugewiesene Sektoren", ""],
  "disk.pending": ["Ausstehende Sektoren", ""],
  "disk.uncorrectable": ["Nicht korrigierbare Fehler", ""],
  "disk.media_errors": ["Medienfehler (NVMe)", ""],
  "disk.crc_errors": ["CRC-Fehler (Kabel)", ""],
  "zfs.usage": ["ZFS-Belegung", "%"],
  "zfs.frag": ["ZFS-Fragmentierung", "%"],
  "zfs.errors": ["ZFS-Fehler (Lesen, Schreiben, Prüfsumme)", ""],
  "zfs.scrub_age": ["Letzter Scrub (Tage)", "d"],
  "cpu.iowait": ["IO-Wartezeit", "%"],
  "repl.age": ["Letzte Replikation vor", "min"],
  "net.rx": ["Netzwerk empfangen", "B/s"],
  "net.tx": ["Netzwerk gesendet", "B/s"],
  "uptime": ["Laufzeit", "s"],
  "procs": ["Prozesse", ""],
  "services.failed": ["Ausgefallene Dienste", ""],
  "updates.pending": ["Ausstehende Updates", ""],
  "domain.days": ["Domain registriert (Tage)", "d"],
  "updates.age": ["Letzte Update-Installation", "d"],
  "updates.failed": ["Fehlgeschlagene Updates", ""],
  "backup.age": ["Alter der letzten Sicherung", "h"],
  "backup.size": ["Größe der letzten Sicherung", "B"],
  "backup.shrink": ["Kleiner als üblich", "%"],
  "backup.duration": ["Dauer der letzten Sicherung", "s"],
  "backup.longer": ["Länger als üblich", "%"],
  "job.age": ["Letzter Lauf vor", "h"],
  "group.age": ["Alter der neuesten Sicherung (PBS)", "h"],
  "checkpoint.age": ["Ältester Prüfpunkt", "d"],
  "snapshot.age": ["Ältester Snapshot", "d"],
  "docker.restarts": ["Container-Neustarts (letzte Stunde)", ""],
  "updates.security": ["Sicherheitsupdates", ""],
  "eventlog.errors": ["Fehler im Ereignisprotokoll (24 Std.)", ""],
  "events.count": ["Ereignisse", ""],
  "guest.cpu": ["Gast-CPU", "%"],
  "guest.mem": ["Gast-Arbeitsspeicher", "%"],
  "guest.mem_used": ["Gast-Arbeitsspeicher belegt", "B"],
  "guest.disk": ["Gast-Root-Platte belegt", "%"],
  "guest.netin": ["Gast-Netzwerk empfangen", "B/s"],
  "guest.netout": ["Gast-Netzwerk gesendet", "B/s"],
  "guest.diskread": ["Gast-Datenträger lesen", "B/s"],
  "guest.diskwrite": ["Gast-Datenträger schreiben", "B/s"],
  "storage.usage": ["Speicherbelegung", "%"],
  "storage.used": ["Speicher belegt", "B"],
  "storage.total": ["Speicher gesamt", "B"],
  "ping.rtt": ["Ping-Laufzeit", "ms"],
  "ping.loss": ["Paketverlust", "%"],
  "http.time": ["Antwortzeit", "ms"],
  "http.status": ["HTTP-Status", ""],
  "cert.days": ["Zertifikat gültig (Tage)", "d"],
  "tcp.time": ["TCP-Verbindungszeit", "ms"],
  "dns.time": ["DNS-Antwortzeit", "ms"],
  "if.rx": ["Port empfangen", "B/s"],
  "if.tx": ["Port gesendet", "B/s"],
  "if.errors": ["Port-Fehler", "1/s"],
  "ups.battery": ["Akku", "%"],
  "ups.runtime": ["Restlaufzeit", "min"],
  "ups.load": ["USV-Last", "%"],
  "ups.input": ["Eingangsspannung", "V"],
  "ups.output": ["Ausgangsspannung", "V"],
  "ups.power": ["USV-Leistung", "W"],
  "ups.battery_voltage": ["Akkuspannung", "V"],
  "poe.power": ["PoE-Verbrauch", "W"],
  "poe.budget": ["PoE-Budget", "W"],
  "poe.usage": ["PoE-Auslastung", "%"],
  "poe.port": ["PoE-Leistung", "W"],
  "fan.rpm": ["Lüfter", "rpm"],
  "temp": ["Temperatur", "°C"],
  "power.watts": ["Leistungsaufnahme", "W"],
  "forecast.days": ["Voll in", "d"],
  "ad.repl_age": ["Letzte AD-Replikation vor", "h"],
  "ad.time_offset": ["Zeitabweichung zum PDC", "s"],
  "av.signature_age": ["Virensignaturen alt", "d"],
  "m365.sync_age": ["Letzte Entra-Connect-Synchronisierung vor", "h"],
  "m365.cred_days": ["Restlaufzeit App-Geheimnis", "d"],
  "m365.sub_days": ["Restlaufzeit Abonnement", "d"],
  "m365.lic_free": ["Freie Lizenzen", ""],
  "license.days": ["Restlaufzeit Lizenz", "d"],
  "gw.latency": ["Gateway-Latenz", "ms"],
  "conntrack.usage": ["Verbindungstabelle belegt", "%"],
  "conntrack.count": ["Verbindungen", ""],
  "gw.loss": ["Gateway-Paketverlust", "%"],
  "unifi.clients": ["WLAN-Clients", ""],
  "unifi.latency": ["Internet-Latenz", "ms"],
  "unifi.storage_usage": ["Aufnahmespeicher belegt", "%"],
  "mssql.data_size": ["Datenbankgröße", "B"],
  "mssql.log_size": ["Größe des Transaktionslogs", "B"],
  "mssql.log_usage": ["Transaktionslog belegt", "%"],
  "mssql.log_backup_age": ["Letzte Protokollsicherung vor", "h"],
  "mssql.express_usage": ["Express-Grenze (10 GB) belegt", "%"],
  "printer.toner": ["Toner", "%"],
  "printer.pages": ["Gedruckte Seiten", ""],
  "custom": ["Eigener Wert", ""],
};
const metricLabel = (n) => (METRIC_LABELS[n] || [n])[0];
const metricUnitOf = (n) => (METRIC_LABELS[n] || [])[1] || "";
// Metric JSON: {n: name, i: instance, v: value, u: unit}; an empty unit is omitted.
const mUnit = (m) => m.u || metricUnitOf(m.n);
function mval(c, name, inst) {
  const m = (c.metrics || []).find((x) => x.n === name && (inst === undefined || (x.i || "") === inst));
  return m ? m.v : null;
}
function checksSummary(c) {
  if (!c) return '<span class="pk-muted">—</span>';
  const n = { ok: int(c.ok), warn: int(c.warn), crit: int(c.crit), unknown: int(c.unknown), info: int(c.info) }; // ok includes info
  const ok = `<span class="pk-nowrap">${Math.max(0, n.ok - n.info)} OK</span>`;
  return [n.crit ? `<span class="mo-red">${n.crit} Kritisch</span>` : "",
    n.warn ? `<span class="mo-yellow">${n.warn} ${n.warn === 1 ? "Warnung" : "Warnungen"}</span>` : "",
    n.unknown ? `${n.unknown} Unbekannt` : "",
    n.info ? `<span data-pk-tip="In Ordnung, mit Hinweis – z. B. offene Updates">${n.info} Info</span>` : "", ok,
    int(c.acked) ? `<span data-pk-tip="Quittierte Probleme zählen als OK, bis sie schlimmer werden">${int(c.acked)} quittiert</span>` : ""].filter(Boolean).join(" · ");
}

// ---------- check views ----------
const GROUP_ORDER = ["Status", "Cluster", "Knoten", "System", "Hochverfügbarkeit", "Gateways", "VPN", "Festplatten", "Speicher", "VMs", "Container", "VMs / Container", "Active Directory", "Microsoft 365", "Lizenzen", "App-Registrierungen", "SQL Server", "SQL-Datenbanken", "SQL-Agent-Aufträge", "UniFi", "UniFi-Geräte", "UniFi Protect", "Kameras", "Hyper-V", "Hyper-V Replikation", "Docker", "Virenschutz", "Netzteile", "Kühlung", "RAID", "Netzwerk", "Schnittstellen", "PoE", "USV", "Drucker", "Sensoren", "Platten", "Dienste", "Updates", "Sicherungen", "Replikation", "Zertifikate", "Eigene Werte", "Netzwerk-Checks"];
// tableKind: checks of large groups are table rows (Proxmox nodes, guests and storage, switch ports,
// toner); every other check is a card.
// FILL_METRICS: fill levels (percent) the core forecasts (forecast.days, see core/forecast.go).
const FILL_METRICS = ["disk.usage", "storage.usage", "zfs.usage"];
// fullIn: "voll in 23 Tagen" from the storage forecast of a check ("" without one).
// fmtAgeH formats hours as "12 Min.", "3 Std." or "2 Tagen".
const fmtAgeH = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `${Math.round(h)} Std.` : `${Math.round(h / 24)} Tagen`);
function fullIn(c) {
  const d = mval(c, "forecast.days");
  if (!isNum(d)) return "";
  const n = Math.round(d);
  return n < 1 ? "voll in weniger als einem Tag" : `voll in ${n} ${n === 1 ? "Tag" : "Tagen"}`;
}
function tableKind(key) {
  if (key.startsWith("pve:node:")) return "node";
  if (/^pve:(vm|ct):/.test(key) || key.startsWith("hv:vm:") || key.startsWith("docker:ct:")) return "guest";
  if (/^pve:(storage|zfs):/.test(key)) return "storage";
  if (key.startsWith("snmp:if:")) return "port";
  if (key.startsWith("snmp:toner:")) return "toner";
  return "";
}
const firstMetric = (c, pred) => (c.metrics || []).find(pred);
// An instance that already names the metric stands alone ("Magenta Toner", not "Toner Magenta Toner").
const instLabel = (n, i) => !i ? metricLabel(n) : i.toLowerCase().includes(metricLabel(n).toLowerCase()) ? i : metricLabel(n) + " " + i;
const sinceCell = (c) => (c.since ? `<span data-pk-tip="Zustand seit ${esc(fmtTime(c.since, true))}">${esc(fmtSince(c.since))}</span>` : "");
const pendingTag = (c) => (c.pending ? ` <span class="pk-badge" data-pk-tip="Grenze überschritten – wird noch bestätigt">${esc(c.pending)}× auffällig</span>` : "");
const reasonText = (c) => c.reason || c.msg || "";
// isQuiet: checks that never alert – "Nur anzeigen" and new (found, not decided yet) ones.
const isQuiet = (c) => c.mode === "quiet" || c.mode === "new";
const isNew = (c) => c.mode === "new";
const quietWord = (c) => (isNew(c) ? "Neu" : "Nur Anzeige");
const MUTED_TITLE = { warn: "Wäre Warnung", crit: "Wäre kritisch" };
// ckPill: the state of a check as a badge; checks that never alert say so instead.
const tipPill = (text, t, hint) => `<span class="${tone("pk-badge", t)}" data-pk-tip="${esc(hint)}">${esc(text)}</span>`;
const ckPill = (c) => (isNew(c) ? tipPill("Neu", "blue", "Neu gefunden – noch nicht übernommen, löst keinen Alarm aus")
  : isQuiet(c) ? tipPill("Nur Anzeige", "", "Dieser Check löst keinen Alarm aus")
  : c.absent && c.state === "ok" ? tipPill("Nicht angesteckt", "", "Wechseldatenträger nicht angesteckt – kein Alarm")
  : c.acked ? tipPill("Quittiert", "green", `${(STATES[c.state] || STATES.unknown)[0]} – quittiert: zählt als OK, bis es schlimmer wird`) : statePill(c.state));
// reasonHTML: the reason of a check; a quiet check says what it would be ("Wäre Warnung").
function reasonHTML(c, fallback = "") {
  const t = reasonText(c) || fallback, m = isQuiet(c) && MUTED_TITLE[c.muted];
  if (!m) return esc(t);
  return `<span class="pk-muted">${t && t !== m ? `${esc(m)}: ${esc(t)}` : esc(m)}</span>`;
}
// ckAlerts: the open, unacknowledged alerts of the device page shown, by check key; ackBtn puts a
// "Quittieren" button next to the mode button of such a check (cards, tables and the list).
let ckAlerts = new Map();
function ackBtn(c) {
  if (!ckHost.edit) return "";
  const a = ckAlerts.get(ckUid(c));
  return a ? `<button class="pk-iconbtn" type="button" data-ack="${esc(a.id)}" data-ack-label="${esc(c.name)}" data-fk="a:${esc(ckUid(c))}" data-pk-tip="Quittieren – bis es schlimmer wird oder für eine Zeit, mit Notiz" aria-label="${esc(c.name)} quittieren">${icon("check")}</button>` : "";
}
// modeBtn opens the mode menu of a check (not for the reachability check).
function modeBtn(c) {
  if (!ckHost.edit) return "";
  if (c.key === REACH_KEY) return ackBtn(c);
  return ackBtn(c) + `<button class="pk-iconbtn" type="button" data-mode-key="${esc(ckUid(c))}" data-fk="m:${esc(ckUid(c))}" aria-haspopup="menu" aria-expanded="false" data-pk-tip="Überwachung: ${isNew(c) ? "neu, noch nicht entschieden" : isQuiet(c) ? "nur anzeigen" : "überwachen"}" aria-label="Überwachung von ${esc(c.name)} einstellen">${icon("eye")}</button>`;
}
// cardTone: how a check is coloured (its sparkline and bar).
const cardTone = (c) => (isQuiet(c) || (c.absent && c.state === "ok") ? "quiet" : c.acked ? "ok" : ["ok", "info", "warn", "crit"].includes(c.state) ? c.state : "unknown");

// checkPath is the URL of the check page; ":" stays readable, "/" is encoded.
// setPath is the settings tab of a device, showing the settings of dev (the device or an attached one).
const setPath = (id, dev = id) => ckHost.setPath(id, dev);
const checkPath = (devId, key) => ckHost.checkPath(devId, key);
// A device page lists the checks of its attached devices (an agent on a Proxmox host) as its own;
// they carry dev = the attached device's id, so links, rules and alerts stay that device's.
// ckDev is the device of a check shown on devId's page, ckUid tells the checks apart (own ones
// by key, attached ones as "@<device id>|<key>"), parseUid splits it again.
const ckDev = (devId, c) => c.dev || devId;
const ckUid = (c) => (c.dev ? `@${c.dev}|${c.key}` : c.key);
const alertUid = (a, own) => (a.device_id === own ? a.check_key : `@${a.device_id}|${a.check_key}`);
function parseUid(u, own) {
  const i = u.indexOf("|");
  return u.startsWith("@") && i > 0 ? { dev: u.slice(1, i), key: u.slice(i + 1) } : { dev: own, key: u };
}
// ckLink: the real link in the first cell of a check row (the whole row opens the page on click, too).
const ckLink = (devId, c, html) => `<a href="${checkPath(ckDev(devId, c), c.key)}" data-go data-fk="r:${esc(ckUid(c))}">${html}</a>`;
const rowLink = (devId, c) => `data-href="${checkPath(ckDev(devId, c), c.key)}"`;
const instOf = (c, n) => { const m = (c.metrics || []).find((x) => x.n === n); return m ? m.i || "" : undefined; };

// tableOf renders a check table; the last column holds the buttons of each row. A head is its label;
// "#" in front makes a numeric column, "~" the sparkline column (only on wide screens), "@1280" at
// the end hides the column below that width. All but the sparklines sort the table; keepView keeps the order over a refresh (id).
// rows are lines or, with a heading each, groups: [{ title, tone, rows }]; then all lines are equally high.
function tableOf(id, head, rows, act = true) {
  const th = (h) => {
    const [l, col] = h.split("@"), cls = [l.startsWith("#") ? "pk-table__num" : "", l.startsWith("~") ? "pk-col-1280" : col ? "pk-col-" + col : ""].filter(Boolean).join(" ");
    return `<th${cls ? ` class="${cls}"` : ""}>${l.startsWith("~") ? esc(l.slice(1)) : `<button type="button">${esc(l.replace("#", ""))}</button>`}</th>`;
  };
  const groups = rows.length && rows[0].rows ? rows : null, cols = head.length + (act ? 1 : 0);
  const bodies = groups ? groups.map((g) => `<tbody>${g.title ? `<tr class="pk-table__group pk-table__group--${g.tone}"><th colspan="${cols}" scope="rowgroup">${esc(g.title)} <span class="pk-muted">${g.rows.length}</span></th></tr>` : ""}${g.rows.join("")}</tbody>`).join("") : `<tbody>${rows.join("")}</tbody>`;
  return `<div class="pk-tablewrap"><table class="pk-table pk-table--stack${groups ? " pk-table--even" : ""}" data-table="${esc(id)}"><thead><tr>${head.map(th).join("")}${act ? '<th><span class="pk-sr">Aktionen</span></th>' : ""}</tr></thead>${bodies}</table></div>`;
}
const actTd = (c) => `<td class="pk-table__act">${modeBtn(c)}</td>`;

// ---------- sparklines (GET /api/devices/{id}/sparks: one request per device and minute) ----------
const SPARK_RANGE = "6h";
const sparkCache = new Map(); // device id → {at, missing, byKey: Map(check key → [series])}
const sparkLoading = new Map(); // device id → pending request
// loadSparks fetches the sparklines of the devices whose data are older than a minute; an older
// server without the endpoint (404) is asked again after 10 minutes, the cards render without.
// Returns true when something was requested.
async function loadSparks(ids) {
  const now = Date.now();
  const todo = [...new Set(ids)].filter((id) => {
    const c = sparkCache.get(id);
    return !sparkLoading.has(id) && (!c || now - c.at > (c.missing ? 600000 : 55000));
  });
  await Promise.all(todo.map((id) => {
    const p = (async () => {
      try {
        const r = await GET(`${ckHost.api(id)}/sparks?range=${SPARK_RANGE}`);
        const byKey = new Map();
        for (const s of r.series || []) {
          const k = s.check_key || "";
          if (!byKey.has(k)) byKey.set(k, []);
          byKey.get(k).push(s);
        }
        sparkCache.set(id, { at: Date.now(), byKey });
      } catch (e) {
        if (e.status === 404) sparkCache.set(id, { at: Date.now(), missing: true, byKey: new Map() });
      }
    })().finally(() => sparkLoading.delete(id));
    sparkLoading.set(id, p);
    return p;
  }));
  return todo.length > 0;
}
// sparkSVG draws bucket values (oldest first, null = gap) as area and line; b is drawn as a
// dashed second line on the same scale (sent next to received).
function sparkSVG(a, b, unit) {
  const all = [...a, ...(b || [])].filter(isNum).map(Number);
  if (!all.length) return "";
  let lo = Math.min(...all), hi = Math.max(...all);
  if (unit === "%") { lo = Math.min(0, lo); hi = Math.max(100, hi); }
  else if (["°C", "V", "d", "min", "rpm"].includes(unit)) { const pad = Math.max((hi - lo) * 0.25, Math.abs(hi) * 0.02, 0.5); lo -= pad; hi += pad; }
  else { lo = Math.min(0, lo); hi = hi > lo ? hi + (hi - lo) * 0.12 : lo + 1; }
  if (!(hi > lo)) hi = lo + 1;
  const W = 100, H = 30, n = Math.max(a.length, b ? b.length : 0);
  const X = (i) => (n > 1 ? (i * W) / (n - 1) : W / 2);
  const Y = (v) => H - 1 - ((v - lo) / (hi - lo)) * (H - 2);
  const f = (x) => x.toFixed(2);
  const segs = (vals) => {
    const out = [];
    let cur = [];
    vals.forEach((v, i) => { if (!isNum(v)) { if (cur.length) out.push(cur); cur = []; } else cur.push([X(i), Y(Number(v))]); });
    if (cur.length) out.push(cur);
    return out;
  };
  // a single point between gaps becomes a short dash so it stays visible
  const line = (g) => (g.length === 1 ? `M${f(Math.max(0, g[0][0] - 1))} ${f(g[0][1])}H${f(Math.min(W, g[0][0] + 1))}` : "M" + g.map(([x, y]) => `${f(x)} ${f(y)}`).join("L"));
  let s = `<svg class="mo-spark__svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">`;
  for (const g of segs(a)) if (g.length > 1) s += `<path class="mo-spark__area" d="${line(g)}L${f(g[g.length - 1][0])} ${H}L${f(g[0][0])} ${H}Z"/>`;
  if (b) for (const g of segs(b)) s += `<path class="mo-spark__second" d="${line(g)}"/>`;
  for (const g of segs(a)) s += `<path class="mo-spark__line" d="${line(g)}"/>`;
  return s + "</svg>";
}
// sparkInner draws the sparkline of a check from the cache: names[0] (instance inst when given) and
// optionally names[1] as second line. Empty when there are no data (yet).
function sparkInner(devId, key, names, inst) {
  const c = sparkCache.get(devId);
  const list = (c && c.byKey.get(key)) || [];
  const pick = (n) => list.find((s) => s.name === n && (inst === undefined || (s.instance || "") === inst)) || list.find((s) => s.name === n);
  const a = pick(names[0]);
  if (!a) return "";
  const b = names[1] ? pick(names[1]) : null;
  return sparkSVG(a.values || [], b ? b.values || [] : null, a.unit || metricUnitOf(a.name));
}
// sparkBox reserves the space of a sparkline (no layout shift when the data arrive later) and
// fills it from the cache; fillSparks refills every box after a request.
function sparkBox(devId, key, sp, t) {
  return `<div class="mo-spark mo-t-${t}" data-sdev="${esc(devId)}" data-skey="${esc(key)}" data-sn="${esc(sp.names.join(","))}"${sp.inst !== undefined ? ` data-si="${esc(sp.inst)}"` : ""}>${sparkInner(devId, key, sp.names, sp.inst)}</div>`;
}
function fillSparks(root) {
  qsa("[data-skey]", root).forEach((el) => { el.innerHTML = sparkInner(el.dataset.sdev, el.dataset.skey, el.dataset.sn.split(","), el.dataset.si); });
}

// ---------- check cards ----------
const SPARK_SKIP = new Set(["uptime", "procs", "printer.pages", "http.status", "mem.used", "mem.total", "disk.used", "disk.total", "storage.used", "storage.total", "poe.budget", "updates.security"]);
const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
// stateWord: the state of a check as a short word – its message when that is short ("Läuft", "Gestoppt").
function stateWord(c) {
  const m = String(c.msg || "").trim();
  if (m && m.length <= 28) return [cap1(m), true];
  return [(STATES[c.state] || STATES.unknown)[0], false];
}
// ofTotal: "6,1 von 16 GiB" (the unit once when both share it).
function ofTotal(used, total) {
  const a = fmtBytes(used), b = fmtBytes(total);
  return a.split(" ")[1] === b.split(" ")[1] ? `${a.split(" ")[0]} von ${b}` : `${a} von ${b}`;
}
// cardValue picks the primary value of a check card from its metrics: {text, sub, bar, low,
// rxtx, word, fromMsg, generic, spark: {names, inst}}. Counts shown as words (updates, failed
// units, event log errors) get no sparkline – a flat line of small integers is noise; their
// check page has the chart.
function cardValue(c) {
  const v = (n) => mval(c, n), has = (n) => isNum(v(n));
  const sp = (n, n2) => ({ names: n2 ? [n, n2] : [n], inst: instOf(c, n) });
  const fa = c.facts || {};
  // a removable medium that is not attached ("Nicht angesteckt – zuletzt gesehen 14:05")
  if (c.absent) return { word: true, text: "Nicht angesteckt", sub: String(c.msg || "").replace(/^Nicht angesteckt( – )?/, "") };
  // Firewalls: gateways show their latency, tunnels, HA, services and licenses their state
  if (c.key.startsWith("opn:gw:")) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return has("gw.latency") && c.state !== "crit" ? { text: fmtVal(v("gw.latency"), "ms"), sub: [head, ...rest.slice(1)].join(" · "), spark: sp("gw.latency") } : { word: true, text: head || "—", sub: rest.join(" · ") };
  }
  if (has("license.days")) return { text: `${Math.max(0, Math.round(v("license.days")))} Tage`, sub: fa["Läuft ab"] ? `gültig bis ${fa["Läuft ab"]}` : "Restlaufzeit", spark: sp("license.days") };
  if (/^(opn:(ipsec|wg|carp|svc|perm)|snmp:(vpn|ha|lic|services|cluster|wg|av|ipsec-subnets)):?/.test(c.key)) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return { word: true, text: head || "—", sub: rest.join(" · ") };
  }
  // UniFi: devices, cameras and disks say their state; the recording shows its storage
  if (/^unifi:(dev|cam|disk|console):?/.test(c.key)) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return { word: true, text: head || "—", sub: rest.join(" · "), spark: has("unifi.clients") ? sp("unifi.clients") : undefined };
  }
  if (has("unifi.storage_usage")) return { text: fmtPct(v("unifi.storage_usage")), sub: fa.Speicher ? "voll – älteste Aufnahmen werden überschrieben" : "Aufnahmespeicher belegt", bar: v("unifi.storage_usage"), spark: sp("unifi.storage_usage") };
  if (has("ups.battery")) {
    const sub = [has("ups.runtime") ? `Restlaufzeit ${fmtVal(v("ups.runtime"), "min")}` : "", has("ups.load") ? `Last ${fmtPct(v("ups.load"))}` : ""].filter(Boolean).join(" · ");
    return { text: `Akku ${fmtPct(v("ups.battery"))}`, sub, spark: sp("ups.battery") };
  }
  if (has("poe.power")) {
    const bud = v("poe.budget"), u = has("poe.usage") ? v("poe.usage") : isNum(bud) && bud > 0 ? (v("poe.power") * 100) / bud : null;
    return { text: isNum(bud) ? `${fmtVal(v("poe.power"), "W")} von ${fmtVal(bud, "W")}` : fmtVal(v("poe.power"), "W"), sub: isNum(u) ? `Auslastung ${fmtPct(u)}` : "", bar: u, spark: sp("poe.power") };
  }
  for (const [rx, tx] of [["net.rx", "net.tx"], ["if.rx", "if.tx"]]) {
    if (!has(rx) && !has(tx)) continue;
    const er = v("if.errors");
    return { rxtx: [v(rx), v(tx)], text: `Empfangen ${fmtVal(v(rx), "B/s")}, gesendet ${fmtVal(v(tx), "B/s")}`,
      sub: isNum(er) && er > 0 ? `Fehler ${fmtVal(er, "1/s")}` : fa.Geschwindigkeit || "", spark: sp(rx, tx) };
  }
  if (has("http.time")) return { text: fmtVal(v("http.time"), "ms"), sub: [has("http.status") ? `HTTP ${fmtNum(v("http.status"), 0)}` : "", has("cert.days") ? `Zertifikat ${fmtVal(v("cert.days"), "d")}` : ""].filter(Boolean).join(" · "), spark: sp("http.time") };
  if (has("ping.rtt")) return { text: fmtVal(v("ping.rtt"), "ms"), sub: has("ping.loss") ? `${fmtPct(v("ping.loss"))} Verlust` : "", spark: sp("ping.rtt") };
  if (has("tcp.time")) return { text: fmtVal(v("tcp.time"), "ms"), sub: "Verbindungsaufbau", spark: sp("tcp.time") };
  if (has("dns.time")) return { text: fmtVal(v("dns.time"), "ms"), sub: "Antwortzeit", spark: sp("dns.time") };
  if (has("disk.temp") || has("disk.wearout")) {
    // a physical disk (Proxmox): temperature first, wear and power-on hours below
    const sub = [has("disk.temp") && has("disk.wearout") ? `Verschleiß ${fmtPct(v("disk.wearout"))}` : "", fa.Betriebsstunden ? fa.Betriebsstunden.replace(/\s*\(.*\)$/, "") + " Betrieb" : "", fa.Typ || ""].filter(Boolean).join(" · ");
    return has("disk.temp") ? { text: fmtVal(v("disk.temp"), "°C"), sub, spark: sp("disk.temp") } : { text: `Verschleiß ${fmtPct(v("disk.wearout"))}`, sub, bar: v("disk.wearout"), spark: sp("disk.wearout") };
  }
  if (has("zfs.usage")) {
    const sub = [fullIn(c), has("zfs.frag") ? `Fragmentierung ${fmtPct(v("zfs.frag"))}` : "", has("zfs.scrub_age") ? `Scrub vor ${fmtNum(v("zfs.scrub_age"), 0)} Tagen` : "", v("zfs.errors") > 0 ? `${fmtNum(v("zfs.errors"), 0)} Fehler` : ""].filter(Boolean).join(" · ");
    return { text: fmtPct(v("zfs.usage")), sub, bar: v("zfs.usage"), spark: sp("zfs.usage") };
  }
  if (has("repl.age")) return { word: true, text: cap1(String(c.msg || "").split(",")[0]), sub: fa.Zeitplan ? `Zeitplan ${fa.Zeitplan}` : "" };
  if (has("cert.days")) return { text: fmtVal(v("cert.days"), "d"), sub: "Zertifikat gültig", spark: sp("cert.days") };
  if (has("cpu.usage")) return { text: fmtPct(v("cpu.usage")), sub: has("cpu.load1") ? `Load ${fmtNum(v("cpu.load1"), 2)}` : "", spark: sp("cpu.usage") };
  if (has("mem.usage")) return { text: fmtPct(v("mem.usage")), sub: has("mem.used") && v("mem.total") > 0 ? ofTotal(v("mem.used"), v("mem.total")) : "", spark: sp("mem.usage") };
  if (has("swap.usage")) return { text: fmtPct(v("swap.usage")), sub: "belegt", spark: sp("swap.usage") };
  for (const n of ["disk", "storage"]) {
    if (!has(n + ".usage")) continue;
    const used = v(n + ".used"), tot = v(n + ".total");
    const sub = [isNum(used) && tot > 0 ? `${fmtBytes(Math.max(0, tot - used))} frei von ${fmtBytes(tot)}` : "", fullIn(c)].filter(Boolean).join(" · ");
    return { text: fmtPct(v(n + ".usage")), sub, bar: v(n + ".usage"), spark: sp(n + ".usage") };
  }
  if (has("guest.cpu")) return { text: fmtPct(v("guest.cpu")), sub: has("guest.mem") ? `Arbeitsspeicher ${fmtPct(v("guest.mem"))}` : "", spark: sp("guest.cpu") };
  if (has("printer.toner")) return { text: fmtPct(v("printer.toner")), sub: "Füllstand", bar: v("printer.toner"), low: true, spark: sp("printer.toner") };
  if (has("temp")) { const m = firstMetric(c, (x) => x.n === "temp" && isNum(x.v)); return { text: fmtVal(m.v, "°C"), sub: m.i && !String(c.name).includes(m.i) ? m.i : "Temperatur", spark: sp("temp") }; }
  if (has("m365.sync_age")) return { word: true, text: `vor ${fmtAgeH(v("m365.sync_age"))}`, sub: "letzte Synchronisierung aus dem lokalen AD", spark: sp("m365.sync_age") };
  if (has("m365.cred_days")) { const d = Math.floor(v("m365.cred_days")); return { word: true, text: d < 0 ? "abgelaufen" : `noch ${d} ${d === 1 ? "Tag" : "Tage"}`, sub: fa["Gültig bis"] ? `${d < 0 ? "seit" : "bis"} ${fa["Gültig bis"]}` : "" }; }
  if (has("m365.sub_days")) { const d = Math.floor(v("m365.sub_days")); return { word: true, text: d < 0 ? "beendet" : `endet in ${d} ${d === 1 ? "Tag" : "Tagen"}`, sub: String(c.msg || "").split(" · ").find((x) => x.includes("zugewiesen")) || "" }; }
  if (has("m365.lic_free")) { const f = int(v("m365.lic_free")); return { word: true, text: f < 0 ? `${-f} zu viel zugewiesen` : `${f} frei`, sub: String(c.msg || "").split(" · ").find((x) => x.includes("zugewiesen")) || "" }; }
  if (has("ad.repl_age")) return { word: true, text: `vor ${fmtAgeH(v("ad.repl_age"))}`, sub: "letzte erfolgreiche Replikation", spark: sp("ad.repl_age") };
  if (has("ad.time_offset")) return { text: fmtVal(v("ad.time_offset"), "s"), sub: "Abweichung zum PDC-Emulator", spark: sp("ad.time_offset") };
  if (has("power.watts")) return { text: fmtVal(v("power.watts"), "W"), sub: "Leistungsaufnahme", spark: sp("power.watts") };
  if (c.key === "rf:fans") return { word: true, text: cap1(String(c.msg || "").split(" · ")[0]) };
  if (has("fan.rpm")) return { text: fmtVal(v("fan.rpm"), "rpm"), sub: "Drehzahl", spark: sp("fan.rpm") };
  if (has("updates.pending")) {
    const n = int(v("updates.pending")), s = int(v("updates.security"));
    return { word: true, text: n ? `${n.toLocaleString("de-DE")} ${n === 1 ? "Update" : "Updates"}${s ? ` (${s.toLocaleString("de-DE")} Sicherheit)` : ""}` : "Aktuell" };
  }
  if (has("services.failed")) { const n = int(v("services.failed")); return { word: true, text: n ? `${n.toLocaleString("de-DE")} fehlgeschlagen` : "Keine Fehler" }; }
  if (has("mssql.data_size")) {
    const h = has("backup.age") ? v("backup.age") : null, ex = has("mssql.express_usage");
    const age = h == null ? (fa.Art ? "" : "nie gesichert") : `gesichert ${h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`}`;
    return { text: fmtBytes(v("mssql.data_size")), sub: [ex ? `${fmtPct(v("mssql.express_usage"))} von 10 GiB` : "", age].filter(Boolean).join(" · "), bar: ex ? v("mssql.express_usage") : undefined, spark: sp("mssql.data_size") };
  }
  if (has("backup.age") || has("job.age") || has("group.age")) {
    const h = has("backup.age") ? v("backup.age") : has("group.age") ? v("group.age") : v("job.age");
    const txt = h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`;
    return { word: true, text: txt, sub: [has("backup.size") ? fmtBytes(v("backup.size")) : "", fa.Ziel || "", fa.Ergebnis || ""].filter(Boolean).join(" · ") || "letzte Sicherung" };
  }
  if (has("events.count")) { const n = int(v("events.count")); return { word: true, text: n ? `${n.toLocaleString("de-DE")} ${n === 1 ? "Ereignis" : "Ereignisse"}` : "Keine Ereignisse", sub: fa.Alarm || "" }; }
  if (has("eventlog.errors")) { const n = int(v("eventlog.errors")); return { word: true, text: `${n.toLocaleString("de-DE")} Fehler`, sub: "in 24 Std." }; }
  if (has("uptime")) {
    const sub = ["Laufzeit", fa.Betriebssystem || fa.Modell || "", has("procs") ? `${fmtNum(v("procs"), 0)} Prozesse` : ""].filter(Boolean).join(" · ");
    return { text: fmtUptime(v("uptime")), sub };
  }
  const m = firstMetric(c, (x) => !SPARK_SKIP.has(x.n) && isNum(x.v));
  if (has("av.signature_age")) { const d = v("av.signature_age"); return { word: true, text: d < 1 ? "Aktuell" : `${fmtNum(d, 1)} Tage alt`, sub: "Virensignaturen", spark: sp("av.signature_age") }; }
  if (m) return { text: fmtVal(m.v, mUnit(m)), sub: m.i && !String(c.name).includes(m.i) ? instLabel(m.n, m.i) : metricLabel(m.n), spark: { names: [m.n], inst: m.i || "" }, generic: true };
  // SSDs of a Proxmox node (pve:disk:*) have no metrics, only the wear level as a fact
  if (fa["Verschleiß"]) return { word: true, text: `Verschleiß ${fa["Verschleiß"]}`, sub: [fa.Typ, fa["Größe"]].filter(Boolean).join(" · "), generic: true };
  const [w, fromMsg] = stateWord(c);
  return { word: true, text: w, fromMsg, generic: true, stateOnly: !fromMsg };
}
// cardMsg: the small line under the value – the reason of a problem; for cards that only show a
// state also the message of an ok check.
function cardMsg(c, v) {
  const muted = isQuiet(c) && MUTED_TITLE[c.muted];
  if (c.state !== "ok" || muted) {
    const t = reasonText(c);
    if (!t && !muted) return "";
    if (v.fromMsg && t === c.msg && !muted) return "";
    return reasonHTML(c);
  }
  return v.generic && !v.fromMsg && c.msg ? esc(c.msg) : "";
}
// thinBar is the bar below a value that already stands there as a number.
function thinBar(p, t, low) {
  const c = t === "crit" ? "red" : t === "warn" || (low && p <= 25 && t !== "quiet") ? "yellow" : "";
  return `<div class="${tone("pk-bar", c)}" style="--pk-value:${Math.max(0, Math.min(100, p)).toFixed(1)}%" aria-hidden="true"><span></span></div>`;
}
const rxtxHTML = (rx, tx) => `<span data-pk-tip="Empfangen"><span aria-hidden="true">↓</span><span class="pk-sr">Empfangen</span> ${esc(fmtVal(rx, "B/s"))}</span> <span data-pk-tip="Gesendet"><span aria-hidden="true">↑</span><span class="pk-sr">Gesendet</span> ${esc(fmtVal(tx, "B/s"))}</span>`;
// svcCard: one monitored check as a card. The name is a link stretched over the card (Enter and
// click open the check page); the buttons sit above it and stay separate controls.
function svcCard(c, own, { mode = true } = {}) {
  const v = cardValue(c), t = cardTone(c), devId = ckDev(own, c);
  // a card whose value is only the state word ("Kritisch") shows no extra badge
  const badge = isQuiet(c) || c.acked ? ckPill(c) : c.state !== "ok" && !v.stateOnly ? statePill(c.state) : "";
  const msg = cardMsg(c, v);
  return `<article class="pk-panel mo-card">
    <div class="mo-card__head"><h3><a class="mo-card__link" href="${checkPath(devId, c.key)}" data-go data-fk="c:${esc(devId)}|${esc(c.key)}">${esc(c.name)}</a></h3>${badge}${mode ? `<span class="mo-card__act">${modeBtn(c)}</span>` : ""}</div>
    <div class="mo-value${v.word || v.rxtx ? " mo-value--word" : ""}">${v.rxtx ? rxtxHTML(...v.rxtx) : esc(v.text)}</div>
    ${v.sub ? `<p class="pk-small pk-muted">${esc(v.sub)}</p>` : ""}
    ${isNum(v.bar) ? thinBar(v.bar, t, v.low) : ""}
    ${v.spark ? sparkBox(devId, c.key, v.spark, t) : ""}
    ${msg || c.pending ? `<p class="pk-small mo-card__msg">${msg}${pendingTag(c)}</p>` : ""}</article>`;
}
// cardsGrid: the cards of a group; very many (Windows services) show problems first and fold the rest.
const CARD_LIMIT = 12;
function cardsGrid(list, devId, opts = {}, keep = "") {
  let cs = list, more = [];
  if (cs.length > CARD_LIMIT + 4) {
    cs = [...cs].sort(stateFirst);
    const n = Math.max(CARD_LIMIT, cs.filter((c) => c.state !== "ok").length);
    more = cs.slice(n); cs = cs.slice(0, n);
  }
  const grid = (l) => `<div class="pk-grid pk-grid--s">${l.map((c) => svcCard(c, devId, opts)).join("")}</div>`;
  return grid(cs) + (more.length ? `<details class="mo-more" data-keep="${esc(keep)}"><summary>${more.length} weitere anzeigen</summary>${grid(more)}</details>` : "");
}

// ---------- switch ports (snmp:if:*) ----------
const portFilters = new Map(); // device id → all | up | down (kept across the 30-s refresh)
const PORT_ST = { up: ["Verbunden", "green"], down: ["Kein Link", ""], admin: ["Deaktiviert", ""], unknown: ["Unbekannt", ""] };
function portState(c) {
  const m = String(c.msg || ""), s = String((c.facts || {}).Status || "");
  if (/^Verbunden/.test(m)) return "up";
  if (/deaktiviert/i.test(m) || /deaktiviert/i.test(s)) return "admin";
  if (/kein link|down|nicht verbunden/i.test(m)) return "down";
  return "unknown";
}
const portName = (c) => c.key.slice("snmp:if:".length);
const lc = (s) => String(s ?? "").toLowerCase();
// portWatched: with an alarm when the link fails. The list of these ports belongs to the port's own
// device: an attached one brings its list along (c.watch, see fullView).
const portWatched = (dv, c) => {
  const name = portName(c), descr = (c.facts || {}).Beschreibung;
  return ((c.dev ? c.watch : (dv.snmp || {}).interfaces) || []).some((w) => lc(w) === lc(name) || (descr && lc(w) === lc(descr)));
};
function portCount(list, dv) {
  const up = list.filter((c) => portState(c) === "up").length;
  const al = list.filter((c) => portWatched(dv, c)).length;
  return `${list.length} ${list.length === 1 ? "Port" : "Ports"} · ${up} verbunden · ${al} mit Link-Alarm`;
}
const portShown = (ps, f) => f === "all" || (f === "up" ? ps === "up" : f === "down" ? ps === "down" || ps === "admin" : true);
// poeCell renders the PoE column of a port: delivered power (metric poe.port) or the PoE fact.
function poeCell(c) {
  const w = mval(c, "poe.port"), fa = c.facts || {}, f = String(fa.PoE || ""), cls = fa["PoE-Klasse"];
  const sub = cls ? `<small>Klasse ${esc(cls)}</small>` : "";
  if (/^fehler/i.test(f)) return pill("Fehler", "red") + sub;
  if (isNum(w) && w > 0) return esc(fmtVal(w, "W")) + sub;
  if (f) return `<span class="${/^aus/i.test(f) ? "pk-muted" : ""}">${esc(f)}</span>${sub}`;
  return isNum(w) ? esc(fmtVal(w, "W")) + sub : "";
}
// portTitle: "Port 7" for "7" or "Gi1/0/7"; UniFi names its ports "Port 7" already.
const portTitle = (n) => (/^port\b/i.test(String(n)) ? String(n) : "Port " + n);
// portView: the port table; a click on a row (or the port name) opens the port's check page with its
// charts. Columns that do not fit stand below the port (pk-alt-*).
const DASH = '<span class="pk-muted">—</span>';
function portView(list, dv) {
  const f = portFilters.get(dv.id) || "all";
  const hasPoe = list.some((c) => isNum(mval(c, "poe.port")) || (c.facts || {}).PoE);
  const hasNb = list.some((c) => (c.facts || {}).Nachbar || (c.facts || {})["Nachbar-Port"]);
  const rows = [...list].sort(stateFirst).map((c) => {
    const name = portName(c), fa = c.facts || {}, ps = portState(c), uid = esc(ckUid(c));
    const rx = mval(c, "if.rx"), tx = mval(c, "if.tx"), er = mval(c, "if.errors"), hasTraffic = isNum(rx) || isNum(tx);
    const [pl, pt] = PORT_ST[ps], t = isQuiet(c) ? "" : c.state === "crit" ? "red" : c.state === "warn" ? "yellow" : pt;
    const extra = ps === "unknown" ? reasonText(c) : c.reason && c.reason !== c.msg ? c.reason : "";
    const poe = hasPoe ? poeCell(c) : "", nb = [fa.Nachbar, fa["Nachbar-Port"]].filter(Boolean).join(" · ");
    const descr = fa.Beschreibung && fa.Beschreibung !== name ? fa.Beschreibung : "";
    return `<tr data-pst="${ps}" ${rowLink(dv.id, c)} ${portShown(ps, f) ? "" : "hidden"} class="mo-rowlink${ps === "up" ? "" : " pk-table__off"}">
      <td data-value="${esc(name)}"><a href="${checkPath(ckDev(dv.id, c), c.key)}" data-go data-fk="r:${uid}" aria-label="${esc(portTitle(name))} – Verlauf anzeigen"><b>${esc(name)}</b></a>${pendingTag(c)}${descr ? `<small>${esc(descr)}</small>` : ""}<small class="pk-alt-1280">${esc([fa.Geschwindigkeit, fa.Alias].filter(Boolean).join(" · "))}</small>${nb ? `<small class="pk-alt-1280">Nachbar ${esc(nb)}</small>` : ""}</td>
      ${td("Status", `${pill(pl, t)}${isQuiet(c) ? ` ${pill(quietWord(c))}` : ""}${extra || (MUTED_TITLE[c.muted] && isQuiet(c)) ? `<small>${reasonHTML({ ...c, reason: extra, msg: "" })}</small>` : ""}${isNum(er) && er > 0 ? `<small>Fehler ${esc(fmtVal(er, "1/s"))}</small>` : ""}`)}
      ${td("Tempo", esc(fa.Geschwindigkeit || "—"), "pk-nowrap pk-col-1280")}
      ${td("Alias", fa.Alias ? esc(fa.Alias) : DASH, "pk-col-1280")}
      ${hasPoe ? td("PoE", poe || DASH, "pk-nowrap pk-col-800", mval(c, "poe.port") ?? "") : ""}
      ${hasNb ? td("Nachbar", nb ? esc(nb) : DASH, "pk-col-1280") : ""}
      ${td("Empfangen", esc(isNum(rx) ? fmtVal(rx, "B/s") : "—"), "pk-table__num", rx ?? "")}
      ${td("Gesendet", esc(isNum(tx) ? fmtVal(tx, "B/s") : "—"), "pk-table__num", tx ?? "")}
      <td class="pk-col-1280">${hasTraffic ? sparkBox(ckDev(dv.id, c), c.key, { names: ["if.rx", "if.tx"], inst: instOf(c, "if.rx") ?? instOf(c, "if.tx") }, cardTone(c)) : ""}</td>
      ${td("Link-Alarm", `<input type="checkbox" ${can("admin") ? "" : "disabled"} data-port-alarm="${esc(name)}" data-dev="${esc(ckDev(dv.id, c))}" data-descr="${esc(fa.Beschreibung || "")}" data-fk="pa:${uid}" ${portWatched(dv, c) ? "checked" : ""} aria-label="Alarm bei Link-Ausfall für Port ${esc(name)}">`, "", portWatched(dv, c) ? 1 : 0)}
      ${actTd(c)}</tr>`;
  });
  const none = !list.some((c) => portShown(portState(c), f));
  return `<div class="mo-tools"><span class="pk-muted pk-small" data-port-count>${esc(portCount(list, dv))}</span>
      <div class="pk-segments" role="group" aria-label="Ports filtern">${[["all", "Alle"], ["up", "Verbunden"], ["down", "Ohne Link"]].map(([k, l]) => `<button type="button" data-pf="${k}" data-fk="pf:${k}" aria-pressed="${k === f}">${l}</button>`).join("")}</div></div>
    ${tableOf("ports", ["Port", "Status", "Tempo@1280", "Alias@1280", ...(hasPoe ? ["PoE@800"] : []), ...(hasNb ? ["Nachbar@1280"] : []), "#Empfangen", "#Gesendet", "~6 Std.", "Link-Alarm"], rows)}
    <p class="mo-none" data-port-none ${none ? "" : "hidden"}>Keine Ports in dieser Auswahl.</p>`;
}

const seriesCache = new Map(); // device id → {at, series} of GET /api/devices/{id}/series
async function deviceSeries(id, maxAge = 60000) {
  const c = seriesCache.get(id);
  if (c && Date.now() - c.at < maxAge) return c.series;
  const r = await GET(`${ckHost.api(id)}/series`);
  seriesCache.set(id, { at: Date.now(), series: r.series || [] });
  return r.series || [];
}

// td: a cell with its label on a phone; value = what the column sorts by when that is not its text.
const td = (label, html, cls = "", value) => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ""}${value === undefined ? "" : ` data-value="${esc(value)}"`}>${html}</td>`;
const stateFirst = (a, b) => RANK[b.state] - RANK[a.state] || String(a.name).localeCompare(String(b.name), "de", { numeric: true });
const sparkTd = (devId, c, n) => `<td class="pk-col-1280">${isNum(mval(c, n)) ? sparkBox(ckDev(devId, c), c.key, { names: [n], inst: instOf(c, n) }, cardTone(c)) : ""}</td>`;
const stateTd = (c) => td("Zustand", ckPill(c), "", 9 - (RANK[c.state] || 0)); // problems come first
const whyHTML = (c) => (reasonText(c) || (isQuiet(c) && MUTED_TITLE[c.muted]) ? `<small>${reasonHTML(c)}</small>` : "");
// limitsOf: the threshold in effect for a value of a check, for usageTone. A check of an attached
// device carries the limits of that device.
function limitsOf(dv, c, n) {
  const l = c.limits || dv.limits || [], i = instOf(c, n);
  const t = (i && l.find((x) => x.metric === `${n}:${i}`)) || l.find((x) => x.metric === n);
  return !t || t.below ? "" : t.disabled ? "ok" : t;
}
// usageTd: a percentage with its bar and a line below it.
const usageTd = (label, p, sub = "", limits = "") => td(label, isNum(p) ? pctBar(p, "", limits) + (sub ? `<small>${sub}</small>` : "") : DASH, "", isNum(p) ? p : "");

const KIND_VIEWS = {
  node: (list, dv) => tableOf("nodes", ["Knoten", "Zustand", "CPU", "Arbeitsspeicher", "Root-Platte", "Laufzeit@800", "~CPU · 6 Std."], list.map((c) => {
    const mu = mval(c, "mem.used"), mtot = mval(c, "mem.total"), agf = (c.facts || {}).Agent, io = mval(c, "cpu.iowait"), up = mval(c, "uptime");
    return `<tr class="mo-rowlink" ${rowLink(dv.id, c)}><td>${ckLink(dv.id, c, `<b>${esc(c.name)}</b>`)}${c.state === "ok" ? "" : whyHTML(c)}${agf ? `<small data-pk-tip="Zugeordneter Agent">Agent ${esc(agf)}</small>` : ""}</td>
      ${stateTd(c)}${usageTd("CPU", mval(c, "cpu.usage"), isNum(io) ? `<span data-pk-tip="Anteil der Zeit, in der die CPUs auf Datenträger warten">IO-Wartezeit ${esc(fmtPct(io))}</span>` : "", limitsOf(dv, c, "cpu.usage"))}
      ${usageTd("Arbeitsspeicher", mval(c, "mem.usage"), mtot ? `${fmtBytes(mu)} von ${fmtBytes(mtot)}` : "", limitsOf(dv, c, "mem.usage"))}${usageTd("Root-Platte", mval(c, "disk.usage"), "", limitsOf(dv, c, "disk.usage"))}
      ${td("Laufzeit", esc(isNum(up) ? fmtUptime(up) : "—"), "pk-nowrap pk-col-800", up ?? "")}${sparkTd(dv.id, c, "cpu.usage")}${actTd(c)}</tr>`;
  })),
  // the disk column only with containers of Proxmox VE: nobody else reports how full a guest is
  guest: (list, dv, disk = list.some((c) => isNum(mval(c, "guest.disk")))) => tableOf("guests", ["Gast", "Zustand", "Status", "CPU", "Arbeitsspeicher", ...(disk ? ["Root-Platte"] : []), "#Netz ein/aus" + (disk ? "@1440" : "@800"), "~CPU · 6 Std."], [...list].sort((a, b) => RANK[b.state] - RANK[a.state] || (parseInt(a.key.split(":")[2], 10) || 0) - (parseInt(b.key.split(":")[2], 10) || 0) || String(a.name).localeCompare(String(b.name), "de", { numeric: true })).map((c) => {
    const kind = c.key.startsWith("pve:ct:") ? "CT" : c.key.startsWith("docker:ct:") ? "Docker" : "VM", name = c.name.replace(/^(VM|CT|Container)\s+/, "");
    // the message of Proxmox VE repeats values that have a column of their own here
    const st = c.reason || !c.key.startsWith("pve:") ? c : { ...c, msg: String(c.msg || "").split(" · ").filter((x) => !/^(CPU|RAM|Platte) \d/.test(x)).join(" · ") };
    const mu = mval(c, "guest.mem_used"), sa = mval(c, "snapshot.age"), sn = +((c.facts || {}).Snapshots || 0), nin = mval(c, "guest.netin");
    const snap = isNum(sa) ? `<small${sa >= 7 ? ' class="mo-yellow"' : ""}>${sn > 1 ? `${sn} Snapshots, ältester` : "Snapshot"}${sa < 1 ? " von heute" : sa < 2 ? " von gestern" : `${sn > 1 ? " " : ", "}${Math.floor(sa)} Tage alt`}</small>` : "";
    return `<tr class="mo-rowlink" ${rowLink(dv.id, c)}><td data-value="${esc(name)}">${pill(kind)} ${ckLink(dv.id, c, `<b>${esc(name)}</b>`)}${pendingTag(c)}${snap}</td>
      ${stateTd(c)}${td("Status", reasonHTML(st, "—"))}${usageTd("CPU", mval(c, "guest.cpu"), "", limitsOf(dv, c, "guest.cpu"))}${usageTd("Arbeitsspeicher", mval(c, "guest.mem"), mu ? fmtBytes(mu) : "", limitsOf(dv, c, "guest.mem"))}${disk ? usageTd("Root-Platte", mval(c, "guest.disk"), (c.facts || {})["Root-Platte"] ? `von ${esc(c.facts["Root-Platte"])}` : "", limitsOf(dv, c, "guest.disk")) : ""}
      ${td("Netz ein/aus", isNum(nin) ? `${esc(fmtVal(nin, "B/s"))}<small>${esc(fmtVal(mval(c, "guest.netout"), "B/s"))}</small>` : DASH, "pk-table__num" + (disk ? " pk-col-1440" : " pk-col-800"), nin ?? "")}${sparkTd(dv.id, c, "guest.cpu")}${actTd(c)}</tr>`;
  })),
  storage: (list, dv) => tableOf("storage", ["Speicher", "Zustand", "Belegung", "#Frei", "~Belegung · 6 Std."], [...list].sort(stateFirst).map((c) => {
    const u = firstMetric(c, (m) => mUnit(m) === "%"), used = firstMetric(c, (m) => /\.used$/.test(m.n)), tot = firstMetric(c, (m) => /\.total$/.test(m.n));
    const free = used && tot ? Math.max(0, tot.v - used.v) : null, full = fullIn(c);
    return `<tr class="mo-rowlink" ${rowLink(dv.id, c)}><td>${ckLink(dv.id, c, `<b>${esc(c.name)}</b>`)}${pendingTag(c)}${whyHTML(c)}</td>
      ${stateTd(c)}${usageTd("Belegung", u ? u.v : null, used && tot ? `${fmtBytes(used.v)} von ${fmtBytes(tot.v)}` : "", u ? limitsOf(dv, c, u.n) : "")}
      ${td("Frei", (free === null ? "—" : esc(fmtBytes(free))) + (full ? `<small${mval(c, "forecast.days") < 30 ? ' class="mo-yellow"' : ""}>${esc(full)}</small>` : ""), "pk-table__num", free ?? "")}${u ? sparkTd(dv.id, c, u.n) : `<td class="pk-col-1280"></td>`}${actTd(c)}</tr>`;
  })),
  port: (list, dv) => portView(list, dv),
  toner: (list, dv) => tableOf("toner", ["Toner", "Füllstand", "Zustand"], [...list].sort(stateFirst).map((c) => {
    const t = mval(c, "printer.toner");
    return `<tr class="mo-rowlink" ${rowLink(dv.id, c)}><td>${ckLink(dv.id, c, `<b>${esc(c.name.replace(/^Toner\s+/, ""))}</b>`)}</td>
      ${td("Füllstand", levelBar(t, "", isQuiet(c) ? "" : c.state), "", t ?? "")}${stateTd(c)}${actTd(c)}</tr>`;
  })),
};
// nutStatusText turns NUT ups.status flags ("OL CHRG") into German words; unknown flags stay as they are.
// Text that is already German (the server's test answer, e.g. "Netzbetrieb, Akku lädt") is returned unchanged.
const NUT_FLAGS = { OL: "Netzbetrieb", OB: "Läuft auf Batterie", LB: "Akku schwach", HB: "Akku voll", RB: "Akku tauschen", CHRG: "Akku lädt", DISCHRG: "Akku entlädt",
  BYPASS: "Bypass", CAL: "Kalibrierung", OFF: "Ausgeschaltet", OVER: "Überlast", TRIM: "Spannung wird gesenkt", BOOST: "Spannung wird angehoben", FSD: "Wird heruntergefahren", ALARM: "Alarm" };
function nutStatusText(status) {
  if (/[a-zäöü,]/.test(String(status || ""))) return String(status);
  const f = String(status || "").trim().split(/\s+/).filter(Boolean);
  return f.length ? f.map((x) => NUT_FLAGS[x] || x).join(", ") : "";
}
// groupKeys lists, per device (own: the page's device; attached ones by ckDev), the keys of a
// check group (shown and hidden checks) and that device's keys outside it: Map id → {keys, outside},
// only devices with checks in the group.
function groupKeys(st, g, own = "") {
  const out = new Map();
  for (const c of [...(st.checks || []), ...(st.hidden || [])]) {
    if (c.key === REACH_KEY) continue;
    const d = ckDev(own, c);
    if (!out.has(d)) out.set(d, { keys: [], outside: [] });
    out.get(d)[(c.group || "Weitere") === g ? "keys" : "outside"].push(c.key);
  }
  for (const [d, v] of out) if (!v.keys.length) out.delete(d);
  return out;
}
// groupModeBtn opens the mode menu for a whole check group.
function groupModeBtn(st, g) {
  if (!ckHost.edit || !groupKeys(st, g).size) return "";
  return `<button class="pk-iconbtn" type="button" data-mode-group="${esc(g)}" data-fk="g:${esc(g)}" aria-haspopup="menu" aria-expanded="false" data-pk-tip="Alle in dieser Gruppe" aria-label="Überwachung aller Checks der Gruppe ${esc(g)} einstellen">${icon("eye")}</button>`;
}

// hiddenPanel lists the checks switched off by rules (status.hidden) with "Wieder anzeigen".
function hiddenPanel(st) {
  const hid = st.hidden || [];
  if (!hid.length) return "";
  const off = hid.filter((h) => !h.pending);
  const groups = groupBy([...hid].sort(byName), (h) => h.group || "Weitere");
  groups.sort(([a], [b]) => a.localeCompare(b, "de"));
  const sub = off.length ? `${off.length === 1 ? "1 Check wird" : `${off.length} Checks werden`} nicht angezeigt und nicht aufgezeichnet` : `${hid.length === 1 ? "1 Check erscheint" : `${hid.length} Checks erscheinen`} mit der nächsten Abfrage wieder`;
  return foldPanel({ id: "hidden", title: "Ausgeblendet", count: off.length, sub, open: false, body: `<ul class="pk-list">${groups.map(([g, list]) => {
    const n = list.filter((h) => !h.pending).length;
    return `<li><div><b>${esc(g)}</b> <span class="pk-muted">${list.length}</span></div>${n > 1 && ckHost.edit ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-unhide-group="${esc(g)}" data-fk="ug:${esc(g)}">${icon("eye")} Alle wieder anzeigen</button>` : ""}</li>` +
      list.map((h) => `<li><div>${esc(h.name || h.key)}<small class="pk-mono">${esc(h.key)}</small></div>${h.pending ? `<small>Erscheint mit der nächsten Abfrage wieder</small>` : unhideBtn(h)}</li>`).join("");
  }).join("")}</ul>` });
}
const unhideBtn = (h) => !ckHost.edit ? "" : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-unhide="${esc(ckUid(h))}" data-fk="u:${esc(ckUid(h))}" aria-label="${esc(h.name || h.key)} wieder anzeigen">${icon("eye")} Wieder anzeigen</button>`;
// foldPanel: a card that opens and closes; it keeps its state over a refresh (data-keep).
const foldPanel = ({ id, title, count, sub = "", body, open = true, attrs = "" }) => `<details class="pk-panel pk-panel--flush mo-fold" data-keep="${esc(id)}" ${attrs} ${open ? "open" : ""}><summary><b>${title}</b>${isNum(count) ? ` <span class="pk-muted">${count}</span>` : ""}${sub ? `<span class="pk-muted pk-small">${sub}</span>` : ""}</summary>${body}</details>`;

// ---------- check groups (device overview, cards view) ----------
const shortHost = (h) => lc(String(h || "").trim().split(".")[0]);
// attLabel names an attached agent inside its parent: the node, else the agent's name; "" when that
// is the parent's own name (a Proxmox host and the agent on it are one device, as core.labelIn).
const attLabel = (dv, par) => { const l = dv.node || dv.name; return par && shortHost(l) === shortHost(par.name) ? "" : l; };
const groupIndex = (g) => { const i = GROUP_ORDER.indexOf(g); return i < 0 ? 99 : i; };

// checksView renders the check groups of a device: cards, and tables for large groups. st holds
// the checks of its attached devices, too (fullView).
function checksView(dv, st) {
  const checks = st.checks || [];
  if (!checks.length) {
    return (st.hidden || []).length ? empty("Alle Checks ausgeblendet", "Unter „Ausgeblendet“ holst du sie zurück.", "", "eye-off") + hiddenPanel(st) :
      empty("Noch keine Werte", dv.enabled === false ? "Das Gerät ist deaktiviert." : dv.type === "agent" ? "Sobald der Agent seinen ersten Bericht schickt, erscheinen hier die Checks." : "Die erste Abfrage läuft gleich. „Jetzt prüfen“ startet sie sofort.", "", "clock");
  }
  const groups = groupBy(checks, (c) => c.group || "Weitere");
  groups.sort(([a], [b]) => groupIndex(a) - groupIndex(b) || a.localeCompare(b, "de"));
  const summary = ckSummary(st, "cards");
  const notes = dvNotes(dv);
  const order = ["node", "storage", "guest", "port", "card", "toner"];
  return summary + notes + groups.map(([g, list]) => {
    const bad = list.filter((c) => c.state === "crit" || c.state === "warn").length;
    const parts = groupBy(list, (c) => tableKind(c.key) || "card");
    parts.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
    // cards stand next to each other, tables in a card of their own (no card inside a card)
    const inner = parts.map(([k, cs]) => k === "card" ? cardsGrid(cs, dv.id, {}, "more:" + g) : `<div class="pk-panel pk-panel--flush">${KIND_VIEWS[k](cs, dv)}</div>`).join("");
    return `<section class="pk-stack" data-group="${esc(g)}"><div class="mo-tools mo-tools--head"><h2 class="pk-panel__title">${esc(g)} <span class="pk-muted">${list.length}</span></h2><div class="pk-actions">${bad ? badPill(bad, list) : ""}${groupModeBtn(st, g)}</div></div>${inner}</section>`;
  }).join("") + hiddenPanel(st);
}
const badPill = (n, list) => pill(`${n} auffällig`, list.some((c) => c.state === "crit") ? "red" : "yellow");

// ckSummary: the counts line above the checks with the switch between list and cards.
function ckSummary(st, view) {
  const checks = st.checks || [];
  const counts = { ok: 0, info: 0, warn: 0, crit: 0, unknown: 0 };
  checks.forEach((c) => { const s = c.acked ? "ok" : c.state; counts[s in counts ? s : "unknown"]++; });
  const acked = checks.filter((c) => c.acked).length;
  const quiet = checks.filter((c) => c.mode === "quiet").length, fresh = checks.filter(isNew).length, gone = (st.vanished || []).length;
  const hidden = (st.hidden || []).filter((h) => !h.pending).length;
  const facts = [`${checks.length} ${checks.length === 1 ? "Check" : "Checks"}`, acked ? `${acked} quittiert` : "", fresh ? `${fresh} neu` : "", gone ? `${gone} verschwunden` : "", quiet ? `${quiet} nur Anzeige` : "", hidden ? `${hidden} ausgeblendet` : ""].filter(Boolean).join(" · ");
  return `<div class="mo-tools mo-tools--head"><div class="mo-counts">${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => stateDot(k, `${n} ${esc(k === "warn" && n !== 1 ? "Warnungen" : STATES[k][0])}`)).join("")}<span class="pk-muted">${facts}</span></div>${viewSeg(view)}</div>`;
}
const dvNotes = (dv) => (dv.notes ? `<section class="pk-panel"><h2 class="pk-panel__title">Notizen</h2><p class="mo-prewrap">${esc(dv.notes)}</p></section>` : "");

// ---------- service list (device overview, list view) ----------
// One row per check: state, name, a summary line with the current values, sparkline, since. Sections
// by monitoring mode (Überwacht / Nur Anzeige / Ausgeblendet); checked rows get a mode at once.
const viewKey = () => ckHost.store + "-ckview";
const ckViewMode = () => (lsGet(viewKey()) === "cards" ? "cards" : "list");
const viewSeg = (cur) => `<div class="pk-segments" role="group" aria-label="Darstellung">${[["list", "Liste", "list"], ["cards", "Kacheln", "apps"]].map(([k, l, ic]) => `<button type="button" data-ckview="${k}" data-fk="v:${k}" aria-pressed="${k === cur}">${l}</button>`).join("")}</div>`;
const svcSel = new Map(); // device id → Set of checked check keys (kept across the 30-s refresh)
const svcFilter = new Map(); // device id → {q, bad, pick}; pick: "Auswählen" shows the checkboxes
// svcBad: a check that needs a look – warn, crit, unknown, or quiet but would be warn/crit.
const svcBad = (c) => (["warn", "crit", "unknown"].includes(c.state) && !c.acked) || (isQuiet(c) && !!MUTED_TITLE[c.muted]);
const rxtxText = (rx, tx) => `↓ ${fmtVal(rx, "B/s")}  ↑ ${fmtVal(tx, "B/s")}`;
// svcSummary: the current values of a check as one line ({html, text}); a problem's reason comes first.
function svcSummary(c) {
  const k = c.key, fa = c.facts || {}, v = (n) => mval(c, n), has = (n) => isNum(v(n));
  const parts = [], msgSegs = c.msg && c.state === "ok" ? String(c.msg).split(" · ").filter(Boolean) : [];
  if (k.startsWith("snmp:if:")) {
    parts.push(PORT_ST[portState(c)][0]);
    if (fa.Geschwindigkeit) parts.push(fa.Geschwindigkeit);
    if (has("if.rx") || has("if.tx")) parts.push(rxtxText(v("if.rx"), v("if.tx")));
    if (has("if.errors") && v("if.errors") > 0) parts.push(`Fehler ${fmtVal(v("if.errors"), "1/s")}`);
    if (fa.Alias) parts.push(fa.Alias);
    if (has("poe.port") && v("poe.port") > 0) parts.push(`PoE ${fmtVal(v("poe.port"), "W")}`);
    if (fa.Nachbar) parts.push(`Nachbar ${fa.Nachbar}${fa["Nachbar-Port"] ? ` (${fa["Nachbar-Port"]})` : ""}`);
  } else if (updateCheck(k) || /^pve:(disk|zfs|repl|ha|ceph|cert):/.test(k + ":")) {
    // the collector's message already lists the values ("SMART PASSED · 36 °C · Verschleiß 3 % · …")
    parts.push(...String(c.msg || "").split(" · ").filter(Boolean));
  } else if (k.startsWith("pve:node:")) {
    // the node's message already holds CPU, RAM, load and uptime ("online · CPU 23 % · …")
    if (msgSegs.length) parts.push(...msgSegs);
    else {
      if (has("cpu.usage")) parts.push(`CPU ${fmtPct(v("cpu.usage"))}`);
      if (has("mem.usage")) parts.push(`RAM ${fmtPct(v("mem.usage"))}`);
      if (has("uptime")) parts.push(`Laufzeit ${fmtUptime(v("uptime"))}`);
    }
    if (v("mem.total") > 0) parts.push(`RAM ${ofTotal(v("mem.used"), v("mem.total"))}`);
    if (has("disk.usage")) parts.push(`Root ${fmtPct(v("disk.usage"))}`);
  } else if (/^(pve:(vm|ct)|docker:ct):/.test(k)) {
    if (msgSegs.length) parts.push(...msgSegs);
    else {
      if (has("guest.cpu")) parts.push(`CPU ${fmtPct(v("guest.cpu"))}`);
      if (has("guest.mem")) parts.push(`RAM ${fmtPct(v("guest.mem"))}`);
      if (has("guest.disk")) parts.push(`Platte ${fmtPct(v("guest.disk"))}`);
    }
    if (has("guest.netin") || has("guest.netout")) parts.push(`Netz ${rxtxText(v("guest.netin"), v("guest.netout"))}`);
  } else {
    const cv = cardValue(c);
    if (cv.rxtx) parts.push(rxtxText(cv.rxtx[0], cv.rxtx[1]));
    else if (cv.generic && !cv.word) {
      // generic checks list their values ("Spannung 230 V · Frequenz 50 Hz")
      for (const m of (c.metrics || []).filter((x) => isNum(x.v)).slice(0, 5)) parts.push(`${instLabel(m.n, m.i)} ${fmtVal(m.v, mUnit(m))}`);
    } else if (cv.sub && cv.sub.startsWith("Laufzeit")) parts.push(`Laufzeit ${cv.text}`, ...cv.sub.split(" · ").slice(1));
    else if (!cv.stateOnly) {
      // "1 % belegt", "Drehzahl 3.631 U/min", "63 % · 5,9 TiB frei von 16,0 TiB"
      const sub = cv.sub || "";
      if (/^[a-zäöü]/.test(sub)) parts.push(`${cv.text} ${sub}`);
      else if (sub && !/\d/.test(sub)) parts.push(`${sub} ${cv.text}`);
      else parts.push(cv.text, sub);
    }
    if ((cv.generic || cv.stateOnly) && !cv.fromMsg) parts.push(...msgSegs);
  }
  const why = c.state !== "ok" || (isQuiet(c) && MUTED_TITLE[c.muted]) ? reasonText(c) : "";
  // unique parts (spaces normalised: values use a narrow space before the unit, messages a normal one)
  const norm = (x) => String(x).replace(/[\s\u202f\u00a0]+/g, " ").trim().toLowerCase();
  const seen = new Set(String(why).split(" · ").map(norm).filter(Boolean)), rest = [];
  for (const p of parts.filter(Boolean).map(String)) if (!seen.has(norm(p))) { seen.add(norm(p)); rest.push(p); }
  const html = [why ? `<span class="${{ crit: "mo-red", warn: "mo-yellow" }[isQuiet(c) || c.acked ? "" : c.state] || ""}">${reasonHTML(c)}</span>` : "", ...rest.map(esc)].filter(Boolean).join(" · ");
  return { html: html || DASH, text: [why, ...rest].filter(Boolean).join(" · ") };
}
const svcSort = (list) => [...list].sort((a, b) => {
  const ga = a.group || "Weitere", gb = b.group || "Weitere";
  return groupIndex(ga) - groupIndex(gb) || ga.localeCompare(gb, "de") || byName(a, b);
});
const selBox = (attrs, label) => !ckHost.edit ? "" : `<input type="checkbox" ${attrs} aria-label="${esc(label)}">`;
// ackTag marks a check whose open alert is acknowledged.
const ackTag = (a) => (a && a.acked_by ? ` <span class="pk-badge" data-pk-tip="${esc(ackSummary(a))}">${icon("check")}quittiert${a.ack_note ? ", mit Notiz" : ""}</span>` : "");
// svcTr is a row of the service list: name (html) with its checkbox, state, summary, sparkline, since, buttons.
const svcTr = ({ attrs = "", cls = "", box = "", name, st = "", sum = "", spark = "", since = "", act = "" }) => `<tr class="mo-svc__row ${cls}" data-svc ${attrs}>
    <td><div class="mo-pick">${box}<div>${name}</div></div></td><td data-label="Zustand">${st}</td><td data-label="Werte">${sum}</td><td class="pk-col-1280">${spark}</td>
    <td data-label="Seit" class="pk-nowrap pk-col-1280">${since}</td><td class="pk-table__act">${act}</td></tr>`;
const svcQ = (...x) => `data-q="${esc(lc(x.join(" ")))}"`;
// svcRow: one check; sel = the checked keys (null: no checkbox), mode: with the mode button.
function svcRow(c, own, sel, mode, alert) {
  const devId = ckDev(own, c), uid = ckUid(c), s = svcSummary(c), cv = cardValue(c);
  const ackable = alert && !alert.ended && !alert.acked_by ? ` data-ack-id="${esc(alert.id)}"` : "";
  return svcTr({ cls: "mo-rowlink", attrs: `${rowLink(devId, c)}${ackable} data-bad="${svcBad(c) ? 1 : ""}" ${svcQ(c.name, c.key, c.group, s.text)}`,
    box: sel && c.key !== REACH_KEY ? selBox(`data-sel="${esc(uid)}" data-fk="s:${esc(devId)}|${esc(c.key)}" ${sel.has(uid) ? "checked" : ""}`, `${c.name} auswählen`) : "",
    name: ckLink(own, c, `<b>${esc(c.name)}</b>`) + pendingTag(c), st: ckPill(c) + (c.acked ? "" : ackTag(alert)), sum: s.html,
    spark: cv.spark ? sparkBox(devId, c.key, cv.spark, cardTone(c)) : "", since: sinceCell(c), act: mode ? modeBtn(c) : "" });
}
// UPS_ROWS: the values of a UPS check (one with "ups.battery") shown as rows of their own below
// it in the service list – each with its value and sparkline, leading to the check page.
const UPS_ROWS = [["ups.battery", "Akku"], ["ups.runtime", "Restlaufzeit"], ["ups.load", "Last"], ["ups.power", "Leistung"],
  ["ups.input", "Eingangsspannung"], ["ups.output", "Ausgangsspannung"], ["ups.battery_voltage", "Akkuspannung"], ["temp", "Temperatur"]];
function upsRows(c, own) {
  if (!isNum(mval(c, "ups.battery"))) return "";
  const devId = ckDev(own, c), href = checkPath(devId, c.key), rows = [];
  for (const [n, label] of UPS_ROWS) {
    for (const m of (c.metrics || []).filter((x) => x.n === n && isNum(x.v))) {
      const name = m.i ? `${label} ${m.i}` : label;
      rows.push(svcTr({ cls: "mo-rowlink mo-svc__sub", attrs: `data-href="${href}" data-bad="${svcBad(c) ? 1 : ""}" ${svcQ(c.name, c.key, c.group, name)}`,
        name: `<a href="${href}" data-go>${esc(name)}</a>`, sum: `<b>${esc(n === "ups.runtime" && m.v >= 60 ? fmtUptime(m.v * 60) : fmtVal(m.v, mUnit(m)))}</b>`,
        spark: sparkBox(devId, c.key, { names: [n], inst: m.i || "" }, cardTone(c)) }));
    }
  }
  return rows.join("");
}
// svcHiddenRow: a check switched off by a rule (no values, so no link).
function svcHiddenRow(h, sel) {
  const uid = ckUid(h);
  return svcTr({ attrs: `data-bad="" ${svcQ(h.name, h.key, h.group)}`,
    box: h.pending ? "" : selBox(`data-sel="${esc(uid)}" data-fk="s:|${esc(uid)}" ${sel.has(uid) ? "checked" : ""}`, `${h.name || h.key} auswählen`),
    name: esc(h.name || h.key), st: pill("Ausgeblendet"), sum: `<span class="pk-mono pk-muted">${esc(h.key)}</span>${h.pending ? " · Erscheint mit der nächsten Abfrage wieder" : ""}`, act: h.pending ? "" : unhideBtn(h) });
}
// svcVanishedRow: a check of the inventory the device no longer reports (its history stays).
function svcVanishedRow(v, own) {
  const href = checkPath(ckDev(own, v), v.key), uid = esc(ckUid(v)), name = esc(v.name || v.key);
  return svcTr({ cls: "mo-rowlink", attrs: `data-href="${href}" data-bad="1" ${svcQ(v.name, v.key, v.group)}`,
    name: `<a href="${href}" data-go data-fk="r:${uid}"><b>${name}</b></a>`, st: pill("Verschwunden", "yellow"),
    sum: `zuletzt gesehen <span data-pk-tip="${esc(fmtTime(v.last, true))}">${esc(fmtAgo(v.last))}</span> · <span class="pk-mono pk-muted">${esc(v.key)}</span>`,
    act: !ckHost.edit ? "" : `${v.key.startsWith("disk:") ? `<button class="pk-iconbtn" type="button" data-removable="${uid}" data-fk="usb:${uid}" data-pk-tip="Wechseldatenträger: darf fehlen, kein Alarm, solange er nicht angesteckt ist" aria-label="${name} ist ein Wechseldatenträger">${icon("usb")}</button>` : ""}<button class="pk-iconbtn" type="button" data-remove="${uid}" data-fk="rm:${uid}" data-pk-tip="Aus der Inventur entfernen" aria-label="${name} aus der Inventur entfernen">${icon("trash")}</button>` });
}
// svcRows: the rows of a section under group headings ("System 5"), each heading with a checkbox for its group.
function svcRows(list, rowFn, selectable) {
  return groupBy(svcSort(list), (c) => c.group || "Weitere").map(([g, cs]) => {
    const bad = cs.filter((c) => c.state === "crit" || c.state === "warn").length;
    return `<tr class="mo-svc__group pk-table__folder" data-gh><th colspan="6" scope="rowgroup"><div class="mo-pick">${selectable ? selBox("data-selg", `Alle in ${g} auswählen`) : ""}<div>${esc(g)} <span class="pk-muted">${cs.length}</span>${bad ? " " + badPill(bad, cs) : ""}</div></div></th></tr>` + cs.map(rowFn).join("");
  }).join("");
}
function svcSection({ id, title, count, sub = "", rows, open = true, selectable = true, extra = "" }) {
  if (!ckHost.edit) { selectable = false; extra = ""; }
  return foldPanel({ id: "sv:" + id, title, count, sub, open, attrs: "data-sec", body: `${extra ? `<div class="mo-tools">${extra}</div>` : ""}
    <div class="pk-tablewrap"><table class="pk-table pk-table--stack mo-svc"><thead><tr><th><div class="mo-pick">${selectable ? selBox("data-sela", `Alle in ${title} auswählen`) : ""}<div>Dienst</div></div></th><th>Zustand</th><th>Werte</th><th class="pk-col-1280">6 Std.</th><th class="pk-col-1280">Seit</th><th><span class="pk-sr">Aktionen</span></th></tr></thead>
    <tbody>${rows}<tr data-none hidden><td colspan="6" class="pk-muted">Keine Treffer.</td></tr></tbody></table></div>` });
}
// svcList renders the device overview as a service list; st holds the checks of its attached
// devices, too (fullView), alerts their alerts.
function svcList(dv, st, alerts = []) {
  const checks = st.checks || [], hid = st.hidden || [];
  if (!checks.length && !hid.length && !(st.vanished || []).length) return checksView(dv, st);
  const sel = svcSel.get(dv.id) || new Set();
  const known = new Set([...checks.map(ckUid), ...hid.filter((h) => !h.pending).map(ckUid)]);
  for (const k of [...sel]) if (!known.has(k)) sel.delete(k);
  svcSel.set(dv.id, sel);
  const f = svcFilter.get(dv.id) || { q: "", bad: false };
  const mon = checks.filter((c) => !isQuiet(c)), qu = checks.filter((c) => c.mode === "quiet"), nw = checks.filter(isNew);
  const van = st.vanished || [], off = hid.filter((h) => !h.pending).length;
  const nBad = checks.filter(svcBad).length;
  const open = new Map(alerts.filter((a) => !a.ended).map((a) => [alertUid(a, dv.id), a]));
  const row = (c) => svcRow(c, dv.id, sel, true, open.get(ckUid(c))) + upsRows(c, dv.id);
  const tools = `<div class="mo-tools mo-tools--head"><label class="pk-search">${icon("search")}<input class="pk-input" type="search" data-svq data-fk="svq" value="${esc(f.q)}" placeholder="Dienste suchen" aria-label="Dienste suchen" autocomplete="off"></label>
    <div class="pk-segments" role="group" aria-label="Nach Zustand filtern"><button type="button" data-svb="" data-fk="svb:0" aria-pressed="${!f.bad}">Alle</button><button type="button" data-svb="1" data-fk="svb:1" aria-pressed="${!!f.bad}">Auffällig${nBad ? ` (${nBad})` : ""}</button></div>
    ${ckHost.edit ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-svpick data-fk="svpick" aria-pressed="${!!f.pick}">${f.pick ? "Fertig" : "Auswählen"}</button>` : ""}</div>`;
  const secs = [
    nw.length ? svcSection({ id: "new", title: "Neu gefunden", count: nw.length, sub: "noch nicht übernommen – lösen keinen Alarm aus", rows: svcRows(nw, row, true),
      extra: `<button class="pk-btn pk-btn--small" type="button" data-accept-all data-fk="acc-all">${icon("check")} Alle übernehmen</button><span class="pk-muted pk-small">Oder über „Auswählen“ einzelne anhaken und „Nur anzeigen“ oder „Ausblenden“ wählen.</span>` }) : "",
    van.length ? svcSection({ id: "vanished", title: "Verschwunden", count: van.length, sub: "meldet das Gerät nicht mehr", rows: svcRows(van, (v) => svcVanishedRow(v, dv.id), false), selectable: false,
      extra: `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-remove-all data-fk="rm-all">${icon("trash")} Alle entfernen</button><span class="pk-muted pk-small">Entfernte Dienste gelten als neu, wenn sie wieder auftauchen.</span>` }) : "",
    mon.length ? svcSection({ id: "alert", title: "Überwachte Dienste", count: mon.length, sub: "lösen bei Problemen Alarme aus", rows: svcRows(mon, row, true) }) : "",
    qu.length ? svcSection({ id: "quiet", title: "Nur Anzeige", count: qu.length, sub: "werden aufgezeichnet, lösen aber keinen Alarm aus", rows: svcRows(qu, row, true) }) : "",
    hid.length ? svcSection({ id: "off", title: "Ausgeblendet", count: off, sub: "werden nicht angezeigt und nicht aufgezeichnet", rows: svcRows(hid, (h) => svcHiddenRow(h, sel), true), open: false }) : "",
  ].join("");
  const bulk = !ckHost.edit ? "" : `<div class="pk-panel mo-bulk" data-sv-bulk role="region" aria-label="Ausgewählte Dienste" hidden><b data-sv-n aria-live="polite"></b>
    ${RULE_MODES.map(([m, , ic, sub]) => `<button class="pk-btn${m === "alert" ? "" : " pk-btn--plain"} pk-btn--small" type="button" data-bulk="${m}" data-fk="b:${m}" data-pk-tip="${esc(sub)}">${icon(ic)} ${esc(RULE_MODE_SHORT[m])}</button>`).join("")}
    <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-bulk-ack data-fk="b:ack" data-pk-tip="Keine Erinnerungen mehr, bis es schlimmer wird">${icon("check")} Quittieren</button>
    <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-bulk-clear data-fk="b:clear">Auswahl aufheben</button></div>`;
  return ckSummary(st, "list") + dvNotes(dv) + tools + secs + bulk;
}
// applySvFilter shows the rows matching the search words (all of them, in name, key, group or
// summary) and, with "Auffällig", only the checks that need a look; empty group headings hide.
function applySvFilter(root, f) {
  const words = lc(f.q).trim().split(/\s+/).filter(Boolean);
  qsa("[data-sec]", root).forEach((sec) => {
    let any = 0, gh = null, n = 0;
    const close = () => { if (gh) gh.hidden = n === 0; };
    qsa("tbody > tr", sec).forEach((tr) => {
      if ("gh" in tr.dataset) { close(); gh = tr; n = 0; return; }
      if (!("svc" in tr.dataset)) return;
      const show = words.every((w) => tr.dataset.q.includes(w)) && (!f.bad || tr.dataset.bad === "1");
      tr.hidden = !show;
      if (show) { n++; any++; }
    });
    close();
    const none = qs("tr[data-none]", sec);
    if (none) none.hidden = any > 0;
  });
}
// groupRowsOf: the check rows under a group heading (up to the next heading).
function groupRowsOf(gh) {
  const out = [];
  for (let tr = gh.nextElementSibling; tr && "svc" in tr.dataset; tr = tr.nextElementSibling) out.push(tr);
  return out;
}
// syncSel brings checkboxes, headings and the action bar in line with the checked keys.
function syncSel(root, sel) {
  const boxOf = (tr) => qs("input[data-sel]", tr);
  qsa("tr[data-svc]", root).forEach((tr) => { const b = boxOf(tr); if (b) b.checked = sel.has(b.dataset.sel); });
  const mark = (box, rows) => {
    const bs = rows.filter((tr) => !tr.hidden).map(boxOf).filter(Boolean), on = bs.filter((b) => b.checked).length;
    box.checked = bs.length > 0 && on === bs.length;
    box.indeterminate = on > 0 && on < bs.length;
    box.disabled = bs.length === 0;
  };
  qsa("input[data-selg]", root).forEach((b) => mark(b, groupRowsOf(b.closest("tr"))));
  qsa("input[data-sela]", root).forEach((b) => mark(b, qsa("tr[data-svc]", b.closest("table"))));
  const bar = qs("[data-sv-bulk]", root);
  if (bar) {
    bar.hidden = sel.size === 0;
    qs("[data-sv-n]", bar).textContent = `${sel.size} ${sel.size === 1 ? "Dienst" : "Dienste"} ausgewählt:`;
    // "Quittieren" only for checked checks with an open, unacknowledged alert
    const ack = qs("[data-bulk-ack]", bar), n = qsa("tr[data-ack-id]", root).filter((tr) => { const b = qs("input[data-sel]", tr); return b && sel.has(b.dataset.sel); }).length;
    if (ack) { ack.hidden = n === 0; ack.lastChild.textContent = n > 1 ? ` Quittieren (${n})` : " Quittieren"; }
  }
}

