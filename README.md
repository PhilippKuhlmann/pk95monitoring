<div align="center">

<img src="web/ui/logos/monitoring.svg" width="72" alt="">

# PK95 Monitoring

**Server, Netzwerk, Sicherungen und Dienste im Blick – in einem einzigen Docker-Container.**

[![Release](https://img.shields.io/github/v/release/PhilippKuhlmann/pk95monitoring?label=Version)](https://github.com/PhilippKuhlmann/pk95monitoring/releases/latest)
[![Build](https://github.com/PhilippKuhlmann/pk95monitoring/actions/workflows/release.yml/badge.svg)](https://github.com/PhilippKuhlmann/pk95monitoring/actions/workflows/release.yml)
![Plattform](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white)

[Installation](#installation) · [Erste Schritte](#erste-schritte) · [Screenshots](#screenshots) · [Dokumentation](#dokumentation) · [pk95.de](https://pk95.de/produkte/monitoring/)

</div>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp"><img src="docs/images/dashboard-light.webp" alt="Übersicht mit Zustand aller Geräte und Dienste und der Liste der offenen Probleme"></picture>

PK95 Monitoring ist für IT-Dienstleister und Admins gemacht, die kleine und mittlere Umgebungen betreuen: ein Container
je Kunde, deutsche Oberfläche, keine zusätzliche Datenbank und kein Cloud-Dienst. Auffällige Werte erklärt die
Oberfläche: was sie bedeuten und was zu tun ist.

## Was wird überwacht?

| Bereich | Umfang |
|---|---|
| **Virtualisierung** | Proxmox VE (Cluster, Knoten, VMs, Container, ZFS, SMART, Replikation) und Hyper-V (VMs, Prüfpunkte, Replikat) |
| **Server** | Linux und Windows mit Agent: CPU, Arbeitsspeicher, Festplatten, Dienste, Updates, Virenschutz, Systemprotokolle |
| **Anwendungen** | Active Directory, SQL Server, Docker und Podman – vom Agent selbst erkannt |
| **Sicherungen** | Proxmox-Sicherungen, Proxmox Backup Server, Veeam Backup & Replication |
| **Netzwerk** | Switches, NAS und Drucker per SNMP, UniFi-Konsolen mit Access Points und Kameras |
| **Firewalls** | OPNsense, Sophos Firewall, Securepoint UTM: VPN-Tunnel, Hochverfügbarkeit, Dienste, Lizenzen, Firmware-Updates |
| **Hardware** | iDRAC, iLO, XCC und Supermicro über Redfish; USV über SNMP oder NUT |
| **Cloud und Web** | Microsoft 365 / Entra ID, Webseiten, Zertifikate, Domains, Ping, TCP-Ports, DNS |

Dazu kommen:

- **Eigene Dashboards** aus Balken, Säulen, Torten, Ringen, Tachos, Ampelbalken, Verläufen, Zahlen, offenen Problemen, Netzwerkkarte, Text und Uhr, z. B. für alle Hardware-Server – auch im Vollbild auf dem Fernseher, etwa mit einem Raspberry Pi. Die Übersichtsseite lässt sich genauso frei gestalten
- **Alarme** per E-Mail (SMTP oder Microsoft 365), Telegram, ntfy, Gotify oder Webhook – mit Regeln, Eskalation, Ruhezeiten und Wartungsfenstern
- **Abhängigkeiten:** Fällt ein Switch aus, meldet sich nur er und nicht jedes Gerät dahinter
- **Netzwerkkarte**, die zeigt, welches Gerät und welche VM hinter welchem Gerät hängt
- **Statusseiten** für Kunden hinter einem geheimen Link, je Seite für die letzte Stunde, 24 Stunden oder 30 Tage
- **Prognosen und Fristen:** wann ein Speicher voll ist, wann Zertifikate, Domains und Lizenzen ablaufen
- **Auffälligkeiten:** ungewöhnlich hohe Werte im Vergleich zu den Wochen davor, ohne Einrichtung – auf Wunsch von einer
  KI erklärt, mit einem [eigenen Zusatz-Container](docs/ki.md), Vorschau, Kostenlimit und vollständigem Protokoll
- **Netzwerk-Scan**, der noch nicht überwachte Geräte findet und einen passenden Vorschlag macht
- **Verlauf** bis zu einem Jahr und Verfügbarkeitsberichte, auf Wunsch jeden Monat per E-Mail
- **Benutzer** mit drei Rollen, Anmeldung mit Passkey oder Zwei-Faktor-Code
- **Eigene Sicherung** jede Nacht, Wiederherstellen per Klick, und ein Lebenszeichen nach außen, falls das Monitoring selbst ausfällt

Die vollständige Liste steht unter [Alle Funktionen](docs/features.md).

## Screenshots

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/devices-dark.webp"><img src="docs/images/devices-light.webp" alt="Geräteliste mit Ordnern, Zustand, CPU, Arbeitsspeicher und Festplatte"></picture><br><b>Geräte</b> – nach Ordnern, mit Zustand und Auslastung</td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/check-dark.webp"><img src="docs/images/check-light.webp" alt="Detailseite eines Proxmox-Knotens mit Diagrammen"></picture><br><b>Verlauf</b> – Diagramme von einer Stunde bis zu einem Jahr</td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/backups-dark.webp"><img src="docs/images/backups-light.webp" alt="Sicherungsjobs mit den letzten zehn Läufen"></picture><br><b>Sicherungen</b> – alle Jobs mit ihren letzten Läufen</td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/status-page-dark.webp"><img src="docs/images/status-page-light.webp" alt="Öffentliche Statusseite mit den Diensten und ihrem Verlauf"></picture><br><b>Statusseite</b> – für Kunden, ohne Gerätenamen</td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/eventlog-dark.webp"><img src="docs/images/eventlog-light.webp" alt="Auffällige Ereignisse aus Windows- und Linux-Protokollen"></picture><br><b>Systemprotokolle</b> – Windows und Linux, nach Regeln gefiltert</td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/expiry-dark.webp"><img src="docs/images/expiry-light.webp" alt="Ablaufende Zertifikate, Domains, Lizenzen und volle Speicher"></picture><br><b>Ablaufdaten</b> – Zertifikate, Domains, Lizenzen, Speicher</td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/boards-dark.webp"><img src="docs/images/boards-light.webp" alt="Dashboard mit Säulen, Balken, Ringen und Uhr"></picture><br><b>Dashboards</b> – frei gestaltbar, auch für den Fernseher</td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/updates-dark.webp"><img src="docs/images/updates-light.webp" alt="Update-Stand aller Server mit offenen Sicherheitsupdates"></picture><br><b>Updates</b> – Windows, Linux, Proxmox und Firewalls</td>
</tr>
</table>

<sub>Alle Bilder zeigen den Demo-Modus mit simulierten Geräten.</sub>

## Installation

### Voraussetzungen

- Ein Linux-Host (amd64 oder arm64) mit **Docker und dem Compose-Plugin**. Ein Proxmox-LXC-Container geht auch,
  [mit zwei Optionen](docs/installation.md#docker-in-einem-proxmox-lxc-container).
- Der Host erreicht die Geräte, die er abfragen soll, z. B. Proxmox VE auf TCP 8006 und SNMP-Geräte auf UDP 161.
- Browser und Agents erreichen den Host auf **TCP 8443**. Auf Servern mit Agent muss kein Port offen sein.

### 1. Container starten

```bash
mkdir pk95monitoring && cd pk95monitoring
curl -fsSLO https://raw.githubusercontent.com/PhilippKuhlmann/pk95monitoring/main/docker-compose.yml
```

In der `docker-compose.yml` bei `PK95MON_INSTANCE` den Namen des Kunden oder Standorts eintragen, dann:

```bash
docker compose up -d
```

### 2. Einrichtungscode holen

```bash
docker compose exec pk95monitoring cat /data/setup-code
```

### 3. Konto anlegen

`https://<host>:8443` im Browser öffnen, den Einrichtungscode eingeben und ein Konto anlegen. Der Browser warnt beim
ersten Aufruf vor dem selbst erzeugten Zertifikat. Mit einem
[Reverse Proxy](docs/installation.md#hinter-einem-reverse-proxy-empfohlen-mit-eigenem-zertifikat) und einem richtigen
Zertifikat entfällt die Warnung.

<details>
<summary><b>Es klappt nicht?</b></summary>

| Problem | Lösung |
|---|---|
| `denied` oder `unauthorized` beim Laden des Images | Image selbst bauen: `git clone https://github.com/PhilippKuhlmann/pk95monitoring.git`, in den Ordner wechseln und `docker compose up -d --build` ([Details](docs/installation.md#image-selbst-bauen)) |
| `ping_group_range: invalid argument` | Docker läuft in einem LXC-Container: den Wert `"0 65535"` aus der `docker-compose.yml` beibehalten ([Details](docs/installation.md#docker-in-einem-proxmox-lxc-container)) |
| Keine Schreibrechte auf `/data` | Bei einem eingebundenen Verzeichnis vorher `sudo chown 10001:10001 data` ausführen |
| Seite nicht erreichbar | `docker compose ps` und `docker compose logs pk95monitoring` ansehen, Firewall für TCP 8443 prüfen |

</details>

### Demo

Erst einmal ansehen, ohne etwas einzurichten: Die Demo zeigt die „Muster GmbH“ mit 22 simulierten Geräten, offenen
Problemen und 30 Tagen Verlauf.

```bash
docker run --rm --name pk95mon-demo -p 8443:8443 -e PK95_DEMO=1 ghcr.io/philippkuhlmann/pk95monitoring:latest
```

Nach etwa einer halben Minute `https://localhost:8443` öffnen und als **demo** mit dem Passwort **pk95-demo-2026**
anmelden. Die öffentliche Statusseite liegt unter `/status/demo`.

Alle Daten sind erfunden. Du kannst alles ansehen, aber nichts speichern oder ändern, und die Demo baut keine
Verbindung nach außen auf. Sie legt ihre Daten bei jedem Start neu in einem temporären Verzeichnis an; `/data` bleibt
unberührt. Strg+C beendet sie. Für eine Demo hinter einem Proxy siehe
[Öffentliche Demo](docs/installation.md#öffentliche-demo).

## Erste Schritte

1. **Geräte hinzufügen:** *Geräte → Gerät hinzufügen*, oder *Netzwerk-Scan* starten und die Vorschläge übernehmen.
   Welche Rechte ein Gerät braucht, steht unter [Geräte anbinden](docs/devices.md).
2. **Agents installieren:** Unter *Agents* den fertigen Befehl kopieren und auf dem Server ausführen. Nach etwa einer
   Minute erscheint er in der Liste.
3. **Benachrichtigungen einrichten:** *Einstellungen → Benachrichtigungen*, dann „Testnachricht senden“.
4. **Feinschliff:** [Schwellwerte und Wartung](docs/monitoring.md#schwellwerte-und-alarme) anpassen und bei Bedarf eine
   [Statusseite](docs/monitoring.md#statusseiten) einschalten.
5. **Absichern:** Unter *Einstellungen → Sicherung* eine Sicherung herunterladen und woanders aufbewahren. Mit dem
   [Lebenszeichen](docs/monitoring.md#lebenszeichen-wenn-das-monitoring-selbst-ausfällt) erfährst du auch, wenn das
   Monitoring selbst ausfällt.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/agents-dark.webp"><img src="docs/images/agents-light.webp" alt="Seite „Agents“ mit den fertigen Befehlen für Linux und Windows"></picture>

## Aktualisieren

```bash
docker compose pull && docker compose up -d
```

Die Datenbank wird beim Start automatisch angepasst, die Agents aktualisieren sich selbst. Auf Wunsch geht es auch per
Klick in der Oberfläche oder automatisch zu einer festen Zeit, siehe [Sicherung und Update](docs/installation.md#sicherung-und-update). Alle Versionen stehen
unter [Releases](https://github.com/PhilippKuhlmann/pk95monitoring/releases).

## Dokumentation

| Seite | Inhalt |
|---|---|
| [Installation und Betrieb](docs/installation.md) | Mehrere Kunden auf einem Host, Reverse Proxy, Umgebungsvariablen, Benutzer und Rollen, Passkeys, Zwei-Faktor-Anmeldung, Passwort vergessen, Sicherung, Update, Sicherheit |
| [Geräte anbinden](docs/devices.md) | Proxmox, Backup-Server, Veeam, SNMP, USV, Redfish, Firewalls, UniFi, Microsoft 365 |
| [Agent für Linux und Windows](docs/agents.md) | Installation, Befehle, Virenschutz, Active Directory, Hyper-V, SQL Server, Docker |
| [Überwachen und benachrichtigen](docs/monitoring.md) | Checks auswählen, Schwellwerte, Benachrichtigungen, Abhängigkeiten, Wartungsfenster, Dashboards, Statusseiten, Systemprotokolle, Berichte, Netzwerk-Scan |
| [KI-Auswertung](docs/ki.md) | Optionaler Zusatz-Container, was gesendet wird, Kosten, Protokoll |
| [Externe API und Zentrale](docs/api.md) | Nur lesende API und Push an eine zentrale Instanz |
| [Alle Funktionen](docs/features.md) | Die vollständige Liste |
| [Entwicklung](docs/development.md) | Bauen, testen, Releases; Architektur in [DESIGN.md](DESIGN.md) (englisch) |

## So ist es aufgebaut

```
Docker-Host
└─ Container pk95monitoring (je Kunde einer)          Port 8443 (HTTPS, Weboberfläche + Agent-Endpunkte)
   ├─ /data                                           SQLite-Datenbank, Zertifikat, Einrichtungscode, Sicherungen
   ├─ /opt/pk95monitoring/agents                      pk95agent für Linux amd64/arm64 und Windows amd64
   │
   ├─→ Proxmox VE      :8006  REST-API mit API-Token, Zertifikat per Fingerabdruck gepinnt
   ├─→ SNMP-Geräte     :161   Switch (auch UniFi), USV, Drucker, NAS
   ├─→ NUT-Server      :3493  USV (z. B. UniFi UPS)
   ├─→ Netzwerk-Checks        Ping, HTTP(S), TLS, TCP, DNS
   ├─← pk95agent              Linux-/Windows-Server melden sich alle 60 s per HTTPS
   └─→ Zentrale (optional)    Zusammenfassung per HTTPS-Push; oder die Zentrale fragt /api/v1 ab
```

Ein Go-Programm mit SQLite und eingebauter Weboberfläche. Der Container läuft ohne Root-Rechte, und gespeicherte
Zugangsdaten gehen nie zurück an den Browser. Mehr dazu unter [Sicherheit](docs/installation.md#sicherheit).

## Lizenz

PK95 Monitoring ist freie Software unter der [GNU Affero General Public License, Version 3](LICENSE)
(AGPL-3.0-only), Copyright © 2026 Philipp Kuhlmann. Du darfst es nutzen, ändern und weitergeben. Gibst du es weiter
oder bietest du eine geänderte Version über ein Netzwerk an, gehört der Quellcode unter derselben Lizenz dazu.
Mitgelieferte Bibliotheken, Schriften und Daten behalten ihre eigenen Lizenzen.
