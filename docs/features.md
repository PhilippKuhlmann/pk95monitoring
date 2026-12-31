[← Zurück zur Übersicht](../README.md)

# Alle Funktionen

- **Proxmox VE über die API:** Cluster (Quorum, Knoten online), Knoten (CPU, RAM, Last, Root-Platte), VMs und
  Container (laufen sie, die mit „Beim Booten starten“ laufen müssen?), Speicher, ZFS-Pools, Platten (SMART,
  SSD-Verschleiß), Updates und Sicherungen (fehlgeschlagene vzdump-Aufgaben der letzten 24 Stunden). Ein Token mit
  Leserechten auf einem Knoten genügt, auch für einen ganzen Cluster.
- **Linux- und Windows-Server mit dem PK95-Agent:** CPU, Arbeitsspeicher, Auslagerung, Festplatten, Netzwerk,
  Dienste (systemd-Units bzw. Windows-Dienste, auf Wunsch alle automatisch startenden), fehlgeschlagene
  systemd-Units, SMART-Werte der Platten (Linux auch USB, Windows ohne Zusatzsoftware), Updates (apt, dnf, Windows Update; Neustart nötig = Warnung; unter Windows auch letzte
  Installation und fehlgeschlagene Updates) und unter Windows das Ereignisprotokoll – nach Regeln (Festplattenfehler,
  Bluescreen, fehlgeschlagene Sicherung, abgestürzte Dienste, Anmeldeversuche …) statt jeder Fehlermeldung; unter
  Linux ebenso das systemd-Journal (OOM-Killer, E/A- und Dateisystemfehler, SMART, Programmabstürze,
  SSH-Anmeldeversuche …). Harmlose Meldungen blendet „Ignorieren“ für ein Gerät oder alle aus. Der Agent schickt seine Werte per HTTPS an den Server – auch hinter einer Firewall, ohne
  offene Ports beim Kunden-Server. Ist der Server kurz nicht erreichbar, puffert er und liefert nach.
  Unter Windows erkennt er außerdem Domänencontroller (Active Directory), Hyper-V-Hosts und **SQL Server**
  (Instanzen, Datenbanken, Sicherungen, SQL-Agent-Aufträge) und überwacht sie von selbst, ebenso den **Virenschutz**
  (Microsoft Defender und Securepoint Antivirus: Echtzeitschutz, Alter der Signaturen, bei Defender auch Funde); unter Linux ebenso
  **Docker- und Podman-Container** (läuft er, Healthcheck, Neustartschleifen, CPU, Arbeitsspeicher, Netzwerk).
- **SNMP-Geräte (v1, v2c, v3):** Switches (Ports, Verkehr, Fehler, LLDP-Nachbarn, PoE; Diagramme je Port),
  UniFi-Switches mit eigenem Profil (CPU, Arbeitsspeicher, Temperaturen, Lüfter, Netzteile, PoE-Budget), USV
  (Akku, Restlaufzeit, Last, Spannungen; RFC 1628 und APC), Drucker (Toner, Seitenzähler), NAS (Synology:
  Platten, RAID, Temperaturen) sowie CPU, Arbeitsspeicher und Speicher über HOST-RESOURCES-MIB und eigene OIDs.
- **Server-Hardware über den Management-Controller** (Dell iDRAC, HPE iLO, Lenovo XCC, Supermicro per Redfish):
  Netzteile und Redundanz, Lüfter, Temperaturen, Arbeitsspeicher, Prozessoren, RAID-Controller, Volumes und Platten –
  ohne Software auf dem Server, auch wenn das Betriebssystem steht.
- **UniFi-Konsolen** (Dream Machine, Cloud Gateway, Cloud Key, UNVR): Access Points, Switches und Gateways
  (offline, Firmware-Updates), Internetverbindung und WAN-Ausfallleitung, UniFi-Protect-Kameras (getrennt, nimmt
  nicht auf), Aufnahmespeicher und Festplatten.
- **Firewalls:** OPNsense über die API (Gateways und WAN-Ausfall, IPsec- und WireGuard-Tunnel, CARP-Hochverfügbarkeit,
  Dienste, Firmware-Updates), Sophos Firewall und Securepoint UTM per SNMP (VPN-Tunnel, HA-Cluster, ablaufende
  Lizenzen, Dienste, bei Securepoint auch Firmware-Updates).
- **Microsoft 365 / Entra ID** über Microsoft Graph: Entra-Connect-Synchronisierung, Lizenzen (frei, überbelegt,
  Kulanzzeit, Testversionen), ablaufende Geheimnisse und Zertifikate von App-Registrierungen, Domains und der
  Microsoft-Dienststatus.
- **USV über einen NUT-Server** (Network UPS Tools, z. B. UniFi UPS): Akku, Restlaufzeit, Last, Spannungen,
  Leistung, Temperaturen und Status (Netz-/Batteriebetrieb, Akku schwach, Akku tauschen, Überlast …).
- **Agent und API kombiniert:** Ein Agent lässt sich einem per API oder SNMP abgefragten Gerät zuordnen (z. B.
  einem Knoten des Proxmox-Clusters) – ein Gerät, alle Daten.
- **Netzwerk-Checks** für jedes Gerät: Ping (Antwortzeit, Verlust), HTTP(S) (Statuscode, Antwortzeit,
  Schlüsselwort), TLS-Zertifikat (Resttage), TCP-Port, DNS (Antwort, erwarteter Wert) und Domain-Ablauf (RDAP).
- **Sicherungen:** letzte Sicherung jedes Proxmox-Gasts (auch auf PBS), Proxmox Backup Server direkt (Datastores,
  Verifizierung, Sicherungsgruppen, Sync-/Prune-/Verify-Jobs), Veeam Backup & Replication (Jobs, ausgefallene Läufe,
  Repositories) und eine eigene Seite mit allen Sicherungen.
  Ist eine Sicherung plötzlich viel kleiner als üblich, warnt das Monitoring, auch wenn sie als erfolgreich gilt.
- **Übersicht (Dashboard):** oben farbige Status-Badges, getrennt nach Geräten (online, offline) und Diensten (Grün =
  OK, Gelb = Warnung, Rot = Kritisch). Ein Gerät, das offline ist, zählt nur bei den Geräten, seine Dienste zählen
  solange nicht mit. Darunter vier kleine Felder: Sicherungen, Speicher, der bald voll ist, das nächste Ablaufdatum und
  offene Updates – grau, solange nichts zu tun ist. Kommen Benachrichtigungen nicht an, steht das ganz oben in Rot. Ein Klick auf „Offline“, „Warnung“ oder „Kritisch“ filtert die Tabelle der offenen Probleme
  (immer vollständig, sortiert nach Offline, Kritisch, Warnung; direkt quittierbar); darunter steht als zweite Tabelle, was in den letzten 12 Stunden passiert ist.
  Quittierte Probleme stehen eingeklappt unter „Quittiert“ und zählen nicht als Warnung oder Kritisch.
- **Eigene Dashboards:** Übersichten aus Kacheln, z. B. CPU, Arbeitsspeicher und Festplatten aller Hardware-Server – als
  Balken, Säulen, Torte, Ring, Tacho, Ampelbalken (Grün, Gelb, Rot), Verlauf oder große Zahl, dazu offene Probleme, Zustand, Hinweise und Ereignisse wie auf der Übersicht, die Netzwerkkarte, freier Text und eine Uhr. Auch die Übersichtsseite selbst ist frei gestaltbar. Messwert, Geräte, Farben, Größe und Anordnung sind frei wählbar; Vorlagen für Übersicht, Proxmox-Cluster, Proxmox-Server und Hardware-Server sind sofort fertig
  ([Anleitung](monitoring.md#eigene-dashboards)). Auf dem **Fernseher** laufen sie im Vollbild und ohne Anmeldung über
  einen geheimen Link, z. B. mit einem [Raspberry Pi](installation.md#fernseher-mit-raspberry-pi).
- **Übersichten:** Update-Stand aller Server, Systemprotokolle (Windows und Linux) mit Regeln und Ausnahmen, Ablaufdaten aller Zertifikate und Domains samt Speicherprognose („voll in 23 Tagen“), Verfügbarkeitsberichte
  (auch als Monatsbericht per E-Mail): Ausfälle und Beeinträchtigungen betriebskritischer Checks senken die
  Verfügbarkeit, Warnungen wie „Speicher fast voll“ stehen nur als Hinweis darin.
- **Alarme und Benachrichtigungen** per E-Mail (SMTP oder Microsoft 365), Telegram, ntfy, Gotify oder Webhook – mit Schwellwerten,
  Hysterese, Quittieren und Wartung – spontan oder als wiederkehrendes Wartungsfenster für Geräte und Ordner
  (z. B. monatlich zum Patchday). Benachrichtigungsregeln legen fest, wer was bekommt – mit Erinnerung,
  Eskalation und Ruhezeit samt Zusammenfassung am Morgen.
- **Abhängigkeiten:** Fällt ein Switch, eine Firewall oder ein Host aus, meldet sich nur dieses Gerät, nicht jedes dahinter
  ([Anleitung](monitoring.md#abhängigkeiten-zwischen-geräten)).
- **Netzwerkkarte:** zeigt vom Internet über den Router bis zur VM, was hinter was hängt, mit Zustand und eigener Reihenfolge.
  Abhängigkeiten ziehst du direkt auf der Karte. Sie steht
  senkrecht oder waagerecht, mit einklappbaren VMs, auch als Kachel auf dem Dashboard und dem Fernseher
  ([Anleitung](monitoring.md#netzwerkkarte)).
- **Symbole:** Jedes Gerät bekommt automatisch ein passendes Symbol, z. B. Switch, Drucker oder NAS, oder du wählst selbst eines.
- **Lebenszeichen:** Das Monitoring ruft regelmäßig einen Dienst außerhalb auf (PK95 Uptime, Uptime Kuma, healthchecks.io).
  Fällt es selbst aus, schlägt dieser Alarm.
- **Netzwerk-Scan:** sucht in den Netzen des Kunden nach Geräten, die noch nicht überwacht werden (Proxmox,
  Backup-Server, iDRAC/iLO, Drucker, USV, Switches, NAS, Windows- und Linux-Server …), und schlägt vor, wie sie
  überwacht werden – ein Klick öffnet den passenden Dialog vorausgefüllt.
- **Statusseiten für Kunden:** öffentliche Seiten (eine oder mehrere, je mit eigenem Zeitraum) hinter einem geheimen Link – Zustand der Dienste, Verlauf der
  letzten 30 Tage, angekündigte Wartung und ein Hinweis bei Störungen, ohne Gerätenamen oder Details.
- **Verlauf:** Diagramme bis zu einem Jahr (Rohwerte 2 Tage, 5-Minuten-Werte 35 Tage, Stundenwerte 400 Tage).
  Ereignisse bleiben 180 Tage, beendete Alarme 400 Tage; alles einstellbar unter *Einstellungen → Allgemein*.
  Neben dem letzten Wert steht der Durchschnitt (Ø) des gezeigten Zeitraums, auch nach dem Hineinzoomen;
  bei bis zu drei Messreihen ist er zusätzlich als gepunktete Linie eingezeichnet.
  Stehen zwei Diagramme nebeneinander, vergrößert der Knopf oben rechts eines auf die volle Breite (wird je
  Messwert im Browser gemerkt).
  Zum Hineinzoomen im Diagramm mit der Maus einen Ausschnitt markieren (Doppelklick oder „Herauszoomen“
  vergrößert wieder, „Zurück“ geht Schritt für Schritt zurück, die Pfeile blättern früher/später);
  „Zeitraum …“ zeigt ein Fenster mit selbst gewählter Uhrzeit von–bis. Auf der Tastatur: `+` und `−`
  im Diagramm. Ein Fenster in der Vergangenheit zeigt keine Prognose und lädt nicht automatisch neu.
- **Sicherung per Klick:** täglich von selbst, auf Knopfdruck und verschlüsselt zum Herunterladen. Wiederherstellen geht in
  der Oberfläche, auch in eine neue Installation.
- **Benutzer und Rollen:** Administrator, Bediener (quittiert Alarme, setzt Wartung, baut Dashboards) und „Nur lesen“,
  z. B. für den Kunden selbst. Bei quittierten Alarmen steht, wer es war. Anmeldung mit Passwort, Passkey und
  optional [Zwei-Faktor-Anmeldung](installation.md#zwei-faktor-anmeldung) per Authenticator-App.
- **Externe API** (nur lesend, API-Token) und optional Push der Zusammenfassung an eine **Zentrale**, die alle
  Kunden-Container zusammenführt.
- **Auffälligkeiten:** Werte weit über dem, was zu dieser Uhrzeit üblich ist (Datenmengen, CPU, Temperaturen,
  Antwortzeiten …), aus dem eigenen Verlauf berechnet, ohne KI und ohne Alarm.
- **KI-Auswertung (optional, eigener Container):** erklärt eine Auffälligkeit oder einen Alarm auf Knopfdruck über die Hetzner Inference
  API oder gibt eine Gesamteinschätzung der Umgebung, bei der jeder Punkt auf die Fakten dahinter verlinkt. Vorschau des genauen Textes, Platzhalter statt Namen und Adressen, Monatslimit, Protokoll mit Token, Kosten und
  Wortlaut. Ohne den Zusatz kann das Monitoring nichts an eine KI senden.
