[← Zurück zur Übersicht](../README.md)

# Überwachen und benachrichtigen

Checks auswählen, Schwellwerte, Alarme, Benachrichtigungen, Wartung, eigene Dashboards, Übersichten, Berichte und Statusseiten.

- [Was wird überwacht? – Checks auswählen](#was-wird-überwacht--checks-auswählen)
- [Neue und verschwundene Dienste](#neue-und-verschwundene-dienste)
- [Schwellwerte und Alarme](#schwellwerte-und-alarme)
- [Wartungsfenster](#wartungsfenster)
- [Benachrichtigungen](#benachrichtigungen)
- [Abhängigkeiten zwischen Geräten](#abhängigkeiten-zwischen-geräten)
- [Netzwerkkarte](#netzwerkkarte)
- [Lebenszeichen: wenn das Monitoring selbst ausfällt](#lebenszeichen-wenn-das-monitoring-selbst-ausfällt)
- [Eigene Dashboards](#eigene-dashboards)
- [Statusseiten](#statusseiten)
- [Sicherungen (Übersicht)](#sicherungen-übersicht)
- [Updates überwachen oder nicht](#updates-überwachen-oder-nicht)
- [Systemprotokolle](#systemprotokolle)
- [Berichte](#berichte)
- [Speicherprognose](#speicherprognose)
- [Auffälligkeiten](#auffälligkeiten)
- [Netzwerk-Scan](#netzwerk-scan)

## Was wird überwacht? – Checks auswählen

Jedes Gerät liefert seine Checks (Ports, Festplatten, VMs, Dienste, Updates …). Am Gerät legst du unter
„Checks auswählen“ für jeden Check – oder für viele auf einmal per Muster – fest, was damit passiert:

| Auswahl | Wirkung |
|---|---|
| **Überwachen** (Standard) | Zustand zählt, Warnung/Kritisch öffnet einen Alarm mit Benachrichtigung. |
| **Nur anzeigen** | Wird abgefragt, angezeigt und aufgezeichnet (Diagramme), aber nie gelb oder rot und nie alarmiert. Ein Wert, der sonst Warnung/Kritisch wäre, ist als „stumm“ markiert. |
| **Ausblenden** | Der Check verschwindet samt Messwerten; es wird nichts gespeichert. Ausgeblendete Checks stehen am Gerät in einer eigenen Liste und lassen sich dort wieder einblenden (sie erscheinen bei der nächsten Abfrage). |

Eine Regel nennt einen Check-Schlüssel (`snmp:if:Gi1/0/1`) oder ein Muster mit `*` für beliebigen Text:

| Muster | trifft |
|---|---|
| `snmp:if:*` | alle Switch-Ports |
| `snmp:if:Gi1/0/2*` | Ports Gi1/0/2 und Gi1/0/20 … Gi1/0/29 |
| `pve:vm:*` | alle VMs eines Proxmox-Clusters (`pve:ct:*` alle Container) |
| `pve:updates:*` | Updates aller Proxmox-Knoten |
| `disk:/boot*` | `/boot` und `/boot/efi` eines Agents |
| `svc:*` | alle Dienste eines Agents |
| `*` | alle Checks des Geräts |

- Eine Regel mit genauem Schlüssel gewinnt immer gegen Muster, unter mehreren Mustern das längste. Beispiel:
  `pve:vm:*` = Nur anzeigen und `pve:vm:100` = Überwachen – nur VM 100 alarmiert.
- Die Änderung wirkt sofort: Ein offener Alarm eines Checks, der auf „Nur anzeigen“ oder „Ausblenden“ gestellt
  wird, endet ohne „Wieder OK“-Nachricht (Ereignis „… wird nicht mehr alarmiert“ bzw. „… ausgeblendet“).
  Zurück auf „Überwachen“ alarmiert sofort, wenn der Check noch schlecht ist.
- Die **Erreichbarkeit** lässt sich nicht abwählen; für ein Gerät ganz ohne Alarme gibt es „Keine Alarme“.
- **Switch:** Alle Ports überwachen, aber Ports dürfen offline gehen – das ist der Standard. Für Ports, deren
  Ausfall zählt, „Alarm bei Link-Ausfall“ in der SNMP-Konfiguration wählen; unwichtige Ports (z. B.
  `snmp:if:vlan*`) bei Bedarf ausblenden.

### Wechseldatenträger (USB-Festplatten)

Eine USB-Festplatte, die gewechselt oder nur zeitweise angesteckt wird, ist ein **Wechseldatenträger**: Ist sie
angesteckt, wird sie überwacht wie jede Festplatte (Belegung, Prognose). Fehlt sie, bleibt sie mit „Nicht
angesteckt – zuletzt gesehen …“ in der Liste stehen, ohne Werte und **ohne Alarm**. Steckt sie wieder, geht es
weiter wie zuvor – auch wenn Server oder Agent inzwischen aktualisiert wurden. Eine neue Platte lässt sich auch dann noch
übernehmen, wenn sie schon wieder abgezogen ist.

- **Automatisch erkannt:** Festplatten am USB-Anschluss (Agent unter Linux und Windows) und Wechsel-Datastores
  eines Proxmox Backup Servers (ab PBS 3.3). Sie tragen „Wechseldatenträger“ in den Details.
- **Von Hand:** Auf der Seite einer Festplatte oben „Fest eingebaut“ → **Wechseldatenträger** wählen – oder in der
  Liste „Verschwunden“ direkt **Wechseldatenträger** anklicken. Ohne diese Einstellung meldet die
  Dienste-Inventur eine fehlende Festplatte als verschwunden.
- **Fehlen melden:** Soll eine fehlende Platte doch auffallen (z. B. die Sicherungsplatte, die immer stecken
  muss), „Wechseldatenträger – Fehlen melden“ wählen: Solange sie fehlt, ist der Check eine Warnung mit Alarm;
  er endet, sobald sie wieder angesteckt ist.
- **Platte gibt es nicht mehr:** Auf ihrer Seite oben **Entfernen** wählen. Wird sie doch wieder angesteckt, gilt sie als
  neu gefunden.

### Betriebskritisch oder nicht (für Berichte)

Nicht jeder Alarm stört den Arbeitsalltag: Ist der Speicher fast voll, kann trotzdem jeder arbeiten. Steht der
SQL-Dienst, nicht. Deshalb ist jeder Check **betriebskritisch** oder **nicht betriebskritisch**. Das bestimmt, wie er
im Bericht zählt – Alarme und Benachrichtigungen bleiben, wie sie sind.

- **Betriebskritisch** sind von sich aus: Erreichbarkeit, Dienste und Systemd-Units, Active Directory,
  SQL-Server-Instanzen, Hyper-V und Proxmox mit ihren VMs und Containern, Docker-Container, Netzwerk-Ports und
  RAID-Volumes, Internet (UniFi-WAN, Gateways), VPN-Tunnel, UniFi-Geräte, der Microsoft-Dienststatus und die
  Netzwerk-Checks (Ping, HTTP, TCP, DNS).
- **Nicht betriebskritisch** ist alles, was nur vorwarnt: Festplatten und Speicher, CPU und Arbeitsspeicher,
  Updates, Sicherungen, Zertifikate und Domains, SMART, Temperaturen, Lüfter, Netzteile, der Virenschutz,
  SQL-Datenbanken und -Aufträge.
- **Ändern:** Auf der Seite eines Checks oben den Knopf „Betriebskritisch“ / „Testsystem“ anklicken und „Vorgabe“,
  „Betriebskritisch“ oder „Testsystem / nicht betriebskritisch“ wählen – z. B. für eine Test-VM, einen Testdienst
  oder den Druckerdienst eines Fileservers; eine bestimmte Datenplatte ist dagegen vielleicht doch betriebskritisch.
- **Ganzes Gerät als Testsystem:** Unter „Bearbeiten“ das Häkchen **Testsystem** setzen. Dann ist nichts davon
  betriebskritisch, auch nicht die Erreichbarkeit: Ausfälle und Fehler stehen nur als Hinweis im Bericht. Alarme und
  Benachrichtigungen gibt es weiter (dafür ist „Keine Alarme“ da).
- **Aus dem Bericht:** In den Details einer Zeile **Als Testsystem markieren** (bzw. „Doch betriebskritisch“) –
  bei einer VM, einem Container oder UniFi-Gerät gilt das für diese eine, sonst für das ganze Gerät.

Quittieren allein ändert den Bericht nicht: Ein quittierter Ausfall war trotzdem ein Ausfall – man wusste nur davon.

Im **Bericht** zählt gegen die Verfügbarkeit nur, was den Alltag stört: ein **Ausfall** (Gerät nicht erreichbar)
oder eine **Beeinträchtigung** (ein betriebskritischer Check war durch einen Fehler kritisch, z. B. ein Dienst
steht). Als **Hinweise** stehen im Bericht, ohne die Verfügbarkeit zu senken:

- Warnungen, z. B. „Speicher fast voll“,
- Werte über einem Schwellwert, auch kritische – CPU, Arbeitsspeicher oder Platte eines Knotens am Limit sind kein
  Ausfall,
- Alarme von Checks, die nicht betriebskritisch sind.

**VMs und Container** (Proxmox, Hyper-V, Docker) und die **Geräte einer UniFi-Konsole** (Switches, Access Points)
haben im Bericht eigene Zeilen. Ist eine betriebskritische VM gestoppt oder ein Access Point getrennt, ist das ihr
Ausfall – der Host bzw. die Konsole bleibt davon unberührt. Testsysteme stellt man auf der Seite
der VM auf „Nicht betriebskritisch“; dann steht ihr Stillstand nur noch als Hinweis im Bericht.

**Nicht im Bericht** stehen Geräte, die deaktiviert sind oder „Keine Alarme“ eingestellt haben: Für sie ist nicht
bekannt, ob sie verfügbar waren, und mit 100 % würden sie das Gesamtergebnis schönen. Das gilt für den ganzen Zeitraum,
auch wenn das Gerät erst zuletzt abgeschaltet wurde; der Monatsbericht nennt ihre Anzahl.

**Wartung:** Was während einer Wartung ausfällt, löst keinen Alarm aus und zählt als verfügbar. Ein Ausfall, der schon
vor der Wartung begann, zählt weiter, bis er behoben ist.

## Neue und verschwundene Dienste

Bei der ersten Abfrage merkt sich der Server, was ein Gerät liefert. Kommt später etwas dazu (eine neue VM, eine
Festplatte, ein Dienst) oder fehlt etwas, warnt der Check **Dienste-Inventur**, und die Geräteseite zeigt es oben:

- **Neu gefunden:** Die Werte werden schon aufgezeichnet, Alarme gibt es aber erst nach dem **Übernehmen**.
- **Verschwunden:** Fehlt ein Dienst in zwei Abfragen hintereinander, steht er hier, bis er wiederkommt oder du ihn
  entfernst.

Sollen neue Dienste ohne Rückfrage überwacht werden, schaltest du am Gerät **Neue Dienste automatisch überwachen** ein.
Was eine neue Version des Servers oder Agents zusätzlich prüft, gilt nicht als neu gefunden.

## Schwellwerte und Alarme

Jeder Check hat einen Zustand: OK, Warnung, Kritisch oder Unbekannt. Gemessene Werte werden mit Schwellwerten
verglichen; Reihenfolge: Gerät mit Instanz (z. B. `disk.usage:/var`) → Gerät → Profil des Geräts mit Instanz →
Profil → alle Geräte mit Instanz → alle Geräte → Standard.

Alles dazu steht im Menü **Schwellwerte**:

- **Alle Geräte:** gelten für jedes Gerät, solange weder das Gerät noch sein Profil einen eigenen Wert hat.
- **Profile:** Schwellwerte für Gruppen von Geräten, z. B. „Server“ und „Clients“ – unabhängig von den Ordnern,
  also auch über Standorte hinweg. Jedes Gerät hat höchstens ein Profil; zuordnen kannst du es dort („Geräte
  zuordnen“, mit Suche) oder am Gerät unter Einstellungen („Schwellwert-Profil“). Wird ein Profil gelöscht, folgen
  seine Geräte wieder den Werten für alle Geräte.
- **Eigene Werte einzelner Geräte:** listet alle Schwellwerte, die an einem Gerät eingetragen sind. Mit
  **Übernehmen** verschiebst du einen davon zu allen Geräten oder in ein Profil – das Gerät folgt danach dem
  gemeinsamen Wert. Auf der Seite eines Checks steht, woher eine Grenze kommt („Gilt aus“).

| Wert | Warnung | Kritisch | Hysterese |
|---|---|---|---|
| `cpu.usage` – CPU-Auslastung | ≥ 90 % | ≥ 98 % | 5 Werte in Folge |
| `mem.usage` – Arbeitsspeicher | ≥ 90 % | ≥ 97 % | 3 Werte in Folge |
| `disk.usage` – Festplatte | ≥ 85 % | ≥ 95 % | sofort |
| `storage.usage` – Proxmox-Speicher | ≥ 85 % | ≥ 95 % | sofort |
| `guest.disk` – Root-Platte eines LXC-Containers | ≥ 85 % | ≥ 95 % | sofort |
| `backup.shrink` – Sicherung kleiner als üblich | ≥ 50 % | – | sofort |
| `ping.loss` – Paketverlust | ≥ 20 % | 100 % | 2 Werte in Folge |
| `http.time` – Antwortzeit | ≥ 5000 ms | ≥ 15000 ms | 2 Werte in Folge |
| `cert.days` – Zertifikat gültig | ≤ 21 Tage | ≤ 7 Tage | sofort |
| `ups.battery` – USV-Akku | ≤ 50 % | ≤ 20 % | sofort |
| `ups.runtime` – USV-Restlaufzeit | ≤ 10 min | ≤ 5 min | sofort |
| `printer.toner` – Toner | ≤ 10 % | ≤ 2 % | sofort |
| `poe.usage` – PoE-Budget eines Switches | ≥ 85 % | ≥ 95 % | sofort |
| `updates.security` – Sicherheitsupdates | ≥ 1 | – | sofort |

- **Vorschau:** Unter jedem Schwellwert (Menü **Schwellwerte** und am Gerät unter Einstellungen) zeigt ein
  Diagramm den Verlauf des Messwerts – global die höchsten (bei „unterhalb“ die niedrigsten) 8 Messreihen aller
  Geräte, am Gerät die eigenen – mit den eingetragenen Grenzen als Linien und farbigen Bereichen. Darunter steht,
  welche Messreihe im Zeitraum (24 Stunden, 7 oder 30 Tage) Warnung oder Kritisch erreicht hätte. Sind beide
  Felder leer, ist der geltende Standard eingezeichnet. Den Messwert wählst du in einer Liste mit Suche.
- **Hysterese:** Ein Schwellwert schlägt erst nach der angegebenen Zahl schlechter Werte in Folge an; zurück auf
  OK geht es sofort. Zustände der Geräte selbst (Dienst gestoppt, VM aus, Port down) gelten sofort.
- **Erreichbarkeit:** Schlägt die Abfrage zweimal in Folge fehl, ist das Gerät kritisch. Ein Agent gilt als
  ausgefallen, wenn er sich `max(3 × Intervall, 180 s)` nicht meldet. Kommt der Server mit den Abfragen nicht nach und
  fragt ein Gerät länger als `max(10 × Intervall, 15 min)` nicht ab, wird es ebenfalls kritisch.
- **Unvollständige Abfragen:** Antwortet ein Gerät, liefert aber einen Teil nicht (z. B. die Sicherungen), stehen die
  Checks dieses Teils auf „Unbekannt“ mit dem Grund. Offene Alarme dazu bleiben offen. Ab der dritten unvollständigen
  Abfrage in Folge warnt der Check „Abfrage“.
- **Alarme:** Wird ein Check Warnung oder Kritisch, öffnet sich ein Alarm mit Benachrichtigung; steigt er auf
  Kritisch, kommt eine weitere. Zurück auf OK schließt den Alarm („Wieder OK“). Offene, nicht quittierte Alarme
  können alle N Stunden erneut melden (Menü Schwellwerte → Benachrichtigung). Quittieren geht in der Übersicht, unter
  *Alarme*, auf der Seite eines Checks und direkt auf der Geräteseite (Haken neben dem Auge, in Kacheln und Liste):
  bis es schlimmer wird oder für eine Zeit (1 Tag, 1 Woche, 30 Tage, bis Datum und Uhrzeit), mit Notiz. Läuft die
  Zeit ab, ist der Alarm wieder offen und meldet sich; wird es vorher schlimmer (Warnung → Kritisch), sofort.
- **Steigende Fehlerzähler:** Medienfehler, neu zugewiesene, ausstehende und nicht korrigierbare Sektoren sowie
  ZFS-Fehler warnen ab dem ersten Fehler. Ist der Alarm quittiert und der Zähler steigt weiter, endet die
  Quittierung und der Alarm meldet sich erneut („Medienfehler von 1 auf 5 gestiegen“), höchstens einmal pro Stunde.
- **Fehlende Werte:** Lassen sich die SMART-Werte oder die Belegung einer Platte oder die Details eines ZFS-Pools nicht
  mehr lesen, gelten zwei Stunden lang die letzten Werte; danach warnt der Check. War er vorher kritisch, bleibt er es.
  Antwortet z. B. eine langsame Webseite zwischendurch gar nicht, gilt das nicht als „Wieder OK“. Platten, die noch nie SMART-Werte geliefert
  haben (z. B. hinter einem RAID-Controller), stehen auf „Unbekannt“ mit
  einem Hinweis in den Details, ohne Alarm.
- **Wartung:** Am Gerät „Wartung“ starten (Dauer oder bis Zeitpunkt, mit Notiz) – bis dahin keine neuen Alarme und
  keine Benachrichtigungen, die Werte werden weiter aufgezeichnet. Schon offene Alarme bleiben bestehen, samt
  Quittierung, und laufen nach der Wartung weiter; was in der Wartung wieder in Ordnung kommt, endet ohne
  Benachrichtigung. „Keine Alarme“ am Gerät schaltet sie dauerhaft ab und beendet die offenen.

## Wartungsfenster

Für geplante Arbeiten legst du im Menü **Wartungsfenster** eine Wartung im Voraus an, für einzelne Geräte oder ganze
Ordner samt Unterordnern:

- **Wiederholung:** einmalig, täglich, wöchentlich oder monatlich, auch „2 Tage nach dem 2. Dienstag“ für den
  Microsoft-Patchday. Ein Fenster dauert 15 Minuten bis 7 Tage.
- **Während des Fensters** gibt es keine neuen Alarme und keine Benachrichtigungen, wie bei der Wartung am Gerät.
- **Auf der Statusseite ankündigen:** Name, Notiz und Zeit stehen dort ab 14 Tage vorher, mit den betroffenen Diensten.

## Benachrichtigungen

Unter **Einstellungen → Benachrichtigungen**, mit „Melden ab“ (alles inkl. „Wieder OK“, Warnungen oder nur
kritische Alarme) und „Testnachricht senden“:

- **E-Mail** über SMTP (STARTTLS, TLS oder unverschlüsselt) oder über [Microsoft 365](#e-mails-über-microsoft-365). Lehnt der Mailserver einzelne Empfänger ab, bekommen die
  übrigen die Nachricht trotzdem; die abgelehnten Adressen nennt die Fehlermeldung.
- **Telegram:** Bot bei @BotFather anlegen (`/newbot`), dem Bot schreiben oder ihn in die Gruppe aufnehmen, dann
  „Chat-ID ermitteln“.
- **ntfy**, **Gotify** oder **Webhook (JSON)** mit URL und optionalem Token (bei Gotify im Header
  `X-Gotify-Key`, nicht in der URL). Weiterleitungen folgt der Server nur auf demselben Host und nur, wenn die Nachricht
  dabei erhalten bleibt (HTTP 307 und 308). Sonst nennt die Fehlermeldung das Ziel – dann die endgültige Adresse eintragen.

Gespeicherte Passwörter und Tokens bleiben beim Speichern oder Testen nur erhalten, solange Server und Port (bei
E-Mail), die App (bei Microsoft 365) bzw. die Adresse (Webhook, Zentrale) gleich bleiben. Wer die Adresse ändert, gibt das Passwort neu ein – so
gehen gespeicherte Zugangsdaten nie an einen anderen Server.

**Wenn ein Weg gerade nicht geht** (Internet oder Mailserver weg), versucht der Server es nach 1, 5 und 15 Minuten und
dann stündlich wieder, bis zu 24 Stunden lang und auch nach einem Neustart. Die Nachricht trägt dann den Hinweis, dass sie
verspätet ist. Ist der Alarm inzwischen vorbei, kommt nur noch das „Wieder OK“. Lässt sich die Datenbank nicht
beschreiben (z. B. Platte voll), gehen Alarme trotzdem raus, dazu die Meldung „Datenbank nicht beschreibbar“.

**Erst nach einer Wartezeit benachrichtigen** (Menü **Schwellwerte** → „Benachrichtigen erst nach (Min.)“): Ein
Alarm erscheint sofort auf der Übersicht und unter Alarme, die Nachricht geht aber erst raus, wenn er nach dieser
Zeit noch offen ist – dann mit dem Zustand, den er da hat. Ist das Problem vorher behoben (z. B. ein kurzer
Neustart) oder der Alarm quittiert, kommt gar keine Nachricht, auch kein „Wieder OK“. 0 = sofort (Standard).
Dort steht auch „Erneut benachrichtigen nach (Std.)“.

**Benachrichtigungsregeln** (darunter): Ohne Regel geht jeder Alarm an alle eingeschalteten Wege. Mit Regeln
entscheiden nur sie – je Regel:

- **Wofür:** Geräte und Ordner (leer = alle), Art der Alarme (Erreichbarkeit, Checks, Updates,
  Systemprotokolle) und ab Warnung oder nur kritisch.
- **Wohin:** E-Mail (eigene Empfänger oder die oben), Telegram, Push; Erinnerung alle N Minuten, solange
  niemand quittiert.
- **Eskalation:** N Minuten nach der ersten Nachricht ohne Quittung einmal zusätzlich an andere Empfänger (z. B. den
  Chef). Sie bekommen dann auch das „Wieder OK“.
- **Ruhezeit:** z. B. 22–7 Uhr an Werktagen. Meldungen werden zurückgehalten; am Ende kommt eine Zusammenfassung
  mit allen Alarmen der Nacht, dem Grund und ob sie schon wieder behoben sind. Behobene Alarme stehen darin mit ihrer
  schlimmsten Stufe. Auch ältere Alarme stehen darin, wenn sie in der Ruhezeit schlimmer wurden oder endeten. Ohne
  Zusammenfassung kommen die zurückgehaltenen Meldungen einzeln. Kritische Alarme auf Wunsch trotzdem sofort.
  Alarme, die innerhalb der Benachrichtigungs-Verzögerung wieder weg waren, fehlen auch in der Zusammenfassung.

**Diagramm in der Mail:** Geht es um einen Messwert (CPU, Arbeitsspeicher, Netzwerk, IO-Wartezeit, Festplatte …),
zeigt die Mail seinen Verlauf mit den Schwellwerten und dem markierten Alarm, auch bei „Wieder OK“ und in der
Zusammenfassung der Ruhezeit. Ein Punkt am Ende der Linie zeigt den aktuellen Wert, daneben steht er als Zahl – grün mit
„wieder OK“, sobald der Alarm vorbei ist. Telegram bekommt das Diagramm als Bild.

Wer über mehrere Regeln dran ist, bekommt jede Meldung nur einmal. Systemmeldungen gehen immer an alle Wege.

**Viele Meldungen auf einmal:** Je Gerät gehen höchstens 30 Nachrichten in 10 Minuten raus (kritische zählen getrennt), und eine Abfrage öffnet
höchstens 50 neue Alarme. Was darüber hinausgeht, fasst eine Nachricht „Gerät: viele Meldungen auf einmal“
zusammen; die Alarme selbst stehen trotzdem unter **Alarme**. So kann ein Gerät mit sehr vielen Checks (oder ein
manipulierter Agent) die Benachrichtigungswege nicht fluten.

### E-Mails über Microsoft 365

Microsoft lässt fremde Programme kaum noch mit Benutzername und Passwort an ein Postfach. Das Monitoring kann E-Mails
deshalb auch über **Microsoft Graph** verschicken, Benachrichtigungen genauso wie den Monatsbericht. Unter
**Einstellungen → Benachrichtigungen** wählst du dafür bei „Verschicken über“ **Microsoft 365**.

| Zugang | Wofür | Was du brauchst |
|---|---|---|
| **App der Firma** | Firmen, auch gemeinsame Postfächer wie monitoring@firma.de | einmal die Anmeldung eines globalen Administrators |
| **Mit einem Konto anmelden** | ein einzelnes Postfach, auch ein privates bei Outlook.com | App-Registrierung ohne Schlüssel, einmal anmelden mit einem Code |

**Als Administrator anmelden:** Ein globaler Administrator meldet sich einmal mit einem Code bei Microsoft an. Das
Monitoring legt dann in der Firma die App „PK95 Monitoring“ an, gibt ihr das Recht `Mail.Send` und erzeugt den geheimen
Schlüssel für zwei Jahre. Die Anmeldung des Administrators wird nur dafür benutzt und nicht gespeichert. Geht etwas
schief, wird die angefangene App wieder gelöscht.

- Microsoft zeigt dabei den Namen **Microsoft Graph Command Line Tools**, Microsofts eigenes Werkzeug für
  Administratoren. Wer die Zustimmung danach zurücknehmen will, löscht es in Entra ID unter „Unternehmensanwendungen“.
- **Absender** ist das Postfach, das dort eingetragen ist. Es muss es geben. Mit einem Konto ist das Konto selbst der Absender.
- Die App darf nur senden und keine E-Mails lesen. Unter „Gesendet“ liegen die Nachrichten nicht.
- **30 und 7 Tage bevor der Schlüssel abläuft**, meldet sich das Monitoring, dazu steht es auf der Übersicht. „Noch
  einmal anmelden“ gibt derselben App einen neuen. Bei einem Schlüssel, den du von Hand einträgst, kennt das Monitoring
  das Datum nicht.
- **Die Anmeldung mit einem Konto** hält, solange sie benutzt wird. Nach etwa 90 Tagen ohne E-Mail oder nach einem neuen
  Passwort kann eine neue nötig sein. Für Alarme ist die App der Firma deshalb der bessere Weg.
- Verbietet eine Firma die Anmeldung mit einem Code, bleibt „App-Registrierung von Hand“ im selben Formular.
- Der Server muss `login.microsoftonline.com` und `graph.microsoft.com` erreichen (Port 443).

**Nur ein Postfach:** Mit `Mail.Send` aus Entra ID darf die App mit **jedem** Postfach der Firma senden. Soll es nur eines
sein, wähl vor dem Anmelden „Nur mit einem, das ich danach in Exchange freigebe“. Die App bekommt dann kein Recht in Entra
ID, und du bekommst die Befehle fertig ausgefüllt. In der PowerShell, als Exchange-Administrator:

```powershell
Connect-ExchangeOnline
New-ServicePrincipal -AppId <Anwendungs-ID> -ObjectId <Objekt-ID> -DisplayName "PK95 Monitoring"
New-ManagementScope -Name "PK95 Monitoring" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'monitoring@firma.de'"
New-ManagementRoleAssignment -App <Objekt-ID> -Role "Application Mail.Send" -CustomResourceScope "PK95 Monitoring"
Test-ServicePrincipalAuthorization -Identity <Objekt-ID> -Resource monitoring@firma.de
```

Die Objekt-ID steht in Entra ID unter **Unternehmensanwendungen**, nicht bei der App-Registrierung. Bis eine Änderung
wirkt, können Stunden vergehen. Mehr dazu bei [Microsoft](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac).

## Abhängigkeiten zwischen Geräten

Fällt ein Switch aus, sind alle Geräte dahinter nicht erreichbar. Damit dann nur eine Nachricht kommt, trägst du bei
diesen Geräten unter **Bearbeiten → Hängt ab von** den Switch, die Firewall oder den Host ein. Für viele Geräte auf einmal:
in der Geräteliste auf **Auswählen** klicken, Geräte markieren und **Abhängigkeit setzen**. Oder du ziehst sie auf der [Netzwerkkarte](#netzwerkkarte) mit „Verbinden“. Auch Ketten gehen, z. B. Kamera → Switch → Firewall.

- **Nur die Ursache meldet sich,** mit einer Liste der Geräte dahinter. Diese zeigen „Nicht erreichbar wegen „Switch
  Keller““. Ihre Alarme siehst du trotzdem, es geht nur keine Nachricht hinaus.
- **Bleibt ein Gerät weg,** obwohl die Ursache wieder da ist, meldet es sich nach etwa fünf Minuten selbst.
- **Ist nur das Gerät selbst ausgefallen,** kommt die Nachricht, sobald feststeht, dass das Gerät davor erreichbar ist. Das
  dauert meist unter einer Minute, höchstens vier Minuten (bei einem Agent davor bis zu 15).
- Es geht nur um die Erreichbarkeit samt Netzwerk-Checks. Eine volle Festplatte meldet sich wie immer.
- Ist das Gerät davor deaktiviert oder auf „Keine Alarme“ gestellt, zählt es nicht als Ursache. In einer Wartung schon:
  Während du den Switch tauschst, bleibt es auch dahinter still.
- **Regeln für Ordner:** Wer nur Nachrichten für den Ordner „Kameras“ bekommt, erfährt vom Ausfall des Switches nichts, wenn
  der in einem anderen Ordner liegt.
- In Berichten und auf Statusseiten zählt der Ausfall der Geräte dahinter weiter mit.

## Netzwerkkarte

Die **Netzwerkkarte** zeigt, was hinter was hängt: zuerst, was im Internet ist (z. B. Microsoft 365 oder
eine Webseite), dann das Internet, dann der Router oder die Firewall und dahinter alles Weitere. Sie entsteht aus den
[Abhängigkeiten](#abhängigkeiten-zwischen-geräten) und den gefundenen VMs und Containern. An den Alarmen ändert sie nichts.

1. **Router:** Firewalls (Sophos, Securepoint, OPNsense) und UniFi-Gateways erkennt die Karte selbst. Bei einem anderen Router,
   z. B. einer FRITZ!Box, wählst du ihn über den Hinweis oben aus.
2. **Verbinden:** Damit legst du direkt auf der Karte fest, was hinter was hängt. Klicke oben auf „Verbinden“ und ziehe mit der
   Maus eine Linie von einem Gerät zu dem Gerät davor, z. B. vom Server zum Switch. Oder klicke beide nacheinander an, das geht auch am Handy
   und bei Geräten ohne Platz. Den Router ziehst du auf das Internet. Alles hinter einem Gerät wandert mit. Mit „Fertig“
   öffnet ein Klick wieder das Gerät. Das ändert dieselbe Abhängigkeit wie „Hängt ab von“ beim Bearbeiten, also auch,
   welches Gerät sich bei einem Ausfall meldet. Einen Kreis lehnt die Karte ab: Sind zwei Geräte vertauscht, ziehe zuerst das
   obere auf das Internet oder das Gerät, hinter das es gehört, danach das andere dahinter.
3. **Internet:** Ein Gerät, das nur die Verbindung prüft (Ping zu 1.1.1.1 oder 8.8.8.8, die Testseite von Microsoft, wie es die Vorlage
   „Internet“ der Statusseite anlegt), ist kein eigenes Kästchen: Es ist das Internet auf der Karte. Das zeigt dann den Zustand,
   ein Klick öffnet die Prüfungen. Andere Prüfungen machst du über das Ketten-Symbol dazu: Platz „Das Internet selbst“.
4. **Noch ohne Platz:** Unten stehen Geräte ohne Abhängigkeit. Auswählen, **zuordnen** und das Gerät davor angeben. Heißt ein
   Gerät wie eine VM, schlägt die Karte den Host dazu vor.
5. **Reihenfolge:** Ziehe ein Gerät mit der Maus an eine andere Stelle, am Handy am Verschieben-Symbol. Die Verbindungen bleiben,
   und alles dahinter wandert mit. Verschieben geht unter Geräten, die am selben Gerät hängen.
6. **Rechts daneben oder darunter:** Ziehst du die VMs oder ein Gerät neben das Gerät, an dem sie hängen, steht alles dahinter
   rechts davon, zum Beispiel die VMs und der Backup-Server neben ihrem Hyper-V-Host. Ziehst du es darunter, steht es wieder dort. Dasselbe macht der
   Pfeil an jedem Gerät, hinter dem etwas hängt. So lässt sich jeder Server einzeln einstellen. Alle auf einmal stellt der Schalter **VMs** über der Karte um.
   Reihenfolge und Seite gelten für alle Benutzer, „Anordnung zurücksetzen“ nimmt beides zurück.
7. **Ändern:** Das Ketten-Symbol an einem Gerät ändert seine Abhängigkeit und seinen **Platz auf der Karte**, falls es zum
   Beispiel nicht von selbst beim Internet steht. Dort wählst du auch sein [Symbol](#symbole-der-geräte).
8. **VMs mit eigenem Gerät:** Überwachst du eine VM auch selbst, zum Beispiel mit dem Agent, steht sie trotzdem nur einmal auf
   der Karte: im Kasten ihres Servers bei den anderen VMs, mit dem Symbol des Geräts. Ein Klick öffnet das Gerät. Erkannt wird
   sie am Namen, auch wenn ihr Check am Server ausgeblendet ist. Heißt das Gerät anders als die VM, wählst du die VM über das
   Ketten-Symbol aus. Hängt hinter der VM noch etwas, bleibt sie ein eigenes Kästchen.

   **Firewall als VM:** Läuft die Firewall auf dem Server, der selbst hinter ihr hängt, behält sie ihren Platz im Weg zum
   Internet, mit dem Zusatz „läuft auf pve1“. Bei den VMs des Servers steht ein gestrichelter Eintrag, der auf sie
   verweist. Zeigst du mit der Maus auf einen der beiden, leuchten beide auf. Trage dafür beim Server die Firewall oder den
   Switch dahinter als Abhängigkeit ein, nicht umgekehrt. Hängt die Firewall von ihrem Server ab und nichts hinter ihr,
   steht sie nur bei den VMs.
9. **Proxmox-Cluster:** Bei mehreren Knoten hat der Kasten je Knoten eine Spalte mit dessen Zustand und den VMs, die gerade
   dort laufen. Zieht eine VM um, steht sie nach der nächsten Abfrage beim neuen Knoten; ihr Verlauf und ihre Alarme bleiben.
   Ein Klick auf den Knoten öffnet seinen Check. Trage ein Cluster nur einmal als Gerät ein, sonst stehen alle VMs mehrfach da.
10. **Standort des Monitorings:** Wähle das Gerät, auf dem es läuft, und dort die VM oder den Container. Die Karte markiert es.

**Ansicht:** Oben stellst du ein, wie die Karte aussieht.

- **Ausrichtung:** von oben nach unten oder von links nach rechts. Der Browser merkt sich das, andere Benutzer betrifft es nicht.
- **VMs:** stellt bei allen Servern die VMs und alles, was sonst dahinter hängt, darunter oder rechts daneben, auch bei einzeln
  verschobenen. Das gilt für alle Benutzer. Stehen sie nicht überall gleich, ist keiner der beiden Knöpfe markiert. Wer kein
  Administrator ist, ändert damit nur seine eigene Anzeige, bis er die Seite verlässt.
- **Zoom:** mit Minus und Plus, oder mit Strg (am Mac ⌘) und dem Mausrad dort, wo die Maus steht. „Einpassen“ zeigt die ganze
  Karte, ein Klick auf die Prozentzahl stellt 100 % ein. Alle Geräte einer Ebene stehen nebeneinander. Ist die Karte breiter als das
  Fenster, scrollst du seitwärts oder ziehst sie an einer freien Stelle. Der Browser merkt sich die Größe.
- **Ein- und ausklappen:** Ein Klick auf „11 VMs“ blendet die VMs dieses Servers aus oder wieder ein, „Alle VMs einklappen“ die
  aller Server. Eingeklappt bleiben ihre Anzahl, der schlechteste Zustand und die VM mit dem Monitoring stehen.

**Auf dem Dashboard und dem Fernseher:** „Auf ein Dashboard“ legt die Karte in dieser Ansicht als Kachel in ein neues oder
vorhandenes [Dashboard](#eigene-dashboards). Dort wird nicht gescrollt: Damit alles gut lesbar in die Kachel passt, stehen Geräte bei
wenig Platz auch untereinander. Das Dashboard lässt sich dann auf dem [Fernseher](#dashboards-auf-dem-fernseher) zeigen.
Dort füllt eine Karte, die allein auf ihrem Dashboard steht, den ganzen Bildschirm, egal wie groß ihre Kachel ist. Der Zoom stellt
sich von selbst ein: **Von links nach rechts** ist immer die ganze Karte zu sehen. **Von oben nach unten** auch, solange sie dabei
lesbar bleibt; eine größere scrollt langsam durch.

Das Feld links zeigt den Zustand: Grün, Blau (Info oder Wartung), Gelb, Rot oder Grau (unbekannt). Bei einer Warnung und bei
„Kritisch“ ist auch das ganze Kästchen getönt, bei eingeklappten VMs das der Gruppe. Quittierte Probleme sind grün, Probleme von
[Testsystemen](#betriebskritisch-oder-nicht-für-berichte) blau; was dahinter steckt, steht im Hinweis unter der Maus. Ein Klick öffnet das Gerät. Eine gestrichelte Linie heißt: Es ist noch nicht festgelegt,
hinter welchem Router das Gerät hängt. Am Handy erscheint die Karte als eingerückte
Liste. Verschieben und ändern dürfen nur Administratoren.

## Symbole der Geräte

Jedes Gerät hat ein Symbol, zum Beispiel Server, Switch, WLAN, Drucker, NAS, USV, Kamera oder Telefon. Es steht auf der
Netzwerkkarte, in der Geräteliste, bei Problemen und Alarmen und auf Dashboards.

- **Automatisch:** Ohne Auswahl nimmt das Monitoring selbst eines. Switches, Drucker, NAS, USVs und Firewalls erkennt es bei SNMP
  am Gerät, alle anderen an ihrem Typ.
- **Selbst wählen:** unter **Bearbeiten → Symbol** oder auf der Netzwerkkarte über das Ketten-Symbol am Gerät. „Automatisch“
  nimmt die Auswahl zurück.

An der Überwachung und den Alarmen ändert das Symbol nichts.

## Lebenszeichen: wenn das Monitoring selbst ausfällt

Steht der Server oder ist das Internet beim Kunden weg, kann das Monitoring niemanden mehr benachrichtigen. Unter
**Einstellungen → API-Zugriff → Lebenszeichen** ruft es deshalb regelmäßig (1 bis 60 Minuten) eine Adresse außerhalb auf. Bleiben die
Aufrufe aus, schlägt der Dienst dort Alarm:

- **PK95 Uptime:** einen Push-Monitor anlegen und dessen Adresse eintragen (`https://uptime.example.com/api/push/…`).
- **Uptime Kuma** (Monitor-Typ „Push“) und **healthchecks.io** gehen genauso.

Stelle dort eine etwas längere Wartezeit ein als das Intervall hier, z. B. 5 Minuten bei einem Aufruf je Minute. Das
Lebenszeichen geht nur hinaus, wenn die Abfragen laufen und die Datenbank beschreibbar ist. Es bleibt also auch aus, wenn
die Platte voll ist. Trage die endgültige Adresse ein: Weiterleitungen auf einen anderen Server lehnt das Monitoring ab,
damit der Schlüssel in der Adresse dort nicht ankommt. Der Dienst sollte nicht auf demselben Host oder im selben Netz laufen.

## Eigene Dashboards

Unter **Dashboards** baust du dir eigene Übersichten aus Kacheln, zum Beispiel eine Seite nur für die Hardware-Server.
Alle Benutzer sehen dieselben Dashboards. Auch die **Übersichtsseite** selbst lässt sich so gestalten: „Anpassen“ oben rechts macht aus ihr Kacheln, die du
verschieben, größer oder kleiner ziehen, entfernen und um andere ergänzen kannst – auch um Diagramme. Das gilt für alle
Benutzer; anpassen dürfen Bediener und Administratoren. „Standard wiederherstellen“ bringt die ursprüngliche Seite zurück.
Die Warnung, wenn Benachrichtigungen nicht ankommen, steht immer oben.

„Neues Dashboard“ beginnt leer oder mit einer Vorlage – Geräte wählen, fertig:

- **Übersicht:** dasselbe wie auf der Übersichtsseite, für alle oder ausgewählte Geräte: Zustand, Hinweise, offene
  Probleme und die letzten Ereignisse.
- **Proxmox-Cluster:** CPU und Arbeitsspeicher des ganzen Clusters und je Knoten, IO-Wartezeit, Speicherbereiche,
  ZFS-Pools, VMs und Container (CPU, Arbeitsspeicher, Netzwerk, Schreiblast), Plattentemperatur und Verschleiß,
  Sicherungen, Replikation, Snapshots und offene Updates.
- **Proxmox-Server:** dasselbe für einen oder mehrere einzelne Server (Standalone), ohne die Cluster-Teile.
- **Hardware-Server:** CPU, Arbeitsspeicher, Festplatten, Temperaturen und Verlauf für Geräte oder Ordner.

Kacheln, für die es keine Werte gibt (zum Beispiel ohne ZFS), lässt die Vorlage weg. Danach lässt sich alles ändern.

**Bearbeiten** schaltet die Werkzeuge ein; jede Änderung wird sofort gespeichert. Kacheln liegen frei auf einem Raster:
mit der Maus dorthin ziehen, wo sie stehen sollen, und an der Ecke unten rechts größer oder kleiner ziehen. Andere
Kacheln machen dabei Platz, Lücken dürfen bleiben („Lücken schließen“ räumt sie weg). Mit der Tastatur geht es über den
Knopf „Verschieben“ und die Pfeiltasten, mit Umschalt ändert sich die Größe. Auf schmalen Bildschirmen stehen die
Kacheln untereinander und lassen sich nicht anordnen. Beim Hinzufügen und Bearbeiten zeigt eine Vorschau
das Ergebnis:

- **Darstellung:** Balken, Säulen, Torte, Ring, Tacho, Ampelbalken, Verlauf, Zahl, Netzwerkkarte, Text oder Uhr. Bei Prozentwerten (CPU, Festplattenbelegung) zeigen
  Torte und Ring je Eintrag belegt und frei, bei Mengen (belegter Speicher, Datenverkehr) die Anteile an der Summe.
- **Messwert und Geräte:** jeder Wert, den Monitoring aufzeichnet, für einzelne Geräte, Ordner oder alle, auf Wunsch ohne
  angehängte Agents (sonst erscheint ein Proxmox-Knoten mit Agent doppelt). Einzelne
  Einträge, etwa eine Wiederherstellungspartition, lassen sich ausblenden.
- **Aufteilung:** jeder Wert einzeln (jede Platte), ein Wert je Gerät oder alles in einem – als höchster,
  niedrigster, Durchschnitt oder Summe.
- **Wert:** aktuell (die letzte Messung) oder Durchschnitt, höchster und niedrigster Wert der letzten 5, 15 oder
  30 Minuten, der letzten Stunde bis zu einem Jahr. Gemessen wird normalerweise alle 60 Sekunden; das Intervall steht
  beim Gerät (mindestens 10 Sekunden).
- **Farben:** nach Zustand (grün, gelb, rot nach den Schwellwerten des Geräts), verschiedene Farben oder eine feste.
- **Tacho:** ein Zeiger je Eintrag über einem grünen, gelben und roten Bereich, zum Beispiel für Temperaturen. Die
  Bereiche folgen den Schwellwerten des Geräts oder eigenen Grenzen („Gelb ab“, „Rot ab“); ist Rot kleiner als Gelb,
  sind niedrige Werte schlecht (Akku). Eigene Grenzen gelten nur für die Anzeige und lösen keinen Alarm aus. Anfang
  und Ende der Skala wählt Monitoring selbst, wenn nichts eingetragen ist.
- **Ampelbalken:** ein waagerechter Balken je Eintrag mit grünem, gelbem und rotem Bereich. Der Strich steht beim aktuellen
  Wert und wandert mit ihm nach links oder rechts, darunter steht, ab wann Gelb und Rot beginnen. Bereiche und eigene Grenzen
  wie beim Tacho.
- **Probleme:** was gerade nicht in Ordnung ist, wie auf der Übersicht: nicht erreichbare Geräte, kritische Fehler und
  Warnungen, auf Wunsch auch quittierte. Was davon erscheint, für welche Geräte und in welcher Schriftgröße, ist
  wählbar. Quittieren geht direkt in der Liste (nicht auf dem Fernseher).
- **Zustand:** große Zähler: Geräte online und offline, Dienste OK, Warnungen und kritische Fehler. Sie wachsen mit der
  Kachel, ebenso die Hinweise.
- **Hinweise:** ob die Sicherungen gelaufen sind, welcher Speicher als Nächstes voll wird, was abläuft und welche Systeme
  Updates brauchen.
- **Ereignisse:** was bei den Geräten in den letzten 12 Stunden passiert ist. Anmeldungen und geänderte Einstellungen
  stehen nicht darin.
- **Netzwerkkarte:** die ganze [Netzwerkkarte](#netzwerkkarte), von oben nach unten oder von links nach rechts, die VMs wie auf
  der Karte, darunter, daneben oder eingeklappt. Sie wächst mit der Kachel und passt immer ganz hinein. Je größer die Kachel, desto besser
  lesbar; eingeklappte VMs machen viel Platz.
- **Text:** eine Überschrift, ein Hinweis oder eine Telefonnummer in vier Schriftgrößen; Internetadressen werden zu
  Links.
- **Uhr:** die Uhrzeit des Geräts, auf dem das Dashboard läuft, auf Wunsch mit Sekunden und Datum. „Live“ mit grünem
  Punkt zeigt, dass aktuelle Werte zu sehen sind; „Nicht live“ in Rot, dass seit über zwei Minuten keine neuen kamen oder
  die Verbindung fehlt.

Ein Klick auf einen Eintrag öffnet den Check oder das Gerät dazu. Die Werte aktualisieren sich jede Minute.

### Dashboards auf dem Fernseher

Für einen Bildschirm an der Wand braucht es keine Anmeldung, sondern einen geheimen Link. Unter **Dashboards →
Fernseher** richtet ihn ein Administrator ein: Name, ein oder mehrere Dashboards, hell oder dunkel. Mehrere Dashboards
wechseln sich ab, ohne Angabe alle 30 Sekunden. Wie lange es bis zum nächsten dauert, zeigt oben ein Countdown („Wechsel in 0:23“)
mit einem Balken, der dazu leerläuft.

- Der Link öffnet das Dashboard im Vollbild, passend zur Größe des Bildschirms. Oben stehen der Name, die offenen
  kritischen Alarme und Warnungen (ohne quittierte) und die Uhrzeit. Reißt die Verbindung ab, bleiben die letzten Werte
  stehen, und nach zweieinhalb Minuten erscheint „Nicht live“ mit dem Stand.
- Er zeigt **nur die gewählten Dashboards** und sonst nichts, ändern lässt sich damit auch nichts. Wer ihn hat, sieht
  diese Dashboards aber: Behandle ihn wie ein Passwort. Er steht nur beim Einrichten da, gespeichert ist er nicht.
- **Neuer Link** sperrt den alten sofort, **Löschen** ebenso. In der Liste steht, welcher Fernseher läuft und wann er
  zuletzt da war.
- Passen nicht alle offenen Probleme in ihre Kachel, blättert sie alle 10 Sekunden weiter; das nächste Dashboard kommt
  erst nach der letzten Seite.
- Änderungen an den Dashboards erscheinen von selbst, spätestens nach einer Minute. Wer Dashboards bearbeiten darf
  (auch Bediener), bestimmt damit, was der Fernseher zeigt.
- Passt ein Dashboard nicht lesbar auf den Bildschirm, **scrollt es von selbst** langsam nach unten und beginnt dann von
  vorn. Bei mehreren Dashboards kommt das nächste erst, wenn das lange einmal ganz zu sehen war, auch wenn das länger
  dauert als eingestellt. Steht eine [Netzwerkkarte](#netzwerkkarte) von links nach rechts darauf, wird das Dashboard vorher stärker
  verkleinert, damit die Karte ganz im Bild bleibt. Erst wenn es sehr lang ist, scrollt auch dieses.

Wie ein Raspberry Pi das beim Einschalten von selbst öffnet, steht unter
[Fernseher mit Raspberry Pi](installation.md#fernseher-mit-raspberry-pi).

## Statusseiten

Unter **Statusseiten** entstehen öffentliche Seiten für die Kunden: oben der Gesamtzustand („Alle Dienste
betriebsbereit“, „Einzelne Dienste eingeschränkt“, „Störung …“, „Wartungsarbeiten laufen“), darunter die
**Dienste** mit ihrem Zustand, dem Verlauf als Balken und der Verfügbarkeit, dann die anstehende **Wartung**. Die
Seite aktualisiert sich jede Minute.

- **Zeitraum:** je Seite wählbar – letzte Stunde (ein Balken je 2 Minuten), letzte 24 Stunden (je 30 Minuten) oder
  letzte 30 Tage (je Tag). Er gilt für den Verlauf und die Verfügbarkeit.
- **Mehrere Seiten** (höchstens 10), z. B. eine für die letzten 24 Stunden und eine für die letzten 30 Tage: „Neue
  Statusseite“ legt eine leere Seite an oder kopiert Dienste und Texte einer vorhandenen. Jede Seite hat ihren eigenen
  Link und ist danach eigenständig; angekündigte Wartungsfenster stehen auf allen.

- **Dienste** fasst du aus Geräten und Ordnern zusammen (z. B. „Dateiablage“ = fs01 + NAS). Auf der Seite stehen nur
  Name und Beschreibung des Dienstes – nie Gerätenamen, Adressen, Checks oder Meldungen.
- **Nur ausgewählte Checks:** Statt ganzer Geräte zählen nur bestimmte Checks oder ganze Check-Gruppen, z. B. für
  „Windows-Anmeldung“ nur die Gruppe „Active Directory“ der Domänencontroller – ein voller Datenträger oder ein
  Ereignis im Protokoll stört dann nicht. Eine ganze Gruppe nimmt später neue Checks mit. Ist ein Gerät nicht
  erreichbar, zählen seine Checks als ausgefallen.
- **Vorlagen** legen fertige Dienste an:
  - **Internet:** legt (falls noch nicht vorhanden) das Gerät „Internet“ an – Ping zu 1.1.1.1 und 8.8.8.8, eine
    DNS-Auflösung und die Microsoft-Testseite. Fällt alles aus, ist es eine Störung, fällt ein Teil aus „Teilweise
    gestört“.
  - **Webseite:** fragt nach der Adresse und legt ein Gerät mit HTTPS-Prüfung und Domain-Ablauf an (oder nutzt ein
    vorhandenes); für den Dienst zählt die HTTPS-Prüfung.
  - **Windows-Anmeldung:** alle Domänencontroller (Agent), nur ihre Active-Directory-Checks.
  - **Microsoft 365:** der Microsoft-Dienststatus der Mandanten.
  - **Drucken:** die per SNMP überwachten Drucker (nur Erreichbarkeit).
- **Als gestört zeigen bei:** „Nur Ausfälle“ (Standard) – ein Gerät ist nicht erreichbar oder sein Agent schweigt (bei Netzwerk-Checks:
  ein kritischer Check);
  fehlen nur einige Geräte (oder ausgewählte Checks), heißt es „Teilweise gestört“ – im Verlauf gelb, nur ein
  vollständiger Ausfall ist rot und zählt gegen die Verfügbarkeit. „Alle Probleme“ – jeder kritische Alarm ist eine
  Störung, jede Warnung eine Einschränkung (auch ein gestoppter Dienst oder eine gestörte AD-Replikation). Kommt
  später ein Gerät zum Dienst dazu, bleiben frühere Ausfälle der anderen vollständige Ausfälle. Als Störung
  zählt nur die Zeit, in der ein Alarm kritisch war; war er davor oder danach eine Warnung, zählt das als Warnung.
- **Wartung:** Ein Gerät in Wartung zeigt „Wartungsarbeiten“. Wartungsfenster mit „Auf der Statusseite ankündigen“
  stehen dort ab 14 Tage vorher mit Name, Notiz, Zeit und den betroffenen Diensten.
- **Hinweis:** ein freier Text (Hinweis, Einschränkung oder Störung) oben auf der Seite, z. B. „Der Internetanbieter
  hat eine Störung, wir sind dran“ – bis du ihn wieder leerst.
- **Link:** `https://<server>/status/<geheimer Teil>`; wer ihn kennt, sieht die Seite ohne Anmeldung. „Neuer Link“
  macht den alten ungültig. Ausgeschaltet zeigt der Link nichts an. Suchmaschinen werden ausgeschlossen.

Soll nur die Statusseite aus dem Internet erreichbar sein, gibt der Reverse Proxy `/status/`, `/api/status/` und die
statischen Dateien (`/status.js`, `/app.css` und `/ui/`) frei und den Rest (Anmeldung, Agents) nur intern.
Bis Version 1.6 hießen sie `/status.js`, `/style.css`, `/theme.js`, `/logo.svg` und `/fonts/`: Nach dem Update die
Freigabe im Reverse Proxy anpassen, sonst erscheint die Statusseite ohne Gestaltung.

## Sicherungen (Übersicht)

Sicherungen haben einen eigenen Menüpunkt und stehen nicht bei den Geräten: Die Seite **Sicherungen** fasst alles
zusammen. Oben stehen die **Jobs** – die Sicherungsjobs von Proxmox VE (Rechenzentrum → Backup), die Veeam-Jobs und
die Sync-, Prune-, Verify- und Garbage-Collection-Jobs der Proxmox Backup Server – mit dem Ergebnis des letzten
Laufs und den letzten 10 Läufen als Balken wie bei einem Uptime-Monitor (grün erfolgreich, gelb mit Warnungen, rot
fehlgeschlagen; die Maus zeigt Zeit, Dauer und Ergebnis). Ein Klick auf einen Balken öffnet den Lauf: Beginn, Ende,
Dauer und Ergebnis, bei Proxmox dazu jeder gesicherte Gast mit Knoten, Dauer und – wenn er fehlschlug – der
Fehlermeldung aus dem Aufgabenprotokoll (fehlgeschlagene zuerst). Proxmox ordnet die vzdump-Aufgaben der letzten 35 Tage
ihrem Job zu (ab PVE 8.2 über die Job-ID im Protokoll, sonst über Speicher und Gästeauswahl); ein Lauf über mehrere
Knoten zählt einmal, „Jetzt sichern“ eines einzelnen Gasts zählt nicht. Darunter stehen die letzte Sicherung jedes
Proxmox-Gasts, die vzdump-Aufgaben,
die Gruppen und Verifizierung der Proxmox Backup Server und die Windows-Regeln
„Windows-Server-Sicherung“ und „Veeam-Sicherung“ – mit Zustand, letzter Sicherung, Ergebnis, Ziel, Größe und nächstem
Lauf, Handlungsbedarf zuerst. Darunter stehen die Sicherungsziele (Veeam-Repositories, PBS-Datastores) mit ihrer
Belegung und die Backup-Server (die auch unter „Geräte“ stehen, dort mit dem Zustand ihrer Sicherungen). Wie Systemprotokolle lösen Sicherungen
Alarme aus (in den Benachrichtigungsregeln als Art „Sicherungen“), färben aber weder das Gerät noch die Übersicht;
ein Alarm (in der Alarmliste und im Link der Benachrichtigung) führt auf die Seite des Checks, von dort zurück hierher.

### Auffällige Sicherungen

Eine Sicherung kann als erfolgreich gelten, obwohl Daten fehlen. Deshalb vergleicht das Monitoring jede neue Sicherung mit
denen davor:

- **Viel kleiner als üblich** ist eine **Warnung** mit Alarm: weniger als halb so groß wie die bis zu 14 Sicherungen davor auf
  demselben Speicher (Messwert `backup.shrink`, änderbar unter **Schwellwerte**). Das gilt für Proxmox-Gäste und für
  Host-Sicherungen auf einem Proxmox Backup Server. Es müssen mindestens zwei frühere Sicherungen aufbewahrt sein, der
  Unterschied mindestens 100 MiB betragen, und die Größe darf nicht ohnehin stark schwanken.
- **Viel länger als üblich** ist ein **Hinweis** ohne Alarm: mindestens dreimal so lange und 30 Minuten mehr als üblich, und
  deutlich länger als jede Sicherung der letzten 35 Tage. Das gilt für Proxmox-Gäste in einem Sicherungsjob und für Veeam-Jobs
  (ohne Sicherungskopien). Nach dem Neustart einer VM ist das auf einem Proxmox Backup Server normal. Wer einen Alarm
  möchte, trägt unter **Schwellwerte** eine Grenze für `backup.longer` ein.

Wurden absichtlich viele Daten gelöscht, quittierst du die Warnung. Haben die meisten der verglichenen Sicherungen die neue
Größe, gilt sie als üblich, und die Warnung endet von selbst.

**Grenze bei VMs auf einem Proxmox Backup Server:** Er nennt als Größe die der virtuellen Platten, nicht die der Daten. Dort
fällt auf, wenn eine ganze Platte nicht mehr gesichert wird, aber nicht, wenn Daten auf der Platte fehlen. Container, Hosts
und Sicherungen als Datei (NFS, CIFS, lokal) haben diese Einschränkung nicht. Von Veeam kennt das Monitoring keine Größe.

## Updates überwachen oder nicht

Die Seite *Updates* zeigt den Stand aller Windows- und Linux-Rechner mit Agent, der Proxmox-Knoten und der Firewalls
(OPNsense, Securepoint). Auf der Seite eines Geräts stehen Updates bei den überwachten Diensten und zählen zu seinem
Zustand. Auf den öffentlichen Statusseiten und im Bericht zur Verfügbarkeit erscheinen sie nicht. Kümmert sich
schon ein **Patch-Management** darum, schaltest du sie dort unter „Überwachung einstellen“ aus – getrennt für Windows,
Linux und Proxmox-Knoten (Standard: alle an):

- Die Update-Checks verschwinden überall, offene Alarme dazu enden ohne Benachrichtigung. Das gilt auch für „Neustart
  erforderlich“ und fehlgeschlagene Updates.
- Agents suchen dann nicht mehr nach Updates.
- Wieder eingeschaltet, erscheinen die Checks mit der nächsten Meldung bzw. Abfrage.
- Firmware-Updates von Firewalls und UniFi-Geräten sind davon nicht betroffen.

**Info oder Warnung:** Stehen nur normale Updates aus, zeigt der Check „Info“: kein Alarm, keine Nachricht, und das Gerät
bleibt auf OK. In der Übersicht und in der Kachel „Offene Probleme“ stehen sie unter den Warnungen, ein Klick führt zu
*Updates* → „Offene Updates“. Soll ein Gerät dort nicht erscheinen, stelle den Check auf „Nur Anzeige“. Sicherheitsupdates, ein nötiger Neustart und
fehlgeschlagene Updates bleiben eine Warnung. OPNsense und Securepoint melden nicht, ob ein Firmware-Update eine
Sicherheitslücke schließt – es steht dort deshalb als Info.

Das lässt sich umstellen, in drei Stufen:

- **Nur Info:** kein Alarm, auch nicht bei Sicherheitsupdates.
- **Sicherheitsupdates als Warnung:** alle anderen Updates sind nur eine Info (Standard).
- **Warnung:** Schon ein offenes Update löst einen Alarm aus.

Ein nötiger Neustart, fehlgeschlagene Updates und zu lange keine Installation (Windows) warnen weiterhin. Du stellst es
hier ein:

- **Alle Geräte:** *Updates* → „Überwachung einstellen“ → „Offene Updates melden als“.
- **Ein Gerät:** Auf der Geräteseite den Check „Updates“ (Firewall: „Firmware-Updates“) öffnen, oben „Offene Updates“.
  Das geht vor der Einstellung für alle Geräte.

Gespeichert wird die Wahl als Schwellwert für „Ausstehende Updates“ und „Sicherheitsupdates“; unter *Schwellwerte* kannst du daraus auch z. B.
„Warnung ab 5“ machen oder sie in einem Profil festlegen. Sie gilt sofort, wie jeder geänderte Schwellwert: Der Server
bewertet die letzten Werte neu.

Nur einzelne Rechner ausnehmen: unter *Updates* den Rechner öffnen und oben „Überwachen“ auf „Ausblenden“ stellen.

## Systemprotokolle

Der Agent liest alle fünf Minuten die Windows-Ereignisanzeige bzw. das systemd-Journal und meldet nur, was eine **Regel**
trifft. Kein Protokoll ist je fehlerfrei, deshalb zählt nicht jeder Fehler.

- **Mitgelieferte Regeln** gibt es z. B. für Festplattenfehler, Bluescreens, abgestürzte Dienste, gesperrte Konten,
  fehlgeschlagene Anmeldungen und zu wenig Arbeitsspeicher. „Alle Fehler“ ist absichtlich aus.
- **Eigene Regeln** filtern nach Protokoll, Quelle, Ereignis-ID, Stufe und Text. Du legst fest, ab wie vielen Meldungen
  in welchem Zeitraum gewarnt wird.
- **Ignorieren** an einer Meldung legt eine Ausnahme an. Sie zählt dann bei keiner Regel mehr.

Unter **Systemprotokolle** gelten Regeln für alle Server. Für einen einzelnen schaltest du sie am Gerät unter
**Einstellungen → Systemprotokoll** ab oder ergänzt eigene.

## Berichte

Die Seite **Berichte** zeigt Verfügbarkeit, Ausfälle und Beeinträchtigungen aller Geräte für 7 oder 30 Tage, diesen oder
den letzten Monat oder einen eigenen Zeitraum. **Drucken / PDF** macht daraus ein Dokument für den Kunden. Was als
Ausfall zählt, steht unter [Betriebskritisch oder nicht](#betriebskritisch-oder-nicht-für-berichte).

Den **Monatsbericht** schaltest du unter **Einstellungen → Benachrichtigungen** ein. Er geht am Monatsersten ab 6 Uhr für den
Vormonat per E-Mail hinaus, mit einer Liste aller Geräte als CSV-Datei. Dort gibt es auch eine Vorschau.

## Speicherprognose

Für jede Festplatte (Agent), jeden Proxmox-Speicher, ZFS-Pool, jedes Veeam-Repository und jeden
Proxmox-Backup-Server-Datastore berechnet der Server
stündlich aus dem Verlauf der letzten 14 Tage, wie schnell der Speicher wächst, und daraus, **in wie vielen Tagen er
voll ist** (Messwert `forecast.days`). Unter 30 Tagen gibt es eine Warnung, unter 7 Tagen einen kritischen Alarm –
lange bevor die 85-%-Grenze greift. Eine einmalige Bereinigung (Belegung fällt um mehr als 3 Prozentpunkte) startet den
Trend neu; gebraucht werden mindestens zwei Tage Verlauf danach. Wird mehrmals in 28 Tagen aufgeräumt (z. B. Garbage Collection und Prune eines Backup-Datastores: die Belegung steigt und fällt im Sägezahn), zählt
nicht der letzte Anstieg, sondern ob der Stand vor jedem Aufräumen steigt. Dafür braucht es mindestens drei Bereinigungen
über mindestens sieben Tage; vorher gibt es keine Prognose, damit kurz abgelegte große Dateien nicht als Wachstum zählen. Jeder Tag zählt gleich viel, auch wenn ein
Wechseldatenträger an manchen Tagen nur einmal Werte liefert. Stabiler oder schrumpfender Speicher und Prognosen über
ein Jahr erscheinen nicht. Die Karte zeigt „voll in N Tagen“, die Fakten „Voll voraussichtlich“ und „Zuwachs“, die
Seite **Ablaufdaten** listet allen Speicher, der in den nächsten 90 Tagen voll ist. Auf der Seite des Checks setzt
eine gestrichelte Linie die Belegung als Prognose fort (bis zur Hälfte des gewählten Zeitraums in die Zukunft).

## Auffälligkeiten

Die Seite **Auffälligkeiten** listet Werte, die deutlich über dem liegen, was üblich ist – etwa eine Nacht, in der ein
Server hundertmal so viele Daten sendet wie sonst. Das Monitoring rechnet das selbst aus, ohne KI und ohne Einstellung.

- **Vergleich:** Einmal pro Stunde wird jede Stunde mit derselben Uhrzeit am selben Wochentag der letzten sechs Wochen
  verglichen, bei weniger Verlauf mit den Werktagen oder Wochenenden der letzten vier Wochen. Bei Datenmengen zählt
  zusätzlich der ganze Tag. Etwa eine Woche Messwerte ist nötig.
- **Aufgeführt** wird ein Wert nur, wenn er mehrfach über dem üblichen liegt, weit außerhalb der normalen Schwankung und
  klar über dem bisher höchsten vergleichbaren Wert. Was jede Nacht oder jeden Sonntag passiert, ist nicht auffällig.
- **Betrachtet** werden Netzwerk- und Plattenverkehr von Servern, Ports und Gästen, CPU, Arbeitsspeicher, IO-Wartezeit,
  Temperaturen, Antwortzeiten, Leistungsaufnahme, Prozesse und Firewall-Verbindungen.
- **Kein Alarm:** Auffällig heißt nicht defekt. Auffälligkeiten ändern keinen Zustand und benachrichtigen niemanden.
  Ungewöhnlich niedrige Werte stehen nicht in der Liste; an Feiertagen wäre sie sonst voll.

Aufbewahrt werden sie so lange wie Ereignisse. Auf Wunsch erklärt eine KI einzelne Auffälligkeiten, siehe
[KI-Auswertung](ki.md).

## Netzwerk-Scan

Unter **Netzwerk-Scan** durchsucht der Server Netze nach Geräten, die noch nicht überwacht werden. Vorgeschlagen sind
die /24-Netze, in denen schon überwachte Geräte und Agents liegen – läuft der Server im Container, ist sein eigenes Netz
meist nicht das des Kunden. Je Zeile ein Netz (`192.168.1.0/24`, höchstens /22), ein Bereich
(`192.168.1.10-192.168.1.50`) oder eine Adresse; zusammen höchstens 4096 Adressen.

Gesucht wird nur lesend: Ping, die Ports der bekannten Dienste (SSH, DNS, HTTP(S), SMB, IPP, SQL Server, RDP, NUT,
Synology, WinRM, Proxmox VE und Backup Server, UniFi, JetDirect, Veeam), SNMP v2c mit der angegebenen Community
(meist `public`), Titel und Zertifikat von Weboberflächen und der Redfish-Einstieg von Management-Controllern. Ein
/24-Netz dauert etwa eine Minute; das Ergebnis bleibt gespeichert.

Jedes gefundene Gerät bekommt eine Einordnung und einen Vorschlag:

| Gefunden | Vorschlag |
|---|---|
| Proxmox VE (8006), Proxmox Backup Server (8007), Veeam (9419), NUT (3493) | als passendes Gerät hinzufügen |
| iDRAC, iLO, XCC (Redfish) | als Server-Hardware hinzufügen |
| Drucker, USV, NAS, Switches, UniFi, Firewalls mit SNMP | als SNMP-Gerät mit passendem Profil |
| Drucker oder Synology ohne SNMP | SNMP am Gerät einschalten, dann hinzufügen |
| Windows (SMB, RDP, WinRM, SQL Server), Linux (SSH) | PK95-Agent installieren |
| nur Weboberfläche oder nur Ping | Netzwerk-Checks (Ping, Weboberfläche) |

„Hinzufügen“ öffnet den Dialog mit Name, Adresse und Port (SNMP-Profil, Web-Check) vorausgefüllt. Was schon überwacht
wird – über die Adresse eines Geräts, die Adressen eines Agents oder einen Ping-Check –, steht unter „Bereits
überwacht“; Unwichtiges lässt sich ignorieren.
