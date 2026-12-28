// The frame of the web UI: API, sign-in, router, menu and the parts several pages share.
"use strict";

// ---------- API ----------
async function api(method, path, body) {
  const opt = { method, headers: { "X-PK95": "1", ...(personActive() ? { "X-PK95-Active": "1" } : {}) }, credentials: "same-origin" };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opt); } catch (e) { pk95ui.checkConnection(); throw Object.assign(new Error("Server nicht erreichbar."), { network: true }); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/setup") && !path.startsWith("/api/account")) {
    if (state.user) sessionEnded();
    throw new Error(data.error || "Bitte anmelden.");
  }
  if (res.status === 403 && state.demo) { toast(data.error || DEMO_LOCKED, "error"); throw Object.assign(new Error(data.error || DEMO_LOCKED), { demo: true, status: 403 }); }
  if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status });
  return data;
}
const GET = (p) => api("GET", p);
const POST = (p, b) => api("POST", p, b ?? {});
const PUT = (p, b) => api("PUT", p, b ?? {});
const DEL = (p) => api("DELETE", p);

// ckHost tells checks.js and charts.js, which PK95 Monitoring Zentrale uses unchanged, where a device
// and its checks are, whether checks can be changed here and how the keys in localStorage start.
const ckHost = {
  edit: true,
  api: (dev) => `/api/devices/${enc(dev)}`,
  checkPath: (dev, key) => `/devices/${enc(dev)}/checks/${enc(key).replace(/%3A/gi, ":")}`,
  setPath: (id, dev) => `/devices/${enc(id)}#settings${dev === id ? "" : "=" + enc(dev)}`,
  store: "pk95mon",
};

// ---------- end of a sign-in (as in PK95 ProxBackup) ----------
// A sign-in ends after a time without use and at the latest after a maximum duration (settings,
// "Abmeldung"). The pages refresh themselves; only requests shortly after a click, key or scroll
// of the person carry X-PK95-Active and count as use.
let lastInput = Date.now();
for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
function personActive() { return Date.now() - lastInput < 60000; }
const SESSION_WARN = 120; // s before the end
let sessionDlg = null, maxWarned = false;
// sessionEnded shows the sign-in – unless somebody has typed something: then the page stays with a
// note, and the sign-in opens in another tab.
function sessionEnded() {
  if (unsaved()) return signedOutNote();
  state.user = null; state.expired = true;
  qsa("dialog[open]").forEach((d) => d.close());
  render();
}
function signedOutNote() {
  if (sessionDlg) sessionDlg.close();
  const d = qsa("dialog[open]").pop(), box = d ? qs(".pk-dialog__body", d) : qs("#page");
  if (!box || qs("[data-signed-out]", box)) return;
  box.insertAdjacentHTML("afterbegin", `<div class="pk-form__wide" data-signed-out>${callout("red", "Du bist abgemeldet", "Deine Eingaben bleiben stehen. Melde dich in einem neuen Tab an und speichere danach hier.", `<a class="pk-btn pk-btn--small" href="/" target="_blank" rel="noopener">Anmelden</a>`)}</div>`);
  box.scrollTop = 0;
}
function signedIn(r, name) {
  state.user = r.user || name; state.role = r.role; state.expired = maxWarned = false;
  app.innerHTML = "";
  render();
}
async function signOut() {
  state.user = null; state.ov = null; // first: a check running meanwhile must not call it expired
  await POST("/api/logout").catch(() => {});
  render();
}
async function checkSession() {
  if (!state.user) return;
  let s;
  try { s = await GET("/api/session"); } catch (e) { return; } // server away: the next round asks again
  if (!state.user) return;
  if (!s.user) return sessionEnded();
  if (!!s.ai !== !!state.ai && !unsaved()) { state.ai = !!s.ai; shell(); render(); return; } // the add-on came or went
  qsa("[data-signed-out]").forEach((x) => x.remove()); // signed in again in another tab
  if (s.user !== state.user && !unsaved()) { location.reload(); return; }
  const ss = s.session;
  if (ss.left > SESSION_WARN) { if (sessionDlg) sessionDlg.close(); }
  else if (!ss.max || !maxWarned) sessionWarning(ss);
}
setInterval(checkSession, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); }); // e.g. the computer wakes up
function sessionWarning(ss) {
  const end = Date.now() + ss.left * 1000;
  if (sessionDlg) { sessionDlg.dataset.end = end; return; }
  if (ss.max) maxWarned = true;
  const idle = ss.idle_minutes;
  const why = ss.max ? "Eine Anmeldung gilt nur begrenzt lange." : `Nach ${sessionTime(idle).replace(/^1 Stunde$/, "einer Stunde")} ohne Benutzung endet die Anmeldung.`;
  const d = sessionDlg = openDialog(dialogHTML({ title: ss.max ? "Anmeldung endet bald" : "Abmeldung wegen Inaktivität", body: `<p>${why} Abmeldung in <b class="pk-mono" data-left></b>.</p>`,
    foot: `<button class="pk-btn pk-btn--plain" type="button" data-out>Jetzt abmelden</button><button class="pk-btn" type="button" data-stay autofocus>${ss.max ? "Verstanden" : "Angemeldet bleiben"}</button>` }));
  d.dataset.end = end;
  const out = qs("[data-left]", d);
  const tick = () => {
    const left = Math.max(0, Math.ceil((Number(d.dataset.end) - Date.now()) / 1000));
    out.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) { clearInterval(timer); setTimeout(checkSession, 1000); }
  };
  const timer = setInterval(tick, 1000);
  tick();
  // closing it in any way is a click or key of the person: the check renews the sign-in
  d.addEventListener("close", () => { clearInterval(timer); sessionDlg = null; checkSession(); });
  qs("[data-stay]", d).onclick = () => d.close();
  qs("[data-out]", d).onclick = () => { signOut(); d.close(); };
}
const sessionTime = (min) => min < 60 ? `${min} Minuten` : min === 60 ? "1 Stunde" : min < 1440 || min % 1440 ? `${fmtNum(min / 60, 1)} Stunden` : min === 1440 ? "1 Tag" : `${min / 1440} Tage`;

// The public demo (PK95_DEMO=1): the server refuses every change; api() shows its answer.
const DEMO_LOCKED = "In der Demo nicht möglich.";
const demoBanner = () => state.demo ? `<div class="pk-note" role="note" data-demo-banner><div><b>Demo</b>Alle Daten sind Beispieldaten, nichts davon ist echt. Du kannst alles ansehen, Speichern und Ändern ist gesperrt.</div></div>` : "";
document.addEventListener("click", (e) => { // downloads are plain links, the browser would show the raw answer
  if (!state.demo || !e.target.closest('a[href^="/agent/"]')) return;
  e.preventDefault();
  toast(DEMO_LOCKED, "error");
}, true);

// ---------- state, router ----------
const state = { user: null, role: "", setup: false, version: "", instance: "", ov: null, ovAt: 0, groups: [] };
let pageTimer = null;
let pageToken = 0;
let onResize = null; // set by pages that draw size-dependent content (charts)
let onPolled = null; // set by pages that show devices: (id, fresh device data) after "Jetzt prüfen"; may return the text of the toast

// ---------- roles ----------
// The server decides what an account may do (routeRole in internal/api/users.go). Here the UI only
// leaves out what would be refused: pages by "role" in NAV, buttons by their selectors in
// app.css ("roles"), which go by the role on <body>.
const ROLE_NAMES = { admin: "Administrator", operator: "Bediener", viewer: "Nur lesen" };
const ROLE_RANK = { viewer: 1, operator: 2, admin: 3 };
const ROLE_HELP = {
  admin: "Darf alles: Geräte, Schwellwerte, Agents, Einstellungen und Benutzer.",
  operator: "Für den Alltag: Alarme quittieren, Wartung setzen, jetzt prüfen und Dashboards bauen. Keine Geräte, keine Einstellungen.",
  viewer: "Sieht Geräte, Alarme, Dashboards und Berichte, ändert nichts.",
};
const can = (role) => (ROLE_RANK[state.role] || 0) >= ROLE_RANK[role];
const roleOptions = () => Object.keys(ROLE_HELP).map((k) => [k, ROLE_NAMES[k], ROLE_HELP[k]]);

const NAV = [
  { path: "/", label: "Übersicht", icon: "home" },
  { path: "/dashboards", label: "Dashboards", icon: "apps" },
  { head: "Überwachung" },
  { path: "/devices", label: "Geräte", icon: "server" },
  { path: "/map", label: "Netzwerkkarte", icon: "sitemap" },
  { path: "/alerts", label: "Alarme", icon: "bell" },
  { path: "/events", label: "Ereignisse", icon: "list" },
  { path: "/anomalies", label: "Auffälligkeiten", icon: "trend" },
  { path: "/ai", label: "KI-Auswertung", icon: "sparkles", role: "admin", ai: true }, // only with the AI add-on
  { path: "/updates", label: "Updates", icon: "shield" },
  { path: "/backups", label: "Sicherungen", icon: "archive" },
  { path: "/eventlog", label: "Systemprotokolle", icon: "eventlog" },
  { path: "/expiry", label: "Ablaufdaten", icon: "calendar" },
  { path: "/reports", label: "Berichte", icon: "chart" },
  { head: "Einrichtung" },
  { path: "/discover", label: "Netzwerk-Scan", icon: "search", role: "admin" },
  { path: "/thresholds", label: "Schwellwerte", icon: "pulse", role: "admin" },
  { path: "/maintenance", label: "Wartungsfenster", icon: "wrench" },
  { path: "/statuspage", label: "Statusseiten", icon: "globe", role: "admin" },
  { path: "/agents", label: "Agents", icon: "download", role: "admin" },
  { path: "/settings", label: "Einstellungen", icon: "cog" },
];

// go opens a page of the app. A form with changes asks first, as the dialogs do.
async function go(path) {
  const dirty = qs("#page form[data-dirty]");
  if (dirty && !await confirmDialog({ title: "Änderungen verwerfen?", text: "Deine Eingaben auf dieser Seite sind noch nicht gespeichert.", button: "Verwerfen" })) return;
  saved(dirty);
  if (location.pathname + location.search + location.hash !== path) history.pushState({}, "", path);
  document.body.classList.remove("pk-menu-open");
  render();
  window.scrollTo(0, 0);
}
addEventListener("beforeunload", (e) => { if (unsaved()) e.preventDefault(); });
window.addEventListener("popstate", render);
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-go]");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute("href")); }
});
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (onResize) onResize(); }, 150); });

// The choices of older versions under their own names, taken over once.
(function () {
  const old = lsGet("pk95mon-theme"), menu = lsGet("pk95mon-menu");
  if (old && !lsGet("color-theme")) lsSet("color-theme", old);
  if (menu && lsGet("menu-eingeklappt") === null) lsSet("menu-eingeklappt", menu === "collapsed" ? "1" : "0");
  try { localStorage.removeItem("pk95mon-theme"); localStorage.removeItem("pk95mon-menu"); } catch (e) { /* ignore */ }
  if (old || menu) pk95ApplyTheme();
})();
const themeBtn = (cls = "") => `<button type="button" class="pk-iconbtn pk-iconbtn--bar${cls}" data-pk-theme aria-label="Zwischen hell und dunkel wechseln">${icon("moon", "pk-moon")}${icon("sun", "pk-sun")}</button>`;
const navOn = (path, cur) => cur === path || (path !== "/" && cur.startsWith(path));

function shell() {
  const cur = navPath(location.pathname);
  const nav = NAV.filter((n) => (!n.role || can(n.role)) && (!n.ai || state.ai)).map((n) => (n.path === "/settings" && !can("admin") ? { ...n, label: "Mein Konto", icon: "user" } : n));
  const version = `PK95 Monitoring v${esc(state.version)}`;
  document.body.dataset.role = state.role;
  app.innerHTML = `
    <header class="pk-topbar">
      <div>
        <button type="button" class="pk-iconbtn pk-iconbtn--bar" data-pk-menu aria-label="Menü ein- oder ausblenden">${icon("menu")}</button>
        <a class="pk-brand" href="/" data-go><img src="/ui/logos/monitoring.svg" alt=""><span>PK95 Monitoring</span></a>
        <span class="pk-tag pk-instance" data-inst ${state.instance ? "" : "hidden"}>${esc(state.instance)}</span>
      </div>
      <div>
        <a class="pk-iconbtn pk-iconbtn--bar mo-bell" href="/alerts" data-go data-alert-ind aria-label="Aktive Alarme">${icon("bell")}<span class="pk-count" data-alert-count hidden></span></a>
        ${themeBtn()}
        <details class="pk-menu">
          <summary class="pk-user"><span class="pk-avatar">${esc((state.user || "?").slice(0, 2).toUpperCase())}</span><span class="pk-only-large">${esc(state.user)}</span></summary>
          <div class="pk-menu__box"><p>Angemeldet als <b>${esc(state.user)}</b><br>${esc(ROLE_NAMES[state.role] || state.role)}</p>
            <a href="/settings#account" data-go>${icon("user")} Mein Konto</a><hr>
            <button type="button" class="red" data-logout>${icon("logout")} Abmelden</button></div>
        </details>
      </div>
    </header>
    <div class="pk-frame">
      <aside class="pk-sidebar" aria-label="Seitenleiste">
        <nav aria-label="Seiten"><ul class="pk-nav">
          ${nav.map((n) => n.head ? `<li class="pk-nav__head">${esc(n.head)}</li>` : `<li><a href="${n.path}" data-go ${navOn(n.path, cur) ? 'aria-current="page"' : ""}>${icon(n.icon)}<span>${esc(n.label)}</span></a></li>`).join("")}
        </ul></nav>
        <div class="pk-sidebar__foot">${can("admin") ? `<a href="/settings#update" data-go>${version}</a>` : version}</div>
      </aside>
      <div class="pk-scrim"></div>
      <main class="pk-main">${demoBanner()}<div class="pk-stack" id="page"></div></main>
    </div>`;
  qs("[data-logout]").onclick = signOut;
  drawAlertInd();
  pollOverview();
}

function setInstance(name) {
  state.instance = name || "";
  const t = qs("[data-inst]");
  if (t) { t.textContent = state.instance; t.hidden = !state.instance; }
  drawTitle();
}

// drawTitle names the browser tab: the app first, because a tab cuts off the end, then the page and the
// name of this instance. Without an argument the page stays the same.
function drawTitle(page = state.page) {
  state.page = page;
  document.title = ["PK95 Monitoring", page, state.instance].filter(Boolean).join(" - ");
}

// ---------- alert indicator (top bar) ----------
// The overview is polled every 15 s while logged in; the Übersicht page shares the result.
let ovTimer = null;
async function loadOverview() {
  const r = await GET("/api/overview");
  state.ov = r; state.ovAt = Date.now();
  if (r.groups) state.groups = r.groups;
  drawAlertInd();
  document.dispatchEvent(new Event("pk95-overview")); // pages that show counts of it redraw them
  return r;
}
async function pollOverview() {
  clearTimeout(ovTimer);
  if (!state.user || !qs("[data-alert-ind]")) return;
  if (Date.now() - state.ovAt > 10000) { try { await loadOverview(); } catch (e) { /* keep last state */ } }
  ovTimer = setTimeout(pollOverview, 15000);
}
function drawAlertInd() {
  const a = qs("[data-alert-ind]");
  if (!a) return;
  // the bell counts what still needs attention: open alerts nobody acknowledged
  const all = (state.ov && state.ov.alerts) || [], list = all.filter((x) => !x.acked_by), acked = all.length - list.length;
  const n = list.length, crit = list.filter((x) => x.severity === "crit").length;
  const c = qs("[data-alert-count]", a);
  c.classList.toggle("mo-count--yellow", !crit);
  c.hidden = !n; c.textContent = n > 99 ? "99+" : String(n);
  const t = (n ? `${n === 1 ? "1 offener Alarm" : n + " offene Alarme"}${crit ? `, davon ${crit} kritisch` : ""}` : "Keine offenen Alarme") + (acked ? ` (${acked} quittiert)` : "");
  a.dataset.pkTip = t; a.setAttribute("aria-label", t);
}

const PAGES = {};
function route(p) {
  if (PAGES[p]) return PAGES[p];
  if (/^\/devices\/[^/]+$/.test(p)) return PAGES["/devices/:id"];
  if (/^\/devices\/[^/]+\/checks\/[^/]+$/.test(p)) return PAGES["/devices/:id/checks/:key"];
  if (/^\/dashboards\/[^/]+$/.test(p)) return PAGES["/dashboards"];
  return () => errorView(qs("#page"), 404);
}

// errorView shows inside the app what the error pages of the server (internal/api/errorpage.go) show
// outside of it.
const ERRORS = {
  403: ["Kein Zugriff", "Dein Konto darf diese Seite nicht öffnen.", "shield"],
  404: ["Diese Seite gibt es nicht", "Vielleicht wurde der Eintrag gelöscht oder die Adresse ist falsch geschrieben.", "search"],
  429: ["Zu viele Anfragen", "Zum Schutz des Servers ist der Zugriff kurz gesperrt. In einer Minute geht es weiter.", "clock"],
  500: ["Da ist etwas schiefgelaufen", "Kommt der Fehler wieder, steht der Grund im Protokoll des Servers.", "warn"],
};
function errorView(el, status, text = "") {
  const [title, about, ic] = ERRORS[status] || (status >= 500 ? ERRORS[500] : ["Die Seite konnte nicht geladen werden", "", "warn"]);
  const again = status !== 403 && status !== 404;
  drawTitle(title);
  el.innerHTML = pageHead(title) + empty(text || about, text && about !== text ? about : "", again ? `<button class="pk-btn" type="button" data-again>Noch einmal versuchen</button>` : `<a class="pk-btn" href="/" data-go>Zur Übersicht</a>`, ic);
  if (again) qs("[data-again]", el).onclick = render;
}

async function render() {
  if (location.pathname === "/screen") return screenPage(); // a TV, without an account
  clearTimeout(pageTimer);
  pageToken++;
  onResize = onPolled = null;
  if (!state.user) {
    try {
      const s = await GET("/api/session");
      state.setup = s.setup; state.passkeys = !!s.passkeys; state.version = s.version || ""; state.user = s.user || null; state.role = s.role || ""; state.ai = !!s.ai; state.demo = s.demo || null;
      setInstance(s.instance);
    } catch (e) {
      app.innerHTML = sheet("Fehler", `<div class="pk-note pk-note--red" role="alert"><div><b>Keine Verbindung zum Server</b>${esc(e.message)} Die Seite versucht es von selbst wieder.</div></div>`);
      pageTimer = setTimeout(render, 5000);
      return;
    }
  }
  if (!state.user) { clearTimeout(ovTimer); state.ov = null; state.ovAt = 0; return state.setup ? setupPage() : loginPage(); }
  if (!qs(".pk-topbar")) shell();
  else {
    const cur = navPath(location.pathname);
    qsa(".pk-nav a").forEach((a) => { if (navOn(a.getAttribute("href"), cur)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  }
  const at = navPath(location.pathname), entry = NAV.find((n) => n.path && (n.path === at || (n.path !== "/" && at.startsWith(n.path + "/"))));
  drawTitle(!entry ? "Übersicht" : entry.path === "/settings" && !can("admin") ? "Mein Konto" : entry.label);
  const page = route(location.pathname);
  const el = qs("#page");
  const token = pageToken;
  const here = NAV.find((n) => n.role && navPath(location.pathname).startsWith(n.path));
  if (here && !can(here.role)) return errorView(el, 403, `„${here.label}“ braucht die Rolle „${ROLE_NAMES[here.role]}“.`);
  try { await page(el, token); }
  catch (e) {
    if (token !== pageToken) return;
    errorView(el, e.status || 0, e.message);
  }
}

// every re-runs fn every ms while the page is shown (stops on navigation via pageToken). A refresh
// waits while a mouse button or finger is down or a dialog is open: redrawing the page then would
// swallow the click (the button pressed is replaced before it is released). It also waits while a
// form has changes that are not saved. After a lost connection it runs at once ("pk-online").
let pointerHeld = false;
addEventListener("pointerdown", () => { pointerHeld = true; }, true);
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => { pointerHeld = false; }, true);
const refreshPaused = () => pointerHeld || unsaved() || !!document.querySelector("dialog[open]");
let refreshNow = null;
document.addEventListener("pk-online", () => { if (refreshNow) refreshNow(); });
function every(ms, token, fn) {
  if (token !== pageToken) return;
  const tick = async () => {
    if (token !== pageToken) return;
    if (refreshPaused()) { pageTimer = setTimeout(tick, 1000); return; }
    try { await fn(); } catch (e) { /* keep last view */ }
    if (token === pageToken) pageTimer = setTimeout(tick, ms);
  };
  pageTimer = setTimeout(tick, ms);
  refreshNow = () => { if (token !== pageToken) return; clearTimeout(pageTimer); tick(); };
}

// ---------- "Jetzt prüfen" ----------
// The server polls most devices itself; an agent reports on its own, so checking one means waiting
// for its next report. The running checks are kept here by device id: the buttons (data-poll) show
// them and keep doing so when the page is redrawn meanwhile.
const polls = new Map(); // device id → {due: ms when the agent's report is expected, 0 = the server polls}
const POLL_WAIT_MAX = 180; // s: an agent reporting less often is not waited for
const pollText = (p) => {
  if (!p) return "Jetzt prüfen";
  const left = p.due ? Math.ceil((p.due - Date.now()) / 1000) : 0;
  return !p.due ? "Wird geprüft …" : left > 0 ? `Agent meldet sich in ${left} s` : "Agent meldet sich gleich …";
};
const pollInner = (id, small) => (polls.has(id) && small ? `<span class="pk-spinner"></span>` : icon("refresh")) + (small ? "" : ` <span data-poll-text>${esc(pollText(polls.get(id)))}</span>`);
// pollBtn: small = icon only (device list)
const pollBtn = (d, small) => `<button class="${small ? "pk-iconbtn" : "pk-btn pk-btn--plain"}" type="button" data-poll="${esc(d.id)}" data-fk="poll:${esc(d.id)}" ${small ? `data-small data-pk-tip="${esc(pollText(polls.get(d.id)))}" aria-label="${esc(d.name)} jetzt prüfen"` : ""} ${d.enabled === false ? "disabled" : ""} ${polls.has(d.id) ? `aria-disabled="true" aria-busy="true"` : ""}>${pollInner(d.id, small)}</button>`;
const pollBtns = (id) => qsa(`[data-poll="${CSS.escape(id)}"]`);
function paintPoll(id) {
  const p = polls.get(id);
  pollBtns(id).forEach((b) => {
    const small = "small" in b.dataset, t = qs("[data-poll-text]", b);
    if (small) b.dataset.pkTip = pollText(p);
    if (p && b.hasAttribute("aria-busy")) { if (t) t.textContent = pollText(p); return; } // only the countdown: the spinner goes on turning
    // aria-disabled instead of disabled: the button keeps the focus
    if (p) { b.setAttribute("aria-busy", "true"); b.setAttribute("aria-disabled", "true"); } else { b.removeAttribute("aria-busy"); b.removeAttribute("aria-disabled"); }
    b.innerHTML = pollInner(id, small);
  });
}
const bindPoll = (root) => qsa("[data-poll]", root).forEach((b) => b.onclick = () => checkNow(b.dataset.poll));
async function checkNow(id) {
  if (polls.has(id)) return;
  const p = { due: 0 }, token = pageToken, url = `/api/devices/${enc(id)}`;
  const shown = () => token === pageToken || pollBtns(id).length > 0;
  polls.set(id, p); paintPoll(id);
  const tick = setInterval(() => paintPoll(id), 1000);
  try {
    const before = await GET(url), dv = before.device, seen = (r) => ((r.device || {}).agent || {}).last_seen || 0;
    const [r] = await Promise.all([POST(url + "/poll").then(() => GET(url)), new Promise((ok) => setTimeout(ok, 600))]); // long enough to be seen
    let now = r;
    if (dv.type === "agent" && seen(now) === seen(before)) {
      const iv = dv.interval || 60, reach = ((now.status || {}).checks || []).find((c) => c.key === REACH_KEY);
      if (!seen(now) || (reach && reach.state !== "ok")) throw new Error(`${dv.name}: Der Agent meldet sich nicht${seen(now) ? ` – letzter Bericht ${fmtAgo(seen(now))}` : ""}.`);
      if (iv > POLL_WAIT_MAX) { toast(`${dv.name}: Der Agent meldet sich alle ${Math.round(iv / 60)} Min. – die Seite zeigt den nächsten Bericht von selbst.`); return; }
      const start = Date.now();
      p.due = start + Math.min(iv, Math.max(1, seen(now) + iv - start / 1000)) * 1000;
      paintPoll(id);
      while (seen(now) === seen(before)) {
        if (Date.now() - start > (iv + 30) * 1000) throw new Error(`${dv.name}: Der erwartete Bericht des Agents ist ausgeblieben – letzter Bericht ${fmtAgo(seen(now))}.`);
        await new Promise((ok) => setTimeout(ok, 2000));
        if (!shown()) return;
        now = await GET(url);
      }
    }
    if (!shown()) return;
    state.ovAt = 0;
    polls.delete(id); // before the page redraws its button
    const text = onPolled ? onPolled(id, now) : "";
    toast(text || `${dv.name} geprüft: ${(STATES[(now.status || {}).state] || STATES.unknown)[0]}.`);
  } catch (e) { if (shown()) toastErr(e); }
  finally { clearInterval(tick); polls.delete(id); paintPoll(id); }
}

// ---------- passkeys (WebAuthn) ----------
// passkeyProblem explains why passkeys cannot work on this address or in this browser ("" = they can).
function passkeyProblem() {
  const h = location.hostname;
  if (/^[\d.]+$/.test(h) || h.startsWith("[")) return `Passkeys brauchen einen Hostnamen. Diese Seite ist über eine IP-Adresse geöffnet (${h}); rufe sie über ihren Namen auf, z. B. https://monitoring.example.de.`;
  if (!window.isSecureContext) return "Passkeys funktionieren nur über HTTPS. Diese Seite ist über HTTP geöffnet.";
  if (!window.PublicKeyCredential || !navigator.credentials) return "Dieser Browser unterstützt keine Passkeys.";
  return "";
}
// The API carries binary values as base64url. (PublicKeyCredential.toJSON and parse…FromJSON do the
// same, but are missing in older browsers and broken by some password managers.)
const b64uEnc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const credList = (list) => (list || []).map((c) => ({ ...c, id: b64uDec(c.id) }));
const credBase = (c, response) => ({ id: c.id, rawId: b64uEnc(c.rawId), type: c.type, clientExtensionResults: {}, response });
async function passkeyCreate(o) {
  const c = await navigator.credentials.create({ publicKey: { ...o, challenge: b64uDec(o.challenge), user: { ...o.user, id: b64uDec(o.user.id) }, excludeCredentials: credList(o.excludeCredentials) } }).catch(passkeyFail);
  const r = c.response;
  return credBase(c, { clientDataJSON: b64uEnc(r.clientDataJSON), attestationObject: b64uEnc(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] });
}
async function passkeyGet(o) {
  const c = await navigator.credentials.get({ publicKey: { ...o, challenge: b64uDec(o.challenge), allowCredentials: credList(o.allowCredentials) } }).catch(passkeyFail);
  const r = c.response;
  return credBase(c, { clientDataJSON: b64uEnc(r.clientDataJSON), authenticatorData: b64uEnc(r.authenticatorData), signature: b64uEnc(r.signature), userHandle: r.userHandle ? b64uEnc(r.userHandle) : "" });
}
// passkeyFail turns the browser's error into a German one.
function passkeyFail(e) {
  if (/certificate/i.test(e.message || "")) throw new Error("Der Browser vertraut dem Zertifikat dieser Seite nicht und lässt deshalb keine Passkeys zu.");
  throw new Error({
    NotAllowedError: "Abgebrochen, oder es wurde kein passender Passkey gefunden.",
    AbortError: "Abgebrochen.",
    InvalidStateError: "Auf diesem Gerät oder in diesem Passwortmanager gibt es schon einen Passkey für dieses Konto.",
    SecurityError: "Der Browser lässt Passkeys für diese Adresse nicht zu.",
    NotSupportedError: "Dieses Gerät unterstützt keine passenden Passkeys.",
  }[e.name] || `Der Browser meldet einen Fehler: ${e.message || e.name}`);
}
// deviceName suggests a name for a new passkey.
const deviceName = () => ([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows-PC"], [/Mac/, "Mac"], [/Linux/, "Linux-PC"]].find(([re]) => re.test(navigator.userAgent)) || [0, ""])[1];

// ---------- sign-in and setup ----------
function sheet(title, body, foot, note = demoBanner()) {
  drawTitle(title);
  return `<div class="pk-sheetpage pk-sheetpage--plan">
    ${themeBtn(" pk-sheetpage__corner")}
    <main class="pk-sheet"><div class="pk-sheet__strip"><span>${esc(title)}</span><span>${esc(state.version)}</span></div>
      <div class="pk-sheet__body"><h1 class="pk-sheet__brand"><img src="/ui/logos/monitoring.svg" alt=""><span>PK95 Monitoring</span></h1>${state.instance ? `<p class="pk-muted">${esc(state.instance)}</p>` : ""}${note}${body}</div>
      ${foot ? `<div class="pk-sheet__foot">${foot}</div>` : ""}</main>
    ${["", "-dark"].map((t) => `<img class="pk-sheetpage__plan${t && " pk-sheetpage__plan--dark"}" src="/ui/plans/monitoring${t}.svg" alt="" loading="lazy">`).join("")}</div>`;
}
// demoLogin shows the sign-in of the public demo; loginPage fills it in.
const demoLogin = () => state.demo ? `<div class="pk-note" role="note" data-demo-login><div><b>Demo</b>Alle Daten sind Beispieldaten. Die Felder sind schon ausgefüllt.
  <dl class="pk-note__list"><dt>Benutzer</dt><dd>${esc(state.demo.username)}</dd><dt>Passwort</dt><dd>${esc(state.demo.password)}</dd></dl></div></div>` : "";
function loginPage() {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      ${state.expired ? callout("yellow", "Abgemeldet", "Die Anmeldung ist abgelaufen. Nach dem Anmelden geht es auf dieser Seite weiter.") : ""}
      ${formError()}
      ${field({ name: "username", label: "Benutzername", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", autocomplete: "current-password" })}
      <button class="pk-btn pk-btn--wide" type="submit">Anmelden</button>${passkeyLogin()}
      ${state.demo ? "" : `<details class="pk-more"><summary>Passwort vergessen?</summary>
        <p>Ein Administrator setzt dir unter <b>Einstellungen → Benutzer</b> ein neues.</p>
        <p>Kommt kein Administrator mehr hinein, hilft dieser Befehl auf dem Docker-Host. Er zeigt ein neues Passwort an:</p>
        ${codeBlock("docker exec <Container> pk95monitoring reset-password <Benutzername>")}</details>`}</form>`, "Überwachung für Proxmox VE, Linux- und Windows-Server, SNMP-Geräte und Netzwerkdienste.", demoLogin());
  const form = qs("form");
  if (state.demo) for (const n of ["username", "password"]) form.elements[n].value = state.demo[n];
  qs(state.demo ? 'button[type="submit"]' : "input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    try { const r = await POST("/api/login", v); if (r.totp) totpLogin(r.ticket, v.username); else signedIn(r, v.username); }
    catch (err) { showErrors(form, err); }
  };
  const pk = qs("[data-passkey]", form);
  if (pk) pk.onclick = async () => {
    pk.disabled = true;
    showErrors(form, null);
    try {
      const b = await POST("/api/login/passkey/begin");
      const r = await POST("/api/login/passkey", { id: b.id, credential: await passkeyGet(b.options) });
      signedIn(r.user);
    } catch (err) { showErrors(form, err); }
    finally { pk.disabled = false; }
  };
}
// totpLogin is the second step of a password sign-in with two-factor sign-in: the code from the
// app or a recovery code. A ticket that ran out goes back to the password.
function totpLogin(ticket, name) {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      <p class="pk-muted">Gib den Code aus deiner Authenticator-App ein.</p>
      ${formError()}
      ${field({ name: "code", label: "Code", mono: true, autocomplete: "one-time-code", placeholder: "123456", hint: "Telefon nicht zur Hand? Dann einen deiner Wiederherstellungscodes." })}
      <button class="pk-btn pk-btn--wide" type="submit">Anmelden</button>
      <button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-back>Zurück</button></form>`);
  const form = qs("form");
  qs("input", form).focus();
  qs("[data-back]", form).onclick = () => loginPage();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    try {
      const r = await POST("/api/login/totp", { ticket, code: formValues(form).code });
      signedIn(r, name);
      if (r.recovery_left !== undefined) toast(`Mit einem Wiederherstellungscode angemeldet, noch ${r.recovery_left} übrig. Neue gibt es unter „Mein Konto“.`, r.recovery_left <= 3 ? "error" : "ok");
    } catch (err) {
      if (err.status === 401) { loginPage(); showErrors(qs("form"), err); } else showErrors(form, err);
    } finally { btn.disabled = false; }
  };
}
// passkeyLogin is the passkey part of the login page: nothing while no passkey exists, the reason
// instead of the button where the browser cannot use them.
function passkeyLogin() {
  if (!state.passkeys) return "";
  const problem = passkeyProblem();
  return problem ? `<p class="pk-help">${esc(problem)}</p>`
    : `<div class="pk-or">oder</div><button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-passkey>${icon("key")} Mit Passkey anmelden</button>`;
}

function setupPage() {
  app.innerHTML = sheet("Ersteinrichtung", `<form novalidate>
      <p class="pk-muted">Willkommen! Den <b>Einrichtungscode</b> findest du im Protokoll des Containers: <code>docker logs &lt;container&gt;</code> (bei Docker Compose: <code>docker compose logs</code>).</p>
      ${formError()}
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true })}
      ${field({ name: "username", label: "Benutzername für dich", value: "admin", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", hint: "Mindestens 10 Zeichen.", autocomplete: "new-password" })}
      <button class="pk-btn pk-btn--wide" type="submit">Konto anlegen und starten</button>
      <div class="pk-or">oder</div><button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-restore>${icon("refresh")} Sicherung wiederherstellen</button></form>`, "Danach fügst du Proxmox VE, SNMP-Geräte und Netzwerk-Checks hinzu und installierst den Agent auf deinen Servern.");
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    try { const r = await POST("/api/setup", v); state.setup = false; history.replaceState({}, "", "/"); signedIn(r, v.username); }
    catch (err) { showErrors(form, err); }
  };
  qs("[data-restore]", form).onclick = () => setupRestore(formValues(form).code);
}

// setupRestore puts a backup into a new installation, with its accounts and its certificate.
function setupRestore(code) {
  app.innerHTML = sheet("Sicherung wiederherstellen", `<form novalidate>
      <p class="pk-muted">Spielt eine Sicherung samt Benutzern und Zertifikat in diese neue Installation ein. Danach meldest du dich mit deinem bisherigen Konto an.</p>
      ${formError()}
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true, value: code })}
      ${field({ name: "file", label: "Sicherungsdatei", type: "file" })}
      ${field({ name: "file_password", label: "Passwort der Datei", type: "password", hint: "Leer lassen, wenn die Datei direkt aus dem Ordner backups stammt." })}
      <button class="pk-btn pk-btn--wide" type="submit">Wiederherstellen</button>
      <button class="pk-btn pk-btn--plain pk-btn--wide" type="button" data-back>Zurück</button></form>`);
  const form = qs("form");
  qs("[data-back]", form).onclick = () => setupPage();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form), v = formValues(form);
    btn.disabled = true;
    try { await restoreCall(() => uploadForm("/api/setup/restore", { code: v.code, file_password: v.file_password }, qs('[name="file"]', form).files[0])); }
    catch (err) { btn.disabled = false; showErrors(form, err); }
  };
}

// ---------- shared building blocks ----------
const SEV = { info: ["Info", "blue"], warning: ["Warnung", "yellow"], critical: ["Kritisch", "red"] };
const STATUS = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "yellow"], error: ["Fehler", "red"] };

// eventParts splits an event for a table. Alert titles read "Warnung: web01 – Dienst": state and
// device have their own columns, so only the rest stays as the title.
function eventParts(ev) {
  const d = ev.details || {}, dev = `${ev.source} – `;
  const m = /^(Kritisch|Warnung|Wieder OK|Alarm beendet): (.+)$/s.exec(ev.title);
  const tone = { Kritisch: "red", Warnung: "yellow", "Wieder OK": "green" };
  const st = m ? pill(m[1] === "Alarm beendet" ? "Beendet" : m[1], tone[m[1]] || "")
    : ev.severity !== "info" ? sevPill(ev.severity === "critical" ? "crit" : "warn") : STATUS[d.status] ? pill(...STATUS[d.status]) : pill("Info");
  return { st, title: (m ? m[2] : ev.title).replace(dev, ""), link: /^\/(?![\/\\])/.test(String(d.link || "")) ? d.link : "" }; // own pages only, not //host
}

// oneLine cuts a small line to one line in tables with equally high rows (evenRows), the hint has the
// whole text; on the card of a phone it is whole.
const oneLine = (text, cls = "") => (text ? `<small class="pk-clamp pk-clamp--1 mo-full${cls ? " " + cls : ""}" data-pk-tip="${esc(text)}">${esc(text)}</small>` : "");
// oneName: the name above such a line; alone in its cell it may take both lines.
const oneName = (name, alone) => `<b class="pk-clamp${alone ? "" : " pk-clamp--1"} mo-full" data-pk-tip="${esc(name)}">${esc(name)}</b>`;
const evenRows = (html) => html.replace("pk-table--stack", "pk-table--stack pk-table--even");

// dashEvent is an event as a line of the dashboard table.
function dashEvent(ev) {
  const { st, title, link } = eventParts(ev), href = link || "/events";
  return `<tr class="mo-rowlink" data-href="${esc(href)}"><td><a href="${esc(href)}" data-go>${oneName(ev.source)}</a>${oneLine(title)}</td>${td("Zustand", st)}${td("Meldung", `<span class="mo-clamp" data-pk-tip="${esc(ev.body || "")}">${esc(ev.body || "")}</span>`)}
    ${td("Seit", `<span data-pk-tip="${esc(fmtTime(ev.ts, true))}">${esc(fmtAgo(ev.ts))}</span>`, "pk-nowrap")}<td class="pk-table__act"></td></tr>`;
}

// eventDetails is what opens below an event: facts, rows, log and the link; "" without any.
function eventDetails(ev) {
  const d = ev.details || {}, rows = d.rows || [], { link } = eventParts(ev);
  if (!(rows.length || (d.facts || []).length || (d.log || []).length || link)) return "";
  return `<div class="pk-stack">
      ${(d.facts || []).length ? factsHTML(d.facts.map((f) => [f.label, esc(f.value)])) : ""}
      ${rows.length ? `<h3 class="pk-label">${esc(d.rows_title || "Einträge")}</h3><div class="pk-tablewrap"><table class="pk-table pk-table--stack"><thead><tr><th>Eintrag</th><th>Zustand</th><th>Zeit</th><th>Hinweis</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.kind ? pill(r.kind) + " " : ""}<b>${esc(r.id)}</b> ${esc(r.name || "")}</td>${td("Zustand", pill(...(STATUS[r.status] || STATUS.ok)))}
          ${td("Zeit", esc(r.duration || (r.time ? fmtTime(r.time) : "")), "pk-nowrap")}${td("Hinweis", esc(r.info || ""), r.status === "ok" ? "pk-muted" : "")}</tr>`).join("")}
        </tbody></table></div>` : ""}
      ${(d.log || []).length ? `<h3 class="pk-label">Auszug aus dem Protokoll</h3>${codeBlock(d.log.join("\n"))}` : ""}
      ${link ? `<div><a class="pk-btn pk-btn--plain pk-btn--small" href="${esc(link)}" data-go>Ansehen</a></div>` : ""}
    </div>`;
}
// factsHTML: names and values below each other; items = [name, value as html].
const factsHTML = (items) => `<dl class="pk-kv">${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

// eventsTable shows events by day in the look of the alerts table. A line with details or a long
// text opens on click; open holds the ids of the open ones.
function eventsTable(list, open, foot) {
  const devs = new Map(groupBy((state.ov && state.ov.devices) || [], (d) => d.name));
  const source = (name) => {
    const d = devs.get(name) || [];
    if (d.length !== 1) return oneName(name); // the server itself, a removed device or an ambiguous name
    return `<a href="/devices/${enc(d[0].id)}" data-go>${oneName(name)}</a>`;
  };
  const line = (ev) => {
    const { st, title, link } = eventParts(ev), body = ev.body || "", det = eventDetails(ev), more = !!det || body.length > 90 || body.includes("\n"), on = more && open.has(ev.id);
    return `<tr class="${more ? "mo-rowlink" : ""}" data-ev="${esc(ev.id)}"${more ? " data-ev-can" : ""}><td>${source(ev.source)}<small class="pk-clamp pk-clamp--1 mo-full" data-pk-tip="${esc(title)}">${link ? `<a href="${esc(link)}" data-go>${esc(title)}</a>` : esc(title)}</small></td>${td("Zustand", st)}
      ${td("Meldung", `<span class="${on ? "mo-prewrap" : "mo-clamp"}" data-ev-body>${esc(body)}</span>`)}${td("Zeit", `<span data-pk-tip="${esc(fmtTime(ev.ts, true))}">${esc(fmtTime(ev.ts).slice(-5))}</span>`, "pk-nowrap")}
      <td class="pk-table__act">${more ? `<button class="pk-iconbtn" type="button" data-ev-open aria-expanded="${on}" data-pk-tip="Details" aria-label="${esc(`Details: ${ev.source}, ${title}`)}">${icon("chevron-down")}</button>` : ""}</td></tr>
      ${det ? `<tr data-ev-more${on ? "" : " hidden"}><td colspan="5">${det}</td></tr>` : ""}`;
  };
  return `<section class="pk-panel pk-panel--flush"><div class="pk-tablewrap"><table class="pk-table pk-table--stack pk-table--even mo-events"><thead><tr><th>Quelle</th><th>Zustand</th><th>Meldung</th><th>Zeit</th><th><span class="pk-sr">Details</span></th></tr></thead>
    ${groupBy(list, (ev) => dayLabel(ev.ts)).map(([l, g]) => `<tbody><tr class="mo-svc__group pk-table__folder" data-day="${esc(l)}"><th colspan="5" scope="rowgroup">${esc(l)}</th></tr>${g.map(line).join("")}</tbody>`).join("")}</table></div>${foot}</section>`;
}

// navPath is the path the navigation marks: the check page of a check with its own page
// (system logs, backups) belongs to that page, not to "Geräte".
function navPath(path) {
  const m = /^\/devices\/[^/]+\/checks\/(.+)$/.exec(path);
  if (m) {
    let key = m[1];
    try { key = decodeURIComponent(key); } catch (e) { /* keep it */ }
    if (separateCheck(key) && !updateCheck(key)) return sectionHref(key);
  }
  return path === "/screens" ? "/dashboards" : path;
}

// alertHref is where an alert leads: its check page; updates and system log rules have their
// own pages with all their details.
function alertHref(a) {
  const k = String(a.check_key || "");
  if (k === "updates" || k.startsWith("pve:updates:") || k === "eventlog" || k.startsWith("ev:")) return sectionHref(k);
  return k ? checkPath(a.device_id, k) : `/devices/${enc(a.device_id)}`;
}
const SECTION_NAMES = { "/updates": "Updates", "/eventlog": "Systemprotokolle", "/backups": "Sicherungen" };
const SECTION_ICONS = { "/updates": "shield", "/eventlog": "eventlog", "/backups": "archive" };
// sectionHref is the page a check with its own page belongs to (updates, system logs, backups).
function sectionHref(k) {
  k = String(k || "");
  if (k === "updates" || k.startsWith("pve:updates:")) return "/updates";
  if (k === "eventlog" || k.startsWith("ev:")) return "/eventlog";
  return backupCheck(k) ? "/backups" : "";
}

// problemHref is where a line of the open problems leads: updates to their page, with the filter that
// lists them, everything else to its check or device.
const problemHref = (p) => p.key === "reach" ? `/devices/${enc(p.device_id)}` : sectionHref(p.key) === "/updates" ? `/updates#${p.state === "info" ? "open" : "todo"}` : checkPath(p.device_id, p.key);

function bindAck(root, after) {
  qsa("[data-ack]", root).forEach((b) => b.onclick = () => ackDialog([b.dataset.ack], b.dataset.ackLabel || "", async () => {
    state.ovAt = 0;
    await Promise.all([after ? after() : null, loadOverview().catch(() => {})]);
  }));
  qsa("[data-unack]", root).forEach((b) => b.onclick = () => run(b, async () => {
    await POST(`/api/alerts/${enc(b.dataset.unack)}/unack`);
    toast("Quittierung aufgehoben – der Alarm ist wieder offen.");
    state.ovAt = 0;
    await Promise.all([after ? after() : null, loadOverview().catch(() => {})]);
  }));
}
