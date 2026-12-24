// Agents, maintenance windows, network scan and status pages.
"use strict";

// ---------- Agents ----------
function cmpVer(a, b) {
  const pa = String(a || "").replace(/^v/, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
const isVer = (v) => /^v?\d+(\.\d+)*/.test(String(v || ""));

function agentList(list, version) {
  if (!list.length) return `${empty("Noch kein Agent angemeldet", "Führe einen der Befehle oben auf einem Server aus – nach etwa einer Minute steht er hier.", "", "desktop")}`;
  return `${tableOf("agents", ["Server", "Zustand", "Gehört zu@1280", "Betriebssystem@800", "Agent", "Letzter Kontakt"], [...list].sort(byName).map((d) => {
      const st = devState(d);
      const old = isVer(d.agent_version) && isVer(version) && cmpVer(d.agent_version, version) < 0;
      return `<tr class="${st === "disabled" ? "pk-table__off" : ""}">
        <td><a href="/devices/${enc(d.id)}" data-go>${esc(d.name)}</a><div class="pk-small pk-muted pk-mono">${esc(d.host || "")}</div>${d.parent_id ? `<small class="pk-alt-1280 pk-break--any">gehört zu ${esc(d.parent_name || "einem Gerät")}</small>` : ""}<small class="pk-alt-800">${esc(d.platform || OS_LABELS[d.os] || d.os || "")}</small></td>
        <td data-label="Zustand">${statePill(st)}</td>
        <td data-label="Gehört zu" class="pk-col-1280">${d.parent_id ? `<a href="/devices/${enc(d.parent_id)}" data-go>${esc(d.parent_name || "Gerät")}</a>` : '<span class="pk-muted">—</span>'}</td>
        <td data-label="Betriebssystem" class="pk-col-800">${esc(d.platform || "—")}<div class="pk-small pk-muted">${esc(OS_LABELS[d.os] || d.os || "")}</div></td>
        <td data-label="Agent">${d.agent_version ? (old ? pill(`${d.agent_version} – veraltet`, "yellow") : `<span class="pk-mono pk-small">${esc(d.agent_version)}</span>`) : '<span class="pk-muted">—</span>'}</td>
        <td data-label="Letzter Kontakt" class="pk-nowrap" data-value="${d.last_poll || 0}" data-pk-tip="${esc(fmtTime(d.last_poll, true))}">${esc(fmtAgo(d.last_poll))}</td></tr>`;
    }), false)}`;
}

PAGES["/agents"] = async (el, token) => {
  const draw = async () => {
    const r = await GET("/api/agents");
    if (token !== pageToken) return;
    const bins = r.binaries || [];
    el.innerHTML = pageHead("Agents", "Der PK95-Agent läuft als Dienst auf Linux- und Windows-Servern und schickt seine Werte per HTTPS an diesen Server – auch hinter einer Firewall, ohne offene Ports auf dem Server.") +
      `<div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">So kommt ein Server dazu</h2></div><ol class="mo-steps">
        <li><span><b>Befehl kopieren</b> – unten für Linux (Debian, Ubuntu, Proxmox-Hosts …) oder Windows (Server 2016 und neuer, Windows 10/11).</span></li>
        <li><span><b>Auf dem Server ausführen</b> – als root bzw. in einer PowerShell „Als Administrator“. Das Skript lädt den Agent von hier, prüft die SHA-256-Prüfsumme, meldet ihn mit dem Anmeldeschlüssel an und richtet den Dienst ein.</span></li>
        <li><span><b>Fertig</b> – nach etwa einer Minute steht der Server unten in der Liste. Dienste und Schwellwerte stellst du auf seiner Seite unter „Einstellungen“ ein.</span></li></ol></div>
      <div class="pk-grid pk-grid--l">
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Linux</h2><span class="pk-tag">bash</span></div>
          <p class="pk-muted">Als root in der Shell des Servers:</p>${r.linux_cmd ? codeBlock(r.linux_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Linux.")}</div>
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Windows</h2><span class="pk-tag">PowerShell</span></div>
          <p class="pk-muted">In einer PowerShell, die „Als Administrator“ läuft:</p>${r.windows_cmd ? codeBlock(r.windows_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Windows.")}</div>
      </div>
      <div class="pk-grid pk-grid--l">
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Anmeldung</h2><div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-rotate>${icon("key")} Neu erzeugen</button></div></div>
          <dl class="pk-kv">
            <div><dt>Anmeldeschlüssel</dt><dd>${r.enroll_key ? codeBlock(r.enroll_key) : DASH}<div class="pk-small pk-muted">Nur für die Installation. Jeder Agent bekommt danach eigene Zugangsdaten.</div></dd></div>
            <div><dt>Server-Adresse</dt><dd class="pk-mono">${esc(r.server_url || "—")}<div class="pk-small pk-muted mo-sans">So erreichen die Agents diesen Server. Ändern unter <a href="/settings" data-go>Einstellungen → Allgemein</a>.</div></dd></div>
            <div><dt>Fingerabdruck</dt><dd><span class="pk-mono pk-small">${esc(r.fingerprint || "—")}</span><div class="pk-small pk-muted">Der Agent prüft das Zertifikat dieses Servers anhand des Fingerabdrucks – auch wenn es selbst signiert ist.</div></dd></div>
            <div><dt>Version</dt><dd>${esc(r.version || "—")}</dd></div>
            <div><dt>Updates</dt><dd>${r.auto_update ? `${pill("automatisch", "green")} <span class="pk-small pk-muted">Agents aktualisieren sich selbst auf diese Version.</span>${(r.rollout || []).map((x) => `<div class="pk-small pk-muted">${x.stopped ? `${pill("angehalten", "yellow")} ` : ""}${esc(x.text)}</div>`).join("")}` : `${pill("aus")} <span class="pk-small pk-muted">Einschalten unter <a href="/settings#agents" data-go>Einstellungen → Agents</a>.</span>`}</dd></div>
          </dl></div>
        <div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Agent-Dateien</h2></div>
          ${bins.length ? `${tableOf("agentfiles", ["System", "Datei", "#Größe", "SHA-256"], bins.map((b) => `<tr class="${b.available ? "" : "pk-table__off"}"><td><b>${esc(OS_LABELS[b.os] || b.os)}</b><div class="pk-small pk-muted">${esc(ARCH_LABELS[b.arch] || b.arch)}</div></td>
            <td data-label="Datei" class="pk-mono pk-small">${esc(b.file)}</td>
            <td data-label="Größe" class="pk-table__num" data-value="${b.size || 0}">${b.available ? esc(fmtBytes(b.size)) : "—"}</td>
            <td data-label="SHA-256">${b.sha256 ? `<span class="pk-mono pk-small" data-pk-tip="${esc(b.sha256)}">${esc(b.sha256.slice(0, 12))}…</span> <button class="pk-iconbtn" type="button" data-pk-tip="Prüfsumme kopieren" aria-label="Prüfsumme kopieren" data-pk-copy="${esc(b.sha256)}">${icon("copy")}</button>` : '<span class="pk-muted">—</span>'}</td>
            <td class="pk-table__act">${b.available ? `<a class="pk-btn pk-btn--plain pk-btn--small" href="/agent/download/${enc(b.os)}/${enc(b.arch)}" download>${icon("download")} Laden</a>` : pill("fehlt", "red")}</td></tr>`))}` : `${empty("Keine Agent-Dateien", "Im Docker-Image liegen sie unter /opt/pk95monitoring/agents.", "", "download")}`}
          <p class="mo-none">Manuell: <code>PK95_ENROLL_KEY=SCHLÜSSEL pk95agent install --server URL --fingerprint SHA256</code>. Entfernen: <code>pk95agent uninstall</code>.
            Für einen Proxmox-Knoten oder ein anderes Gerät, das der Agent ergänzen soll: auf dessen Seite „Agent hinzufügen“ (oder <code>--device ID --node KNOTEN</code>).</p></div>
      </div>
      <div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Angemeldete Agents <span class="pk-muted pk-small">${(r.agents || []).length}</span></h2></div><div data-agents>${agentList(r.agents || [], r.version)}</div></div>`;
    qs("[data-rotate]", el).onclick = async (e) => {
      const btn = e.currentTarget;
      if (await confirmDialog({ title: "Neuen Anmeldeschlüssel erzeugen?", text: "Der bisherige Schlüssel funktioniert danach nicht mehr für neue Installationen, auch nicht in schon kopierten Befehlen. Angemeldete Agents bleiben verbunden – sie haben eigene Zugangsdaten.", button: "Neu erzeugen", tone: "" }))
        run(btn, async () => { await POST("/api/agents/key"); await draw(); }, "Neuer Anmeldeschlüssel erzeugt.");
    };
  };
  el.innerHTML = pageHead("Agents", "Lade …");
  await draw();
  every(30000, token, async () => {
    const r = await GET("/api/agents");
    if (token !== pageToken) return;
    const box = qs("[data-agents]", el);
    if (box) box.innerHTML = agentList(r.agents || [], r.version);
  });
};

// ---------- maintenance windows ----------
const WDAYS = [[1, "Mo", "Montag"], [2, "Di", "Dienstag"], [3, "Mi", "Mittwoch"], [4, "Do", "Donnerstag"], [5, "Fr", "Freitag"], [6, "Sa", "Samstag"], [0, "So", "Sonntag"]];

// allFolders lists every folder path of the groups, parents included ("Server", "Server/Nord").
function allFolders(groups) {
  const out = new Set();
  for (const g of groups || []) {
    const parts = String(g || "").split("/").filter(Boolean);
    parts.forEach((_, i) => out.add(parts.slice(0, i + 1).join("/")));
  }
  return [...out].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
}

function windowState(w) {
  if (!w.enabled) return pill("Aus");
  if (w.active_until > nowSec()) return pill(`Läuft bis ${fmtTime(w.active_until)}`, "yellow");
  return w.next ? pill("Geplant", "blue") : pill("Abgelaufen");
}

function windowTargets(w, names) {
  const parts = [];
  for (const f of w.folders || []) parts.push(`<span class="pk-nowrap">${icon("folder", "mo-inline")}${esc(f)}</span>`);
  for (const id of w.devices || []) parts.push(esc(names[id] || id));
  return parts.join(", ");
}

// targetPicker is the folder/device list of a dialog (field "targets"); sel holds "f:<folder>"
// and "d:<id>". bindTargetPicker wires search and counter, pickedTargets reads the choice.
function targetPicker(devices, groups, sel, label = "Gilt für", { optional = false, hint = "Ein Ordner gilt auch für Geräte, die später hineinkommen. Angehängte Agents sind immer dabei." } = {}) {
  const items = [...allFolders(groups).map((f) => ["f:" + f, f, "Ordner", true]), ...devices.map((d) => ["d:" + d.id, d.name, d.group || "", false])];
  return `<span class="pk-label${optional ? "" : " pk-label--required"}">${esc(label)} <span class="pk-muted pk-small" data-tcount></span></span>
    <input class="pk-input" type="search" data-tfind placeholder="Ordner oder Gerät suchen …" aria-label="Ordner oder Gerät suchen">
    <div class="mo-picklist">${items.length ? items.map(([k, l, sub, isF]) => `<label class="pk-check" data-tl="${esc((l + " " + sub).toLowerCase())}"><input type="checkbox" data-t="${esc(k)}" ${sel.has(k) ? "checked" : ""}><span>${isF ? icon("folder", "mo-inline") : ""}<b>${esc(l)}</b>${sub && !isF ? ` <span class="pk-muted pk-small">${esc(sub)}</span>` : ""}${isF ? ` <span class="pk-muted pk-small">mit Unterordnern</span>` : ""}</span></label>`).join("") : `<span class="pk-muted">Noch keine Geräte.</span>`}</div>
    <span class="pk-help">${esc(hint)}</span>`;
}
function bindTargetPicker(dl) {
  const count = () => {
    const n = qsa("[data-t]:checked", dl).length;
    qs("[data-tcount]", dl).textContent = n ? `(${n} gewählt)` : "";
  };
  qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", count));
  count();
  qs("[data-tfind]", dl).addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    qsa("[data-tl]", dl).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); });
  });
}
function pickedTargets(dl) {
  const picked = qsa("[data-t]:checked", dl).map((x) => x.dataset.t);
  return { folders: picked.filter((k) => k.startsWith("f:")).map((k) => k.slice(2)), devices: picked.filter((k) => k.startsWith("d:")).map((k) => k.slice(2)) };
}
const targetSet = (x) => new Set([...(x.folders || []).map((f) => "f:" + f), ...(x.devices || []).map((id) => "d:" + id)]);

// weekdayChips is the choice of weekdays (data-wd) for a field of type "html".
const weekdayChips = (days) => `<span class="pk-label">Wochentage</span><div class="pk-stack mo-checks">${WDAYS.map(([d, sh, l]) =>
  `<label class="pk-check" data-pk-tip="${l}"><input type="checkbox" data-wd value="${d}" ${(days || []).includes(d) ? "checked" : ""}><span>${sh}</span></label>`).join("")}</div>`;
const pickedWeekdays = (root) => qsa("[data-wd]:checked", root).map((x) => Number(x.value));

// windowDialog creates (w = null) or edits a maintenance window.
function windowDialog(w, devices, groups, done) {
  w = w || { enabled: true, repeat: "monthly", week: 2, weekdays: [2], offset: 0, day: 1, start: "22:00", minutes: 240, devices: [], folders: [], note: "" };
  const mmode = w.repeat === "monthly" && !w.week ? "day" : "week";
  const wd1 = (w.weekdays || [])[0] ?? 2;
  const targets = targetPicker(devices, groups, targetSet(w));
  const d = formDialog({
    title: w.id ? "Wartungsfenster bearbeiten" : "Neues Wartungsfenster", button: "Speichern",
    text: "Während des Fensters gibt es für die Geräte keine neuen Alarme und keine Benachrichtigungen; was erst dann ausfällt, zählt im Bericht als verfügbar. Schon offene Alarme laufen weiter. Die Werte werden weiter aufgezeichnet.",
    fields: [
      { name: "name", label: "Name", value: w.name, required: true, placeholder: "z. B. Windows-Updates Server", wide: true },
      { name: "repeat", label: "Wiederholung", type: "select", value: w.repeat, options: [["once", "Einmalig"], ["daily", "Täglich"], ["weekly", "Wöchentlich"], ["monthly", "Monatlich"]] },
      { name: "date", label: "Datum", type: "date", value: w.date || isoDay(new Date()) },
      { name: "mmode", label: "Monatlich am", type: "select", value: mmode, options: [["week", "Wochentag (z. B. 2. Dienstag)"], ["day", "Tag des Monats"]] },
      { name: "day", label: "Tag", type: "number", min: 1, max: 31, value: w.day || 1, hint: "Bei kürzeren Monaten der letzte Tag." },
      { name: "week", label: "Woche", type: "select", value: w.week || 2, options: [[1, "1."], [2, "2."], [3, "3."], [4, "4."], [5, "letzter"]] },
      { name: "wday", label: "Wochentag", type: "select", value: wd1, options: WDAYS.map(([v, , l]) => [v, l]) },
      { name: "offset", label: "Versatz (Tage)", type: "number", min: -7, max: 14, value: w.offset || 0, hint: "z. B. 2 = Donnerstag nach dem Microsoft-Patchday (2. Dienstag)." },
      { type: "html", name: "weekdays", wide: true, html: weekdayChips(w.weekdays) },
      { name: "start", label: "Beginn", type: "time", value: w.start || "22:00" },
      { name: "hours", label: "Dauer (Std.)", type: "number", min: 0.25, max: 168, step: 0.25, value: (w.minutes || 240) / 60 },
      { type: "html", name: "targets", wide: true, html: targets },
      { name: "note", label: "Notiz", value: w.note, placeholder: "z. B. Patchday, Neustarts erlaubt", wide: true },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: w.enabled, wide: true, hint: "Ausgeschaltete Fenster bleiben gespeichert, starten aber keine Wartung." },
      { name: "public", label: "Auf der Statusseite ankündigen", type: "checkbox", value: w.public, wide: true, hint: "Name, Notiz und Zeit stehen dort ab 14 Tage vorher – mit den betroffenen Diensten." },
    ],
    onMount: (dl) => {
      const f = qs("form", dl);
      const show = () => {
        const v = formValues(f);
        const vis = { date: v.repeat === "once", mmode: v.repeat === "monthly", day: v.repeat === "monthly" && v.mmode === "day",
          week: v.repeat === "monthly" && v.mmode === "week", wday: v.repeat === "monthly" && v.mmode === "week",
          offset: v.repeat === "monthly" && v.mmode === "week", weekdays: v.repeat === "weekly" };
        for (const [k, on] of Object.entries(vis)) qs(`[data-field="${k}"]`, dl).hidden = !on;
      };
      qsa('[name="repeat"], [name="mmode"]', dl).forEach((x) => x.addEventListener("change", show));
      show();
      bindTargetPicker(dl);
    },
    submit: async (v, dl) => {
      const body = {
        name: v.name, enabled: v.enabled, public: v.public, repeat: v.repeat, start: v.start, minutes: Math.round((v.hours || 0) * 60), note: v.note,
        ...pickedTargets(dl), weekdays: [],
      };
      if (v.repeat === "once") body.date = v.date;
      if (v.repeat === "weekly") body.weekdays = pickedWeekdays(dl);
      if (v.repeat === "monthly") {
        if (v.mmode === "day") body.day = v.day;
        else Object.assign(body, { week: Number(v.week), weekdays: [Number(v.wday)], offset: v.offset });
      }
      try {
        const r = w.id ? await PUT(`/api/maintenance/${enc(w.id)}`, body) : await POST("/api/maintenance", body);
        toast(r.active_until ? `Gespeichert – läuft jetzt bis ${fmtTime(r.active_until)}.` : r.next ? `Gespeichert – nächstes Mal ${fmtTime(r.next, true)}.` : "Gespeichert.");
      } catch (err) {
        if (err.fields) {
          if (err.fields.minutes) err.fields.hours = err.fields.minutes;
          for (const k of ["week", "offset"]) if (err.fields[k] && v.mmode !== "week") delete err.fields[k];
          if (err.fields.weekdays && v.repeat === "monthly") err.fields.wday = err.fields.weekdays;
        }
        throw err;
      }
      await done();
    },
  });
  return d;
}

PAGES["/maintenance"] = async (el, token) => {
  const load = () => Promise.all([GET("/api/maintenance"), GET("/api/devices")]);
  let [mw, dv] = await load();
  if (token !== pageToken) return;
  const draw = () => {
    const devices = (dv.devices || []).slice().sort(byName);
    const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
    const list = mw.windows || [];
    el.innerHTML = pageHead("Wartungsfenster", "Geplante Wartung für Geräte und Ordner – einmalig oder wiederkehrend, z. B. für Updates und Neustarts.",
      `<button class="pk-btn mo-need-op" type="button" data-new>${icon("plus")} Wartungsfenster</button>`) +
      (list.length ? `<div class="pk-panel pk-panel--flush">${tableOf("maintenance", ["Name", "Zeitplan", "Gilt für", "Status", "Nächstes Mal@800"], list.map((w) => `<tr>
          <td><b>${esc(w.name)}</b>${w.public ? ` <span class="pk-tag">Statusseite</span>` : ""}${w.note ? `<div class="pk-muted pk-small">${esc(w.note)}</div>` : ""}</td>
          <td data-label="Zeitplan">${esc(w.schedule)}</td>
          <td data-label="Gilt für">${windowTargets(w, names) || "—"}<div class="pk-muted pk-small">${w.matches} ${w.matches === 1 ? "Gerät" : "Geräte"}</div></td>
          <td data-label="Status">${windowState(w)}${w.enabled && w.next ? `<small class="pk-alt-800">${esc(fmtTime(w.next, true))}</small>` : ""}</td>
          <td data-label="Nächstes Mal" class="pk-nowrap pk-col-800" data-value="${(w.enabled && w.next) || 9e12}">${w.enabled && w.next ? esc(fmtTime(w.next, true)) : "—"}</td>
          <td class="pk-table__act"><span class="mo-need-op"><button class="pk-iconbtn" type="button" data-edit="${esc(w.id)}" data-pk-tip="Bearbeiten" aria-label="${esc(w.name)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn" type="button" data-del="${esc(w.id)}" data-pk-tip="Löschen" aria-label="${esc(w.name)} löschen">${icon("trash")}</button></span></td>
        </tr>`))}</div>`
        : `<div class="pk-panel">${empty("Noch keine Wartungsfenster", "Lege z. B. ein Fenster für den Microsoft-Patchday an: monatlich am 2. Dienstag, 2 Tage Versatz, 22:00 Uhr, 4 Stunden – für den Ordner deiner Windows-Server.", `<button class="pk-btn mo-need-op" type="button" data-new2>${icon("plus")} Wartungsfenster anlegen</button>`, "wrench")}</div>`);
    const reload = async () => { [mw, dv] = await load(); if (token === pageToken) draw(); };
    qsa("[data-new], [data-new2]", el).forEach((b) => b.onclick = () => windowDialog(null, devices, dv.groups, reload));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => windowDialog(list.find((w) => w.id === b.dataset.edit), devices, dv.groups, reload));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const w = list.find((x) => x.id === b.dataset.del);
      if (!await confirmDialog({ title: `„${w.name}“ löschen?`, text: w.active_until > nowSec() ? "Das Fenster läuft gerade – die Wartung der Geräte endet damit sofort." : "" })) return;
      await run(b, async () => { await DEL(`/api/maintenance/${enc(w.id)}`); await reload(); }, "Wartungsfenster gelöscht.");
    });
  };
  draw();
};

// ---------- network scan ----------
const PORT_NAMES = { 22: "SSH", 53: "DNS", 80: "HTTP", 443: "HTTPS", 445: "SMB", 631: "IPP", 1433: "SQL Server", 3389: "RDP", 3493: "NUT",
  5001: "Synology", 5985: "WinRM", 8006: "Proxmox", 8007: "PBS", 8443: "UniFi", 9100: "JetDirect", 9419: "Veeam" };
const SCAN_TYPES = { opnsense: "OPNsense", unifi: "UniFi-Konsole", proxmox: "Proxmox VE", pbs: "Proxmox Backup Server", veeam: "Veeam", redfish: "Server-Hardware", nut: "USV (NUT)", snmp: "SNMP-Gerät", net: "Netzwerk-Checks" };

// scanPrefill is what the device dialog gets for a found host.
function scanPrefill(h) {
  const short = (h.name || "").split(".")[0];
  const pre = { name: short || h.label.replace(/^Weboberfläche „(.*)“$/, "$1"), host: h.ip };
  if (h.suggest === "snmp") pre.snmp = { version: "2c", port: 161, profile: h.profile || "auto", interfaces: [], oids: [] };
  if (h.suggest === "net") {
    pre.checks = [{ type: "ping", name: "Ping", target: "" }];
    if (h.port) {
      const scheme = h.port === 80 ? "http" : "https", port = h.port === 80 || h.port === 443 ? "" : `:${h.port}`;
      pre.checks.push({ type: "http", name: "Weboberfläche", target: `${scheme}://${h.ip}${port}/`, ignore_tls: scheme === "https" });
    }
  }
  return pre;
}

PAGES["/discover"] = async (el, token) => {
  let st = await GET("/api/scan");
  if (token !== pageToken) return;
  let filter = "new", timer = null;
  const poll = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (token !== pageToken) return;
      if (pointerHeld || qs("dialog[open]")) return poll(); // the form above is not redrawn, so input in it does not matter
      try { st = await GET("/api/scan"); } catch (e) { /* keep the last state */ }
      if (token === pageToken) draw();
    }, 1500);
  };
  // The form is drawn once: a running scan and the filters below redraw only what depends on them,
  // so what is typed stays.
  const defaults = () => st.defaults || [];
  el.innerHTML = pageHead("Netzwerk-Scan", "Sucht in den Netzen des Kunden nach Geräten, die noch nicht überwacht werden, und schlägt vor, wie sie überwacht werden können.") +
    `<div class="pk-grid pk-grid--l"><div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Netze durchsuchen</h2></div>
        <form class="pk-stack" data-scan novalidate>${formError()}<div class="pk-form">
          ${field({ name: "ranges", label: "Netze", type: "textarea", rows: 4, value: (st.ranges && st.ranges.length ? st.ranges : defaults()).join("\n"), mono: true, wide: true, placeholder: "192.168.1.0/24",
            hint: "Je Zeile ein Netz (192.168.1.0/24), ein Bereich (192.168.1.10-192.168.1.50) oder eine Adresse. Höchstens /22 je Netz, 4096 Adressen insgesamt." })}
          ${field({ name: "community", label: "SNMP-Community", value: st.community || "public", mono: true, hint: "Zum Erkennen von Druckern, Switches, USVs und NAS. Leer = ohne SNMP." })}
        </div>
        ${defaults().length ? `<p class="pk-muted pk-small">Netze der überwachten Geräte: ${defaults().map((d) => `<code>${esc(d)}</code>`).join(", ")} <button class="pk-link" type="button" data-defaults>übernehmen</button></p>` : `<p class="pk-muted pk-small">Noch keine Geräte mit Adresse – Netz von Hand eintragen.</p>`}
        <div data-progress></div>
        <div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit"></button></div></form></div>
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">So wird gesucht</h2></div>
          <ul class="pk-bullets"><li>Ping an jede Adresse, dazu bekannte Ports: ${Object.entries(PORT_NAMES).map(([, n]) => esc(n)).join(", ")}.</li>
            <li>SNMP v2c mit der Community oben (Beschreibung und Hersteller).</li>
            <li>Titel und Zertifikat von Weboberflächen, Redfish bei Management-Controllern.</li>
            <li>Es wird nichts verändert und nirgends angemeldet. Ein /24-Netz dauert etwa eine Minute.</li>
            <li>Läuft dieser Server im Docker-Container, sieht er das Kundennetz nur, wenn er es auch für die Überwachung erreicht.</li></ul></div></div>
      <div data-result></div>`;
  const form = qs("[data-scan]", el), ranges = qs('[name="ranges"]', form), db = qs("[data-defaults]", form);
  const syncDefaults = () => { if (db) db.hidden = ranges.value.trim() === defaults().join("\n"); };
  ranges.oninput = syncDefaults;
  if (db) db.onclick = () => { ranges.value = defaults().join("\n"); syncDefaults(); ranges.focus(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form), v = formValues(form);
    btn.disabled = true;
    try {
      showErrors(form, null);
      st = await POST("/api/scan", { ranges: String(v.ranges || "").split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean), community: v.community.trim() });
      saved(form);
      toast("Scan gestartet.");
    } catch (err) { showErrors(form, err); }
    if (token === pageToken) draw();
  };
  const result = qs("[data-result]", el);
  const draw = () => {
    const hosts = st.hosts || [];
    const groups = { new: hosts.filter((h) => !h.device_id && !h.ignored && h.suggest), known: hosts.filter((h) => h.device_id), ignored: hosts.filter((h) => !h.device_id && (h.ignored || !h.suggest)) };
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const list = groups[filter];
    const portChips = (h) => (h.ports || []).map((p) => `<span class="pk-tag">${esc(PORT_NAMES[p] || p)}</span>`).join(" ") + (h.snmp ? ` <span class="pk-tag">SNMP</span>` : "") + (h.ping && !(h.ports || []).length ? ` <span class="pk-tag">Ping</span>` : "");
    const action = (h, i) => {
      if (h.device_id) return `Überwacht als <a href="/devices/${enc(h.device_id)}" data-go>${esc(h.device_name)}</a>`;
      let btn = "";
      if (h.suggest === "agent") btn = `<a class="pk-btn pk-btn--small" href="/agents" data-go>${icon("download")} Agent installieren</a>`;
      else if (h.suggest) btn = `<button class="pk-btn pk-btn--small" type="button" data-add="${i}" data-fk="add:${esc(h.ip)}">${icon("plus")} Als ${esc(SCAN_TYPES[h.suggest] || h.suggest)}</button>`;
      // the button for the agent says it all
      return `${h.suggest === "agent" ? "" : `<div class="pk-small">${esc(h.suggest_text)}</div>`}${btn ? `<div class="pk-actions">${btn}</div>` : ""}`;
    };
    const btn = qs('button[type="submit"]', form);
    btn.disabled = !!st.running;
    btn.innerHTML = `${icon("search")} ${st.running ? "Scan läuft …" : "Scan starten"}`;
    syncDefaults();
    const prog = qs("[data-progress]", form);
    prog.hidden = !st.running;
    prog.innerHTML = st.running ? `<div class="pk-stack" role="status"><div class="pk-actions">${pill("Wird ausgeführt", "blue", true)}<span class="pk-muted">${int(st.done)} von ${int(st.total)} Adressen geprüft</span></div>${bar(pct)}</div>` : "";
    const html = st.finished || hosts.length ? `<div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Ergebnis</h2>
          <div class="pk-actions"><span class="pk-muted pk-small">${st.finished ? `${esc(fmtTime(st.finished, true))} · ${esc((st.ranges || []).join(", "))}` : ""}</span></div></div>
        <div class="mo-tools"><div class="pk-segments" role="group" aria-label="Filter">
          <button type="button" data-f="new" aria-pressed="${filter === "new"}">Vorschläge (${groups.new.length})</button>
          <button type="button" data-f="known" aria-pressed="${filter === "known"}">Bereits überwacht (${groups.known.length})</button>
          <button type="button" data-f="ignored" aria-pressed="${filter === "ignored"}">Ignoriert (${groups.ignored.length})</button></div></div>
        ${list.length ? `${tableOf("scan", ["Adresse", "Erkannt als", "Dienste", "Vorschlag"], list.map((h) => { const i = hosts.indexOf(h); return `<tr>
            <td><b class="pk-mono">${esc(h.ip)}</b>${h.name ? `<div class="pk-small pk-muted">${esc(h.name)}</div>` : ""}</td>
            <td data-label="Erkannt als"><b>${esc(h.label)}</b>${h.detail && h.detail !== h.label ? `<div class="pk-small pk-muted">${esc(h.detail)}</div>` : ""}${h.cert ? `<div class="pk-small pk-muted">${icon("lock", "mo-inline")}${esc(h.cert)}</div>` : ""}</td>
            <td data-label="Dienste">${portChips(h)}</td>
            <td data-label="Vorschlag">${action(h, i)}</td>
            <td class="pk-table__act">${h.device_id ? "" : `<button class="pk-iconbtn" type="button" data-ign="${i}" data-fk="ign:${esc(h.ip)}" data-pk-tip="${h.ignored ? "Wieder vorschlagen" : "Ignorieren"}" aria-label="${esc(h.ip)} ${h.ignored ? "wieder vorschlagen" : "ignorieren"}">${icon(h.ignored ? "restore" : "eye-off")}</button>`}</td></tr>`; }))}`
          : `${empty(filter === "new" ? "Keine neuen Vorschläge" : filter === "known" ? "Nichts davon überwacht" : "Nichts ignoriert", filter === "new" ? "Alles, was der Scan gefunden hat, wird schon überwacht oder ist ignoriert." : "", "", "search")}`}
      </div>` : "";
    keepView(result, () => { result.innerHTML = html; });
    qsa("[data-f]", result).forEach((b) => b.onclick = () => { filter = b.dataset.f; draw(); });
    qsa("[data-add]", result).forEach((b) => b.onclick = () => {
      const h = hosts[+b.dataset.add];
      deviceForm(null, h.suggest, async () => { st = await GET("/api/scan"); if (token === pageToken) draw(); }, scanPrefill(h));
    });
    qsa("[data-ign]", result).forEach((b) => b.onclick = () => {
      const h = hosts[+b.dataset.ign];
      run(b, async () => { st = await POST("/api/scan/ignore", { ip: h.ip, ignored: !h.ignored }); draw(); }, h.ignored ? "Wird wieder vorgeschlagen." : "Ignoriert.");
    });
    if (st.running) poll();
  };
  draw();
};

// ---------- status page ----------
const SP_MODES = [
  ["outage", "Nur Ausfälle", "Gestört, wenn ein Gerät nicht erreichbar ist oder sein Agent schweigt (Netzwerk-Checks: wenn einer kritisch ist). Fehlen nur einige Geräte: „Teilweise gestört“."],
  ["all", "Alle Probleme", "Jeder kritische Alarm gilt als Störung, jede Warnung als Einschränkung – z. B. auch ein gestoppter Dienst oder eine gestörte Replikation."],
];

// scRefText describes a check selection that the picker cannot show as a box (all devices or
// a pattern, e.g. from a template).
function scRefText(r, names) {
  const what = r.group && r.key ? `Gruppe „${r.group}“, ${r.key}` : r.group ? `Gruppe „${r.group}“` : r.key;
  return `${what} – ${r.device ? names[r.device] || r.device : "auf allen Geräten"}`;
}
const SC_DOT = { ok: "green", warn: "yellow", crit: "red" };
const scRefLabel = (cp, names) => {
  const refs = cp.checks || [];
  if (!refs.length) return "";
  const groups = [...new Set(refs.filter((r) => r.group).map((r) => r.group))];
  const keys = refs.filter((r) => !r.group).length;
  return [groups.length ? `Gruppe ${groups.map((g) => `„${g}“`).join(", ")}` : "", keys ? `${keys} ${keys === 1 ? "Check" : "Checks"}` : ""].filter(Boolean).join(" · ");
};

// statusComponentDialog creates (cp = null) or edits a service of the status page: its
// devices and folders and, optionally, only some of their checks.
function statusComponentDialog(cp, devices, groups, save) {
  cp = cp || { mode: "outage", devices: [], folders: [], checks: [] };
  const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
  const refs = cp.checks || [];
  // selections the boxes show: a group or an exact key of one device
  const boxable = (r) => r.device && ((r.group && !r.key) || (r.key && !r.group && !r.key.includes("*")));
  let extra = refs.filter((r) => !boxable(r));
  const sel = new Set(refs.filter(boxable).map((r) => (r.group ? `g|${r.device}|${r.group}` : `k|${r.device}|${r.key}`)));
  const pickHTML = `<span class="pk-label">Was zählt?</span>
    <div class="pk-segments" role="group" aria-label="Was zählt"><button type="button" data-scm="all" aria-pressed="${!refs.length}">Ganze Geräte</button><button type="button" data-scm="pick" aria-pressed="${!!refs.length}">Nur ausgewählte Checks</button></div>
    <span class="pk-help" data-scm-hint></span>
    <div data-sc-extra></div><div class="mo-picklist" data-sc-checks hidden></div>`;
  return formDialog({
    title: cp.name ? `Dienst „${cp.name}“` : "Neuer Dienst",
    text: "Ein Dienst fasst zusammen, was deine Kunden als eine Sache kennen – z. B. „E-Mail“ oder „Windows-Anmeldung“. Auf der Statusseite stehen nur Name und Beschreibung, nie Geräte oder Checks.",
    fields: [
      { name: "name", label: "Name", value: cp.name, required: true, placeholder: "z. B. Dateiablage", wide: true },
      { name: "note", label: "Beschreibung (optional)", value: cp.note, placeholder: "z. B. Laufwerke S: und P:", wide: true },
      { name: "mode", label: "Als gestört zeigen bei", type: "radio", value: cp.mode, options: SP_MODES },
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, targetSet(cp), "Geräte dahinter") },
      { type: "html", name: "checks", wide: true, html: pickHTML },
    ],
    onMount: (dl) => {
      bindTargetPicker(dl);
      let mode = refs.length ? "pick" : "all", seq = 0, timer = null, loaded = false;
      const box = qs("[data-sc-checks]", dl), hint = qs("[data-scm-hint]", dl);
      const remember = () => qsa("[data-scc]:checked, [data-scg]:checked", box).forEach((x) => sel.add(x.dataset.scc || x.dataset.scg));
      const drawExtra = () => {
        qs("[data-sc-extra]", dl).innerHTML = mode === "pick" && extra.length ? `<div class="pk-actions">${extra.map((r, i) => `<span class="pk-tag">${esc(scRefText(r, names))}</span><button class="pk-iconbtn" type="button" data-sc-x="${i}" data-pk-tip="Entfernen" aria-label="Auswahl entfernen">${icon("x")}</button>`).join("")}</div>` : "";
        qsa("[data-sc-x]", dl).forEach((b) => b.onclick = () => { extra = extra.filter((_, k) => k !== +b.dataset.scX); drawExtra(); });
      };
      const sync = () => qsa("[data-scg]", box).forEach((g) => qsa(`[data-scc][data-in="${CSS.escape(g.dataset.scg)}"]`, box).forEach((c) => { c.disabled = g.checked; if (g.checked) c.checked = true; }));
      const load = async () => {
        const my = ++seq;
        remember();
        loaded = false;
        const t = pickedTargets(dl);
        if (!t.devices.length && !t.folders.length) { box.innerHTML = `<span class="pk-muted pk-small">Erst oben Geräte oder Ordner wählen.</span>`; return; }
        box.innerHTML = `<span class="pk-spinner"></span>`;
        let r;
        try { r = await GET(`/api/statuspages/checks?devices=${enc(t.devices.join(","))}&folders=${enc(t.folders.join(","))}`); }
        catch (e) {
          if (my !== seq) return;
          box.innerHTML = callout("red", "Die Checks konnten nicht geladen werden", `${esc(e.message)}<br>Die bisherige Auswahl bleibt erhalten.`, `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sc-retry>${icon("refresh")} Erneut versuchen</button>`);
          qs("[data-sc-retry]", box).onclick = load;
          return;
        }
        if (my !== seq) return;
        // Selections from templates (a group on every device, a pattern like net:*) become ticks
        // on the devices listed; only what matches nothing stays a chip.
        extra = extra.filter((x) => {
          let hit = false;
          for (const d of r.devices || []) {
            if (x.device && x.device !== d.id) continue;
            if (x.group && !x.key) {
              if (d.checks.some((c) => c.group === x.group)) { sel.add(`g|${d.id}|${x.group}`); hit = true; }
              continue;
            }
            for (const c of d.checks) {
              if ((!x.key || evGlob(x.key, c.key)) && (!x.group || c.group === x.group)) { sel.add(`k|${d.id}|${c.key}`); hit = true; }
            }
          }
          return !hit;
        });
        drawExtra();
        box.innerHTML = (r.devices || []).map((d) => {
          const byGroup = {};
          for (const c of d.checks) (byGroup[c.group || "Sonstiges"] ||= []).push(c);
          return `<div class="pk-stack"><b>${esc(d.name)}</b>${Object.entries(byGroup).map(([g, cs]) => {
            const gk = `g|${d.id}|${g}`;
            return `<div><label class="pk-check"><input type="checkbox" data-scc-g data-scg="${esc(gk)}" ${sel.has(gk) ? "checked" : ""}><span><b>${esc(g)}</b> <span class="pk-muted pk-small">ganze Gruppe, auch neue Checks</span></span></label>
              <div class="pk-sub">${cs.map((c) => { const ck = `k|${d.id}|${c.key}`; return `<label class="pk-check"><input type="checkbox" data-scc="${esc(ck)}" data-in="${esc(gk)}" ${sel.has(ck) ? "checked" : ""}><span class="${tone("pk-state", SC_DOT[c.state])}" data-pk-tip="${esc((STATES[c.state] || ["Unbekannt"])[0])}">${esc(c.name)}</span></label>`; }).join("")}</div></div>`;
          }).join("")}${d.checks.length ? "" : `<span class="pk-muted pk-small">Noch keine Checks – erst nach der ersten Abfrage.</span>`}</div>`;
        }).join("") || `<span class="pk-muted pk-small">Keine aktiven Geräte.</span>`;
        qsa("[data-scg]", box).forEach((g) => g.addEventListener("change", () => { if (!g.checked) sel.delete(g.dataset.scg); else sel.add(g.dataset.scg); sync(); }));
        qsa("[data-scc]", box).forEach((c) => c.addEventListener("change", () => { if (!c.checked) sel.delete(c.dataset.scc); }));
        sync();
        loaded = true;
      };
      const show = () => {
        qsa("[data-scm]", dl).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scm === mode)));
        box.hidden = mode !== "pick";
        hint.textContent = mode === "pick" ? "Nur diese Checks zählen. Ist ein Gerät nicht erreichbar, zählt es trotzdem als Ausfall. Eine ganze Gruppe nimmt auch später neue Checks mit." : "Jedes Gerät zählt als Ganzes.";
        drawExtra();
        if (mode === "pick") load();
      };
      qsa("[data-scm]", dl).forEach((b) => b.onclick = () => { mode = b.dataset.scm; show(); });
      qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", () => { if (mode === "pick") { clearTimeout(timer); timer = setTimeout(load, 300); } }));
      dl._scPicked = () => {
        if (mode !== "pick") return [];
        const ks = loaded ? [...qsa("[data-scg]:checked", box).map((g) => g.dataset.scg), ...qsa("[data-scc]:checked:not(:disabled)", box).map((c) => c.dataset.scc)] : [...sel];
        const out = [...extra];
        for (const k of ks) {
          const [kind, device, ...rest] = k.split("|");
          out.push(kind === "g" ? { device, group: rest.join("|") } : { device, key: rest.join("|") });
        }
        if (!out.length) throw Object.assign(new Error("Bitte die markierten Felder prüfen."), { fields: { checks: "Mindestens einen Check oder eine Gruppe wählen – oder „Ganze Geräte“." } });
        return out;
      };
      show();
    },
    submit: (v, dl) => save({ ...cp, name: v.name, note: v.note, mode: v.mode, ...pickedTargets(dl), checks: dl._scPicked() }),
  });
}

// statusTemplateDialog adds a ready-made service.
function statusTemplateDialog(pageId, templates, done) {
  const ready = templates.filter((t) => t.ready), notReady = templates.filter((t) => !t.ready);
  return formDialog({
    title: "Dienst aus Vorlage", button: "Hinzufügen",
    text: "Vorlagen suchen sich die passenden Geräte selbst – oder legen die Überwachung an, die es dafür noch nicht gibt.",
    fields: [
      { name: "tpl", type: "radio", value: (ready[0] || {}).id, options: ready.map((t) => [t.id, t.name, `${t.text} ${t.hint}`]) },
      { name: "url", label: "Adresse der Webseite", value: "", mono: true, placeholder: "https://www.example.com", wide: true },
      ...(notReady.length ? [{ type: "html", name: "later", wide: true, html: `<span class="pk-label">Noch nicht möglich</span><ul class="pk-bullets">${notReady.map((t) => `<li><b>${esc(t.name)}:</b> ${esc(t.hint)}</li>`).join("")}</ul>` }] : []),
    ],
    onMount: (dl) => {
      const show = () => { qs('[data-field="url"]', dl).hidden = (formValues(qs("form", dl)).tpl !== "website"); };
      qsa('[name="tpl"]', dl).forEach((x) => x.addEventListener("change", show));
      show();
    },
    submit: async (v) => {
      const r = await POST(`/api/statuspages/${enc(pageId)}/template`, { id: v.tpl, url: v.tpl === "website" ? v.url : "" });
      toast(r.message || "Dienst angelegt.");
      await done(r);
    },
  });
}

// ST_RANGES: the periods a status page can show.
const ST_RANGES = [["1h", "Letzte Stunde"], ["24h", "Letzte 24 Stunden"], ["30d", "Letzte 30 Tage"]];
const stRange = (k) => (ST_RANGES.find(([x]) => x === k) || ST_RANGES[2])[1];

// statusPageNew creates a status page, empty or with the services and texts of another one.
function statusPageNew(pages, cur, done) {
  const free = ["30d", "24h", "1h"].find((k) => !pages.some((p) => p.range === k)) || "30d";
  return formDialog({
    title: "Neue Statusseite", button: "Anlegen", cls: "",
    text: "Jede Statusseite hat ihren eigenen Link, ihre eigenen Dienste und ihren eigenen Zeitraum.",
    fields: [
      { name: "range", label: "Zeitraum", type: "select", value: free, options: ST_RANGES, wide: true },
      { name: "name", label: "Name", value: "", placeholder: "Leer = wie der Zeitraum", wide: true, hint: "Nur für dich, steht nicht auf der Seite." },
      ...(pages.length ? [{ name: "from", label: "Dienste und Texte", type: "select", value: cur, options: [...pages.map((p) => [p.id, `Kopie von „${p.name}“`]), ["", "Leere Seite"]], wide: true, hint: "Die Kopie ist danach eigenständig: Änderungen an einer Seite gelten nicht für die andere." }] : []),
    ],
    submit: async (v) => {
      const src = v.from ? (await GET(`/api/statuspages/${enc(v.from)}`)).page : {};
      const r = await POST("/api/statuspages", { title: src.title, intro: src.intro, notice: src.notice, notice_level: src.notice_level, components: src.components || [],
        name: v.name.trim() || stRange(v.range), range: v.range, enabled: false });
      toast("Statusseite angelegt – noch ausgeschaltet.");
      done(r);
    },
  });
}

PAGES["/statuspage"] = async (el, token) => {
  const [list, dv] = await Promise.all([GET("/api/statuspages"), GET("/api/devices")]);
  if (token !== pageToken) return;
  const devices = (dv.devices || []).slice().sort(byName);
  const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
  let data = null;
  const url = () => `/api/statuspages/${enc(data.page.id)}`;
  // show draws the answer of a page; the address keeps the selected one
  const show = (r) => {
    if (token !== pageToken) return;
    data = r;
    history.replaceState({}, "", "/statuspage?page=" + enc(r.page.id));
    draw();
  };
  const intro = "Öffentliche Seiten für deine Kunden: ob ihre Dienste laufen, wie die letzte Zeit aussah und welche Wartung ansteht – ohne Gerätenamen, Adressen oder Details.";
  const drawEmpty = () => {
    history.replaceState({}, "", "/statuspage");
    el.innerHTML = pageHead("Statusseiten", intro) + empty("Noch keine Statusseite", "Lege eine Seite an und wähle, ob sie die letzte Stunde, die letzten 24 Stunden oder die letzten 30 Tage zeigt.", `<button class="pk-btn" type="button" data-sp-new>${icon("plus")} Statusseite anlegen</button>`, "globe");
    qs("[data-sp-new]", el).onclick = () => statusPageNew([], "", show);
  };
  // put stores the page with changed components (idx: the edited one, for its field errors).
  const put = async (body, idx) => {
    try { data = await PUT(url(), body); }
    catch (err) { throw idx === undefined ? err : stripErr(err, `components.${idx}`); }
    if (token === pageToken) draw();
  };
  const saveComponents = (list, idx) => put({ ...data.page, components: list }, idx);
  const draw = () => {
    const p = data.page, comps = p.components || [], pages = data.pages || [];
    const link = data.url || location.origin + data.path;
    el.innerHTML = pageHead("Statusseiten", intro,
      `${p.enabled ? `<a class="pk-btn pk-btn--plain" href="${esc(link)}" target="_blank" rel="noopener">${icon("external")} Statusseite öffnen</a>` : ""}<button class="pk-btn" type="button" data-sp-new>${icon("plus")} Neue Statusseite</button>`) +
      `<div class="pk-tabs" role="tablist" aria-label="Statusseiten">${pages.map((x) => `<button type="button" role="tab" data-sp="${esc(x.id)}" aria-selected="${x.id === p.id}" tabindex="${x.id === p.id ? 0 : -1}"><span class="${tone("pk-state", x.enabled ? "green" : "")}">${esc(x.name)}</span>${x.name === stRange(x.range) ? "" : ` <span class="pk-muted pk-small">${esc(stRange(x.range))}</span>`}<span class="pk-sr">${x.enabled ? " (öffentlich)" : " (aus)"}</span></button>`).join("")}</div>` +
      `<div class="pk-grid pk-grid--l"><div class="pk-stack">
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Seite</h2><div class="pk-actions">${p.enabled ? pill("Öffentlich", "green") : pill("Aus")}<button class="pk-iconbtn" type="button" data-sp-del data-pk-tip="Statusseite löschen" aria-label="Statusseite ${esc(p.name)} löschen">${icon("trash")}</button></div></div>
          <form class="pk-stack" data-spform novalidate>${formError()}
            <div class="pk-form">
              ${field({ name: "enabled", label: "Statusseite einschalten", type: "checkbox", value: p.enabled, wide: true, hint: "Wer den Link kennt, sieht die Seite – ohne Anmeldung. Ausgeschaltet zeigt der Link nichts an." })}
              ${field({ name: "range", label: "Zeitraum", type: "select", value: p.range, options: ST_RANGES, hint: "Für den Verlauf und die Verfügbarkeit der Dienste." })}
              ${field({ name: "name", label: "Name", value: p.name, required: true, hint: "Nur für dich, steht nicht auf der Seite." })}
              ${field({ name: "title", label: "Überschrift", value: p.title, placeholder: state.instance || "Systemstatus", wide: true, hint: "Leer = der Instanzname." })}
              ${field({ name: "intro", label: "Einleitung (optional)", type: "textarea", rows: 2, value: p.intro, placeholder: "z. B. Bei Störungen erreichen Sie uns unter 0123 456789.", wide: true })}
              ${field({ name: "notice", label: "Aktueller Hinweis (optional)", type: "textarea", rows: 3, value: p.notice, placeholder: "z. B. Der Internetanbieter hat eine Störung. Wir sind dran und melden uns.", wide: true, hint: p.notice_at ? `Steht seit ${fmtTime(p.notice_at, true)} oben auf der Seite. Leeren, um ihn zu entfernen.` : "Steht oben auf der Seite, bis du ihn wieder leerst." })}
              ${field({ name: "notice_level", label: "Art des Hinweises", type: "select", value: p.notice_level || "info", options: [["info", "Hinweis"], ["warn", "Einschränkung"], ["crit", "Störung"]] })}
              ${field({ type: "html", name: "components", wide: true, html: `` })}
            </div>
            <div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div>
          </form>
          <div class="pk-stack"><h2 class="pk-panel__title">Link</h2>
            ${codeBlock(link)}<div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-rotate>${icon("refresh")} Neuer Link</button><span class="pk-muted pk-small">Macht den bisherigen Link ungültig.</span></div>
          </div></div>
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Dienste</h2><div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sc-tpl>${icon("sparkles")} Vorlage</button><button class="pk-btn pk-btn--small" type="button" data-sc-new>${icon("plus")} Dienst</button></div></div>
          ${comps.length ? `<p class="pk-muted">In dieser Reihenfolge auf der Seite. Wartungsfenster erscheinen dort, wenn sie „Auf der Statusseite ankündigen“ haben (<a href="/maintenance" data-go>Wartungsfenster</a>).</p>
            <ol class="pk-order">${comps.map((c, i) => `<li><div><b>${esc(c.name)}</b> <span class="pk-tag">${c.mode === "all" ? "Alle Probleme" : "Nur Ausfälle"}</span>${c.note ? `<div class="pk-muted pk-small">${esc(c.note)}</div>` : ""}<div class="pk-small">${windowTargets(c, names) || "—"}${(c.checks || []).length ? ` · <span class="pk-muted">nur ${esc(scRefLabel(c, names))}</span>` : ""}</div></div>
              <div class="pk-actions pk-nowrap"><button class="pk-iconbtn" type="button" data-sc-up="${i}" data-pk-tip="Nach oben" aria-label="${esc(c.name)} nach oben" ${i === 0 ? "disabled" : ""}>${icon("chevron-up")}</button><button class="pk-iconbtn" type="button" data-sc-down="${i}" data-pk-tip="Nach unten" aria-label="${esc(c.name)} nach unten" ${i === comps.length - 1 ? "disabled" : ""}>${icon("chevron-down")}</button>
              <button class="pk-iconbtn" type="button" data-sc-edit="${i}" data-pk-tip="Bearbeiten" aria-label="${esc(c.name)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn" type="button" data-sc-del="${i}" data-pk-tip="Löschen" aria-label="${esc(c.name)} löschen">${icon("trash")}</button></div></li>`).join("")}</ol>`
            : empty("Noch keine Dienste", "Lege an, was deine Kunden kennen – z. B. „E-Mail“, „Dateiablage“ oder „Internet“ – und ordne die Geräte dahinter zu.", `<div class="pk-actions"><button class="pk-btn" type="button" data-sc-tpl2>${icon("sparkles")} Aus Vorlage</button><button class="pk-btn pk-btn--plain" type="button" data-sc-new2>${icon("plus")} Dienst anlegen</button></div>`, "globe")}
        </div></div>
        <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Vorschau</h2></div>
          <p class="pk-muted">So sieht es gerade aus. Die Zahl der Geräte siehst nur du.</p>
          <div data-sp-preview></div></div>
      </div>`;
    if (window.PK95Status) window.PK95Status.render(qs("[data-sp-preview]", el), data.preview, { preview: true });
    formSubmit(qs("[data-spform]", el), async (v) => {
      await put({ ...p, enabled: v.enabled, name: v.name, range: v.range, title: v.title, intro: v.intro, notice: v.notice, notice_level: v.notice_level, components: comps });
      toast(v.enabled ? "Gespeichert – die Statusseite ist über ihren Link erreichbar." : "Gespeichert.");
    });
    qsa("[data-sp]", el).forEach((b) => {
      b.onclick = () => { if (b.dataset.sp !== p.id) run(b, async () => { show(await GET(`/api/statuspages/${enc(b.dataset.sp)}`)); const n = qs('.pk-tabs [aria-selected="true"]', el); if (n) n.focus(); }); };
      b.onkeydown = (e) => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = qsa("[data-sp]", el);
        if (d) { e.preventDefault(); all[(all.indexOf(b) + d + all.length) % all.length].click(); }
      };
    });
    qs("[data-sp-new]", el).onclick = () => statusPageNew(pages, p.id, show);
    const del = qs("[data-sp-del]", el);
    del.onclick = async () => {
      if (!await confirmDialog({ title: `Statusseite „${p.name}“ löschen?`, text: "Ihr Link funktioniert danach nicht mehr. Die Geräte und ihre Daten bleiben." })) return;
      await run(del, async () => {
        await DEL(url());
        const rest = pages.filter((x) => x.id !== p.id);
        if (rest.length) show(await GET(`/api/statuspages/${enc(rest[0].id)}`)); else if (token === pageToken) drawEmpty();
      }, "Statusseite gelöscht.");
    };
    const rot = qs("[data-rotate]", el);
    rot.onclick = async () => {
      if (!await confirmDialog({ title: "Neuen Link erzeugen?", text: "Der bisherige Link funktioniert danach nicht mehr – wer ihn hat, braucht den neuen.", button: "Neuer Link", tone: "" })) return;
      await run(rot, async () => { show(await POST(url() + "/token", {})); }, "Neuer Link erzeugt.");
    };
    const edit = (i) => statusComponentDialog(i === undefined ? null : comps[i], devices, dv.groups, async (c) => {
      const list = comps.slice();
      if (i === undefined) list.push(c); else list[i] = c;
      await saveComponents(list, i === undefined ? list.length - 1 : i);
      toast("Dienst gespeichert.");
    });
    qsa("[data-sc-new], [data-sc-new2]", el).forEach((b) => b.onclick = () => edit());
    qsa("[data-sc-tpl], [data-sc-tpl2]", el).forEach((b) => b.onclick = () => statusTemplateDialog(p.id, data.templates || [], async (r) => show(r)));
    qsa("[data-sc-edit]", el).forEach((b) => b.onclick = () => edit(+b.dataset.scEdit));
    const move = (i, j) => { const list = comps.slice(); [list[i], list[j]] = [list[j], list[i]]; return saveComponents(list); };
    qsa("[data-sc-up]", el).forEach((b) => b.onclick = () => run(b, () => move(+b.dataset.scUp, +b.dataset.scUp - 1)));
    qsa("[data-sc-down]", el).forEach((b) => b.onclick = () => run(b, () => move(+b.dataset.scDown, +b.dataset.scDown + 1)));
    qsa("[data-sc-del]", el).forEach((b) => b.onclick = async () => {
      const i = +b.dataset.scDel;
      if (!await confirmDialog({ title: `„${comps[i].name}“ löschen?`, text: "Der Dienst verschwindet von der Statusseite." })) return;
      await run(b, () => saveComponents(comps.filter((_, k) => k !== i)), "Dienst gelöscht.");
    });
  };
  const want = new URLSearchParams(location.search).get("page"), all = list.pages || [];
  if (!all.length) return drawEmpty();
  show(await GET(`/api/statuspages/${enc((all.find((x) => x.id === want) || all[0]).id)}`));
};
