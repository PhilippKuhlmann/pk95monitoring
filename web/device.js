// The page of a device with its settings, check rules and thresholds.
"use strict";

// ---------- device detail ----------
// The overview shows every monitored check as a card (tables for large groups); a check opens its
// own page with the charts. "Alle Diagramme" is the free multi-series view.
const DTABS = [["overview", "Übersicht"], ["charts", "Alle Diagramme"], ["alerts", "Alarme"], ["settings", "Einstellungen"]];

PAGES["/devices/:id"] = async (el, token) => {
  const id = decodeURIComponent(location.pathname.slice("/devices/".length));
  let data;
  const settings = GET("/api/settings").catch(() => null); // the bars follow its thresholds, without it 80/90 %
  try { data = await GET(`/api/devices/${enc(id)}`); }
  catch (e) {
    if (e.status !== 404) throw e;
    el.innerHTML = pageHead("Gerät nicht gefunden", "", "", ["/devices", "Geräte"]) + empty("Dieses Gerät gibt es nicht (mehr)", "", `<a class="pk-btn" href="/devices" data-go>Zu den Geräten</a>`, "server");
    return;
  }
  const set = await settings;
  if (token !== pageToken) return;
  const [hash, hashDev] = location.hash.slice(1).split("=").map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  // moved: an attached device has no page of its own, its main device shows everything
  const moved = (r) => {
    if (!r.parent) return false;
    history.replaceState({}, "", hash === "settings" ? setPath(r.parent.id, id) : `/devices/${enc(r.parent.id)}${location.hash}`);
    render();
    return true;
  };
  if (moved(data)) return;
  const shown = DTABS.filter(([k]) => k !== "settings" || can("admin"));
  let tab = shown.some(([k]) => k === hash) ? hash : "overview";
  let seq = 0;
  // All tabs share one panel, only the open one names it: pk95-ui.js hides the panels of the others.
  el.innerHTML = `<div class="pk-stack" data-head></div><div class="pk-tabs" role="tablist" aria-label="Ansicht">${shown.map(([k, l]) => `<button type="button" role="tab" id="tab-${k}" ${k === tab ? 'aria-controls="tabpanel"' : ""} data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${l}</button>`).join("")}</div><div class="pk-stack" data-body id="tabpanel" role="tabpanel"></div>`;
  const head = qs("[data-head]", el), body = qs("[data-body]", el);
  const reload = async () => { const r = await GET(`/api/devices/${enc(id)}`); if (token !== pageToken || moved(r)) return; data = r; state.ovAt = 0; drawHead(); if (tab === "overview") drawTab(); };
  const ovAlive = () => token === pageToken && tab === "overview";
  // view: the status with the device's current rules applied (see projectStatus), without the
  // separate checks (updates, Windows events: own pages).
  const view = () => deviceView(projectStatus(data.status || {}, data.device.rules, data.device.type), data.device.type);
  // attachedViews: the agents attached to this device, each with its own rules applied.
  const attachedViews = () => (data.attached || []).filter((a) => a && a.device).map((a) => ({ device: a.device, status: deviceView(projectStatus(a.status || {}, a.device.rules, a.device.type), a.device.type) }));
  // fullView: the overview's checks – the device's own and those of its enabled attached devices
  // as one list (they carry dev, see ckUid); rules, alerts and check pages stay each device's.
  // In a cluster an agent's checks are named after its node ("pve1 · CPU"), on a host named like
  // the node they look like the host's own; the reachability checks say which way they test.
  const fullView = () => {
    const st = view(), on = attachedViews().filter((a) => a.device.enabled !== false);
    if (!on.length) return st;
    const reach = (c, typ) => (c.key === REACH_KEY ? { ...c, name: `${c.name || c.key} (${srcLabel(typ)})` } : c);
    const all = (f) => [...(st[f] || []).map((c) => reach(c, data.device.type)), ...on.flatMap((a) => {
      const lab = attLabel(a.device, data.device);
      return (a.status[f] || []).map((c) => reach({ ...c, dev: a.device.id, limits: limitsInEffect(a.device, set), watch: (a.device.snmp || {}).interfaces, name: lab ? `${lab} · ${c.name || c.key}` : c.name }, a.device.type));
    })];
    return { ...st, checks: all("checks"), hidden: all("hidden"), vanished: all("vanished") };
  };
  // devOf: this device or one attached to it, by id.
  const devOf = (d) => (d === id ? data.device : ((data.attached || []).find((a) => a && a.device && a.device.id === d) || {}).device);
  const rulesOf = (d) => (devOf(d) || {}).rules || [];
  // setDev: the device the settings tab shows, this one or an attached one
  let setDev = devOf(hashDev) ? hashDev : id;
  // saveDevice changes a stored device (this one or an attached one): fresh GET, mutate, PUT (empty
  // secrets keep the stored ones). Saves run one after another, so quick clicks do not overwrite each other.
  let saveQ = Promise.resolve(), busy = 0, wantFocus = null;
  const saveDevice = (mutate, devId = id) => {
    busy++;
    const p = saveQ.then(async () => {
      const cur = (await GET(`/api/devices/${enc(devId)}`)).device;
      mutate(cur);
      return PUT(`/api/devices/${enc(devId)}`, cur);
    });
    saveQ = p.catch(() => {});
    return p.finally(() => { busy--; });
  };
  // acceptKeys takes new checks of a device into monitoring (their rules decide the mode).
  const acceptKeys = (keys, devId = id) => POST(`/api/devices/${enc(devId)}/discovery`, { accept: keys });
  // saveRules changes the rules with fns: fn(rules) for this device, or a Map device id → fn for
  // several (attached checks keep their rules on their own device); done runs after a successful
  // save, before the redraw.
  const saveRules = (btn, fns, done, okText = "Gespeichert.") => {
    wantFocus = btn && btn.dataset.fk ? btn.dataset.fk : null;
    const plan = typeof fns === "function" ? new Map([[id, fns]]) : fns;
    return run(btn, async () => {
      for (const [d, fn] of plan) {
        let rules = null;
        const r = await saveDevice((cur) => { cur.rules = rules = fn(cur.rules || []); }, d);
        const dv = devOf(d);
        if (dv) dv.rules = (r && Array.isArray(r.rules)) ? r.rules : rules;
      }
      if (done) await done();
      await reload();
    }, okText);
  };
  // byDevice groups check uids by device: Map id → keys.
  const byDevice = (uids) => {
    const out = new Map();
    for (const u of uids) { const { dev, key } = parseUid(u, id); if (!out.has(dev)) out.set(dev, []); out.get(dev).push(key); }
    return out;
  };

  const drawHead = () => {
    const dv = data.device, st = view(), att = attachedViews();
    let s = devState({ ...dv, state: st.state });
    // a parent shows the worst state of itself and its attached agents (as in the device list)
    if (s !== "disabled" && s !== "maintenance") for (const a of att) { const x = devState({ ...a.device, state: a.status.state }); if (RANK[x] > RANK[s] && STATES[x]) s = x; }
    const ag = dv.agent || {};
    // the facts under the name: one item each, with an icon and a label for screen readers; an
    // item wraps as a whole, never in the middle
    const mi = (ic, label, html, tip = label) => `<li data-pk-tip="${esc(tip)}">${icon(ic)}<span class="pk-sr">${esc(label)}: </span><span>${html}</span></li>`;
    const os = dv.type === "agent" && ag.platform ? [ag.platform, ag.platform_version].filter(Boolean).join(" ") : "";
    const wins = data.windows || [], dep = data.depends || {}, behind = dep.behind || [];
    const sub = `<ul class="mo-meta">${[
      mi(devIcon({ icon: data.icon, type: dv.type }), "Typ", esc(TYPE_LABELS[dv.type] || dv.type)),
      dv.host ? mi("globe", "Adresse", `<span class="pk-mono">${esc(dv.host)}</span>`) : "",
      dv.group ? mi("folder", "Gruppe", esc(dv.group)) : "",
      os ? mi(/windows/i.test(os) ? "desktop" : "terminal", "Betriebssystem", esc(os)) : "",
      mi("clock", "Letzter Kontakt", st.last_poll ? `Kontakt ${esc(fmtAgo(st.last_poll))}` : "noch kein Kontakt", st.last_poll ? `Letzter Kontakt ${fmtTime(st.last_poll, true)}` : "Letzter Kontakt"),
      // attached devices: one device – the sources next to the name, each with a link to its settings
      ...att.map((a) => mi("link", "Angehängt", `${esc(srcName(a.device))} ${can("admin") ? `<a href="${setPath(id, a.device.id)}" data-go data-pk-tip="Einstellungen">${esc(a.device.name)}</a>` : esc(a.device.name)}${a.device.agent && a.device.agent.version ? ` <span class="pk-mono">${esc(a.device.agent.version)}</span>` : ""}`)),
      dep.on ? mi("link", "Hängt ab von", `hängt ab von <a href="/devices/${enc(dep.on.id)}" data-go>${esc(dep.on.name)}</a>`, dep.inherited ? "Vom übergeordneten Gerät übernommen" : "Ist dieses Gerät ausgefallen, meldet sich nur dieses") : "",
      behind.length ? mi("link", "Dahinter", `dahinter ${plural(behind.length, "Gerät", "Geräte")}`, "Diese Geräte hängen davon ab:\n" + behind.map((x) => x.name).join("\n")) : "",
      wins.length ? mi("wrench", "Wartungsfenster", `<a href="/maintenance" data-go>${wins.length === 1 ? esc(wins[0].name) : `${wins.length} Wartungsfenster`}</a>${wins[0].next ? ` <span class="pk-muted">nächstes ${esc(fmtTime(wins[0].next))}</span>` : ""}`, wins.map((w) => w.name + ": " + w.schedule).join("\n")) : "",
    ].join("")}</ul>`;
    const mt = dv.maintenance && dv.maintenance.until > nowSec();
    const cause = dep.cause || null;
    let notes = "";
    (data.suggest || []).slice(0, 3).forEach((g, i) => {
      const agent = dv.type === "agent";
      notes += callout("", `Gehört ${agent ? "dieser Server" : "dieses Gerät"} zu ${g.name}${g.node ? ` (Knoten ${g.node})` : ""}?`,
        `${agent ? "Hostname oder IP-Adressen passen" : "Die Adresse passt"} zu ${esc(g.name)} (${esc(TYPE_LABELS[g.type] || g.type)}). Zugeordnet ist es ein Gerät: Die Checks ${agent ? "des Agents" : "dieses Geräts"} stehen dort in der Liste wie die eigenen, in den Listen steht nur noch ${esc(g.name)}.`,
        `<button class="pk-btn pk-btn--small" type="button" data-suggest="${i}" data-fk="sug:${esc(g.id)}">${icon("link")} Zuordnen</button>`);
    });
    if (mt) notes += callout("yellow", `Wartung bis ${fmtTime(dv.maintenance.until, true)}`, (dv.maintenance.note ? esc(dv.maintenance.note) + " – " : "") + "Alarme und Benachrichtigungen sind bis dahin stumm, die Werte werden weiter aufgezeichnet.", `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-maint-end>${icon("stop")} Wartung beenden</button>`);
    if (dv.enabled === false) notes += callout("yellow", "Deaktiviert", "Dieses Gerät wird nicht abgefragt." + (can("admin") ? " Unter „Bearbeiten“ schaltest du es wieder ein." : ""));
    if (cause && dv.enabled !== false) notes += callout("red", `Nicht erreichbar wegen „${cause.name}“`, `<a href="/devices/${enc(cause.id)}" data-go>${esc(cause.name)}</a> ist ausgefallen, dieses Gerät hängt davon ab. Eine eigene Benachrichtigung kommt nur, wenn es danach weiter fehlt.${st.last_ok ? ` Zuletzt erreichbar ${esc(fmtAgo(st.last_ok))}.` : ""}`);
    else if (st.error && dv.enabled !== false) notes += callout("red", "Nicht erreichbar", esc(st.error) + (st.last_ok ? ` · zuletzt erreichbar ${esc(fmtAgo(st.last_ok))} (${esc(fmtTime(st.last_ok, true))})` : ""));
    if (dv.no_alerts) notes += callout("", "Keine Alarme", "Für dieses Gerät gibt es keine Alarme und Benachrichtigungen – die Zustände werden nur angezeigt.");
    if (dv.test) notes += callout("", "Testsystem", "Ausfälle und Fehler dieses Geräts stehen im Bericht nur als Hinweis und senken die Verfügbarkeit nicht." + (can("admin") ? " Unter „Bearbeiten“ änderst du das." : ""));
    // problems that live on other pages (system logs, backups) do not show below; the
    // dashboard links the device, so its page says where they are
    const srcDevs = [[dv, data.status], ...(data.attached || []).filter((a) => a && a.device && a.device.enabled !== false).map((a) => [a.device, a.status])];
    const elsewhere = srcDevs.flatMap(([d, s]) => (projectStatus(s || {}, d.rules, d.type).checks || [])
      .filter((c) => !ownCheck(d.type, c.key) && (c.state === "warn" || c.state === "crit") && !c.acked).map((c) => ({ ...c, dev: d.id })));
    for (const [sec, list] of groupBy(elsewhere, (c) => sectionHref(c.key))) {
      const label = SECTION_NAMES[sec] || "Weitere Checks";
      notes += callout(list.some((c) => c.state === "crit") ? "red" : "yellow", `${label}: ${plural(list.length, "Problem", "Probleme")}`,
        list.map((c) => `<a href="${checkPath(c.dev, c.key)}" data-go>${esc(c.name || c.key)}</a>${reasonText(c) ? ` <span class="pk-muted" data-pk-tip="${esc(reasonText(c))}">– ${esc(reasonText(c).length > 110 ? reasonText(c).slice(0, 108) + " …" : reasonText(c))}</span>` : ""}`).join("<br>"),
        sec ? `<a class="pk-btn pk-btn--plain pk-btn--small" href="${sec}" data-go>${icon(SECTION_ICONS[sec] || "list")} Zu ${esc(label)}</a>` : "");
    }
    // the same for the attached devices: they have no page of their own
    for (const { device: d } of att) {
      const what = `${srcName(d)} ${d.name}`;
      if (d.enabled === false) { notes += callout("yellow", `${what} ist deaktiviert`, "Seine Checks fehlen hier." + (can("admin") ? ` In den <a href="${setPath(id, d.id)}" data-go>Einstellungen</a> schaltest du es unter „Bearbeiten“ wieder ein.` : "")); continue; }
      if (!mt && d.maintenance && d.maintenance.until > nowSec()) notes += callout("", `${what}: Wartung bis ${fmtTime(d.maintenance.until, true)}`, (d.maintenance.note ? esc(d.maintenance.note) + " – " : "") + "Seine Alarme und Benachrichtigungen sind bis dahin stumm.", `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-maint-end="${esc(d.id)}">${icon("stop")} Wartung beenden</button>`);
      if (d.no_alerts && !dv.no_alerts) notes += callout("", `${what}: keine Alarme`, "Seine Zustände werden nur angezeigt.");
    }
    for (const w of [{ device: dv, status: st }, ...att]) if (w.device.type === "agent" && w.device.enabled !== false && !w.status.last_poll) notes += callout("", `Wartet auf den Agent${w.device === dv ? "" : " " + w.device.name}`, "Der Agent hat noch keinen Bericht geschickt. Läuft der Dienst <code>pk95agent</code> auf dem Server?");
    if (token === pageToken) drawTitle(dv.name);
    const html = pageHead(`${esc(dv.name)} ${statePill(s)}${att.length ? attTag(dv, att.map((a) => a.device.type)) : ""}`, sub,
      `${pollBtn(dv)}
       ${dv.type !== "agent" && dv.type !== "m365" ? `<button class="pk-btn pk-btn--plain" type="button" data-attach>${icon("link")} Anhängen</button>` : ""}
       <button class="pk-btn pk-btn--plain" type="button" data-maint>${icon("wrench")} Wartung</button>
       <button class="pk-btn pk-btn--plain mo-need-admin" type="button" data-edit>${icon("pencil")} Bearbeiten</button>
       <button class="pk-iconbtn pk-iconbtn--red mo-need-admin" type="button" data-del data-pk-tip="Löschen" aria-label="Gerät löschen">${icon("trash")}</button>`, ["/devices", "Geräte"]) + notes;
    keepView(head, () => { head.innerHTML = html; });
    bindPoll(head);
    qs("[data-maint]", head).onclick = () => maintenanceDialog(data.device, reload);
    qsa("[data-maint-end]", head).forEach((me) => me.onclick = () => run(me, async () => { await POST(`/api/devices/${enc(me.dataset.maintEnd || id)}/maintenance`, { until: 0, note: "" }); await reload(); }, "Wartung beendet."));
    qs("[data-edit]", head).onclick = (e) => run(e.currentTarget, async () => editDevice(id, reload));
    qs("[data-del]", head).onclick = () => deleteDevice({ ...data.device, attached: att.length }, async () => go("/devices"));
    const ab = qs("[data-attach]", head);
    if (ab) ab.onclick = () => attachDialog(data.device, view(), reload);
    qsa("[data-suggest]", head).forEach((b) => b.onclick = () => {
      const g = (data.suggest || [])[+b.dataset.suggest];
      if (g) run(b, async () => { await POST(`/api/devices/${enc(g.id)}/attach`, { agent_id: id, node: g.node || "" }); seriesCache.clear(); await reload(); }, `${dv.name} gehört jetzt zu ${g.name}.`);
    });
  };

  const drawTab = async () => {
    const my = ++seq;
    const alive = () => my === seq && token === pageToken;
    onResize = null;
    try {
      if (tab === "overview") drawOverview();
      else if (tab === "charts") await chartsTab(body, data.device, data.status || {}, alive, attachedViews());
      else if (tab === "alerts") { body.innerHTML = ""; await alertsBlock(body, `device=${enc(id)}&state=all`, { device: false, emptyTitle: "Noch keine Alarme", emptyText: "Hier erscheint, wann welcher Check auffällig war." }, alive); }
      else await settingsTab(alive);
    } catch (e) { if (alive()) body.innerHTML = callout("red", "Konnte nicht geladen werden", esc(e.message)); }
  };

  // settingsTab: with attached devices a switch chooses whose settings are shown; an attached one
  // also gets what the page head offers for the device itself.
  const settingsTab = async (alive) => {
    const att = attachedViews(), a = att.find((x) => x.device.id === setDev);
    if (!a && setDev !== id) { setDev = id; history.replaceState({}, "", setPath(id)); } // detached or deleted meanwhile
    if (!att.length) return deviceSettingsTab(body, data.device, alive, reload, view());
    const dv = a ? a.device : data.device, ag = dv.agent || {};
    const facts = a ? [dv.host ? `<span class="pk-mono">${esc(dv.host)}</span>` : "", ag.platform ? esc([ag.platform, ag.platform_version].filter(Boolean).join(" ")) : "", ag.version ? `Agent <span class="pk-mono">${esc(ag.version)}</span>` : "", dv.node ? `Knoten ${esc(dv.node)}` : "", a.status.last_poll ? `Kontakt ${esc(fmtAgo(a.status.last_poll))}` : "noch kein Kontakt"].filter(Boolean).join(" · ") : "";
    body.innerHTML = `<div class="mo-tools mo-tools--head"><div class="pk-segments" role="group" aria-label="Einstellungen für">${[data.device, ...att.map((x) => x.device)].map((d) => `<button type="button" data-set-dev="${esc(d.id)}" aria-pressed="${d.id === dv.id}">${esc(d.id === id ? `${d.name} (${srcLabel(d.type)})` : `${srcName(d)} ${d.name}`)}</button>`).join("")}</div>
      ${a ? `<span class="pk-muted pk-small">${facts}</span><div class="pk-actions">${pollBtn(dv)}
        <button class="pk-btn pk-btn--plain" type="button" data-src-edit>${icon("pencil")} Bearbeiten</button>
        <button class="pk-btn pk-btn--plain" type="button" data-src-detach>${icon("eject")} Lösen</button>
        <button class="pk-iconbtn pk-iconbtn--red" type="button" data-src-del data-pk-tip="Löschen" aria-label="${esc(dv.name)} löschen">${icon("trash")}</button></div>` : ""}</div><div class="pk-stack" data-set-body></div>`;
    qsa("[data-set-dev]", body).forEach((b) => b.onclick = async () => {
      setDev = b.dataset.setDev;
      history.replaceState({}, "", setPath(id, setDev));
      await drawTab();
      const n = qs(`[data-set-dev="${CSS.escape(setDev)}"]`, body);
      if (n) n.focus();
    });
    if (a) {
      bindPoll(body);
      const changed = async () => { await reload(); if (tab === "settings") await drawTab(); };
      qs("[data-src-edit]", body).onclick = (e) => run(e.currentTarget, async () => editDevice(dv.id, changed));
      qs("[data-src-del]", body).onclick = () => deleteDevice(dv, changed);
      const db = qs("[data-src-detach]", body);
      db.onclick = async () => {
        if (!(await confirmDialog({ title: `${dv.name} von ${data.device.name} lösen?`, text: `${dv.type === "agent" ? "Der Agent" : "Das Gerät"} ist danach wieder ein eigenes Gerät in der Liste. Werte, Einstellungen und Alarme bleiben erhalten.`, button: "Lösen", tone: "", ic: "eject" }))) return;
        run(db, async () => { await POST(`/api/devices/${enc(dv.id)}/detach`); seriesCache.clear(); await changed(); }, `${dv.name} ist wieder ein eigenes Gerät.`);
      };
    }
    await deviceSettingsTab(qs("[data-set-body]", body), dv, alive, reload, a ? a.status : view());
  };

  // drawOverview renders the checks and keeps focus, inner scroll positions and open panels.
  const drawOverview = () => {
    closeModeMenu(false);
    const ae = document.activeElement;
    const fk = wantFocus || (ae && body.contains(ae) ? ae.getAttribute("data-fk") : null);
    const cursor = ae && !wantFocus && ae.type === "search" ? [ae.selectionStart, ae.selectionEnd, ae.selectionDirection] : null;
    wantFocus = null;
    const scroll = Object.fromEntries(qsa("[data-keep-scroll]", body).map((x) => [x.dataset.keepScroll, x.scrollTop]));
    const open = Object.fromEntries(qsa("details[data-keep]", body).map((x) => [x.dataset.keep, x.open]));
    const st = fullView();
    const att = attachedViews();
    const list = ckViewMode() === "list", dv = { ...data.device, limits: limitsInEffect(data.device, set) };
    ckAlerts = new Map((data.alerts || []).filter((a) => !a.ended && !a.acked_by).map((a) => [alertUid(a, id), a]));
    body.innerHTML = list ? svcList(dv, st, data.alerts || []) : checksView(dv, st);
    ckAlerts = new Map(); // only for this render: other pages show modeBtn, too
    qsa("[data-keep-scroll]", body).forEach((x) => { if (scroll[x.dataset.keepScroll]) x.scrollTop = scroll[x.dataset.keepScroll]; });
    // panels keep the state the user gave them (open by default or closed by default)
    qsa("details[data-keep]", body).forEach((x) => { if (x.dataset.keep in open) x.open = open[x.dataset.keep]; });
    body.classList.toggle("mo-picking", !!(svcFilter.get(id) || {}).pick);
    if (list) { applySvFilter(body, svcFilter.get(id) || { q: "", bad: false }); syncSel(body, svcSel.get(id) || new Set()); }
    if (fk) {
      const n = qs(`[data-fk="${CSS.escape(fk)}"]`, body);
      if (n && !n.closest("[hidden]")) {
        n.focus({ preventScroll: true });
        if (n.type === "search") n.setSelectionRange(...(cursor || [n.value.length, n.value.length]));
      }
    }
    bindOverview(st);
    // sparklines: one request per device (and attached agent) and minute, never one per card
    loadSparks([id, ...att.map((a) => a.device.id)]).then((got) => { if (got && ovAlive()) fillSparks(body); }).catch(() => {});
  };
  const bindOverview = (st) => {
    const dv = data.device;
    bindAck(body, reload);
    // checks by uid (attached devices' checks are part of the list, see fullView)
    const byKey = new Map([...(st.checks || []), ...(st.hidden || [])].map((c) => [ckUid(c), c]));
    // per check
    qsa("[data-mode-key]", body).forEach((b) => b.onclick = () => {
      const { dev, key } = parseUid(b.dataset.modeKey, id), c = byKey.get(b.dataset.modeKey) || { name: key };
      const rules = rulesOf(dev), r = ruleFor(rules, key), nw = isNew(c);
      const hint = nw ? "Neu gefunden – noch nicht entschieden." : !r ? "" : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch die Regel <code>${esc(r.match)}</code>.`;
      modeMenu(b, { title: c.name || key, current: nw ? "" : ruleMode(rules, key), hint,
        onPick: (m) => saveRules(b, new Map([[dev, (rs) => setExactRule(rs, key, m)]]), nw ? () => acceptKeys([key], dev) : null) });
    });
    // per group (its checks may belong to this device and attached ones: each gets its own rules)
    qsa("[data-mode-group]", body).forEach((b) => b.onclick = () => {
      const g = b.dataset.modeGroup, per = groupKeys(st, g, id);
      const plans = [...per].map(([d, v]) => [d, groupPlan(v.keys, v.outside)]);
      const patterns = plans.flatMap(([, p]) => p.patterns), exact = plans.reduce((n, [, p]) => n + p.exact.length, 0);
      const modes = new Set([...per].flatMap(([d, v]) => v.keys.map((k) => ruleMode(rulesOf(d), k))));
      const hint = [patterns.length ? `${patterns.length === 1 ? "Regel" : "Regeln"} ${[...new Set(patterns)].map((p) => `<code>${esc(p)}</code>`).join(", ")}` : "",
        exact ? `${exact === 1 ? "eine Einzelregel" : `${exact} Einzelregeln`}` : ""].filter(Boolean).join(" und ") +
        ". Einzeln eingestellte Checks behalten ihre Einstellung." + (modes.size > 1 ? " Zurzeit gemischt." : "");
      modeMenu(b, { title: `Alle in dieser Gruppe: ${g}`, current: modes.size === 1 ? [...modes][0] : "", hint: hint.charAt(0).toUpperCase() + hint.slice(1),
        onPick: (m) => saveRules(b, new Map(plans.map(([d, p]) => [d, (rs) => applyGroupMode(rs, p, m)]))) });
    });
    // hidden checks
    qsa("[data-unhide]", body).forEach((b) => b.onclick = () => {
      const { dev, key } = parseUid(b.dataset.unhide, id);
      saveRules(b, new Map([[dev, (rs) => setExactRule(rs, key, "alert")]]));
    });
    qsa("[data-unhide-group]", body).forEach((b) => b.onclick = () => {
      const g = b.dataset.unhideGroup, per = groupKeys(st, g, id);
      const hk = new Set((st.hidden || []).map(ckUid));
      saveRules(b, new Map([...per].map(([d, { keys, outside }]) => [d, (rs) => {
        let out = applyGroupMode(rs, groupPlan(keys, outside), "alert");
        for (const k of keys) if (hk.has(ckUid({ key: k, dev: d === id ? "" : d })) && ruleMode(out, k) === "off") out = setExactRule(out, k, "alert"); // exact "off" rules of single checks
        return out;
      }])));
    });
    // list or cards
    qsa("[data-ckview]", body).forEach((b) => b.onclick = () => {
      if (b.getAttribute("aria-pressed") === "true") return;
      lsSet(viewKey(), b.dataset.ckview);
      wantFocus = b.dataset.fk;
      drawOverview();
    });
    // service list: filter, checkboxes and the actions for the checked checks
    const sel = svcSel.get(dv.id);
    if (sel && qs("[data-sec]", body)) {
      const f = svcFilter.get(dv.id) || { q: "", bad: false };
      svcFilter.set(dv.id, f);
      const refilter = () => { applySvFilter(body, f); syncSel(body, sel); };
      const q = qs("[data-svq]", body);
      if (q) q.oninput = () => { f.q = q.value; refilter(); };
      const pick = qs("[data-svpick]", body);
      if (pick) pick.onclick = () => {
        f.pick = !f.pick;
        body.classList.toggle("mo-picking", f.pick);
        pick.textContent = f.pick ? "Fertig" : "Auswählen";
        pick.setAttribute("aria-pressed", f.pick);
        if (!f.pick) { sel.clear(); syncSel(body, sel); }
      };
      qsa("[data-svb]", body).forEach((b) => b.onclick = () => {
        f.bad = !!b.dataset.svb;
        qsa("[data-svb]", body).forEach((x) => x.setAttribute("aria-pressed", x === b));
        refilter();
      });
      qsa("input[data-sel]", body).forEach((cb) => cb.onchange = () => { if (cb.checked) sel.add(cb.dataset.sel); else sel.delete(cb.dataset.sel); syncSel(body, sel); });
      const setRows = (rows, on) => rows.filter((tr) => !tr.hidden).forEach((tr) => { const b = qs("input[data-sel]", tr); if (b) { if (on) sel.add(b.dataset.sel); else sel.delete(b.dataset.sel); } });
      qsa("input[data-selg]", body).forEach((cb) => cb.onchange = () => { setRows(groupRowsOf(cb.closest("tr")), cb.checked); syncSel(body, sel); });
      qsa("input[data-sela]", body).forEach((cb) => cb.onchange = () => { setRows(qsa("tr[data-svc]", cb.closest("table")), cb.checked); syncSel(body, sel); });
      const ackB = qs("[data-bulk-ack]", body);
      if (ackB) ackB.onclick = () => {
        const ids = qsa("tr[data-ack-id]", body).filter((tr) => { const b = qs("input[data-sel]", tr); return b && sel.has(b.dataset.sel); }).map((tr) => tr.dataset.ackId);
        if (!ids.length) return;
        ackDialog(ids, "", async () => {
          wantFocus = "svq";
          sel.clear(); state.ovAt = 0;
          await reload();
          loadOverview().catch(() => {});
        });
      };
      const clear = qs("[data-bulk-clear]", body);
      if (clear) clear.onclick = () => { sel.clear(); syncSel(body, sel); const n = qs("[data-svq]", body); if (n) n.focus(); };
      // a mode for the checked checks: pattern rules where they cover a whole family ("snmp:if:*"),
      // exact rules for the rest, so every checked check gets the mode
      // (per device: the checked checks of an attached device get rules on that device)
      qsa("[data-bulk]", body).forEach((b) => b.onclick = () => {
        const mode = b.dataset.bulk, uids = [...sel];
        if (!uids.length) return;
        const all = byDevice([...byKey.keys()].filter((u) => parseUid(u, id).key !== REACH_KEY));
        const fns = new Map(), fresh = [];
        for (const [d, keys] of byDevice(uids)) {
          const outside = (all.get(d) || []).filter((k) => !keys.includes(k));
          const nw = keys.filter((k) => isNew(byKey.get(ckUid({ key: k, dev: d === id ? "" : d })) || {}));
          if (nw.length) fresh.push([d, nw]);
          fns.set(d, (rs) => {
            let out = applyGroupMode(rs, groupPlan(keys, outside), mode);
            for (const k of keys) if (ruleMode(out, k) !== mode) out = setExactRule(out, k, mode);
            return out;
          });
        }
        saveRules(b, fns, async () => { for (const [d, keys] of fresh) await acceptKeys(keys, d); sel.clear(); wantFocus = "svq"; }, `${uids.length} ${uids.length === 1 ? "Dienst" : "Dienste"}: ${RULE_MODE_SHORT[mode]}.`);
      });
      // discovery: accept all new checks, remove vanished ones (per device)
      const discoveryRun = (btn, field, uids, okText) => run(btn, async () => {
        for (const [d, keys] of byDevice(uids)) await POST(`/api/devices/${enc(d)}/discovery`, { [field]: keys });
        wantFocus = "svq"; await reload();
      }, okText);
      qsa("[data-accept-all]", body).forEach((b) => b.onclick = () => {
        const uids = (st.checks || []).filter(isNew).map(ckUid);
        discoveryRun(b, "accept", uids, `${uids.length} ${uids.length === 1 ? "Dienst wird" : "Dienste werden"} jetzt überwacht.`);
      });
      qsa("[data-remove]", body).forEach((b) => b.onclick = () => discoveryRun(b, "remove", [b.dataset.remove], "Aus der Inventur entfernt."));
      // a vanished disk is a removable medium: it stays, as "nicht angesteckt", without alarm
      qsa("[data-removable]", body).forEach((b) => b.onclick = () => run(b, async () => {
        const { dev, key } = parseUid(b.dataset.removable, id);
        wantFocus = "svq";
        await saveDevice((cur) => { cur.removable = setRemovable(cur.removable || [], key, "ok", false); }, dev);
        await reload();
      }, "Als Wechseldatenträger markiert – fehlt er, gibt es keinen Alarm."));
      qsa("[data-remove-all]", body).forEach((b) => b.onclick = () => {
        const uids = (st.vanished || []).map(ckUid);
        discoveryRun(b, "remove", uids, `${uids.length} ${uids.length === 1 ? "Dienst" : "Dienste"} aus der Inventur entfernt.`);
      });
    }
    // switch ports: filter and "Alarm bei Link-Ausfall"
    qsa("[data-pf]", body).forEach((b) => b.onclick = () => {
      const f = b.dataset.pf, sec = b.closest("[data-group]");
      portFilters.set(dv.id, f);
      qsa("[data-pf]", sec).forEach((x) => x.setAttribute("aria-pressed", x === b));
      let n = 0;
      qsa("tr[data-pst]", sec).forEach((tr) => { tr.hidden = !portShown(tr.dataset.pst, f); if (!tr.hidden) n++; });
      const none = qs("[data-port-none]", sec);
      if (none) none.hidden = n > 0;
    });
    bindRowLinks(body);
    qsa("[data-port-alarm]", body).forEach((cb) => cb.onchange = async () => {
      const name = cb.dataset.portAlarm, descr = cb.dataset.descr, dev = cb.dataset.dev, on = cb.checked;
      const same = (x) => lc(x) === lc(name) || (descr && lc(x) === lc(descr));
      const edit = (list) => { const out = (list || []).filter((x) => !same(x)); if (on) out.push(name); return out; };
      cb.disabled = true;
      try {
        let next = null;
        const r = await saveDevice((cur) => { cur.snmp = { ...(cur.snmp || {}) }; cur.snmp.interfaces = next = edit(cur.snmp.interfaces); }, dev);
        const own = devOf(dev);
        if (own) own.snmp = { ...(own.snmp || {}), interfaces: r && r.snmp && Array.isArray(r.snmp.interfaces) ? r.snmp.interfaces : next };
        const sec = cb.closest("[data-group]"), cnt = sec && qs("[data-port-count]", sec);
        if (cnt) cnt.textContent = portCount((fullView().checks || []).filter((c) => c.key.startsWith("snmp:if:") && (c.group || "Weitere") === (sec.dataset.group || "")), data.device);
        toast(`Link-Alarm für ${name} ${on ? "eingeschaltet" : "ausgeschaltet"} – gilt ab der nächsten Abfrage.`);
      } catch (e) { if (cb.isConnected) cb.checked = !on; toastErr(e); }
      finally { if (cb.isConnected) { cb.disabled = false; cb.focus(); } }
    });
  };
  const tabs = qsa("[data-tab]", el);
  const select = (b, focus) => {
    tab = b.dataset.tab;
    tabs.forEach((x) => { x.setAttribute("aria-selected", x === b); x.tabIndex = x === b ? 0 : -1; x.removeAttribute("aria-controls"); });
    b.setAttribute("aria-controls", "tabpanel");
    if (focus) b.focus();
    history.replaceState({}, "", location.pathname + (tab === "overview" ? "" : tab === "settings" && setDev !== id ? "#settings=" + enc(setDev) : "#" + tab));
    drawTab();
  };
  tabs.forEach((b, i) => {
    b.onclick = () => select(b);
    b.onkeydown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); select(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true); }
    };
  });
  drawHead();
  await drawTab();
  const show = (r) => {
    if (moved(r)) return;
    data = r; drawHead();
    // no redraw while a mode menu is open or a change is being saved
    if (tab === "overview" && !modeMenuOpen && !busy) drawTab();
  };
  if (token === pageToken) onPolled = (d, r) => { if (d === id) show(r); else if (devOf(d)) reload(); };
  every(30000, token, async () => {
    const r = await GET(`/api/devices/${enc(id)}`);
    if (token === pageToken) show(r);
  });
};

function localInput(ts) {
  const d = new Date(ts * 1000), p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ackWhen says how long an acknowledgement holds; ackSummary is the plain text of an
// acknowledged alert (titles); ackNoteHTML its note as a line.
const ackWhen = (a) => (a.ack_until ? `bis ${fmtTime(a.ack_until, true)}` : "bis es schlimmer wird");
const ackSummary = (a) => `Quittiert von ${a.acked_by} am ${fmtTime(a.acked_at, true)}, ${ackWhen(a)}${a.ack_note ? ` – Notiz: ${a.ack_note}` : ""}`;
const ackNoteHTML = (a) => (a && a.ack_note ? `<small class="mo-prewrap">Notiz: ${esc(a.ack_note)}</small>` : "");

// ackDialog acknowledges alerts: until they get worse or for a period, with an optional note.
// Getting worse (warning → critical) opens an alert again in any case.
function ackDialog(ids, label, done) {
  const many = ids.length > 1;
  formDialog({
    title: many ? `${ids.length} Alarme quittieren` : label ? `Quittieren: ${label}` : "Alarm quittieren", ic: "check", button: "Quittieren", cls: "",
    text: "Quittierte Alarme zählen als in Ordnung und erinnern nicht mehr. Wird es schlimmer (Warnung → Kritisch), ist der Alarm sofort wieder offen; nach Ablauf der Zeit ebenfalls, mit einer Benachrichtigung.",
    fields: [
      { name: "dur", type: "radio", label: "Wie lange?", value: "worse", options: [["worse", "Bis es schlimmer wird", "ohne Ablauf"], ["86400", "1 Tag"], ["604800", "1 Woche"], ["2592000", "30 Tage"], ["until", "Bis …"]] },
      { name: "until", label: "Bis", type: "datetime-local", value: localInput(nowSec() + 3 * 86400), wide: true },
      { name: "note", label: "Notiz", type: "textarea", rows: 2, placeholder: "z. B. Ersatzplatte ist bestellt, kommt Donnerstag", wide: true, hint: "Steht beim Alarm und im Ereignisprotokoll (höchstens 500 Zeichen)." },
    ],
    onMount: (dl) => {
      const show = () => { qs('[data-field="until"]', dl).hidden = formValues(qs("form", dl)).dur !== "until"; };
      qsa('[name="dur"]', dl).forEach((x) => x.onchange = show);
      show();
      qs('[name="dur"]:checked', dl).focus();
    },
    submit: async (v) => {
      let until = 0;
      if (v.dur === "until") {
        until = Math.floor(new Date(v.until).getTime() / 1000);
        if (!until || until <= nowSec()) throw Object.assign(new Error("Bitte einen Zeitpunkt in der Zukunft wählen."), { fields: { until: "Liegt in der Vergangenheit." } });
      } else if (v.dur !== "worse") until = nowSec() + Number(v.dur);
      const note = (v.note || "").trim();
      if (note.length > 500) throw Object.assign(new Error("Die Notiz ist zu lang."), { fields: { note: "Höchstens 500 Zeichen." } });
      for (const id of ids) await POST(`/api/alerts/${enc(id)}/ack`, { until, note });
      const what = many ? `${ids.length} Alarme quittiert` : "Alarm quittiert";
      toast(until ? `${what} bis ${fmtTime(until, true)}.` : `${what} – bis es schlimmer wird.`);
      await done();
    },
  });
}

function maintenanceDialog(dv, done) {
  const active = dv.maintenance && dv.maintenance.until > nowSec();
  const d = formDialog({
    title: `Wartung: ${dv.name}`, ic: "wrench", button: active ? "Wartung ändern" : "Wartung starten", cls: "",
    text: "Während der Wartung gibt es für dieses Gerät keine Alarme und Benachrichtigungen. Die Werte werden weiter aufgezeichnet." + (active ? ` Läuft zurzeit bis <b>${esc(fmtTime(dv.maintenance.until, true))}</b>.` : ""),
    fields: [
      { name: "dur", type: "radio", label: "Dauer", value: "3600", options: [["3600", "1 Stunde"], ["14400", "4 Stunden"], ["86400", "1 Tag"], ["until", "Bis …"]] },
      { name: "until", label: "Bis", type: "datetime-local", value: localInput(active ? dv.maintenance.until : nowSec() + 2 * 3600), wide: true },
      { name: "note", label: "Notiz", value: active ? dv.maintenance.note : "", placeholder: "z. B. Update auf Proxmox VE 9", wide: true },
    ],
    extraButtons: active ? `<button class="pk-btn pk-btn--plain" type="button" data-end>${icon("stop")} Wartung beenden</button>` : "",
    onMount: (dl) => {
      const show = () => { qs('[data-field="until"]', dl).hidden = formValues(qs("form", dl)).dur !== "until"; };
      qsa('[name="dur"]', dl).forEach((x) => x.onchange = show);
      show();
      qs('[name="dur"]:checked', dl).focus();
    },
    submit: async (v) => {
      let until;
      if (v.dur === "until") {
        until = Math.floor(new Date(v.until).getTime() / 1000);
        if (!until || until <= nowSec()) throw Object.assign(new Error("Bitte einen Zeitpunkt in der Zukunft wählen."), { fields: { until: "Liegt in der Vergangenheit." } });
      } else until = nowSec() + Number(v.dur || 3600);
      await POST(`/api/devices/${enc(dv.id)}/maintenance`, { until, note: (v.note || "").trim() });
      toast(`Wartung bis ${fmtTime(until, true)}.`);
      await done();
    },
  });
  const end = qs("[data-end]", d);
  if (end) end.onclick = () => run(end, async () => { await POST(`/api/devices/${enc(dv.id)}/maintenance`, { until: 0, note: "" }); d.close(); await done(); }, "Wartung beendet.");
}

// attachDialog adds an agent to a device: install a new one for it (one-liners with --device/--node)
// or attach an agent that is already registered and belongs to no device (POST /api/devices/{id}/attach).
function attachDialog(dv, st, done) {
  const nodes = (st.checks || []).filter((c) => c.key.startsWith("pve:node:")).map((c) => c.key.slice("pve:node:".length)).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  const withNode = dv.type === "proxmox" && nodes.length > 0;
  let free = null, cmdSeq = 0, devs = null;
  const d = formDialog({
    title: `An ${dv.name} anhängen`, ic: "link", button: "Zuordnen", cls: "wide",
    text: "Ein Agent oder ein anderes Gerät ergänzt die Daten dieses Geräts – z. B. ein Agent die Werte aus dem Betriebssystem oder die SNMP-Abfrage einer UniFi-Konsole deren API-Daten. Es behält eigene Checks, Schwellwerte und Alarme, steht in den Listen aber nur noch hier.",
    fields: [
      { name: "mode", type: "radio", value: "new", options: [["new", "Agent neu installieren", "Befehl auf dem Server ausführen – der Agent meldet sich direkt für dieses Gerät an."], ["existing", "Vorhandenen Agent zuordnen", "Ein schon angemeldeter Agent, der noch zu keinem Gerät gehört."],
        ["device", "Anderes Gerät anhängen", "Ein Gerät, das dasselbe auf anderem Weg überwacht – z. B. per SNMP."]] },
      ...(withNode ? [{ name: "node", label: "Knoten", type: "select", value: "", options: [["", "Automatisch"], ...nodes.map((n) => [n, n])], hint: "Auf welchem Proxmox-Knoten läuft der Agent? Automatisch: der Knoten mit dem Hostnamen des Servers." }] : []),
      { name: "agent_id", label: "Agent", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "device_id", label: "Gerät", type: "select", options: [["", "Lade …"]], wide: true, hint: "Nur Geräte, an denen selbst nichts hängt." },
    ],
    extra: `<div class="pk-stack" data-att-cmds aria-live="polite"></div>`,
    onMount: (dl) => {
      const form = qs("form", dl), sb = qs('button[type="submit"]', dl), cmds = qs("[data-att-cmds]", dl);
      const nodeSel = qs('[name="node"]', dl), agSel = qs('[name="agent_id"]', dl);
      const mode = () => formValues(form).mode || "new";
      const loadDevs = async () => {
        if (devs !== null) return;
        devs = [];
        try {
          const r = await GET("/api/devices");
          devs = (r.devices || []).filter((x) => x.id !== dv.id && x.type !== "agent" && x.type !== "m365" && x.type !== "veeam" && x.type !== "pbs" && !int(x.attached)).sort(byName); // backup servers are not attached
        } catch (e) { /* the list stays empty */ }
        const sel = qs('[name="device_id"]', dl);
        sel.innerHTML = devs.length ? [`<option value="">Bitte wählen …</option>`, ...devs.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(TYPE_LABELS[x.type] || x.type)}${x.host ? ` (${esc(x.host)})` : ""}</option>`)].join("")
          : `<option value="">Kein passendes Gerät</option>`;
        show();
      };
      const show = () => {
        const m = mode(), ex = m === "existing", dvm = m === "device";
        qs('[data-field="agent_id"]', dl).hidden = !ex;
        qs('[data-field="device_id"]', dl).hidden = !dvm;
        if (nodeSel) qs('[data-field="node"]', dl).hidden = dvm;
        cmds.hidden = ex || dvm;
        sb.textContent = ex || dvm ? "Zuordnen" : "Fertig";
        sb.disabled = (ex && free !== null && !free.length) || (dvm && devs !== null && !devs.length);
        if (dvm) loadDevs();
        if (nodeSel) {
          const opt0 = qs('option[value=""]', nodeSel);
          if (opt0) opt0.textContent = ex ? "Kein bestimmter Knoten" : "Automatisch";
          const nh = qs('[data-field="node"] .hint', dl);
          if (nh) nh.textContent = ex ? "Auf welchem Proxmox-Knoten läuft der Agent? Wird beim Auswählen des Agents nach seinem Hostnamen vorgeschlagen." : "Auf welchem Proxmox-Knoten läuft der Agent? Automatisch: der Knoten mit dem Hostnamen des Servers.";
        }
      };
      const drawAgents = () => {
        if (!free) return;
        agSel.innerHTML = free.length ? [`<option value="">Bitte wählen …</option>`, ...free.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.host && a.host !== a.name ? ` (${esc(a.host)})` : ""}${a.platform ? ` · ${esc(a.platform)}` : ""}</option>`)].join("")
          : `<option value="">Kein freier Agent</option>`;
        const f = qs('[data-field="agent_id"]', dl);
        let h = qs(".hint", f);
        if (!h) { h = document.createElement("span"); h.className = "hint"; f.insertBefore(h, qs(".err", f)); }
        h.textContent = free.length ? "Nur Agents, die noch zu keinem Gerät gehören." : "Alle angemeldeten Agents gehören schon zu einem Gerät. Installiere einen neuen oder löse einen Agent in den Einstellungen seines Geräts.";
        show();
      };
      // the one-liners depend on the node: GET /api/agents?device=<id>&node=<node>
      const loadCmds = async () => {
        const my = ++cmdSeq, node = nodeSel ? nodeSel.value : "";
        cmds.innerHTML = `<div class="pk-actions pk-muted pk-small"><span class="pk-spinner"></span> Lade die Befehle …</div>`;
        try {
          const r = await GET(`/api/agents?device=${enc(dv.id)}${node ? `&node=${enc(node)}` : ""}`);
          if (my !== cmdSeq || !dl.open) return;
          if (free === null) { free = (r.agents || []).filter((a) => !a.parent_id && a.id !== dv.id).sort(byName); drawAgents(); }
          cmds.innerHTML = `<h2 class="pk-panel__title">Linux <span class="pk-tag">bash</span></h2>${r.linux_cmd ? codeBlock(r.linux_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Linux.")}
            <h2 class="pk-panel__title">Windows <span class="pk-tag">PowerShell</span></h2>${r.windows_cmd ? codeBlock(r.windows_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Windows.")}
            <p class="pk-help">Als root bzw. in einer PowerShell „Als Administrator“ auf dem Server ausführen${node ? ` (Knoten <b>${esc(node)}</b>)` : ""}. Nach etwa einer Minute erscheint der Agent auf dieser Seite.</p>`;
        } catch (e) {
          if (my !== cmdSeq) return;
          cmds.innerHTML = callout("red", "Befehle konnten nicht geladen werden", esc(e.message));
          if (free === null) { free = []; drawAgents(); }
        }
      };
      qsa('[name="mode"]', dl).forEach((x) => x.onchange = () => { show(); if (mode() === "existing") agSel.focus(); });
      if (nodeSel) nodeSel.onchange = () => loadCmds();
      // preselect the node whose name equals the agent's short hostname
      agSel.onchange = () => {
        const a = (free || []).find((x) => x.id === agSel.value);
        if (!a || !nodeSel || nodeSel.value) return;
        const n = nodes.find((x) => lc(x) === shortHost(a.host) || lc(x) === shortHost(a.name));
        if (n) nodeSel.value = n;
      };
      show();
      loadCmds();
      qs('[name="mode"]:checked', dl).focus();
    },
    submit: async (v) => {
      if (v.mode === "device") {
        if (!v.device_id) throw Object.assign(new Error("Bitte ein Gerät auswählen."), { fields: { device_id: "Bitte ein Gerät auswählen." } });
        const x = (devs || []).find((y) => y.id === v.device_id);
        try { await POST(`/api/devices/${enc(dv.id)}/attach`, { agent_id: v.device_id, node: "" }); }
        catch (e) { if (e.fields && e.fields.agent_id) e.fields.device_id = e.fields.agent_id; throw e; }
        seriesCache.clear(); state.ovAt = 0;
        toast(`${x ? x.name : "Das Gerät"} gehört jetzt zu ${dv.name}.`);
        await done();
        return;
      }
      if (v.mode !== "existing") return; // "Fertig": the agent attaches itself when it registers
      if (!v.agent_id) throw Object.assign(new Error("Bitte einen Agent auswählen."), { fields: { agent_id: "Bitte einen Agent auswählen." } });
      const a = (free || []).find((x) => x.id === v.agent_id);
      await POST(`/api/devices/${enc(dv.id)}/attach`, { agent_id: v.agent_id, node: v.node || "" });
      seriesCache.clear();
      toast(`${a ? a.name : "Agent"} gehört jetzt zu ${dv.name}.`);
      await done();
    },
  });
  return d;
}

// ---------- check rules (alert / quiet / off), see model.Device.CheckMode ----------
const REACH_KEY = "reach";
const RULE_MODES = [
  ["alert", "Überwachen", "bell", "Zustand zählt, Alarm bei Problemen"],
  ["quiet", "Nur anzeigen – kein Alarm", "eye", "Werte werden aufgezeichnet, nie Warnung oder Alarm"],
  ["off", "Ausblenden", "eye-off", "Wird verworfen, keine Werte gespeichert"],
];
const RULE_MODE_SHORT = { alert: "Überwachen", quiet: "Nur anzeigen", off: "Ausblenden" };
const normMode = (m) => (m === "quiet" || m === "off" ? m : "alert");
const utf8Len = (s) => new TextEncoder().encode(String(s)).length; // Go's len() of a string
// globMatch mirrors model.GlobMatch: * matches any sequence (also ":" and "/").
function globMatch(pattern, s) {
  const parts = String(pattern).split("*");
  s = String(s);
  if (parts.length === 1) return pattern === s;
  if (!s.startsWith(parts[0])) return false;
  s = s.slice(parts[0].length);
  for (const p of parts.slice(1, -1)) {
    const i = s.indexOf(p);
    if (i < 0) return false;
    s = s.slice(i + p.length);
  }
  return s.endsWith(parts[parts.length - 1]);
}
// ruleFor returns the rule that decides a check key (exact > longest pattern, last on a tie) or null.
function ruleFor(rules, key) {
  if (key === REACH_KEY) return null;
  let win = null, best = -1;
  for (const r of rules || []) {
    const m = String(r.match || "");
    if (m === key) return r;
    if (m.includes("*") && utf8Len(m) >= best && globMatch(m, key)) { win = r; best = utf8Len(m); }
  }
  return win;
}
const ruleMode = (rules, key) => { const r = ruleFor(rules, key); return r ? normMode(r.mode) : "alert"; };
// setExactRule sets the mode of one check: the exact rule is dropped when the patterns give that mode anyway.
function setExactRule(rules, key, mode) {
  const rest = (rules || []).filter((r) => r.match !== key);
  return ruleMode(rest, key) === mode ? rest : [...rest, { match: key, mode }];
}
// ---------- removable media (USB disks), see model.Device.AbsentMode ----------
// absentMode: what it means when the medium of a check is not attached – "ok" (normal, no alarm),
// "warn", or "" (no removable medium: a missing check vanishes). detected: the device reports it
// as removable (a USB disk of an agent, a removable PBS datastore).
const absentMode = (list, key, detected) => { const r = ruleFor(list, key); return r ? (r.absent === "warn" ? "warn" : "ok") : detected ? "ok" : ""; };
// setRemovable sets it for one check; the exact entry is dropped when patterns or the detection give it anyway.
function setRemovable(list, key, mode, detected) {
  const rest = (list || []).filter((r) => r.match !== key);
  return !mode || absentMode(rest, key, detected) === mode ? rest : [...rest, { match: key, absent: mode }];
}
// ---------- updates to install: information or warning ----------
// Two thresholds make it: updates.pending and, where security updates are told apart, updates.security.
// Each warns from 1 or is switched off (disabled) for a mere information.
const UPD_PENDING = "updates.pending", UPD_SECURITY = "updates.security";
// pendingMode: "info", "warn" or "own" for any other threshold (e.g. warn from 5).
const pendingMode = (t) => !t || t.disabled ? "info" : t.warn === 1 && !isNum(t.crit) && !t.below && !(t.count > 1) ? "warn" : "own";
// updMode: "info" for all updates, "sec" when only security updates warn, "warn" for every update, or "own".
const updMode = (pending, security) => { const m = pendingMode(pending); return m === "info" && security && !security.disabled ? "sec" : m; };
const PENDING_WORD = { info: "Info", sec: "Info, Sicherheit warnt", warn: "Warnung", own: "Eigener Schwellwert" };
// setPending sets it for one metric in a list of thresholds; "" drops it (the next list decides).
function setPending(list, metric, mode) {
  const rest = (list || []).filter((t) => t.metric !== metric);
  return !mode ? rest : [...rest, mode === "warn" ? { metric, warn: 1 } : { metric, disabled: true }];
}
// setUpdMode sets both for one instance (":node" or ""). secBelow: the next lists warn about security updates
// already; hasSec: the check tells them apart. An own threshold for them (e.g. warn from 5) stays while they warn.
function setUpdMode(list, inst, mode, secBelow, hasSec) {
  const sec = UPD_SECURITY + inst, l = setPending(list, UPD_PENDING + inst, mode === "sec" ? "info" : mode);
  if (!hasSec) return l;
  if (mode === "info") return setPending(l, sec, "info");
  if (mode && l.some((t) => t.metric === sec && !t.disabled)) return l;
  return setPending(l, sec, mode === "sec" && !secBelow ? "warn" : "");
}
const pendingModes = (def, hasSec) => [
  ["", `Wie eingestellt (${PENDING_WORD[def]})`, "sparkles", "Wie bei „Updates“ für alle Geräte oder im Profil festgelegt"],
  ["info", "Nur Info", "info", hasSec ? "Kein Alarm, auch nicht bei Sicherheitsupdates" : "Offene Updates werden angezeigt, lösen aber keinen Alarm aus"],
  ...(hasSec ? [["sec", "Sicherheitsupdates als Warnung", "shield", "Alle anderen offenen Updates sind nur eine Info"]] : []),
  ["warn", "Warnung", "warn", "Schon ein offenes Update löst einen Alarm aus"],
];
const ABSENT_MODES = [
  ["", "Fest eingebaut", "disk", "Fehlt der Datenträger, meldet die Dienste-Inventur ihn als verschwunden"],
  ["ok", "Wechseldatenträger", "usb", "Nicht angesteckt ist normal: kein Alarm"],
  ["warn", "Wechseldatenträger – Fehlen melden", "bell", "Nicht angesteckt: Warnung, bis er wieder da ist"],
];
const ABSENT_SHORT = { "": "Fest eingebaut", ok: "Wechseldatenträger", warn: "Wechseldatenträger · Fehlen melden" };
// removableCheck: checks that can be a removable medium – disks of agents and what a device reports as removable.
const removableCheck = (dv, key, c) => !!(c && c.removable) || (dv.type === "agent" && key.startsWith("disk:"));
// guestLabel names the kind of a guest check (model.GuestCheck) in reports.
const guestLabel = (key) => key.startsWith("pve:ct:") ? "Container (LXC)" : key.startsWith("docker:ct:") ? "Container" : key.startsWith("unifi:dev:") ? "UniFi-Gerät" : "VM";
// ---------- business impact, see model.Device.Critical ----------
// impactMode: "high" or "low" from a rule (exact or pattern), "" = the default by the kind of check.
const impactMode = (list, key) => { const r = ruleFor(list, key); return r ? (r.impact === "low" ? "low" : "high") : ""; };
// setImpact sets it for one check; "" drops the exact entry (patterns or the default decide).
function setImpact(list, key, mode) {
  const rest = (list || []).filter((r) => r.match !== key);
  return !mode ? rest : [...rest, { match: key, impact: mode }];
}
const IMPACT_SUB = {
  high: "Fällt er aus, kann man nicht normal arbeiten: zählt im Bericht als Beeinträchtigung (eine VM: als Ausfall) und senkt die Verfügbarkeit",
  low: "Beeinflusst den Arbeitsalltag nicht, z. B. eine Test-VM oder ein Testdienst: im Bericht nur ein Hinweis",
};
const impactModes = (def) => [
  ["", `Vorgabe (${def ? "betriebskritisch" : "nicht betriebskritisch"})`, "sparkles", "Nach Art des Checks: Erreichbarkeit, Dienste, Datenbankserver, VMs, Container, Verbindungen, Internet und VPN sind betriebskritisch"],
  ["high", "Betriebskritisch", "warn", IMPACT_SUB.high],
  ["low", "Testsystem / nicht betriebskritisch", "info", IMPACT_SUB.low],
];

// groupPlan derives rules for all checks of a group: one pattern per key family ("snmp:if:*"),
// as short as possible without matching keys outside the group; keys without a family get exact rules.
function groupPlan(keys, outside) {
  const patterns = [], exact = [];
  const rec = (list, k) => {
    const parts = new Map();
    for (const key of list) {
      const seg = key.split(":");
      if (seg.length <= k) { exact.push(key); continue; }
      const pre = seg.slice(0, k).join(":") + ":";
      if (!parts.has(pre)) parts.set(pre, []);
      parts.get(pre).push(key);
    }
    for (const [pre, part] of parts) {
      const p = pre + "*";
      if (!outside.some((o) => globMatch(p, o))) patterns.push(p);
      else rec(part, k + 1);
    }
  };
  rec([...new Set(keys)].filter((k) => k !== REACH_KEY), 1);
  return { keys: [...new Set(keys)].filter((k) => k !== REACH_KEY), patterns, exact };
}
// applyGroupMode sets the mode of a group: pattern rules (exact rules of single checks keep winning).
function applyGroupMode(rules, plan, mode) {
  let out = [...(rules || [])];
  for (const p of plan.patterns) {
    out = out.filter((r) => r.match !== p);
    const covered = plan.keys.filter((k) => globMatch(p, k) && !out.some((r) => r.match === k));
    if (!covered.every((k) => ruleMode(out, k) === mode)) out.push({ match: p, mode });
  }
  for (const k of plan.exact) out = setExactRule(out, k, mode);
  return out;
}
// projectStatus applies the device's current rules to a status computed with older ones (the
// server applies new rules with the next poll or report), so a change shows at once.
// separateCheck: updates, system log rules and backups have their own pages (model.SeparateCheck).
const backupCheck = (k) => k === "pve:backup" || String(k).startsWith("pve:bak:") || String(k).startsWith("veeam:") || String(k).startsWith("pbs:");
const updateCheck = (k) => k === "updates" || String(k).startsWith("pve:updates:");
const separateCheck = (k) => updateCheck(k) || k === "eventlog" || String(k).startsWith("ev:") || backupCheck(k);
// ownCheck: whether a check belongs to a device of type typ (shown on its page, counted, colouring
// it) – separate checks do not, except updates and the backups of a backup server, which are all it
// has (model.OwnCheck).
const ownCheck = (typ, k) => !separateCheck(k) || updateCheck(k) || (BAK_SERVER_TYPES.includes(typ) && backupCheck(k));
// deviceView drops the checks of other pages from a (projected) status for the device page.
const deviceView = (st, typ) => ({ ...st, checks: (st.checks || []).filter((c) => ownCheck(typ, c.key)), hidden: (st.hidden || []).filter((h) => ownCheck(typ, h.key)) });

function projectStatus(st, rules, typ) {
  if (!st) return {};
  const out = { ...st, checks: [], hidden: (st.hidden || []).map((h) => ({ ...h })) };
  const hk = new Set(out.hidden.map((h) => h.key));
  let changed = false;
  for (const c of st.checks || []) {
    if (isNew(c) && !ruleFor(rules, c.key)) { out.checks.push(c); continue; } // a rule decides a new check
    const m = ruleMode(rules, c.key);
    if (m === "off") {
      changed = true;
      if (!hk.has(c.key)) { out.hidden.push({ key: c.key, name: c.name, group: c.group }); hk.add(c.key); }
    } else if (m === "quiet" && c.mode !== "quiet") {
      changed = true;
      const v = c.muted || c.state, bad = v === "warn" || v === "crit";
      out.checks.push({ ...c, mode: "quiet", muted: bad ? v : "", state: bad ? "ok" : v, pending: 0 });
    } else if (m === "alert" && isQuiet(c)) {
      changed = true;
      out.checks.push({ ...c, mode: "", state: c.muted || c.state, muted: "" });
    } else out.checks.push(c);
  }
  for (const h of out.hidden) h.pending = ruleMode(rules, h.key) !== "off"; // shown again with the next poll
  if (changed) {
    const known = out.checks.filter((c) => c.state !== "unknown" && ownCheck(typ, c.key)).map((c) => (c.acked || c.state === "info" ? { ...c, state: "ok" } : c));
    out.state = known.length ? known.reduce((a, c) => (RANK[c.state] > RANK[a] ? c.state : a), "ok") : out.checks.length ? "unknown" : st.state;
  }
  return out;
}

// ---------- mode menu (popover with role=menu) ----------
let modeMenuOpen = null;
function closeModeMenu(focus = true) {
  const m = modeMenuOpen;
  if (!m) return;
  modeMenuOpen = null;
  m.el.remove();
  document.removeEventListener("pointerdown", m.outside, true);
  window.removeEventListener("scroll", m.place, true);
  window.removeEventListener("resize", m.close);
  m.btn.setAttribute("aria-expanded", "false");
  if (focus && m.btn.isConnected) m.btn.focus();
}
// modeMenu opens the Überwachen / Nur anzeigen / Ausblenden menu (or other options: [value, label,
// icon, description]) at btn; onPick(value) runs after it closed.
function modeMenu(btn, { title, current, hint = "", onPick, options = RULE_MODES }) {
  const again = modeMenuOpen && modeMenuOpen.btn === btn;
  closeModeMenu(false);
  if (again) return;
  const el = document.createElement("div");
  const hid = "mm-hint-" + rid();
  el.className = "pk-menu__box mo-menu";
  el.setAttribute("role", "menu");
  el.setAttribute("aria-label", title);
  if (hint) el.setAttribute("aria-describedby", hid);
  el.innerHTML = `<p aria-hidden="true"><b>${esc(title)}</b></p>
    ${options.map(([m, l, ic, sub]) => `<button type="button" role="menuitemradio" tabindex="-1" aria-checked="${m === current}" data-m="${esc(m)}">${icon(ic)}<span><b>${esc(l)}</b><small>${esc(sub)}</small></span>${m === current ? icon("check") : ""}</button>`).join("")}
    ${hint ? `<p id="${hid}">${hint}</p>` : ""}`;
  (btn.closest("dialog[open]") || document.body).appendChild(el);
  const items = qsa('[role="menuitemradio"]', el);
  const place = () => {
    if (!btn.isConnected) { closeModeMenu(false); return; }
    const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
    const left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    const top = r.bottom + 4 + h > vh - 8 && r.top - 4 - h >= 8 ? r.top - 4 - h : Math.min(r.bottom + 4, Math.max(8, vh - h - 8));
    el.style.left = left + "px"; el.style.top = top + "px";
  };
  const outside = (e) => { if (!el.contains(e.target) && !btn.contains(e.target)) closeModeMenu(false); };
  modeMenuOpen = { el, btn, place, outside, close: () => closeModeMenu(false) };
  btn.setAttribute("aria-expanded", "true");
  place();
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", modeMenuOpen.close);
  el.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement);
    const to = (n) => { e.preventDefault(); items[(n + items.length) % items.length].focus(); };
    if (e.key === "ArrowDown") to(i + 1);
    else if (e.key === "ArrowUp") to(i < 0 ? items.length - 1 : i - 1);
    else if (e.key === "Home") to(0);
    else if (e.key === "End") to(items.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); closeModeMenu(true); }
  });
  items.forEach((b) => b.onclick = () => { const m = b.dataset.m; closeModeMenu(true); if (m !== current) onPick(m); });
  (items.find((b) => b.dataset.m === current) || items[0]).focus();
}

// ---------- thresholds editor (device settings and global settings) ----------
function splitMetric(s) { const i = String(s || "").indexOf(":"); return i < 0 ? [s || "", ""] : [s.slice(0, i), s.slice(i + 1)]; }
function thrText(t) {
  if (!t) return "";
  const [n] = splitMetric(t.metric), u = metricUnitOf(n), op = t.below ? "≤" : "≥";
  const parts = [];
  if (t.disabled) return "aus";
  if (isNum(t.warn)) parts.push(`Warnung ${op} ${fmtVal(t.warn, u)}`);
  if (isNum(t.crit)) parts.push(`Kritisch ${op} ${fmtVal(t.crit, u)}`);
  if (t.count > 1) parts.push(`nach ${t.count} Werten`);
  return parts.join(" · ") || "keine Grenze";
}
// limitsInEffect lists the thresholds that apply to a device, for limitsOf: a metric of a level hides
// it and its instances in the levels below (same order as effThreshold).
function limitsInEffect(dev, set) {
  const out = [], hidden = new Set();
  for (const list of [dev.thresholds, (profileOf(set, dev) || {}).thresholds, set && set.thresholds, set && belowGlobal(set)]) {
    const level = (list || []).filter((t) => !hidden.has(t.metric) && !hidden.has(splitMetric(t.metric)[0]));
    out.push(...level);
    level.forEach((t) => hidden.add(t.metric));
  }
  return out;
}
// belowGlobal are the thresholds that apply where none is set here: those of the Zentrale, then the defaults.
const belowGlobal = (set) => [...(set.central_thresholds || []), ...(set.defaults || [])];
function findThr(list, metric) {
  const [n] = splitMetric(metric);
  return (list || []).find((t) => t.metric === metric) || (list || []).find((t) => t.metric === n) || null;
}

// thresholdEditor: rows {metric (name[:instance]), warn, crit, below, count, disabled}; effective(metric) returns the fallback.
// It lists the thresholds; adding or changing one opens a dialog with the form and a preview chart
// of the metric's history (of all devices, of device or of the devices of profile) with the limits
// drawn in, see thrPreview. With save(list) (returns the stored list) every change is stored at
// once; without, read() returns the list for the form around it.
function thresholdEditor(box, rows, effective, fallbackText, { device = "", profile = "", empty = "Keine eigenen Schwellwerte – es gelten die Standardwerte.", save = null } = {}) {
  let list = (rows || []).map((t) => ({ ...t }));
  const prev = { range: "7d", cache: new Map(), device, profile };
  const names = Object.keys(METRIC_LABELS);
  const row = (t, i) => {
    const [n, inst] = splitMetric(t.metric);
    const opts = (names.includes(n) || !n ? names : [n, ...names]).map((k) => `<option value="${esc(k)}" ${k === n ? "selected" : ""}>${esc(metricLabel(k))}</option>`).join("");
    const eff = effective(t.metric || n);
    const unit = metricUnitOf(n);
    const numF = (k, label, v) => `<div class="pk-field" data-field="thresholds.${i}.${k}"><label class="pk-label" for="th-${i}-${k}">${label}${unit ? ` (${esc(unit)})` : ""}</label><input class="pk-input" type="number" step="any" id="th-${i}-${k}" data-k="${k}" value="${isNum(v) ? esc(v) : ""}" placeholder="${eff && isNum(eff[k]) ? esc(eff[k]) : "—"}"><span class="pk-error" hidden></span></div>`;
    return `<div class="mo-row" data-th-row data-i="${i}"><div class="mo-row__fields">
        <div class="pk-field pk-form__wide" data-field="thresholds.${i}.metric"><label class="pk-label" for="th-${i}-name">Messwert</label><select class="pk-input" id="th-${i}-name" data-k="name">${opts}</select><span class="pk-error" hidden></span></div>
        <div class="pk-field" data-field="thresholds.${i}.instance"><label class="pk-label" for="th-${i}-inst">Instanz</label><input type="text" id="th-${i}-inst" data-k="inst" class="pk-input pk-mono" value="${esc(inst)}" placeholder="alle" autocomplete="off" spellcheck="false"><span class="pk-error" hidden></span></div>
        ${numF("warn", "Warnung", t.warn)}${numF("crit", "Kritisch", t.crit)}
        <div class="pk-field" data-field="thresholds.${i}.count"><label class="pk-label" for="th-${i}-count">Anzahl</label><input class="pk-input" type="number" min="1" id="th-${i}-count" data-k="count" value="${t.count > 1 ? esc(t.count) : ""}" placeholder="${eff && eff.count > 1 ? esc(eff.count) : "1"}"><span class="pk-error" hidden></span></div>
        <div class="pk-field pk-form__wide mo-checks" data-field="thresholds.${i}.below"><label class="pk-check"><input type="checkbox" data-k="below" ${t.below ? "checked" : ""}><span>unterhalb</span></label><label class="pk-check"><input type="checkbox" data-k="disabled" ${t.disabled ? "checked" : ""}><span>deaktiviert</span></label><span class="pk-error" hidden></span></div>
      </div>
      <div class="pk-small pk-muted">${eff ? `${esc(fallbackText)}: ${esc(thrText(eff))}` : "Ohne Standardwert – nur diese Grenze gilt."}</div>
      <div class="pk-stack" data-prev></div></div>`;
  };
  // readRow reads the form of a threshold (the row in the dialog)
  const readRow = (el) => {
    const g = (k) => { const x = qs(`[data-k="${k}"]`, el); return x.type === "checkbox" ? x.checked : x.value.trim(); };
    const num = (k) => { const v = g(k).replace(",", "."); return v === "" || !isFinite(v) ? undefined : Number(v); };
    const inst = g("inst");
    const t = { metric: g("name") + (inst ? ":" + inst : "") };
    const w = num("warn"), c = num("crit"), cnt = num("count");
    if (w !== undefined) t.warn = w;
    if (c !== undefined) t.crit = c;
    if (g("below")) t.below = true;
    if (cnt > 1) t.count = Math.round(cnt);
    if (g("disabled")) t.disabled = true;
    return t;
  };
  const copy = (l) => (l || []).map((t) => ({ ...t }));
  const limit = (t, k) => {
    if (t.disabled || !isNum(t[k])) return DASH;
    return `${t.below ? "≤" : "≥"} ${esc(fmtVal(t[k], metricUnitOf(splitMetric(t.metric)[0])))}`;
  };
  // draw shows the thresholds as a list; adding and changing one happens in a dialog
  const draw = () => {
    box.innerHTML = (list.length ? tableOf("thresholds", ["Messwert", "Gilt für", "#Warnung", "#Kritisch", "Anzahl@800"], list.map((t, i) => {
      const [n, inst] = splitMetric(t.metric), label = metricLabel(n), num = (k) => (!t.disabled && isNum(t[k]) ? t[k] : "");
      return `<tr${t.disabled ? ' class="pk-table__off"' : ""}><td><b>${esc(label)}</b>${t.disabled ? ` ${pill("Aus")}` : ""}<small class="pk-mono">${esc(n)}</small>${t.below && !t.disabled ? `<small>schlecht, wenn der Wert kleiner ist</small>` : ""}</td>
        ${td("Gilt für", inst ? `<span class="pk-mono">${esc(inst)}</span>` : `<span class="pk-muted">alle</span>`)}
        ${td("Warnung", limit(t, "warn"), "pk-table__num", num("warn"))}${td("Kritisch", limit(t, "crit"), "pk-table__num", num("crit"))}
        ${td("Anzahl", t.count > 1 && !t.disabled ? `${esc(t.count)} Werte` : DASH, "pk-col-800", t.count || 1)}
        <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-th-edit="${i}" data-pk-tip="Bearbeiten" aria-label="${esc(label)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-th-del="${i}" data-pk-tip="Entfernen" aria-label="${esc(label)} entfernen">${icon("trash")}</button></td></tr>`;
    })) : `<div class="pk-muted pk-small">${esc(empty)}</div>`) +
      `<div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-th-add>${icon("plus")} Schwellwert hinzufügen</button>${save ? "" : `<span class="pk-muted pk-small">Wird mit „Speichern“ übernommen.</span>`}</div>`;
    qs("[data-th-add]", box).onclick = () => dialog(null);
    qsa("[data-th-edit]", box).forEach((b) => b.onclick = () => dialog(+b.dataset.thEdit));
    qsa("[data-th-del]", box).forEach((b) => b.onclick = async () => {
      const i = +b.dataset.thDel, t = list[i], next = list.filter((_, j) => j !== i);
      if (!save) { list = next; draw(); markDirty(box); return; }
      const eff = effective(t.metric);
      if (!(await confirmDialog({ title: `Schwellwert „${metricLabel(splitMetric(t.metric)[0])}“ entfernen?`, button: "Entfernen",
        text: eff ? `Danach gilt: ${esc(thrText(eff))} (${esc(fallbackText === "Standard" ? "Standard" : "nächste Stufe")}).` : "Danach gilt für diesen Messwert keine Grenze." }))) return;
      await run(b, async () => { list = copy(await save(next)); draw(); }, "Schwellwert entfernt.");
    });
  };
  // dialog adds a threshold (i == null) or changes threshold i: the form with the preview chart
  const dialog = (i) => {
    const add = i == null, idx = add ? list.length : i;
    let t;
    if (add) {
      const used = new Set(list.map((x) => x.metric));
      const n = ["disk.usage", "cpu.usage", "mem.usage", "ping.rtt"].find((x) => !used.has(x)) || "disk.usage";
      const eff = effective(n);
      t = { metric: n, below: eff ? !!eff.below : false };
    } else t = { ...list[i] };
    const button = add ? "Hinzufügen" : "Übernehmen";
    const d = openDialog(`<form method="dialog" novalidate>` + dialogHTML({ title: add ? "Schwellwert hinzufügen" : "Schwellwert bearbeiten",
      body: `${formError()}<p class="pk-muted">Leere Felder übernehmen den Wert der nächsten Stufe. „Unterhalb“: schlecht, wenn der Wert kleiner ist. „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p><div data-th-form></div>`,
      foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn" type="submit">${button}</button>` }) + `</form>`, "pk-dialog--wide");
    const form = qs("form", d), slot = qs("[data-th-form]", d);
    const mount = (focus) => {
      slot.innerHTML = row(t, idx);
      const el = qs("[data-th-row]", slot), sel = qs('[data-k="name"]', el);
      sel.onchange = () => {
        t = readRow(el);
        const eff = effective(t.metric);
        if (eff) { if (eff.below) t.below = true; else delete t.below; }
        mount(true);
      };
      thrPreview(el, prev);
      if (focus) setTimeout(() => { const b = qs(".pk-combo__button", el); if (b) b.focus(); });
    };
    mount(true);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const nt = readRow(qs("[data-th-row]", slot)), next = copy(list);
      if (add) next.push(nt); else next[i] = nt;
      showErrors(d, null);
      if (next.some((x, j) => j !== idx && x.metric === nt.metric)) {
        showErrors(d, Object.assign(new Error("Diesen Schwellwert gibt es schon."), { fields: { [`thresholds.${idx}.metric`]: "Für diesen Messwert und diese Instanz gibt es schon einen Schwellwert – bearbeite ihn in der Liste." } }));
        return;
      }
      if (!save) { list = next; draw(); markDirty(box); saved(form); d.close(); return; }
      const btn = qs('button[type="submit"]', d);
      btn.disabled = true;
      btn.innerHTML = `<span class="pk-spinner"></span> ${button}`;
      try {
        list = copy(await save(next));
        draw();
        saved(form);
        d.close();
        toast(add ? "Schwellwert hinzugefügt." : "Schwellwert gespeichert.");
      } catch (err) { showErrors(d, err); } finally { btn.disabled = false; btn.textContent = button; }
    };
  };
  draw();
  return { read() { return copy(list).filter((t) => t.metric); }, set(r) { list = copy(r); draw(); } };
}

// ---------- threshold preview (chart under a threshold row) ----------
const PREV_RANGES = [["24h", "24 Std.", "24 Stunden"], ["7d", "7 Tage", "7 Tagen"], ["30d", "30 Tage", "30 Tagen"]];
// rowLimits reads the limits of a threshold row as they would apply: the typed values (an empty
// field is no limit); with both empty the fallback of the placeholders, marked as such.
function rowLimits(el) {
  const g = (k) => qs(`[data-k="${k}"]`, el);
  const num = (v) => { v = String(v || "").trim().replace(",", "."); return v !== "" && isFinite(v) ? Number(v) : undefined; };
  const n = g("name").value, inst = g("inst").value.trim();
  const t = { n, metric: n + (inst ? ":" + inst : ""), warn: num(g("warn").value), crit: num(g("crit").value), below: g("below").checked, disabled: g("disabled").checked, fallback: false };
  if (!isNum(t.warn) && !isNum(t.crit)) { t.warn = num(g("warn").placeholder); t.crit = num(g("crit").placeholder); t.fallback = isNum(t.warn) || isNum(t.crit); }
  return t;
}
// worstState: the worst state the points of a series reach under the limits (the minimum or
// maximum of each bucket, so short peaks count) – "crit", "warn" or "".
function worstState(points, t) {
  let st = "";
  for (const p of points) {
    const v = t.below ? (isNum(p[2]) ? p[2] : p[1]) : (isNum(p[3]) ? p[3] : p[1]);
    if (!isNum(v)) continue;
    const bad = (l) => isNum(l) && (t.below ? v <= l : v >= l);
    if (bad(t.crit)) return "crit";
    if (bad(t.warn)) st = "warn";
  }
  return st;
}
// thrPreview fills [data-prev] of a threshold row and keeps it current while the row is edited:
// limits redraw at once, metric, instance, "unterhalb" and the range load the history again.
// p: {range, cache, device, profile} shared by the rows of one editor.
function thrPreview(el, p) {
  const box = qs("[data-prev]", el);
  let data = null, key = "", timer = 0;
  const load = async () => {
    const t = rowLimits(el);
    if (!t.n) { box.innerHTML = ""; return; }
    const q = new URLSearchParams({ metric: t.metric, range: p.range });
    if (t.below) q.set("below", "1");
    if (p.device) q.set("device", p.device);
    if (p.profile) q.set("profile", p.profile);
    key = q.toString();
    const k = key;
    if (!p.cache.has(k)) p.cache.set(k, GET("/api/thresholds/preview?" + k).catch((e) => { p.cache.delete(k); throw e; }));
    if (!data) box.innerHTML = `<div class="pk-muted pk-small">Verlauf wird geladen …</div>`;
    try {
      const d = await p.cache.get(k);
      if (k !== key || !el.isConnected) return;
      data = d;
      render();
    } catch (e) {
      if (k === key && el.isConnected) box.innerHTML = `<div class="pk-muted pk-small">Verlauf nicht verfügbar: ${esc(e.message || e)}</div>`;
    }
  };
  const render = () => {
    const t = rowLimits(el), d = data;
    if (!d) return;
    const unit = metricUnitOf(t.n) || (d.series[0] && d.series[0].unit) || "";
    const seg = `<div class="pk-segments" role="group" aria-label="Zeitraum der Vorschau">${PREV_RANGES.map(([k, l]) => `<button type="button" data-prev-range="${k}" aria-pressed="${k === p.range}">${l}</button>`).join("")}</div>`;
    const many = d.total > d.series.length;
    const scope = p.device ? "dieses Geräts" : p.profile ? "der Geräte im Profil" : "aller Geräte";
    const sub = !d.series.length ? "" : many ? `die ${d.series.length} ${t.below ? "niedrigsten" : "höchsten"} von ${d.total} Messreihen ${scope}` : d.series.length > 1 ? `${d.series.length} Messreihen ${scope}` : "";
    let html = `<div class="mo-tools mo-tools--head"><div><b>Vorschau</b>${sub ? ` <span class="pk-muted pk-small">${esc(sub)}</span>` : ""}</div>${seg}</div>`;
    if (!d.series.length) {
      box.innerHTML = html + `<div class="pk-muted pk-small">${d.total ? "Im gewählten Zeitraum gibt es keine Messwerte." : `Für diesen Messwert gibt es noch keine Messdaten${p.device ? " auf diesem Gerät" : p.profile ? " von Geräten dieses Profils" : ""}.`}</div>`;
    } else {
      const lim = t.disabled ? {} : t;
      const list = d.series.map((s) => ({ ...s, label: p.device ? s.instance || metricLabel(t.n) : s.device + (s.instance ? " · " + s.instance : ""), st: t.disabled ? "" : worstState(s.points, t) }));
      const crit = list.filter((s) => s.st === "crit"), warn = list.filter((s) => s.st === "warn");
      const names = (a) => a.slice(0, 3).map((s) => s.label).join(", ") + (a.length > 3 ? ` und ${a.length - 3} weitere` : "");
      const range = (PREV_RANGES.find(([k]) => k === p.range) || [, , ""])[2];
      let sum;
      if (t.disabled) sum = "Deaktiviert – für diesen Messwert gilt keine Grenze.";
      else if (!isNum(t.warn) && !isNum(t.crit)) sum = "Keine Grenze eingetragen.";
      else if (!crit.length && !warn.length) sum = `In den letzten ${range} hätte ${list.length > 1 ? "keine dieser Messreihen eine" : "der Wert keine"} Grenze erreicht.`;
      else sum = `In den letzten ${range} erreicht – ${[crit.length ? `<b class="mo-red">Kritisch:</b> ${esc(names(crit))}` : "", warn.length ? `<b class="mo-yellow">Warnung:</b> ${esc(names(warn))}` : ""].filter(Boolean).join("; ")}`;
      const notes = [];
      if (t.fallback && !t.disabled) notes.push(`Noch keine eigene Grenze – eingezeichnet ist: ${fallbackLabel(el)}.`);
      const cut = () => { const c = qs("[data-prev-chart]", box).dataset.cut; if (c) qs("[data-cut-note]", box).textContent = `Werte über ${fmtVal(Number(c), unit)} sind abgeschnitten.`; };
      const cnt = Number(qs('[data-k="count"]', el).value || qs('[data-k="count"]', el).placeholder || 1);
      if (cnt > 1 && (crit.length || warn.length) && !t.disabled) notes.push(`Ein Alarm kommt erst nach ${cnt} Werten in Folge – kurze Spitzen lösen keinen aus.`);
      html += `${legendHTML(list.map((s, i) => ({ cls: chartCls(list, i), html: `${esc(s.label)}${s.st ? ` <b class="${s.st === "crit" ? "mo-red" : "mo-yellow"}">${s.st === "crit" ? "kritisch" : "Warnung"}</b>` : ""}` })))}
        <div class="mo-chartbox" data-prev-chart tabindex="0" aria-label="Verlauf ${esc(metricLabel(t.n))} mit Grenzen"></div>
        <div class="pk-small">${sum}</div>${notes.map((n) => `<div class="pk-muted pk-small">${esc(n)}</div>`).join("")}<div class="pk-muted pk-small" data-cut-note></div>`;
      box.innerHTML = html;
      drawChart(qs("[data-prev-chart]", box), list, unit, d.from, d.to, d.step, null, null, { warn: lim.warn, crit: lim.crit, below: t.below, h: 170 });
      cut();
    }
    qsa("[data-prev-range]", box).forEach((b) => b.onclick = () => { p.range = b.dataset.prevRange; load(); });
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(load, 400); };
  qsa('[data-k="warn"], [data-k="crit"], [data-k="count"], [data-k="disabled"]', el).forEach((x) => x.addEventListener("input", render));
  qs('[data-k="below"]', el).addEventListener("change", load);
  qs('[data-k="inst"]', el).addEventListener("input", later);
  load();
}
// fallbackLabel: the fallback limits shown in the placeholders of a row, as text.
function fallbackLabel(el) {
  const g = (k) => qs(`[data-k="${k}"]`, el).placeholder;
  const below = qs('[data-k="below"]', el).checked, op = below ? "≤" : "≥", u = metricUnitOf(qs('[data-k="name"]', el).value);
  return [isFinite(g("warn")) && g("warn") !== "" ? `Warnung ${op} ${fmtVal(Number(g("warn")), u)}` : "", isFinite(g("crit")) && g("crit") !== "" ? `Kritisch ${op} ${fmtVal(Number(g("crit")), u)}` : ""].filter(Boolean).join(" · ");
}

// ---------- check rules editor (device settings) ----------
// rulesEditor: rows {match, mode}; known = checks of the device [{key, name, group}] for the
// suggestions and the "trifft …" line under each row.
function rulesEditor(box, rules, known) {
  let list = (rules || []).map((r) => ({ match: r.match || "", mode: normMode(r.mode) }));
  const groups = groupBy(known.filter((c) => c.key !== REACH_KEY), (c) => c.group || "Weitere");
  const sugg = [];
  for (const [g, cs] of groups) {
    const keys = cs.map((c) => c.key), outside = known.filter((c) => (c.group || "Weitere") !== g).map((c) => c.key);
    for (const p of groupPlan(keys, outside).patterns) if (!sugg.some((s) => s[0] === p)) sugg.push([p, `Alle: ${g}`]);
  }
  const dl = `<datalist id="dl-rule-keys">${sugg.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}${[...known].filter((c) => c.key !== REACH_KEY).sort(byName).map((c) => `<option value="${esc(c.key)}">${esc(c.name || c.key)}</option>`).join("")}</datalist>`;
  const hits = (match) => {
    const m = String(match || "").trim();
    if (!m) return "";
    if (m === REACH_KEY) return "Die Erreichbarkeit wird immer überwacht – diese Regel wirkt nicht.";
    const hit = known.filter((c) => c.key !== REACH_KEY && (c.key === m || (m.includes("*") && globMatch(m, c.key))));
    if (!hit.length) return m.includes("*") ? "Trifft zurzeit keinen Check." : "Kein Check mit diesem Key bekannt (gilt, sobald er auftaucht).";
    const names = hit.slice(0, 4).map((c) => c.name || c.key).join(", ");
    if (hit.length === 1 && !m.includes("*")) return `Check: ${names}`;
    // checks of this pattern that an exact rule or a longer pattern decides instead
    const trimmed = list.map((r) => ({ ...r, match: String(r.match || "").trim() }));
    const other = hit.filter((c) => { const w = ruleFor(trimmed, c.key); return w && w.match !== m; }).length;
    return `Trifft ${hit.length} ${hit.length === 1 ? "Check" : "Checks"}: ${names}${hit.length > 4 ? " …" : ""}${other ? ` (${other} davon durch eine andere Regel bestimmt)` : ""}`;
  };
  const row = (r, i) => `<div class="mo-row" data-ru-row data-i="${i}"><div class="mo-row__fields">
      <div class="pk-field" data-field="rules.${i}.match"><label class="pk-label" for="ru-${i}-match">Muster / Check-Key</label><input type="text" id="ru-${i}-match" data-k="match" class="pk-input pk-mono" list="dl-rule-keys" value="${esc(r.match)}" placeholder="z. B. snmp:if:* oder pve:vm:105" autocomplete="off" spellcheck="false"><span class="pk-error" hidden></span></div>
      <div class="pk-field" data-field="rules.${i}.mode"><label class="pk-label" for="ru-${i}-mode">Modus</label><select class="pk-input" id="ru-${i}-mode" data-k="mode">${RULE_MODES.map(([m, l]) => `<option value="${m}" ${m === r.mode ? "selected" : ""}>${esc(m === "quiet" ? "Nur anzeigen" : l)}</option>`).join("")}</select><span class="pk-error" hidden></span></div>
    </div><div class="pk-actions"><button class="pk-iconbtn pk-iconbtn--red" type="button" data-ru-del data-pk-tip="Entfernen" aria-label="Regel entfernen">${icon("trash")}</button></div>
    <div class="pk-small pk-muted" data-ru-hit>${esc(hits(r.match))}</div></div>`;
  const sync = () => {
    list = qsa("[data-ru-row]", box).map((el) => ({ match: qs('[data-k="match"]', el).value.trim(), mode: qs('[data-k="mode"]', el).value }));
  };
  const draw = () => {
    box.innerHTML = dl + (list.length ? `<div class="pk-stack">${list.map(row).join("")}</div>` : `<div class="pk-muted pk-small">Keine Regeln – alle Checks werden überwacht.</div>`) +
      `<div><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-ru-add>${icon("plus")} Regel hinzufügen</button></div>`;
    qsa("[data-ru-row]", box).forEach((el) => {
      qs("[data-ru-del]", el).onclick = () => { sync(); list.splice(+el.dataset.i, 1); draw(); markDirty(box); const a = qs("[data-ru-add]", box); if (a) a.focus(); };
      const inp = qs('[data-k="match"]', el);
      // every hit line can change (an exact rule takes checks away from a pattern row)
      inp.oninput = () => { sync(); qsa("[data-ru-row]", box).forEach((r) => { qs("[data-ru-hit]", r).textContent = hits(list[+r.dataset.i].match); }); };
    });
    qs("[data-ru-add]", box).onclick = () => {
      sync();
      list.push({ match: "", mode: "quiet" });
      draw(); markDirty(box);
      const rows = qsa("[data-ru-row]", box);
      qs('[data-k="match"]', rows[rows.length - 1]).focus();
    };
  };
  draw();
  // every row is sent (also an empty one), so the field errors "rules.N.*" land at the right row
  return { read() { sync(); return list; } };
}

// ---------- device settings tab ----------
async function deviceSettingsTab(box, dv, alive, reload, st = {}) {
  box.innerHTML = loadingPanel();
  const ag = dv.agent || {};
  const win = ag.os === "windows";
  // evOS: the agent's system log is read by rules (Windows event log, Linux journal)
  const evOS = dv.type === "agent" && (ag.os === "windows" || ag.os === "linux") ? ag.os : "";
  const [set, evl] = await Promise.all([GET("/api/settings"), evOS ? GET("/api/eventlog").catch(() => null) : null]);
  if (!alive()) return;
  const global = set.thresholds || [], defs = belowGlobal(set), profiles = set.threshold_profiles || [];
  const evRules = ((evl && evl.rules) || []).filter((r) => ruleOS(r) === evOS), evOff = new Set(ag.event_off || []);
  let evOwn = (ag.event_rules || []).map((r) => ({ ...r }));
  const central = ((set.agent || {})[win ? "windows_services" : "linux_services"]) || [];
  box.innerHTML = `<form class="pk-stack" data-dset novalidate>
      ${formError()}
      <section class="pk-panel pk-stack"><h2 class="pk-panel__title">Schwellwerte für dieses Gerät</h2>
      <p class="pk-help">Gehen dem Profil und den Werten für alle Geräte vor (Menü „Schwellwerte“). Mit „Instanz“ gilt eine Grenze nur für eine Platte, einen Port oder einen Gast (z. B. <code>/var</code>, <code>C:</code>, <code>vm/100</code>). „Unterhalb“: schlecht, wenn der Wert kleiner ist (Akku, Toner, Zertifikat). „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p>
      <div class="pk-form"><div class="pk-field" data-field="threshold_profile"><label class="pk-label" for="f-th-prof">Schwellwert-Profil</label>
        <select class="pk-input" id="f-th-prof" data-th-prof>${[["", "Kein Profil", "nur die Werte für alle Geräte"], ...profiles.map((p) => [p.id, p.name, ""])].map(([v, l, sub]) => `<option value="${esc(v)}" ${v === (dv.threshold_profile || "") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <span class="pk-help">Profile wie „Server“ oder „Clients“ legst du im Menü <a href="/thresholds" data-go>Schwellwerte</a> an.</span><span class="pk-error" hidden></span></div></div>
      <div class="pk-stack" data-th></div></section>
      <section class="pk-panel pk-stack"><h2 class="pk-panel__title">Überwachung – Regeln</h2>
        <p class="pk-help">Lege fest, was überwacht wird. <b>Überwachen</b>: der Zustand zählt und löst Alarme aus (Standard). <b>Nur anzeigen</b>: Werte werden aufgezeichnet und angezeigt, aber nie als Warnung oder kritisch gewertet. <b>Ausblenden</b>: der Check wird verworfen, es werden keine Werte gespeichert.
          Muster: <code>*</code> steht für beliebige Zeichen, z. B. <code>snmp:if:*</code> (alle Ports) oder <code>pve:vm:*</code> (alle VMs). Ein exakter Check-Key gilt vor jedem Muster, unter mehreren passenden Mustern gewinnt das längere. Die Erreichbarkeit wird immer überwacht.</p>
        <div class="pk-stack" data-rules></div></section>
      ${dv.type === "agent" ? `<section class="pk-panel pk-stack"><h2 class="pk-panel__title">Dienste</h2><div class="pk-form">
        ${field({ name: "services", label: "Diese Dienste überwachen", type: "textarea", mono: true, rows: 4, value: (ag.services || []).join("\n"), wide: true, hintHTML: true,
          hint: (win ? "Dienstnamen, einer pro Zeile – z. B. Spooler, MSSQLSERVER, W3SVC." : "systemd-Units, eine pro Zeile – z. B. nginx.service, postgresql, docker.") +
            " Ein Name muss vorhanden sein und laufen. Mit <code>*</code> als Muster, z. B. <code>veeam*</code>: jeder passende Dienst (Name oder Anzeigename), der läuft oder automatisch startet." })}
        ${central.length ? `<div class="pk-form__wide pk-help">Zentral eingestellt (<a href="/settings#agents" data-go>Einstellungen → Agents</a>), überwacht wo vorhanden: ${central.map((x) => `<code>${esc(x)}</code>`).join(", ")}</div>` : `<div class="pk-form__wide pk-help">Dienste für alle ${win ? "Windows" : "Linux"}-Agents stellst du zentral unter <a href="/settings#agents" data-go>Einstellungen → Agents</a> ein.</div>`}
        ${win ? field({ name: "watch_auto_services", label: "Alle automatisch startenden Dienste überwachen", type: "checkbox", value: ag.watch_auto_services, wide: true, hint: "Jeder Dienst mit Starttyp „Automatisch“ muss laufen – Ausnahmen unten eintragen." }) : ""}
        ${field({ name: "ignore_services", label: "Diese Dienste ignorieren", type: "textarea", mono: true, rows: 3, value: (ag.ignore_services || []).join("\n"), wide: true, hintHTML: true, hint: "Namen oder Muster mit <code>*</code>. Werden nie gemeldet – weder über Muster noch über die zentrale Liste oder die automatische Überwachung. Ein hier oben eingetragener Name wird trotzdem überwacht." })}
      </div></section>
      <section class="pk-panel pk-stack"><h2 class="pk-panel__title">Neu registrieren</h2>
        <p class="pk-help">Ein Agent, der schon registriert ist, weist sich mit seinem Token aus. Ist die Konfiguration auf dem Server weg (Agent deinstalliert, System neu aufgesetzt), erlaube hier eine Neuregistrierung: Eine Stunde lang darf sich der Host einmal ohne Token anmelden, der alte Token gilt danach nicht mehr.</p>
        <div><button class="pk-btn pk-btn--plain" type="button" data-rebind>${icon("refresh")} Neu registrieren erlauben</button>
          <span class="pk-muted pk-small" data-rebind-state>${(ag.rebind_until || 0) * 1000 > Date.now() ? `Erlaubt bis ${esc(fmtTime(ag.rebind_until))}` : ""}</span></div></section>` : ""}
      ${evOS ? `<section class="pk-panel pk-stack" id="eventlog"><h2 class="pk-panel__title">Systemprotokoll (${evOS === "linux" ? "systemd-Journal" : "Ereignisanzeige"})</h2>
        <p class="pk-help">Regeln für alle ${OS_NAMES[evOS]}-Server stellst du unter <a href="/eventlog" data-go>Systemprotokolle</a> ein. Hier schaltest du einzelne für dieses Gerät ab, ergänzt eigene und siehst die Ausnahmen dieses Geräts.</p>
        <div class="pk-form">
          <div class="pk-field pk-form__wide"><span class="pk-label">Zentrale Regeln auf diesem Gerät</span>
            ${evRules.length ? `<div class="mo-picklist">${evRules.map((r) => `<label class="pk-check"><input type="checkbox" data-ev-on="${esc(r.id)}" ${!evOff.has(r.id) ? "checked" : ""} ${r.enabled ? "" : "disabled"}><span><b>${esc(r.name)}</b> <span class="pk-muted pk-small">${r.enabled ? esc(r.trigger) : "zentral ausgeschaltet"}</span></span></label>`).join("")}</div>
              <span class="pk-help">Abgewählte Regeln gelten auf diesem Gerät nicht.</span>` : `<span class="pk-muted pk-small">Die zentralen Regeln konnten nicht geladen werden.</span>`}</div>
          <div class="pk-field pk-form__wide"><span class="pk-label">Eigene Regeln dieses Geräts</span><div data-ev-own></div></div>
          <div class="pk-field pk-form__wide"><span class="pk-label">Ausnahmen dieses Geräts</span><div data-ev-ignl></div></div>
        </div></section>` : ""}
      <div class="pk-actions pk-actions--end"><span class="pk-muted pk-small">Schwellwerte und Regeln gelten sofort${dv.type === "agent" ? ", Dienste und Systemprotokoll ab dem nächsten Bericht des Agents" : ""}.</span><button class="pk-btn" type="submit">Speichern</button></div>
    </form>`;
  const form = qs("[data-dset]", box);
  const rb = qs("[data-rebind]", form);
  if (rb) rb.onclick = async () => {
    if (!(await confirmDialog({ title: `Neuregistrierung von ${dv.name} erlauben?`, text: "Eine Stunde lang kann sich der Host einmal ohne seinen Token registrieren, z. B. nach einer Neuinstallation des Agents. Wer in dieser Zeit den Registrierungsschlüssel und die Machine-ID des Hosts hat, könnte das Gerät übernehmen.", button: "Erlauben", tone: "", ic: "refresh" }))) return;
    run(rb, async () => {
      const r = await POST(`/api/devices/${enc(dv.id)}/rebind`);
      qs("[data-rebind-state]", form).textContent = `Erlaubt bis ${fmtTime(r.device.agent.rebind_until)}`;
    }, "Neuregistrierung für eine Stunde erlaubt.");
  };
  let prof = profiles.find((p) => p.id === dv.threshold_profile) || null;
  const effective = (m) => (prof && findThr(prof.thresholds, m)) || findThr(global, m) || findThr(defs, m);
  const ed = thresholdEditor(qs("[data-th]", form), dv.thresholds, effective, "Sonst gilt", { device: dv.id, empty: "Keine eigenen Schwellwerte – es gelten das Profil und die Werte für alle Geräte." });
  const profSel = qs("[data-th-prof]", form);
  profSel.addEventListener("change", () => { prof = profiles.find((p) => p.id === profSel.value) || null; ed.set(ed.read()); }); // the fallback shown in the rows changes
  const known = [...new Map([...(st.checks || []), ...(st.hidden || [])].map((c) => [c.key, { key: c.key, name: c.name, group: c.group }])).values()];
  const ru = rulesEditor(qs("[data-rules]", form), dv.rules, known);
  if (evOS) {
    const ownBox = qs("[data-ev-own]", form), ignBox = qs("[data-ev-ignl]", form);
    const drawOwn = () => {
      ownBox.innerHTML = (evOwn.length ? `<ul class="pk-list">${evOwn.map((r, i) => `<li><div><b>${esc(r.name)}</b>${r.enabled === false ? ` ${pill("Aus")}` : ""}<div class="pk-muted pk-small">${esc(evDescribe(r))} · ${esc(evTrigger(r))}</div></div>
          <button class="pk-iconbtn" type="button" data-own-edit="${i}" data-pk-tip="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn" type="button" data-own-del="${i}" data-pk-tip="Entfernen" aria-label="${esc(r.name)} entfernen">${icon("trash")}</button></li>`).join("")}</ul>` : `<p class="pk-muted pk-small">Keine eigenen Regeln.</p>`) +
        `<div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-own-add>${icon("plus")} Regel hinzufügen</button><span class="pk-muted pk-small">Wird mit „Speichern“ übernommen.</span></div>`;
      const edit = (i) => eventRuleDialog(i == null ? null : evOwn[i], async (body) => {
        if (i == null) evOwn.push(body); else evOwn[i] = body;
        drawOwn(); markDirty(ownBox);
      }, { scope: "Nur für dieses Gerät.", os: evOS });
      qs("[data-own-add]", ownBox).onclick = () => edit(null);
      qsa("[data-own-edit]", ownBox).forEach((b) => b.onclick = () => edit(+b.dataset.ownEdit));
      qsa("[data-own-del]", ownBox).forEach((b) => b.onclick = () => { evOwn.splice(+b.dataset.ownDel, 1); drawOwn(); markDirty(ownBox); });
    };
    let ignList = ag.event_ignore || [];
    const drawIgn = () => {
      ignBox.innerHTML = (ignList.length ? `<ul class="pk-list">${ignList.map((g, i) => `<li><div>${esc(evIgnoreText(g))}${g.note ? `<div class="pk-muted pk-small">${esc(g.note)}</div>` : ""}</div>
          <button class="pk-iconbtn" type="button" data-ign-del="${i}" data-pk-tip="Löschen" aria-label="Ausnahme löschen">${icon("trash")}</button></li>`).join("")}</ul>` : `<p class="pk-muted pk-small">Keine Ausnahmen.</p>`) +
        `<div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-ign-add>${icon("plus")} Ausnahme</button><span class="pk-muted pk-small">Am schnellsten über „Ignorieren“ an einem Ereignis. Gilt sofort.</span></div>`;
      const refresh = async () => { const r = await GET(`/api/devices/${enc(dv.id)}`); ignList = (r.device.agent || {}).event_ignore || []; drawIgn(); };
      qs("[data-ign-add]", ignBox).onclick = () => eventIgnoreDialog({}, { deviceId: dv.id, devices: [{ id: dv.id, name: dv.name }], done: refresh });
      qsa("[data-ign-del]", ignBox).forEach((b) => b.onclick = () => {
        const g = ignList[+b.dataset.ignDel];
        run(b, async () => { await DEL(`/api/eventlog/ignore/${enc(g.id)}?device_id=${enc(dv.id)}`); await refresh(); }, "Ausnahme gelöscht.");
      });
    };
    drawOwn(); drawIgn();
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    try {
      showErrors(form, null);
      const cur = (await GET(`/api/devices/${enc(dv.id)}`)).device;
      cur.thresholds = ed.read();
      cur.threshold_profile = profSel.value;
      cur.rules = ru.read();
      if (dv.type === "agent") {
        const v = formValues(form), lines = (s) => String(s || "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
        cur.agent = { ...(cur.agent || {}), services: lines(v.services), watch_auto_services: !!v.watch_auto_services, ignore_services: lines(v.ignore_services) };
        if (evOS) {
          // rules switched off centrally keep their device setting; the exceptions are saved at once (not here)
          const off = evRules.filter((r) => r.enabled ? !qs(`[data-ev-on="${CSS.escape(r.id)}"]`, form).checked : evOff.has(r.id)).map((r) => r.id);
          if (evRules.length) cur.agent.event_off = off;
          cur.agent.event_rules = evOwn;
        }
      }
      await PUT(`/api/devices/${enc(dv.id)}`, cur);
      saved(form);
      toast("Gespeichert.");
      await reload();
    } catch (err) { showErrors(form, stripErr(err, "agent")); }
    finally { btn.disabled = false; }
  };
}
