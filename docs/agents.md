[← Zurück zur Übersicht](../README.md)

# Agent für Linux und Windows

Installation des PK95-Agents und was er von selbst erkennt: Active Directory, Hyper-V, SQL Server, Virenschutz (Microsoft Defender, Securepoint), SMART-Werte, Docker und Podman.

- [Active Directory](#active-directory)
- [Hyper-V](#hyper-v)
- [SQL Server](#sql-server)
- [Virenschutz](#virenschutz)
- [SMART-Werte der Platten](#smart-werte-der-platten)
- [Docker und Podman](#docker-und-podman)
- [Agent und API kombinieren](#agent-und-api-kombinieren)
- [Zwei Geräte zusammenführen (z. B. UniFi-Konsole und SNMP)](#zwei-geräte-zusammenführen-z-b-unifi-konsole-und-snmp)

Die Seite **Agents** zeigt die fertigen Befehle mit Anmeldeschlüssel, Fingerabdruck und SHA-256-Prüfsummen. Das
Skript lädt den Agent vom Server, prüft die Prüfsumme, meldet ihn an und richtet den Dienst ein. Nach etwa einer
Minute steht der Server in der Liste.

**Linux** (Debian, Ubuntu, RHEL-Familie, Proxmox-Hosts …; amd64 und arm64, systemd) als root oder mit sudo:

```bash
{ printf "PK95_KEY='%s'\n" '…'; curl -fsSL -k --pinnedpubkey 'sha256//…' 'https://monitor.example.de:8443/agent/install.sh'; } | $(command -v sudo) bash -s -- --fingerprint … --sha256-amd64 … --sha256-arm64 …
```

Mit dem selbst erzeugten Zertifikat lädt curl das Skript nur von genau diesem Server (`--pinnedpubkey`), das
Skript prüft den Agent per SHA-256, und der Agent pinnt den Fingerabdruck. Mit einem CA-Zertifikat (z. B. hinter
Caddy) fallen `-k`, `--pinnedpubkey` und `--fingerprint` weg. Der Anmeldeschlüssel steht vor dem Skript im selben
Datenstrom (`printf` ist in die Shell eingebaut) und erscheint so in keiner Befehlszeile: Die ist für jedes Konto
auf dem Host lesbar (`ps`) und landet oft im sudo-Protokoll.

**Windows** (Server 2016 und neuer, Windows 10/11; 64 Bit) in einer Eingabeaufforderung oder PowerShell „Als
Administrator“:

```bat
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; if(-not('PK95Pin'-as[type])){Add-Type '…'}; [Net.ServicePointManager]::ServerCertificateValidationCallback=[PK95Pin]::For('…'); & ([scriptblock]::Create((New-Object Net.WebClient).DownloadString('https://monitor.example.de:8443/agent/install.ps1'))) -Key '…' -Fingerprint '…' -Sha256 '…'"
```

`PK95Pin` ist eine kleine, im Befehl enthaltene Prüfung: Sie akzeptiert nur das Zertifikat mit dem angezeigten
Fingerabdruck. Mit einem CA-Zertifikat entfällt sie samt `-Fingerprint`.

**Von Hand:** Datei unter **Agents → Agent-Dateien** laden (oder aus dem GitHub-Release) und

```bash
PK95_ENROLL_KEY=SCHLÜSSEL pk95agent install --server https://monitor.example.de:8443 --fingerprint SHA256
```

Den Schlüssel liest `pk95agent install` aus der Umgebungsvariablen `PK95_ENROLL_KEY`; `--key SCHLÜSSEL` geht
weiterhin, zeigt ihn aber während der Installation in der Prozessliste.

| Befehl | |
|---|---|
| `pk95agent install --server URL [--key SCHLÜSSEL] [--fingerprint SHA256] [--insecure] [--device GERÄTE-ID [--node KNOTEN]]` | anmelden, Konfiguration schreiben, Dienst einrichten und starten; mit `--device` einem vorhandenen Gerät zuordnen (siehe unten) |
| `pk95agent uninstall` | Dienst, Konfiguration und Zwischenspeicher entfernen (unter Linux auch das Programm) |
| `pk95agent once` | einen Bericht erfassen und als JSON ausgeben (Fehlersuche) |
| `pk95agent run` | im Vordergrund laufen (so startet ihn auch der Dienst) |
| `pk95agent version` | Version anzeigen |

Alle Befehle verstehen `--config PFAD` (Standard: die Konfigurationsdatei unten).

- Programm: `/usr/local/bin/pk95agent` bzw. `C:\Program Files\PK95Agent\pk95agent.exe`
- Konfiguration: `/etc/pk95agent/agent.json` bzw. `C:\ProgramData\PK95Agent\agent.json`
- Der Agent prüft das Server-Zertifikat anhand des Fingerabdrucks – auch wenn es selbst signiert ist; ohne
  Fingerabdruck (CA-Zertifikat) über die Zertifizierungsstellen des Systems.
- Welche Dienste laufen müssen, Intervall und Schwellwerte stellst du auf der Seite des Servers ein; der Agent
  holt sich die Einstellungen mit jeder Meldung.
- **Updates:** Mit „Agents automatisch aktualisieren“ (Einstellungen → Agents, Standard an) ersetzen sich ältere Agents selbst
  durch die neuere Version des Servers (nie durch eine ältere) – nach Prüfung der SHA-256-Prüfsumme, nur vom Server selbst (keine Weiterleitung
  zu anderen Adressen) und nur über geprüftes HTTPS (CA-Zertifikat oder Fingerabdruck). Ein Agent mit `http://`
  oder `--insecure` aktualisiert sich nicht selbst: Ihn bitte von Hand neu installieren.
  - **Signatur:** Ist in den Agent ein Hersteller-Schlüssel eingebaut, installiert er nur Versionen, die damit signiert sind.
    Der Server reicht sie nur weiter und kann ihm kein anderes Programm unterschieben. Selbst gebaute Agents:
    [Entwicklung](development.md#agents-signieren).
  - **Zuerst wenige:** Je Betriebssystem bekommen zwei Agents die neue Version, die übrigen, sobald sie dort 30 Minuten
    läuft. Meldet sich einer der beiden nicht mehr, genügt der andere nach einem Tag. Den Stand zeigt die Seite „Agents“.
  - **Weg zurück:** Startet die neue Version dreimal hintereinander nicht richtig oder meldet sie sich 10 Minuten lang nicht
    beim Server, kehrt der Agent zur bisherigen zurück. Bei einem der ersten beiden Agents – danach bei dreien – hält der
    Server die Verteilung für dieses Betriebssystem an und benachrichtigt dich. Weiter geht es mit der nächsten Version
    oder, wenn du „Agents automatisch aktualisieren“ aus- und wieder einschaltest.
  - Der Weg zurück steckt im Agent, der das Update installiert: Beim Wechsel von Version 1.0.0-rc.1 oder älter gibt es ihn noch
    nicht, erst bei den Updates danach.
- **Umzug des Servers:** Der Agent meldet sich nur bei der Adresse, mit der er installiert wurde. Einer Weiterleitung folgt er
  nur mit HTTP 307 oder 308 auf demselben Server oder von `http://` zu `https://` auf demselben Hostnamen. Bekommt der
  Server einen anderen Namen oder Port, führe den Installationsbefehl mit der neuen Adresse auf jedem Host noch einmal
  aus: Über eine Weiterleitung von der alten Adresse kommen weder Meldungen noch Updates an, im Protokoll des Agents
  steht dann „die Adresse leitet weiter auf …“.
- **Server nicht erreichbar:** Der Agent hebt seine Meldungen auf (bis 1440 Stück und 32 MiB, die ältesten entfallen
  zuerst) und liefert sie nach.
- **Abfrage schlägt fehl** (Hyper-V, SQL Server, SMART …): Nach drei verpassten Abfragen stehen die betroffenen Checks
  auf „unbekannt“, ihre Alarme bleiben offen; bei Docker sofort.
- **Schreibgeschütztes Dateisystem:** Hängt Linux ein beschreibbares Dateisystem nach einem Fehler schreibgeschützt
  ein, meldet der Check der Festplatte eine Warnung.
- Ein neuer Anmeldeschlüssel (Agents → „Neu erzeugen“) sperrt nur neue Installationen; angemeldete Agents haben
  eigene Zugangsdaten.
- **Neu installieren:** Eine erneute Installation auf demselben Host übernimmt das vorhandene Gerät nur mit dessen
  Zugangsdaten – die liest `pk95agent install` aus der alten Konfiguration, wenn der Server gleich bleibt. Fehlt die
  Konfiguration (Host neu aufgesetzt, Agent mit `uninstall` entfernt), beim Gerät unter **Einstellungen →
  Neu registrieren erlauben** eine Stunde freigeben oder das Gerät löschen. So kann niemand mit dem Anmeldeschlüssel
  und der Machine-ID eines Hosts dessen Gerät übernehmen.
- Unter Windows gehört der Ordner `C:\ProgramData\PK95Agent` nach der Installation den Administratoren; ist er ein
  Verweis (Junction), bricht die Installation ab.

## Active Directory

Läuft der Agent auf einem Domänencontroller, überwacht er Active Directory von selbst – ohne Einstellung und ohne
eigene Anmeldung (alle fünf Minuten über das PowerShell-Modul ActiveDirectory; andere Server fragt er nur alle sechs
Stunden, ob sie inzwischen DC sind):

- **Domänencontroller:** Domäne, Standort, globaler Katalog, Funktionsebenen und die FSMO-Rollen dieses DCs.
- **Replikation:** je Partner-DC ein Check über alle Partitionen – fehlgeschlagene Versuche mit Fehlertext (z. B.
  „1722: RPC-Server nicht verfügbar“) sind eine Warnung, überschrittene Tombstone-Lebensdauer ist kritisch; das Alter
  der letzten erfolgreichen Replikation (`ad.repl_age`) warnt ab 12 und ist ab 24 Stunden kritisch.
- **SYSVOL:** DFSR-Zustand (Fehler = kritisch) und die Freigaben SYSVOL und NETLOGON; SYSVOL noch per FRS = Warnung.
- **AD-Dienste:** NTDS, Netlogon, KDC, DNS-Server (wenn installiert), DFS-Replikation und Zeitgeber müssen laufen;
  die AD-Webdienste nur als Warnung.
- **Zeit:** Abweichung zum PDC-Emulator (`ad.time_offset`, Warnung ab 60 Sekunden, kritisch ab 4 Minuten – ab 5 Minuten
  schlägt Kerberos fehl); auf dem PDC-Emulator selbst, ob er eine echte Zeitquelle hat statt der eigenen Uhr.

## Hyper-V

Läuft der Agent auf einem Hyper-V-Host, überwacht er dessen VMs von selbst – ohne Einstellung (alle zwei Minuten,
über die Hyper-V-PowerShell; Hosts ohne Hyper-V fragt er nur alle sechs Stunden):

- **VMs:** je VM ein Check mit CPU, Arbeitsspeicher (Bedarf / zugewiesen) und Laufzeit. Eine VM, die mit dem Host
  startet (automatische Startaktion „immer“ oder „wenn sie lief“), aber aus ist, ist kritisch; ohne automatischen
  Start bleibt eine ausgeschaltete VM OK. Angehalten (meist voller Datenträger) oder VM-Dateien nicht erreichbar = kritisch, verlorener Heartbeat
  (Gast hängt) = Warnung. Replikat-VMs auf dem Replikatserver sind aus und bleiben OK.
- **Prüfpunkte:** Alter des ältesten Prüfpunkts (`checkpoint.age`, Warnung ab 7, kritisch ab 30 Tagen) – vergessene
  Prüfpunkte lassen die Differenzdatei wachsen, bis der Datenträger voll ist.
- **Replikation (Hyper-V-Replikat):** je replizierter VM die Integrität, wie Hyper-V sie bewertet (Warnung /
  Kritisch), mit Replikatserver, Intervall und letzter Übertragung. Angehalten, nicht gestartet, Failover oder
  nötige neue Synchronisierung = Warnung. Meldet Hyper-V „Normal“, obwohl nichts mehr übertragen wird, warnt der
  Check nach vier ausgelassenen Intervallen (mindestens einer Stunde) und ist nach 24 Stunden kritisch – nur bei
  laufenden VMs; auf dem Replikatserver gibt es nach 24 Stunden eine Warnung.

Einzelne VMs schaltest du wie jeden Check mit einer Check-Regel ab oder auf „nur anzeigen“ (`hv:vm:<VM-ID>`,
alle mit `hv:vm:*`). VMs erscheinen und verschwinden ohne Dienste-Inventur, weil sie im Cluster oder bei einem
Replikat-Failover den Host wechseln.

## SQL Server

Läuft auf einem Windows-Server Microsoft SQL Server, überwacht der Agent alle Instanzen von selbst (alle fünf
Minuten; Server ohne SQL Server fragt er nur alle sechs Stunden). Er meldet sich lokal mit Windows-Anmeldung als
**NT-AUTORITÄT\SYSTEM** an. Seit SQL Server 2012 hat dieses Konto dort keine Rechte – einmalig im SQL Server
Management Studio (oder per `sqlcmd -S .\INSTANZ -E`) Leserechte vergeben:

```sql
USE master;
IF SUSER_ID(N'NT AUTHORITY\SYSTEM') IS NULL CREATE LOGIN [NT AUTHORITY\SYSTEM] FROM WINDOWS;
GRANT VIEW SERVER STATE TO [NT AUTHORITY\SYSTEM];
GRANT VIEW ANY DEFINITION TO [NT AUTHORITY\SYSTEM];
USE msdb;
IF USER_ID(N'NT AUTHORITY\SYSTEM') IS NULL CREATE USER [NT AUTHORITY\SYSTEM] FOR LOGIN [NT AUTHORITY\SYSTEM];
ALTER ROLE db_datareader ADD MEMBER [NT AUTHORITY\SYSTEM];
ALTER ROLE SQLAgentReaderRole ADD MEMBER [NT AUTHORITY\SYSTEM];
```

Fehlen die Rechte, sagt es der Check der Instanz und zeigt das T-SQL in seinen Fakten.

- **Instanz:** Version (Jahr, Edition, CU), Dienst und SQL-Server-Agent. Beendet, obwohl automatisch = kritisch;
  Agent beendet = Warnung (geplante Aufträge laufen nicht); Version ohne Support von Microsoft (z. B. 2014, 2016) =
  Warnung.
- **Datenbanken:** Zustand (offline / Wiederherstellung = Warnung, SUSPECT, RECOVERY_PENDING, Notfallmodus =
  kritisch), Größe von Daten und Log, Alter der letzten Voll- oder Differenzsicherung (`backup.age`, Warnung ab 30,
  kritisch ab 54 Stunden; nie gesichert = Warnung). Im Wiederherstellungsmodell „Vollständig“ das Alter der letzten
  Protokollsicherung (`mssql.log_backup_age`, Warnung ab 24, kritisch ab 72 Stunden) – ohne Protokollsicherung wächst
  das Log unbegrenzt (Warnung). **SQL Server Express:** Belegung der 10-GB-Grenze (`mssql.express_usage`, Warnung ab
  80, kritisch ab 95 %). Systemdatenbanken ohne Sicherung warnen nicht, `model` wird nie geprüft.
- **SQL-Agent-Aufträge:** je aktivem Auftrag der letzte Lauf – fehlgeschlagen = kritisch (mit Meldung),
  abgebrochen oder in Wiederholung = Warnung.

Sicherungen mit Veeam (anwendungsgesteuert) oder einem Wartungsplan stehen in msdb und zählen. Einzelne Datenbanken
oder Aufträge schaltest du mit einer Check-Regel ab (`mssql:db:<instanz>/<datenbank>`, `mssql:job:*`).

## Virenschutz

Auf Windows-Servern prüft der Agent den Virenschutz von selbst, ohne Einstellung: **Microsoft Defender** und
**Securepoint Antivirus Pro** (alle 15 Minuten; einen Server ohne den jeweiligen Virenschutz fragt er nur alle sechs
Stunden). Die Checks stehen in der Gruppe **Virenschutz**. Das Alter der Virensignaturen (`av.signature_age`) warnt
bei beiden ab 3 und ist kritisch ab 7 Tagen – beide aktualisieren mehrmals am Tag; sind die Signaturen alt, klemmt das
Update (Internet, Proxy, WSUS).

### Microsoft Defender

- **Microsoft Defender:** Virenschutz oder Echtzeitschutz ausgeschaltet = kritisch, dazu das Alter der Signaturen. Als
  Fakten: Versionen, letzter Schnell- und vollständiger Scan, Manipulationsschutz und Verhaltensüberwachung.
- **Bedrohungen:** die Funde der letzten 30 Tage. Ein Fund, der noch da ist (nicht entfernt, Quarantäne
  fehlgeschlagen), ist kritisch. Ein Fund, den Defender in den letzten 24 Stunden entfernt oder in Quarantäne
  verschoben hat, warnt – jemand sollte wissen, dass auf dem Server Schadsoftware war. Danach steht er nur noch in den
  Fakten. Funde, die ein Administrator zugelassen hat, zählen nicht.

Ist ein anderer Virenschutz zuständig, ist ein abgeschalteter Defender kein Fehler: Im **passiven Modus** sagt der
Check nur „Passiver Modus“, neben Securepoint Antivirus „Nicht aktiv – zuständig ist Securepoint Antivirus“. Ist
Defender ganz entfernt, legt der Agent keine Defender-Checks an.

### Securepoint Antivirus Pro

Der Check **Securepoint Antivirus** liest den Dienst **GuardX**, den Echtzeitschutz aus `conf\guardx.conf` und die
Einträge von Securepoint im Anwendungsprotokoll:

- Dienst GuardX läuft nicht oder Echtzeitschutz ausgeschaltet = kritisch.
- Signaturen: seit dem letzten Update-Lauf (Securepoint prüft alle 20 Minuten) bzw. der letzten neuen Virendatenbank.
- Als Fakten: Version, Virendatenbank und IKARUS-Engine, letzte Aktualisierung, Infektionsliste.

Gefundene Schadsoftware wertet der Agent bei Securepoint noch nicht aus – das kommt, sobald klar ist, wie Securepoint
einen Fund protokolliert.

## SMART-Werte der Platten

Der Agent liest die SMART-Werte der Platten unter Linux und Windows: Temperatur, Verschleiß, defekte Sektoren,
Betriebsstunden und mehr. **Linux** braucht dafür `smartctl` ab Version 7.0:

```bash
apt install smartmontools
```

- Erkannt werden SATA-, SAS- und NVMe-Platten, USB-Platten (wenn das Gehäuse SMART durchreicht) und Platten hinter
  RAID-Controllern, die `smartctl --scan` auflistet. Virtuelle Platten und USB-Sticks entfallen.
- Je Platte gibt es einen Check mit Modell und Seriennummer (`smart:<Seriennummer>`). Er bleibt derselbe, wenn die
  Platte den Anschluss wechselt. USB-Platten gelten als
  [Wechseldatenträger](monitoring.md#wechseldatenträger-usb-festplatten).
- Gelesen wird alle 30 Minuten und wenn eine Platte dazukommt oder fehlt. Schlafende Platten werden nicht geweckt.
- Auf Proxmox-VE-Knoten liest der Agent kein SMART: Dort kommen die Werte über die API.

**Windows** braucht keine Zusatzsoftware: Der Agent fragt die Speicherverwaltung von Windows (wie
`Get-PhysicalDisk` und `Get-StorageReliabilityCounter`) und den Plattentreiber, ab Windows Server 2012.

- Gelesen werden Zustand (gesund, Warnung, fehlerhaft), Temperatur, Verschleiß und Betriebsstunden, bei NVMe-Platten
  außerdem nicht korrigierbare Lese- und Schreibfehler. Bei SATA-Platten kommen die SMART-Attribute des Treibers dazu:
  neu zugewiesene und ausstehende Sektoren, nicht korrigierbare Fehler, CRC-Fehler, Einschaltvorgänge – und ob ein
  Attribut unter der Grenze des Herstellers liegt oder der Treiber einen Ausfall vorhersagt (beides kritisch).
- Der Check heißt wie unter Linux (`smart:<Seriennummer>`), das Gerät steht wie in der Datenträgerverwaltung da
  („Datenträger 0“). Gelesen wird alle 30 Minuten.
- Nicht zu sehen sind Platten hinter einem RAID-Controller: Windows kennt nur dessen logisches Laufwerk. Deren Zustand
  liefert der Controller selbst, z. B. über [Redfish](devices.md#server-hardware-redfish) (iDRAC, iLO). Virtuelle Platten in VMs und USB-Platten,
  deren Gehäuse nichts durchreicht, entfallen ebenfalls.

## Docker und Podman

Läuft auf einem Linux-Server Docker (oder Podman mit seinem Docker-kompatiblen Socket), überwacht der Agent alle
Container von selbst – ohne Einstellung, jede Minute über den lokalen Socket (`/var/run/docker.sock`,
`/run/podman/podman.sock` oder `DOCKER_HOST=unix://…`). Er liest nur, er startet und ändert nichts.

- **Docker:** Version und wie viele Container laufen. Antwortet der Socket nicht mehr (Docker-Dienst gestoppt), ist
  das kritisch; die bekannten Container bleiben dann als „unbekannt“ stehen, ihre Alarme offen.
- **Container:** je Container ein Check mit CPU (100 % = alle Kerne des Hosts bzw. das CPU-Limit), Arbeitsspeicher
  (ohne freigebbaren Cache, wie `docker stats`; Anteil am Limit oder am RAM des Hosts), Netzwerk und Laufzeit.
  Kritisch sind: Healthcheck schlägt fehl (mit der letzten Ausgabe), Neustartschleife („restarting“), und ein
  gestoppter Container, der laufen müsste – Neustart-Richtlinie „always“ oder „unless-stopped“, oder mit Fehlercode
  beendet bei „on-failure“ und in Compose-Projekten. Vom Kernel wegen vollem Speicher beendet (OOM) steht dabei.
  Angehalten (pausiert) = Warnung. Einmal-Container (`docker run` ohne Neustart-Richtlinie, `docker compose run`)
  dürfen beendet sein und bleiben OK. Kritisch ist auch ein Container mit Neustart-Richtlinie oder aus einem
  Compose-Projekt, den Docker gar nicht starten konnte (z. B. Port belegt). Verrät Docker die Einzelheiten eines
  Containers nicht, ist er „unbekannt“.
- **Neustarts:** automatische Neustarts der letzten Stunde (`docker.restarts`, Warnung ab 1, kritisch ab 5) – jeder
  ist ein Absturz; ein `docker restart` von Hand zählt nicht.

Die Checks heißen `docker:ct:<Containername>`, damit sie bleiben, wenn Compose einen Container neu erstellt. Neue
Container erscheinen in der Dienste-Inventur, entfernte als verschwunden. Einzelne Container schaltest du mit einer
Check-Regel ab oder auf „nur anzeigen“ (`docker:ct:<name>`, alle eines Projekts z. B. mit `docker:ct:paperless-*`).
Der Agent läuft als root und darf den Socket daher lesen.

## Agent und API kombinieren

Ein Server, der schon per API oder SNMP überwacht wird – z. B. ein Knoten des Proxmox-Clusters –, kann
zusätzlich den Agent bekommen. Dann bleibt es **ein Gerät**: Die Agent-Daten (Festplatten, Dienste, systemd,
Updates …) ergänzen die API-Daten. Bei einem Proxmox-Cluster gehört jeder Agent zu einem Knoten. Das geht für alle
Gerätearten (Proxmox, SNMP, Netzwerk-Checks).

- **Neu installieren:** Am Gerät „Anhängen“ → „Agent neu installieren“ (bei Proxmox den Knoten wählen). Der
  angezeigte Befehl enthält zusätzlich `--device <Geräte-ID> --node <Knoten>` (Windows: `-Device … -Node …`);
  der Agent wird bei der Anmeldung gleich zugeordnet. Ohne `--node` nimmt der Server bei Proxmox den Knoten mit
  dem Namen des Hosts (Kurzname, ohne Groß-/Kleinschreibung).
- **Vorhandenen Agent zuordnen:** „Anhängen“ → „Vorhandenen Agent zuordnen“. Passt der Hostname oder eine
  IP-Adresse eines Agents zu einem Gerät oder Proxmox-Knoten, schlägt die Seite des Agents die Zuordnung vor
  („Gehört dieser Server zu …?“).
- **Anzeige:** Gerät und Agent sind ein Gerät. Listen und Übersicht zeigen nur das Gerät mit der Kennzeichnung der
  Quellen („API + Agent“); sein Zustand ist der schlechteste aus beiden. Auf der Geräteseite stehen die Checks des
  Agents in derselben Liste wie die des Geräts – mit denselben Zählern, Filtern, Quittieren und Überwachungs-Einstellungen;
  oben beim Namen steht „API + Agent“ mit dem Namen des Agents. Bei einem Cluster tragen die Checks des Agents den
  Knoten im Namen („pve1 · CPU“), die Meldung nennt ihn („pve1: …“) und Alarme heißen „Proxmox-Cluster / pve1“; heißt
  der Knoten wie das Gerät (ein einzelner Host), fällt der Zusatz weg. Eine eigene Seite hat der
  Agent nicht mehr: Jeder Link zu ihm führt zum Gerät.
- **Einstellungen:** Einstellungen, Schwellwerte und Regeln der Agent-Checks gelten weiter für den Agent. Auf der Geräteseite
  unter „Einstellungen“ schaltest du oben zwischen Gerät und Agent um; dort stehen auch „Bearbeiten“, „Lösen“ und „Löschen“
  des Agents. Eine Wartung am Gerät gilt für den Agent mit.
- **Lösen:** In den Einstellungen des Geräts den Agent wählen, dann „Lösen“ – er ist dann wieder ein eigenes Gerät. Wird das Gerät gelöscht,
  werden seine Agents ebenfalls eigenständig.

## Zwei Geräte zusammenführen (z. B. UniFi-Konsole und SNMP)

Wird dasselbe Gerät auf zwei Wegen überwacht – etwa eine Dream Machine als UniFi-Konsole **und** per SNMP, oder ein
Server-Controller per Redfish und SNMP –, lässt sich das eine an das andere anhängen: am Hauptgerät „Anhängen“ →
„Anderes Gerät anhängen“. Danach steht in den Listen nur noch das Hauptgerät (Zustand aus beiden), das angehängte
behält seine Checks, Einstellungen und Alarme („UDM Pro / UDM SNMP“) und lässt sich unter „Einstellungen“ des Hauptgeräts wieder „Lösen“. Haben ein SNMP- oder
Netzwerk-Gerät und ein anderes Gerät dieselbe Adresse, schlägt die Seite des SNMP-Geräts die Zuordnung vor. Es gibt
eine Ebene: An ein angehängtes Gerät hängt man nichts weiter. An einen Backup-Server (Proxmox Backup Server, Veeam)
hängt man den Agent seines Hosts wie bei Proxmox VE, er selbst wird aber nirgends angehängt; Microsoft 365 bleibt
eigenständig.
