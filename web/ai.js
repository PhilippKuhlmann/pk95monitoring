// Unusual values (found by the server without any AI) and the AI analyses: preview, log, settings.
// Everything the AI wrote is text from outside: it is escaped and marked as written by an AI.
"use strict";

Object.assign(ICONS, {
  trend: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941",
  sparkles: "M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z",
});

// fmtCost: "0,14 Cent", "1,20 €".
const fmtCost = (v) => (!isNum(v) ? "—" : v === 0 ? "0" + NNBSP + "€" : v < 0.01 ? (v * 100).toFixed(v < 0.0001 ? 3 : 2).replace(".", ",") + NNBSP + "Cent" : v.toFixed(2).replace(".", ",") + NNBSP + "€");
const fmtTokens = (n) => fmtNum(n || 0, 0);

// ---------- unusual values ----------
const ANOMALY_DAYS = [[7, "7 Tage"], [30, "30 Tage"], [180, "180 Tage"]];
const hm = (ts) => fmtTime(ts).slice(-5);
// anomalySpan: "01:00 – 05:00" below the heading of its day.
const anomalySpan = (a) => (a.kind === "day" ? "ganzer Tag" : `${hm(a.started)} – ${dayLabel(a.started) === dayLabel(a.ended - 1) ? hm(a.ended) : fmtTime(a.ended)}`);
// anomalyTimes: how many times the usual value, "57-mal so viel wie üblich".
function anomalyTimes(a) {
  if (!(a.usual > 0)) return "";
  const f = a.value / a.usual;
  return f >= 1.95 ? `${fmtNum(f, f < 10 ? 1 : 0)}-mal so viel` : `${fmtNum((f - 1) * 100, 0)}${NNBSP}% mehr`;
}
// joinDays puts the total of a day into the line with the hours of the same series on that day.
function joinDays(list) {
  const key = (a) => [a.device_id, a.metric, a.instance, dayLabel(a.started)].join("\n");
  const hours = new Map(list.filter((a) => a.kind === "hours").map((a) => [key(a), a]));
  return list.filter((a) => {
    const h = a.kind === "day" && hours.get(key(a));
    if (h) h.day = a;
    return !h;
  });
}
const AI_OPEN = { queued: "Wartet auf den KI-Zusatz", running: "KI arbeitet" };
const AI_HEADS = /^(Was ist aufgefallen|Was ist passiert|Wahrscheinliche Ursache|Was dafür spricht|Das kannst du (?:prüfen|tun)):?$/;
// aiText shows a text of the AI: escaped, its headings bold.
const aiText = (text) => `<div class="mo-ai__text">${String(text || "").trim().split("\n").map((l) => (AI_HEADS.test(l.trim()) ? `<b>${esc(l.trim())}</b>` : esc(l))).join("\n").replace(/\n+(<b>)/g, "\n\n$1").replace(/(<\/b>)\n+/g, "$1\n")}</div>`;
const aiNote = `<p class="pk-muted pk-small">${icon("sparkles", "mo-inline")}Von einer KI geschrieben und möglicherweise falsch. Maßgeblich sind die Messwerte.</p>`;

function anomalyRow(a, open, ai) {
  const x = a.analysis, busyAI = x && AI_OPEN[x.state], done = x && x.state === "done", on = x && !busyAI && open.has(a.id);
  const name = a.gone ? `<b>${esc(a.device)}</b> <span class="pk-muted">(gelöscht)</span>` : `<a href="${esc(checkPath(a.device_id, a.check_key))}" data-go>${oneName(a.device)}</a>`;
  const act = busyAI ? pill(busyAI, "blue", true)
    : x ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-an-open aria-expanded="${!!on}">${icon("sparkles")} ${done ? "Erklärung" : "Fehler"}</button>`
    : ai ? `<button class="pk-btn pk-btn--plain pk-btn--small mo-need-admin" type="button" data-an-ask>${icon("sparkles")} Erklären</button>` : "";
  return `<tr data-an="${a.id}"><td>${name}${oneLine(a.check_name)}</td>
    ${td("Messwert", esc(a.label.replace(/, ganzer Tag$/, "")))}${td("Zeit", esc(anomalySpan(a)), "pk-nowrap")}
    ${td("Wert", `<b>${esc(fmtVal(a.value, a.unit))}</b>${anomalyTimes(a) ? `<small>${esc(anomalyTimes(a))}</small>` : ""}`, "pk-table__num")}
    ${td("Üblich", `${esc(fmtVal(a.usual, a.unit))}<small>bisher höchstens ${esc(fmtVal(a.high, a.unit))}</small>`, "pk-table__num")}
    ${td("Ganzer Tag", a.day ? `${esc(fmtVal(a.day.value, a.day.unit))}<small>statt ${esc(fmtVal(a.day.usual, a.day.unit))}</small>` : DASH, "pk-table__num pk-col-1280")}
    <td class="pk-table__act">${act}</td></tr>
    ${x && !busyAI ? `<tr data-an-more${on ? "" : " hidden"}><td colspan="7"><div class="pk-stack">${done ? aiText(x.text) + aiNote : callout("yellow", "Keine Erklärung", esc(x.error || ""))}
      <div class="pk-actions mo-need-admin"><a class="pk-btn pk-btn--plain pk-btn--small" href="/ai#${x.id}" data-go>Was wurde gesendet?</a>${ai ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-an-ask>Noch einmal fragen</button>` : ""}</div></div></td></tr>` : ""}`;
}

PAGES["/anomalies"] = async (el, token) => {
  const q = Number(new URLSearchParams(location.search).get("days"));
  let days = ANOMALY_DAYS.some(([d]) => d === q) ? q : 7, timer = 0;
  const open = new Set(); // ids whose explanation is shown
  el.innerHTML = pageHead("Auffälligkeiten", "Werte, die deutlich über dem liegen, was zu dieser Uhrzeit üblich ist. Das Monitoring vergleicht dafür stündlich mit den vergangenen Wochen. Auffällig heißt nicht defekt, deshalb gibt es dafür keinen Alarm.",
    `<div class="pk-segments" role="group" aria-label="Zeitraum">${ANOMALY_DAYS.map(([d, l]) => `<button type="button" data-days="${d}" aria-pressed="${d === days}">${l}</button>`).join("")}</div>`) + `<div data-list>${loadingPanel()}</div>`;
  const box = qs("[data-list]", el);
  const draw = (r) => {
    const list = joinDays(r.anomalies);
    const learning = r.total > 0 && r.series < r.total;
    const state = !r.last ? "Die erste Prüfung läuft gleich." : `Zuletzt geprüft ${esc(fmtTime(r.last))}, ${plural(r.series, "Messreihe", "Messreihen")}${learning ? ` von ${r.total}` : ""}.`;
    box.innerHTML = `<div class="pk-stack">${r.last && !r.series ? callout("", "Das Monitoring lernt noch", "Es braucht etwa eine Woche Messwerte, um zu wissen, was üblich ist.") : ""}
      ${list.length ? listPanel("", "", `<div class="pk-tablewrap"><table class="pk-table pk-table--stack mo-anomalies"><thead><tr><th>Gerät</th><th>Messwert</th><th>Zeit</th><th class="pk-table__num">Höchster Wert</th><th class="pk-table__num">Üblich</th><th class="pk-table__num pk-col-1280">Ganzer Tag</th><th><span class="pk-sr">Erklärung</span></th></tr></thead>
        ${groupBy(list, (a) => dayLabel(a.started)).map(([l, g]) => `<tbody><tr class="pk-table__folder"><th colspan="7" scope="rowgroup">${esc(l)}</th></tr>${g.map((a) => anomalyRow(a, open, r.ai)).join("")}</tbody>`).join("")}</table></div>`, `${state}${r.capped ? " Es gibt noch mehr, gezeigt werden die neuesten 1000." : ""}`)
        : `<div class="pk-panel">${empty("Nichts Auffälliges", state, "", "trend")}</div>`}</div>`;
    const ids = new Map(list.map((a) => [String(a.id), a]));
    const rowOf = (b) => { const tr = b.closest("tr"); return tr.dataset.an ? tr : tr.previousElementSibling; };
    qsa("[data-an-open]", box).forEach((b) => b.onclick = () => {
      const tr = rowOf(b), id = Number(tr.dataset.an), on = !open.has(id);
      if (on) open.add(id); else open.delete(id);
      b.setAttribute("aria-expanded", on);
      tr.nextElementSibling.hidden = !on;
    });
    qsa("[data-an-ask]", box).forEach((b) => b.onclick = () => {
      const a = ids.get(rowOf(b).dataset.an);
      run(b, () => askAI(a, () => { open.add(a.id); return load(); }));
    });
    clearTimeout(timer);
    if (list.some((a) => a.analysis && AI_OPEN[a.analysis.state])) timer = setTimeout(() => { if (token === pageToken) load().catch(() => {}); }, 2000);
  };
  const load = async () => {
    const want = days, r = await GET(`/api/anomalies?days=${want}`);
    if (token === pageToken && want === days) keepView(box, () => draw(r));
  };
  qsa("[data-days]", el).forEach((b) => b.onclick = () => {
    days = Number(b.dataset.days);
    qsa("[data-days]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    history.replaceState({}, "", "/anomalies" + (days === 7 ? "" : `?days=${days}`));
    load().catch(toastErr);
  });
  await load();
  every(60000, token, load);
};

// ---------- review of everything ----------
const REVIEW_HEADS = { "Das läuft gut": "green", "Darum solltest du dich kümmern": "red", "Im Auge behalten": "yellow", "Das lässt sich nicht beurteilen": "" };
// reviewText shows a review: a card per part, and behind each point the facts it names as links. A
// point of the first three parts without a known fact says so.
function reviewText(text, refs = {}) {
  const parts = [];
  for (const raw of String(text || "").split("\n")) {
    const l = raw.trim(), head = l.replace(/^[#*\s]+|[:*\s]+$/g, "");
    if (!l) continue;
    if (Object.hasOwn(REVIEW_HEADS, head)) { parts.push([head, []]); continue; }
    if (!parts.length) parts.push(["", []]);
    const list = parts[parts.length - 1][1];
    if (/^[-•*]\s+/.test(l) || !list.length) list.push(l.replace(/^[-•*]\s+/, "")); else list[list.length - 1] += " " + l; // a line that goes on
  }
  const point = (t, head) => {
    const ids = [];
    const body = t.replace(/\s*\[([F\d,;\s]+)\]/g, (m, x) => { ids.push(...x.split(/[,;\s]+/).filter(Boolean)); return ""; });
    const known = [...new Set(ids)].filter((x) => Object.hasOwn(refs, x)), need = head && head !== "Das lässt sich nicht beurteilen";
    const chip = (x) => { const r = refs[x], own = /^\/(?![\/\\])/.test(r.link || ""); return own ? `<a class="pk-badge mo-ref" href="${esc(r.link)}" data-go data-ai-link data-pk-tip="${esc(r.text)}">${esc(x)}</a>` : `<span class="pk-badge" data-pk-tip="${esc(r.text)}">${esc(x)}</span>`; };
    return `<li>${esc(body)} ${known.map(chip).join(" ")}${need && !known.length ? `<span class="pk-badge pk-badge--yellow" data-pk-tip="Die KI nennt keinen Fakt, der das belegt.">ohne Beleg</span>` : ""}</li>`;
  };
  return parts.map(([head, list]) => `<div class="mo-review__part">${head ? `<h3>${pill(head, REVIEW_HEADS[head])}</h3>` : ""}<ul>${list.map((t) => point(t, head)).join("")}</ul></div>`).join("");
}
// reviewPanel is the latest review on the page "KI-Auswertung" with the button for a new one.
function reviewPanel(st) {
  const r = st.review, run = st.review_run, busyAI = run && AI_OPEN[run.state];
  const btn = busyAI ? pill(busyAI, "blue", true) : st.ready ? `<button class="pk-btn" type="button" data-ai-review>${icon("sparkles")} ${r ? "Neue Gesamtanalyse" : "Gesamtanalyse starten"}</button>` : "";
  return `<div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Gesamtanalyse</h2>${btn ? `<div class="pk-actions">${btn}</div>` : ""}</div>
    ${run && !busyAI ? callout("yellow", "Die letzte Gesamtanalyse hat nicht geklappt", esc(run.error || "")) : ""}
    ${r ? `<p class="pk-muted">Vom ${esc(fmtTime(r.finished || r.created, true))}, über die Zeit seit ${esc(fmtTime(r.from, true))}. Die Nummern führen zu den Fakten dahinter.</p><div class="mo-review">${reviewText(r.text, r.refs)}</div>${r.error ? callout("yellow", "", esc(r.error)) : ""}${aiNote}`
      : `<p class="pk-muted">Eine zweite Meinung zur ganzen Umgebung: Was läuft gut, worum solltest du dich kümmern, was solltest du im Auge behalten? Das Monitoring stellt dafür die Fakten der letzten 30 Tage zusammen: Ausfälle, offene Probleme, Sicherungen, Auslastung, Updates und Fristen.</p>`}</div>`;
}

// ---------- alerts ----------
// alertAIButton asks the AI about an alert or opens what it said; ai: an analysis can be started now.
// big = with its word (page of a check), else a symbol for the tables.
function alertAIButton(a, ai, big) {
  const x = a.analysis, run = x && AI_OPEN[x.state];
  if (!x && !ai) return "";
  const word = run || (!x ? "Erklären" : x.state === "done" ? "Erklärung" : "Erklärung: Fehler"), tip = run || (!x ? "Von der KI erklären lassen" : x.state === "done" ? "Erklärung der KI lesen" : "Die Erklärung hat nicht geklappt");
  const attrs = `type="button" data-ai-alert="${esc(a.id)}" data-pk-tip="${esc(tip)}"`, need = x ? "" : " mo-need-admin";
  return big ? `<button class="pk-btn pk-btn--plain${need}" data-fk="ai" ${attrs}>${icon("sparkles")} ${esc(word)}</button>`
    : `<button class="pk-iconbtn${x && x.state === "done" ? " mo-ai__has" : ""}${need}" ${attrs} aria-label="${esc(`${tip}: ${a.device_name} · ${a.check_name || a.check_key}`)}">${icon("sparkles")}</button>`;
}
// bindAlertAI binds these buttons below root; list are the alerts shown, after() draws them again.
function bindAlertAI(root, list, ai, after) {
  qsa("[data-ai-alert]", root).forEach((b) => b.onclick = (e) => {
    e.stopPropagation(); // the row is a link
    const a = list.find((x) => String(x.id) === b.dataset.aiAlert);
    if (!a) return;
    if (a.analysis) alertAIDialog(a, a.analysis, ai, after);
    else run(b, () => askAlertAI(a, after));
  });
}
const askAlertAI = (a, after) => askAI(a, (x) => { alertAIDialog(a, x, true, after); return after(); }, "alert");
// alertAIDialog shows what the AI wrote about an alert; while it works it waits for the answer.
function alertAIDialog(a, x, ai, after) {
  const d = openDialog(dialogHTML({ title: "Erklärung der KI", body: "<div data-ai-body></div>", foot: `<button class="pk-btn" type="button" data-pk-close>Schließen</button>` }), "pk-dialog--wide");
  const box = qs("[data-ai-body]", d);
  let timer = 0;
  d.addEventListener("close", () => clearTimeout(timer));
  const draw = () => {
    const busyAI = AI_OPEN[x.state];
    box.innerHTML = `<div class="pk-stack"><p>${esc(a.device_name)}: <b>${esc(a.check_key === "reach" ? "Erreichbarkeit" : a.check_name || a.check_key)}</b>, ${esc(alertWord(a))} seit ${esc(fmtTime(a.started, true))}</p>
      ${busyAI ? `<p aria-live="polite">${pill(busyAI, "blue", true)} Das dauert Sekunden bis wenige Minuten. Du kannst das Fenster schließen, die Erklärung steht danach beim Alarm.</p>` : x.state === "done" ? `${aiText(x.text)}${x.error ? callout("yellow", "", esc(x.error)) : ""}${aiNote}` : callout("yellow", "Keine Erklärung", esc(x.error || ""))}
      ${busyAI ? "" : `<div class="pk-actions mo-need-admin"><a class="pk-btn pk-btn--plain pk-btn--small" href="/ai#${x.id}" data-go data-ai-link>Was wurde gesendet?</a>${ai ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-ai-again>Noch einmal fragen</button>` : ""}</div>`}</div>`;
    closeOnLink(d);
    const again = qs("[data-ai-again]", box);
    if (again) again.onclick = () => run(again, async () => { d.close(); await askAlertAI(a, after); });
    if (busyAI && can("admin")) timer = setTimeout(poll, 2000);
  };
  const poll = async () => {
    try {
      const y = await GET(`/api/ai/analyses/${enc(x.id)}`);
      if (!d.open) return;
      if (y.state !== x.state) { x = y; draw(); if (!AI_OPEN[x.state]) Promise.resolve(after()).catch(() => {}); return; }
    } catch (e) { /* the next try */ }
    if (d.open) timer = setTimeout(poll, 2000);
  };
  draw();
}

// ---------- asking the AI ----------
// sentHTML shows a request: the data, the instructions and what the placeholders stand for.
const sentHTML = (messages, names, open = true) => {
  const data = messages.filter((m) => m.role !== "system"), inst = messages.filter((m) => m.role === "system");
  const more = (title, body, on) => `<details class="pk-more"${on ? " open" : ""}><summary>${icon("chevron-down")} ${title}</summary><div>${body}</div></details>`;
  return more("Diese Daten werden gesendet", data.map((m) => codeBlock(m.content)).join(""), open) + more("Anweisung an die KI", inst.map((m) => `<div class="mo-prewrap">${esc(m.content)}</div>`).join("")) +
    (names.length ? more(`${plural(names.length, "Platzhalter", "Platzhalter")} – die echten Namen bleiben hier`, factsHTML(names.map((n) => [n.key, esc(n.name)]))) : "");
};

// askAI shows the request about an anomaly or an alert (kind; null = the review) first and sends it when the
// person says so; after(analysis) follows.
async function askAI(a, after, kind = "anomaly") {
  const p = await GET(`/api/ai/preview?${a ? `${kind}=${enc(a.id)}` : "review=1"}`), left = p.left || [];
  const intro = !a ? "" : kind === "alert" ? `<p>${esc(a.device_name)}: <b>${esc(a.check_key === "reach" ? "Erreichbarkeit" : a.check_name || a.check_key)}</b>, ${esc(alertWord(a))} seit ${esc(fmtTime(a.started, true))}</p>`
    : `<p>${esc(a.device)}: <b>${esc(a.label)}</b>, ${esc(dayLabel(a.started))} ${esc(anomalySpan(a))}</p>`;
  const real = !p.placeholders.some((x) => /^(GERAET|GAST)_/.test(x.key));
  const d = openDialog(`<form method="dialog" novalidate>${dialogHTML({ title: a ? "Von der KI erklären lassen" : "Gesamtanalyse",
    body: `${intro}${formError()}
      ${left.length ? callout("yellow", "Ein Teil fehlt", `${esc(left.join(" und "))} ${kind === "alert" ? "darf laut Einstellungen nicht gesendet werden. Die KI sieht nur Check, Stufe, Zeiten und Messwerte." : "dürfen laut Einstellungen nicht gesendet werden. Die Analyse kann dazu nichts sagen."} <a href="/settings#ai" data-go data-ai-link>Einstellungen</a>`) : ""}
      ${factsHTML([["Geht an", `${esc(p.provider)}${p.region ? `, ${esc(p.region)}` : ""}`], ["Modell", esc(p.model.name)],
        ["Kosten", `höchstens ${esc(fmtCost(p.estimate))} <span class="pk-muted">(bis ${esc(fmtTokens(p.input_tokens))} Token hin, bis ${esc(fmtTokens(p.max_tokens))} zurück, ohne MwSt.)</span>`],
        ["Diesen Monat", `${esc(fmtCost(p.spent))} von ${esc(fmtCost(p.limit))} verbraucht`]])}
      ${real ? callout("yellow", "Mit echten Namen", "In den Einstellungen ist erlaubt, dass Gerätenamen gesendet werden. IP-Adressen bleiben ersetzt.") : ""}
      ${sentHTML(p.messages, p.placeholders)}`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-pk-close>Abbrechen</button><button class="pk-btn" type="submit">${icon("sparkles")} Senden</button>` })}</form>`, "pk-dialog--wide");
  const form = qs("form", d);
  closeOnLink(d);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { const x = await busy(qs('button[type="submit"]', form), () => POST("/api/ai/analyses", { preview: p.id })); d.close(); await after(x); }
    catch (err) { showErrors(form, err); }
  };
}

// closeOnLink: a link to a page of the app closes the dialog it is in.
const closeOnLink = (d) => qsa("[data-ai-link]", d).forEach((l) => l.addEventListener("click", () => d.close()));

// ---------- log ----------
const AI_STATES = { queued: ["Wartet", "blue"], running: ["Läuft", "blue"], done: ["Fertig", "green"], failed: ["Fehler", "red"], lost: ["Ohne Ergebnis", "yellow"] };
const aiState = (x) => pill(...(AI_STATES[x.state] || [x.state, ""]), !!AI_OPEN[x.state]);
const aiCost = (x) => (x.cost_estimated ? "bis " : "") + fmtCost(x.cost);

// aiStateNote says how the add-on is doing; here = the settings are on the same page.
function aiStateNote(st, here) {
  const set = here ? "" : `<a class="pk-btn pk-btn--plain pk-btn--small" href="/settings#ai" data-go>Einstellungen</a>`;
  if (state.demo) return callout("", "Beispiel", "In dieser Demo ist kein KI-Zusatz verbunden. So sieht das Protokoll aus, wenn einer läuft.");
  if (st.ready) return callout("green", "Bereit", `Verbunden mit dem KI-Zusatz ${esc(st.version || "")}. Gesendet wird nur, wenn ein Administrator bei einer <a href="/anomalies" data-go>Auffälligkeit</a> oder einem <a href="/alerts" data-go>Alarm</a> auf „Erklären“ klickt oder hier eine Gesamtanalyse startet.`, set);
  return callout(st.token ? "yellow" : "", st.token ? "Zurzeit nicht möglich" : "Kein KI-Zusatz verbunden", esc(st.problem || ""), set);
}

PAGES["/ai"] = async (el, token) => {
  let list = [], more = false, shown = 0, timer = 0;
  el.innerHTML = pageHead("KI-Auswertung", "Alles, was je an eine KI ging und was zurückkam: Wortlaut, Token und Kosten. Einträge lassen sich hier nicht ändern oder löschen.") + `<div class="pk-stack" data-ai>${loadingPanel()}</div>`;
  const box = qs("[data-ai]", el);
  const draw = (st) => {
    const m = st.month, part = st.limit > 0 ? m.cost / st.limit : 0;
    box.innerHTML = `${aiStateNote(st)}
      ${reviewPanel(st)}
      ${statTiles([["Kosten diesen Monat", fmtCost(m.cost), `von höchstens ${esc(fmtCost(st.limit))}`, part >= 1 ? "red" : part >= .8 ? "yellow" : "", "chart"],
        ["Anfragen", fmtTokens(m.requests), `diesen Monat, insgesamt ${esc(fmtTokens(st.total.requests))}`, "", "sparkles"],
        ["Token gesendet", fmtTokens(m.input), m.cached ? `davon ${esc(fmtTokens(m.cached))} vergünstigt` : "diesen Monat", "", "link"],
        ["Token empfangen", fmtTokens(m.output), "samt Nachdenken der KI", "", "download"]])}
      ${list.length ? listPanel("Protokoll", "", tableOf("ai", ["Anlass", "Zeit", "Modell@1280", "#Token gesendet@800", "#Token empfangen@800", "#Kosten", "Zustand"], list.map((x) => `<tr class="mo-rowlink" data-ai-id="${x.id}"><td><button class="pk-link" type="button" data-ai-open="${x.id}">${esc(x.title)}</button><small>gestartet von ${esc(x.created_by)}</small></td>
          ${td("Zeit", esc(fmtTime(x.created, true)), "pk-nowrap", x.created)}${td("Modell", esc(x.model.split("/").pop()), "pk-col-1280")}${td("Token gesendet", x.input ? esc(fmtTokens(x.input)) : DASH, "pk-table__num pk-col-800", x.input)}
          ${td("Token empfangen", x.output ? esc(fmtTokens(x.output)) : DASH, "pk-table__num pk-col-800", x.output)}${td("Kosten", esc(aiCost(x)), "pk-table__num pk-nowrap", x.cost)}${td("Zustand", aiState(x))}</tr>`), false),
          more ? `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-ai-more>Ältere laden</button>` : "Preise ohne MwSt., gerechnet mit der Preisliste von Hetzner. Maßgeblich ist deren Rechnung.")
        : `<div class="pk-panel">${empty("Noch keine Auswertung", "Hier steht jede Anfrage, sobald eine Auffälligkeit oder ein Alarm erklärt wurde.", `<a class="pk-btn pk-btn--plain" href="/anomalies" data-go>Zu den Auffälligkeiten</a>`, "sparkles")}</div>`}`;
    qsa("tr[data-ai-id]", box).forEach((tr) => tr.onclick = () => { if (!String(getSelection() || "")) show(Number(tr.dataset.aiId)); });
    const rev = qs("[data-ai-review]", box);
    if (rev) rev.onclick = () => run(rev, () => askAI(null, load));
    clearTimeout(timer);
    if (st.review_run && AI_OPEN[st.review_run.state]) timer = setTimeout(() => { if (token === pageToken) load().catch(() => {}); }, 3000);
    const b = qs("[data-ai-more]", box);
    if (b) b.onclick = () => run(b, async () => {
      const r = await GET(`/api/ai/analyses?before=${list[list.length - 1].id}`);
      list = [...list, ...r.analyses]; more = r.more;
      draw(st);
    });
  };
  const load = async () => {
    const [st, r] = await Promise.all([GET("/api/ai"), GET("/api/ai/analyses")]);
    if (token !== pageToken) return;
    const old = list.filter((x) => !r.analyses.some((y) => y.id === x.id) && r.analyses.length && x.id < r.analyses[r.analyses.length - 1].id); // pages loaded by hand stay
    if (!old.length) more = r.more;
    list = [...r.analyses, ...old];
    keepView(box, () => draw(st));
  };
  const show = async (id) => {
    if (shown) return;
    shown = id;
    try { aiEntryDialog(await GET(`/api/ai/analyses/${enc(id)}`), () => { shown = 0; }); }
    catch (e) { shown = 0; toastErr(e); }
  };
  await load();
  const at = Number(location.hash.slice(1));
  if (at) { history.replaceState({}, "", "/ai"); show(at); }
  every(15000, token, load);
};

// aiEntryDialog shows one request with every text as it was sent and received.
function aiEntryDialog(x, closed) {
  const a = x.facts || {}, more = (title, body) => `<details class="pk-more"><summary>${icon("chevron-down")} ${title}</summary><div>${body}</div></details>`;
  const raw = (s) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch (e) { return s; } };
  const d = openDialog(dialogHTML({ title: x.title, body: `
      ${x.text ? (a.review ? `<div class="mo-review">${reviewText(x.text, x.refs)}</div>` : aiText(x.text)) + aiNote : ""}${x.error ? callout("yellow", "", esc(x.error)) : ""}
      ${a.alert ? factsHTML([["Alarm", `<a href="${esc(checkPath(a.device_id, a.check_key))}" data-go data-ai-link>${esc(a.severity === "crit" ? "Kritisch" : "Warnung")}</a>`], ["Meldung", esc(a.message || "—")], ["Beginn", esc(fmtTime(a.started, true))], ["Ende", a.ended ? esc(fmtTime(a.ended, true)) : "war noch offen"]])
        : a.device_id ? factsHTML([["Messwert", `<a href="${esc(checkPath(a.device_id, a.check_key))}" data-go data-ai-link>${esc(fmtVal(a.value, a.unit))}</a>, üblich ${esc(fmtVal(a.usual, a.unit))}`], ["Zeitraum", `${esc(fmtTime(a.started, true))} bis ${esc(fmtTime(a.ended, true))}`]]) : ""}
      ${factsHTML([["Zustand", aiState(x)], ["Gestartet", `${esc(fmtTime(x.created, true))} von ${esc(x.created_by)}`], ["Modell", esc(x.model)], ["Dauer", x.duration_ms ? `${esc(fmtNum(x.duration_ms / 1000, 1))}${NNBSP}s` : "—"],
        ["Token gesendet", `${esc(fmtTokens(x.input))}${x.cached ? `, davon ${esc(fmtTokens(x.cached))} vergünstigt` : ""}`], ["Token empfangen", `${esc(fmtTokens(x.output))}${x.reasoning ? `, davon ${esc(fmtTokens(x.reasoning))} Nachdenken` : ""}`],
        ["Kosten", `${esc(aiCost(x))} <span class="pk-muted">(geschätzt waren höchstens ${esc(fmtCost(x.estimate))})</span>`]])}
      ${sentHTML(x.messages || [], x.placeholders || [], false).replace("werden gesendet", "wurden gesendet")}
      ${x.answer ? more("Antwort im Original", `<div class="mo-prewrap">${esc(x.answer)}</div>`) : ""}
      ${x.request ? more("Rohdaten der Anfrage", codeBlock(raw(x.request))) : ""}${x.response ? more("Rohdaten der Antwort", codeBlock(raw(x.response))) : ""}`,
    foot: `<button class="pk-btn" type="button" data-pk-close>Schließen</button>` }), "pk-dialog--wide");
  d.addEventListener("close", closed);
  closeOnLink(d);
}

// ---------- settings ----------
// aiSetupPanel (Einstellungen → API-Zugriff) connects the add-on.
function aiSetupPanel(box, st, redraw) {
  box.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">KI-Zusatz</h2>${st.token ? pill(st.connected ? "Verbunden" : st.seen ? "Meldet sich nicht" : "Noch nicht verbunden", st.connected ? "green" : "yellow") : pill("Nicht eingerichtet")}</div>
    <p class="pk-muted">Optional: ein eigener kleiner Container, der <a href="/anomalies" data-go>Auffälligkeiten</a> und Alarme von einer KI erklären lässt. Ohne ihn kann dieses Monitoring nichts an eine KI senden.</p>
    ${st.token ? factsHTML([["Token", `<span class="pk-mono">${esc(st.token)}…</span>`], ["Zuletzt gemeldet", st.seen ? esc(fmtAgo(st.seen)) : "nie"]]) : ""}
    <div class="pk-actions pk-actions--end">${st.token ? `<button class="pk-btn pk-btn--plain" type="button" data-ai-off>Trennen</button>` : ""}<button class="pk-btn${st.token ? " pk-btn--plain" : ""}" type="button" data-ai-new>${st.token ? "Neues Token" : "Einrichten"}</button></div>`;
  qs("[data-ai-new]", box).onclick = async (e) => {
    const b = e.currentTarget;
    if (st.token && !await confirmDialog({ title: "Neues Token erstellen?", text: "Das bisherige gilt dann nicht mehr. Der KI-Zusatz meldet sich erst wieder, wenn du das neue einträgst.", button: "Erstellen", tone: "" })) return;
    run(b, async () => { aiTokenDialog(await POST("/api/ai/token")); await redraw(); });
  };
  const off = qs("[data-ai-off]", box);
  if (off) off.onclick = async () => {
    if (await confirmDialog({ title: "KI-Zusatz trennen?", text: "Sein Token gilt dann nicht mehr. Bisherige Auswertungen und das Protokoll bleiben.", button: "Trennen" })) run(off, async () => { await DEL("/api/ai/token"); await redraw(); }, "KI-Zusatz getrennt.");
  };
}
// aiTokenDialog shows a whole docker-compose.yml. The add-on may run in a folder or on a host of its own,
// where the name of the service is not known: it gets the address this page was opened with.
function aiTokenDialog(r) {
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const server = !local ? location.origin : r.https ? "https://pk95monitoring:8443" : "http://pk95monitoring:8080";
  const yaml = `services:
  pk95ai:
    image: ghcr.io/philippkuhlmann/pk95monitoring-ai:latest
    container_name: pk95ai
    restart: unless-stopped
    environment:
      PK95AI_SERVER: "${server}"
      PK95AI_TOKEN: "${r.token}"${r.fingerprint ? `\n      PK95AI_FINGERPRINT: "${r.fingerprint}"` : ""}
      PK95AI_HETZNER_KEY: "\${HETZNER_KEY}"`;
  const d = openDialog(dialogHTML({ title: "KI-Zusatz einrichten", body: `
      <ol class="mo-steps"><li>Erstelle in der Hetzner Console einen Schlüssel für die Inference API und setze dort ein kleines Monatslimit.</li>
        <li>Speichere diese Datei als <code>docker-compose.yml</code> in einem eigenen Ordner, z. B. <code>pk95ai</code>.</li>
        <li>Schreibe den Schlüssel im selben Ordner in die Datei <code>.env</code>, als Zeile <code>HETZNER_KEY=…</code>. Hier im Monitoring wird er nie eingetragen.</li>
        <li>Starte dort mit <code>docker compose up -d</code>. Nach einer Minute steht hier „Verbunden“.</li></ol>
      ${codeBlock(yaml)}
      <p class="pk-muted pk-small">Unter <code>PK95AI_SERVER</code> muss der Zusatz das Monitoring erreichen.${local ? " Du hast es über diesen Rechner selbst geöffnet, deshalb steht dort der Name des Containers. Der gilt nur im selben Docker-Netz, sonst trage die Adresse des Servers ein." : ""}${r.fingerprint ? " Hat diese Adresse ein gültiges Zertifikat, z. B. über einen Reverse Proxy, lösche die Zeile <code>PK95AI_FINGERPRINT</code>." : ""} Soll der Zusatz in die vorhandene Datei des Monitorings, übernimm nur den Abschnitt <code>pk95ai:</code> unter das <code>services:</code>, das dort schon steht.</p>
      ${callout("yellow", "Das Token wird nur jetzt angezeigt", "Kopiere die Datei, bevor du das Fenster schließt.")}`,
    foot: `<button class="pk-btn" type="button" data-pk-close>Fertig</button>` }), "pk-dialog--wide");
  qs("[data-pk-copy]", d).focus();
}

// aiSettingsPane (Einstellungen → KI-Auswertung): what may be sent, the model and the limit.
function aiSettingsPane(box, st, set) {
  const cur = set.ai || {}, models = st.models || [];
  const price = (m) => `${m.name}: ${fmtNum(m.input, 3)} € / ${fmtNum(m.output, 3)} € je Million Token`;
  const modelField = (name, label, hint) => field({ name, label, type: "select", value: cur[name], wide: true, hint,
    options: [...(models.some((m) => m.id === cur[name]) ? [] : [[cur[name], cur[name] + " (zurzeit nicht verfügbar)"]]), ...models.map((m) => [m.id, price(m)])] });
  box.innerHTML = `${aiStateNote(st, true)}<div class="pk-grid pk-grid--l"><div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">KI-Auswertung</h2></div>
      <form class="pk-stack" data-aiset novalidate>${formError()}<div class="pk-form">
        ${field({ name: "enabled", label: "KI-Auswertung einschalten", type: "checkbox", value: cur.enabled, wide: true, hint: "Administratoren können dann Auffälligkeiten und Alarme erklären lassen. Von selbst wird nie etwas gesendet." })}
        ${modelField("model", "Modell für einzelne Erklärungen", "Preise für gesendete / empfangene Token, ohne MwSt.")}
        ${modelField("review_model", "Modell für die Gesamtanalyse", "Hier muss die KI vieles gegeneinander abwägen. Das gründlichere Modell kostet je Analyse wenige Cent.")}
        ${field({ name: "monthly_limit", label: "Monatslimit (Euro)", type: "number", min: 0.01, max: 1000, step: 0.01, value: cur.monthly_limit, hint: "Ist es erreicht, wird bis zum nächsten Monat nichts mehr gesendet." })}
      </div><div class="pk-stack"><h3 class="pk-panel__title">Was zusätzlich zu den Messwerten gesendet werden darf</h3><div class="pk-form">
        ${field({ name: "send_alerts", label: "Alarme aus derselben Zeit", type: "checkbox", value: cur.send_alerts, wide: true, hint: "Nur Check, Stufe, Beginn und Ende, nicht der Meldungstext. Empfohlen, sonst fehlen der KI Zusammenhänge." })}
        ${field({ name: "send_messages", label: "Meldungstext, wenn ein Alarm erklärt wird", type: "checkbox", value: cur.send_messages, wide: true, hint: "Der Text des Alarms und bis zu fünf Protokolleinträge dahinter. Damit kann die KI viel mehr sagen. Bekannte Namen und alle IP-Adressen werden ersetzt, andere Namen im Text nicht. Sieh dir deshalb die Vorschau an." })}
        ${field({ name: "send_backups", label: "Sicherungen aus derselben Zeit", type: "checkbox", value: cur.send_backups, wide: true, hint: "Beginn, Ende und Ergebnis. Empfohlen: Sicherungen erklären viele auffällige Nächte." })}
        ${field({ name: "send_names", label: "Echte Namen von Geräten, VMs und Aufträgen", type: "checkbox", value: cur.send_names, wide: true, hint: "Ohne Haken stehen dort Platzhalter wie GERAET_1, und hier wird der echte Name wieder eingesetzt. IP-Adressen werden immer ersetzt." })}
      </div></div><div class="pk-actions pk-actions--end"><button class="pk-btn" type="submit">Speichern</button></div></form></div>
    <div class="pk-panel pk-stack"><div class="pk-panel__head"><h2 class="pk-panel__title">Verbindung</h2></div>
      ${factsHTML([["KI-Zusatz", st.version ? `Version ${esc(st.version)}` : "—"], ["Zuletzt gemeldet", st.seen ? esc(fmtAgo(st.seen)) : "nie"], ["Anbieter", esc(st.provider || "—")], ["Verarbeitung", esc(st.region || "—")],
        ["Preise Stand", esc([...new Set(models.map((m) => m.as_of))].join(", ") || "—")], ["Diesen Monat", `${esc(fmtCost(st.month.cost))} von ${esc(fmtCost(st.limit))}`]])}
      <p class="pk-muted">Der Schlüssel für Hetzner liegt nur im KI-Zusatz. Dieses Monitoring kennt ihn nicht.</p>
      <div class="pk-actions pk-actions--end"><a class="pk-btn pk-btn--plain" href="/ai" data-go>Zum Protokoll</a></div></div></div>`;
  formSubmit(qs("[data-aiset]", box), async (v) => {
    await PUT("/api/settings", { ai: { ...v, monthly_limit: Number(v.monthly_limit) || 0 } });
    toast("Gespeichert.");
    aiSettingsPane(box, await GET("/api/ai"), { ai: { ...v, monthly_limit: Number(v.monthly_limit) } });
  }, "ai");
}
