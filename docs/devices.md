[← Zurück zur Übersicht](../README.md)

# Geräte anbinden

Je Gerätetyp: was einzurichten ist, welche Rechte nötig sind und was überwacht wird.

- [Proxmox VE](#proxmox-ve)
- [Proxmox Backup Server](#proxmox-backup-server)
- [Veeam Backup & Replication](#veeam-backup--replication)
- [SNMP](#snmp)
- [USV über NUT (z. B. UniFi UPS)](#usv-über-nut-z-b-unifi-ups)
- [Server-Hardware (Redfish)](#server-hardware-redfish)
- [Firewalls (OPNsense, Sophos, Securepoint)](#firewalls-opnsense-sophos-securepoint)
- [UniFi-Konsole (Network und Protect)](#unifi-konsole-network-und-protect)
- [Microsoft 365 / Entra ID](#microsoft-365--entra-id)

## Proxmox VE

Auf einem Proxmox-Knoten als `root` in der Shell einen Benutzer mit Leserechten und ein API-Token anlegen:

```bash
pveum user add pk95mon@pve --comment "PK95 Monitoring"
pveum acl modify / --users pk95mon@pve --roles PVEAuditor
pveum user token add pk95mon@pve monitoring --privsep 0
```

Token-ID `pk95mon@pve!monitoring` und Secret („value“, wird nur einmal angezeigt) unter **Geräte → Gerät
hinzufügen → Proxmox VE** eintragen, Fingerabdruck mit „Abrufen“ holen und mit dem in Proxmox vergleichen.
`PVEAuditor` genügt für Cluster, Knoten, Gäste, Speicher, ZFS, SMART und Sicherungen. Ein Knoten genügt, auch bei
einem Cluster.

Optional für die **Update-Prüfung**: Proxmox verlangt dafür das Recht `Sys.Modify` auf `/nodes`. Es erlaubt auch
Änderungen am Knoten (z. B. Paketquellen aktualisieren) – deshalb nur, wenn die Update-Checks gewünscht sind:

```bash
pveum role add PK95MonUpdates --privs Sys.Modify
pveum acl modify /nodes --users pk95mon@pve --roles PK95MonUpdates
```

Ohne dieses Recht entfallen die Update-Checks; der Knoten zeigt dann einen Hinweis (außer wenn die Updates der
Proxmox-Knoten [nicht überwacht werden](monitoring.md#updates-überwachen-oder-nicht)).

Welche Gäste laufen müssen, steht im Gerät: „Beim Booten starten“ (Standard), alle oder keine; einzelne VMIDs
(Vorlagen, Testmaschinen) lassen sich ausnehmen.

**Speicherplatz der Container:** Bei laufenden LXC-Containern zeigt der Check, wie voll die Root-Platte ist (Messwert
`guest.disk`, Warnung ab 85 %, kritisch ab 95 %) – ganz ohne Agent. Weitere Einhängepunkte (`mp0`, `mp1` …) meldet
Proxmox nicht, und bei VMs sieht es nicht in die Platten hinein: Dafür braucht es den [Agent](agents.md).

**Snapshots:** Jeder Gast zeigt, wie viele Snapshots er hat und wie alt der älteste ist (Messwert `snapshot.age`,
Warnung ab 7, kritisch ab 30 Tagen) – vergessene Snapshots lassen LVM-Thin, ZFS und Ceph stetig volllaufen. Die
Listen werden je Gast alle 30 Minuten gelesen; `PVEAuditor` genügt.

**ZFS und Platten:** Je Pool ein Check mit Zustand, Belegung, Lese-, Schreib- und Prüfsummenfehlern, Datenfehlern und
dem letzten Scrub (Warnung nach 35 Tagen oder wenn es noch keinen gab; nach einem Resilver oder abgebrochenen Scrub
zählt dessen Zeitpunkt). Je Platte ein Check mit den SMART-Werten, alle 30 Minuten gelesen. Platten, die an eine VM
durchgereicht sind, sieht der Knoten nicht – dafür in der VM den [Agent](agents.md#smart-werte-der-platten) nutzen.

**Replikation:** Je Replikationsjob ein Check mit Ziel, Zeitplan und letzter Synchronisierung. Kritisch, sobald ein
Lauf fehlschlägt (mit Fehlertext). Läuft ein Job ohne Fehlermeldung nicht mehr, warnt der Check eine Stunde nach dem
geplanten Lauf und ist nach 24 Stunden kritisch; ein einzelner Lauf darf 12 Stunden dauern. Deaktivierte Jobs bleiben
OK. Neue Jobs alarmieren sofort, ohne dass du sie übernehmen musst; verschwindet einer, meldet es die
Dienste-Inventur. `PVEAuditor` genügt.

**Sicherungen:** Neben fehlgeschlagenen vzdump-Aufgaben zeigt jeder Gast seine letzte Sicherung („Sicherung VM 100
…“, Gruppe Sicherungen): Zeit, Alter, Ziel und Größe aus allen Speichern mit Inhalt „backup“ (NFS, CIFS, PBS …,
alle 15 Minuten gelesen). Warnung ab 30, kritisch ab 54 Stunden (Messwert `backup.age`; bei wöchentlichen
Sicherungen am Gerät höher setzen). Ist eine Sicherung viel kleiner als die davor oder dauert sie viel länger, fällt das
auf ([Auffällige Sicherungen](monitoring.md#auffällige-sicherungen)). Gäste in keinem Sicherungsjob sind eine Warnung; ausgenommene VMIDs zählen
nicht mit. Lässt sich ein Speicher gerade nicht lesen, stehen die Gäste, deren letzte Sicherung dort liegt, auf
„Unbekannt“. Die Sicherungsjobs (Rechenzentrum → Backup) stehen mit ihren letzten 10 Läufen auf der Seite
**Sicherungen**. `PVEAuditor` genügt dafür.

## Proxmox Backup Server

Direkt über die API (HTTPS, Port 8007) mit einem API-Token: unter **Sicherungen → Proxmox Backup Server** Host,
Token-ID und Secret eintragen, Fingerabdruck mit „Abrufen“ holen und „Verbindung testen“. Benutzer und Token brauchen
nur die Rolle **Audit** auf `/` (in der Shell des Backup-Servers):

```sh
proxmox-backup-manager user create pk95mon@pbs --comment "PK95 Monitoring"
proxmox-backup-manager user generate-token pk95mon@pbs monitoring
proxmox-backup-manager acl update / Audit --auth-id pk95mon@pbs
proxmox-backup-manager acl update / Audit --auth-id 'pk95mon@pbs!monitoring'
```

- **Datastores:** Belegung, frei und gesamt (85 / 95 %) und die Speicherprognose wie bei jedem Speicher (siehe
  [Speicherprognose](monitoring.md#speicherprognose)): voll in weniger als 30 Tagen ist eine Warnung, in weniger als 7 Tagen
  kritisch. Die eigene Schätzung des Backup-Servers wird nicht verwendet – sie liegt nach Prune und Garbage
  Collection oft in der Vergangenheit. Ein Wechsel-Datastore (USB-Festplatte), dessen Platte nicht angesteckt ist,
  steht als „Nicht angesteckt“ da, ohne Alarm – oder mit Warnung, wenn du das so einstellst (siehe
  [Wechseldatenträger](monitoring.md#wechseldatenträger-usb-festplatten)).
- **Verifizierung:** ist die neueste Sicherung einer Gruppe bei der Verifizierung durchgefallen, ist das kritisch –
  sie lässt sich womöglich nicht wiederherstellen.
- **Sicherungsgruppen:** neueste Sicherung je Gruppe (auch in Namespaces) mit Alter, Größe und Anzahl.
  Host-Sicherungen (`proxmox-backup-client`) werden wie Proxmox-Gäste nach Alter bewertet (`backup.age`, 30 / 54 h);
  VM- und Container-Gruppen zeigen ihr Alter nur an (`group.age`), denn die bewertet schon Proxmox VE je Gast.
- **Jobs:** letzter Lauf jedes Verify-, Sync-, Prune- und Garbage-Collection-Jobs der letzten 7 Tage
  (Fehler = kritisch, Warnungen = Warnung).

Die Snapshot-Listen werden höchstens zweimal pro Stunde gelesen.

## Veeam Backup & Replication

Ab Version 12 über die REST-API (HTTPS, Port 9419): unter **Sicherungen → Veeam-Server** Host,
Benutzer und Kennwort eintragen, Fingerabdruck mit „Abrufen“ holen (Veeam nutzt ein selbst
signiertes Zertifikat) und „Verbindung testen“. Ein Benutzer mit der Veeam-Rolle **Restore Operator** genügt.

- **Jobs:** ein Check je Job mit letztem Ergebnis (Fehlgeschlagen = kritisch, Mit Warnungen = Warnung), letztem und
  nächstem Lauf, Typ, Ziel und Objekten. Ist ein geplanter Lauf seit über zwei Stunden nicht gestartet, ist das eine
  Warnung – so fallen auch wöchentliche Jobs richtig auf. Deaktivierte Jobs bleiben OK.
- **Repositories:** Belegung, frei und gesamt (Schwellwerte wie bei Speichern: 85 / 95 %). Als belegt zählt alles, was
  nicht frei ist, auch fremde Dateien auf dem Laufwerk; wie viel davon Sicherungen sind, steht in den Details.
  Objektspeicher ohne bekannte Kapazität ohne Werte.

## SNMP

Auf dem Gerät SNMP einschalten und den Monitoring-Host als Abfrager zulassen (UDP 161).

- **v1/v2c:** Community eintragen (Standard `public`, besser eine eigene, nur lesend).
- **v3:** Benutzer, Sicherheitsstufe (`noAuthNoPriv`, `authNoPriv`, `authPriv`), Authentifizierung (MD5, SHA,
  SHA224 … SHA512) und Verschlüsselung (DES, AES, AES192, AES256) mit Passwörtern.
- **Profil:** „Automatisch“ erkennt Switch, UniFi-Switch, USV, Drucker und NAS an `sysObjectID`/`sysDescr`;
  sonst fest wählen.
- „Verbindung testen“ liest Name, Beschreibung und Schnittstellen.
- **Ports:** Alle Schnittstellen eines Switches werden angezeigt (ohne Loopback, höchstens 512). Ein Port ohne
  Link ist normal und bleibt OK („Kein Link“, abgeschaltet: „Deaktiviert“) – Ports dürfen offline gehen. Nur die
  unter **„Alarm bei Link-Ausfall“** ausgewählten Ports (Uplinks, Server, NAS …) werden kritisch, wenn sie den
  Link verlieren. Verkehr und Fehler werden für alle Ports mit Link aufgezeichnet.
- **Eigene Werte:** beliebige numerische OIDs mit Name, Einheit und Faktor.
- **Switches** (Profil „Switch“ und „UniFi-Switch“): LLDP-Nachbarn je Port („Nachbar“, „Nachbar-Port“) und PoE
  (LLDP-MIB, POWER-ETHERNET-MIB): Leistung je Port, PoE-Klasse, Fehler, Gesamtverbrauch und Budget (Warnung ab
  85 %, kritisch ab 95 % Auslastung). Die CPU-Schnittstelle und unbenutzte virtuelle Schnittstellen werden
  ausgeblendet.
- **Diagramme je Port:** In der Port-Liste öffnet „Diagramme“ (oder ein Klick auf die Zeile) Empfangen/Gesendet,
  Fehler und PoE-Leistung des Ports für 1 Stunde bis 1 Jahr.

### UniFi-Switches

Das Profil „UniFi-Switch“ kennt die OIDs der UniFi-Switches (Broadcom FASTPATH, wie EdgeSwitch) und liest
zusätzlich Modell, Firmware, Seriennummer, CPU, Arbeitsspeicher, Temperaturen, Lüfter, Netzteile und die
PoE-Leistung je Port. „Automatisch“ erkennt UniFi-Switches an `sysDescr` (z. B. `USW-Pro-24-PoE, 7.0.50…`)
bzw. `sysObjectID`; nur Modelle, die sich als reines `Linux … mips` melden, muss man von Hand auf
„UniFi-Switch“ stellen.

SNMP einschalten (laut Recherche, nicht an einem Controller geprüft): In **UniFi Network** wird SNMP **global für
alle adoptierten Geräte** eingestellt (Einstellungen, Bereich SNMP-Überwachung): v1/v2c mit Community oder v3 mit
Benutzer. Der Controller kann eine von Hand auf dem Switch gesetzte SNMP-Konfiguration beim nächsten
Provisionieren überschreiben – deshalb im Controller einstellen.

Grenzen (ebenfalls laut Recherche): Kleine Gen2-Modelle ohne „Pro“ (z. B. USW-24-PoE, USW-Lite) liefern über SNMP
oft nur System, CPU und Arbeitsspeicher, teils ohne Switch-Ports, Temperaturen, Lüfter, PoE oder LLDP.
USW-Flex-Mini und die Ultra-Reihe haben kein SNMP. Die Leistung je PoE-Port kommt aus einer Herstellertabelle,
die auf UniFi nicht bestätigt ist – fehlt sie, zeigt der Port nur „aktiv“ ohne Watt. PoE-Klassen über 4 (802.3bt)
kann SNMP nicht melden.

## USV über NUT (z. B. UniFi UPS)

Viele USV werden über einen **NUT-Server** (Network UPS Tools, `upsd`, TCP-Port 3493) abgefragt – z. B. eine
UniFi UPS, ein Synology-/QNAP-NAS oder ein Raspberry Pi mit angeschlossener USV. Unter **Geräte → Gerät
hinzufügen → USV (NUT-Server)** Host, Port (Standard 3493) und optional UPS-Name, Benutzer und Passwort eintragen
(nur nötig, wenn der Server eine Anmeldung zum Lesen verlangt). „Verbindung testen“ listet die USV des Servers;
ein Klick übernimmt den Namen. UPS-Name leer = jede USV des Servers wird überwacht.

**Benutzer und Passwort gehen unverschlüsselt über das Netz.** Lege dafür auf dem NUT-Server einen eigenen Benutzer nur
zum Lesen an (`upsd.users`, ohne `actions`, `instcmds` und `upsmon`), verwende das Passwort nirgends sonst und lass Port 3493 nur
vom Monitoring-Host aus zu.

Je USV gibt es einen Check „USV <Name>“ (bzw. die Beschreibung vom Server; Gruppe USV) mit Ladung, Restlaufzeit,
Last, Ein-/Ausgangsspannung, Leistung, Akkuspannung und Temperaturen sowie Hersteller, Modell, Seriennummer,
Firmware und Akku-Datum. Zustand aus `ups.status`: Netzbetrieb = OK; Batteriebetrieb, „Akku tauschen“ und Bypass
= Warnung; „Akku schwach“, Überlast, ausgeschaltet und „Wird heruntergefahren“ = kritisch. Schwellwerte wie bei
der SNMP-USV: Ladung unter 50 % Warnung / 20 % kritisch, Restlaufzeit unter 10 / 5 Minuten. Ist der NUT-Server
nicht erreichbar, wird die Erreichbarkeit kritisch.

**UniFi UPS** (nicht an einem Gerät geprüft): In UniFi Network bei der USV die Bereitstellung per NUT
(„NUT-Server“) einschalten und – falls angeboten – Benutzer und Passwort vergeben. Dann die IP-Adresse des Geräts,
das den NUT-Server bereitstellt, als Host eintragen und mit „Verbindung testen“ den UPS-Namen ermitteln. Port
3493/TCP muss vom Monitoring-Host aus erreichbar sein.

## Server-Hardware (Redfish)

Unter **Geräte → Hinzufügen → Server-Hardware (iDRAC, iLO, XCC)** die Adresse des Management-Controllers, einen
Benutzer mit **Nur-Lese-Rechten** (iDRAC „Read Only“, iLO nur „Login“, XCC „ReadOnly“) und das Kennwort eintragen,
Fingerabdruck mit „Abrufen“ holen (Controller haben meist ein selbst signiertes Zertifikat) und „Verbindung testen“.
Der Management-Port muss vom Monitoring aus per HTTPS erreichbar sein.

- **Server:** Hersteller, Modell, Seriennummer / Service-Tag, BIOS und Controller-Firmware; ausgeschaltet = kritisch.
  Meldet der Controller einen schlechteren Gesamtzustand, als die einzelnen Checks erklären (z. B. Spannung,
  RAID-Akku), übernimmt der Server-Check ihn.
- **Netzteile:** Zustand jedes Netzteils (ohne Eingangsstrom = kritisch), Redundanz verloren = Warnung,
  Leistungsaufnahme in Watt.
- **Lüfter und Temperaturen:** ausgefallene Lüfter; Temperaturen nach den Grenzwerten des Controllers.
- **Arbeitsspeicher und Prozessoren:** Zustand laut Controller.
- **RAID:** je Controller ein Check, je Volume (degradiert, Wiederaufbau mit Fortschritt) und je Platte (ausgefallen
  = kritisch, Ausfall vorhergesagt = Warnung, Verschleiß bei SSDs als `disk.wearout`). Die Plattenliste wird alle
  fünf Minuten gelesen. Ältere HPE-Firmware ohne die Standard-Ressource „Storage“ liefert keine RAID-Checks.

## Firewalls (OPNsense, Sophos, Securepoint)

**OPNsense** liest das Monitoring über die REST-API, nur lesend. Einmalig in OPNsense:

1. *System → Zugang → Gruppen:* eine Gruppe „monitoring“ mit den Rechten **Dashboard (all)** (bzw. *Diagnostics:
   System Activity*), **Status: Gateways**, **Status: CARP**, **Status: Services**, **System: Firmware**,
   **VPN: IPsec: Status** und **VPN: WireGuard**.
2. *System → Zugang → Benutzer:* einen Benutzer „monitoring“ in dieser Gruppe anlegen und unter **API-Schlüssel** mit
   „+“ einen Schlüssel erzeugen – die Datei enthält `key` und `secret`.
3. Im Monitoring **Geräte → Hinzufügen → OPNsense-Firewall**: Adresse, Schlüssel und Geheimnis eintragen,
   Fingerabdruck mit „Abrufen“ holen und „Verbindung testen“.

- **Gateways:** jede Leitung mit Zustand der Gateway-Überwachung – offline = kritisch, Paketverlust oder hohe Latenz =
  Warnung; Latenz (`gw.latency`) und Verlust (`gw.loss`) als Verlauf. Manuell abgeschaltete Gateways bleiben OK.
- **VPN:** jeder IPsec-Tunnel (getrennt = kritisch) und jeder WireGuard-Peer (letzter Handshake zu alt = Warnung;
  Peers, die nie verbunden waren – z. B. Notebooks –, bleiben OK).
- **Hochverfügbarkeit (CARP):** Master oder Backup; uneinheitlich (Teile Master, Teile Backup) oder INIT = kritisch,
  abgeschaltet/Wartungsmodus = Warnung.
- **Dienste:** jeder eingerichtete Dienst (Unbound, DHCP, OpenVPN, IPsec …) – gestoppt = kritisch.
- **Firmware-Updates** stehen auf der Seite *Updates* (ausstehend = Info, ohne Alarm). OPNsense sucht nur nach Updates, wenn
  man es anstößt – am besten unter *System → Einstellungen → Cron* „Firmware-Updates prüfen“ einplanen.
- **System:** Version, Laufzeit, Arbeitsspeicher, Datenträger, Temperatur. Fehlt dem Schlüssel ein Recht, nennt der
  Check „API-Abfrage“ den Bereich.

**Sophos Firewall** (SFOS, XG/XGS) wird per SNMP überwacht: an der Firewall unter *Verwaltung → SNMP* einen Agent
mit Community (oder SNMPv3) einrichten und dem Monitoring den Zugriff erlauben (*Gerätezugriff → SNMP* für die
Zone). Das Profil „Sophos Firewall“ wird automatisch erkannt und liest die SFOS-MIB:

- **VPN:** jeder IPsec-Tunnel – Site-to-Site getrennt = kritisch, teilweise verbunden = Warnung; Host-zu-Host-
  Verbindungen bauen sich bei Bedarf auf und bleiben OK, nicht aktivierte ebenso.
- **Hochverfügbarkeit:** Zustand beider Geräte – fehlerhaft oder kein Partner = kritisch.
- **Lizenzen:** jedes abonnierte Modul (Network, Web, Email Protection, Sandstorm, Support …) mit Ablaufdatum
  (`license.days`, Warnung ab 30, kritisch ab 7 Tagen; auch unter *Ablaufdaten*), abgelaufen = kritisch.
- **Dienste:** abgestürzte oder eingefrorene Dienste = kritisch, gestoppte Kerndienste (Webadmin, Datenbank,
  Netzwerk, Protokollierung) = Warnung.
- **System:** Modell, Firmware, angemeldete Benutzer, CPU, Arbeitsspeicher, Auslagerung, Speicher und alle Ports.

**Securepoint UTM** wird ebenfalls per SNMP überwacht: an der UTM unter *Netzwerk → SNMP* den Dienst einschalten
(SNMPv3 oder Community) und dem Monitoring den Zugriff erlauben. Das Profil „Securepoint UTM“ wird automatisch erkannt
(SECUREPOINT-MIB, getestet mit UTM 14.1):

- **VPN:** jeder IPsec-Tunnel (getrennt = kritisch), alle IPsec-Subnetzpaare zusammen (eines getrennt = kritisch, ab
  UTM 12.6.2) und jeder WireGuard-Peer (letzter Handshake älter als 5 Minuten = Warnung; nie verbunden = OK).
- **Cluster:** Master/Backup und Synchronisierung – Fehler = kritisch, ausstehend oder Wartungsmodus = Warnung
  (ab UTM 14.0.2).
- **Lizenz:** Restlaufzeit (`license.days`, auch unter *Ablaufdaten*), abgelaufen = kritisch.
- **OpenVPN:** jede Instanz mit Zustand und Zahl der verbundenen Clients (`vpn.clients`); baut sie ihre Verbindung erst
  auf oder ist sie unterbrochen, ist das eine Warnung.
- **Firmware:** installierte und neueste Version, ein verfügbares Update = Warnung (auch unter *Updates*). Dazu steht
  unter *System*, wann die UTM zuletzt ihre Konfiguration gesichert hat.
- **Dienste und Virenmuster:** Dienste im Fehlerzustand und fehlgeschlagene Virenmuster-Updates = Warnung. Ein
  Virenscanner ohne Lizenz (Ikarus ohne je geladene Muster) gilt als „nicht lizenziert“, nicht als Fehler.
- **Verbindungstabelle:** Belegung der conntrack-Tabelle (`conntrack.usage`, Warnung ab 80, kritisch ab 95 %).
- **System:** Firmware, CPU, Arbeitsspeicher, Last, Speicher (mehrfach eingehängte Dateisysteme wie `/data`, `/home`
  und `/root` nur einmal) und alle Schnittstellen.

Der Netzwerk-Scan erkennt alle drei Firewalls und schlägt das passende Vorgehen vor.

## UniFi-Konsole (Network und Protect)

Eine UniFi-OS-Konsole (Dream Machine, Dream Router, Cloud Gateway, Cloud Key, UNVR) liest das Monitoring über dieselbe
Schnittstelle wie die UniFi-Oberfläche – mit einem **lokalen Benutzer**: in der Konsole unter *Admins & Benutzer* einen
Admin mit „Nur lokaler Zugriff“ (ohne UI-Konto, ohne Zwei-Faktor-Anmeldung) und den Rollen **UniFi Network – Nur
anzeigen** und **UniFi Protect – Nur anzeigen** anlegen. Unter **Geräte → Hinzufügen → UniFi-Konsole** Adresse, Benutzer
und Kennwort eintragen, Fingerabdruck mit „Abrufen“ holen (selbst signiertes Zertifikat) und „Verbindung testen“.
Optional lässt sich ein einzelner Network-Standort wählen.

- **Konsole:** Modell, Firmware (verfügbares Update), Versionen von Network und Protect, CPU, Arbeitsspeicher, Temperatur.
- **Internet:** WAN und Internet laut Konsole (getrennt = kritisch, eingeschränkt = Warnung), Latenz, WAN-IP, Anbieter;
  eine getrennte zweite WAN-Leitung (Ausfallleitung) = Warnung.
- **UniFi-Geräte:** jeder übernommene Access Point, Switch und jedes Gateway – getrennt = kritisch, Heartbeat
  fehlt/isoliert = Warnung, während Updates und Bereitstellung kein Alarm; Clients, CPU, Speicher, Temperatur,
  verfügbare Firmware.
- **Protect:** jede Kamera (getrennt = kritisch, verbunden aber nimmt nicht auf, obwohl sie soll = Warnung,
  Aufzeichnung aus = OK), Aufnahmespeicher (voll ist normal – älteste Aufnahmen werden überschrieben) und jede
  Festplatte (fehlerhaft = kritisch).

Diese Schnittstelle dokumentiert Ubiquiti nicht; nach größeren Updates kann sich etwas ändern. Die Statusseite hat
dafür die Vorlage **Videoüberwachung** (Kameras und Aufzeichnung), und der Netzwerk-Scan erkennt UniFi-Konsolen.

## Microsoft 365 / Entra ID

Ein Mandant je Gerät, abgefragt über **Microsoft Graph** mit einer eigenen App-Registrierung, die nur lesen darf.
Unter **Geräte → Hinzufügen → Microsoft 365 / Entra ID** Mandanten-ID, Anwendungs-ID und den Wert des geheimen
Clientschlüssels eintragen und „Verbindung testen“ – der Test zeigt Mandant, Lizenzprodukte, Apps und fehlende
Berechtigungen.

App-Registrierung anlegen (Entra Admin Center → App-Registrierungen → Neue Registrierung), unter
**API-Berechtigungen → Microsoft Graph → Anwendungsberechtigungen** hinzufügen und die **Administratorzustimmung
erteilen**:

| Berechtigung | wofür |
|---|---|
| `Organization.Read.All` | Mandant, Entra-Connect-Synchronisierung, Lizenzen (Pflicht) |
| `Domain.Read.All` | Domains und ihre Verifizierung |
| `LicenseAssignment.Read.All` | Abonnements (Testversionen, Ablauf) |
| `Application.Read.All` | Geheimnisse und Zertifikate der App-Registrierungen |
| `ServiceHealth.Read.All` | Microsoft-Dienststatus |

Fehlt eine, meldet der Check **Berechtigungen** eine Warnung – der Rest läuft weiter. Benutzer, Postfächer und Dateien
liest das Monitoring nicht. Abgefragt wird alle 5 Minuten; Lizenzen, Apps und Domains alle 30 Minuten.

- **Mandant:** Name, Standarddomain, verifizierte Domains; eine nicht verifizierte Domain = Warnung.
- **Entra Connect Sync** (nur mit Synchronisierung aus dem lokalen AD): Alter der letzten Synchronisierung
  (`m365.sync_age`, Warnung ab 3, kritisch ab 12 Stunden; normal alle 30 Minuten), letzte Kennwort-Synchronisierung.
- **Lizenzen:** je Produkt zugewiesen, vorhanden und frei (`m365.lic_free`, ohne Standard-Grenze); überbelegt oder
  abgelaufen mit Kulanzzeit = Warnung, gesperrt = kritisch. Testversionen und auslaufende Abonnements zählen herunter
  (`m365.sub_days`, Warnung unter 14, kritisch unter 3 Tagen). Kostenlose Self-Service-Produkte erscheinen nicht.
- **App-Registrierungen:** je App mit Geheimnis oder Zertifikat die Restlaufzeit des am längsten gültigen
  (`m365.cred_days`, Warnung unter 30, kritisch unter 7 Tagen) – auch die App des Monitorings selbst. Apps, deren
  Geheimnisse alle seit über 30 Tagen abgelaufen sind, gelten als stillgelegt.
- **Microsoft-Dienststatus:** gestörte Dienste mit der Meldungsnummer (z. B. EX123456); eingeschränkt = Warnung,
  Ausfall = kritisch. Hinweise von Microsoft werden nur gezählt.

App-Geheimnisse und auslaufende Abonnements stehen auch auf der Seite **Ablaufdaten**.
