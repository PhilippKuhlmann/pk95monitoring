[← Zurück zur Übersicht](../README.md)

# KI-Auswertung (optional)

Das Monitoring findet [Auffälligkeiten](monitoring.md#auffälligkeiten) und Störungen selbst, ohne KI. Mit einem Zusatz lässt
sich eine Auffälligkeit oder ein Alarm auf Knopfdruck von einer KI erklären: was wahrscheinlich dahintersteckt, was dafür spricht und was du
prüfen kannst. Gedacht ist das für Techniker.

- [Was ohne den Zusatz gilt](#was-ohne-den-zusatz-gilt)
- [Einrichten](#einrichten)
- [So läuft eine Auswertung](#so-läuft-eine-auswertung)
- [Alarme erklären](#alarme-erklären)
- [Gesamtanalyse](#gesamtanalyse)
- [Was gesendet wird](#was-gesendet-wird)
- [Kosten und Limit](#kosten-und-limit)
- [Protokoll](#protokoll)
- [Umgebungsvariablen](#umgebungsvariablen)
- [Wenn etwas nicht geht](#wenn-etwas-nicht-geht)

## Was ohne den Zusatz gilt

Der Zusatz ist ein eigener Container. Das Monitoring selbst enthält keinen Code, der eine KI erreichen könnte, und kennt
weder ihre Adresse noch einen Schlüssel. Ist der Zusatz nicht installiert, gibt es im Menü keinen Punkt
„KI-Auswertung“ und nichts geht an eine KI.

Auch mit dem Zusatz ist die Auswertung zuerst ausgeschaltet. Eingeschaltet wird nur etwas gesendet, wenn ein
Administrator bei einer Auffälligkeit oder einem Alarm auf „Erklären“ klickt oder eine [Gesamtanalyse](#gesamtanalyse) startet und die
Vorschau bestätigt.

## Einrichten

1. In der Hetzner Console einen Schlüssel für die Inference API erstellen und dort ein kleines Monatslimit setzen. Für
   Daten von Kunden im Kundenkonto den Vertrag zur Auftragsverarbeitung abschließen.
2. Im Monitoring unter **Einstellungen → API-Zugriff → KI-Zusatz** auf „Einrichten“ klicken. Es erscheint eine fertige
   `docker-compose.yml` mit einem Token, das nur dieses eine Mal angezeigt wird. Sie kommt in einen eigenen Ordner, auch
   auf einem anderen Host.
3. Den Hetzner-Schlüssel als `HETZNER_KEY=…` in die Datei `.env` im selben Ordner schreiben. Im Monitoring wird er
   nirgends eingetragen.
4. Dort mit `docker compose up -d` starten. Nach einer Minute steht der Zusatz als „Verbunden“ da.
5. Unter **Einstellungen → KI-Auswertung** einschalten, Modell und Monatslimit wählen und festlegen, was gesendet
   werden darf.

```yaml
services:
  pk95ai:
    image: ghcr.io/philippkuhlmann/pk95monitoring-ai:latest
    container_name: pk95ai
    restart: unless-stopped
    environment:
      PK95AI_SERVER: "https://monitor.example.de:8443"
      PK95AI_TOKEN: "pk95ai_…"
      PK95AI_FINGERPRINT: "AA:BB:…"        # nur bei selbst erzeugtem Zertifikat
      PK95AI_HETZNER_KEY: "${HETZNER_KEY}"
```

`PK95AI_SERVER` ist die Adresse, unter der auch der Browser das Monitoring öffnet. Hat sie ein gültiges Zertifikat, zum
Beispiel über einen Reverse Proxy, entfällt `PK95AI_FINGERPRINT`. Soll der Zusatz in die vorhandene `docker-compose.yml` des
Monitorings, kommt nur der Abschnitt `pk95ai:` unter das `services:`, das dort schon steht; dann genügt als Adresse der Name
des Dienstes, z. B. `https://pk95monitoring:8443`.

Der Zusatz baut nur Verbindungen nach außen auf: zum Monitoring und zu Hetzner. Er braucht keinen offenen Port und
speichert nichts. Sein Token kann ausschließlich gestartete Auswertungen abholen und Ergebnisse abliefern, keine Geräte
oder Einstellungen lesen. Zum Entfernen den Container löschen und unter „API-Zugriff“ auf „Trennen“ klicken;
Auswertungen und Protokoll bleiben lesbar.

## So läuft eine Auswertung

1. Unter **Auffälligkeiten** auf „Erklären“ klicken.
2. Die Vorschau zeigt den vollständigen Text, das Modell und die höchstmöglichen Kosten. Bis hier wurde nichts gesendet.
3. Nach „Senden“ holt der Zusatz genau diesen Text ab, fragt die KI und liefert die Antwort zurück. Das dauert je nach
   Modell Sekunden bis wenige Minuten. Sie steht dann bei der Auffälligkeit, für alle Benutzer sichtbar.

Die Antwort ist nur Text. Die KI kann nichts ändern, keine Alarme öffnen oder schließen und nichts abfragen. Sie kann sich
irren: Das Monitoring kennt Mengen und Zeiten, aber nicht das Ziel einer Verbindung und nicht das Programm.

## Alarme erklären

Unter **Alarme** und auf der Seite eines Checks steht bei jedem Alarm der Knopf „Erklären“ (Funken-Symbol), auch bei
beendeten. Vorschau, Senden und Antwort laufen wie oben. Die Antwort hat vier Teile: Was ist passiert, Wahrscheinliche
Ursache, Was dafür spricht, Das kannst du tun. Ist das Symbol blau, gibt es schon eine Erklärung; ein Klick öffnet sie.

Die KI bekommt Check, Stufe und Zeiten, den Messwert mit Grenzen und Verlauf, frühere Alarme desselben Checks und was zu
Beginn sonst auffällig war. Den **Meldungstext** und bis zu fünf Protokolleinträge dahinter bekommt sie nur, wenn du das unter
**Einstellungen → KI-Auswertung** erlaubst. Bei einem Dienst, der abgestürzt ist, oder einem Eintrag im Systemprotokoll kann
sie ohne den Text wenig sagen; die Vorschau weist darauf hin.

Von selbst wird kein Alarm erklärt, und die Antwort ändert nichts am Alarm. Prüfe Befehle, bevor du sie ausführst.

## Gesamtanalyse

Unter **KI-Auswertung** gibt es den Knopf „Gesamtanalyse starten“. Er liefert eine zweite Meinung zur ganzen Umgebung in
vier Teilen: Das läuft gut, Darum solltest du dich kümmern, Im Auge behalten, Das lässt sich nicht beurteilen.

Das Monitoring stellt dafür nummerierte Fakten der letzten 30 Tage zusammen:

- Verfügbarkeit, Ausfälle und offene Probleme samt Dauer
- Checks, die immer wieder Alarm schlagen
- Sicherungen mit Problemen, Aufträge mit mehreren fehlgeschlagenen Läufen, volle Sicherungsspeicher
- stark und kaum ausgelastete Systeme der letzten 14 Tage, Speicher, die bald voll sind
- Updates, ablaufende Zertifikate, Domains und Lizenzen, alte Snapshots
- Auffälligkeiten
- das Monitoring selbst: Kommen Benachrichtigungen an? Wird die Datenbank gesichert? Welche Geräte melden nichts?

Die KI muss bei jedem Punkt die Nummern der Fakten nennen, auf die er sich stützt. Die Oberfläche macht daraus Links zur
passenden Seite. Nennt die KI keinen bekannten Fakt, steht dort „ohne Beleg“ – solchen Punkten solltest du nicht
vertrauen. Auch ein Beleg zeigt nur, worauf sich die KI beruft, nicht, dass ihr Schluss stimmt.

Die Gesamtanalyse hat ein eigenes Modell (Standard GLM 5.3) und kostet damit höchstens etwa 3 Cent. Alarme und
Sicherungen fehlen darin, solange sie in den Einstellungen nicht freigegeben sind; die Vorschau weist darauf hin. Sie
ersetzt kein Audit: Ob sich eine Sicherung zurückspielen lässt oder die Firewall richtig eingestellt ist, weiß das
Monitoring nicht.

## Was gesendet wird

| Angabe | Einstellung |
|---|---|
| Messwert, Zeitraum, üblicher Wert und Verlauf einige Stunden davor und danach | immer |
| Weitere Auffälligkeiten zur selben Zeit, Zeiten von Wartungsfenstern | immer |
| Gesamtanalyse: Verfügbarkeit, Auslastung, Updates, Fristen, Snapshots, Einstellungen des Monitorings | immer, wenn sie gestartet wird |
| Alarme und offene Probleme (Check, Stufe, Zeiten, überschrittener Schwellwert; nicht der Meldungstext) | nur mit Haken |
| Beim Erklären eines Alarms: Check, Stufe, Zeiten, Messwerte mit Grenzen, frühere Alarme desselben Checks | immer |
| Beim Erklären eines Alarms: sein Meldungstext und bis zu fünf Protokolleinträge | nur mit Haken |
| Sicherungen aus dieser Zeit (Beginn, Ende, Ergebnis) | nur mit Haken |
| Echte Namen von Geräten, VMs und Aufträgen | nur mit Haken |
| IP- und MAC-Adressen, Mailadressen | nie |

Ohne den Haken bei den Namen stehen im Text Platzhalter wie `GERAET_1` oder `GAST_2`. Welcher Name dahintersteckt, bleibt
im Monitoring; in der Antwort setzt es die echten Namen wieder ein. Ersetzt werden auch selbst gewählte Namen von Aufträgen,
Datenbanken, Speichern, VPN-Verbindungen, Kameras und Netzwerk-Checks. Namen von Diensten („Dienst nginx“), übliche
Bezeichnungen von Schnittstellen und Laufwerken sowie das Betriebssystem werden im Klartext gesendet. Einen Namen, den das
Monitoring nicht als solchen kennt, kann es nicht ersetzen – deshalb gibt es die Vorschau. Das gilt vor allem für
Meldungstexte und Protokolleinträge: Darin können Benutzer- oder Dateinamen stehen.

Hetzner verarbeitet die Anfragen nach eigenen Angaben nur in Rechenzentren in Deutschland und Finnland und
[speichert weder Anfragen noch Antworten](https://docs.hetzner.com/ai/inference-api/data-protection/).

## Kosten und Limit

Abgerechnet wird nach Token, also Textstücken von etwa drei bis vier Zeichen. Der Zusatz kennt die Preise aus der
[Preisliste von Hetzner](https://www.hetzner.com/ai/inference-api/) (Euro je Million Token, ohne MwSt.):

| Modell | Gesendet | Vergünstigt | Empfangen | Stand |
|---|---|---|---|---|
| GLM 5.3 Flash (Standard) | 0,10 | 0,025 | 0,40 | 11/2026 |
| GLM 5.3 | 0,63 | 0,158 | 2,52 | 11/2026 |
| Bienenelfe 1 | 0,07 | 0,018 | 0,28 | 11/2026 |
| Qwen4 35B | 0,055 | 0,010 | 0,33 | 12/2026 |

Die Erklärung einer Auffälligkeit oder eines Alarms mit GLM 5.3 Flash kostet höchstens etwa 0,2 Cent, eine Gesamtanalyse mit GLM 5.3
höchstens etwa 3 Cent. Ändert Hetzner die Preise, stimmen die angezeigten
Kosten erst nach einem Update des Zusatzes wieder. Maßgeblich ist die Rechnung von Hetzner; dort wird je Monat und
Posten auf ganze Cent aufgerundet.

Das **Monatslimit** (Standard 1 Euro) prüft das Monitoring vor jedem Senden: Verbrauchtes, laufende Anfragen und die
höchstmöglichen Kosten der neuen müssen zusammen hineinpassen. Kommt zu einer gesendeten Anfrage kein Ergebnis zurück,
zählt die Schätzung. Setze zusätzlich das Limit des Schlüssels bei Hetzner, es wirkt unabhängig davon.

## Protokoll

Unter **KI-Auswertung** (nur Administratoren) steht jede Anfrage mit Zeit, Benutzer, Modell, Token, Kosten und Dauer. Ein
Klick zeigt den Wortlaut: gesendete Daten, Anweisung an die KI, Platzhalter mit den echten Namen, Antwort im Original und
die Rohdaten beider Richtungen. Einträge lassen sich nicht ändern oder löschen; sie werden so lange aufbewahrt wie
beendete Alarme (Standard 400 Tage).

## Umgebungsvariablen

| Variable | Bedeutung |
|---|---|
| `PK95AI_SERVER` | Adresse des Monitorings. `http://` nur im selben Docker-Netz oder privaten Netz |
| `PK95AI_TOKEN` | Token aus den Einstellungen |
| `PK95AI_FINGERPRINT` | SHA-256-Fingerabdruck des Zertifikats, wenn es selbst erzeugt ist |
| `PK95AI_HETZNER_KEY` | Schlüssel der Hetzner Inference API |
| `PK95AI_API_URL` | andere Adresse der KI (Standard `https://inference.hetzner.com/v1`) |
| `PK95AI_DEMO` | `1` = simulierte KI im Zusatz selbst: ohne Schlüssel, ohne Kosten |

`PK95AI_TOKEN_FILE` und `PK95AI_HETZNER_KEY_FILE` lesen den Wert stattdessen aus einer Datei (Docker Secrets).

## Wenn etwas nicht geht

| Meldung | Lösung |
|---|---|
| `Additional property pk95ai is not allowed` beim Start | In der `docker-compose.yml` fehlt ganz oben die Zeile `services:` |
| `127.0.0.1 … connection refused` im Protokoll des Zusatzes | Im Container ist `127.0.0.1` der Container selbst: die Adresse aus dem Browser eintragen. Erreicht der Host seine eigene Adresse nicht, geht `network_mode: host` zusammen mit `127.0.0.1` |
| `no such host` im Protokoll des Zusatzes | Der Name in `PK95AI_SERVER` gilt nur im selben Docker-Netz: die Adresse aus dem Browser eintragen |
| „Der KI-Zusatz meldet sich nicht“ | `docker logs pk95ai` ansehen; Adresse und Token prüfen |
| „… does not have the fingerprint …“ im Protokoll des Zusatzes | Das Zertifikat des Monitorings ist neu: unter „API-Zugriff“ ein neues Token erstellen, dort steht der aktuelle Fingerabdruck |
| „Hetzner lehnt den Schlüssel ab“ | Schlüssel in der `.env` prüfen, danach `docker compose up -d` |
| „… ist zu alt …“ | Monitoring und Zusatz passen nicht zusammen: den genannten Teil aktualisieren |
| „Das Monatslimit … reicht nicht“ | Limit unter Einstellungen → KI-Auswertung erhöhen oder den nächsten Monat abwarten |
