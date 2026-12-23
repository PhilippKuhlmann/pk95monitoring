[← Zurück zur Übersicht](../README.md)

# Externe API und Zentrale

Nur lesender Zugriff für andere Programme und Push an eine zentrale Instanz.

Für eine zentrale Übersicht über alle Kunden-Container: unter **Einstellungen → Schnittstellen → API-Token** ein Token erstellen
(wird nur einmal angezeigt, beginnt mit `pk95_`). Die API ist nur lesend:

| Endpunkt | Inhalt |
|---|---|
| `GET /api/v1/summary` | Instanz, Version, Gesamtzustand, Zähler, alle Geräte, aktive Alarme |
| `GET /api/v1/devices` | `{"devices": [...]}` |
| `GET /api/v1/devices/{id}` | `{"device": {...}, "checks": [...]}` mit allen Checks des Geräts |
| `GET /api/v1/alerts?state=active` | `{"alerts": [...]}` (`state=all` mit beendeten, neueste zuerst; `limit` bis 1000, Standard 100, `before` zum Blättern) |

Höchstens 60 Anfragen pro Minute und Absender (sonst 429; IPv6-Absender zählen je /64-Netz, die Statusseite zählt getrennt).

```bash
curl -fsS -k -H "Authorization: Bearer pk95_…" https://monitor.example.de:8443/api/v1/summary
```

```json
{
  "instance": "Kunde Muster GmbH",
  "version": "1.0.0",
  "url": "https://monitor.example.de:8443",
  "time": 1762887600,
  "state": "warn",
  "counts": { "ok": 11, "warn": 1, "crit": 0, "unknown": 0, "maintenance": 1, "disabled": 0 },
  "devices": [
    {
      "id": "k3x9q2", "name": "srv-dc01", "type": "agent", "group": "Server", "host": "10.0.0.10",
      "enabled": true, "maintenance": false, "state": "warn", "message": "Festplatte C: 91 % ≥ 85 %",
      "last_seen": 1762887590, "checks": { "ok": 14, "warn": 1, "crit": 0, "unknown": 0 },
      "cpu": 12.5, "mem": 64.1, "disk": 91
    }
  ],
  "alerts": [
    {
      "id": 42, "device_id": "k3x9q2", "device_name": "srv-dc01", "check_key": "disk:C:",
      "check_name": "Festplatte C:", "severity": "warn", "message": "Festplatte C: 91 % ≥ 85 %",
      "started": 1762880000
    }
  ]
}
```

Zeiten sind Unix-Sekunden. `cpu`, `mem` und `disk` (vollste Festplatte) sind Prozent und fehlen ohne aktuelle Werte. `severity` und `message` eines Alarms sind sein aktueller Stand, bei einem beendeten der
letzte. War er kritisch, stehen in `crit_from`, `crit_to` (fehlt, solange oder falls er bis zum Ende kritisch war) und
`crit_message` Zeitraum und Meldung dazu.

**Push zur Zentrale** (Einstellungen → Zentrale), wenn die Zentrale den Container nicht
erreicht: alle N Minuten (Standard 5) geht dieselbe Zusammenfassung per `POST` an die eingetragene URL, mit
`Authorization: Bearer <Token>`. Schlägt das fehl, steht einmalig eine Warnung unter Ereignisse.
Weiterleitungen folgt der Server nur mit HTTP 307 oder 308 auf demselben Server oder von `http://` zu `https://` auf
demselben Hostnamen. Sonst nennt die Warnung das Ziel – dann die endgültige Adresse eintragen.

**Schwellwerte der Zentrale:** PK95 Zentrale kann in der Antwort auf den Push Schwellwerte mitgeben, die für alle Kunden
gelten sollen. Sie greifen nur dort, wo hier nichts eingestellt ist: Gerät → Profil → alle Geräte → **Zentrale** →
eingebauter Standard. Zu sehen sind sie unter **Schwellwerte**, abschalten lassen sie sich mit „Schwellwerte der Zentrale
übernehmen“ (Einstellungen → Schnittstellen, Standard: an). Der Push meldet unter `central` zurück, welcher Stand gilt.

**Checks und Messwerte:** Antwortet die Zentrale mit `"details": true`, enthält jeder weitere Push unter `details` alle
aktiven Geräte mit ihren Checks und deren Werten (mit gzip komprimiert), dazu geltende Schwellwerte (`limits` mit
Herkunft), ausgeblendete und verschwundene Checks. Damit zeigt PK95 Zentrale die Geräte wie hier, samt Verlauf, auch wenn
sie den Container nicht erreicht. Je Check: `msg`, `state` (`ok`, `info`, `warn`, `crit`, `unknown`; `info` = in Ordnung mit Hinweis, z. B. offene Updates), `reason` (Grund des Zustands), `mode` (`quiet` nur Anzeige, `new` neu
gefunden), `facts`, `events`; je Wert `t` = Zeitpunkt, 0 ohne Verlauf (Prognosen), `s` = Messreihe, falls sie anders heißt. Andere
Empfänger bekommen weiter nur die Zusammenfassung. Abschalten: „Checks und Messwerte übermitteln“ (Standard: an).
Über die API: `GET /api/v1/summary?details=1`.

```json
{ "id": "k3x9q2", "name": "srv-dc01", "type": "agent", "checks": [
  { "key": "cpu", "name": "CPU", "group": "System", "state": "ok", "since": 1762800000,
    "values": [ { "n": "cpu.usage", "u": "%", "v": 12.5, "t": 1762887590 } ] } ] }
```

Antwort der Zentrale auf einen Push:

```json
{ "ok": true, "details": true, "thresholds": { "rev": "3f9a1c20b7de", "list": [ { "metric": "disk.usage", "warn": 80, "crit": 92 } ] } }
```
