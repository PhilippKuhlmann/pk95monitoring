// The page of one check: values, charts and what they mean.
"use strict";

// ---------- check page (/devices/<id>/checks/<key>): one check with its charts ----------
// ---------- explanations (check page: "Was bedeutet das?") ----------
// EXPLAIN: per metric what it measures, why a bad value matters and what to do. Texts for the
// end user (German); `code` marks commands to run on the host.
const EXPLAIN = {
  "disk.media_errors": { what: "Wie oft die NVMe-SSD Daten nicht mehr fehlerfrei lesen konnte – auch nicht mit ihrer eingebauten Fehlerkorrektur (ECC). Der Zähler steigt nur und wird nie zurückgesetzt.",
    why: "Die betroffenen Daten können beschädigt sein. Ein einzelner Fehler kann ein Ausreißer sein (z. B. nach einem Stromausfall). Steigt der Zähler weiter, verschleißt der Flash-Speicher oder der Controller hat ein Problem – die SSD kann bald ausfallen.",
    todo: ["Prüfen, ob die Sicherungen aktuell sind und sich zurückspielen lassen.", "Auf dem Server `smartctl -a /dev/<platte>` ausführen und das Fehlerprotokoll („Error Information Log“) ansehen.", "Bei ZFS einen Scrub starten (`zpool scrub <pool>`) – er findet beschädigte Blöcke und repariert sie aus der Spiegelung.", "Steigt der Wert weiter: SSD tauschen. Bleibt er stehen, den Alarm quittieren: Er meldet sich wieder, sobald der Zähler steigt."] },
  "disk.temp": { what: "Die Temperatur der Platte laut SMART.",
    why: "Zu warme Platten altern schneller. SSDs drosseln ab etwa 70 °C ihre Geschwindigkeit (Thermal Throttling), und dauerhafte Hitze lässt die Flash-Zellen ihre Ladung schneller verlieren – Daten können unlesbar werden. Festplatten fühlen sich bis etwa 45 °C wohl; darüber steigt die Ausfallrate deutlich.",
    todo: ["Lüfter und Luftstrom prüfen: Staub, ausgefallener Lüfter, verdeckte Öffnungen.", "Raumtemperatur im Serverraum prüfen.", "NVMe-SSDs ohne Kühlkörper: Kühlkörper nachrüsten.", "Kurze Spitzen bei viel Last (Sicherung, Scrub) sind normal – dauerhaft hohe Werte nicht."] },
  "disk.wearout": { what: "Wie viel der vom Hersteller garantierten Schreibmenge (TBW) die SSD schon verbraucht hat. 100 % heißt: Lebensdauer laut Hersteller erreicht.",
    why: "Flash-Zellen vertragen nur eine begrenzte Zahl von Schreibvorgängen. Je näher an 100 %, desto eher fallen Zellen aus; viele SSDs schalten dann in einen Nur-Lesen-Modus und der Server steht.",
    todo: ["Ersatz-SSD einplanen und rechtzeitig tauschen.", "Prüfen, was so viel schreibt – z. B. Protokolle, Auslagerung, viele Snapshots.", "Für Server Enterprise-SSDs mit hoher Schreibfestigkeit (TBW/DWPD) verwenden, besonders unter ZFS oder Ceph."] },
  "disk.spare": { what: "Der Reservespeicher der NVMe-SSD, mit dem sie defekte Zellen ersetzt (100 % = noch unbenutzt).",
    why: "Sinkt die Reserve, ersetzt die SSD schon viele defekte Zellen. Unter dem Grenzwert des Herstellers (meist 10 %) ist ein Ausfall absehbar.",
    todo: ["Sicherungen prüfen.", "SSD zeitnah tauschen."] },
  "disk.pending": { what: "Sektoren, die beim Lesen nicht gelesen werden konnten und darauf warten, beim nächsten Schreiben ersetzt zu werden.",
    why: "Die Daten in diesen Sektoren sind zurzeit nicht lesbar – ein deutliches Zeichen für eine beschädigte Oberfläche oder einen schwächelnden Lesekopf. Meist folgen weitere Fehler.",
    todo: ["Sicherungen prüfen.", "Bei ZFS oder RAID einen Scrub bzw. eine Prüfung starten, damit die Daten aus der Redundanz neu geschrieben werden.", "Einen langen SMART-Selbsttest starten: `smartctl -t long /dev/<platte>`.", "Platte tauschen – vor allem, wenn der Wert steigt."] },
  "disk.reallocated": { what: "Sektoren, die die Platte als defekt erkannt und durch Reservesektoren ersetzt hat.",
    why: "Einzelne ersetzte Sektoren kommen vor. Steigt der Zähler, verschlechtert sich die Oberfläche, und irgendwann sind die Reservesektoren aufgebraucht.",
    todo: ["Wert beobachten: Bleibt er über Wochen gleich, ist das meist unkritisch – dann den Alarm quittieren. Er meldet sich wieder, sobald der Zähler steigt.", "Steigt er: Sicherungen prüfen und die Platte tauschen."] },
  "disk.uncorrectable": { what: "Lesefehler, die die Platte auch mit ihrer Fehlerkorrektur nicht beheben konnte.",
    why: "Daten wurden nicht korrekt gelesen. Ohne Redundanz (RAID, ZFS-Spiegel) können Dateien oder VM-Festplatten beschädigt sein.",
    todo: ["Sicherungen prüfen.", "Bei ZFS einen Scrub starten (`zpool scrub <pool>`).", "Platte tauschen, wenn der Wert steigt."] },
  "disk.crc_errors": { what: "Übertragungsfehler zwischen Platte und Controller.",
    why: "Das ist fast immer ein Problem mit Kabel, Stecker oder Backplane – nicht mit der Platte selbst. Die Übertragung wird wiederholt, kann aber langsam werden.",
    todo: ["SATA-Kabel tauschen bzw. Stecker prüfen, notfalls einen anderen Port verwenden.", "Der Zähler bleibt danach stehen, er sinkt nicht – wichtig ist, dass er nicht weiter steigt."] },
  "zfs.errors": { what: "Lese-, Schreib- und Prüfsummenfehler der Platten im Pool (aus `zpool status`).",
    why: "ZFS hat beschädigte oder nicht lesbare Daten entdeckt. Mit Redundanz repariert ZFS sie selbst – die Ursache (Platte, Kabel, Controller oder Arbeitsspeicher) bleibt aber bestehen.",
    todo: ["Auf dem Server `zpool status -v <pool>` ansehen: Welche Platte zählt Fehler?", "SMART-Werte dieser Platte und das Kabel prüfen.", "Nach der Behebung `zpool clear <pool>` ausführen und einen Scrub starten."] },
  "ad.repl_age": { what: "Wie viele Stunden die letzte erfolgreiche eingehende Replikation von diesem Partner-Domänencontroller zurückliegt (älteste Partition).", why: "Repliziert ein DC nicht mehr, laufen Kennwörter, Konten und Gruppenrichtlinien auseinander – Anmeldungen schlagen an einem Standort fehl. Nach der Tombstone-Lebensdauer (meist 180 Tage) darf der Partner gar nicht mehr replizieren.", todo: ["Auf dem DC „repadmin /showrepl“ und „repadmin /replsummary“ ausführen.", "Erreichbarkeit, DNS-Auflösung und Firewall (RPC, Port 135 und dynamische Ports) zum Partner prüfen.", "Nach der Ursache „repadmin /syncall /AdeP“ ausführen."] },
  "m365.sync_age": { what: "Wie viele Stunden die letzte Synchronisierung von Entra Connect (oder Cloud Sync) aus dem lokalen Active Directory zurückliegt. Normal läuft sie alle 30 Minuten.", why: "Steht die Synchronisierung, kommen neue Mitarbeiter, Kennwortänderungen, Sperrungen und Gruppenänderungen nicht in Microsoft 365 an – ausgeschiedene Mitarbeiter können sich weiter anmelden.", todo: ["Auf dem Entra-Connect-Server den Dienst „Microsoft Azure AD Sync“ (ADSync) prüfen und starten.", "Im Synchronization Service Manager die letzten Läufe und Fehler ansehen.", "In PowerShell „Start-ADSyncSyncCycle -PolicyType Delta“ ausführen.", "Ist das Konto des Connectors abgelaufen oder gesperrt? Ist der Server aktuell (alte Versionen werden abgeschaltet)?"] },
  "m365.cred_days": { what: "Wie viele Tage das Geheimnis oder Zertifikat der App-Registrierung noch gültig ist (das am längsten gültige zählt).", why: "Läuft es ab, hört die Anwendung schlagartig auf zu funktionieren – Scan-to-Mail, Sicherungen, Schnittstellen oder dieses Monitoring.", todo: ["Im Entra Admin Center unter App-Registrierungen → Zertifikate & Geheimnisse ein neues Geheimnis anlegen.", "Den neuen Wert in der Anwendung eintragen (bei dieser Überwachung: am Gerät unter Bearbeiten).", "Das alte Geheimnis danach löschen. Wird die App nicht mehr gebraucht, die App-Registrierung entfernen."] },
  "conntrack.usage": { what: "Wie voll die Verbindungstabelle (conntrack) der Firewall ist – jede offene Verbindung belegt einen Eintrag.", why: "Ist die Tabelle voll, verwirft die Firewall neue Verbindungen: Webseiten laden nicht, VPN und Telefonie brechen ab.", todo: ["Prüfen, ob ein Gerät ungewöhnlich viele Verbindungen öffnet (Schadsoftware, falsch konfigurierte Anwendung).", "Bei dauerhaft hoher Last die Tabellengröße der Firewall erhöhen oder eine größere Appliance einplanen."] },
  "gw.latency": { what: "Antwortzeit des Überwachungsziels über diese Leitung, wie die OPNsense-Gateway-Überwachung (dpinger) sie misst.", why: "Steigt die Latenz deutlich, ist die Leitung überlastet oder gestört – Telefonie und Videokonferenzen leiden zuerst.", todo: ["Auslastung der Leitung prüfen (Sicherungen, große Uploads).", "Bei dauerhaft hohen Werten den Anbieter kontaktieren."] },
  "gw.loss": { what: "Anteil der verlorenen Pakete zum Überwachungsziel dieser Leitung.", why: "Paketverlust bremst jede Verbindung; ab einem Grenzwert schaltet OPNsense auf die Ausfallleitung um.", todo: ["Modem bzw. Router des Anbieters und die Kabel prüfen.", "Störung beim Anbieter melden, wenn der Verlust bleibt."] },
  "license.days": { what: "In wie vielen Tagen die Lizenz bzw. das Abonnement der Firewall abläuft (z. B. Sophos Network oder Web Protection).", why: "Läuft ein Abonnement ab, fallen seine Schutzfunktionen weg – IPS, Webfilter, Sandbox oder Support –, ohne dass die Firewall laut meldet.", todo: ["Die Verlängerung beim Händler bzw. im Sophos-Partnerportal bestellen.", "Nach der Verlängerung in der Firewall die Lizenzen synchronisieren (Sophos: Verwaltung → Lizenzierung → „Lizenzen synchronisieren“)."] },
  "m365.sub_days": { what: "In wie vielen Tagen das Abonnement endet – angezeigt für Testversionen und Abonnements, die abgelaufen oder gesperrt sind.", why: "Endet es, verlieren die Benutzer die Lizenz: erst Kulanzzeit, dann gesperrt, am Ende werden Daten gelöscht.", todo: ["Im Microsoft 365 Admin Center unter Abrechnung → Ihre Produkte das Abonnement verlängern oder kaufen.", "Bei einer Testversion entscheiden, ob sie in ein bezahltes Abonnement übergehen soll.", "Wird das Produkt nicht mehr gebraucht, die Lizenzen den Benutzern entziehen."] },
  "m365.lic_free": { what: "Wie viele Lizenzen dieses Produkts noch frei sind (gekauft minus zugewiesen).", why: "Ohne freie Lizenz lässt sich kein neuer Mitarbeiter einrichten; zu viele freie Lizenzen kosten Geld.", todo: ["Vor einem Neuzugang rechtzeitig Lizenzen nachkaufen.", "Lizenzen ausgeschiedener Mitarbeiter entziehen.", "Eine Warnschwelle für wenige freie Lizenzen am Gerät unter Schwellwerte (Messwert m365.lic_free, unterhalb) setzen."] },
  "unifi.storage_usage": { what: "Wie voll der Aufnahmespeicher von UniFi Protect ist.", why: "Ein voller Speicher ist bei Protect normal: die ältesten Aufnahmen werden überschrieben. Wächst die Zahl der Kameras, sinkt aber die Zeit, die zurückreicht.", todo: ["In Protect unter Einstellungen → Aufzeichnung die Aufbewahrungsdauer prüfen.", "Für längere Aufbewahrung eine größere oder zusätzliche Festplatte einbauen."] },
  "unifi.latency": { what: "Antwortzeit ins Internet, wie die UniFi-Konsole sie misst.", why: "Hohe Latenz macht Telefonie, Videokonferenzen und Cloud-Anwendungen zäh.", todo: ["Auslastung der Leitung prüfen (große Uploads, Sicherungen in die Cloud).", "Bei dauerhaft hohen Werten den Anbieter kontaktieren."] },
  "mssql.log_backup_age": { what: "Wie viele Stunden die letzte Sicherung des Transaktionslogs zurückliegt – für Datenbanken im Wiederherstellungsmodell „Vollständig“.", why: "Im Modell „Vollständig“ wird das Log erst nach einer Protokollsicherung wiederverwendet. Ohne sie wächst die Logdatei, bis die Platte voll ist – dann steht die Datenbank. Und eine Wiederherstellung auf einen Zeitpunkt ist nur bis zur letzten Protokollsicherung möglich.", todo: ["Im Sicherungsprogramm (Veeam: „Transaktionsprotokolle sichern“) oder per Wartungsplan regelmäßige Protokollsicherungen einrichten.", "Braucht die Datenbank keine Wiederherstellung auf einen Zeitpunkt, das Wiederherstellungsmodell auf „Einfach“ stellen.", "Ist das Log schon riesig, nach der ersten Protokollsicherung die Datei verkleinern (DBCC SHRINKFILE)."] },
  "mssql.express_usage": { what: "Wie viel der 10-GB-Grenze, die SQL Server Express je Datenbank hat, die Datendateien belegen (das Log zählt nicht).", why: "Ist die Grenze erreicht, kann die Datenbank nicht mehr wachsen – die Anwendung meldet Fehler beim Speichern und steht.", todo: ["Beim Hersteller der Anwendung nachfragen, ob alte Daten archiviert oder gelöscht werden können.", "Auf eine SQL-Server-Standard-Lizenz wechseln (z. B. über den Hersteller der Anwendung).", "Leere Bereiche freigeben, falls viel gelöscht wurde (Datenbank verkleinern)."] },
  "mssql.log_usage": { what: "Wie viel Prozent der Logdatei gerade belegt sind (DBCC SQLPERF(LOGSPACE)).", why: "Ein volles Log kann meist wachsen; ist es fest begrenzt oder die Platte voll, stoppt die Datenbank alle Änderungen.", todo: ["Unter „Log wartet auf“ steht, was die Wiederverwendung blockiert (z. B. LOG_BACKUP = Protokollsicherung fehlt, ACTIVE_TRANSACTION = lange Transaktion).", "Protokollsicherungen einrichten oder das Wiederherstellungsmodell „Einfach“ verwenden."] },
  "mssql.data_size": { what: "Wie groß die Datendateien der Datenbank sind.", why: "Der Verlauf zeigt, wie schnell die Datenbank wächst – wichtig für Plattenplatz und Sicherungsdauer.", todo: ["Starkes Wachstum mit dem Hersteller der Anwendung klären (Protokolltabellen, Anhänge)."] },
  "ad.time_offset": { what: "Wie viele Sekunden die Uhr des Domänencontrollers vom PDC-Emulator abweicht.", why: "Kerberos lehnt Anmeldungen ab, wenn Uhren mehr als 5 Minuten auseinanderliegen.", todo: ["Mit „w32tm /query /status“ die Zeitquelle prüfen.", "Mit „w32tm /resync /rediscover“ neu synchronisieren.", "Auf virtuellen DCs die Zeitsynchronisierung des Hypervisors abschalten (Hyper-V: Integrationsdienst „Zeitsynchronisierung“)."] },
  "forecast.days": { what: "In wie vielen Tagen der Speicher voll ist, wenn er so weiterwächst wie in den letzten 14 Tagen (Trend der Belegung; nach einer einmaligen Bereinigung zählt nur die Zeit danach; wird regelmäßig aufgeräumt – z. B. Garbage Collection eines Backup-Datastores –, zählt, ob der Stand vor jedem Aufräumen steigt).", why: "Die Warnung bei 85 % kommt bei schnell wachsenden Datenlaufwerken oft zu spät. Die Prognose meldet sich einen Monat vorher (Warnung unter 30, kritisch unter 7 Tagen).", todo: ["Prüfen, was wächst (Protokolle, Sicherungen, Papierkorb, Schattenkopien, Snapshots).", "Aufräumen oder den Speicher rechtzeitig vergrößern.", "Wächst der Speicher planmäßig, die Grenzen am Gerät (Bearbeiten → Schwellwerte) oder für alle unter „Schwellwerte“ anpassen (Messwert forecast.days)."] },
  "zfs.usage": { what: "Die Belegung des ZFS-Pools.",
    why: "ZFS wird ab etwa 80 % Belegung deutlich langsamer, weil es schwerer freie Blöcke findet. Bei 100 % können VMs hängen bleiben, und selbst das Löschen wird mühsam.",
    todo: ["Alte Snapshots und Sicherungen löschen.", "Nicht mehr genutzte VM-Festplatten entfernen.", "Den Pool erweitern."] },
  "zfs.scrub_age": { what: "Tage seit dem letzten vollständigen Scrub – dabei liest ZFS alle Daten und vergleicht sie mit ihren Prüfsummen.",
    why: "Nur ein Scrub findet stille Datenfehler („Bit Rot“), bevor sie beim Lesen auffallen oder eine zweite Platte ausfällt und die Redundanz fehlt. Proxmox plant normalerweise einen Scrub im Monat.",
    todo: ["Scrub starten: `zpool scrub <pool>`.", "Prüfen, ob der monatliche Scrub geplant ist (`/etc/cron.d/zfsutils-linux`)."] },
  "zfs.frag": { what: "Wie zerstückelt der freie Platz im Pool ist.", why: "Hohe Fragmentierung macht das Schreiben langsamer, ist aber kein Fehler.", todo: ["Freien Platz schaffen – Fragmentierung sinkt, wenn der Pool nicht zu voll ist."] },
  "cpu.iowait": { what: "Der Anteil der Zeit, in der die Prozessoren warten, weil Daten von den Platten noch nicht da sind (in Proxmox „IO-Verzögerung“).",
    why: "Hohe Werte bedeuten: Der Speicher ist der Engpass. VMs reagieren träge, obwohl die CPU frei ist.",
    todo: ["Prüfen, welche VM gerade viel liest oder schreibt (Gast-Datenträger in den Diagrammen).", "Sicherungen und Scrubs zeitlich entzerren.", "Langsame oder fehlerhafte Platten ausschließen (SMART-Werte)."] },
  "cpu.usage": { what: "Wie stark die Prozessoren ausgelastet sind.", why: "Dauerhaft volle CPUs machen Dienste und VMs langsam.", todo: ["Prüfen, welcher Prozess oder welche VM die Last erzeugt.", "Kurze Spitzen sind normal; der Alarm kommt erst, wenn die Last mehrere Werte lang hoch bleibt."] },
  "mem.usage": { what: "Wie viel Arbeitsspeicher belegt ist.", why: "Ist der Speicher voll, lagert das System aus oder beendet Prozesse – alles wird langsam. Unter Proxmox belegt der ZFS-Cache (ARC) viel Speicher, gibt ihn aber bei Bedarf frei.", todo: ["Größte Verbraucher suchen (VMs, Dienste).", "Bei ZFS den ARC begrenzen oder Speicher nachrüsten."] },
  "swap.usage": { what: "Wie viel ausgelagert ist (Swap).", why: "Viel Auslagerung bedeutet zu wenig Arbeitsspeicher und macht das System spürbar langsam.", todo: ["Speicherverbrauch prüfen.", "Speicher nachrüsten oder Last verteilen."] },
  "disk.usage": { what: "Die Belegung des Dateisystems.", why: "Ist es voll, können Programme und Datenbanken nicht mehr schreiben – Dienste fallen aus, Protokolle und Updates scheitern.", todo: ["Große Verzeichnisse suchen (`du -sh /*`), alte Protokolle und Sicherungen löschen.", "Datenträger vergrößern."] },
  "storage.usage": { what: "Die Belegung des Proxmox-Speichers.", why: "Ist er voll, können VMs nicht mehr schreiben und bleiben hängen; Sicherungen schlagen fehl.", todo: ["Alte Sicherungen, ISOs und Snapshots löschen.", "Speicher erweitern."] },
  "cert.days": { what: "Wie viele Tage das Zertifikat noch gültig ist.", why: "Nach Ablauf zeigen Browser eine Warnung oder verweigern die Verbindung; Programme brechen die Verbindung ab.", todo: ["Zertifikat erneuern (bei Let's Encrypt: prüfen, warum die automatische Erneuerung nicht lief).", "Bei Proxmox: Knoten → System → Zertifikate."] },
  "ping.loss": { what: "Wie viele Ping-Pakete unbeantwortet blieben.", why: "Paketverlust deutet auf Netzwerkprobleme hin (Kabel, Switch, WLAN, Überlast) – Verbindungen werden langsam oder brechen ab.", todo: ["Kabel und Switch-Port prüfen.", "Netzwerkauslastung prüfen."] },
  "ping.rtt": { what: "Wie lange ein Ping hin und zurück braucht.", why: "Hohe Laufzeiten machen Anwendungen träge.", todo: ["Netzwerkauslastung und Leitung prüfen."] },
  "http.time": { what: "Wie lange die Webseite für die Antwort braucht.", why: "Langsame Antworten ärgern Nutzer und deuten auf Überlast oder Störungen hin.", todo: ["Server-Auslastung und Protokolle der Webanwendung prüfen."] },
  "ups.battery": { what: "Der Ladestand des USV-Akkus.", why: "Fällt der Strom aus, reicht ein leerer Akku nicht, um die Server sauber herunterzufahren.", todo: ["Prüfen, ob die USV gerade auf Batterie läuft.", "Ältere Akkus (meist 3–5 Jahre) tauschen."] },
  "av.signature_age": { what: "Wie viele Tage die Virensignaturen alt sind – bei Microsoft Defender und Securepoint Antivirus.", why: "Der Virenschutz holt mehrmals am Tag neue Signaturen. Sind sie Tage alt, erkennt er neue Schadsoftware nicht – meist klemmt das Update: Windows Update oder WSUS (Defender), Internet oder Proxy.", todo: ["Defender: auf dem Server „Update-MpSignature“ in einer PowerShell als Administrator ausführen und die Fehlermeldung lesen; beim WSUS die Klassifizierung „Definitionsupdates“ genehmigen.", "Securepoint: in der Oberfläche „Aktualisieren“ starten und „log\\update.log“ im Programmordner lesen.", "Proxy und Firewall für die Update-Server freigeben (Defender: *.update.microsoft.com, Securepoint: mirrorcdn.mailsecurity.at)."] },
  "ups.runtime": { what: "Wie lange die USV die angeschlossenen Geräte noch versorgen kann.", why: "Ist die Restlaufzeit zu kurz, gehen Server bei einem Stromausfall hart aus – Daten können verloren gehen.", todo: ["Last reduzieren oder Akkus tauschen.", "Automatisches Herunterfahren (NUT) prüfen."] },
  "ups.load": { what: "Wie stark die USV belastet ist.", why: "Eine überlastete USV schaltet ab oder hält nur kurz durch.", todo: ["Geräte auf eine weitere USV verteilen."] },
  "printer.toner": { what: "Der Füllstand des Toners.", why: "Ist er leer, druckt der Drucker nicht mehr.", todo: ["Neuen Toner bestellen."] },
  "poe.usage": { what: "Wie viel des PoE-Budgets der Switch verbraucht.", why: "Ist das Budget erschöpft, versorgt der Switch neue Geräte (Kameras, Access Points, Telefone) nicht mehr mit Strom.", todo: ["Prüfen, welche Ports viel ziehen.", "Geräte auf einen weiteren PoE-Switch verteilen."] },
  "updates.security": { what: "Wie viele Sicherheitsupdates ausstehen.", why: "Offene Sicherheitslücken können angegriffen werden.", todo: ["Updates einspielen und, falls nötig, neu starten."] },
  "domain.days": { what: "Wie viele Tage die Domain noch registriert ist (laut Registry, abgefragt per RDAP).", why: "Läuft eine Domain ab, sind Webseite und E-Mail nicht mehr erreichbar – und nach der Schonfrist kann jemand anderes die Domain registrieren.", todo: ["Beim Provider oder Registrar prüfen, ob die automatische Verlängerung aktiv und die Zahlung hinterlegt ist.", "Die Domain rechtzeitig verlängern."] },
  "updates.age": { what: "Vor wie vielen Tagen Windows zuletzt ein Update installiert hat (Defender-Signaturen nicht mitgezählt).", why: "Microsoft veröffentlicht jeden Monat Sicherheitsupdates. Wer länger als einen Monat nicht patcht, hat bekannte Lücken offen – oft hängt Windows Update, ist per Richtlinie abgeschaltet oder der Server wurde nie neu gestartet.", todo: ["In „Einstellungen → Windows Update“ nach Updates suchen und Fehlermeldungen prüfen.", "Prüfen, ob WSUS oder eine Gruppenrichtlinie die Updates blockiert.", "Ein Wartungsfenster für den Patchday anlegen, damit Neustarts keine Alarme auslösen."] },
  "backup.age": { what: "Wie viele Stunden die neueste Sicherung des Gasts alt ist (aus den Sicherungsspeichern von Proxmox).", why: "Ist die letzte Sicherung zu alt, fehlen bei einem Ausfall alle Änderungen seither.", todo: ["Im Protokoll des Sicherungsjobs nachsehen, warum der Gast nicht gesichert wurde.", "Bei wöchentlichen Sicherungen die Grenze am Gerät anpassen (Bearbeiten → Schwellwerte, Messwert backup.age)."] },
  "backup.shrink": { what: "Um wie viel Prozent die neueste Sicherung kleiner ist als üblich, verglichen mit den bis zu 14 Sicherungen davor auf demselben Speicher. 0 heißt: so groß wie üblich oder größer.", why: "Eine Sicherung kann als erfolgreich gelten, obwohl Daten fehlen, etwa weil eine Platte nicht mehr mitgesichert wird oder ein Ordner nicht eingehängt war.", todo: ["Prüfen, ob alle Platten der VM gesichert werden: in Proxmox an der Platte den Haken „Backup“ ansehen.", "Im Protokoll der Sicherung nachsehen, was gesichert und was ausgelassen wurde.", "Wurden absichtlich viele Daten gelöscht, den Alarm quittieren. Nach einigen Sicherungen gilt die neue Größe als üblich."] },
  "backup.duration": { what: "Wie lange die letzte erfolgreiche Sicherung gedauert hat.", why: "Nur zur Anzeige.", todo: [] },
  "backup.longer": { what: "Um wie viel Prozent die letzte Sicherung länger gedauert hat als üblich. Gezählt wird nur, was mindestens 30 Minuten mehr und deutlich länger ist als jede Sicherung der letzten 35 Tage.", why: "Dauert eine Sicherung plötzlich viel länger, kann das an einer langsamen oder defekten Platte, am Netzwerk oder am Sicherungsziel liegen. Nach dem Neustart einer VM liest Proxmox sie für einen Backup Server einmal ganz neu, dann ist das normal.", todo: ["Wurde die VM neu gestartet oder kamen viele Daten dazu? Dann ist nichts zu tun.", "Bleibt es dabei: SMART-Werte der Platten und die Auslastung des Sicherungsziels ansehen.", "Soll das alarmieren, unter „Schwellwerte“ eine Grenze für „backup.longer“ eintragen."] },
  "job.age": { what: "Wie viele Stunden der letzte Lauf des Jobs zurückliegt (Veeam-Job oder Verify-, Sync-, Prune- und Garbage-Collection-Job des Proxmox Backup Servers).", why: "Nur zur Anzeige – ob ein Lauf fehlgeschlagen oder ausgefallen ist, zeigt der Check selbst.", todo: [] },
  "group.age": { what: "Wie viele Stunden die neueste Sicherung einer VM- oder Container-Gruppe auf dem Proxmox Backup Server alt ist.", why: "Nur zur Anzeige – ob ein Gast zu alt gesichert ist, bewertet Proxmox VE je Gast (Messwert backup.age). Sicherungen von Hosts (proxmox-backup-client) bewertet der Backup-Server selbst über backup.age.", todo: [] },
  "updates.failed": { what: "Wie viele Updates in den letzten 30 Tagen beim letzten Versuch nicht installiert werden konnten.", why: "Ein fehlgeschlagenes Update wiederholt Windows oft ohne Erfolg – die Lücke bleibt offen, und spätere kumulative Updates scheitern häufig ebenfalls.", todo: ["Im Updateverlauf den Fehlercode des Updates nachsehen.", "Freien Speicher auf C: prüfen und den Server neu starten.", "Bei wiederholtem Fehler „DISM /Online /Cleanup-Image /RestoreHealth“ und „sfc /scannow“ ausführen."] },
  "updates.pending": { what: "Wie viele Updates ausstehen.", why: "Veraltete Systeme bekommen keine Fehlerbehebungen.", todo: ["Updates im nächsten Wartungsfenster einspielen."] },
  "services.failed": { what: "Wie viele systemd-Units fehlgeschlagen sind.", why: "Ein fehlgeschlagener Dienst erledigt seine Aufgabe nicht mehr.", todo: ["Auf dem Server `systemctl --failed` ausführen und `journalctl -u <unit>` ansehen."] },
  "eventlog.errors": { what: "Fehler und kritische Ereignisse im Windows-Ereignisprotokoll der letzten 24 Stunden.", why: "Viele Fehler deuten auf Treiber-, Hardware- oder Dienstprobleme hin.", todo: ["In der Ereignisanzeige (System und Anwendung) nach den häufigsten Quellen filtern."] },
  "events.count": { what: "Wie viele Ereignisse im Zeitraum der Regel zu ihren Filtern passen – ohne die ignorierten.", why: "Die Regel steht für ein bekanntes Problem (Filter und Alarmgrenze stehen unter „Werte und Details“). Alles andere im Ereignisprotokoll wird nicht gemeldet.", todo: ["Harmlose Meldungen unten mit „Ignorieren“ ausblenden.", "Regeln ändern unter Systemprotokolle."] },
  "power.watts": { what: "Wie viel Strom der Server gerade aufnimmt (laut Management-Controller).", why: "Nur zur Anzeige – hilft beim Planen der USV-Last und zeigt ungewöhnliche Last.", todo: [] },
  "temp": { what: "Eine Temperatur des Geräts.", why: "Zu hohe Temperaturen verkürzen die Lebensdauer und können zur Notabschaltung führen.", todo: ["Lüftung und Raumtemperatur prüfen."] },
  "if.errors": { what: "Fehlerhafte Pakete auf dem Port.", why: "Meist ein Kabel-, Stecker- oder Duplex-Problem; die Verbindung wird langsam oder bricht ab.", todo: ["Kabel tauschen, Port-Geschwindigkeit und Duplex prüfen."] },
  "repl.age": { what: "Wie lange die letzte erfolgreiche Replikation her ist.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel alle Änderungen seit dieser Zeit.", todo: ["Proxmox: Replikationsprotokoll prüfen (Rechenzentrum → Replikation).", "Hyper-V: im Hyper-V-Manager Rechtsklick auf die VM → Replikation → Replikationsintegrität anzeigen; angehaltene Replikation dort fortsetzen."] },
  "docker.restarts": { what: "Wie oft Docker den Container in der letzten Stunde von selbst neu gestartet hat (Neustart-Richtlinie) – ein „docker restart“ von Hand zählt nicht.", why: "Ein automatischer Neustart heißt: Der Prozess im Container ist abgestürzt oder wurde wegen vollem Arbeitsspeicher beendet. Mehrere in Folge sind eine Neustartschleife – der Dienst ist zwischendurch immer wieder weg.", todo: ["Mit „docker logs --tail 100 <Container>“ die letzten Meldungen vor dem Absturz lesen.", "Mit „docker inspect <Container>“ unter State nachsehen: OOMKilled true heißt Arbeitsspeicher voll – Limit erhöhen oder Speicherverbrauch prüfen.", "Nach einem Image-Update auf die vorige Version zurückgehen, wenn der Fehler seitdem auftritt."] },
  "snapshot.age": { what: "Wie viele Tage der älteste Snapshot der Proxmox-VM bzw. des Containers alt ist.", why: "Snapshots sind keine Sicherung: Solange einer existiert, hält der Speicher jede Änderung seitdem fest. Auf LVM-Thin, ZFS und Ceph wächst die Belegung dadurch stetig, bis der Speicher voll ist – dann bleiben VMs stehen. Liegengebliebene Snapshots stammen oft von einem Test oder Update, das längst erledigt ist.", todo: ["In Proxmox unter VM bzw. CT → Snapshots nachsehen, ob der Snapshot noch gebraucht wird.", "Nicht mehr benötigte Snapshots dort löschen (bei laufender VM möglich).", "Wird ein Snapshot bewusst länger behalten, die Grenzen am Gerät unter Schwellwerte (Messwert snapshot.age) anpassen."] },
  "checkpoint.age": { what: "Wie viele Tage der älteste Prüfpunkt (Snapshot) der Hyper-V-VM alt ist.", why: "Prüfpunkte sind keine Sicherung: Solange einer existiert, schreibt Hyper-V jede Änderung in eine wachsende .avhdx-Differenzdatei. Die VM wird langsamer, der Datenträger läuft voll – und ist er voll, hält Hyper-V die VM an. Liegengebliebene Prüfpunkte stammen oft von einer abgebrochenen Sicherung.", todo: ["Im Hyper-V-Manager unter „Prüfpunkte“ nachsehen, ob der Prüfpunkt noch gebraucht wird.", "Nicht mehr benötigte Prüfpunkte löschen – Hyper-V führt die Differenzdatei dann im Hintergrund zusammen (bei laufender VM möglich).", "Stammt der Prüfpunkt von der Sicherungssoftware, deren letzten Job prüfen."] },
  "guest.cpu": { what: "Die CPU-Auslastung der VM bzw. des Containers.", why: "Dauerhaft volle CPUs machen den Gast langsam.", todo: ["Im Gast prüfen, was die Last erzeugt, oder mehr Kerne zuweisen."] },
  "guest.mem": { what: "Der Speicherverbrauch der VM bzw. des Containers.", why: "Ist der Speicher voll, lagert der Gast aus oder beendet Prozesse.", todo: ["Im Gast prüfen oder mehr Speicher zuweisen."] },
  "guest.disk": { what: "Wie voll die Root-Platte des Containers ist, laut Proxmox. Weitere Einhängepunkte (mp0, mp1 …) sind nicht enthalten.", why: "Ist sie voll, können die Programme im Container nicht mehr schreiben – Dienste fallen aus, Datenbanken und Updates bleiben hängen.", todo: ["Im Container große Verzeichnisse suchen (`du -xsh /*`), alte Protokolle und Paket-Caches löschen.", "In Proxmox vergrößern: Container → Ressourcen → Root-Disk → Volume-Aktion → Größe ändern."] },
};

// EXPLAIN_CHECKS: explanations of states without a metric (the device reports them itself).
const EXPLAIN_CHECKS = [
  { test: (c) => c.key === REACH_KEY, title: "Nicht erreichbar",
    what: "Das Gerät hat auf die Abfrage nicht geantwortet bzw. der Agent hat sich nicht gemeldet.",
    why: "Solange keine Daten kommen, sind alle anderen Werte veraltet – ein echter Ausfall bleibt sonst unbemerkt.",
    todo: ["Prüfen, ob das Gerät läuft und im Netzwerk erreichbar ist (Ping).", "Bei Agents: läuft der Dienst `pk95agent`?", "Zugangsdaten, Firewall und Port prüfen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /nicht mehr lesbar/.test(c.msg || ""), title: "SMART-Werte fehlen",
    what: "Die Platte hat früher SMART-Werte geliefert, jetzt lassen sie sich nicht mehr lesen.", why: "Ein drohender Ausfall bliebe unbemerkt. Auch eine sterbende Platte antwortet oft zuerst nicht mehr auf SMART-Abfragen.",
    todo: ["Auf dem Server `smartctl -a /dev/<platte>` ausführen und die Fehlermeldung ansehen.", "Kabel, USB-Gehäuse und Controller prüfen.", "Sicherungen prüfen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /FAILED/.test(c.msg || ""), title: "SMART: Platte meldet Ausfall",
    what: "Die Platte hat ihren eigenen Gesundheitstest nicht bestanden.", why: "Der Hersteller erwartet einen baldigen Ausfall; Daten sind in Gefahr.",
    todo: ["Sofort prüfen, ob die Sicherungen aktuell sind.", "Platte so bald wie möglich tauschen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /NVMe-Warnung/.test(c.msg || ""), title: "NVMe meldet eine kritische Warnung",
    what: "Die SSD hat selbst eine kritische Warnung gesetzt (siehe Meldung).", why: "Je nach Warnung ist die Reserve aufgebraucht, die Zuverlässigkeit eingeschränkt oder die SSD nur noch lesbar.",
    todo: ["Sicherungen prüfen.", "SSD tauschen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /unter Grenze/.test(c.msg || ""), title: "SMART-Wert unter Herstellergrenze",
    what: "Ein SMART-Wert hat die vom Hersteller festgelegte Grenze erreicht.", why: "Der Hersteller betrachtet die Platte damit als ausfallgefährdet.",
    todo: ["Sicherungen prüfen.", "Platte tauschen."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /DEGRADED|FAULTED|UNAVAIL|OFFLINE|REMOVED/.test(c.msg || ""), title: "ZFS-Pool eingeschränkt",
    what: "Mindestens eine Platte des Pools ist ausgefallen oder fehlt.", why: "Der Pool läuft ohne volle Redundanz weiter – fällt eine weitere Platte aus, gehen Daten verloren.",
    todo: ["`zpool status <pool>` auf dem Server ansehen.", "Defekte Platte tauschen: `zpool replace <pool> <alt> <neu>`."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /Datenfehler/.test(c.msg || ""), title: "ZFS meldet Datenfehler",
    what: "ZFS konnte Daten nicht mehr korrekt lesen und nicht reparieren.", why: "Die betroffenen Dateien oder VM-Festplatten sind beschädigt.",
    todo: ["`zpool status -v <pool>` zeigt die betroffenen Dateien.", "Diese aus der Sicherung wiederherstellen."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /nicht mehr lesbar/.test(c.msg || ""), title: "Pool-Details fehlen",
    what: "Fehlerzähler, Datenfehler und Scrub des Pools lassen sich nicht mehr abfragen.", why: "Fehler einzelner Platten blieben unbemerkt, solange der Pool noch ONLINE meldet.",
    todo: ["`zpool status <pool>` auf dem Server ansehen.", "Prüfen, ob der API-Benutzer noch das Recht `Sys.Audit` auf `/nodes` hat."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /noch nie geprüft/.test(c.msg || ""), title: "Noch kein Scrub",
    what: "ZFS hat diesen Pool noch nie vollständig geprüft.", why: "Nur ein Scrub liest alle Daten und findet beschädigte Blöcke, solange die Redundanz sie noch reparieren kann.",
    todo: ["Auf dem Server `zpool scrub <pool>` starten – am besten außerhalb der Arbeitszeit.", "Proxmox prüft Pools sonst am zweiten Sonntag im Monat von selbst (`/etc/cron.d/zfsutils-linux`)."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /Resilver/.test(c.msg || ""), title: "Resilver läuft",
    what: "ZFS baut die Redundanz nach einem Plattentausch neu auf.", why: "Bis er fertig ist, fehlt die volle Redundanz.", todo: ["Abwarten und währenddessen keine weitere Platte ziehen."] },
  { test: (c) => /^pve:(vm|ct):/.test(c.key), title: "Gast läuft nicht",
    what: "Die VM bzw. der Container ist gestoppt, obwohl „Beim Booten starten“ gesetzt ist.", why: "Die Dienste dieses Gasts sind nicht verfügbar.",
    todo: ["In Proxmox die Aufgaben-Protokolle des Gasts ansehen.", "Gast starten – oder „Beim Booten starten“ abschalten, wenn er absichtlich aus ist."] },
  { test: (c) => c.key === "pve:backup", title: "Sicherung fehlgeschlagen",
    what: "Mindestens ein Gast wurde bei der letzten Sicherung nicht gesichert.", why: "Fällt der Gast aus, fehlt eine aktuelle Sicherung.",
    todo: ["In Proxmox das Protokoll der Sicherungsaufgabe ansehen (Speicherplatz, Sperren, Snapshot-Fehler).", "Sicherung für den Gast von Hand starten."] },
  { test: (c) => /^pve:repl:/.test(c.key) && /^(überfällig|Lauf hängt|noch nie)/.test(c.msg || ""), title: "Replikation läuft nicht",
    what: "Der Job meldet keinen Fehler, läuft aber nicht nach seinem Zeitplan.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel alle Änderungen seit der letzten Synchronisierung.",
    todo: ["Auf dem Quellknoten prüfen, ob der Zeitplaner läuft: `systemctl status pvescheduler`.", "In Proxmox: Knoten → Replikation – läuft dort ein anderer Job sehr lange, warten die übrigen.", "„Jetzt planen“ startet den Job von Hand."] },
  { test: (c) => /^hv:repl:/.test(c.key), title: "Replikation gestört",
    what: "Hyper-V überträgt die Änderungen dieser VM nicht oder nicht rechtzeitig auf den anderen Server.", why: "Fällt der Primärserver aus, ist das Replikat veraltet.",
    todo: ["Im Hyper-V-Manager: Rechtsklick auf die VM → Replikation → Replikationsintegrität anzeigen.", "Angehaltene Replikation dort fortsetzen; verlangt Hyper-V eine neue Synchronisierung, sie außerhalb der Arbeitszeit starten.", "Verbindung zum anderen Server, dessen freien Speicherplatz und das Zertifikat bzw. die Anmeldung prüfen."] },
  { test: (c) => /^pve:repl:/.test(c.key), title: "Replikation fehlgeschlagen",
    what: "Die Replikation des Gasts auf den Zielknoten ist fehlgeschlagen.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel die letzten Änderungen.",
    todo: ["Die Fehlermeldung oben lesen; häufig fehlt der Speicher auf dem Ziel oder ein Snapshot passt nicht.", "In Proxmox: Rechenzentrum → Replikation → Protokoll."] },
  { test: (c) => c.key === "pve:ha", title: "Hochverfügbarkeit gestört",
    what: "Eine HA-Ressource ist im Fehlerzustand oder dem Cluster fehlt das Quorum.", why: "Die betroffenen Gäste werden bei einem Ausfall nicht automatisch neu gestartet.",
    todo: ["In Proxmox: Rechenzentrum → HA ansehen.", "Ressource im Fehlerzustand: Ursache beheben, dann deaktivieren und wieder aktivieren."] },
  { test: (c) => c.key === "pve:ceph", title: "Ceph meldet ein Problem",
    what: "Ceph ist nicht vollständig gesund (siehe Meldung).", why: "Je nach Meldung fehlen Kopien oder Daten sind nicht verfügbar.", todo: ["In Proxmox: Ceph → Status ansehen.", "`ceph health detail` auf einem Knoten ausführen."] },
  { test: (c) => /^pve:node:/.test(c.key), title: "Knoten offline",
    what: "Der Proxmox-Knoten ist im Cluster nicht erreichbar.", why: "Gäste auf dem Knoten laufen nicht (oder sind nicht erreichbar).", todo: ["Strom, Netzwerk und Konsole des Knotens prüfen."] },
  { test: (c) => /^svc:/.test(c.key) || c.key === "services", title: "Dienst läuft nicht",
    what: "Ein überwachter Dienst ist beendet oder nicht vorhanden.", why: "Was der Dienst bereitstellt, ist nicht verfügbar (z. B. Sicherung, Datenbank, Webseite).",
    todo: ["Dienst starten und prüfen, warum er beendet wurde (Windows: Ereignisanzeige, Linux: `journalctl -u <dienst>`).", "Wird er absichtlich nicht gebraucht: unter Einstellungen des Geräts ignorieren."] },
  { test: (c) => /^ev:/.test(c.key), title: "Meldungen im Systemprotokoll",
    dyn: (c) => ({ what: `Die Regel „${c.name}“ hat ${c.facts && c.facts.Alarm ? `ihre Grenze erreicht (${c.facts.Alarm})` : "Ereignisse gefunden"}.`,
      why: "Die Regel steht für ein bekanntes Problem; gewöhnliche Fehler im Protokoll werden nicht gemeldet.",
      todo: [...(c.facts && c.facts["Was tun"] ? [c.facts["Was tun"]] : []), "Die Ereignisse unten lesen. Ist eine Meldung harmlos: „Ignorieren“ – sie zählt dann nicht mehr."] }) },
  { test: (c) => c.key === "systemd", title: "Fehlgeschlagene systemd-Units", what: "Mindestens eine systemd-Unit ist fehlgeschlagen.", why: "Ihre Aufgabe wird nicht erledigt.", todo: ["`systemctl --failed` und `journalctl -u <unit>` ansehen."] },
  { test: (c) => c.key === "discovery", title: "Dienste zu entscheiden",
    what: "Das Gerät meldet neue Dienste, oder bekannte Dienste fehlen.", why: "Neue Dienste werden noch nicht alarmiert; verschwundene können auf einen gelöschten Gast oder einen Ausfall hindeuten.",
    todo: ["Auf der Geräteseite unter „Neu gefunden“ und „Verschwunden“ entscheiden."] },
  { test: (c) => /^snmp:if:/.test(c.key), title: "Port ohne Verbindung",
    what: "Der Switch-Port hat keinen Link, obwohl für ihn „Alarm bei Link-Ausfall“ eingeschaltet ist.", why: "Das angeschlossene Gerät ist nicht erreichbar.", todo: ["Kabel und Gegenstelle prüfen."] },
];

// thrHit judges a value against a threshold like the server: "crit", "warn" or "".
function thrHit(t, v) {
  if (!t || t.disabled || !isNum(v)) return "";
  const hit = (lim) => isNum(lim) && (t.below ? v <= lim : v >= lim);
  return hit(t.crit) ? "crit" : hit(t.warn) ? "warn" : "";
}
// explainCtx: the names the commands of a check refer to ("<platte>", "<pool>", "<dienst>").
function explainCtx(c) {
  const p = String(c.key).split(":"), fa = c.facts || {};
  if (p[0] === "pve" && p[1] === "disk") return { platte: p.slice(3).join(":") }; // the texts say /dev/<platte>
  if (p[0] === "pve" && p[1] === "zfs") return { pool: p.slice(3).join(":") };
  if (p[0] === "svc") return { dienst: fa.Dienstname || p.slice(1).join(":") };
  return {};
}
// codeText renders `…` as <code> in an escaped text and fills in the names of ctx.
const codeText = (s, ctx = {}) => esc(String(s).replace(/<(platte|pool|dienst)>/g, (m, k) => ctx[k] || m)).replace(/`([^`]+)`/g, "<code>$1</code>");
function explainBlock(e, head, ctx) {
  return `<div class="pk-stack mo-explain">${head}
    <dl class="mo-explain__text"><dt>Was ist das?</dt><dd>${codeText(e.what, ctx)}</dd>${e.why ? `<dt>Warum ist das wichtig?</dt><dd>${codeText(e.why, ctx)}</dd>` : ""}</dl>
    ${(e.todo || []).length ? `<b>Was tun?</b><ul>${e.todo.map((x) => `<li>${codeText(x, ctx)}</li>`).join("")}</ul>` : ""}</div>`;
}
// explainHTML: why the check is bad (the metrics over their threshold, else the state the
// device reports) and, folded, what its other values mean. thr(name, inst) returns the
// effective threshold of a metric or null.
function explainHTML(c, thr) {
  if (!c) return "";
  const bad = c.state === "warn" || c.state === "crit" || (isQuiet(c) && MUTED_TITLE[c.muted]);
  const seen = new Set(), hits = [], others = [];
  for (const m of c.metrics || []) {
    const e = EXPLAIN[m.n];
    if (!e) continue;
    const t = thr(m.n, m.i || ""), lvl = thrHit(t, m.v);
    if (bad && lvl) hits.push({ m, e, t, lvl });
    else if (!seen.has(m.n)) { seen.add(m.n); others.push({ m, e }); }
  }
  let checkExp = bad && !hits.length ? EXPLAIN_CHECKS.find((x) => x.test(c)) : null;
  if (checkExp && checkExp.dyn) checkExp = { title: checkExp.title, ...checkExp.dyn(c) };
  const ctx = explainCtx(c);
  let out = "";
  if (hits.length || checkExp) {
    const lvl = hits.some((h) => h.lvl === "crit") || c.state === "crit" || c.muted === "crit" ? "crit" : "warn";
    out += `<section class="pk-panel pk-stack" aria-label="Was bedeutet das?"><h2 class="pk-panel__title">Was bedeutet das?</h2>` +
      hits.map((h) => explainBlock(h.e, `<div><b>${esc(instLabel(h.m.n, ""))}: ${esc(fmtVal(h.m.v, mUnit(h.m)))}</b> ${pill(h.lvl === "crit" ? "Kritisch" : "Warnung", h.lvl === "crit" ? "red" : "yellow")} <span class="pk-muted pk-small">${esc(thrText(h.t))}</span></div>`, ctx)).join("") +
      (checkExp ? explainBlock(checkExp, `<div><b>${esc(checkExp.title)}</b> ${statePill(c.muted || c.state)}</div>`, ctx) : "") + `</section>`;
  }
  if (others.length) {
    out += foldPanel({ id: "exp", title: "Was wird hier gemessen?", sub: esc(others.map((o) => metricLabel(o.m.n)).join(", ")), open: false, attrs: "data-exp-more", body: `
      <div class="pk-panel__foot mo-explain__list">${others.map((o) => explainBlock(o.e, `<div><b>${esc(metricLabel(o.m.n))}</b> <span class="pk-muted pk-small">zurzeit ${esc(fmtVal(o.m.v, mUnit(o.m)))}</span></div>`, ctx)).join("")}</div>` });
  }
  return out;
}

PAGES["/devices/:id/checks/:key"] = async (el, token) => {
  const m = location.pathname.match(/^\/devices\/([^/]+)\/checks\/([^/]+)$/);
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const id = dec(m[1]), key = dec(m[2]);
  let data;
  try { data = await GET(`/api/devices/${enc(id)}`); }
  catch (e) {
    if (e.status !== 404) throw e;
    el.innerHTML = pageHead("Gerät nicht gefunden", "", "", ["/devices", "Geräte"]) + empty("Dieses Gerät gibt es nicht (mehr)", "", `<a class="pk-btn" href="/devices" data-go>Zu den Geräten</a>`, "server");
    return;
  }
  if (token !== pageToken) return;
  const alive = () => token === pageToken;
  const rk = "pk95mon-check-range:" + (state.user || "");
  const range = RANGES.some(([k]) => k === lsGet(rk)) ? lsGet(rk) : "24h";
  let series = null, cache = null, seq = 0, settings, alertName = "", busy = 0;
  const view = () => projectStatus(data.status || {}, data.device.rules, data.device.type);
  // check: {c, hidden} of the current status; c is null when the device does not report the check
  const check = () => {
    const st = view(), c = (st.checks || []).find((x) => x.key === key);
    if (c) return { c, hidden: false };
    const h = (st.hidden || []).find((x) => x.key === key);
    return h ? { c: null, hidden: true, name: h.name, group: h.group, pending: h.pending } : { c: null, hidden: false };
  };
  el.innerHTML = `<div class="pk-stack" data-head></div><div class="pk-stack" data-explain></div><div data-events></div>
    <div class="mo-tools mo-tools--head" data-chart-bar><div class="pk-actions"><h2 class="pk-panel__title">Verlauf</h2>${rangeBarHTML(range)}</div>
      <span class="pk-muted pk-small"><span data-ch-info></span> <a href="/devices/${enc(data.parent ? data.parent.id : id)}#charts" data-go>Alle Diagramme des Geräts</a></span></div>
    <div class="mo-charts" data-charts>${loadingPanel()}</div>
    <div class="pk-grid pk-grid--l"><section class="pk-panel" data-facts aria-label="Werte und Details"></section><section class="pk-panel pk-panel--flush" data-thr aria-label="Schwellwerte"></section></div>
    <h2 class="pk-panel__title">Alarmverlauf <span class="pk-muted pk-small">Wann dieser Check auffällig war</span></h2>
    <div data-hist>${loadingPanel()}</div>`;
  const head = qs("[data-head]", el), charts = qs("[data-charts]", el), info = qs("[data-ch-info]", el);
  const chartBar = qs("[data-chart-bar]", el);
  const win = chartWindow(chartBar, range, () => loadCharts(), (k) => lsSet(rk, k));
  const factsBox = qs("[data-facts]", el), thrBox = qs("[data-thr]", el), hist = qs("[data-hist]", el), explBox = qs("[data-explain]", el);
  // drawExplain: "Was bedeutet das?" – needs the thresholds (settings) to know which value is bad.
  const drawExplain = () => {
    if (settings === undefined) return;
    const was = qs("[data-exp-more]", explBox);
    const open = was ? was.open : false;
    const thr = (n, inst) => (settings ? (effThreshold(data.device.thresholds, settings, n, inst, profileOf(settings, data.device)) || {}).t || null : null);
    explBox.innerHTML = explainHTML(check().c, thr);
    const now = qs("[data-exp-more]", explBox);
    if (now && open) now.open = true;
  };

  const reload = async () => {
    const r = await GET(`/api/devices/${enc(id)}`);
    if (!alive()) return;
    data = r; state.ovAt = 0;
    drawHead(); drawFacts(); drawThr();
  };
  // saveRules changes the device's rules: fresh GET, mutate, PUT (as on the device page)
  const saveRules = (btn, fn, accept) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.rules = fn(cur.rules || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.rules = r && Array.isArray(r.rules) ? r.rules : cur.rules;
      if (accept) await POST(`/api/devices/${enc(id)}/discovery`, { accept: [key] });
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");
  // saveRemovable changes the device's removable media the same way
  const saveRemovable = (btn, fn) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.removable = fn(cur.removable || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.removable = r && Array.isArray(r.removable) ? r.removable : cur.removable;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  // saveImpact changes whether checks are business-critical the same way
  const saveImpact = (btn, fn) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.impact = fn(cur.impact || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.impact = r && Array.isArray(r.impact) ? r.impact : cur.impact;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  // savePending changes how updates to install are reported the same way
  const savePending = (btn, set) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.thresholds = set(cur.thresholds || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.thresholds = r && Array.isArray(r.thresholds) ? r.thresholds : cur.thresholds;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  const drawHead = () => {
    const dv = data.device, par = data.parent || null, { c, hidden, name: hName, group: hGroup, pending } = check();
    const name = (c && c.name) || hName || alertName || key;
    // checks with their own page (system logs, backups) lead back there
    const own = ownCheck(dv.type, key) ? "" : sectionHref(key);
    const back = own ? [own, SECTION_NAMES[own]]
      : par ? [`/devices/${enc(par.id)}`, par.name] : [`/devices/${enc(dv.id)}`, dv.name];
    const group = (c && c.group) || hGroup || "";
    // a check of an attached device is one of its parent's: the source only says where it comes from
    const sub = [par ? `über ${esc(srcName(dv))} ${can("admin") ? `<a href="${setPath(par.id, dv.id)}" data-go data-pk-tip="Einstellungen">${esc(dv.name)}</a>` : esc(dv.name)}` : "", group ? esc(group) : "", c && c.since ? `Zustand ${sinceCell(c)}` : "", data.status && data.status.last_poll ? `<span data-pk-tip="Letzte Prüfung ${esc(fmtTime(data.status.last_poll, true))}">geprüft ${esc(fmtAgo(data.status.last_poll))}</span>` : "", `<span class="pk-mono">${esc(key)}</span>`].filter(Boolean).join(" · ");
    const mode = ruleMode(dv.rules || [], key);
    const modeL = c && isNew(c) ? "Neu – entscheiden" : RULE_MODE_SHORT[mode];
    const modeB = c && key !== REACH_KEY ? `<button class="pk-btn pk-btn--plain" type="button" data-ck-mode data-fk="mode" aria-haspopup="menu" aria-expanded="false" aria-label="Überwachung: ${esc(modeL)} – ändern">${icon(c && isNew(c) ? "sparkles" : mode === "quiet" ? "eye" : "bell")} ${esc(modeL)}</button>` : "";
    // disks: fixed or removable (a removable medium may be missing without an alarm)
    const detected = !!(c && c.removable), absM = absentMode(dv.removable || [], key, detected);
    const remB = removableCheck(dv, key, c) ? `<button class="pk-btn pk-btn--plain" type="button" data-ck-removable data-fk="removable" aria-haspopup="menu" aria-expanded="false" aria-label="Datenträger: ${esc(ABSENT_SHORT[absM])} – ändern">${icon(absM ? "usb" : "disk")} ${esc(ABSENT_SHORT[absM])}</button>` : "";
    // business-critical or not: decides how the check counts in reports
    const impM = impactMode(dv.impact || [], key), impDef = !!(data.critical_default || {})[key];
    const crit = !dv.test && (key === REACH_KEY || (impM ? impM === "high" : impDef));
    const impL = crit ? "Betriebskritisch" : dv.test || impM === "low" ? "Testsystem" : "Nicht betriebskritisch";
    const impB = c && key !== REACH_KEY ? `<button class="pk-btn pk-btn--plain" type="button" data-ck-impact data-fk="impact" aria-haspopup="menu" aria-expanded="false" data-pk-tip="${esc(crit ? IMPACT_SUB.high : IMPACT_SUB.low)}" aria-label="Für Berichte: ${esc(impL)}${impM ? "" : " (Vorgabe)"} – ändern">${icon(crit ? "warn" : "info")} ${esc(impL)}</button>` : "";
    // updates to install: information or warning
    const pm = c && updateCheck(key) && settings ? (c.metrics || []).find((x) => x.n === UPD_PENDING) : null;
    const pInst = pm && pm.i ? `:${pm.i}` : "", pSec = !!pm && c.metrics.some((x) => x.n === UPD_SECURITY);
    const pIsOwn = (t) => t.metric === UPD_PENDING + pInst || (pSec && t.metric === UPD_SECURITY + pInst);
    const pThr = (list, n) => { const e = effThreshold(list, settings, n, pm.i || "", profileOf(settings, dv)); return e && e.t; };
    const pEff = (list) => updMode(pThr(list, UPD_PENDING), pSec && pThr(list, UPD_SECURITY));
    const pNow = pm ? pEff(dv.thresholds) : "";
    const updB = (pm ? `<button class="pk-btn pk-btn--plain" type="button" data-ck-pending data-fk="pending" aria-haspopup="menu" aria-expanded="false" aria-label="Offene Updates: ${esc(PENDING_WORD[pNow])} – ändern">${icon(pNow === "info" ? "info" : "warn")} Offene Updates: ${esc(PENDING_WORD[pNow])}</button>` : "") +
      (updateCheck(key) ? `<a class="pk-btn pk-btn--plain" href="/updates" data-go>${icon(SECTION_ICONS["/updates"])} Zu Updates</a>` : "");
    // a removable medium that never comes back: out of the inventory (what a backup server reports itself stays)
    const goneB = c && c.absent && !key.startsWith("pbs:") ? `<button class="pk-btn pk-btn--plain" type="button" data-remove data-fk="remove" data-pk-tip="Kommt er wieder, gilt er als neu">${icon("trash")} Entfernen</button>` : "";
    const pillH = c ? ckPill(c) : hidden ? pill("Ausgeblendet") : pill("Nicht vorhanden");
    // the open alert of this check: "Quittieren" stops reminders until it gets worse
    const alert = (data.alerts || []).find((a) => !a.ended && a.check_key === key && a.device_id === id);
    const ackB = alert && !alert.acked_by ? `<button class="pk-btn" type="button" data-ack-alert="${esc(alert.id)}" data-fk="ack" data-pk-tip="Bis es schlimmer wird oder für eine Zeit, mit Notiz">${icon("check")} Quittieren</button>` : "";
    const ackInfo = alert && alert.acked_by ? `<p>${icon("check", "mo-inline")} Quittiert von <b>${esc(alert.acked_by)}</b> am ${esc(fmtTime(alert.acked_at, true))} – keine Erinnerungen ${alert.ack_until ? `bis <b>${esc(fmtTime(alert.ack_until, true))}</b>, außer es wird schlimmer` : "bis es schlimmer wird"}.${alert.ack_note ? `<br>Notiz: ${esc(alert.ack_note)}` : ""}</p>` : "";
    let top = "";
    if (c) {
      const v = cardValue(c), msg = reasonText(c);
      top = `<div class="pk-panel"><div class="mo-value">${v.rxtx ? rxtxHTML(...v.rxtx) : esc(v.text)}</div>${v.sub ? `<div class="pk-muted">${esc(v.sub)}</div>` : ""}
        ${(msg && !c.absent) || (isQuiet(c) && MUTED_TITLE[c.muted]) || c.pending ? `<div>${reasonHTML(c)}${pendingTag(c)}${c.reason && c.msg && c.reason !== c.msg ? `<div class="pk-small pk-muted">${esc(c.msg)}</div>` : ""}</div>` : ""}
        ${ackInfo}
        ${isNew(c) ? `<div class="pk-small pk-muted">Neu gefunden: Werte werden aufgezeichnet, Alarme gibt es erst, wenn der Check übernommen ist.</div>` : isQuiet(c) ? `<div class="pk-small pk-muted">Nur Anzeige: Werte werden aufgezeichnet, der Check löst keinen Alarm aus.</div>` : ""}
        ${c.absent ? `<div class="pk-small pk-muted">Wechseldatenträger nicht angesteckt: keine Werte, ${absM === "warn" ? "Warnung, bis er wieder angesteckt ist" : "kein Alarm"}. Sobald er wieder da ist, wird er überwacht wie zuvor.</div>` : ""}</div>`;
    } else if (hidden) {
      top = callout("", "Ausgeblendet", pending ? "Der Check erscheint mit der nächsten Abfrage wieder." : "Dieser Check wird durch eine Regel verworfen – es werden keine neuen Werte gespeichert. Der bisherige Verlauf steht unten.",
        pending ? "" : `<button class="pk-btn pk-btn--plain pk-btn--small" type="button" data-unhide data-fk="unhide">${icon("eye")} Wieder anzeigen</button>`);
    } else {
      top = callout("yellow", "Diesen Check gibt es zurzeit nicht", "Das Gerät meldet ihn nicht (mehr) – zum Beispiel ein gelöschter Gast oder ein entfernter Dienst. Der bisherige Verlauf und die Alarme stehen unten.");
    }
    const ae = document.activeElement, fk = ae && head.contains(ae) ? ae.getAttribute("data-fk") : null;
    if (alive()) drawTitle(`${dv.name} ${name}`);
    head.innerHTML = pageHead(`${esc(name)} ${pillH}`, sub,
      `${ackB}${alert ? alertAIButton(alert, data.ai, true) : ""}${updB}${remB}${goneB}${impB}${modeB}${pollBtn(dv)}`, back) + top;
    if (fk) { const n = qs(`[data-fk="${CSS.escape(fk)}"]`, head); if (n) n.focus({ preventScroll: true }); }
    bindPoll(head);
    const mb = qs("[data-ck-mode]", head);
    if (mb) mb.onclick = () => {
      const rules = data.device.rules || [], r = ruleFor(rules, key), nw = isNew(check().c || {});
      const hint = nw ? "Neu gefunden – noch nicht entschieden." : !r ? "" : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch die Regel <code>${esc(r.match)}</code>.`;
      modeMenu(mb, { title: name, current: nw ? "" : ruleMode(rules, key), hint, onPick: (mo) => saveRules(mb, (rs) => setExactRule(rs, key, mo), nw) });
    };
    const ub = qs("[data-unhide]", head);
    if (ub) ub.onclick = () => saveRules(ub, (rs) => setExactRule(rs, key, "alert"));
    const pb = qs("[data-ck-pending]", head);
    if (pb) pb.onclick = () => {
      const rest = (list) => (list || []).filter((t) => !pIsOwn(t));
      modeMenu(pb, { title: "Offene Updates", current: (dv.thresholds || []).some(pIsOwn) ? pNow : "", options: pendingModes(pEff(rest(dv.thresholds)), pSec),
        hint: pNow === "own" ? "Zurzeit gilt ein eigener Schwellwert für „Ausstehende Updates“." : pSec ? "Ein nötiger Neustart, fehlgeschlagene Updates und zu lange keine Installation (Windows) warnen weiterhin."
          : "Dieses Gerät meldet nicht, ob ein Update eine Sicherheitslücke schließt.",
        onPick: (mo) => savePending(pb, (list) => { const s = pSec && pThr(rest(list), UPD_SECURITY); return setUpdMode(list, pInst, mo, !!s && !s.disabled, pSec); }) });
    };
    const rb = qs("[data-ck-removable]", head);
    if (rb) rb.onclick = () => {
      const list = data.device.removable || [], r = ruleFor(list, key);
      const hint = detected ? "Vom Gerät als Wechseldatenträger erkannt." : r && r.match !== key ? `Zurzeit durch das Muster <code>${esc(r.match)}</code>.` : "";
      modeMenu(rb, { title: name, current: absM, hint, options: detected ? ABSENT_MODES.slice(1) : ABSENT_MODES,
        onPick: (mo) => saveRemovable(rb, (l) => setRemovable(l, key, mo, detected)) });
    };
    const gb = qs("[data-remove]", head);
    if (gb) gb.onclick = async () => {
      if (!(await confirmDialog({ title: "Wechseldatenträger entfernen?", text: `${name} verschwindet aus der Liste. Der bisherige Verlauf bleibt. Wird er wieder angesteckt, gilt er als neu.`, button: "Entfernen" }))) return;
      run(gb, async () => { await POST(`/api/devices/${enc(id)}/discovery`, { remove: [key] }); await reload(); }, "Aus der Liste entfernt.");
    };
    const ib = qs("[data-ck-impact]", head);
    if (ib) ib.onclick = () => {
      const r = ruleFor(dv.impact || [], key);
      const hint = dv.test ? "Das ganze Gerät ist als Testsystem markiert (unter „Bearbeiten“): für Berichte zählt keiner seiner Checks." : !r ? "Für Berichte: nur kritische Zeit betriebskritischer Checks senkt die Verfügbarkeit." : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch das Muster <code>${esc(r.match)}</code>.`;
      modeMenu(ib, { title: name, current: impM, hint, options: impactModes(impDef), onPick: (mo) => saveImpact(ib, (l) => setImpact(l, key, mo)) });
    };
    if (alert) bindAlertAI(head, [alert], data.ai, () => Promise.all([loadHist(), reload()]));
    const ab = qs("[data-ack-alert]", head);
    if (ab) ab.onclick = () => ackDialog([ab.dataset.ackAlert], (check().c || {}).name || key, async () => {
      state.ovAt = 0;
      await reload();
      loadOverview().catch(() => {});
    });
    drawExplain();
  };

  const drawFacts = () => {
    const { c } = check();
    const ms = (c && c.metrics) || [], facts = c && c.facts ? Object.entries(c.facts) : [];
    const rows = [
      ...ms.map((x) => [instLabel(x.n, x.i), fmtVal(x.v, mUnit(x))]),
      ...facts,
      ...(c && c.msg ? [["Meldung", c.msg]] : []),
      ...(c && c.since ? [["Zustand seit", fmtTime(c.since, true)]] : []),
      ["Letzte Prüfung", data.status && data.status.last_poll ? `${fmtTime(data.status.last_poll, true)} (${fmtAgo(data.status.last_poll)})` : "—"],
    ];
    factsBox.innerHTML = `<div class="pk-panel__head"><h2 class="pk-panel__title">Werte und Details</h2></div>` + factsHTML(rows.map(([k, v]) => [k, esc(v)]));
    drawEvents();
  };

  // drawEvents: the latest events of a Windows event rule, each with "Ignorieren".
  const drawEvents = () => {
    const box = qs("[data-events]", el), { c } = check();
    if (!/^ev:/.test(key) || !c) { box.innerHTML = ""; return; }
    const evs = (c.events || []).map((e) => ({ ...e, device_id: id }));
    const dv = data.device;
    const html = `<section class="pk-panel pk-panel--flush" aria-label="Ereignisse"><div class="pk-panel__head"><h2 class="pk-panel__title">Letzte Ereignisse</h2>
        <div class="pk-actions"><a class="pk-btn pk-btn--plain pk-btn--small" href="/eventlog" data-go>${icon("eventlog")} Regeln und Ausnahmen</a></div></div>
      ${evs.length ? eventTable(evs, { device: false, rule: false, ignore: true }) : `<p class="mo-none">Keine Ereignisse im Zeitraum der Regel${(dv.agent || {}).event_ignore && dv.agent.event_ignore.length ? " (ohne die ignorierten)" : ""}.</p>`}
      ${evs.length ? `<p class="mo-none pk-small">Die letzten ${evs.length} passenden Ereignisse (höchstens 10). Ignorierte Meldungen fallen mit der nächsten Meldung des Agents heraus.</p>` : ""}</section>`;
    keepView(box, () => { box.innerHTML = html; });
    qsa("[data-ev-ign]", box).forEach((b) => b.onclick = () => {
      const e = evs[+b.dataset.evIgn];
      eventIgnoreDialog(e, { deviceId: id, devices: [{ id, name: dv.name }], events: evs, done: reload });
    });
  };

  const drawThr = () => {
    const { c } = check();
    const link = `<a class="pk-btn pk-btn--plain pk-btn--small" href="${setPath(data.parent ? data.parent.id : id, id)}" data-go>${icon("pencil")} Schwellwerte ändern</a>`;
    const headH = `<div class="pk-panel__head"><h2 class="pk-panel__title">Schwellwerte</h2>${link}</div>`, note = (t) => `<p class="mo-none">${t}</p>`;
    if (settings === undefined) { thrBox.innerHTML = headH + note(`<span class="pk-spinner"></span> Wird geladen`); return; }
    if (settings === null) { thrBox.innerHTML = headH + note("Die Schwellwerte konnten nicht geladen werden."); return; }
    const seen = new Set(), rows = [];
    for (const x of (c && c.metrics) || []) {
      const k = x.n + "|" + (x.i || "");
      if (seen.has(k)) continue;
      seen.add(k);
      const e = effThreshold(data.device.thresholds, settings, x.n, x.i || "", profileOf(settings, data.device));
      if (e) rows.push([instLabel(x.n, x.i), e.t.disabled ? "aus" : thrText(e.t), e.src]);
    }
    thrBox.innerHTML = headH + (rows.length ? `<div class="pk-tablewrap"><table class="pk-table pk-table--stack"><thead><tr><th>Messwert</th><th>Grenze</th><th>Gilt aus</th></tr></thead><tbody>
        ${rows.map(([n, t, s]) => `<tr><td>${esc(n)}</td>${td("Grenze", esc(t))}${td("Gilt aus", esc(s), "pk-muted")}</tr>`).join("")}</tbody></table></div>`
      : note(c && (c.metrics || []).length ? "Für die Werte dieses Checks gilt keine Grenze, der Zustand kommt vom Gerät selbst." : "Dieser Check hat keine Messwerte, der Zustand kommt vom Gerät selbst (z. B. Dienst läuft oder gestoppt).")) +
      (c && isQuiet(c) ? note("Nur Anzeige: Grenzen werden ausgewertet, lösen aber keinen Alarm aus.") : "");
    drawExplain();
  };

  // series of this check: by check_key; series stored before the key was known by name+instance
  const pickSeries = (all) => {
    const { c } = check();
    const mk = new Set(((c && c.metrics) || []).map((x) => x.n + "|" + (x.i || "")));
    return all.filter((s) => s.check_key === key || (!s.check_key && mk.has(s.name + "|" + (s.instance || ""))));
  };
  const drawCharts = () => {
    if (!cache || !alive()) return;
    const { c } = check();
    const defs = checkCharts(series, c);
    const { from, to, step } = cache;
    info.textContent = `${fmtTime(from, true)} bis ${fmtTime(to, true)}${step ? ` · ein Punkt je ${fmtUptime(step)}` : ""}`;
    const last = (x) => { for (let i = (x.points || []).length - 1; i >= 0; i--) if (isNum(x.points[i][1])) return x.points[i][1]; return null; };
    defs.forEach((d) => { d.full = d.list.map((s) => ({ ...s, points: (cache.byId.get(s.id) || {}).points || [] })); d.to = to; });
    // fill levels with a forecast: a dashed line from the current level towards 100 %, at most
    // half the range into the future (the history keeps two thirds of the width); not in a
    // window of the past
    if (!win.win) defs.forEach((d) => {
      const multi = new Set(d.full.map((s) => s.instance || "")).size > 1;
      d.full.slice().forEach((s) => {
        const days = c && FILL_METRICS.includes(s.name) ? mval(c, "forecast.days", s.instance || "") : null, v = last(s);
        if (!isNum(days) || !isNum(v) || days <= 0 || v >= 100) return;
        const ext = Math.min(days * 86400, (to - from) / 2), rate = (100 - v) / (days * 86400);
        d.full.push({ label: multi && s.instance ? `Prognose ${s.instance}` : "Prognose", inst: s.instance || "", trend: true, dash: true, points: [[to, v], [to + ext, Math.min(100, v + rate * ext)]] });
        d.to = Math.max(d.to, to + ext);
      });
    });
    const can = canWiden(charts, defs.length);
    charts.innerHTML = defs.map((d, i) => {
      const legend = legendHTML(d.full.length > 1 ? d.full.map((x, j) => ({ cls: chartCls(d.full, j), html: `${esc(x.label)} <b>${esc(x.trend ? fullIn({ metrics: (c.metrics || []).filter((m) => (m.i || "") === x.inst) }) : fmtVal(last(x), d.unit))}</b>${avgHTML(x, d.unit)}` }))
        : [{ cls: chartCls(d.full, 0), html: `zuletzt <b>${esc(fmtVal(last(d.full[0]), d.unit))}</b>${avgHTML(d.full[0], d.unit)}` }]);
      return chartPanelHTML({ title: d.title, names: d.names, legend, i, can,
        aria: `Diagramm ${d.title}, ${d.full.length} ${d.full.length === 1 ? "Reihe" : "Reihen"} – mit den Pfeiltasten durch die Werte gehen, mit + und − zoomen` });
    }).join("");
    bindWide(charts, drawCharts);
    qsa("[data-chart]", charts).forEach((cb) => { const d = defs[+cb.dataset.chart]; drawChart(cb, d.full, d.unit, from, d.to, step, to, win); });
  };
  const loadCharts = async () => {
    const my = ++seq;
    try {
      const first = series === null;
      series = pickSeries(await deviceSeries(id));
      if (!series.length && first) series = pickSeries(await deviceSeries(id, 0));
      if (!alive() || my !== seq) return;
      // a check without any stored values has no chart: the section "Verlauf" is left out
      // (it appears once values are stored – the page refresh loads the charts again)
      chartBar.hidden = charts.hidden = !series.length;
      if (!series.length) {
        cache = null; info.textContent = ""; charts.innerHTML = "";
        return;
      }
      charts.setAttribute("aria-busy", "true");
      const reqs = [];
      for (let i = 0; i < series.length; i += MAX_CHART_SERIES) reqs.push(series.slice(i, i + MAX_CHART_SERIES));
      const parts = await Promise.all(reqs.map((l) => GET(`/api/devices/${enc(id)}/metrics?series=${l.map((x) => enc(x.id)).join(",")}&${win.query()}`)));
      if (!alive() || my !== seq) return;
      const p0 = parts[0] || {};
      cache = { from: p0.from || win.cur().from, to: p0.to || win.cur().to, step: Math.max(0, ...parts.map((p) => p.step || 0)), byId: new Map(parts.flatMap((p) => p.series || []).map((s) => [s.id, s])) };
      drawCharts();
    } catch (e) {
      if (alive() && my === seq && !cache) charts.innerHTML = callout("red", "Die Messwerte konnten nicht geladen werden", esc(e.message));
      else if (alive()) toastErr(e);
    } finally { if (my === seq) charts.removeAttribute("aria-busy"); }
  };
  const loadHist = async () => {
    const r = await GET(`/api/alerts?device=${enc(id)}&state=all&limit=500`);
    if (!alive()) return;
    const list = (r.alerts || []).filter((a) => a.check_key === key);
    const nm = list.length ? list[0].check_name : "";
    hist.innerHTML = list.length ? alertsTable(list, { device: false, check: false, ai: r.ai }) + (r.more ? `<p class="pk-muted pk-small">Nur die letzten 500 Alarme des Geräts sind berücksichtigt – ältere unter <a href="/alerts?tab=history" data-go>Alarme</a>.</p>` : "")
      : empty("Noch keine Alarme", "Dieser Check war bisher nicht auffällig.", "", "bell");
    bindAck(hist, () => Promise.all([loadHist(), reload()])); // the head shows the acknowledgement, too
    bindAlertAI(hist, list, r.ai, () => Promise.all([loadHist(), reload()]));
    if (nm && !alertName) { alertName = nm; if (!check().c) drawHead(); }
  };

  drawHead(); drawFacts(); drawThr();
  GET("/api/settings").then((r) => { settings = r; }, () => { settings = null; }).then(() => { if (alive()) { drawHead(); drawThr(); } });
  loadHist().catch((e) => { if (alive()) hist.innerHTML = callout("red", "Die Alarme konnten nicht geladen werden", esc(e.message)); });
  onResize = () => { if (alive()) drawCharts(); };
  await loadCharts();
  // show draws fresh data; the charts and the alerts only after a new check (all: whatever the range)
  const show = async (r, all) => {
    const fresh = (r.status || {}).last_poll !== (data.status || {}).last_poll;
    data = r; drawHead(); drawFacts(); drawThr();
    if (!fresh && !all) return;
    if (!win.win && (all || ["1h", "6h", "24h"].includes(win.range))) await loadCharts();
    await loadHist();
  };
  if (alive()) onPolled = (d, r) => {
    if (d !== id) return "";
    if (!modeMenuOpen && !busy) show(r, true).catch(() => {});
    const c = ((r.status || {}).checks || []).find((x) => x.key === key);
    return c ? `${c.name || key} geprüft: ${(STATES[c.state] || STATES.unknown)[0]}.` : "";
  };
  every(15000, token, async () => {
    if (modeMenuOpen || busy) return;
    const r = await GET(`/api/devices/${enc(id)}`);
    if (alive()) await show(r, false);
  });
};
