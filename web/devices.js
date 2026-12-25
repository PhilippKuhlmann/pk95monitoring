// The device list and the dialogs to add and change a device.
"use strict";

// ---------- devices ----------
PAGES["/devices"] = async (el, token) => {
  const p = new URLSearchParams(location.search);
  const f = { q: p.get("q") || "", state: p.get("state") || "", type: p.get("type") || "", group: p.get("group") || "" };
  let data = null;
  const syncUrl = () => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v) u.set(k, v);
    history.replaceState({}, "", "/devices" + (u.toString() ? "?" + u : ""));
  };
  // ---- folders: the group of a device is its folder, "/" separates subfolders ----
  const CLOSED_KEY = "pk95mon-folders-closed";
  const closed = new Set((() => { try { return JSON.parse(lsGet(CLOSED_KEY) || "[]"); } catch (e) { return []; } })());
  const saveClosed = () => lsSet(CLOSED_KEY, JSON.stringify([...closed]));
  let picking = false; // "Auswählen" shows the checkboxes, a click on a row selects it then
  const sel = new Set(); // selected device ids (kept across the 30-s refresh)
  const inFolder = (g, path) => g === path || String(g || "").startsWith(path + "/");
  // folderTree builds {path, name, kids: Map, devs} from the (filtered, sorted) list.
  const folderTree = (list) => {
    const root = { path: "", name: "", kids: new Map(), devs: [] };
    for (const d of list) {
      let node = root;
      const parts = d.group ? d.group.split("/") : [];
      parts.forEach((part, i) => {
        if (!node.kids.has(part)) node.kids.set(part, { path: parts.slice(0, i + 1).join("/"), name: part, kids: new Map(), devs: [] });
        node = node.kids.get(part);
      });
      node.devs.push(d);
    }
    return root;
  };
  const folderDevs = (node) => [...node.devs, ...[...node.kids.values()].flatMap(folderDevs)];
  // checksCell: the problems in the first line, what is fine and the last contact in the second; the tip has all counts
  const checksCell = (d) => {
    const c = d.checks || {}, n = { ok: Math.max(0, int(c.ok) - int(c.info)), warn: int(c.warn), crit: int(c.crit), unknown: int(c.unknown), info: int(c.info) };
    const bad = [n.crit ? `<span class="mo-red">${n.crit} Kritisch</span>` : "", n.warn ? `<span class="mo-yellow">${plural(n.warn, "Warnung", "Warnungen")}</span>` : "", n.unknown ? `${n.unknown} Unbekannt` : ""].filter(Boolean);
    const rest = [bad.length ? `${n.ok} OK` : "", n.info ? `${n.info} Info` : "", esc(fmtAgo(d.last_poll))].filter(Boolean).join(" · ");
    const tip = [int(c.acked) ? `${int(c.acked)} quittiert` : "", `Letzter Kontakt ${fmtTime(d.last_poll, true)}`].filter(Boolean).join(" · ");
    return `<div class="pk-nowrap" data-pk-tip="${esc(tip)}">${bad.slice(0, 2).join(" · ") || `${n.ok} OK`}<small>${bad[2] ? `${bad[2]} · ` : ""}${rest}</small></div>`;
  };
  const devRow = (d, depth) => {
    const st = devState(d);
    const meta = [d.host ? `<span class="pk-mono pk-nowrap">${esc(d.host)}</span>` : "", `<span${d.platform ? ` data-pk-tip="${esc(d.platform)}"` : ""}>${esc(TYPE_LABELS[d.type] || d.type)}</span>`].filter(Boolean).join(", ");
    const msg = st !== "ok" && st !== "disabled" ? d.message || "" : "";
    const load = [["CPU", d.cpu], ["RAM", d.mem], ["Platte", d.disk]].filter(([, v]) => isNum(v)).map(([l, v]) => `<span class="pk-nowrap">${l} ${Math.round(v)} %</span>`).join(", ");
    const name = `<b>${esc(d.name)}</b>`;
    return `<tr class="mo-rowlink${st === "disabled" ? " pk-table__off" : ""}" ${picking ? "" : `data-href="/devices/${enc(d.id)}" `}data-did="${esc(d.id)}">
      <td class="mo-tree" style="--mo-depth:${depth}"><div class="mo-pick">${picking ? selBox(`data-dsel="${esc(d.id)}" ${sel.has(d.id) ? "checked" : ""}`, `${d.name} auswählen`) : ""}<span class="mo-devicon" data-pk-tip="${esc((SYMBOLS[d.icon] || [])[0] || TYPE_LABELS[d.type] || d.type)}">${icon(devIcon(d))}</span><div><span class="mo-devname" data-pk-tip="${esc(d.name)}">${picking ? name : `<a href="/devices/${enc(d.id)}" data-go>${name}</a>`}${attTag(d)}</span>${msg ? `<small class="pk-clamp pk-clamp--1" data-pk-tip="${esc(msg)}">${esc(msg)}</small>` : `<small class="pk-clamp pk-clamp--1">${meta}${load ? `<span class="mo-load">, ${load}</span>` : ""}</small>`}</div></div></td>
      ${td("Zustand", statePill(st))}
      ${td("Checks", checksCell(d), "pk-col-800")}
      ${usageTd("CPU", d.cpu).replace("<td ", '<td class="pk-col-1280" ')}${usageTd("RAM", d.mem).replace("<td ", '<td class="pk-col-1280" ')}${usageTd("Platte", d.disk).replace("<td ", '<td class="pk-col-1280" ')}
      <td class="pk-table__act">${pollBtn(d, true)}</td></tr>`;
  };
  const folderRow = (node, depth, open) => {
    const devs = folderDevs(node), n = { crit: 0, warn: 0, unknown: 0 };
    devs.forEach((d) => { const s = devState(d); if (s in n) n[s]++; });
    const badges = [n.crit ? pill(`${n.crit} kritisch`, "red") : "", n.warn ? pill(`${n.warn} ${n.warn === 1 ? "Warnung" : "Warnungen"}`, "yellow") : "", n.unknown ? pill(`${n.unknown} unbekannt`) : ""].join(" ");
    return `<tr class="mo-svc__group pk-table__folder" data-folder="${esc(node.path)}"><td colspan="7" class="mo-tree" style="--mo-depth:${depth}"><div class="mo-folder">
        ${picking && node.path ? selBox(`data-fsel="${esc(node.path)}"`, `Alle Geräte in ${node.name} auswählen`) : ""}
        <button class="mo-folder__open" type="button" data-ftoggle="${esc(node.path)}" aria-expanded="${open}">${icon("chevron-down")}${icon("folder")}<b>${esc(node.path ? node.name : "Ohne Ordner")}</b><span class="pk-muted">${devs.length}</span></button>
        <span>${badges}</span>
        ${node.path ? `<button class="pk-iconbtn" type="button" data-frename="${esc(node.path)}" data-pk-tip="Ordner umbenennen" aria-label="Ordner ${esc(node.name)} umbenennen">${icon("pencil")}</button>` : ""}</div></td></tr>`;
  };
  // renderTree: folders first (by name), then the devices of the folder; closed folders hide
  // their content (a search opens everything; the filtered folder and its parents stay open).
  const renderTree = (node, depth, expandAll, rows) => {
    const kids = [...node.kids.values()].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    for (const k of kids) {
      const open = expandAll || !closed.has(k.path) || (f.group && f.group !== "-" && inFolder(f.group, k.path));
      rows.push(folderRow(k, depth, open));
      if (open) renderTree(k, depth + 1, expandAll, rows);
    }
    if (node.path === "" && node.devs.length && kids.length) {
      const open = expandAll || !closed.has("");
      rows.push(folderRow({ path: "", name: "", kids: new Map(), devs: node.devs }, 0, open));
      if (open) node.devs.forEach((d) => rows.push(devRow(d, 1)));
      return rows;
    }
    node.devs.forEach((d) => rows.push(devRow(d, depth)));
    return rows;
  };

  const drawList = () => {
    if (token !== pageToken || !data) return;
    const q = f.q.trim().toLowerCase();
    const all = data.devices || [];
    for (const id of [...sel]) if (!all.some((d) => d.id === id)) sel.delete(id);
    const list = all.filter((d) => {
      if (q && !`${d.name} ${d.host} ${d.group} ${d.platform || ""} ${d.message || ""}`.toLowerCase().includes(q)) return false;
      if (f.state && devState(d) !== f.state) return false;
      if (f.type && d.type !== f.type) return false;
      if (f.group && (f.group === "-" ? d.group : !inFolder(d.group, f.group))) return false;
      return true;
    }).sort((a, b) => RANK[devState(b)] - RANK[devState(a)] || byName(a, b));
    const box = qs("[data-list]", el);
    const filtering = !!(q || f.state || f.type);
    const rows = renderTree(folderTree(list), 0, filtering, []);
    const HEAD = ["Gerät", "Zustand", "Checks@800", "CPU@1280", "RAM@1280", "Platte@1280"];
    const table = tableOf("devices", HEAD, rows).replace(/<button type="button">([^<]*)<\/button>(?=<\/th>)/g, "$1").replace("pk-table--stack", "pk-table--stack pk-table--even"); // folders keep their order
    const small = (attr, label) => `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" ${attr}>${label}</button>`;
    const count = `<span class="pk-muted">${list.length === all.length ? plural(all.length, "Gerät", "Geräte") : `${list.length} von ${all.length} Geräten`}</span>`;
    const html = list.length ? `<div class="pk-panel pk-panel--flush"><div class="mo-tools">${picking ? `<label class="pk-check">${selBox("data-dsel-all", "Alle angezeigten Geräte auswählen")}<span>Alle auswählen</span></label>` : count}
        <div class="pk-actions">${(data.groups || []).length ? ["data-fopen", "data-fclose"].map((a, i) => small(a + (filtering ? " disabled" : ""), i ? "Alle zuklappen" : "Alle aufklappen")).join("") : ""}${ckHost.edit ? small("data-pick", picking ? "Fertig" : "Auswählen") : ""}</div></div>${table}</div>
      <div class="pk-panel mo-bulk" data-dbulk hidden><b data-dbulk-n></b>
        <button class="pk-btn pk-btn--small" type="button" data-move>${icon("folder")} In Ordner verschieben</button>
        <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-depend>${icon("link")} Abhängigkeit setzen</button>
        <button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-sel-clear>Auswahl aufheben</button></div>` :
      (all.length ? empty("Nichts gefunden", "Kein Gerät passt zu den Filtern.", `<button class="pk-btn pk-btn--plain" type="button" data-reset>Filter zurücksetzen</button>`, "search") :
        empty("Noch keine Geräte", "Proxmox VE, SNMP-Geräte und Netzwerk-Checks fügst du hier hinzu, Linux- und Windows-Server mit dem Agent.", `<div class="pk-actions"><button class="pk-btn mo-need-admin" type="button" data-add2>${icon("plus")} Gerät hinzufügen</button><a class="pk-btn pk-btn--plain" href="/agents" data-go>Agent installieren</a></div>`, "server"));
    keepView(box, () => { box.innerHTML = html; });
    bindPoll(box);
    bindRowLinks(box);
    // folders: open/close, rename
    const fold = (attr, change) => { const b = qs(`[${attr}]`, box); if (b) b.onclick = () => { change(); saveClosed(); drawList(); qs(`[${attr}]`, box).focus(); }; };
    fold("data-fopen", () => closed.clear());
    fold("data-fclose", () => { (data.groups || []).forEach((g) => g.split("/").forEach((_, i, a) => closed.add(a.slice(0, i + 1).join("/")))); closed.add(""); });
    qsa("[data-ftoggle]", box).forEach((b) => b.onclick = () => {
      if (filtering) return; // a search shows everything
      const p = b.dataset.ftoggle;
      if (closed.has(p)) closed.delete(p); else closed.add(p);
      saveClosed(); drawList();
      const nb = qs(`[data-ftoggle="${CSS.escape(p)}"]`, box);
      if (nb) nb.focus();
    });
    qsa("[data-frename]", box).forEach((b) => b.onclick = () => {
      const path = b.dataset.frename, devs = all.filter((d) => inFolder(d.group, path));
      formDialog({
        title: "Ordner umbenennen", ic: "folder", cls: "", button: "Umbenennen",
        text: `${devs.length} ${devs.length === 1 ? "Gerät liegt" : "Geräte liegen"} in „${esc(path)}“ und seinen Unterordnern. Mit „/“ verschiebst du den Ordner in einen anderen, z. B. <code>Standort A/Server</code>. Gibt es den neuen Ordner schon, werden beide zusammengelegt. Benachrichtigungsregeln, Wartungsfenster, Statusseiten und Dashboards für diesen Ordner ziehen mit um.`,
        fields: [{ name: "group", label: "Neuer Name", value: path, required: true, wide: true }],
        submit: async (v) => {
          const to = v.group.split("/").map((x) => x.trim()).filter(Boolean).join("/");
          if (!to) throw Object.assign(new Error("Bitte die markierten Felder prüfen."), { fields: { group: "Bitte einen Namen eingeben." } });
          if (to === path) return;
          const r = await POST("/api/folders/rename", { from: path, to });
          const moved = (p) => to + p.slice(path.length);
          for (const p of [...closed].filter((x) => inFolder(x, path))) { closed.delete(p); closed.add(moved(p)); }
          to.split("/").slice(0, -1).forEach((_, i, a) => closed.delete(a.slice(0, i + 1).join("/"))); // show where it went
          saveClosed();
          if (inFolder(f.group, path)) { f.group = moved(f.group); syncUrl(); }
          const also = [["rules", "Benachrichtigungsregel", "Benachrichtigungsregeln"], ["windows", "Wartungsfenster", "Wartungsfenster"], ["pages", "Statusseite", "Statusseiten"], ["boards", "Dashboard", "Dashboards"]]
            .filter(([k]) => int(r[k])).map(([k, one, many]) => plural(int(r[k]), one, many));
          toast(`Ordner in „${to}“ umbenannt.${also.length ? ` Angepasst: ${also.join(", ")}.` : ""}`);
          state.ovAt = 0;
          await load();
        },
      });
    });
    // selection and "In Ordner verschieben"
    const pick = qs("[data-pick]", box);
    if (pick) pick.onclick = () => { picking = !picking; sel.clear(); drawList(); qs("[data-pick]", box).focus(); };
    if (picking) qsa("tr[data-did]", box).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest("a, button, input")) qs("input[data-dsel]", tr).click(); });
    const syncDSel = () => {
      qsa("input[data-dsel]", box).forEach((cb) => { cb.checked = sel.has(cb.dataset.dsel); });
      qsa("input[data-fsel]", box).forEach((cb) => {
        const ids = all.filter((d) => inFolder(d.group, cb.dataset.fsel) && list.includes(d)).map((d) => d.id), on = ids.filter((id) => sel.has(id)).length;
        cb.checked = ids.length > 0 && on === ids.length; cb.indeterminate = on > 0 && on < ids.length;
      });
      const allBox = qs("input[data-dsel-all]", box);
      if (allBox) { const ids = list.map((d) => d.id), on = ids.filter((id) => sel.has(id)).length; allBox.checked = ids.length > 0 && on === ids.length; allBox.indeterminate = on > 0 && on < ids.length; }
      const bar = qs("[data-dbulk]", box);
      if (bar) { bar.hidden = sel.size === 0; qs("[data-dbulk-n]", bar).textContent = `${sel.size} ${sel.size === 1 ? "Gerät" : "Geräte"} ausgewählt`; }
    };
    qsa("input[data-dsel]", box).forEach((cb) => cb.onchange = () => { if (cb.checked) sel.add(cb.dataset.dsel); else sel.delete(cb.dataset.dsel); syncDSel(); });
    qsa("input[data-fsel]", box).forEach((cb) => cb.onchange = () => {
      all.filter((d) => inFolder(d.group, cb.dataset.fsel) && list.includes(d)).forEach((d) => (cb.checked ? sel.add(d.id) : sel.delete(d.id)));
      syncDSel();
    });
    const allBox = qs("input[data-dsel-all]", box);
    if (allBox) allBox.onchange = () => { list.forEach((d) => (allBox.checked ? sel.add(d.id) : sel.delete(d.id))); syncDSel(); };
    const clear = qs("[data-sel-clear]", box);
    if (clear) clear.onclick = () => { sel.clear(); syncDSel(); };
    const depend = qs("[data-depend]", box);
    if (depend) depend.onclick = () => {
      const ids = [...sel];
      dependDialog(ids, "", async () => { sel.clear(); picking = false; await load(); });
    };
    const move = qs("[data-move]", box);
    if (move) move.onclick = () => {
      const ids = [...sel], groups = data.groups || [];
      formDialog({
        title: `${ids.length} ${ids.length === 1 ? "Gerät" : "Geräte"} verschieben`, ic: "folder", cls: "", button: "Verschieben",
        text: "In einen vorhandenen oder neuen Ordner. Unterordner trennst du mit „/“, z. B. <code>Standort A/Server</code>. Leer = ohne Ordner.",
        fields: [{ name: "group", label: "Ordner", value: f.group && f.group !== "-" ? f.group : "", list: "dl-move-groups", placeholder: "z. B. Server", wide: true }],
        extra: `<datalist id="dl-move-groups">${groups.map((g) => `<option value="${esc(g)}"></option>`).join("")}</datalist>`,
        submit: async (v) => {
          const r = await POST("/api/devices/group", { ids, group: v.group });
          sel.clear(); picking = false;
          const g = v.group.split("/").map((x) => x.trim()).filter(Boolean).join("/");
          if (g) { g.split("/").forEach((_, i, a) => closed.delete(a.slice(0, i + 1).join("/"))); saveClosed(); }
          toast(`${r.changed || 0} ${r.changed === 1 ? "Gerät" : "Geräte"} ${g ? `nach „${g}“` : "aus dem Ordner"} verschoben.`);
          await load();
        },
      });
    };
    syncDSel();
    const reset = qs("[data-reset]", box);
    if (reset) reset.onclick = () => { f.q = f.state = f.type = f.group = ""; syncUrl(); drawToolbar(); drawList(); };
    const add2 = qs("[data-add2]", box);
    if (add2) add2.onclick = () => addDevice(load);
  };
  const drawToolbar = () => {
    const groups = data.groups || [];
    // every folder level is a filter option ("Standort A" and "Standort A/Server")
    const paths = [...new Set(groups.flatMap((g) => g.split("/").map((_, i, a) => a.slice(0, i + 1).join("/"))))].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
    qs("[data-toolbar]", el).innerHTML = `<div class="pk-filters" role="search">
      <div class="pk-search">${icon("search")}<input class="pk-input" type="search" data-f="q" value="${esc(f.q)}" placeholder="Name, Adresse oder Ordner" aria-label="Geräte durchsuchen"></div>
      <select class="pk-input" data-f="state" aria-label="Zustand">${opt("", "Alle Zustände", f.state)}${Object.entries(STATES).map(([k, [l]]) => opt(k, l, f.state)).join("")}</select>
      <select class="pk-input" data-f="type" aria-label="Typ">${opt("", "Alle Typen", f.type)}${Object.entries(TYPE_LABELS).map(([k, l]) => opt(k, l, f.type)).join("")}</select>
      <select class="pk-input" data-f="group" aria-label="Ordner">${opt("", "Alle Ordner", f.group)}${paths.map((g) => opt(g, g.split("/").length > 1 ? "\u2003".repeat(g.split("/").length - 1) + g.split("/").pop() : g, f.group)).join("")}${opt("-", "Ohne Ordner", f.group)}</select></div>`;
    qsa("[data-f]", el).forEach((x) => {
      x.oninput = x.onchange = () => { f[x.dataset.f] = x.value; syncUrl(); drawList(); };
    });
  };
  const load = async () => {
    const r = await GET("/api/devices");
    if (token !== pageToken) return;
    const first = !data, oldGroups = data ? JSON.stringify(data.groups || []) : "";
    data = r; state.groups = r.groups || state.groups;
    // redraw the filters only when new groups appeared and nobody uses them
    const tb = qs("[data-toolbar]", el);
    if (first || (oldGroups !== JSON.stringify(r.groups || []) && !tb.contains(document.activeElement))) drawToolbar();
    drawList();
  };
  el.innerHTML = pageHead("Geräte", "Alles, was überwacht wird: Proxmox VE, Server mit Agent, SNMP-Geräte und Netzwerk-Checks.",
    `<button class="pk-btn mo-need-admin" type="button" data-add>${icon("plus")} Gerät hinzufügen</button>`) + `<div data-toolbar></div><div data-list>${loadingPanel()}</div>`;
  qs("[data-add]", el).onclick = () => addDevice(load);
  await load();
  if (token === pageToken) onPolled = () => { load().catch(() => {}); };
  every(30000, token, load);
};

// ---------- add / edit device ----------
function addDevice(done) {
  formDialog({
    title: "Gerät hinzufügen", ic: "plus", button: "Weiter", text: "Was möchtest du überwachen?",
    fields: [{ name: "type", type: "radio", value: "proxmox", options: [
      ["proxmox", "Proxmox VE (API)", "Knoten, VMs, Container, Speicher, Platten, Updates und Sicherungen über einen API-Token."],
      ["agent", "Linux / Windows (Agent)", "Debian, Ubuntu, Windows Server … – der Agent meldet CPU, RAM, Platten, Dienste und Updates."],
      ["snmp", "SNMP-Gerät", "Switch, USV, Drucker, NAS – Schnittstellen, Akku, Toner, Speicher."],
      ["nut", "USV (NUT-Server)", "USV über Network UPS Tools, z. B. UniFi-USV – Akku, Restlaufzeit, Last, Spannungen."],
      ["redfish", "Server-Hardware (iDRAC, iLO, XCC)", "Über den Management-Controller per Redfish – Netzteile, Lüfter, Temperaturen, RAID und Platten, auch wenn das Betriebssystem steht."],
      ["unifi", "UniFi-Konsole (Dream Machine, Cloud Key, UNVR)", "UniFi Network und Protect: Access Points, Switches, Internetverbindung, Kameras, Aufzeichnung und Festplatten."],
      ["opnsense", "OPNsense-Firewall", "Über die API: Gateways und WAN-Ausfall, IPsec- und WireGuard-Tunnel, CARP-Hochverfügbarkeit, Dienste und Firmware-Updates. Sophos und Securepoint: als SNMP-Gerät."],
      ["m365", "Microsoft 365 / Entra ID", "Mandant über Microsoft Graph – Entra-Connect-Sync, Lizenzen, ablaufende App-Geheimnisse, Domains und der Microsoft-Dienststatus."],
      ["net", "Netzwerk / Website", "Ping, HTTP(S), TCP-Port, DNS und TLS-Zertifikat – ohne Software auf dem Ziel."]] }],
    submit: async (v) => {
      if (v.type === "agent") { go("/agents"); return; }
      setTimeout(() => deviceForm(null, v.type || "proxmox", done), 0);
    },
  });
}

const NC_TYPES = [["ping", "Ping"], ["http", "HTTP(S)"], ["tcp", "TCP-Port"], ["dns", "DNS"], ["tls", "TLS-Zertifikat"], ["domain", "Domain-Ablauf"]];
const NC_TARGET = {
  ping: ["Ziel", "leer = Host des Geräts"], http: ["URL", "https://example.org/"], tcp: ["Ziel (Host:Port)", "10.0.0.5:3389"],
  dns: ["Name", "example.org"], tls: ["Ziel (Host:Port)", "mail.example.org:993"], domain: ["Domain", "example.org (leer = Host des Geräts)"],
};

// netChecksEditor: rows of network checks with type-specific fields and a "Testen" button per row.
function netChecksEditor(box, checks, hostValue) {
  let list = (checks || []).map((c) => ({ ...c }));
  const fld = (i, k, label, inner, cls = "") => `<div class="pk-field ${cls}" data-field="checks.${i}.${k}"><label class="pk-label" for="nc-${i}-${k}">${esc(label)}</label>${inner}<span class="pk-error" hidden></span></div>`;
  const inp = (i, k, v, attrs = "", mono = false) => `<input class="pk-input${mono ? " pk-mono" : ""}" type="text" id="nc-${i}-${k}" data-k="${k}" value="${esc(v ?? "")}" ${attrs} autocomplete="off" spellcheck="false">`;
  const num = (i, k, v, ph) => `<input class="pk-input" type="number" id="nc-${i}-${k}" data-k="${k}" value="${v ? esc(v) : ""}" min="0" placeholder="${esc(ph)}">`;
  const sel = (i, k, v, opts) => `<select class="pk-input" id="nc-${i}-${k}" data-k="${k}">${opts.map(([o, l]) => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const row = (c, i) => {
    const t = c.type || "ping";
    return `<div class="mo-row" data-nc-row data-i="${i}">
      <div class="mo-row__fields">
        ${fld(i, "type", "Art", sel(i, "type", t, NC_TYPES))}
        ${fld(i, "name", "Name", inp(i, "name", c.name, `placeholder="z. B. Weboberfläche"`))}
        ${fld(i, "target", NC_TARGET[t][0], inp(i, "target", c.target, `placeholder="${esc(NC_TARGET[t][1])}"`, true), "span2")}
        ${t === "http" ? fld(i, "method", "Methode", sel(i, "method", c.method || "GET", [["GET", "GET"], ["HEAD", "HEAD"]])) +
          fld(i, "expect_status", "Erwarteter Status", num(i, "expect_status", c.expect_status, "2xx/3xx")) +
          fld(i, "keyword", "Seite enthält", inp(i, "keyword", c.keyword, `placeholder="optional"`)) +
          `<div class="pk-field" data-field="checks.${i}.ignore_tls"><label class="pk-check"><input type="checkbox" data-k="ignore_tls" ${c.ignore_tls ? "checked" : ""}><span>Zertifikatsfehler ignorieren</span></label><span class="pk-error" hidden></span></div>` : ""}
        ${t === "dns" ? fld(i, "server", "DNS-Server", inp(i, "server", c.server, `placeholder="leer = System"`, true)) +
          fld(i, "record_type", "Eintrag", sel(i, "record_type", c.record_type || "A", ["A", "AAAA", "CNAME", "MX", "TXT", "NS"].map((x) => [x, x]))) +
          fld(i, "expect", "Erwartete Antwort", inp(i, "expect", c.expect, `placeholder="optional"`, true)) : ""}
        ${fld(i, "timeout", "Timeout (s)", num(i, "timeout", c.timeout, "10"))}
      </div>
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-nc-test>${icon("play")} Testen</button>
        <button class="pk-iconbtn pk-iconbtn--red" type="button" data-nc-del data-pk-tip="Check entfernen" aria-label="Check entfernen">${icon("trash")}</button></div>
      <div class="mo-testout" role="status" data-nc-out></div></div>`;
  };
  const readRow = (el, old) => {
    const g = (k) => { const x = qs(`[data-k="${k}"]`, el); return x ? (x.type === "checkbox" ? x.checked : x.value.trim()) : undefined; };
    const c = { id: old.id || rid(), type: g("type") || "ping", name: g("name") || "", target: g("target") || "" };
    if (c.type === "http") { c.method = g("method") || "GET"; c.expect_status = Number(g("expect_status")) || 0; c.keyword = g("keyword") || ""; c.ignore_tls = !!g("ignore_tls"); }
    if (c.type === "dns") { c.server = g("server") || ""; c.record_type = g("record_type") || "A"; c.expect = g("expect") || ""; }
    const to = Number(g("timeout"));
    if (to > 0) c.timeout = to;
    return c;
  };
  const sync = () => { list = qsa("[data-nc-row]", box).map((el, i) => readRow(el, list[i] || {})); };
  const draw = () => {
    box.innerHTML = list.length ? list.map(row).join("") : `<div class="pk-muted pk-small">Keine Netzwerk-Checks.</div>`;
    qsa("[data-nc-row]", box).forEach((el) => {
      const i = +el.dataset.i;
      qs('[data-k="type"]', el).onchange = () => { sync(); draw(); const t = qs(`[data-nc-row][data-i="${i}"] [data-k="target"]`, box); if (t) t.focus(); };
      qs("[data-nc-del]", el).onclick = () => { sync(); list.splice(i, 1); draw(); };
      const tb = qs("[data-nc-test]", el);
      tb.onclick = () => run(tb, async () => {
        sync();
        const out = qs(`[data-nc-row][data-i="${i}"] [data-nc-out]`, box);
        out.innerHTML = ""; // the button shows that it runs
        try {
          const r = await POST("/api/test/netcheck", { host: hostValue(), check: list[i] });
          out.innerHTML = `${statePill(r.state || "unknown")}<span>${esc(r.msg || "")}</span>${(r.metrics || []).map((m) => `<span class="pk-badge"><span class="pk-muted">${esc(metricLabel(m.n))}</span> ${esc(fmtVal(m.v, mUnit(m)))}</span>`).join("")}`;
        } catch (e) { out.innerHTML = `${pill("Fehler", "red")}<span class="mo-red">${esc(e.fields ? Object.values(e.fields).join(" ") : e.message)}</span>`; }
      });
    });
  };
  draw();
  return {
    add(type = "http") { sync(); list.push({ id: rid(), type, name: "", target: "" }); draw(); const rows = qsa("[data-nc-row]", box); const t = qs('[data-k="target"]', rows[rows.length - 1]); if (t) t.focus(); },
    read() { sync(); return list; },
  };
}

// oidEditor: custom SNMP values (OID, name, unit, factor).
function oidEditor(box, oids) {
  let list = (oids || []).map((o) => ({ ...o }));
  const row = (o, i) => `<div class="mo-row" data-oid-row data-i="${i}"><div class="mo-row__fields">
      <div class="pk-field pk-form__wide" data-field="snmp.oids.${i}.oid"><label class="pk-label" for="oid-${i}-oid">OID</label><input type="text" id="oid-${i}-oid" data-k="oid" class="pk-input pk-mono" value="${esc(o.oid)}" placeholder="1.3.6.1.4.1.…" autocomplete="off" spellcheck="false"><span class="pk-error" hidden></span></div>
      <div class="pk-field" data-field="snmp.oids.${i}.name"><label class="pk-label" for="oid-${i}-name">Name</label><input class="pk-input" type="text" id="oid-${i}-name" data-k="name" value="${esc(o.name)}" placeholder="z. B. Lüfter 1" autocomplete="off"><span class="pk-error" hidden></span></div>
      <div class="pk-field" data-field="snmp.oids.${i}.unit"><label class="pk-label" for="oid-${i}-unit">Einheit</label><input class="pk-input" type="text" id="oid-${i}-unit" data-k="unit" value="${esc(o.unit)}" placeholder="z. B. °C, %, rpm" autocomplete="off"><span class="pk-error" hidden></span></div>
      <div class="pk-field" data-field="snmp.oids.${i}.scale"><label class="pk-label" for="oid-${i}-scale">Faktor</label><input class="pk-input" type="number" step="any" id="oid-${i}-scale" data-k="scale" value="${o.scale ? esc(o.scale) : ""}" placeholder="1"><span class="pk-error" hidden></span></div>
    </div><div class="pk-actions"><button class="pk-iconbtn pk-iconbtn--red" type="button" data-oid-del data-pk-tip="Entfernen" aria-label="OID entfernen">${icon("trash")}</button></div></div>`;
  const sync = () => {
    list = qsa("[data-oid-row]", box).map((el) => {
      const g = (k) => qs(`[data-k="${k}"]`, el).value.trim();
      return { oid: g("oid"), name: g("name"), unit: g("unit"), scale: Number(g("scale").replace(",", ".")) || 0 };
    });
  };
  const draw = () => {
    box.innerHTML = list.map(row).join("") || `<div class="pk-muted pk-small">Keine eigenen Werte.</div>`;
    qsa("[data-oid-row]", box).forEach((el) => { qs("[data-oid-del]", el).onclick = () => { sync(); list.splice(+el.dataset.i, 1); draw(); }; });
  };
  draw();
  return { add() { sync(); list.push({ oid: "", name: "", unit: "", scale: 0 }); draw(); const r = qsa("[data-oid-row]", box); qs('[data-k="oid"]', r[r.length - 1]).focus(); }, read() { sync(); return list.filter((o) => o.oid || o.name); } };
}

// interfacePicker: SNMP interfaces whose link must be up. Filled from the config, then from "Verbindung testen".
function interfacePicker(box, chosen) {
  let items = (chosen || []).map((n) => ({ name: n, descr: "", speed: 0, oper: "", on: true }));
  const isUp = (o) => o === "up" || o === 1 || o === "1" || o === true;
  const sync = () => { const on = new Set(qsa("[data-if]:checked", box).map((x) => x.dataset.if)); items.forEach((x) => { x.on = on.has(x.name); }); };
  const draw = () => {
    if (!items.length) { box.innerHTML = `<div class="pk-muted pk-small">Noch keine Schnittstellen bekannt – „Verbindung testen“ liest sie vom Gerät.</div>`; return; }
    box.innerHTML = `<div class="mo-picklist">${items.map((x) => `<label class="pk-check"><input type="checkbox" data-if="${esc(x.name)}" ${x.on ? "checked" : ""}><span><b>${esc(x.name)}</b>${x.descr && x.descr !== x.name ? ` <span class="pk-muted pk-small">${esc(x.descr)}</span>` : ""} ${x.oper !== "" ? (isUp(x.oper) ? pill("up", "green") : pill("down")) : ""} ${x.speed ? `<span class="pk-muted pk-small">${esc(fmtSpeed(x.speed))}</span>` : ""}</span></label>`).join("")}</div>
      <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-if-up>Alle verbundenen</button><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-if-none>Keine</button></div>`;
    qs("[data-if-up]", box).onclick = () => { items.forEach((x) => { x.on = isUp(x.oper); }); draw(); };
    qs("[data-if-none]", box).onclick = () => { items.forEach((x) => { x.on = false; }); draw(); };
  };
  draw();
  return {
    set(list) {
      sync();
      const on = new Set(items.filter((x) => x.on).map((x) => x.name));
      items = (list || []).map((x) => ({ name: x.name, descr: x.descr || "", speed: x.speed || 0, oper: x.oper ?? "", on: on.has(x.name) }));
      // keep chosen interfaces the device did not report (e.g. currently missing)
      for (const n of on) if (!items.some((x) => x.name === n)) items.push({ name: n, descr: "nicht gefunden", speed: 0, oper: "", on: true });
      draw();
    },
    read() { sync(); return items.filter((x) => x.on).map((x) => x.name); },
  };
}

// SNMP_PROFILES: values of model.SNMPConfig.Profile with their labels.
const SNMP_PROFILES = { auto: "Automatisch erkennen", generic: "Allgemein (nur Standardwerte)", switch: "Switch", unifi: "UniFi-Switch", ups: "USV", printer: "Drucker", nas: "NAS", sophos: "Sophos Firewall", securepoint: "Securepoint UTM" };

const PVE_TOKEN_CMDS = `pveum user add pk95mon@pve --comment "PK95 Monitoring"
pveum acl modify / --users pk95mon@pve --roles PVEAuditor
pveum user token add pk95mon@pve monitoring --privsep 0`;
const PBS_TOKEN_CMDS = `proxmox-backup-manager user create pk95mon@pbs --comment "PK95 Monitoring"
proxmox-backup-manager user generate-token pk95mon@pbs monitoring
proxmox-backup-manager acl update / Audit --auth-id pk95mon@pbs
proxmox-backup-manager acl update / Audit --auth-id 'pk95mon@pbs!monitoring'`;

// deviceForm adds (dev = null; pre prefills fields, e.g. from the network scan) or edits a device.
// fillDepends loads the devices another one can depend on into a select and keeps its choice.
// dependDialog sets the device others are reached through; on = the present one, name = the only
// device, place = its place on the network map, null = the dialog is not about the map.
const MAP_PLACES = [["", "Automatisch"], ["router", "Direkt am Internet (Router, Firewall)"], ["internet", "Im Internet (Webseite, Cloud-Dienst)"], ["line", "Das Internet selbst (Prüfung der Verbindung)"], ["network", "Im Netzwerk"]];
// dependDialog sets what devices depend on; on the map also place, symbol (sym) and which VM of the
// host a device is (vm = {data: the map, set: the chosen one}).
function dependDialog(ids, on, done, name = "", place = null, sym = null, vm = null) {
  // the VMs to choose from, also those that are devices of their own or whose check is switched off:
  // the ones of the host it depends on, otherwise of all hosts (a firewall is in front of its host);
  // then without those that several hosts have, which only the dependency tells apart
  const guestsOf = (id) => {
    const nodes = vm ? vm.data.nodes : [], of = (h) => new Map([...h.guests, ...(h.guests_off || []), ...nodes.filter((n) => n.guest_at && n.guest_at.id === h.id).map((n) => n.guest_check)].map((g) => [g.key, g.name]));
    const h = nodes.find((n) => n.id === id);
    let l = h ? [...of(h)] : [];
    if (!l.length) {
      l = nodes.flatMap((x) => [...of(x)].map(([k, name]) => [k, `${name} (${x.name})`]));
      l = l.filter(([k]) => l.filter(([o]) => o === k).length === 1);
    }
    return l.sort((a, b) => a[1].localeCompare(b[1], "de", { numeric: true }));
  };

  formDialog({
    title: `${sym ? "Abhängigkeit, Platz und Symbol" : "Abhängigkeit"} für ${name || plural(ids.length, "Gerät", "Geräte")}`, ic: "link", cls: "", button: "Speichern",
    text: `Wähle das Gerät, über das ${name ? "dieses" : "die ausgewählten"} erreicht ${name ? "wird" : "werden"}, z. B. den Switch, die Firewall oder den Host. Ist es ausgefallen, meldet sich nur dieses eine Gerät.`,
    fields: [{ name: "depends_on", label: "Hängt ab von", type: "select", value: on, options: [["", "Keinem Gerät"], ...(on ? [[on, "…"]] : [])], wide: true },
      ...(place === null ? [] : [{ name: "place", label: "Platz auf der Karte", type: "select", value: place, options: MAP_PLACES, wide: true, hint: "Ändert nur die Zeichnung, nicht die Alarme." }]),
      ...(vm ? [{ name: "guest", label: "Ist diese VM oder dieser Container", type: "select", value: vm.set, options: [["", "Automatisch (am Namen erkannt)"], ["none", "Keine davon"], ...(vm.set && vm.set !== "none" ? [[vm.set, vm.set]] : [])], wide: true, hint: "Das Gerät steht dann in der Liste seines Servers und nicht noch einmal daneben." }] : []),
      ...(sym ? [{ ...symbolField(sym.set, sym.auto), wide: true }] : [])],
    onMount: (dlg) => {
      const dep = qs('[name="depends_on"]', dlg), guest = qs('[name="guest"]', dlg);
      const fill = () => {
        const list = guestsOf(dep.value), cur = guest.value;
        guest.innerHTML = [["", "Automatisch (am Namen erkannt)"], ["none", "Keine davon"], ...list].map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join("");
        guest.value = cur === "none" || list.some(([k]) => k === cur) ? cur : "";
        qs('[data-field="guest"]', dlg).hidden = !list.length;
      };
      if (guest) { fill(); dep.addEventListener("change", fill); }
      return fillDepends(dep, ids);
    },
    submit: async (v) => {
      const at = place !== null && v.place !== place, is = vm && guestsOf(v.depends_on).length > 0 && v.guest !== vm.set, moved = at || is;
      if (moved) await PUT("/api/map", { ...(at ? { places: Object.fromEntries(ids.map((id) => [id, v.place])) } : {}), ...(is ? { guests: { [ids[0]]: v.guest } } : {}) });
      const redrawn = sym && v.icon !== sym.set;
      if (redrawn) await POST("/api/devices/icon", { ids, icon: v.icon });
      if ((moved || redrawn) && v.depends_on === on) { toast("Gespeichert."); await done(); return; }
      const r = await POST("/api/devices/depends", { ids, depends_on: v.depends_on });
      toast(`Bei ${plural(r.changed || 0, "Gerät", "Geräten")} geändert.`);
      await done();
    },
  });
}
async function fillDepends(sel, without) {
  try {
    const list = ((await GET("/api/devices")).devices || []).filter((x) => !without.includes(x.id)).sort(byName);
    const cur = sel.value;
    sel.innerHTML = `<option value="">Keinem Gerät</option>` + list.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}${x.group ? ` (${esc(x.group)})` : ""}</option>`).join("");
    if (cur && !list.some((x) => x.id === cur)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(cur)}">Bisheriges Gerät</option>`);
    sel.value = cur;
  } catch (e) { toastErr(e); }
}
async function editDevice(id, done) {
  const r = await GET(`/api/devices/${enc(id)}`);
  deviceForm(r.device, r.device.type, done, null, devIcon({ icon: r.icon_auto, type: r.device.type }));
}
// autoIc is the drawing of an existing device without a symbol of its own.
function deviceForm(dev, type, done, pre, autoIc) {
  const edit = !!dev;
  const d0 = dev ? structuredClone(dev) : { type, enabled: true, checks: [], thresholds: [], rules: [], ...(pre || {}) };
  type = d0.type || type;
  const px = d0.proxmox || { port: 8006, watch_guests: "onboot", ignore_guests: [] };
  const sn = d0.snmp || { version: "2c", port: 161, profile: "auto", interfaces: [], oids: [] };
  const nu = d0.nut || { port: 3493, ups: "", username: "" };
  const vb = d0.veeam || { port: 9419, username: "", fingerprint: "" };
  const pb = d0.pbs || { port: 8007, token_id: "", fingerprint: "" };
  const rf = d0.redfish || { port: 443, username: "", fingerprint: "" };
  const ms = d0.m365 || { tenant_id: "", client_id: "" };
  const uf = d0.unifi || { port: 443, username: "", fingerprint: "", site: "" };
  const op = d0.opnsense || { port: 443, key: "", fingerprint: "" };
  const groups = [...new Set([...(state.groups || []), ...(d0.group ? [d0.group] : [])])].sort((a, b) => a.localeCompare(b, "de"));
  const hostReq = type === "proxmox" || type === "snmp" || type === "nut" || type === "veeam" || type === "pbs" || type === "redfish" || type === "unifi" || type === "opnsense";
  const namePh = { proxmox: "z. B. Cluster Büro", snmp: "z. B. Switch Keller", nut: "z. B. USV Serverraum", net: "z. B. Website", veeam: "z. B. Veeam Backup", pbs: "z. B. Backup-Server", redfish: "z. B. iDRAC hv01", m365: "z. B. Microsoft 365", unifi: "z. B. UDM Pro Büro", agent: "" }[type];
  const fields = [
    { name: "name", label: "Name", value: d0.name, required: true, placeholder: namePh },
    { name: "host", label: type === "proxmox" ? "Adresse eines Knotens" : type === "nut" ? "NUT-Server (Host / IP)" : type === "veeam" ? "Veeam-Server (Host / IP)" : type === "pbs" ? "Backup-Server (Host / IP)" : type === "redfish" ? "Management-Controller (Host / IP)" : type === "unifi" ? "Konsole (Host / IP)" : type === "opnsense" ? "Firewall (Host / IP)" : "Host / IP", value: d0.host, required: hostReq, mono: true,
      placeholder: type === "net" ? "optional, z. B. 192.168.1.1" : "192.168.1.10",
      hint: type === "agent" ? "Meldet der Agent selbst; nur für Ping-Checks und die Anzeige." : type === "net" ? "Standardziel für Ping-Checks ohne eigenes Ziel." : type === "nut" ? "Die USV selbst (z. B. UniFi) oder der Server, an dem sie per USB hängt." : "" },
    { name: "group", label: "Gruppe", value: d0.group, list: "dl-groups", placeholder: "z. B. Server, Netzwerk" },
    { name: "interval", label: type === "agent" ? "Meldeintervall (s)" : "Intervall (s)", type: "number", min: 0, value: d0.interval || "", placeholder: type === "m365" ? "300" : "60", hint: type === "m365" ? "Leer = 300 Sekunden. Lizenzen, Apps und Domains liest der Server nur alle 30 Minuten neu." : "Leer = 60 Sekunden." },
    { name: "depends_on", label: "Hängt ab von", type: "select", value: d0.depends_on || "", options: [["", "Keinem Gerät"], ...(d0.depends_on ? [[d0.depends_on, "…"]] : [])], hint: "Der Switch, die Firewall oder der Host davor. Ist er ausgefallen, meldet sich nur er." },
    symbolField(d0.icon, autoIc || TYPE_ICONS[type]),
    { name: "notes", label: "Notizen", type: "textarea", value: d0.notes, wide: true, rows: 2, placeholder: "z. B. Standort, Ansprechpartner, Besonderheiten" },
    { name: "enabled", label: "Aktiv", type: "checkbox", value: d0.enabled !== false, hint: "Ausgeschaltet wird nichts abgefragt." },
    { name: "no_alerts", label: "Keine Alarme", type: "checkbox", value: d0.no_alerts, hint: "Zustände werden angezeigt, aber es gibt keine Alarme und Benachrichtigungen." },
    { name: "test", label: "Testsystem", type: "checkbox", value: d0.test, hint: "Nichts davon ist betriebskritisch: Ausfälle und Fehler stehen im Bericht nur als Hinweis, die Verfügbarkeit bleibt unberührt. Alarme gibt es weiter." },
    { name: "auto_accept", label: "Neue Dienste automatisch überwachen", type: "checkbox", value: d0.auto_accept, hint: "Sonst erscheinen später gefundene Dienste unter „Neu gefunden“ und lösen erst nach dem Übernehmen Alarme aus." },
  ];
  if (type === "m365") fields.splice(fields.findIndex((f) => f.name === "host"), 1); // a cloud tenant has no host
  let extra = `<datalist id="dl-groups">${groups.map((g) => `<option value="${esc(g)}"></option>`).join("")}</datalist>`;
  if (type === "proxmox") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">Proxmox VE</h2><div class="pk-form">
      ${field({ name: "proxmox.port", label: "Port", type: "number", value: px.port || 8006 })}
      ${field({ name: "proxmox.token_id", label: "Token-ID", required: true, value: px.token_id, mono: true, placeholder: "pk95mon@pve!monitoring" })}
      ${field({ name: "proxmox.secret", label: "Secret", type: "password", required: !px.has_secret, mono: true, placeholder: px.has_secret ? "unverändert (gleicher Host und Port)" : "xxxxxxxx-xxxx-…" })}
      ${field({ name: "proxmox.fingerprint", label: "Fingerabdruck des Zertifikats", value: px.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Steht in Proxmox VE unter Knoten → System → Zertifikate. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      ${field({ name: "proxmox.watch_guests", label: "Gäste überwachen", type: "select", value: px.watch_guests || "onboot", options: [["onboot", "Gäste mit Autostart"], ["all", "Alle Gäste"], ["none", "Keine (nur Werte)"]], hint: "Diese Gäste müssen laufen, sonst gibt es einen Alarm." })}
      ${field({ name: "proxmox.ignore_guests", label: "Gäste ignorieren", value: (px.ignore_guests || []).join(", "), mono: true, placeholder: "z. B. 9000, 9001", hint: "VMIDs, die nie Alarm auslösen (Vorlagen, Testsysteme)." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-pve>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>So legst du den API-Token an</summary>
        <p class="pk-help">In der Shell eines Knotens (Weboberfläche → Knoten → Shell). Der Benutzer bekommt nur Leserechte (Rolle PVEAuditor):</p>
        ${codeBlock(PVE_TOKEN_CMDS)}
        <p class="pk-help">Die Ausgabe zeigt Token-ID (<code>pk95mon@pve!monitoring</code>) und Secret – das Secret erscheint nur einmal.</p></details>
    </div></div>`;
  }
  if (type === "snmp") {
    const secv = (k) => (sn["has_" + k] ? "unverändert (gleicher Host und Port)" : "");
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">SNMP</h2><div class="pk-form">
      ${field({ name: "snmp.version", label: "Version", type: "select", value: sn.version || "2c", options: [["1", "v1"], ["2c", "v2c"], ["3", "v3"]] })}
      ${field({ name: "snmp.port", label: "Port", type: "number", value: sn.port || 161 })}
      ${field({ name: "snmp.community", label: "Community", type: "password", mono: true, placeholder: secv("community") || "public", hint: "Nur-Lese-Community des Geräts, meist „public“." })}
      ${field({ name: "snmp.user", label: "Benutzer", value: sn.user, mono: true })}
      ${field({ name: "snmp.sec_level", label: "Sicherheitsstufe", type: "select", value: sn.sec_level || "authPriv", options: [["noAuthNoPriv", "Ohne Anmeldung"], ["authNoPriv", "Anmeldung, nicht verschlüsselt"], ["authPriv", "Anmeldung und Verschlüsselung"]] })}
      ${field({ name: "snmp.auth_proto", label: "Auth-Protokoll", type: "select", value: sn.auth_proto || "SHA", options: ["MD5", "SHA", "SHA224", "SHA256", "SHA384", "SHA512"] })}
      ${field({ name: "snmp.auth_pass", label: "Auth-Passwort", type: "password", placeholder: secv("auth_pass") })}
      ${field({ name: "snmp.priv_proto", label: "Privacy-Protokoll", type: "select", value: sn.priv_proto || "AES", options: ["DES", "AES", "AES192", "AES256"] })}
      ${field({ name: "snmp.priv_pass", label: "Privacy-Passwort", type: "password", placeholder: secv("priv_pass") })}
      ${field({ name: "snmp.profile", label: "Profil", type: "select", value: sn.profile || "auto", options: Object.entries(SNMP_PROFILES), hint: "Bestimmt die zusätzlichen Werte (Ports, PoE, Akku, Toner …)." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-snmp>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <div class="pk-field pk-form__wide" data-field="snmp.interfaces"><span class="pk-label">Alarm bei Link-Ausfall</span><div data-ifs></div><span class="pk-help">Alle Ports werden angezeigt und aufgezeichnet. Angehakte Ports melden einen Alarm, wenn der Link weg ist.</span><span class="pk-error" hidden></span></div>
      <div class="pk-field pk-form__wide" data-field="snmp.oids"><span class="pk-label">Eigene Werte (OIDs)</span><div class="pk-stack" data-oids></div><div><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-add-oid>${icon("plus")} OID hinzufügen</button></div><span class="pk-error" hidden></span></div>
    </div></div>`;
  }
  if (type === "nut") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">NUT-Server</h2><div class="pk-form">
      ${field({ name: "nut.port", label: "Port", type: "number", min: 1, max: 65535, value: nu.port || 3493 })}
      ${field({ name: "nut.ups", label: "UPS-Name", value: nu.ups, mono: true, placeholder: "leer = alle", hint: "Name der USV auf dem NUT-Server. Leer = jede USV, die der Server meldet." })}
      ${field({ name: "nut.username", label: "Benutzer", value: nu.username, mono: true, placeholder: "optional", hint: "Nur nötig, wenn der Server zum Lesen eine Anmeldung verlangt." })}
      ${field({ name: "nut.password", label: "Passwort", type: "password", placeholder: nu.has_password ? "unverändert (gleicher Host und Port)" : "optional" })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-nut>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div><div data-nut-ups></div></div>
    </div></div>`;
  }
  if (type === "veeam") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">Veeam Backup & Replication</h2><div class="pk-form">
      ${field({ name: "veeam.port", label: "Port", type: "number", min: 1, max: 65535, value: vb.port || 9419, hint: "REST-API, Standard 9419." })}
      ${field({ name: "veeam.username", label: "Benutzer", required: true, value: vb.username, mono: true, placeholder: "VEEAM01\\monitoring" })}
      ${field({ name: "veeam.password", label: "Kennwort", type: "password", required: !vb.has_password, placeholder: vb.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "veeam.fingerprint", label: "Fingerabdruck des Zertifikats", value: vb.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Veeam nutzt ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-veeam>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>Welcher Benutzer?</summary>
        <p class="pk-help">Ein Windows- bzw. Veeam-Benutzer, der sich an der Veeam-Konsole anmelden darf. Zum Lesen der Jobs und Repositories genügt in Veeam (Menü → Benutzer und Rollen) die Rolle <b>Restore Operator</b> – keine Administratorrechte nötig. Die REST-API (Dienst „Veeam Backup Server RESTful API“) ist ab Version 12 dabei; in der Windows-Firewall muss Port 9419 vom Monitoring aus erreichbar sein.</p></details>
    </div></div>`;
  }
  if (type === "pbs") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">Proxmox Backup Server</h2><div class="pk-form">
      ${field({ name: "pbs.port", label: "Port", type: "number", min: 1, max: 65535, value: pb.port || 8007, hint: "API und Weboberfläche, Standard 8007." })}
      ${field({ name: "pbs.token_id", label: "Token-ID", required: true, value: pb.token_id, mono: true, placeholder: "pk95mon@pbs!monitoring" })}
      ${field({ name: "pbs.secret", label: "Secret", type: "password", required: !pb.has_secret, mono: true, placeholder: pb.has_secret ? "unverändert (gleicher Host und Port)" : "xxxxxxxx-xxxx-…" })}
      ${field({ name: "pbs.fingerprint", label: "Fingerabdruck des Zertifikats", value: pb.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Steht im Backup-Server unter Dashboard → Fingerabdruck anzeigen. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-pbs>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>So legst du den API-Token an</summary>
        <p class="pk-help">In der Shell des Backup-Servers (Weboberfläche → Verwaltung → Shell). Benutzer und Token bekommen nur Leserechte (Rolle Audit):</p>
        ${codeBlock(PBS_TOKEN_CMDS)}
        <p class="pk-help">Die Ausgabe zeigt Token-ID (<code>pk95mon@pbs!monitoring</code>) und Secret (<code>value</code>) – das Secret erscheint nur einmal.</p></details>
    </div></div>`;
  }
  if (type === "redfish") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">Management-Controller (Redfish)</h2><div class="pk-form">
      ${field({ name: "redfish.port", label: "Port", type: "number", min: 1, max: 65535, value: rf.port || 443, hint: "HTTPS, Standard 443." })}
      ${field({ name: "redfish.username", label: "Benutzer", required: true, value: rf.username, mono: true, placeholder: "monitoring" })}
      ${field({ name: "redfish.password", label: "Kennwort", type: "password", required: !rf.has_password, placeholder: rf.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "redfish.fingerprint", label: "Fingerabdruck des Zertifikats", value: rf.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Controller haben meist ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-redfish>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>Welcher Benutzer?</summary>
        <p class="pk-help">Lege im Controller einen eigenen Benutzer mit <b>Nur-Lese-Rechten</b> an und erlaube ihm Redfish (bzw. den Web-/API-Zugang):</p>
        <ul class="pk-help"><li><b>Dell iDRAC:</b> iDRAC-Einstellungen → Benutzer → Rolle „Read Only“.</li>
          <li><b>HPE iLO:</b> Benutzerverwaltung → nur „Login“-Recht.</li>
          <li><b>Lenovo XCC:</b> Benutzer/LDAP → Rolle „ReadOnly“.</li>
          <li><b>Supermicro:</b> Benutzer mit Rolle „User“ (Redfish braucht je nach Board eine Lizenz).</li></ul>
        <p class="pk-help">Der Management-Port (meist ein eigenes Netz) muss vom Monitoring aus per HTTPS erreichbar sein. Gelesen werden Netzteile, Lüfter, Temperaturen, Arbeitsspeicher, Prozessoren und die RAID-Controller mit Volumes und Platten.</p></details>
    </div></div>`;
  }
  if (type === "opnsense") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">OPNsense-API</h2><div class="pk-form">
      ${field({ name: "opnsense.port", label: "Port", type: "number", min: 1, max: 65535, value: op.port || 443, hint: "Port der Weboberfläche, Standard 443." })}
      ${field({ name: "opnsense.key", label: "API-Schlüssel", required: true, value: op.key, mono: true, wide: true })}
      ${field({ name: "opnsense.secret", label: "API-Geheimnis", type: "password", required: !op.has_secret, wide: true, placeholder: op.has_secret ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "opnsense.fingerprint", label: "Fingerabdruck des Zertifikats", value: op.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "OPNsense hat meist ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer bei einem gültigen Zertifikat." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-opnsense>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>Wie bekomme ich einen API-Schlüssel?</summary>
        <ol class="pk-help"><li>Unter <b>System → Zugang → Gruppen</b> eine Gruppe „monitoring“ anlegen und ihr nur lesende Rechte geben: <b>Dashboard (all)</b> bzw. <b>Diagnostics: System Activity</b>, <b>Status: Gateways</b>, <b>Status: CARP</b>, <b>Status: Services</b>, <b>System: Firmware</b>, <b>VPN: IPsec: Status</b> und <b>VPN: WireGuard</b>.</li>
          <li>Unter <b>System → Zugang → Benutzer</b> einen Benutzer „monitoring“ in dieser Gruppe anlegen (zufälliges Kennwort, keine Shell).</li>
          <li>Beim Benutzer unter <b>API-Schlüssel</b> auf „+“ klicken – die heruntergeladene Datei enthält <code>key</code> und <code>secret</code>.</li>
          <li>Die Firewall-Regel muss dem Monitoring den Zugriff auf die Weboberfläche erlauben.</li></ol>
        <p class="pk-help">Gelesen wird nur (GET): System, Firmware-Updates, Gateways, IPsec- und WireGuard-Tunnel, CARP und Dienste. Fehlt ein Recht, meldet der Check „API-Abfrage“, welcher Bereich nicht lesbar ist. Damit Updates erkannt werden, sollte OPNsense regelmäßig selbst danach suchen (System → Einstellungen → Cron: „Firmware-Updates prüfen“).</p></details>
    </div></div>`;
  }
  if (type === "unifi") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">UniFi-Konsole</h2><div class="pk-form">
      ${field({ name: "unifi.port", label: "Port", type: "number", min: 1, max: 65535, value: uf.port || 443, hint: "HTTPS, Standard 443." })}
      ${field({ name: "unifi.site", label: "Standort (optional)", value: uf.site, placeholder: "alle", hint: "Name eines UniFi-Network-Standorts; leer = alle." })}
      ${field({ name: "unifi.username", label: "Lokaler Benutzer", required: true, value: uf.username, mono: true, placeholder: "monitoring" })}
      ${field({ name: "unifi.password", label: "Kennwort", type: "password", required: !uf.has_password, placeholder: uf.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "unifi.fingerprint", label: "Fingerabdruck des Zertifikats", value: uf.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Konsolen haben ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-unifi>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>Welcher Benutzer?</summary>
        <ol class="pk-help"><li>In der Konsole unter <b>Admins &amp; Benutzer</b> einen Admin anlegen, z. B. „monitoring“, mit <b>„Nur lokaler Zugriff“</b> (ohne UI-Konto, ohne Zwei-Faktor-Anmeldung).</li>
          <li>Rollen: <b>UniFi Network – Nur anzeigen</b> und <b>UniFi Protect – Nur anzeigen</b>, alle anderen Anwendungen ohne Zugriff.</li></ol>
        <p class="pk-help">Gelesen werden – über dieselbe Schnittstelle wie die UniFi-Oberfläche – die Access Points, Switches und Gateways mit Zustand und Firmware, die Internetverbindung sowie in Protect die Kameras, ob sie aufnehmen, und Speicher und Festplatten. Diese Schnittstelle dokumentiert Ubiquiti nicht; nach größeren Updates kann sich etwas ändern.</p></details>
    </div></div>`;
  }
  if (type === "m365") {
    extra += `<div class="pk-stack"><h2 class="pk-panel__title">Microsoft 365 (App-Registrierung)</h2><div class="pk-form">
      ${field({ name: "m365.tenant_id", label: "Mandanten-ID (Verzeichnis-ID)", required: true, value: ms.tenant_id, mono: true, placeholder: "00000000-0000-0000-0000-000000000000", hint: "Oder eine Domain des Mandanten, z. B. kunde.onmicrosoft.com." })}
      ${field({ name: "m365.client_id", label: "Anwendungs-ID (Client-ID)", required: true, value: ms.client_id, mono: true, placeholder: "00000000-0000-0000-0000-000000000000" })}
      ${field({ name: "m365.secret", label: "Geheimer Clientschlüssel (Wert)", type: "password", required: !ms.has_secret, placeholder: ms.has_secret ? "unverändert lassen" : "", wide: true, hint: "Der Wert des Geheimnisses, nicht seine ID." })}
      <div class="pk-field pk-form__wide"><div class="pk-actions"><button class="pk-btn pk-btn--plain" type="button" data-test-m365>${icon("signal")} Verbindung testen</button></div><div class="mo-testout" role="status" data-test-out></div></div>
      <details class="pk-more pk-form__wide"><summary>So legst du die App-Registrierung an</summary>
        <ol class="pk-help"><li>Im <b>Microsoft Entra Admin Center</b> unter Anwendungen → App-Registrierungen → <b>Neue Registrierung</b>, z. B. „PK95 Monitoring“, nur Konten in diesem Verzeichnis.</li>
          <li><b>API-Berechtigungen</b> → Berechtigung hinzufügen → Microsoft Graph → <b>Anwendungsberechtigungen</b>: <code>Organization.Read.All</code>, <code>Domain.Read.All</code>, <code>LicenseAssignment.Read.All</code>, <code>Application.Read.All</code>, <code>ServiceHealth.Read.All</code> – dann <b>Administratorzustimmung erteilen</b>.</li>
          <li><b>Zertifikate &amp; Geheimnisse</b> → Neuer geheimer Clientschlüssel (z. B. 24 Monate) und den <b>Wert</b> sofort kopieren – er wird nur einmal angezeigt.</li>
          <li>Mandanten-ID (Verzeichnis-ID) und Anwendungs-ID stehen auf der Übersicht der App.</li></ol>
        <p class="pk-help">Alle Rechte sind nur lesend; Benutzer, Postfächer und Dateien liest das Monitoring nicht. Wann das Geheimnis dieser App abläuft, überwacht es selbst mit – rechtzeitig ein neues anlegen und hier eintragen.</p></details>
    </div></div>`;
  }
  extra += `<div class="pk-stack"><h2 class="pk-panel__title">Netzwerk-Checks</h2>
    <div class="pk-help">${type === "net" ? "Ein Netzwerk-Gerät besteht aus seinen Checks. Ping ohne Ziel prüft den Host des Geräts." : "Zusätzliche Prüfungen von hier aus, z. B. ob die Weboberfläche antwortet oder das Zertifikat bald abläuft."}</div>
    <div class="pk-stack" data-checks></div>
    <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-add-check>${icon("plus")} Check hinzufügen</button></div></div>`;

  let nc, oids, ifs;
  const title = edit ? `${dev.name} bearbeiten` : { proxmox: "Proxmox VE hinzufügen", snmp: "SNMP-Gerät hinzufügen", nut: "USV (NUT) hinzufügen", veeam: "Veeam-Server hinzufügen", pbs: "Proxmox Backup Server hinzufügen", redfish: "Server-Hardware hinzufügen", m365: "Microsoft 365 hinzufügen", unifi: "UniFi-Konsole hinzufügen", net: "Netzwerk-Checks hinzufügen", agent: "Agent" }[type];
  const text = !edit ? { proxmox: "Ein Knoten genügt, auch bei einem Cluster. Zugang über einen API-Token mit Leserechten.", snmp: "Switch, USV, Drucker oder NAS mit eingeschaltetem SNMP.", nut: "USV über einen NUT-Server (Network UPS Tools) – z. B. eine UniFi-USV oder ein Server mit angeschlossener USV.", veeam: "Jobs und Repositories eines Veeam-Backup-&-Replication-Servers (ab Version 12) über seine REST-API.", pbs: "Datastores, Sicherungsgruppen, Verifizierung und Jobs eines Proxmox Backup Servers über einen API-Token mit Leserechten.", redfish: "Hardware eines Servers über seinen Management-Controller (Dell iDRAC, HPE iLO, Lenovo XCC, Supermicro) per Redfish.", m365: "Ein Microsoft-365-Mandant über Microsoft Graph – mit einer eigenen App-Registrierung, die nur lesen darf.", unifi: "Eine UniFi-OS-Konsole mit UniFi Network und Protect – über einen lokalen Benutzer mit Leserechten.", net: "Erreichbarkeit, Antwortzeit und Zertifikate von Diensten und Websites." }[type] : esc(TYPE_LABELS[type] || type);
  const pxValues = (v) => ({
    port: Number(v["proxmox.port"]) || 8006, token_id: (v["proxmox.token_id"] || "").trim(), secret: v["proxmox.secret"] || "",
    fingerprint: (v["proxmox.fingerprint"] || "").trim(), watch_guests: v["proxmox.watch_guests"] || "onboot",
    ignore_guests: (v["proxmox.ignore_guests"] || "").split(/[\s,;]+/).filter(Boolean),
  });
  const snValues = (v) => {
    const s = { version: v["snmp.version"] || "2c", port: Number(v["snmp.port"]) || 161, profile: v["snmp.profile"] || "auto", interfaces: ifs ? ifs.read() : sn.interfaces || [], oids: oids ? oids.read() : [] };
    if (s.version === "3") Object.assign(s, { user: v["snmp.user"].trim(), sec_level: v["snmp.sec_level"], auth_proto: v["snmp.auth_proto"], auth_pass: v["snmp.auth_pass"], priv_proto: v["snmp.priv_proto"], priv_pass: v["snmp.priv_pass"] });
    else s.community = v["snmp.community"];
    return s;
  };
  const vbValues = (v) => ({
    port: Number(v["veeam.port"]) || 9419, username: (v["veeam.username"] || "").trim(), password: v["veeam.password"] || "", fingerprint: (v["veeam.fingerprint"] || "").trim(),
  });
  const pbValues = (v) => ({
    port: Number(v["pbs.port"]) || 8007, token_id: (v["pbs.token_id"] || "").trim(), secret: (v["pbs.secret"] || "").trim(), fingerprint: (v["pbs.fingerprint"] || "").trim(),
  });
  const rfValues = (v) => ({
    port: Number(v["redfish.port"]) || 443, username: (v["redfish.username"] || "").trim(), password: v["redfish.password"] || "", fingerprint: (v["redfish.fingerprint"] || "").trim(),
  });
  const ufValues = (v) => ({
    port: Number(v["unifi.port"]) || 443, username: (v["unifi.username"] || "").trim(), password: v["unifi.password"] || "",
    fingerprint: (v["unifi.fingerprint"] || "").trim(), site: (v["unifi.site"] || "").trim(),
  });
  const opValues = (v) => ({
    port: Number(v["opnsense.port"]) || 443, key: (v["opnsense.key"] || "").trim(), secret: (v["opnsense.secret"] || "").trim(),
    fingerprint: (v["opnsense.fingerprint"] || "").trim(),
  });
  const msValues = (v) => ({
    tenant_id: (v["m365.tenant_id"] || "").trim(), client_id: (v["m365.client_id"] || "").trim(), secret: (v["m365.secret"] || "").trim(),
  });
  const nuValues = (v) => ({
    port: Number(v["nut.port"]) || 3493, ups: (v["nut.ups"] || "").trim(), username: (v["nut.username"] || "").trim(), password: v["nut.password"] || "",
  });
  formDialog({
    title, text, ic: TYPE_ICONS[type] || "server", cls: "xwide", fields, extra,
    button: edit ? "Speichern" : "Hinzufügen",
    onMount: (d) => {
      const form = qs("form", d);
      const host = () => ((qs('[name="host"]', d) || {}).value || "").trim();
      nc = netChecksEditor(qs("[data-checks]", d), d0.checks, host);
      qs("[data-add-check]", d).onclick = () => nc.add(type === "net" ? "ping" : "http");
      fillDepends(qs('[name="depends_on"]', d), dev ? [dev.id] : []);
      if (type === "net" && !edit && !(d0.checks || []).length) { nc.add("ping"); qs('[name="name"]', d).focus(); }
      if (type === "proxmox") {
        const fb = qs('[data-fbtn="proxmox.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="proxmox.port"]', d).value) || 8006 });
            qs('[name="proxmox.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen – bitte mit dem in Proxmox VE vergleichen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "proxmox.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-pve]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/proxmox", { id: dev ? dev.id : "", host: host(), proxmox: pxValues(formValues(form)) });
            const nodes = (r.nodes || []).map((n) => (typeof n === "string" ? n : n.node || n.name || ""));
            const guests = Array.isArray(r.guests) ? r.guests.length : r.guests;
            out.innerHTML = r.ok === false ? `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Proxmox VE ${esc(r.version || "")} · ${nodes.length} ${nodes.length === 1 ? "Knoten" : "Knoten"}${nodes.length ? " (" + nodes.map(esc).join(", ") + ")" : ""}${isNum(guests) ? ` · ${guests} Gäste` : ""}</span>${r.message ? `<div class="pk-small pk-muted">${esc(r.message)}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "snmp") {
        ifs = interfacePicker(qs("[data-ifs]", d), sn.interfaces);
        oids = oidEditor(qs("[data-oids]", d), sn.oids);
        qs("[data-add-oid]", d).onclick = () => oids.add();
        const toggle = () => {
          const v3 = qs('[name="snmp.version"]', d).value === "3";
          ["snmp.user", "snmp.sec_level", "snmp.auth_proto", "snmp.auth_pass", "snmp.priv_proto", "snmp.priv_pass"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = !v3; });
          qs('[data-field="snmp.community"]', d).hidden = v3;
          const lvl = qs('[name="snmp.sec_level"]', d).value;
          if (v3) {
            qs('[data-field="snmp.auth_proto"]', d).hidden = qs('[data-field="snmp.auth_pass"]', d).hidden = lvl === "noAuthNoPriv";
            qs('[data-field="snmp.priv_proto"]', d).hidden = qs('[data-field="snmp.priv_pass"]', d).hidden = lvl !== "authPriv";
          }
        };
        qs('[name="snmp.version"]', d).onchange = toggle;
        qs('[name="snmp.sec_level"]', d).onchange = toggle;
        toggle();
        const tb = qs("[data-test-snmp]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/snmp", { id: dev ? dev.id : "", host: host(), snmp: snValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Keine Antwort.")}</span>`; return; }
            const prof = SNMP_PROFILES[r.profile] || r.profile || "";
            out.innerHTML = `${pill("Antwortet", "green", true)} <span><b>${esc(r.sys_name || "")}</b>${prof ? ` · erkannt als ${esc(prof)}` : ""}${(r.interfaces || []).length ? ` · ${r.interfaces.length} Schnittstellen` : ""}</span>${r.sys_descr ? `<div class="pk-small pk-muted">${esc(r.sys_descr)}</div>` : ""}${r.message ? `<div class="pk-small pk-muted">${esc(r.message)}</div>` : ""}`;
            if (!qs('[name="name"]', d).value && r.sys_name) qs('[name="name"]', d).value = r.sys_name;
            if ((r.interfaces || []).length) ifs.set(r.interfaces);
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "veeam") {
        const fb = qs('[data-fbtn="veeam.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="veeam.port"]', d).value) || 9419 });
            qs('[name="veeam.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "veeam.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-veeam]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/veeam", { id: dev ? dev.id : "", host: host(), veeam: vbValues(formValues(form)) });
            const jobs = r.jobs || [];
            out.innerHTML = r.ok === false ? `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Veeam ${esc(r.version || "")}${r.name ? ` auf <b>${esc(r.name)}</b>` : ""} · ${jobs.length} ${jobs.length === 1 ? "Job" : "Jobs"}</span>${jobs.length ? `<div class="pk-small pk-muted">${jobs.slice(0, 8).map(esc).join(", ")}${jobs.length > 8 ? " …" : ""}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "pbs") {
        const fb = qs('[data-fbtn="pbs.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="pbs.port"]', d).value) || 8007 });
            qs('[name="pbs.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "pbs.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-pbs]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/pbs", { id: dev ? dev.id : "", host: host(), pbs: pbValues(formValues(form)) });
            const ds = r.datastores || [];
            out.innerHTML = r.ok === false ? `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Proxmox Backup Server ${esc(r.version || "")} · ${ds.length} ${ds.length === 1 ? "Datastore" : "Datastores"}</span>${ds.length ? `<div class="pk-small pk-muted">${ds.slice(0, 8).map(esc).join(", ")}${ds.length > 8 ? " …" : ""}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "redfish") {
        const fb = qs('[data-fbtn="redfish.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="redfish.port"]', d).value) || 443 });
            qs('[name="redfish.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "redfish.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-redfish]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/redfish", { id: dev ? dev.id : "", host: host(), redfish: rfValues(formValues(form)) });
            const power = { On: "eingeschaltet", Off: "ausgeschaltet" }[r.power] || r.power || "";
            out.innerHTML = r.ok === false ? `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span><b>${esc([r.vendor, r.model].filter(Boolean).join(" "))}</b>${r.serial ? ` · ${esc(r.serial)}` : ""}${power ? ` · ${esc(power)}` : ""}</span>${r.firmware ? `<div class="pk-small pk-muted">Controller ${esc(r.firmware)}</div>` : ""}`;
            const nm = qs('[name="name"]', d);
            if (r.ok !== false && !nm.value.trim() && r.model) nm.value = r.model;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "unifi") {
        const fb = qs('[data-fbtn="unifi.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="unifi.port"]', d).value) || 443 });
            qs('[name="unifi.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "unifi.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-unifi]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/unifi", { id: dev ? dev.id : "", host: host(), unifi: ufValues(formValues(form)) });
            out.innerHTML = r.ok === false ? `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span><b>${esc(r.console)}</b>${r.network ? ` · Network ${esc(r.network)} · ${int(r.devices)} ${r.devices === 1 ? "Gerät" : "Geräte"}` : ""}${r.protect ? ` · Protect ${esc(r.protect)} · ${int(r.cameras)} ${r.cameras === 1 ? "Kamera" : "Kameras"}` : " · ohne Protect"}</span>`;
            const nm = qs('[name="name"]', d);
            if (r.ok !== false && !nm.value.trim() && r.console) nm.value = r.console;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "opnsense") {
        const fb = qs('[data-fbtn="opnsense.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="opnsense.port"]', d).value) || 443 });
            qs('[name="opnsense.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "opnsense.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-opnsense]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/opnsense", { id: dev ? dev.id : "", host: host(), opnsense: opValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>`; return; }
            const miss = r.missing || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span><b>${esc(r.version)}</b>${r.name ? ` · ${esc(r.name)}` : ""} · ${int(r.gateways)} ${r.gateways === 1 ? "Gateway" : "Gateways"} · ${int(r.tunnels)} ${r.tunnels === 1 ? "Tunnel" : "Tunnel"} · ${int(r.services)} Dienste</span>` +
              (miss.length ? `<div class="pk-small pk-muted mo-yellow">Keine Leserechte für: ${miss.map(esc).join(", ")} – dem API-Benutzer die Rechte geben (siehe unten).</div>` : `<div class="pk-small pk-muted">Alle Bereiche lesbar.</div>`);
            const nm = qs('[name="name"]', d);
            if (!nm.value.trim() && r.name) nm.value = r.name.split(".")[0];
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "m365") {
        const tb = qs("[data-test-m365]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/m365", { id: dev ? dev.id : "", m365: msValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Anmeldung fehlgeschlagen.")}</span>`; return; }
            const miss = r.missing || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span><b>${esc(r.tenant)}</b>${r.domain ? ` · ${esc(r.domain)}` : ""} · ${int(r.licenses)} ${r.licenses === 1 ? "Lizenzprodukt" : "Lizenzprodukte"} · ${int(r.apps)} ${r.apps === 1 ? "App" : "Apps"} mit Geheimnis${r.sync ? " · Entra Connect" : ""}</span>` +
              (miss.length ? `<div class="pk-small pk-muted mo-yellow">Es fehlen Berechtigungen (Administratorzustimmung?): ${miss.map((x) => `<code>${esc(x)}</code>`).join(", ")}</div>` : `<div class="pk-small pk-muted">Alle Berechtigungen vorhanden.</div>`);
            const nm = qs('[name="name"]', d);
            if (!nm.value.trim() && r.tenant) nm.value = `Microsoft 365 ${r.tenant}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "nut") {
        const tb = qs("[data-test-nut]", d), out = qs("[data-test-out]", d), box = qs("[data-nut-ups]", d);
        const upsInput = qs('[name="nut.ups"]', d);
        const mark = () => qsa("[data-pick-ups]", box).forEach((b) => b.setAttribute("aria-pressed", b.dataset.pickUps === upsInput.value.trim()));
        upsInput.addEventListener("input", mark);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          box.innerHTML = "";
          try {
            const r = await POST("/api/test/nut", { id: dev ? dev.id : "", host: host(), nut: nuValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "red")} <span class="mo-red">${esc(r.message || "Keine Antwort.")}</span>`; return; }
            const ups = r.ups || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span>${r.server ? `<b>${esc(r.server)}</b> · ` : ""}${ups.length === 1 ? "1 USV gefunden" : `${ups.length} USVs gefunden`}</span>${r.message ? `<div class="pk-small pk-muted">${esc(r.message)}</div>` : ""}`;
            if (!ups.length) return;
            box.innerHTML = `<div class="mo-choices" role="group" aria-label="Gefundene USVs – eine übernehmen">${ups.map((u) => `<button type="button" class="mo-choice" data-pick-ups="${esc(u.name)}" aria-pressed="false">
                <span><b class="pk-mono">${esc(u.name)}</b>${u.desc && u.desc !== u.name ? ` <span class="pk-muted">${esc(u.desc)}</span>` : ""}</span>
                <span class="pk-muted pk-small">${esc(u.model || "Modell unbekannt")}${u.status ? ` · ${esc(nutStatusText(u.status))}` : ""}</span></button>`).join("")}
              ${ups.length > 1 ? `<button type="button" class="mo-choice" data-pick-ups="" aria-pressed="false"><span><b>Alle</b></span><span class="pk-muted pk-small">Jede USV des Servers überwachen</span></button>` : ""}</div>
              <span class="pk-help">Auswählen übernimmt den Namen ins Feld „UPS-Name“.</span>`;
            mark();
            qsa("[data-pick-ups]", box).forEach((b) => b.onclick = () => {
              upsInput.value = b.dataset.pickUps;
              mark();
              const u = ups.find((x) => x.name === b.dataset.pickUps);
              const nm = qs('[name="name"]', d);
              if (u && !nm.value.trim()) nm.value = u.desc || u.model || u.name;
            });
            if (ups.length === 1 && !qs('[name="name"]', d).value.trim()) qs('[name="name"]', d).value = ups[0].desc || ups[0].model || ups[0].name;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
    },
    submit: async (v) => {
      const out = structuredClone(d0);
      out.type = type;
      out.name = (v.name || "").trim();
      out.host = (v.host || "").trim();
      out.group = (v.group || "").trim();
      out.depends_on = v.depends_on || "";
      out.icon = v.icon || "";
      out.notes = v.notes || "";
      out.interval = Number(v.interval) || 0;
      out.enabled = !!v.enabled;
      out.no_alerts = !!v.no_alerts;
      out.test = !!v.test;
      out.auto_accept = !!v.auto_accept;
      out.checks = nc.read();
      out.thresholds = out.thresholds || [];
      if (type === "proxmox") out.proxmox = pxValues(v);
      if (type === "snmp") out.snmp = snValues(v);
      if (type === "nut") out.nut = nuValues(v);
      if (type === "veeam") out.veeam = vbValues(v);
      if (type === "pbs") out.pbs = pbValues(v);
      if (type === "redfish") out.redfish = rfValues(v);
      if (type === "m365") out.m365 = msValues(v);
      if (type === "unifi") out.unifi = ufValues(v);
      if (type === "opnsense") out.opnsense = opValues(v);
      const r = edit ? await PUT(`/api/devices/${enc(dev.id)}`, out) : await POST("/api/devices", out);
      state.ovAt = 0;
      toast(edit ? "Gespeichert." : `${out.name} hinzugefügt – die erste Abfrage läuft.`);
      if (!edit && r && r.id && type !== "veeam" && type !== "pbs") go(`/devices/${enc(r.id)}`); // backup servers stay under Sicherungen
      else if (done) await done(r);
    },
  });
}

// bindRowLinks: table rows (and toner lines) with data-href open their check page on a click
// anywhere outside the controls; the real link in the first cell serves keyboard and middle click.
function bindRowLinks(root) {
  qsa("[data-href]", root).forEach((row) => row.onclick = (e) => {
    if (e.target.closest("button, a, input, label, select, textarea, summary") || String(getSelection() || "")) return;
    if (e.metaKey || e.ctrlKey) { window.open(row.dataset.href, "_blank", "noopener"); return; }
    go(row.dataset.href);
  });
}
