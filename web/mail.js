"use strict";
// Settings, Benachrichtigungen: the way mails go out, over a mail server or over Microsoft 365. The way into Microsoft 365 is an
// app of the company (made by an administrator who signs in once, or by hand) or a person who signs in with a code.

const GRAPH_APP = "PK95 Monitoring";
const graphReady = (n) => !!(n.graph_tenant && n.graph_client && (n.graph_sign_in === "person" ? n.graph_account : n.has_graph_secret));
const graphDay = (s) => (s || "").split("-").reverse().join(".");

// graphCommands is what an administrator of Exchange has to run so that the app may send with one mailbox only.
const graphCommands = (n, from) => `Connect-ExchangeOnline
New-ServicePrincipal -AppId ${n.graph_client} -ObjectId ${n.graph_object} -DisplayName "${GRAPH_APP}"
New-ManagementScope -Name "${GRAPH_APP}" -RecipientRestrictionFilter "PrimarySmtpAddress -eq '${(from || "monitoring@firma.de").replaceAll("'", "''")}'"
New-ManagementRoleAssignment -App ${n.graph_object} -Role "Application Mail.Send" -CustomResourceScope "${GRAPH_APP}"
Test-ServicePrincipalAuthorization -Identity ${n.graph_object} -Resource ${from || "monitoring@firma.de"}`;

// graphHTML draws the way into Microsoft 365. n: the notification settings.
function graphHTML(n) {
  const made = !!n.graph_object, app = n.graph_sign_in !== "person" && graphReady(n);
  const steps = (list) => `<ol class="mo-steps">${list.map((x) => `<li>${x}</li>`).join("")}</ol>`;
  const register = `Öffne <a href="https://entra.microsoft.com" target="_blank" rel="noopener">entra.microsoft.com</a> und leg unter <b>App-Registrierungen</b> eine neue an, zum Beispiel „${GRAPH_APP}“.`;
  return `${field({ name: "graph_sign_in", label: "Zugang", type: "select", value: n.graph_sign_in || "app", options: [["app", "App der Firma"], ["person", "Mit einem Konto anmelden"]],
    hintHTML: true, hint: `<span data-gway="app">Für Firmen, auch mit einem gemeinsamen Postfach als Absender. Ein Administrator muss einmal zustimmen.</span><span data-gway="person">Für ein einzelnes Postfach, auch ein privates bei Outlook.com. Es ist dann selbst der Absender.</span>` })}
    <div class="pk-stack" data-gway="app">
      ${app ? callout("green", "Microsoft 365 ist verbunden", `${made ? `Die App „${GRAPH_APP}“ ist bei Microsoft angelegt.` : "Die App ist eingetragen."}${n.graph_expires ? ` Ihr Schlüssel gilt bis zum ${esc(graphDay(n.graph_expires))}, vorher erinnert dich das Monitoring.` : ""}${made ? " Direkt nach dem Einrichten kann es ein paar Minuten dauern, bis Microsoft sie überall kennt." : ""}`)
        : `<p class="pk-muted">Am einfachsten: Melde dich einmal als <b>globaler Administrator</b> der Firma an. Das Monitoring legt dann bei Microsoft die App, ihr Recht zum Senden und den geheimen Schlüssel selbst an. Die Anmeldung wird danach vergessen.</p>`}
      ${app && made && n.graph_limited ? `<div class="pk-stack"><b>Jetzt noch in Exchange freigeben</b><p class="pk-help">Die App darf bisher mit keinem Postfach senden. Führ das in der PowerShell als Exchange-Administrator aus. Bis es wirkt, können Stunden vergehen.</p><div data-graph-cmds></div></div>` : ""}
      ${field({ name: "graph_want", label: "Mit welchen Postfächern darf die App senden?", type: "select", value: n.graph_limited ? "one" : "all", options: [["all", "Mit allen der Firma"], ["one", "Nur mit einem, das ich danach in Exchange freigebe"]],
        hintHTML: true, hint: `<span data-gwant="all">Läuft sofort. Lesen darf die App nichts. Das Monitoring sendet nur mit dem Absender, der unten steht.</span><span data-gwant="one">Sicherer. Du bekommst danach fertige Befehle für die PowerShell.</span>` })}
      <div class="pk-actions"><button class="pk-btn${app ? " pk-btn--plain" : ""}" type="button" data-graph-setup>${icon("user")} ${app ? "Noch einmal anmelden" : "Als Administrator anmelden"}</button></div>
      <p class="pk-help">Microsoft zeigt dabei den Namen „Microsoft Graph Command Line Tools“. Das ist Microsofts eigenes Werkzeug für Administratoren.</p>
    </div>
    <details class="pk-more" data-graph-hand><summary>${icon("chevron-down")} App-Registrierung von Hand</summary><div class="pk-stack">
      <div data-gway="app">${steps([register, "Kopier von der Übersicht die <b>Verzeichnis-ID</b> und die <b>Anwendungs-ID</b> hierher.", "Füg unter <b>API-Berechtigungen</b> bei Microsoft Graph die <b>Anwendungsberechtigung</b> <span class=\"pk-mono\">Mail.Send</span> hinzu. Dann <b>Administratorzustimmung erteilen</b>.", "Leg unter <b>Zertifikate &amp; Geheimnisse</b> einen geheimen Clientschlüssel an und trag seinen <b>Wert</b> hier ein. Er läuft ab, merk dir das Datum."])}</div>
      <div data-gway="person">${steps([`${register} Für ein privates Konto wähl bei den Kontotypen auch persönliche Microsoft-Konten.`, "Kopier von der Übersicht die <b>Anwendungs-ID</b> und die <b>Verzeichnis-ID</b> hierher. Bei einem privaten Konto trägst du als Mandant <span class=\"pk-mono\">consumers</span> ein.", "Schalte unter <b>Authentifizierung</b> die Option <b>Öffentliche Clientflows zulassen</b> ein. Ein geheimer Schlüssel ist nicht nötig."])}</div>
      <div class="pk-form">
        ${field({ name: "graph_tenant", label: "Mandant (Verzeichnis-ID)", value: n.graph_tenant, mono: true, wide: true })}
        ${field({ name: "graph_client", label: "Anwendungs-ID (Client)", value: n.graph_client, mono: true, wide: true })}
        <div class="pk-form__wide" data-gway="app">${field({ name: "graph_secret", label: "Geheimer Clientschlüssel (Wert)", type: "password", placeholder: n.has_graph_secret ? "unverändert (gleiche App)" : "" })}</div>
      </div></div></details>
    <div class="pk-stack" data-gway="person">
      ${n.graph_account ? callout("green", "Microsoft 365 ist verbunden", `Mails kommen von <b>${esc(n.graph_account)}</b>.`) : `<p class="pk-muted">Es ist noch niemand angemeldet.</p>`}
      <div class="pk-actions">${n.graph_account ? `<button class="pk-btn pk-btn--plain" type="button" data-graph-leave>Abmelden</button>` : ""}<button class="pk-btn${n.graph_account ? " pk-btn--plain" : ""}" type="button" data-graph-person>${icon("user")} ${n.graph_account ? "Neu anmelden" : "Bei Microsoft anmelden"}</button></div>
    </div>
    <div data-graph-code aria-live="polite"></div>`;
}

// graphWait shows the code to type in at Microsoft and waits until that has happened. It returns the settings as they are then,
// undefined when the page has gone.
async function graphWait(place, v) {
  place.innerHTML = callout("", "Gib diesen Code bei Microsoft ein", `<span class="mo-code pk-mono">${esc(v.code)}</span>Er gilt ${int(v.minutes)} Minuten. Lass diese Seite so lange offen, sie merkt von selbst, wenn du fertig bist.`,
    `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-pk-copy="${esc(v.code)}">${icon("copy")} Code kopieren</button><a class="pk-btn pk-btn--small" href="${esc(v.url)}" target="_blank" rel="noopener">${icon("external")} Microsoft öffnen</a>`);
  place.scrollIntoView({ block: "nearest" });
  for (let making = false; ;) {
    await new Promise((done) => setTimeout(done, making ? 1500 : 3000));
    if (!place.isConnected) return undefined;
    const r = await GET("/api/settings/graph/signin");
    if (r.done) return r.notify;
    if (r.making && !making) {
      making = true;
      place.innerHTML = callout("", "Der Zugang wird eingerichtet", "Das dauert bis zu einer Minute.");
    }
  }
}

// bindMail makes the mail part of the notification form work. n: the settings, taken along as they change at Microsoft.
function bindMail(form, n) {
  const box = qs("[data-graph]", form), val = (name) => qs(`[name="${name}"]`, form).value;
  const show = () => {
    const via = val("mail_via"), way = val("graph_sign_in"), hand = qs("[data-graph-hand]", box);
    qsa("[data-via]", form).forEach((x) => { x.hidden = x.dataset.via !== via; });
    qsa("[data-gway]", form).forEach((x) => { x.hidden = x.dataset.gway !== way; });
    qsa("[data-gwant]", form).forEach((x) => { x.hidden = x.dataset.gwant !== val("graph_want"); });
    qs('[data-field="mail_from"]', form).hidden = via === "graph" && way === "person";
    if (way === "person" && !n.graph_account) hand.open = true; // it does not go without
    const cmds = qs("[data-graph-cmds]", box);
    if (cmds) cmds.innerHTML = codeBlock(graphCommands(n, val("mail_from").trim()));
  };
  // draw shows the settings as the server has them now, and keeps what is typed in elsewhere in the form.
  const draw = (now) => {
    Object.assign(n, now);
    const dirty = form.dataset.dirty;
    box.innerHTML = graphHTML(n);
    bind();
    show();
    if (!dirty) saved(form);
  };
  const sign = (btn, begin, text) => run(btn, async () => {
    const place = qs("[data-graph-code]", box);
    showErrors(form, null);
    try {
      const now = await graphWait(place, await begin());
      if (!now) return;
      draw(now);
      toast(text);
    } catch (err) {
      if (!place.isConnected) return;
      place.innerHTML = err.fields ? "" : callout("red", "Das hat nicht geklappt", esc(err.message));
      if (err.fields) showErrors(form, err);
    }
  });
  const bind = () => {
    qs("[data-graph-setup]", box).onclick = (e) => sign(e.currentTarget, () => POST("/api/settings/graph/setup", { limited: val("graph_want") === "one" }), "Microsoft 365 ist verbunden. Jetzt Absender und Empfänger prüfen und speichern.");
    qs("[data-graph-person]", box).onclick = (e) => sign(e.currentTarget, () => POST("/api/settings/graph/signin", { graph_tenant: val("graph_tenant"), graph_client: val("graph_client") }), "Microsoft 365 ist verbunden. Jetzt Empfänger prüfen und speichern.");
    const leave = qs("[data-graph-leave]", box);
    if (leave) leave.onclick = async () => {
      if (!await confirmDialog({ title: "Von Microsoft abmelden?", text: "Über dieses Konto gehen dann keine E-Mails mehr raus.", button: "Abmelden" })) return;
      run(leave, async () => draw((await DEL("/api/settings/graph/signin")).notify), "Abgemeldet.");
    };
  };
  form.addEventListener("change", (e) => { if (["mail_via", "graph_sign_in", "graph_want"].includes(e.target.name)) show(); });
  form.addEventListener("input", (e) => { if (e.target.name === "mail_from") show(); });
  bind();
  show();
  return draw;
}
