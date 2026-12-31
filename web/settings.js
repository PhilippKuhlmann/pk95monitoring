// The settings.
"use strict";

// ---------- notification rules ----------
const NR_KINDS = [["reach", "Erreichbarkeit"], ["checks", "Checks"], ["updates", "Updates"], ["events", "Systemprotokolle"], ["backups", "Sicherungen"]];

// nrTargets renders the folders and devices of a rule ("Alle Geräte" when none).
function nrTargets(r, names) {
  const parts = [...(r.folders || []).map((f) => `<span class="pk-break--any">${icon("folder", "mo-inline")}${esc(f)}</span>`), ...(r.devices || []).map((id) => esc(names[id] || id))];
  return parts.length ? parts.join(", ") : "<b>Alle Geräte</b>";
}
function nrWays(mail, mailTo, tg, hook, defMail) {
  const w = [];
  if (mail) w.push(`E-Mail an ${esc(mailTo || defMail || "die Empfänger oben")}`);
  if (tg) w.push("Telegram");
  if (hook) w.push("Push");
  return w.join(" · ");
}

// notifyRuleDialog creates (r = null) or edits a notification rule.
function notifyRuleDialog(r, { devices, groups, channels, done }) {
  r = r || { enabled: true, devices: [], folders: [], kinds: [], min_severity: "warn", mail: !!channels.mail, telegram: !!channels.telegram, hook: false,
    repeat_minutes: 0, escalate_minutes: 0, quiet_start: "", quiet_end: "", quiet_days: [], digest: true };
  const folders = allFolders(groups);
  const sel = new Set([...(r.folders || []).map((f) => "f:" + f), ...(r.devices || []).map((id) => "d:" + id)]);
  const items = [...folders.map((f) => ["f:" + f, f, "", true]), ...devices.map((d) => ["d:" + d.id, d.name, d.group || "", false])];
  const kinds = r.kinds && r.kinds.length ? r.kinds : NR_KINDS.map(([k]) => k);
  const quiet = !!r.quiet_start;
  const off = (on) => (on ? "" : ' <span class="pk-muted pk-small">(oben ausgeschaltet)</span>');
  const sec = (name, title, hint = "") => ({ type: "html", name, wide: true, html: `<div class="pk-panel__title">${esc(title)}</div>${hint ? `<span class="pk-help">${hint}</span>` : ""}` });
  const html = (name, h) => ({ type: "html", name, wide: true, html: h });
  return formDialog({
    title: r.id ? `Regel „${r.name}“` : "Neue Benachrichtigungsregel",
    text: "Jede passende Regel schickt ihre Meldung; wer über mehrere Regeln dran ist, bekommt sie nur einmal.",
    fields: [
      { name: "name", label: "Name", value: r.name, required: true, wide: true, placeholder: "z. B. Server an IT, nachts nur kritisch" },
      sec("s1", "Wofür"),
      html("targets", `<span class="pk-label">Geräte und Ordner <span class="pk-muted pk-small" data-tcount></span></span>
        <input class="pk-input" type="search" data-tfind placeholder="Ordner oder Gerät suchen …" aria-label="Ordner oder Gerät suchen">
        <div class="mo-picklist">${items.map(([k, l, sub, isF]) => `<label class="pk-check" data-tl="${esc((l + " " + sub).toLowerCase())}"><input type="checkbox" data-t="${esc(k)}" ${sel.has(k) ? "checked" : ""}><span>${isF ? icon("folder", "mo-inline") : ""}<b>${esc(l)}</b>${sub && !isF ? ` <span class="pk-muted pk-small">${esc(sub)}</span>` : ""}${isF ? ' <span class="pk-muted pk-small">mit Unterordnern</span>' : ""}</span></label>`).join("")}</div>
        <span class="pk-help">Nichts gewählt = alle Geräte. Ein Ordner gilt auch für Geräte, die später hineinkommen.</span>`),
      html("kinds", `<span class="pk-label">Welche Alarme</span><div class="pk-stack mo-checks">${NR_KINDS.map(([k, l]) => `<label class="pk-check"><input type="checkbox" data-kind value="${k}" ${kinds.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`),
      { name: "min_severity", label: "Ab", type: "select", value: r.min_severity || "warn", options: [["warn", "Warnung"], ["crit", "Nur kritisch"]] },
      sec("s2", "Wohin"),
      html("channels", `<div class="pk-stack"><label class="pk-check"><input type="checkbox" name="mail" ${r.mail ? "checked" : ""}><span>E-Mail${off(channels.mail)}</span></label>
        <label class="pk-check"><input type="checkbox" name="telegram" ${r.telegram ? "checked" : ""}><span>Telegram${off(channels.telegram)}</span></label>
        <label class="pk-check"><input type="checkbox" name="hook" ${r.hook ? "checked" : ""}><span>Push (ntfy, Gotify, Webhook)${off(channels.hook)}</span></label></div>`),
      { name: "mail_to", label: "E-Mail-Empfänger", value: r.mail_to, wide: true, placeholder: channels.mail_to || "it@example.org", hint: "Mehrere mit Komma. Leer = die Empfänger oben." },
      { name: "repeat_minutes", label: "Erinnern alle (Min.)", type: "number", min: 0, max: 10080, value: r.repeat_minutes || 0, hint: "Solange offen und nicht quittiert. 0 = nie." },
      sec("s3", "Eskalation", "Wird ein Alarm nicht rechtzeitig quittiert, geht er einmal zusätzlich an diese Empfänger."),
      { name: "escalate_minutes", label: "Nach (Min.) ohne Quittung", type: "number", min: 0, max: 10080, value: r.escalate_minutes || 0, hint: "0 = keine Eskalation." },
      { name: "escalate_mail_to", label: "An E-Mail", value: r.escalate_mail_to, placeholder: "chef@example.org" },
      html("esc_ways", `<div class="pk-stack"><label class="pk-check"><input type="checkbox" name="escalate_telegram" ${r.escalate_telegram ? "checked" : ""}><span>Auch per Telegram</span></label>
        <label class="pk-check"><input type="checkbox" name="escalate_hook" ${r.escalate_hook ? "checked" : ""}><span>Auch per Push</span></label></div>`),
      sec("s4", "Ruhezeit", "Zum Beispiel nachts: Meldungen dieser Regel werden zurückgehalten und am Ende der Ruhezeit in einer Zusammenfassung geschickt – mit allen Alarmen und ob sie schon wieder behoben sind."),
      { name: "quiet", label: "Ruhezeit", type: "checkbox", value: quiet, wide: true },
      { name: "quiet_start", label: "Von", type: "time", value: r.quiet_start || "22:00" },
      { name: "quiet_end", label: "Bis", type: "time", value: r.quiet_end || "07:00" },
      html("quiet_days", `<span class="pk-label">Beginnt am</span><div class="pk-stack mo-checks">${WDAYS.map(([d, sh, l]) => `<label class="pk-check" data-pk-tip="${l}"><input type="checkbox" data-qd value="${d}" ${!(r.quiet_days || []).length || r.quiet_days.includes(d) ? "checked" : ""}><span>${sh}</span></label>`).join("")}</div>
        <span class="pk-help">Z. B. nur Fr und Sa abwählen, wenn am Wochenende jemand Bereitschaft hat. Eine Ruhezeit über Mitternacht zählt zum Tag, an dem sie beginnt.</span>`),
      { name: "digest", label: "Zusammenfassung am Ende der Ruhezeit", type: "checkbox", value: quiet ? r.digest : true, wide: true, hint: "Ohne Alarme kommt keine Zusammenfassung." },
      { name: "quiet_critical", label: "Kritische Alarme trotzdem sofort", type: "checkbox", value: r.quiet_critical, wide: true, hint: "z. B. ein Server ist nicht erreichbar." },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: r.enabled !== false, wide: true },
    ],
    onMount: (dl) => {
      const f = qs("form", dl);
      const show = () => {
        const v = formValues(f);
        for (const k of ["quiet_start", "quiet_end", "quiet_days", "digest", "quiet_critical"]) qs(`[data-field="${k}"]`, dl).hidden = !v.quiet;
        for (const k of ["escalate_mail_to", "esc_ways"]) qs(`[data-field="${k}"]`, dl).hidden = !(v.escalate_minutes > 0);
        qs('[data-field="mail_to"]', dl).hidden = !v.mail;
      };
      qsa('[name="quiet"], [name="escalate_minutes"], [name="mail"]', dl).forEach((x) => x.addEventListener("input", show));
      show();
      const count = () => { const n = qsa("[data-t]:checked", dl).length; qs("[data-tcount]", dl).textContent = n ? `(${n} gewählt)` : "(alle)"; };
      qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", count));
      count();
      qs("[data-tfind]", dl).addEventListener("input", (e) => {
        const q = e.target.value.trim().toLowerCase();
        qsa("[data-tl]", dl).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); });
      });
    },
    submit: async (v, dl) => {
      const picked = qsa("[data-t]:checked", dl).map((x) => x.dataset.t);
      const body = {
        name: v.name, enabled: v.enabled, min_severity: v.min_severity,
        folders: picked.filter((k) => k.startsWith("f:")).map((k) => k.slice(2)), devices: picked.filter((k) => k.startsWith("d:")).map((k) => k.slice(2)),
        kinds: qsa("[data-kind]:checked", dl).map((x) => x.value),
        mail: v.mail, mail_to: v.mail ? v.mail_to : "", telegram: v.telegram, hook: v.hook, repeat_minutes: v.repeat_minutes,
        escalate_minutes: v.escalate_minutes, escalate_mail_to: v.escalate_mail_to, escalate_telegram: v.escalate_telegram, escalate_hook: v.escalate_hook,
        quiet_start: v.quiet ? v.quiet_start : "", quiet_end: v.quiet ? v.quiet_end : "",
        quiet_days: v.quiet ? qsa("[data-qd]:checked", dl).map((x) => Number(x.value)) : [], quiet_critical: v.quiet && v.quiet_critical, digest: v.quiet && v.digest,
      };
      if (!body.kinds.length) throw Object.assign(new Error("Mindestens eine Art von Alarmen wählen."), { fields: { kinds: "Mindestens eine Art wählen." } });
      if (v.quiet && !body.quiet_days.length) throw Object.assign(new Error("Mindestens einen Tag wählen."), { fields: { quiet_days: "Mindestens einen Tag wählen." } });
      r.id ? await PUT(`/api/notify/rules/${enc(r.id)}`, body) : await POST("/api/notify/rules", body);
      toast("Regel gespeichert.");
      await done();
    },
  });
}

// notifyRulesPanel lists the notification rules (settings → notifications).
async function notifyRulesPanel(box) {
  const load = () => Promise.all([GET("/api/notify/rules"), GET("/api/devices")]);
  let [data, dv] = await load();
  const draw = () => {
    const rules = data.rules || [], ch = data.channels || {};
    const devices = (dv.devices || []).filter((d) => !d.parent_id).slice().sort(byName);
    const names = Object.fromEntries((dv.devices || []).map((d) => [d.id, d.name]));
    const kindText = (r) => (r.kinds || []).length ? r.kinds.map((k) => (NR_KINDS.find(([x]) => x === k) || [k, k])[1]).join(", ") : "alle Alarme";
    box.innerHTML = `<div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Benachrichtigungsregeln</h2><div class="pk-actions"><button class="pk-btn pk-btn--small" type="button" data-nr-new>${icon("plus")} Regel</button></div></div>
      <p class="mo-none">${rules.length ? "Die Regeln entscheiden, wer welche Alarme bekommt – mit Erinnerung, Eskalation und Ruhezeit. Alarme, zu denen keine Regel passt, werden nicht verschickt. Die Wege selbst (SMTP, Telegram, Push) stellst du oben ein."
        : "Ohne Regel geht jeder Alarm an alle eingeschalteten Wege oben (ab „Melden ab“). Mit Regeln legst du fest, wer was bekommt – etwa Server an die IT, Updates nur werktags, nachts Ruhe mit einer Zusammenfassung am Morgen und Eskalation, wenn niemand quittiert."}</p>
      ${rules.length ? `${tableOf("rules", ["Regel", "Gilt für", "Wohin", "Eskalation", "Ruhezeit"], rules.map((r) => `<tr class="${r.enabled ? "" : "pk-table__off"}">
          <td><b>${esc(r.name)}</b> ${!r.enabled ? pill("Aus") : r.quiet_now ? pill("Ruhezeit läuft", "blue") : ""}<div class="pk-small pk-muted">${esc(kindText(r))}, ab ${r.min_severity === "crit" ? "kritisch" : "Warnung"}</div></td>
          <td data-label="Gilt für" class="pk-small">${nrTargets(r, names)}<div class="pk-muted pk-small">${int(r.matches)} ${r.matches === 1 ? "Gerät" : "Geräte"}</div></td>
          <td data-label="Wohin" class="pk-small">${nrWays(r.mail, r.mail_to, r.telegram, r.hook, ch.mail_to) || "—"}${r.repeat_minutes ? `<div class="pk-muted pk-small">Erinnerung alle ${int(r.repeat_minutes)} Min.</div>` : ""}</td>
          <td data-label="Eskalation" class="pk-small">${r.escalate_minutes ? `nach ${int(r.escalate_minutes)} Min. ohne Quittung an ${[r.escalate_mail_to ? esc(r.escalate_mail_to) : "", r.escalate_telegram ? "Telegram" : "", r.escalate_hook ? "Push" : ""].filter(Boolean).join(" · ")}` : '<span class="pk-muted">—</span>'}</td>
          <td data-label="Ruhezeit" class="pk-small">${r.quiet ? `${esc(r.quiet)}<div class="pk-muted pk-small">${[r.digest ? "Zusammenfassung danach" : "", r.quiet_critical ? "kritisch sofort" : ""].filter(Boolean).join(" · ") || "ohne Zusammenfassung"}</div>` : '<span class="pk-muted">—</span>'}</td>
          <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-nr-edit="${esc(r.id)}" data-pk-tip="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button><button class="pk-iconbtn" type="button" data-nr-del="${esc(r.id)}" data-pk-tip="Löschen" aria-label="${esc(r.name)} löschen">${icon("trash")}</button></td></tr>`))}` : `${empty("Noch keine Regeln", "Alle Alarme gehen an alle eingeschalteten Wege.", `<button class="pk-btn" type="button" data-nr-new>${icon("plus")} Erste Regel anlegen</button>`, "bell")}`}</div>`;
    const reload = async () => { [data, dv] = await load(); draw(); };
    const opts = { devices, groups: dv.groups, channels: ch, done: reload };
    qsa("[data-nr-new]", box).forEach((b) => b.onclick = () => notifyRuleDialog(null, opts));
    qsa("[data-nr-edit]", box).forEach((b) => b.onclick = () => notifyRuleDialog(rules.find((r) => r.id === b.dataset.nrEdit), opts));
    qsa("[data-nr-del]", box).forEach((b) => b.onclick = async () => {
      const r = rules.find((x) => x.id === b.dataset.nrDel);
      if (!await confirmDialog({ title: `„${r.name}“ löschen?`, text: rules.length === 1 ? "Ohne Regeln gehen alle Alarme wieder an alle eingeschalteten Wege." : "" })) return;
      await run(b, async () => { await DEL(`/api/notify/rules/${enc(r.id)}`); await reload(); }, "Regel gelöscht.");
    });
  };
  draw();
}

function heartbeatState(h) {
  const s = h.status || {};
  if (!h.enabled) return "";
  if (s.error) return callout("yellow", "Das letzte Lebenszeichen kam nicht an", esc(s.error));
  return `<p class="pk-muted pk-small">${s.last_ok ? `Zuletzt angekommen: ${esc(fmtTime(s.last_ok))}` : "Noch keines gesendet, seit der Server läuft."}</p>`;
}
function formSubmit(form, fn, prefix) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    if (btn) btn.disabled = true;
    try { showErrors(form, null); await fn(formValues(form)); saved(form); }
    catch (err) { showErrors(form, prefix ? stripErr(err, prefix) : err); }
    finally { if (btn) btn.disabled = false; }
  };
}

// ---------- backups of the server (settings → Sicherung) ----------
const BKINDS = { auto: ["Täglich", ""], manual: ["Von Hand", "blue"], restore: ["Vor Wiederherstellung", "yellow"] };

// uploadForm sends a form with a file; the fields go first, the server checks them before it
// reads the file.
async function uploadForm(path, fields, file) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append("file", file);
  let res;
  try { res = await fetch(path, { method: "POST", headers: { "X-PK95": "1" }, credentials: "same-origin", body: fd }); }
  catch (e) { throw Object.assign(new Error("Die Verbindung zum Server ist abgebrochen. Steht ein Reverse Proxy davor, lässt er so große Dateien vielleicht nicht durch."), { network: true }); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 413 && !data.error) throw new Error("Der Reverse Proxy vor dem Server lässt so große Dateien nicht durch.");
  if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status });
  return data;
}

// restoring waits for the restart with the restored backup and opens the login page.
function restoring() {
  qsa("dialog[open]").forEach((d) => d.close());
  state.user = null; pageToken++;
  app.innerHTML = sheet("Wiederherstellung", `<p><span class="pk-spinner"></span> Der Server startet mit der Sicherung neu. Danach meldest du dich mit dem Konto und Passwort aus der Sicherung an.</p>
    <p class="pk-help" data-late hidden>Das dauert länger als üblich. Hat sich mit der Sicherung das Zertifikat geändert, muss der Browser ihm erst wieder vertrauen: <a href="/">Seite neu laden</a>.</p>`);
  const began = Date.now();
  const tick = async () => {
    try { await GET("/api/session"); location.href = "/"; return; } catch (e) { /* restarting */ }
    if (Date.now() - began > 20000) qs("[data-late]").hidden = false;
    setTimeout(tick, 1500);
  };
  setTimeout(tick, 2500);
}

// restoreCall sends a restore and waits for the restart. After 502 and 504 the server goes on:
// only the proxy in front of it gave up waiting.
async function restoreCall(fn) {
  try { await fn(); } catch (e) { if (e.status !== 502 && e.status !== 504) throw e; }
  restoring();
  return false;
}

async function backupPanel(box, alive) {
  let info = await GET("/api/serverbackup"), timer = 0;
  const pw = { name: "password", label: "Dein Passwort", type: "password", autocomplete: "current-password", hint: "Das Passwort, mit dem du dich anmeldest." };
  const cert = { name: "cert", label: "Zertifikat aus der Sicherung übernehmen", type: "checkbox", value: true, wide: true, hint: "Installierte Agents vertrauen diesem Zertifikat. Nur abwählen, wenn du seitdem ein neueres eigenes Zertifikat hinterlegt hast." };
  const warn = "Alle Daten und Einstellungen werden durch den Stand der Sicherung ersetzt, auch Benutzer und Passwörter. Der jetzige Stand wird vorher gesichert. Der Server startet neu, alle Anmeldungen enden.";
  const draw = () => {
    const i = info, files = i.files || [], sum = files.reduce((a, f) => a + f.size, 0);
    box.innerHTML = `<div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Sicherung</h2></div>
      <p class="pk-muted">Eine Sicherung enthält die ganze Datenbank (Geräte, Einstellungen, Verlauf, Benutzer) und das Zertifikat.</p>
      <dl class="pk-kv">
        <div><dt>Täglich</dt><dd>${i.enabled ? `${pill("Ein", "green")} <span class="pk-muted pk-small">nächstes Mal ${esc(fmtTime(i.next, true))}, die letzten ${esc(i.keep)} bleiben</span>` : pill("Aus")}</dd></div>
        <div><dt>Letzte Sicherung</dt><dd>${i.last ? esc(fmtTime(i.last, true)) : '<span class="pk-muted">noch keine</span>'}</dd></div>
        <div><dt>Belegter Platz</dt><dd>${esc(fmtBytes(sum))}</dd></div>
      </dl>
      ${i.error ? callout("red", "Die letzte tägliche Sicherung ist fehlgeschlagen", esc(i.error)) : ""}
      <div class="pk-actions">
        <button class="pk-btn" type="button" data-bk-now ${i.running ? "disabled" : ""}>${i.running ? '<span class="pk-spinner"></span> Wird gesichert' : `${icon("archive")} Jetzt sichern`}</button>
        <button class="pk-btn pk-btn--plain" type="button" data-bk-plan>${icon("clock")} Zeitplan ändern</button>
        <button class="pk-btn pk-btn--plain" type="button" data-bk-upload>${icon("refresh")} Aus Datei wiederherstellen</button>
      </div></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Vorhandene Sicherungen</h2></div>
      ${files.length ? `${tableOf("backups", ["Zeitpunkt", "Art", "Größe"], files.map((f) => { const when = fmtTime(f.created, true); return `<tr><td class="pk-nowrap" data-value="${f.created}">${esc(when)}</td><td data-label="Art">${pill(...(BKINDS[f.kind] || [f.kind]))}</td><td data-label="Größe" class="pk-nowrap" data-value="${f.size}">${esc(fmtBytes(f.size))}</td>
          <td class="pk-table__act"><button class="pk-iconbtn" type="button" data-pk-tip="Herunterladen" aria-label="Sicherung vom ${esc(when)} herunterladen" data-bk-get="${esc(f.name)}">${icon("download")}</button><button class="pk-iconbtn" type="button" data-pk-tip="Wiederherstellen" aria-label="Sicherung vom ${esc(when)} wiederherstellen" data-bk-restore="${esc(f.name)}">${icon("refresh")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-pk-tip="Löschen" aria-label="Sicherung vom ${esc(when)} löschen" data-bk-del="${esc(f.name)}">${icon("trash")}</button></td></tr>`; }))}` : '<p class="pk-muted pk-small">Noch keine Sicherung.</p>'}
      ${callout("", "Sicherungen auch woanders aufbewahren", "Diese Dateien liegen im Ordner <code>backups</code> des Datenordners, also auf demselben Server. Fällt er aus, sind auch sie weg. Lade deshalb regelmäßig eine herunter, oder nimm den Ordner in die Sicherung des Docker-Hosts auf.")}
      </div>`;
    clearTimeout(timer);
    if (i.running) timer = setTimeout(async () => { if (alive()) { info = await GET("/api/serverbackup").catch(() => info); if (alive()) draw(); } }, 3000);
    const file = (b, k) => files.find((f) => f.name === b.dataset[k]);
    qs("[data-bk-now]", box).onclick = (e) => run(e.currentTarget, async () => { info = await POST("/api/serverbackup/run"); setTimeout(draw); }, "Gesichert.");
    qs("[data-bk-plan]", box).onclick = () => formDialog({
      title: "Tägliche Sicherung",
      fields: [
        { name: "enabled", label: "Jeden Tag sichern", type: "checkbox", value: i.enabled, wide: true },
        { name: "time", label: "Uhrzeit", type: "time", value: i.time, hint: "War der Server zu der Zeit aus, holt er die Sicherung nach." },
        { name: "keep", label: "Aufbewahren (Anzahl)", type: "number", min: 1, max: 90, value: i.keep, hint: "Ältere tägliche Sicherungen werden gelöscht. Von Hand erstellte bleiben." },
      ],
      submit: async (v) => { info = await PUT("/api/serverbackup", v); toast("Gespeichert."); draw(); },
    });
    qs("[data-bk-upload]", box).onclick = () => formDialog({
      title: "Aus Datei wiederherstellen", tone: "red", button: "Wiederherstellen", text: warn,
      fields: [
        { name: "file", label: "Sicherungsdatei", type: "file", wide: true },
        { name: "file_password", label: "Passwort der Datei", type: "password", autocomplete: "off", hint: "Beim Herunterladen vergeben. Leer lassen, wenn die Datei direkt aus dem Ordner backups stammt." },
        pw, cert,
      ],
      submit: (v, dl) => restoreCall(() => uploadForm("/api/serverbackup/restore", { password: v.password, file_password: v.file_password, cert: v.cert ? "1" : "" }, qs('[name="file"]', dl).files[0])),
    });
    qsa("[data-bk-restore]", box).forEach((b) => b.onclick = () => formDialog({
      title: `Sicherung vom ${fmtTime(file(b, "bkRestore").created, true)} wiederherstellen?`, tone: "red", button: "Wiederherstellen", text: warn,
      fields: [pw, cert],
      submit: (v) => restoreCall(() => POST(`/api/serverbackup/files/${enc(b.dataset.bkRestore)}/restore`, v)),
    }));
    qsa("[data-bk-get]", box).forEach((b) => b.onclick = () => formDialog({
      title: "Sicherung herunterladen", button: "Herunterladen",
      text: "Die Sicherung enthält alle Zugangsdaten des Monitorings und wird deshalb verschlüsselt. Ohne das Passwort der Datei lässt sie sich nicht wiederherstellen, also gut aufbewahren.",
      fields: [
        { name: "file_password", label: "Neues Passwort für die Datei", type: "password", autocomplete: "new-password", hint: "Mindestens 10 Zeichen." },
        { name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password" },
        pw,
      ],
      submit: async (v) => {
        if (v.file_password !== v.repeat) throw Object.assign(new Error("Die Passwörter stimmen nicht überein."), { fields: { repeat: "Stimmt nicht überein." } });
        await downloadBackup(b.dataset.bkGet, v);
      },
    }));
    qsa("[data-bk-del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Sicherung vom ${fmtTime(file(b, "bkDel").created, true)} löschen?`, text: "Sie lässt sich danach nicht mehr wiederherstellen." }))
        run(b, async () => { info = await DEL(`/api/serverbackup/files/${enc(b.dataset.bkDel)}`); draw(); }, "Sicherung gelöscht.");
    });
  };
  draw();
}

async function downloadBackup(name, v) {
  let res;
  try {
    res = await fetch(`/api/serverbackup/files/${enc(name)}/download`, { method: "POST", headers: { "X-PK95": "1", "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ password: v.password, file_password: v.file_password }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw Object.assign(new Error(d.error || `Fehler ${res.status}`), { fields: d.fields || null, status: res.status }); }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = name.replace(/\.tar\.gz$/, "") + ".pk95backup";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (e.status) throw e; throw new Error("Der Download ist abgebrochen."); }
}

// ---------- server update (settings → Aktualisierung) ----------
// updatePanel shows the installed and the newest version; "Installieren" asks the host helper
// (deploy/updater.sh). While an update runs it polls, waits through the restart and reloads the
// page in the new version.
async function updatePanel(box, alive) {
  let info = await GET("/api/update");
  let polling = false, restarting = false;
  // the helper of the newest release (it may fix the one of the running version), else of the
  // running version; info changes with every check, so per draw
  const helperCmd = () => {
    const ver = [info.latest, info.current].find((v) => /^\d+\.\d+\.\d+$/.test(v || ""));
    return `curl -fsSLO https://raw.githubusercontent.com/${info.repo}/${ver ? "v" + ver : "main"}/deploy/updater.sh\nsudo sh updater.sh install pk95monitoring`;
  };
  const draw = () => {
    const i = info, busy = i.phase === "requested" || i.phase === "running";
    let phase = "";
    if (restarting) phase = callout("", "Der Server startet neu …", "Die Seite lädt in der neuen Version, sobald er wieder antwortet.");
    else if (i.phase === "requested") phase = callout("", `Update auf ${esc(i.phase_tag)} angefordert`, "Wartet auf den Update-Helfer des Docker-Hosts – das dauert nur Sekunden. Passiert nichts, läuft der Helfer nicht (systemctl status pk95mon-update-pk95monitoring.path).");
    // the new version already answers while the helper still waits for its health check
    else if (i.phase === "running" && i.phase_tag === "v" + i.current) phase = callout("", `Version ${esc(i.current)} ist gestartet`, "Der Update-Helfer prüft noch, ob sie stabil läuft – das dauert meist unter einer Minute.");
    else if (i.phase === "running") phase = callout("", `Update auf ${esc(i.phase_tag)} läuft`, "Der Helfer lädt bzw. baut die neue Version. Danach startet der Server neu; die Seite lädt dann von selbst.");
    else if (i.phase === "failed") phase = callout("red", `Update auf ${esc(i.phase_tag)} fehlgeschlagen`, `Es läuft weiterhin ${esc(i.current)}.${i.log ? `<pre class="mo-prewrap pk-mono pk-small">${esc(i.log)}</pre>` : ""}`);
    box.innerHTML = `<div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Aktualisierung</h2></div>
      <dl class="pk-kv">
        <div><dt>Installiert</dt><dd><b>PK95 Monitoring ${esc(i.current)}</b></dd></div>
        <div><dt>Neueste Version</dt><dd>${i.latest ? `${esc(i.latest)} ${i.available ? pill("Neu", "blue") : pill("Aktuell")}${i.published ? ` <span class="pk-muted pk-small">vom ${esc(fmtTime(i.published, true))}</span>` : ""}${/^https:\/\//.test(i.url || "") ? ` · <a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">Versionshinweise</a>` : ""}` : '<span class="pk-muted">noch nicht nachgesehen</span>'}</dd></div>
        <div><dt>Zuletzt nachgesehen</dt><dd>${i.checked ? esc(fmtTime(i.checked, true)) : "—"}${i.error ? `<div class="mo-red pk-small">${esc(i.error)}</div>` : ""}</dd></div>
        <div><dt>Update-Helfer</dt><dd>${i.helper ? `${pill("Eingerichtet", "green")} <span class="pk-muted pk-small">${i.helper_mode === "update.sh" ? "mit update.sh (baut aus dem Repository)" : "mit docker compose pull"}</span>` : pill("nicht eingerichtet")}</dd></div>
        <div><dt>Automatisch</dt><dd>${i.auto.enabled ? `${pill("Ein", "green")} <span class="pk-muted pk-small">nächstes Mal ${esc(fmtTime(i.auto.next, true))}</span>` : pill("Aus")}${i.helper || i.auto.enabled ? "" : ' <span class="pk-muted pk-small">braucht den Update-Helfer</span>'}</dd></div>
      </dl>
      ${phase}
      ${i.auto.note ? callout("yellow", "Letztes automatisches Update nicht ausgeführt", esc(i.auto.note)) : ""}
      ${i.helper && i.helper_old ? callout("yellow", "Update-Helfer erneuern", `Der eingerichtete Helfer kehrt noch nicht zur bisherigen Version zurück, wenn eine neue nicht startet. Vor allem mit automatischen Updates einmalig auf dem Docker-Host ausführen (<code>pk95monitoring</code> = Name des Containers):${codeBlock(helperCmd())}`) : ""}
      <div class="pk-actions">
        ${i.available ? `<button class="pk-btn" type="button" data-upd-install ${i.can_install && !restarting ? "" : "disabled"}>${icon("download")} Version ${esc(i.latest)} installieren</button>` : ""}
        <button class="pk-btn pk-btn--plain" type="button" data-upd-check ${busy || restarting ? "disabled" : ""}>${icon("refresh")} Nach Updates suchen</button>
        <button class="pk-btn pk-btn--plain" type="button" data-upd-auto ${i.helper || i.auto.enabled ? "" : "disabled"}>${icon("clock")} Automatische Updates ${i.auto.enabled ? "ändern" : "einrichten"}</button>
        ${i.available && !i.can_install && i.reason && !busy ? `<span class="pk-muted pk-small">${esc(i.reason)}</span>` : ""}
      </div>
      <div>${field({ name: "auto_check", label: "Alle 12 Stunden nach neuen Versionen sehen", type: "checkbox", value: i.auto_check, wide: true, hint: "Eine neue Version erscheint als Ereignis. Dabei geht nur die Versionsnummer an GitHub." })}</div>
      ${i.available && i.notes ? `<details class="pk-more"><summary>${icon("chevron-down")}Was ist neu in ${esc(i.latest)}?</summary><div class="pk-stack"><div class="mo-prewrap">${esc(i.notes)}</div></div></details>` : ""}
      ${i.helper ? "" : `<div class="pk-stack"><h3 class="pk-panel__title">Update-Helfer einrichten</h3>
        <p class="pk-muted">Ein Container kann sich nicht selbst austauschen. Der Update-Helfer ist ein kleines Skript mit einer systemd-Einheit auf dem Docker-Host: „Installieren“ legt eine Anforderung in den Datenordner, der Helfer aktualisiert den Container (mit <code>update.sh</code>, falls im compose-Ordner vorhanden, sonst mit <code>docker compose pull</code>). Der Container braucht dafür keinen Zugriff auf Docker. Einmalig auf dem Docker-Host ausführen – <code>pk95monitoring</code> ist der Name des Containers:</p>
        ${codeBlock(helperCmd())}
        <p class="pk-muted pk-small">Ohne Helfer im compose-Ordner von Hand: <code>docker compose pull && docker compose up -d</code>. In der compose-Datei muss das Image <code>:latest</code> heißen, nicht eine feste Version.</p></div>`}
    </div>`;
    const ib = qs("[data-upd-install]", box);
    if (ib) ib.onclick = async () => {
      if (!await confirmDialog({ title: `Version ${i.latest} installieren?`, text: "Der Server startet dabei neu und ist für etwa eine Minute nicht erreichbar. Agents puffern ihre Werte so lange und liefern sie nach.", button: "Installieren", tone: "" })) return;
      await run(ib, async () => { info = await POST("/api/update/install"); draw(); poll(); }, "Update angefordert.");
    };
    qs("[data-upd-check]", box).onclick = (e) => run(e.currentTarget, async () => { info = await POST("/api/update/check"); draw(); }, "Nachgesehen.");
    qs("[data-upd-auto]", box).onclick = () => formDialog({
      title: "Automatische Updates",
      text: "Zur gewählten Zeit installiert der Server eine neue Version von selbst. Er startet dabei neu und ist für etwa eine Minute nicht erreichbar; Agents liefern ihre Werte nach.",
      fields: [
        { name: "enabled", label: "Neue Versionen automatisch installieren", type: "checkbox", value: i.auto.enabled, wide: true },
        { type: "html", name: "weekdays", wide: true, html: weekdayChips(i.auto.weekdays) },
        { name: "time", label: "Uhrzeit", type: "time", value: i.auto.time, hint: "Am besten nachts. Ist GitHub nicht erreichbar, versucht es der Server bis zu 3 Stunden lang." },
      ],
      submit: async (v, dl) => {
        info = await PUT("/api/update", { auto: { enabled: v.enabled, weekdays: pickedWeekdays(dl), time: v.time } });
        toast(info.auto.enabled ? `Gespeichert – nächstes Mal ${fmtTime(info.auto.next, true)}.` : "Automatische Updates sind aus.");
        draw();
      },
    });
    qs('[name="auto_check"]', box).onchange = (e) => {
      const cb = e.target, on = cb.checked;
      run(null, async () => {
        try { info = await PUT("/api/update", { auto_check: on }); }
        catch (err) { cb.checked = !on; throw err; }
      }, "Gespeichert.");
    };
  };
  // poll follows a running update through the restart into the new version.
  const poll = () => {
    if (polling) return;
    polling = true;
    const before = info.current;
    const tick = async () => {
      if (!alive()) { polling = false; return; }
      try {
        const r = await GET("/api/update");
        if (r.current !== before) { toast(`Aktualisiert auf ${r.current}.`); setTimeout(() => location.reload(), 800); return; }
        info = r; restarting = false;
        if (r.phase !== "requested" && r.phase !== "running") { polling = false; draw(); return; }
      } catch (e) {
        if (e.status === 401) { polling = false; return; }
        restarting = true; // the server is restarting
      }
      draw();
      setTimeout(tick, 3000);
    };
    setTimeout(tick, 3000);
  };
  draw();
  if (info.phase === "requested" || info.phase === "running") poll();
}

// ---------- Schwellwerte: notification timing, thresholds for all devices, profiles, own thresholds of devices ----------
// Order of evaluation (core/eval.go findThreshold): device > its profile > all devices > default.
PAGES["/thresholds"] = async (el, token) => {
  let [set, dl] = await Promise.all([GET("/api/settings"), GET("/api/thresholds/devices")]);
  if (token !== pageToken) return;
  const g = set.general || {}, defs = set.defaults || [], central = set.central_thresholds || [];
  let profiles = set.threshold_profiles || [], devices = dl.devices || [];
  const open = new Set(), editors = new Map(); // open profile cards; their editors by profile ID
  const reloadDevices = async () => { devices = (await GET("/api/thresholds/devices")).devices || []; };
  const members = (p) => devices.filter((d) => d.threshold_profile === p.id);
  const devSub = (d) => [d.parent_id ? "Agent" : "", d.group].filter(Boolean).join(" · ");
  el.innerHTML = pageHead("Schwellwerte", `Ab wann ein Wert auffällig ist und wann benachrichtigt wird. Es gilt der erste Treffer: eigene Schwellwerte des Geräts → sein Profil → alle Geräte → ${central.length ? "Zentrale → " : ""}eingebauter Standard.`) +
    `<div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Benachrichtigung</h2></div>
      <p class="pk-muted">Ein Alarm erscheint immer sofort – auf der Übersicht, unter Alarme und bei den Ereignissen. Hier legst du fest, wann daraus eine Benachrichtigung (E-Mail, Webhook, Telegram) wird.</p>
      <form class="pk-stack" data-alerting novalidate>${formError()}<div class="pk-form">
        ${field({ name: "notify_delay_min", label: "Benachrichtigen erst nach (Min.)", type: "number", min: 0, max: 1440, value: g.notify_delay_min ?? 0, hint: "Benachrichtigt wird nur, wenn der Alarm nach dieser Zeit noch offen ist. Ist das Problem vorher behoben oder der Alarm quittiert, kommt keine Nachricht – auch kein „Wieder OK“. 0 = sofort." })}
        ${field({ name: "renotify_hours", label: "Erneut benachrichtigen nach (Std.)", type: "number", min: 0, value: g.renotify_hours ?? 0, hint: "Solange ein Alarm offen und nicht quittiert ist. 0 = nie. Mit Benachrichtigungsregeln erinnert die jeweilige Regel." })}
      </div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
    <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Alle Geräte</h2><div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-th-reset>${icon("restore")} Auf Standard zurücksetzen</button></div></div>
      <p class="pk-muted">Gelten für jedes Gerät, solange weder das Gerät noch sein Profil einen eigenen Wert hat. Ohne Eintrag gelten die eingebauten Standardwerte (unten). „Unterhalb“: schlecht, wenn der Wert kleiner ist. „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p>
      <div data-th></div>
      ${central.length ? `<details class="pk-more" open><summary>${icon("chevron-down")}Von der Zentrale (${central.length})</summary><div class="pk-stack">
        <p class="pk-muted pk-small">Gelten, solange hier nichts anderes steht. Geändert werden sie in der Zentrale; abschalten kannst du sie unter <a href="/settings#api" data-go>Einstellungen → API-Zugriff</a>.</p>
        ${tableOf("thr-central", ["Messwert", "Grenzen"], central.map((t) => { const [n, i] = splitMetric(t.metric); return `<tr><td>${esc(metricLabel(n))}${i ? " " + esc(i) : ""} <span class="pk-muted pk-mono pk-small">${esc(t.metric)}</span></td><td data-label="Grenzen" class="pk-small">${t.disabled ? "aus" : esc(thrText(t))}</td></tr>`; }), false)}</div></details>` : ""}
      <details class="pk-more"><summary>${icon("chevron-down")}Eingebaute Standardwerte</summary><div class="pk-stack">
        ${tableOf("thr-default", ["Messwert", "Grenzen"], defs.map((t) => `<tr><td>${esc(metricLabel(splitMetric(t.metric)[0]))} <span class="pk-muted pk-mono pk-small">${esc(t.metric)}</span></td><td data-label="Grenzen" class="pk-small">${esc(thrText(t))}</td></tr>`), false)}</div></details></div>
    <div class="pk-stack" data-profiles></div>
    <div class="pk-panel pk-panel--flush" data-own></div>`;
  formSubmit(qs("[data-alerting]", el), async (v) => {
    await PUT("/api/settings", { general: { notify_delay_min: v.notify_delay_min, renotify_hours: v.renotify_hours } });
    toast("Gespeichert.");
  }, "general");
  const thr = thresholdEditor(qs("[data-th]", el), set.thresholds || [], (m) => findThr(central, m) || findThr(defs, m), central.length ? "Sonst gilt" : "Standard", {
    ...(central.length ? { empty: "Keine eigenen Schwellwerte – es gelten die der Zentrale und die Standardwerte." } : {}),
    save: async (list) => { const r = await PUT("/api/settings", { thresholds: list }); set.thresholds = r.thresholds || []; return set.thresholds; },
  });
  qs("[data-th-reset]", el).onclick = async (e) => {
    const btn = e.currentTarget;
    if (await confirmDialog({ title: "Schwellwerte zurücksetzen?", text: "Alle Schwellwerte für alle Geräte werden entfernt; danach gelten die eingebauten Standardwerte. Profile und eigene Schwellwerte einzelner Geräte bleiben erhalten.", button: "Zurücksetzen" }))
      run(btn, async () => { await PUT("/api/settings", { thresholds: [] }); set.thresholds = []; thr.set([]); }, "Auf Standard zurückgesetzt.");
  };

  // saveProfiles stores the whole list; field errors of profile i come back without the prefix
  const saveProfiles = async (list, i) => {
    try { const r = await PUT("/api/settings", { threshold_profiles: list }); profiles = r.threshold_profiles || []; return r; }
    catch (err) { throw i === undefined ? err : stripErr(err, `threshold_profiles.${i}`); }
  };
  const nameDialog = (p) => formDialog({
    title: p ? "Profil umbenennen" : "Profil anlegen", cls: "",
    text: p ? "" : "Ein Profil fasst Schwellwerte für eine Gruppe von Geräten zusammen, z. B. „Server“ oder „Clients“. Danach ordnest du ihm Geräte zu und trägst seine Werte ein.",
    fields: [{ name: "name", label: "Name", required: true, value: p ? p.name : "", placeholder: "z. B. Server" }],
    submit: async (v) => {
      if (p) {
        await saveProfiles(profiles.map((x) => (x.id === p.id ? { ...x, name: v.name } : x)), profiles.indexOf(p));
        toast("Profil umbenannt.");
      } else {
        await saveProfiles([...profiles, { name: v.name, thresholds: [] }], profiles.length);
        open.add(profiles[profiles.length - 1].id);
        toast(`Profil „${profiles[profiles.length - 1].name}“ angelegt.`);
      }
      drawProfiles(); drawOwn();
    },
  });
  const assignDialog = (p) => {
    const mine = new Set(members(p).map((d) => d.id));
    const other = (d) => d.threshold_profile && d.threshold_profile !== p.id ? (profiles.find((x) => x.id === d.threshold_profile) || {}).name : "";
    formDialog({
      title: `Geräte für „${p.name}“`, fields: [],
      text: "Die Schwellwerte des Profils gelten für die gewählten Geräte. Jedes Gerät hat höchstens ein Profil – ein Gerät aus einem anderen Profil wechselt hierher.",
      extra: `<div class="pk-field"><div class="pk-actions"><span class="pk-label">Geräte <span class="pk-muted pk-small" data-tcount></span></span><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-tall>Alle angezeigten auswählen</button></div>
        <input class="pk-input" type="search" data-tfind placeholder="Gerät oder Ordner suchen …" aria-label="Gerät oder Ordner suchen">
        <div class="mo-picklist">${devices.length ? devices.map((d) => `<label class="pk-check" data-tl="${esc((d.name + " " + d.group).toLowerCase())}"><input type="checkbox" data-t="${esc(d.id)}" ${mine.has(d.id) ? "checked" : ""}><span><b>${esc(d.name)}</b>${devSub(d) ? ` <span class="pk-muted pk-small">${esc(devSub(d))}</span>` : ""}${other(d) ? ` <span class="pk-muted pk-small">· jetzt „${esc(other(d))}“</span>` : ""}</span></label>`).join("") : `<span class="pk-muted">Noch keine Geräte.</span>`}</div></div>`,
      onMount: (d) => {
        const count = () => { const n = qsa("[data-t]:checked", d).length; qs("[data-tcount]", d).textContent = n ? `(${n} gewählt)` : ""; };
        qsa("[data-t]", d).forEach((x) => x.addEventListener("change", count));
        count();
        qs("[data-tfind]", d).addEventListener("input", (e) => { const q = e.target.value.trim().toLowerCase(); qsa("[data-tl]", d).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); }); });
        qs("[data-tall]", d).onclick = () => { qsa("[data-tl]:not([hidden]) [data-t]", d).forEach((x) => { x.checked = true; }); count(); };
        qs("[data-tfind]", d).focus();
      },
      submit: async (_, d) => {
        const picked = new Set(qsa("[data-t]:checked", d).map((x) => x.dataset.t));
        const add = [...picked].filter((id) => !mine.has(id)), drop = [...mine].filter((id) => !picked.has(id));
        if (add.length) await POST("/api/thresholds/assign", { ids: add, profile: p.id });
        if (drop.length) await POST("/api/thresholds/assign", { ids: drop, profile: "" });
        await reloadDevices();
        toast(add.length || drop.length ? "Zuordnung gespeichert." : "Nichts geändert.");
        drawProfiles(); drawOwn();
      },
    });
  };
  const profSummary = (p) => {
    const m = members(p).length, n = p.thresholds.length;
    return `${m} ${m === 1 ? "Gerät" : "Geräte"} · ${n ? `${n} ${n === 1 ? "Schwellwert" : "Schwellwerte"}` : "noch keine Schwellwerte"}`;
  };
  const profCard = (p, i) => {
    const m = members(p);
    const shown = m.slice(0, 12);
    return `<details class="pk-panel mo-fold" data-pid="${esc(p.id)}" ${open.has(p.id) ? "open" : ""}>
      <summary><b>${esc(p.name)}</b><span class="pk-muted" data-psum>${esc(profSummary(p))}</span></summary>
      <div class="pk-stack">
        <div class="mo-tools mo-tools--head"><div class="pk-actions">${m.length ? shown.map((d) => `<a class="pk-tag" href="/devices/${enc(d.id)}#settings" data-go>${esc(d.name)}</a>`).join("") + (m.length > shown.length ? `<span class="pk-muted">und ${m.length - shown.length} weitere</span>` : "") : `<span class="pk-muted">Noch keine Geräte zugeordnet.</span>`}</div>
          <div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-p-assign>${icon("list")} Geräte zuordnen</button><button class="pk-iconbtn" type="button" data-p-rename data-pk-tip="Umbenennen" aria-label="Profil ${esc(p.name)} umbenennen">${icon("pencil")}</button><button class="pk-iconbtn pk-iconbtn--red" type="button" data-p-del data-pk-tip="Löschen" aria-label="Profil ${esc(p.name)} löschen">${icon("trash")}</button></div></div>
        <div data-th></div>
      </div></details>`;
  };
  const drawProfiles = () => {
    const box = qs("[data-profiles]", el);
    editors.clear();
    box.innerHTML = `<div class="mo-tools mo-tools--head"><h2 class="pk-panel__title">Profile</h2><div class="pk-actions"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-p-add>${icon("plus")} Profil anlegen</button></div></div>
      <p class="pk-muted">Schwellwerte für Gruppen von Geräten, z. B. „Server“ oder „Clients“ – unabhängig von den Ordnern. Ein Profil geht den Werten für alle Geräte vor, die eigenen Werte eines Geräts gehen dem Profil vor. Jedes Gerät hat höchstens ein Profil; zuordnen kannst du hier oder am Gerät unter Einstellungen.</p>
      ${profiles.length ? profiles.map(profCard).join("") : empty("Noch keine Profile", "Lege zum Beispiel eines für deine Server an.", "", "list")}`;
    qs("[data-p-add]", box).onclick = () => nameDialog(null);
    qsa("details[data-pid]", box).forEach((det) => {
      const p = profiles.find((x) => x.id === det.dataset.pid);
      const init = () => {
        if (editors.has(p.id)) return;
        const ed = thresholdEditor(qs("[data-th]", det), p.thresholds, (m) => findThr(set.thresholds, m) || findThr(central, m) || findThr(defs, m), "Sonst gilt", {
          profile: p.id, empty: "Noch keine Schwellwerte – es gelten die Werte für alle Geräte.",
          save: async (list) => {
            const cur = profiles.find((x) => x.id === p.id);
            await saveProfiles(profiles.map((x) => (x.id === p.id ? { ...x, thresholds: list } : x)), profiles.indexOf(cur));
            const now = profiles.find((x) => x.id === p.id);
            qs("[data-psum]", det).textContent = profSummary(now);
            return now.thresholds;
          },
        });
        editors.set(p.id, ed);
      };
      if (det.open) init();
      det.addEventListener("toggle", () => { if (det.open) { open.add(p.id); init(); } else open.delete(p.id); });
      qs("[data-p-assign]", det).onclick = () => assignDialog(p);
      qs("[data-p-rename]", det).onclick = () => nameDialog(p);
      qs("[data-p-del]", det).onclick = async (e) => {
        const btn = e.currentTarget, n = members(p).length;
        if (!(await confirmDialog({ title: `Profil „${p.name}“ löschen?`, text: n ? `${n} ${n === 1 ? "Gerät verliert" : "Geräte verlieren"} das Profil und ${n === 1 ? "folgt" : "folgen"} danach den Schwellwerten für alle Geräte (eigene Werte der Geräte bleiben).` : "Dem Profil sind keine Geräte zugeordnet." })) ) return;
        run(btn, async () => {
          await saveProfiles(profiles.filter((x) => x.id !== p.id));
          open.delete(p.id);
          await reloadDevices();
          drawProfiles(); drawOwn();
        }, "Profil gelöscht.");
      };
    });
  };

  // own thresholds of single devices, with "Übernehmen" to all devices or into a profile
  const drawOwn = () => {
    const box = qs("[data-own]", el);
    const rows = devices.flatMap((d) => (d.thresholds || []).map((t) => ({ d, t })));
    const pname = (id) => (profiles.find((x) => x.id === id) || {}).name || "";
    box.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Eigene Werte einzelner Geräte</h2></div>
      <p class="mo-none">Schwellwerte, die am Gerät unter Einstellungen eingetragen sind – sie gehen allem anderen vor. „Übernehmen“ verschiebt einen Wert zu allen Geräten oder in ein Profil; das Gerät folgt danach dem gemeinsamen Wert.</p>
      ${rows.length ? `${tableOf("thr-own", ["Gerät", "Profil", "Messwert", "Grenzen"], rows.map(({ d, t }, k) => { const [n, inst] = splitMetric(t.metric); return `<tr>
          <td><a href="/devices/${enc(d.id)}#settings" data-go><b>${esc(d.name)}</b></a>${devSub(d) ? `<div class="pk-muted pk-small">${esc(devSub(d))}</div>` : ""}</td>
          <td data-label="Profil">${d.threshold_profile ? esc(pname(d.threshold_profile)) : '<span class="pk-muted">—</span>'}</td>
          <td data-label="Messwert">${esc(metricLabel(n))}${inst ? ` <span class="pk-mono pk-small">${esc(inst)}</span>` : ""}<div class="pk-muted pk-mono pk-small">${esc(n)}</div></td>
          <td data-label="Grenzen" class="pk-small">${esc(thrText(t))}</td>
          <td class="pk-table__act"><button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-own="${k}" aria-haspopup="menu" aria-expanded="false">${icon("arrow-right")} Übernehmen</button></td></tr>`; }))}` : empty("Kein Gerät hat eigene Schwellwerte", "", "", "list")}`;
    qsa("[data-own]", box).forEach((btn) => btn.onclick = () => {
      const { d, t } = rows[+btn.dataset.own];
      const opts = [["*", "Alle Geräte", "globe", "Gilt dann für jedes Gerät ohne eigenen Wert oder Profilwert"], ...profiles.map((p) => [p.id, `Profil „${p.name}“`, "list", `${members(p).length} ${members(p).length === 1 ? "Gerät" : "Geräte"}${d.threshold_profile === p.id ? " · auch dieses" : ""}`])];
      modeMenu(btn, { title: "Übernehmen nach", current: null, options: opts, onPick: (target) => promote(d, t, target === "*" ? "" : target) });
    });
  };
  const promote = async (d, t, profile) => {
    const p = profiles.find((x) => x.id === profile), [n, inst] = splitMetric(t.metric);
    const what = `<b>${esc(metricLabel(n))}${inst ? " " + esc(inst) : ""}</b> (${esc(thrText(t))})`;
    const where = p ? `für die Geräte im Profil „${esc(p.name)}“` : "für alle Geräte";
    const warn = p && d.threshold_profile !== p.id ? ` ${esc(d.name)} ist nicht in diesem Profil und folgt danach seinem eigenen Profil bzw. den Werten für alle Geräte.` : !p && d.threshold_profile ? ` Hat das Profil von ${esc(d.name)} einen Wert dafür, gilt bei ${esc(d.name)} dieser.` : "";
    if (!(await confirmDialog({ title: p ? `In Profil „${p.name}“ übernehmen?` : "Für alle Geräte übernehmen?", text: `${what} gilt danach ${where} – ein bestehender Eintrag für denselben Messwert wird ersetzt. Bei ${esc(d.name)} wird der eigene Wert entfernt.${warn}`, button: "Übernehmen", tone: "" }))) return;
    try {
      const r = await POST("/api/thresholds/promote", { device: d.id, metric: t.metric, profile });
      set.thresholds = r.thresholds || []; profiles = r.threshold_profiles || [];
      thr.set(set.thresholds);
      await reloadDevices();
      drawProfiles(); drawOwn();
      toast("Übernommen.");
    } catch (e) { toastErr(e); }
  };
  drawProfiles();
  drawOwn();
};

// accountPane is the own account (all roles): passkeys, two-factor sign-in and password.
function accountPane(pks) {
  const pkProblem = passkeyProblem();
  return `
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Mein Konto</h2></div>
        <dl class="pk-kv"><div><dt>Angemeldet als</dt><dd><b>${esc(state.user)}</b></dd></div></dl></div>
      <div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Passkeys</h2>${pkProblem ? "" : `<div class="pk-actions"><button class="pk-btn" type="button" data-pk-add>${icon("plus")} Passkey hinzufügen</button></div>`}</div>
        <p class="mo-none">Ohne Benutzername und Passwort anmelden: mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel. Das Passwort funktioniert weiterhin.</p>
        ${pkProblem ? `<div class="mo-none">${callout("yellow", "Hier nicht möglich", esc(pkProblem))}</div>`
      : pks.self_signed ? `<div class="mo-none">${callout("yellow", "Selbst signiertes Zertifikat", "Browser lassen Passkeys nur zu, wenn sie dem Zertifikat der Seite vertrauen. Eine bestätigte Zertifikatswarnung reicht nicht: Es braucht ein gültiges Zertifikat, z. B. über einen Reverse Proxy.")}</div>` : ""}
        <div data-passkeys></div></div>
      <div class="pk-panel pk-stack" data-totp><div class="pk-panel__head"><h2 class="pk-panel__title">Zwei-Faktor-Anmeldung</h2></div><div class="pk-actions"><span class="pk-spinner"></span> Lade …</div></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Passwort ändern</h2></div>
        <form class="pk-stack" data-pw novalidate>${formError()}<div class="pk-form">
          ${field({ name: "old", label: "Aktuelles Passwort", type: "password", autocomplete: "current-password" })}
          ${field({ name: "new", label: "Neues Passwort", type: "password", hint: "Mindestens 10 Zeichen. Andere Sitzungen werden abgemeldet, Passkeys bleiben gültig.", autocomplete: "new-password" })}
        </div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Passwort ändern</button></div></form></div>`;
}
function bindAccount(el, pks) {
  const drawPasskeys = (list) => {
    qs("[data-passkeys]", el).innerHTML = list.length ? `${tableOf("passkeys", ["Name", "Gilt für", "Erstellt", "Zuletzt benutzt"], list.map((p) => `<tr><td>${esc(p.name)}</td><td data-label="Gilt für" class="pk-mono pk-small">${esc(p.rp_id)}</td>
        <td data-label="Erstellt" class="pk-nowrap" data-value="${p.created}">${esc(fmtTime(p.created, true))}</td><td data-label="Zuletzt benutzt" class="pk-nowrap" data-value="${p.last_used || 0}">${p.last_used ? esc(fmtAgo(p.last_used)) : '<span class="pk-muted">nie</span>'}</td>
        <td class="pk-table__act"><button class="pk-iconbtn pk-iconbtn--red" type="button" data-pk-tip="Entfernen" aria-label="Passkey ${esc(p.name)} entfernen" data-pk-del="${esc(p.id)}">${icon("trash")}</button></td></tr>`))}` : `<p class="mo-none">Noch kein Passkey.</p>`;
    qsa("[data-pk-del]", el).forEach((b) => b.onclick = async () => {
      const p = list.find((x) => String(x.id) === b.dataset.pkDel);
      if (await confirmDialog({ title: `Passkey „${p ? p.name : ""}“ entfernen?`, text: "Anmelden ist damit nicht mehr möglich, und andere Sitzungen, die damit gestartet wurden, enden. Auf dem Gerät oder im Passwortmanager löschst du ihn bei Bedarf selbst.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/passkeys/${enc(b.dataset.pkDel)}`); drawPasskeys((await GET("/api/passkeys")).passkeys || []); }, "Passkey entfernt.");
    });
  };
  drawPasskeys(pks.passkeys || []);
  const pkAdd = qs("[data-pk-add]", el);
  if (pkAdd) pkAdd.onclick = () => formDialog({
    title: "Passkey hinzufügen", button: "Weiter", cls: "",
    text: `Danach fragt der Browser, wo der Passkey gespeichert werden soll. Er gilt für <b>${esc(location.hostname)}</b>.`,
    fields: [{ name: "name", label: "Name", required: true, value: deviceName(), placeholder: "z. B. Laptop", hint: "Damit du ihn in der Liste wiedererkennst.", wide: true },
      { name: "password", label: "Aktuelles Passwort", type: "password", required: true, autocomplete: "current-password", wide: true }],
    submit: async (v) => {
      const b = await POST("/api/passkeys/begin", { name: v.name.trim(), password: v.password });
      await POST("/api/passkeys", { id: b.id, credential: await passkeyCreate(b.options) });
      drawPasskeys((await GET("/api/passkeys")).passkeys || []);
      toast("Passkey eingerichtet.");
    },
  });
  const pf = qs("[data-pw]", el);
  formSubmit(pf, async (v) => { await POST("/api/account/password", { old: v.old, new: v.new }); pf.reset(); toast("Passwort geändert. Andere Sitzungen wurden abgemeldet."); });
  bindTOTP(qs("[data-totp]", el));
}

// bindTOTP fills the panel of the two-factor sign-in (TOTP): set up, new recovery codes, off.
async function bindTOTP(box) {
  const pwField = { name: "password", label: "Aktuelles Passwort", type: "password", required: true, autocomplete: "current-password", wide: true };
  const draw = (t) => {
    box.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Zwei-Faktor-Anmeldung</h2><div class="pk-actions">${t.enabled
      ? `<button class="pk-btn pk-btn--plain" type="button" data-totp-codes>${icon("refresh")} Neue Wiederherstellungscodes</button><button class="pk-btn pk-btn--plain" type="button" data-totp-off>Abschalten</button>`
      : `<button class="pk-btn" type="button" data-totp-on>${icon("shield")} Einrichten</button>`}</div></div>
      <p class="pk-muted">Nach dem Passwort zusätzlich ein Code aus einer Authenticator-App, z. B. Microsoft Authenticator, Google Authenticator oder einem Passwortmanager. Die Anmeldung mit Passkey braucht keinen Code.</p>
      <dl class="pk-kv"><div><dt>Status</dt><dd>${t.enabled ? pill("Eingerichtet", "green") : pill("Aus")}</dd></div>
        ${t.enabled ? `<div><dt>Wiederherstellungscodes</dt><dd>${int(t.recovery_left)} übrig${t.recovery_left <= 3 ? ` – ${pill("Bitte neue erzeugen", "yellow")}` : ""}</dd></div>` : ""}</dl>`;
    const on = (sel, fn) => { const b = qs(sel, box); if (b) b.onclick = fn; };
    on("[data-totp-on]", () => formDialog({
      title: "Zwei-Faktor-Anmeldung einrichten", button: "Weiter", cls: "", fields: [pwField],
      submit: async (v) => { const b = await POST("/api/account/totp/begin", { password: v.password }); setTimeout(() => confirm(b), 0); },
    }));
    on("[data-totp-codes]", () => formDialog({
      title: "Neue Wiederherstellungscodes", button: "Erzeugen", cls: "", fields: [pwField],
      text: "Die bisherigen Codes gelten danach nicht mehr.",
      submit: async (v) => { const r = await POST("/api/account/totp/recovery", { password: v.password }); setTimeout(() => showCodes(r.codes), 0); },
    }));
    on("[data-totp-off]", () => formDialog({
      title: "Zwei-Faktor-Anmeldung abschalten?", tone: "red", button: "Abschalten", cls: "", fields: [pwField],
      text: "Danach reicht wieder das Passwort. Die Wiederherstellungscodes verfallen.",
      submit: async (v) => { draw(await POST("/api/account/totp/disable", { password: v.password })); toast("Zwei-Faktor-Anmeldung abgeschaltet."); },
    }));
  };
  // confirm shows the QR code; a code from the app turns it on.
  const confirm = (b) => formDialog({
    title: "Mit der App verbinden", button: "Einschalten", cls: "",
    text: "Scanne den QR-Code mit deiner Authenticator-App und gib dann den Code ein, den sie anzeigt.",
    fields: [{ type: "html", name: "qr", wide: true, html: `<img class="mo-qr" src="${esc(b.qr)}" alt="QR-Code für die Authenticator-App">
        <details class="pk-more"><summary>${icon("chevron-down")}Kein QR-Code möglich? Schlüssel von Hand eingeben</summary><div class="pk-stack">
          <div class="pk-command"><pre>${esc(b.secret.match(/.{1,4}/g).join(" "))}</pre><button class="pk-iconbtn" type="button" data-pk-tip="Kopieren" aria-label="Schlüssel kopieren" data-pk-copy="${esc(b.secret)}">${icon("copy")}</button></div>
          <p class="pk-help">Zeitbasiert (TOTP), 6 Stellen, 30 Sekunden.</p></div></details>` },
      { name: "code", label: "Code aus der App", required: true, mono: true, autocomplete: "one-time-code", placeholder: "123456", wide: true }],
    onMount: (d) => { qs('[name="code"]', d).focus(); },
    submit: async (v) => { const r = await POST("/api/account/totp", { id: b.id, code: v.code }); setTimeout(() => showCodes(r.codes), 0); },
  });
  // showCodes shows the recovery codes – only this once.
  const showCodes = (codes) => {
    const text = codes.join("\n");
    const d = openDialog(dialogHTML({ title: "Wiederherstellungscodes",
      body: `<p class="pk-muted">Jeder Code ersetzt einmal den Code aus der App, falls das Telefon fehlt. Bewahre sie sicher auf, z. B. im Passwortmanager – sie werden nur dieses eine Mal angezeigt.</p>${codeBlock(text)}`,
      foot: `<button class="pk-btn" type="button" data-pk-close>Fertig</button>` }));
    d.addEventListener("close", async () => { try { draw(await GET("/api/account/totp")); } catch (e) { toastErr(e); } });
    qs("[data-pk-copy]", d).focus();
  };
  try { draw(await GET("/api/account/totp")); } catch (e) { box.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Zwei-Faktor-Anmeldung</h2></div>${callout("red", "Nicht geladen", esc(e.message))}`; }
}

// usersPanel: accounts and their roles (administrators only).
async function usersPanel(box) {
  if (state.demo) { box.innerHTML = `<div class="pk-panel">${empty("In der Demo nicht zu sehen", "Hier legst du Benutzer an und vergibst Rollen.", "", "users")}</div>`; return; }
  const draw = (users) => {
    box.innerHTML = `<div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">Benutzer</h2><div class="pk-actions"><button class="pk-btn" type="button" data-u-add>${icon("plus")} Benutzer anlegen</button></div></div>
      <p class="mo-none">Wer sich hier anmeldet und was er darf. Änderungen stehen unter „Ereignisse“.</p>
      ${tableOf("users", ["Benutzer", "Rolle", "Passkeys@1280", "2FA@1280", "Zuletzt angemeldet@800"], users.map((u) => {
    const ib = (act, ic, l, red) => `<button class="pk-iconbtn${red ? " pk-iconbtn--red" : ""}" type="button" data-u-${act}="${esc(u.id)}" data-pk-tip="${l}" aria-label="${esc(`${u.username}: ${l}`)}">${icon(ic)}</button>`;
    return `<tr><td><div><b>${esc(u.username)}</b> ${u.me ? '<span class="pk-tag">du</span>' : ""}</div><div class="pk-small pk-muted">angelegt ${esc(fmtTime(u.created, true))}</div>${u.last_login ? `<small class="pk-alt-800">zuletzt angemeldet ${esc(fmtAgo(u.last_login))}</small>` : ""}</td>
        <td data-label="Rolle">${esc(ROLE_NAMES[u.role] || u.role)}</td>
        <td data-label="Passkeys" class="pk-col-1280">${u.passkeys ? int(u.passkeys) : '<span class="pk-muted">keine</span>'}</td>
        <td data-label="2FA" class="pk-col-1280">${u.totp ? pill("An", "green") : '<span class="pk-muted">aus</span>'}</td>
        <td data-label="Zuletzt angemeldet" class="pk-nowrap pk-col-800" data-value="${u.last_login || 0}">${u.last_login ? `<span data-pk-tip="${esc(fmtTime(u.last_login, true))}">${esc(fmtAgo(u.last_login))}</span>` : '<span class="pk-muted">—</span>'}</td>
        <td class="pk-table__act">${u.me ? `<span class="pk-muted pk-small">siehe „Mein Konto“</span>` : `<div class="pk-actions pk-nowrap">${ib("role", "pencil", "Rolle ändern")}${ib("pw", "key", "Neues Passwort")}${u.passkeys ? ib("pk", "lock", "Passkeys entfernen") : ""}${u.totp ? ib("totp", "shield", "Zwei-Faktor-Anmeldung zurücksetzen") : ""}${ib("del", "trash", "Löschen", true)}</div>`}</td></tr>`;
  }))}</div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Was die Rollen dürfen</h2></div>
        <dl class="pk-kv">${Object.keys(ROLE_HELP).map((k) => `<div><dt>${esc(ROLE_NAMES[k])}</dt><dd>${esc(ROLE_HELP[k])}</dd></div>`).join("")}</dl></div>`;
    const on = (act, fn) => qsa(`[data-u-${act}]`, box).forEach((b) => b.onclick = () => fn(users.find((u) => String(u.id) === b.getAttribute(`data-u-${act}`)), b));
    const ends = "Das Konto wird überall abgemeldet.";
    qs("[data-u-add]", box).onclick = () => formDialog({
      title: "Benutzer anlegen", button: "Anlegen", cls: "",
      fields: [{ name: "username", label: "Benutzername", required: true, wide: true, autocomplete: "off", placeholder: "z. B. m.muster" },
        { name: "password", label: "Erstes Passwort", type: "password", required: true, wide: true, autocomplete: "new-password", hint: "Mindestens 10 Zeichen. Der Benutzer ändert es unter „Mein Konto“." },
        { name: "role", label: "Rolle", type: "radio", value: "viewer", wide: true, options: roleOptions() }],
      submit: async (v) => { draw((await POST("/api/users", v)).users); toast("Benutzer angelegt."); },
    });
    on("role", (u) => formDialog({
      title: `Rolle von ${u.username}`, cls: "", text: ends,
      fields: [{ name: "role", label: "Rolle", type: "radio", value: u.role, wide: true, options: roleOptions() }],
      submit: async (v) => { draw((await PUT(`/api/users/${enc(u.id)}`, v)).users); toast("Gespeichert."); },
    }));
    on("pw", (u) => formDialog({
      title: `Neues Passwort für ${u.username}`, cls: "", button: "Setzen", text: ends + (u.passkeys ? " Die Passkeys gelten weiter." : ""),
      fields: [{ name: "password", label: "Neues Passwort", type: "password", required: true, wide: true, autocomplete: "new-password", hint: "Mindestens 10 Zeichen." }],
      submit: async (v) => { draw((await POST(`/api/users/${enc(u.id)}/password`, v)).users); toast("Passwort gesetzt."); },
    }));
    on("pk", async (u, b) => {
      if (await confirmDialog({ title: `Passkeys von ${u.username} entfernen?`, text: `Anmelden geht dann nur noch mit dem Passwort. ${ends}`, button: "Entfernen" }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}/passkeys`)).users), "Passkeys entfernt.");
    });
    on("totp", async (u, b) => {
      if (await confirmDialog({ title: `Zwei-Faktor-Anmeldung von ${u.username} zurücksetzen?`, text: `Zum Beispiel, wenn das Telefon verloren ist: Danach reicht das Passwort, und ${esc(u.username)} kann sie unter „Mein Konto“ neu einrichten. ${ends}`, button: "Zurücksetzen" }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}/totp`)).users), "Zwei-Faktor-Anmeldung zurückgesetzt.");
    });
    on("del", async (u, b) => {
      if (await confirmDialog({ title: `${u.username} löschen?`, text: "Das Konto wird überall abgemeldet und entfernt. Was es quittiert hat, bleibt mit dem Namen stehen." }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}`)).users), "Benutzer gelöscht.");
    });
  };
  draw((await GET("/api/users")).users);
}

// Settings tabs: key (URL hash), label, icon.
const STABS = [["general", "Allgemein", "cog"], ["update", "Aktualisierung", "download"], ["backup", "Sicherung", "archive"],
  ["notify", "Benachrichtigungen", "bell"], ["agents", "Agents", "desktop"], ["api", "API-Zugriff", "link"], ["ai", "KI-Auswertung", "sparkles"], ["users", "Benutzer", "users"], ["account", "Mein Konto", "user"]];

PAGES["/settings"] = async (el, token) => {
  if (location.hash === "#thresholds") { history.replaceState({}, "", "/thresholds"); render(); return; } // moved to its own page
  if (!can("admin")) {
    const pks = await GET("/api/passkeys");
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Mein Konto", "Passwort, Passkeys und Zwei-Faktor-Anmeldung deines Kontos.") + `<div class="pk-stack">${accountPane(pks)}</div>`;
    bindAccount(el, pks);
    return;
  }
  const [ai, sys, set, tok, pks] = await Promise.all([GET("/api/ai"), GET("/api/system"), GET("/api/settings"), state.demo ? {} : GET("/api/tokens").catch(() => ({})), state.demo ? {} : GET("/api/passkeys").catch(() => ({}))]);
  if (token !== pageToken) return;
  const tabs = STABS.filter(([k]) => k !== "ai" || ai.token || ai.visible); // the AI only with its add-on
  const g = set.general || {}, n = set.notify || {}, cen = set.central || {}, hbt = set.heartbeat || {}, agc = set.agent || {}, rpt = set.report || {};
  const sess = set.sessions;
  // the offered times (in units of `unit` minutes), "Nie" and a stored value that is not among them
  const times = (list, cur, unit) => [...[...new Set([...list, cur])].filter(Boolean).sort((a, b) => a - b).map((x) => [x, sessionTime(x * unit)]), [0, "Nie"]];
  const has = (k) => !!(n["has_" + k] || set["has_" + k]);
  const origin = location.origin;
  el.innerHTML = pageHead("Einstellungen", "Für diese Instanz – Geräte stellst du am jeweiligen Gerät ein.") +
    `<nav class="pk-tabbar" aria-label="Bereiche">${tabs.map(([k, l, ic]) => `<a href="/settings${k === "general" ? "" : "#" + k}" data-stab="${k}">${icon(ic)}${l}</a>`).join("")}</nav>
    <div class="pk-stack" data-spane="general" hidden><div class="pk-grid pk-grid--l">
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Allgemein</h2></div>
        <form class="pk-stack" data-general novalidate>${formError()}
          <div class="pk-stack"><h3 class="pk-panel__title">Instanz</h3><div class="pk-form">
          ${field({ name: "instance", label: "Instanzname / Kunde", value: g.instance, placeholder: "z. B. Muster GmbH", hint: "Steht oben in der Leiste, in Benachrichtigungen und bei der Zentrale." })}
          ${field({ name: "public_url", label: "Öffentliche Adresse für Agents", value: g.public_url, mono: true, placeholder: origin, hint: "So erreichen Agents diesen Server, z. B. https://monitoring.kunde.de:8443. Leer = Adresse aus dem Browser." })}
          </div></div>
          <div class="pk-stack"><h3 class="pk-panel__title">Datenhaltung</h3><div class="pk-form">
          ${field({ name: "retention_raw_days", label: "Rohdaten (Tage)", type: "number", min: 1, value: g.retention_raw_days, hint: "Jeder einzelne Messwert." })}
          ${field({ name: "retention_5m_days", label: "5-Minuten-Werte (Tage)", type: "number", min: 1, value: g.retention_5m_days })}
          ${field({ name: "retention_1h_days", label: "Stundenwerte (Tage)", type: "number", min: 1, value: g.retention_1h_days, hint: "Für „1 Jahr“: mindestens 366." })}
          ${field({ name: "retention_event_days", label: "Ereignisse (Tage)", type: "number", min: 7, value: g.retention_event_days, hint: "Ältere werden gelöscht." })}
          ${field({ name: "retention_alert_days", label: "Alarme (Tage)", type: "number", min: 90, value: g.retention_alert_days, hint: "Nur beendete. Berichte reichen höchstens so weit zurück." })}
          </div></div>
          <div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">System</h2></div>
        <dl class="pk-kv">
          <div><dt>Version</dt><dd>PK95 Monitoring ${esc(sys.version)} ${sys.demo ? pill("Demo", "yellow") : ""}</dd></div>
          <div><dt>Instanz</dt><dd data-sys-instance>${esc(sys.instance || "—")}</dd></div>
          <div><dt>Läuft seit</dt><dd>${sys.started ? `${esc(fmtTime(sys.started, true))} <span class="pk-muted">(${esc(fmtUptime(nowSec() - sys.started))})</span>` : "—"}</dd></div>
          <div><dt>Geräte</dt><dd>${esc(fmtNum(sys.devices, 0))}</dd></div>
          <div><dt>Messreihen</dt><dd>${esc(fmtNum(sys.series, 0))}</dd></div>
          <div><dt>Datenbank</dt><dd>${esc(fmtBytes(sys.db_size))}</dd></div>
          <div><dt>Datenverzeichnis</dt><dd class="pk-mono">${esc(sys.data_dir || "—")}</dd></div>
        </dl></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Abmeldung</h2></div>
        <p class="pk-muted">Wann eine Anmeldung von selbst endet. Zwei Minuten vorher fragt die Oberfläche nach.</p>
        <form class="pk-stack" data-sessions novalidate>${formError()}<div class="pk-form">
          ${field({ name: "idle_minutes", label: "Ohne Benutzung abmelden nach", type: "select", value: sess.idle_minutes, options: times([15, 30, 60, 120, 240, 480], sess.idle_minutes, 1), hint: "Dass sich eine Seite selbst aktualisiert, zählt nicht als Benutzung." })}
          ${field({ name: "max_hours", label: "Höchstens angemeldet", type: "select", value: sess.max_hours, options: times([8, 12, 24, 72, 168], sess.max_hours, 60), hint: "Danach ist eine neue Anmeldung nötig, auch bei Benutzung. Für eine dauerhafte Anzeige beides auf „Nie“ stellen." })}
        </div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
    </div></div>
    <div class="pk-stack" data-spane="notify" hidden>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Benachrichtigungen</h2></div>
        <p class="pk-muted">Wohin Alarme geschickt werden. Mehrere Wege gleichzeitig sind möglich; „Testnachricht senden“ prüft die Eingaben, ohne zu speichern.</p>
        <form class="pk-stack" data-notify novalidate>${formError()}
          <div class="pk-form">
            ${field({ name: "min_severity", label: "Melden ab", type: "select", value: n.min_severity || "warning", options: [["info", "Alles – auch „Wieder OK“ und Systemmeldungen"], ["warning", "Warnungen und kritische Alarme"], ["critical", "Nur kritische Alarme"]], wide: true, hint: "Gilt für Systemmeldungen und – solange es keine Benachrichtigungsregeln gibt – für alle Alarme." })}
          </div>
          <div class="pk-stack"><h3 class="pk-panel__title">E-Mail</h3><div class="pk-form">
            ${field({ name: "mail_enabled", label: "Per E-Mail", type: "checkbox", value: n.mail_enabled, wide: true })}
            ${field({ name: "mail_via", label: "Verschicken über", type: "select", value: n.mail_via || "smtp", options: [["smtp", "Mailserver (SMTP)"], ["graph", "Microsoft 365"]], wide: true })}
            <div class="pk-form pk-form__wide" data-via="smtp">
            ${field({ name: "smtp_host", label: "SMTP-Server", value: n.smtp_host, mono: true, placeholder: "smtp.example.org" })}
            ${field({ name: "smtp_port", label: "Port", type: "number", value: n.smtp_port || 587 })}
            ${field({ name: "smtp_security", label: "Verschlüsselung", type: "select", value: n.smtp_security || "starttls", options: [["starttls", "STARTTLS (587)"], ["tls", "TLS (465)"], ["none", "keine"]] })}
            ${field({ name: "smtp_user", label: "Benutzer", value: n.smtp_user })}
            ${field({ name: "smtp_password", label: "Passwort", type: "password", placeholder: has("smtp_password") ? "unverändert (gleicher Server und Port)" : "" })}
            </div>
            <div class="pk-form__wide pk-stack mo-graph" data-via="graph" data-graph>${graphHTML(n)}</div>
            ${field({ name: "mail_from", label: "Absender", value: n.mail_from, placeholder: "monitoring@example.org" })}
            ${field({ name: "mail_to", label: "Empfänger", value: n.mail_to, placeholder: "ich@example.org, …", wide: true })}
            ${field({ name: "mail_links", label: "Knopf „Im Monitoring ansehen“ in Mails", type: "checkbox", value: n.mail_links, wide: true, hint: "Nur einschalten, wenn die Empfänger sich hier anmelden können." })}
          </div></div>
          <div class="pk-stack"><h3 class="pk-panel__title">Push</h3><div class="pk-form">
            ${field({ name: "hook_enabled", label: "Per Push (ntfy, Gotify, Webhook)", type: "checkbox", value: n.hook_enabled, wide: true })}
            ${field({ name: "hook_kind", label: "Art", type: "select", value: n.hook_kind || "ntfy", options: [["ntfy", "ntfy"], ["gotify", "Gotify"], ["json", "Webhook (JSON)"]] })}
            ${field({ name: "hook_url", label: "URL", value: n.hook_url, mono: true, placeholder: "https://ntfy.sh/mein-thema", wide: true })}
            ${field({ name: "hook_token", label: "Token (optional)", type: "password", placeholder: has("hook_token") ? "unverändert (gleiche Adresse)" : "" })}
          </div></div>
          <div class="pk-stack"><h3 class="pk-panel__title">Telegram</h3><div class="pk-form">
            ${field({ name: "telegram_enabled", label: "Per Telegram", type: "checkbox", value: n.telegram_enabled, wide: true, hint: "Bot bei @BotFather anlegen (/newbot), dem Bot eine Nachricht schreiben oder ihn in die Gruppe aufnehmen – dann „Chat-ID ermitteln“." })}
            ${field({ name: "telegram_token", label: "Bot-Token", type: "password", mono: true, placeholder: has("telegram_token") ? "unverändert" : "123456789:AA…", wide: true })}
            ${field({ name: "telegram_chat", label: "Chat-ID", value: n.telegram_chat, mono: true, placeholder: "z. B. 123456789 oder -100…", button: "Chat-ID ermitteln", wide: true, hint: "Person, Gruppe oder Kanal (@kanalname). Gruppen-IDs beginnen mit einem Minus." })}
            ${field({ type: "html", name: "telegram_found", wide: true, html: `<div data-tg-chats></div>` })}
          </div></div>
          <div class="pk-actions pk-actions--end"><button class="pk-btn pk-btn--plain" type="button" data-test>Testnachricht senden</button><button class="pk-btn" type="submit">Speichern</button></div>
        </form></div>
      <div data-nrules>${loadingPanel()}</div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Monatsbericht</h2></div>
        <p class="pk-muted">Am Monatsersten um 6 Uhr geht der Verfügbarkeitsbericht des Vormonats per E-Mail raus – mit Übersicht, den Geräten mit Ausfällen oder Alarmen und der vollständigen Liste als CSV-Anhang. Verschickt wird über den SMTP-Server oben, auch wenn E-Mail-Benachrichtigungen aus sind.</p>
        <form class="pk-stack" data-reportset novalidate>${formError()}<div class="pk-form">
          ${field({ name: "enabled", label: "Monatsbericht per E-Mail verschicken", type: "checkbox", value: rpt.enabled, wide: true })}
          ${field({ name: "mail_to", label: "Empfänger", value: rpt.mail_to, wide: true, placeholder: n.mail_to || "chef@example.org, it@example.org", hint: "Mehrere mit Komma trennen. Leer = die Empfänger der Benachrichtigungen." })}
        </div><div class="pk-actions pk-actions--end">
          <a class="pk-btn pk-btn--plain" href="/api/report/mail" target="_blank" rel="noopener">${icon("eye")} Vorschau (Vormonat)</a>
          <button class="pk-btn pk-btn--plain" type="button" data-report-send>${icon("bell")} Jetzt senden (Vormonat)</button><button class="pk-btn" type="submit">Speichern</button></div></form></div>
    </div>
    <div class="pk-stack" data-spane="agents" hidden>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Agents</h2></div>
        <form class="pk-stack" data-agentset novalidate>${formError()}
          <div class="pk-stack"><h3 class="pk-panel__title">Aktualisierung</h3>
          ${field({ name: "auto_update", label: "Agents automatisch aktualisieren", type: "checkbox", value: agc.auto_update, hint: "Ältere Agents laden die Version dieses Servers, prüfen sie und starten neu – zuerst zwei je Betriebssystem, die übrigen, wenn sie dort 30 Minuten läuft. Startet sie nicht richtig, kehrt der Agent zur bisherigen Version zurück." })}
          </div>
          <div class="pk-stack"><h3 class="pk-panel__title">Windows- und Linux-Updates</h3>
          <p class="pk-muted">Ob ausstehende Updates überwacht werden, stellst du auf der Seite <a href="/updates" data-go>Updates</a> unter „Überwachung einstellen“ ein.</p></div>
          <div class="pk-stack"><h3 class="pk-panel__title">Dienste auf allen Agents überwachen</h3>
          <p class="pk-muted">Gilt für jeden Agent des jeweiligen Systems, auf dem es passende Dienste gibt. Überwacht wird jeder passende Dienst, der läuft oder automatisch startet; er muss laufen. Ein Eintrag pro Zeile, <code>*</code> steht für beliebige Zeichen – z. B. <code>veeam*</code> für alles von Veeam. Verglichen wird mit dem Dienstnamen und dem Anzeigenamen. Ausnahmen trägst du am Gerät unter „Diese Dienste ignorieren“ ein.</p>
          <div class="pk-form">
            ${field({ name: "windows_services", label: "Windows", type: "textarea", mono: true, rows: 4, value: (agc.windows_services || []).join("\n"), placeholder: "veeam*\nMSSQL$*\nSpooler" })}
            ${field({ name: "linux_services", label: "Linux", type: "textarea", mono: true, rows: 4, value: (agc.linux_services || []).join("\n"), placeholder: "veeam*\nssh\npostgresql*" })}
          </div></div>
          <div class="pk-actions pk-actions--end"><a class="pk-btn pk-btn--plain" href="/agents" data-go>Agents installieren und verwalten</a><button class="pk-btn" type="submit">Speichern</button></div></form></div>

    </div>
    <div class="pk-stack" data-spane="backup" hidden><div data-srvbackup>${loadingPanel()}</div></div>
    <div class="pk-stack" data-spane="update" hidden><div data-update>${loadingPanel()}</div></div>
    <div class="pk-stack" data-spane="api" hidden><div class="pk-grid pk-grid--l">
      <div class="pk-panel pk-panel--flush"><div class="pk-panel__head"><h2 class="pk-panel__title">API-Token</h2><div class="pk-actions"><button class="pk-btn" type="button" data-tok-add>${icon("plus")} Token erstellen</button></div></div>
        <p class="mo-none">Für eine Zentrale oder andere Programme: nur lesender Zugriff auf Zusammenfassung, Geräte und Alarme.</p>
        <div data-tokens></div>
        <div class="pk-panel__foot pk-stack"><b>Beispiel</b>${codeBlock(`curl -s -H "Authorization: Bearer <TOKEN>" ${origin}/api/v1/summary`)}
          <p class="pk-muted pk-small">Weitere Endpunkte: <code>/api/v1/devices</code>, <code>/api/v1/devices/&lt;id&gt;</code>, <code>/api/v1/alerts?state=active</code>. Bei selbst signiertem Zertifikat curl mit <code>-k</code> oder <code>--cacert</code> aufrufen.</p></div></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Zentrale</h2></div>
        <p class="pk-muted">Optional: Die Zusammenfassung regelmäßig an eine zentrale Instanz schicken – praktisch, wenn diese den Server nicht direkt erreicht.</p>
        <form class="pk-stack" data-central novalidate>${formError()}<div class="pk-form">
          ${field({ name: "enabled", label: "Zusammenfassung an die Zentrale senden", type: "checkbox", value: cen.enabled, wide: true })}
          ${field({ name: "url", label: "URL der Zentrale", value: cen.url, mono: true, wide: true, placeholder: "https://zentrale.example.org/api/push" })}
          ${field({ name: "token", label: "Token", type: "password", mono: true, placeholder: cen.has_token ? "unverändert (gleiche Adresse)" : "", hint: "Wird als Bearer-Token mitgeschickt." })}
          ${field({ name: "interval", label: "Alle (Minuten)", type: "number", min: 1, value: cen.interval || 5 })}
          ${field({ name: "thresholds", label: "Schwellwerte der Zentrale übernehmen", type: "checkbox", value: cen.thresholds, wide: true, hint: "PK95 Zentrale kann Schwellwerte für alle Kunden vorgeben. Was hier im Monitoring eingestellt ist, geht immer vor." })}
          ${field({ name: "details", label: "Checks und Messwerte übermitteln", type: "checkbox", value: cen.details, wide: true, hint: "Alle Checks mit CPU, Arbeitsspeicher, Festplatten usw. sind dann auch in PK95 Zentrale zu sehen, ohne Zugriff auf dieses Monitoring. Ohne Haken gehen nur Zustand, Auslastung und Alarme der Geräte dorthin." })}
        </div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
      <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Lebenszeichen</h2></div>
        <p class="pk-muted">Optional: Ruft regelmäßig eine Adresse außerhalb auf, z. B. bei PK95 Uptime, Uptime Kuma oder healthchecks.io. Fällt das Monitoring selbst aus, bleiben die Aufrufe aus, und der andere Dienst schlägt Alarm.</p>
        <form class="pk-stack" data-heartbeat novalidate>${formError()}<div class="pk-form">
          ${field({ name: "enabled", label: "Lebenszeichen senden", type: "checkbox", value: hbt.enabled, wide: true })}
          ${field({ name: "url", label: "Adresse", value: hbt.url, mono: true, wide: true, placeholder: "https://uptime.example.org/api/push/TOKEN", hint: "Wird mit GET aufgerufen, solange die Abfragen laufen und die Datenbank beschreibbar ist." })}
          ${field({ name: "interval", label: "Alle (Minuten)", type: "number", min: 1, max: 60, value: hbt.interval || 1, hint: "Beim anderen Dienst mindestens das Doppelte als Wartezeit einstellen." })}
        </div><div data-hb-state>${heartbeatState(hbt)}</div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
      <div class="pk-panel pk-stack" data-aisetup></div>
    </div></div>
    <div class="pk-stack" data-spane="ai" hidden></div>
    <div class="pk-stack" data-spane="users" hidden>${loadingPanel()}</div>
    <div class="pk-stack" data-spane="account" hidden>${accountPane(pks)}</div>`;
  // tabs: #notify, #thresholds … in the address (shareable, survives a reload)
  const stabs = qsa("[data-stab]", el);
  const showTab = (k) => {
    if (!tabs.some(([x]) => x === k)) k = "general";
    stabs.forEach((b) => {
      const on = b.dataset.stab === k;
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
      if (on) b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.offsetLeft - 40; // on a phone the bar scrolls
    });
    qsa("[data-spane]", el).forEach((p) => { p.hidden = p.dataset.spane !== k; });
    history.replaceState({}, "", location.pathname + (k === "general" ? "" : "#" + k));
  };
  stabs.forEach((b) => b.onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab or window
    e.preventDefault(); e.stopPropagation();
    showTab(b.dataset.stab);
  });
  showTab(location.hash.slice(1));

  // Allgemein
  formSubmit(qs("[data-general]", el), async (v) => {
    const r = await PUT("/api/settings", { general: { instance: v.instance.trim(), public_url: v.public_url.trim(), retention_raw_days: v.retention_raw_days, retention_5m_days: v.retention_5m_days, retention_1h_days: v.retention_1h_days,
      retention_event_days: v.retention_event_days, retention_alert_days: v.retention_alert_days } });
    const inst = (r.general || {}).instance ?? v.instance.trim();
    setInstance(inst);
    qs("[data-sys-instance]", el).textContent = inst || "—";
    toast("Gespeichert.");
  }, "general");

  // Abmeldung
  formSubmit(qs("[data-sessions]", el), async (v) => {
    await PUT("/api/settings", { sessions: { idle_minutes: Number(v.idle_minutes), max_hours: Number(v.max_hours) } });
    toast("Gespeichert. Gilt sofort für alle Anmeldungen.");
    checkSession();
  }, "sessions");

  // Monatsbericht
  const rf = qs("[data-reportset]", el);
  formSubmit(rf, async (v) => { await PUT("/api/settings", { report: { enabled: v.enabled, mail_to: v.mail_to.trim() } }); toast("Gespeichert."); }, "report");
  qs("[data-report-send]", el).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(rf, null);
    try { await POST("/api/report/send", {}); toast("Monatsbericht verschickt."); }
    catch (err) { showErrors(rf, err); }
  });

  // Sicherung
  backupPanel(qs("[data-srvbackup]", el), () => token === pageToken).catch((e) => { qs("[data-srvbackup]", el).innerHTML = `<div class="pk-panel">${esc(e.message)}</div>`; });

  // Aktualisierung
  updatePanel(qs("[data-update]", el), () => token === pageToken).catch((e) => { qs("[data-update]", el).innerHTML = `<div class="pk-panel">${esc(e.message)}</div>`; });

  // Benachrichtigungsregeln
  notifyRulesPanel(qs("[data-nrules]", el)).catch((e) => { qs("[data-nrules]", el).innerHTML = `<div class="pk-panel">${esc(e.message)}</div>`; });

  // Benachrichtigungen
  const nf = qs("[data-notify]", el);
  const nv = () => { const v = formValues(nf); delete v.tg_pick; delete v.graph_want; v.smtp_port = Number(v.smtp_port) || 587; return { notify: v }; };
  const drawGraph = bindMail(nf, n);
  nf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(nf, null); const r = await busy(qs('button[type="submit"]', nf), () => PUT("/api/settings", nv())); saved(nf); if (r && r.notify) drawGraph(r.notify); toast("Gespeichert."); } catch (err) { showErrors(nf, stripErr(err, "notify")); } };
  const tgBtn = qs('[data-fbtn="telegram_chat"]', el), tgBox = qs("[data-tg-chats]", el);
  tgBtn.onclick = () => run(tgBtn, async () => {
    showErrors(nf, null);
    tgBox.innerHTML = "";
    let r;
    try { r = await POST("/api/settings/telegram/chats", { token: qs('[name="telegram_token"]', nf).value }); }
    catch (err) { showErrors(nf, err); return; }
    const chats = r.chats || [];
    const set1 = (c) => { qs('[name="telegram_chat"]', nf).value = String(c.id); qs('[name="telegram_enabled"]', nf).checked = true; tgBox.innerHTML = ""; toast(`Chat „${c.title || c.id}“ übernommen – jetzt speichern.`); };
    if (!chats.length) {
      tgBox.innerHTML = callout("yellow", "Noch keine Nachricht an den Bot", "Schreib dem Bot in Telegram etwas (z. B. /start). Für eine Gruppe: Bot hinzufügen und dort eine Nachricht schreiben. Dann noch einmal „Chat-ID ermitteln“.");
      return;
    }
    if (chats.length === 1) { set1(chats[0]); return; }
    const kind = { private: "Person", group: "Gruppe", supergroup: "Gruppe", channel: "Kanal" };
    tgBox.innerHTML = `<div class="pk-label">Welcher Chat?</div><div class="pk-stack">${chats.map((c, i) => `<label class="pk-check"><input type="radio" name="tg_pick" value="${i}"><span>${esc(c.title || String(c.id))}<small>${esc(kind[c.type] || c.type)} · <span class="pk-mono">${esc(c.id)}</span></small></span></label>`).join("")}</div>`;
    qsa('[name="tg_pick"]', tgBox).forEach((x) => x.onchange = () => set1(chats[+x.value]));
  });
  qs("[data-test]", el).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(nf, null);
    try { await POST("/api/settings/test", nv()); toast("Testnachricht verschickt."); }
    catch (err) { showErrors(nf, stripErr(err, "notify")); }
  });

  // API-Token
  const drawTokens = (list) => {
    qs("[data-tokens]", el).innerHTML = list.length ? `${tableOf("tokens", ["Name", "Token", "Erstellt", "Zuletzt benutzt"], list.map((t) => `<tr><td>${esc(t.name)}</td><td data-label="Token" class="pk-mono pk-small">${esc(t.prefix || "")}…</td>
        <td data-label="Erstellt" class="pk-nowrap" data-value="${t.created}">${esc(fmtTime(t.created, true))}</td><td data-label="Zuletzt benutzt" class="pk-nowrap" data-value="${t.last_used || 0}">${t.last_used ? esc(fmtAgo(t.last_used)) : '<span class="pk-muted">nie</span>'}</td>
        <td class="pk-table__act"><button class="pk-iconbtn pk-iconbtn--red" type="button" data-pk-tip="Löschen" aria-label="Token ${esc(t.name)} löschen" data-tok-del="${esc(t.id)}">${icon("trash")}</button></td></tr>`))}` : `<p class="mo-none">Noch kein API-Token.</p>`;
    qsa("[data-tok-del]", el).forEach((b) => b.onclick = async () => {
      const t = list.find((x) => String(x.id) === b.dataset.tokDel);
      if (await confirmDialog({ title: `Token „${t ? t.name : ""}“ löschen?`, text: "Programme, die ihn benutzen, bekommen danach keinen Zugriff mehr.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/tokens/${enc(b.dataset.tokDel)}`); drawTokens((await GET("/api/tokens")).tokens || []); }, "Token gelöscht.");
    });
  };
  drawTokens(tok.tokens || []);
  qs("[data-tok-add]", el).onclick = () => formDialog({
    title: "API-Token erstellen", button: "Erstellen", cls: "",
    text: "Der Token erlaubt nur lesenden Zugriff auf die externe API (/api/v1/…).",
    fields: [{ name: "name", label: "Name", required: true, placeholder: "z. B. Zentrale", wide: true }],
    submit: async (v) => {
      const r = await POST("/api/tokens", { name: v.name.trim() });
      drawTokens((await GET("/api/tokens")).tokens || []);
      setTimeout(() => {
        const d = openDialog(dialogHTML({ title: `API-Token „${r.name || v.name}“`,
          body: `<p class="pk-muted">Kopiere ihn jetzt – er wird nur dieses eine Mal angezeigt und lässt sich nicht wieder abrufen.</p>${codeBlock(r.token || "")}${callout("yellow", "Wie ein Passwort behandeln", "Wer den Token hat, sieht alle Geräte, Zustände und Alarme dieser Instanz.")}`,
          foot: `<button class="pk-btn" type="button" data-pk-close>Fertig</button>` }));
        qs("[data-pk-copy]", d).focus();
      }, 0);
    },
  });

  // Zentrale
  formSubmit(qs("[data-central]", el), async (v) => {
    await PUT("/api/settings", { central: { enabled: v.enabled, url: v.url.trim(), token: v.token, interval: v.interval || 5, thresholds: v.thresholds, details: v.details } });
    qs('[name="token"]', el).value = "";
    toast("Gespeichert.");
  }, "central");

  // Lebenszeichen: the server calls within 30 seconds after a change
  const hbForm = qs("[data-heartbeat]", el);
  formSubmit(hbForm, async (v) => {
    const r = await PUT("/api/settings", { heartbeat: { enabled: v.enabled, url: v.url.trim(), interval: v.interval || 1 } });
    qs("[data-hb-state]", hbForm).innerHTML = heartbeatState(r.heartbeat || {});
    toast(v.enabled ? "Gespeichert. Das erste Lebenszeichen geht in spätestens 30 Sekunden hinaus." : "Gespeichert.");
  }, "heartbeat");

  // Agents
  formSubmit(qs("[data-agentset]", el), async (v) => {
    const lines = (x) => String(x || "").split(/\n+/).map((y) => y.trim()).filter(Boolean);
    await PUT("/api/settings", { agent: { auto_update: v.auto_update, windows_services: lines(v.windows_services), linux_services: lines(v.linux_services) } });
    toast("Gespeichert – gilt ab dem nächsten Bericht der Agents.");
  }, "agent");

  // KI
  aiSettingsPane(qs('[data-spane="ai"]', el), ai, set);
  const aiSetup = (st) => aiSetupPanel(qs("[data-aisetup]", el), st, async () => {
    const now = await GET("/api/ai");
    if (!!now.token !== tabs.some(([k]) => k === "ai") && !unsaved()) return render(); // the tab comes or goes
    aiSetup(now); aiSettingsPane(qs('[data-spane="ai"]', el), now, await GET("/api/settings"));
  });
  aiSetup(ai);

  // Benutzer, Konto
  usersPanel(qs('[data-spane="users"]', el)).catch((e) => { qs('[data-spane="users"]', el).innerHTML = callout("red", "Die Benutzer konnten nicht geladen werden", esc(e.message)); });
  bindAccount(el, pks);
};

render();
