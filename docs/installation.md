[← Zurück zur Übersicht](../README.md)

# Installation und Betrieb

Docker, mehrere Kunden auf einem Host, Reverse Proxy, Anmeldung, Umgebungsvariablen, Sicherung, Update und Sicherheit.

- [Schnellstart (Docker)](#schnellstart-docker)
- [Ein Container je Kunde](#ein-container-je-kunde)
- [Hinter einem Reverse Proxy (empfohlen mit eigenem Zertifikat)](#hinter-einem-reverse-proxy-empfohlen-mit-eigenem-zertifikat)
- [Umgebungsvariablen](#umgebungsvariablen)
- [Öffentliche Demo](#öffentliche-demo)
- [Benutzer und Rollen](#benutzer-und-rollen)
- [Fernseher mit Raspberry Pi](#fernseher-mit-raspberry-pi)
- [Anmeldung mit Passkey](#anmeldung-mit-passkey)
- [Zwei-Faktor-Anmeldung](#zwei-faktor-anmeldung)
- [Passwort vergessen](#passwort-vergessen)
- [Sicherung und Update](#sicherung-und-update)
- [Sicherheit](#sicherheit)

## Schnellstart (Docker)

Voraussetzung: Docker mit Compose-Plugin auf einem Linux-Host (amd64 oder arm64), der die zu überwachenden Geräte
erreicht.

```bash
mkdir pk95monitoring && cd pk95monitoring
curl -fsSLO https://raw.githubusercontent.com/PhilippKuhlmann/pk95monitoring/main/docker-compose.yml
# PK95MON_INSTANCE (Kundenname) in docker-compose.yml anpassen
docker compose up -d
docker compose logs pk95monitoring      # Einrichtungscode
```

1. `https://<host>:8443` öffnen (selbst signiertes Zertifikat), Einrichtungscode eingeben, Konto anlegen.
   Der Code steht im Log (Zeile `setup code: …`) und in `/data/setup-code`
   (`docker compose exec pk95monitoring cat /data/setup-code`).
2. **Geräte → Gerät hinzufügen:** Proxmox VE, SNMP-Gerät oder Netzwerk-Checks.
3. **Agents:** Befehl kopieren und auf den Linux- und Windows-Servern ausführen.
4. **Einstellungen:** Benachrichtigungen, Schwellwerte, bei Bedarf API-Token und Zentrale.

Das Image läuft als Benutzer `10001:10001`. Das benannte Volume aus der `docker-compose.yml` übernimmt die
Rechte von `/data` automatisch. Wer stattdessen ein Verzeichnis einbindet (`./data:/data`), legt es vorher an:
`mkdir -p data && sudo chown 10001:10001 data`.

Ping-Checks laufen ohne Root-Rechte über ICMP-Sockets; dafür setzt die Compose-Datei
`net.ipv4.ping_group_range: "0 65535"`. Der Bereich deckt alle Gruppen im Container ab und funktioniert auch in
einem unprivilegierten LXC-Container (z. B. Docker in einem Proxmox-Container): Dort sind nur 65536 IDs
zugeordnet, der größere Bereich `"0 2147483647"` lässt sich nicht setzen und der Container startet nicht
(`write … ping_group_range: invalid argument`). Mit `network_mode: host` ist die Einstellung nicht erlaubt – dort
muss der Wert auf dem Host gesetzt sein.

Der Container hat einen eingebauten Healthcheck (`docker ps` zeigt `healthy`); er fragt `/api/session` auf dem
eigenen Port ab und beachtet `PK95MON_LISTEN` und `PK95MON_NO_TLS`.

### Docker in einem Proxmox-LXC-Container

Docker läuft auch in einem unprivilegierten LXC-Container. Dafür am Container die Optionen **nesting** und
**keyctl** einschalten (Oberfläche: Container → Optionen → Funktionen, oder auf dem Proxmox-Host
`pct set <CTID> --features nesting=1,keyctl=1`) und den Container neu starten. `ping_group_range` muss dann wie
in der Compose-Datei `"0 65535"` sein (siehe oben).

### Image selbst bauen

`docker compose up -d` lädt das fertige Image von `ghcr.io`. Aus einem Checkout des Repositorys baut
`docker compose up -d --build` das Image selbst. Das Dockerfile braucht BuildKit (Cache-Mounts, Heredoc): Docker
Desktop und die Pakete `docker-ce` von Docker bringen es mit; mit dem Debian-Paket `docker.io` zusätzlich
`apt install docker-buildx` – sonst bricht der Build mit dem alten Builder ab.

## Ein Container je Kunde

Jeder Kunde bekommt einen eigenen Container mit eigenem Volume und eigenem Port – Daten, Zugänge,
Benachrichtigungen und Agents sind so sauber getrennt. Beispiel für zwei Kunden auf einem Host:

```yaml
services:
  kunde-a:
    image: ghcr.io/philippkuhlmann/pk95monitoring:latest
    container_name: pk95mon-kunde-a
    restart: unless-stopped
    ports: ["8444:8443"]
    volumes: ["kunde-a-data:/data"]
    environment:
      TZ: Europe/Berlin
      PK95MON_INSTANCE: "Kunde A GmbH"
      PK95MON_PUBLIC_URL: "https://monitor.example.de:8444"
    sysctls:
      net.ipv4.ping_group_range: "0 65535"
  kunde-b:
    image: ghcr.io/philippkuhlmann/pk95monitoring:latest
    container_name: pk95mon-kunde-b
    restart: unless-stopped
    ports: ["8445:8443"]
    volumes: ["kunde-b-data:/data"]
    environment:
      TZ: Europe/Berlin
      PK95MON_INSTANCE: "Kunde B KG"
      PK95MON_PUBLIC_URL: "https://monitor.example.de:8445"
    sysctls:
      net.ipv4.ping_group_range: "0 65535"
volumes:
  kunde-a-data:
  kunde-b-data:
```

## Hinter einem Reverse Proxy (empfohlen mit eigenem Zertifikat)

Übernimmt ein Reverse Proxy wie Caddy (oder Traefik, nginx …) TLS mit einem richtigen Zertifikat, ist das der
empfohlene Aufbau: Der Container spricht dann nur HTTP, der Port ist nur lokal erreichbar, und Browser wie Agents
sehen ein gültiges Zertifikat (kein Fingerabdruck nötig).

```yaml
    ports: ["127.0.0.1:8080:8080"]
    environment:
      PK95MON_NO_TLS: "1"
      PK95MON_LISTEN: ":8080"
      PK95MON_PUBLIC_URL: "https://monitor.example.de"
```

```
# Caddyfile
monitor.example.de {
	reverse_proxy 127.0.0.1:8080
}
```

Der Proxy reicht alles weiter, auch `/agent/` (Installation, Downloads und Meldungen der Agents).
`PK95MON_PUBLIC_URL` ist die Adresse, die in den Agent-Befehlen steht. `X-Forwarded-For`/`-Proto`/`-Host` wertet
der Server nur von lokalen bzw. privaten Adressen aus (wie sie ein Proxy auf demselben Host oder im selben Netz
hat). Steht der Proxy woanders oder liegen mehrere hintereinander, trägst du sie in `PK95_TRUSTED_PROXIES` ein (z. B.
`192.0.2.10,198.51.100.0/24`). Dann zählen diese Kopfzeilen nur noch von dort, und als Besucher gilt der erste Eintrag
von rechts in `X-Forwarded-For`, der kein eingetragener Proxy ist. Hinter einem Proxy ist der Eintrag immer sinnvoll:
Ohne ihn kann jeder im lokalen Netz eine beliebige Besucheradresse vorgeben und so die Sperre nach Fehlversuchen
umgehen. Anmeldungen werden dann nur verlangsamt; darauf weist der Server einmal im Protokoll hin. Ein vollständiges Beispiel steht auskommentiert in der `docker-compose.yml` (`kunde-c`).

## Umgebungsvariablen

| Variable | Standard (Image) | Bedeutung |
|---|---|---|
| `PK95MON_LISTEN` | `:8443` | HTTPS (mit `PK95MON_NO_TLS=1` HTTP) |
| `PK95MON_HTTP_REDIRECT` | leer | zusätzlicher HTTP-Port, der auf HTTPS umleitet (leer = aus) |
| `PK95MON_DATA_DIR` | `/data` | SQLite-Datenbank, `cert.pem`/`key.pem`, Einrichtungscode |
| `PK95MON_AGENT_DIR` | `/opt/pk95monitoring/agents` | Agent-Dateien `pk95agent-linux-amd64`, `pk95agent-linux-arm64`, `pk95agent-windows-amd64.exe` |
| `PK95MON_PUBLIC_URL` | leer | Adresse, unter der die Agents den Server erreichen; hat Vorrang vor der Einstellung (beide leer = aus der Browser-Anfrage). Ihr Hostname kommt auch ins selbst erzeugte Zertifikat |
| `PK95MON_INSTANCE` | leer | Instanzname bzw. Kunde; sonst in den Einstellungen, die Variable hat Vorrang |
| `PK95MON_DEMO` | leer | `1` = simulierte Geräte zum Entwickeln und Vorführen; alles lässt sich ändern, die Daten bleiben im Datenverzeichnis |
| `PK95_DEMO` | leer | `1` = [öffentliche Demo](#öffentliche-demo) zum Ansehen, ohne Speichern |
| `PK95_TRUSTED_PROXIES` | leer | Reverse Proxys, deren `X-Forwarded-*` zählt: IP-Adressen und Netze (CIDR), mit Komma getrennt. Leer = jede lokale oder private Adresse. Ein ungültiger Wert verhindert den Start |
| `PK95MON_NO_TLS` | leer | `1` = nur HTTP (hinter einem Reverse Proxy); `PK95MON_HTTP_REDIRECT` entfällt dann |
| `TZ` | UTC | Zeitzone, z. B. `Europe/Berlin` |

Für `PK95MON_DEMO`, `PK95_DEMO` und `PK95MON_NO_TLS` gelten `1`, `true`, `yes` und `on` als eingeschaltet.

Eigenes Zertifikat: `cert.pem` und `key.pem` im Volume (`/data`) ersetzen und den Container neu starten. Es müssen immer
beide Dateien vorhanden sein und zusammengehören, sonst startet der Server nicht (er überschreibt sie nie). Ist es
selbst signiert, pinnen die Agent-Befehle es per Fingerabdruck (Seite **Agents**); ein Zertifikat einer
öffentlichen CA prüfen curl, PowerShell und der Agent ganz normal.

## Öffentliche Demo

Mit `PK95_DEMO=1` läuft die Anwendung als Demo für Besucher einer Webseite:

```yaml
    ports: ["127.0.0.1:8080:8080"]
    environment:
      TZ: Europe/Berlin
      PK95_DEMO: "1"
      PK95_TRUSTED_PROXIES: "192.0.2.10" # Adresse, von der der Proxy den Container erreicht
      PK95MON_NO_TLS: "1"
      PK95MON_LISTEN: ":8080"
```

- **Zugang:** Benutzer `demo`, Passwort `pk95-demo-2026`; beides ist auf der Anmeldeseite schon eingetragen. Die Statusseiten sind ohne
  Anmeldung unter `/status/demo` (30 Tage) und `/status/demo-24h` erreichbar.
- **Nur ansehen:** Alles, was speichert, ändert, löscht, etwas startet oder etwas verschickt, beantwortet der Server
  mit 403 „In der Demo nicht möglich.“ Gesperrt sind auch API-Tokens, die Schnittstelle `/api/v1`, Passkeys und alles
  unter `/agent/`.
- **Keine Verbindung nach außen:** Geprüft werden nur Simulatoren im selben Prozess. Ping, Benachrichtigungen,
  Update-Prüfung und Zentrale erreichen nichts außerhalb.
- **Daten:** Jeder Start legt die Daten neu an, in einem temporären Verzeichnis statt in `PK95MON_DATA_DIR`
  (gut 100 MiB unter `/tmp`). Ein Volume ist nicht nötig; ein regelmäßiger Neustart frischt die Zeiten auf.
- **Anmeldesperre:** Sie zählt nur je Adresse des Besuchers, nicht je Benutzername. Damit sich Besucher hinter dem Proxy
  nicht gegenseitig aussperren, muss dieser `X-Forwarded-For` setzen.

## Benutzer und Rollen

Unter **Einstellungen → Benutzer** legt ein Administrator weitere Konten an, ändert ihre Rolle, setzt ein neues Passwort
oder löscht sie. Das Konto aus der Einrichtung ist Administrator, ebenso alle Konten aus der Zeit vor den Rollen.

| Rolle | Darf |
| --- | --- |
| **Administrator** | alles: Geräte, Schwellwerte, Agents, Einstellungen, Benutzer |
| **Bediener** | alles ansehen, Alarme quittieren, Wartung und Wartungsfenster setzen, „Jetzt prüfen“, Dashboards bauen |
| **Nur lesen** | Geräte, Alarme, Ereignisse, Dashboards und Berichte ansehen, nichts ändern |

- Bediener und „Nur lesen“ sehen keine Einstellungen, Zugangsdaten, Anmeldeschlüssel der Agents, API-Tokens und Links
  der Statusseiten. Der Server prüft das bei jeder Anfrage, nicht nur die Oberfläche.
- Das eigene Passwort, eigene Passkeys und die [Zwei-Faktor-Anmeldung](#zwei-faktor-anmeldung) verwaltet jeder selbst
  unter **Mein Konto**.
- Wird die Rolle geändert, das Passwort neu gesetzt oder das Konto gelöscht, ist es sofort überall abgemeldet. Nach einem
  neuen Passwort gelten Passkeys weiter; bei einem verlorenen Gerät entfernst du sie mit dem Schloss in der Liste. Ist
  das Telefon mit der Authenticator-App weg, setzt das Schild die Zwei-Faktor-Anmeldung zurück.
- Ein Administrator bleibt immer übrig. Das eigene Konto kann nur ein anderer Administrator ändern oder löschen.
- Änderungen an Konten stehen unter **Ereignisse**, bei quittierten Alarmen steht der Name.

## Fernseher mit Raspberry Pi

Ein Raspberry Pi am Fernseher zeigt deine Dashboards dauerhaft im Vollbild, ohne Tastatur und ohne Anmeldung. Wie du den
Link dafür einrichtest, steht unter [Dashboards auf dem Fernseher](monitoring.md#dashboards-auf-dem-fernseher).

1. **Raspberry Pi vorbereiten:** Raspberry Pi 3 oder neuer, mit dem Raspberry Pi Imager *Raspberry Pi OS (64-bit)* (mit
   Desktop) auf die SD-Karte schreiben, WLAN und Benutzer im Imager eintragen. Die automatische Anmeldung am Desktop muss
   eingeschaltet sein (`sudo raspi-config` → *System Options* → *Auto Login*).
2. **Fernseher einrichten:** im Monitoring unter *Dashboards → Fernseher → Fernseher einrichten*. Danach zeigt das Fenster
   unter *Raspberry Pi* den fertigen Befehl mit deinem Link.
3. **Befehl einfügen:** im Terminal des Raspberry Pi oder per SSH. Er trägt Chromium in den Autostart ein, schaltet das
   Abschalten des Bildschirms aus und startet neu:

   ```bash
   mkdir -p ~/.config/labwc
   echo "chromium 'https://<host>:8443/screen#<geheim>' --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic &" >> ~/.config/labwc/autostart
   sudo raspi-config nonint do_blanking 1
   sudo reboot
   ```

- **Selbst erzeugtes Zertifikat:** Der Befehl im Monitoring enthält dann zusätzlich
  `--user-data-dir=… --ignore-certificate-errors-spki-list=…`. Damit vertraut Chromium genau dem Schlüssel dieses Servers
  und keinem anderen. Bekommt der Server ein neues Zertifikat, braucht der Raspberry Pi den neuen Befehl.
- **Neuer Link oder Fehler im Befehl:** Der Befehl hängt seine Zeile an. Entferne vorher die alte aus
  `~/.config/labwc/autostart` (per SSH, `nano ~/.config/labwc/autostart`).
- **Vollbild verlassen:** mit angeschlossener Tastatur `Alt` + `F4`.
- **Nach einem Update des Monitorings** lädt die Seite von selbst neu. Ist der Server nicht erreichbar, versucht sie es
  jede Minute wieder.
- **Andere Geräte:** Der Link geht in jedem aktuellen Browser, auch auf einem Mini-PC, einem Tablet oder im Browser des
  Fernsehers. Er besteht aus Kleinbuchstaben und Ziffern ohne leicht zu verwechselnde Zeichen (kein l, o, 0, 1), damit
  er sich notfalls mit der Fernbedienung eintippen lässt.

## Anmeldung mit Passkey

Statt mit Benutzername und Passwort kannst du dich mit einem Passkey anmelden: Fingerabdruck, Gesicht, Geräte-PIN,
Passwortmanager oder Sicherheitsschlüssel. Einrichten unter **Einstellungen → Mein Konto → Passkey hinzufügen** (ohne
Administratorrechte: **Mein Konto**; Name und aktuelles Passwort angeben); danach zeigt die Anmeldeseite „Mit Passkey anmelden“. Mehrere Passkeys je Konto sind
möglich. Das Passwort funktioniert immer weiter, aussperren kannst du dich damit also nicht.

Voraussetzungen (vom Browser vorgegeben):

- Die Oberfläche wird über einen **Hostnamen** geöffnet, nicht über eine IP-Adresse.
- **HTTPS mit einem Zertifikat, dem der Browser vertraut.** Mit dem selbst erzeugten Zertifikat geht es nicht, auch
  nicht nach „Trotzdem fortfahren“ – am einfachsten ist ein [Reverse Proxy](#hinter-einem-reverse-proxy-empfohlen-mit-eigenem-zertifikat).
  Ausnahme: `localhost`.
- Der Reverse Proxy reicht den Hostnamen weiter (`Host` oder `X-Forwarded-Host`; Caddy und Traefik tun das von
  selbst, nginx mit `proxy_set_header Host $http_host;`), oder `PK95MON_PUBLIC_URL` ist die Adresse, die im Browser steht.

Geht es an einer Adresse nicht, steht der Grund in der Oberfläche. Ein Passkey gilt nur für den Hostnamen, unter dem er
eingerichtet wurde: Nach einer Umbenennung mit dem Passwort anmelden und ihn neu einrichten. Ist ein Gerät verloren,
den Passkey in der Liste entfernen – damit gestartete Sitzungen enden sofort. Eine Passwortänderung lässt Passkeys
bestehen.

## Zwei-Faktor-Anmeldung

Nach dem Passwort fragt die Anmeldung zusätzlich nach einem sechsstelligen Code aus einer Authenticator-App (TOTP), z. B.
Microsoft Authenticator, Google Authenticator oder einem Passwortmanager. Wer das Passwort kennt, kommt damit allein
nicht hinein.

1. **Einstellungen → Mein Konto → Zwei-Faktor-Anmeldung → Einrichten** (ohne Administratorrechte: **Mein Konto**), aktuelles
   Passwort angeben.
2. Den QR-Code mit der App scannen (oder den Schlüssel darunter von Hand eingeben) und den Code eingeben, den die App
   anzeigt. Erst dann ist sie eingeschaltet.
3. Die zehn **Wiederherstellungscodes** sicher aufbewahren, z. B. im Passwortmanager. Sie werden nur dieses eine Mal
   angezeigt; jeder ersetzt einmal den Code aus der App. Neue (die alten verfallen) gibt es mit dem aktuellen Passwort
   unter **Neue Wiederherstellungscodes**.

- Die Uhr des Telefons muss stimmen: Ein Code gilt 30 Sekunden, eine halbe Minute Abweichung wird toleriert. Jeder Code
  gilt nur einmal.
- Die **Anmeldung mit Passkey** fragt nicht nach dem Code: Ein Passkey ist schon zwei Faktoren (Gerät und PIN oder
  Fingerabdruck).
- **Telefon verloren:** mit einem Wiederherstellungscode anmelden, unter **Konto** abschalten und neu einrichten. Ohne
  Codes setzt ein anderer Administrator sie in der Benutzerliste zurück (Schild); das Konto wird dabei überall
  abgemeldet. Anmeldungen mit Wiederherstellungscode stehen als Warnung unter **Ereignisse**.
- Nach 5 falschen Codes beginnt die Anmeldung wieder beim Passwort; nach 10 falschen Codes in 15 Minuten nimmt das Konto
  von keiner Adresse mehr Codes an, bis die Zeit um ist (Passkeys gehen weiter).

## Passwort vergessen

Ein anderer Administrator setzt es unter **Einstellungen → Benutzer** neu. Gibt es keinen, geht es auf dem Docker-Host:

```bash
docker exec <Container> pk95monitoring reset-password <Benutzername>
```

Der Befehl zeigt einmal ein neues, zufälliges Passwort und meldet das Konto überall ab. Ändere es danach unter **Konto**.
Ohne Benutzernamen listet er die Konten auf. Der Server läuft dabei weiter.

- Ist auch das Telefon mit der Authenticator-App weg, schaltet `--reset-2fa` vor dem Benutzernamen die
  Zwei-Faktor-Anmeldung des Kontos mit ab.
- Nach 10 falschen Versuchen ist deine Adresse 15 Minuten gesperrt. Das hebt der Befehl nicht auf: kurz warten.
- Das Zurücksetzen steht als Warnung unter **Ereignisse**.

## Sicherung und Update

### Sicherung

Alles Wichtige liegt im Volume `/data`: die Datenbank mit Geräten, Einstellungen, Benutzern, Verlauf und Alarmen sowie
das Zertifikat. Der Server sichert beides im laufenden Betrieb, unter **Einstellungen → Sicherung**:

- **Täglich** um 03:00 Uhr (Zeitzone aus `TZ`), die letzten 7 bleiben. Uhrzeit und Anzahl sind einstellbar. War der
  Server zu der Zeit aus, holt er die Sicherung nach. Schlägt sie fehl, kommt eine Benachrichtigung, und er versucht es
  stündlich wieder.
- **Jetzt sichern** legt sofort eine an. Sie bleibt, bis du sie löschst.
- **Herunterladen:** Eine Sicherung enthält alle Zugangsdaten des Monitorings (Proxmox-Token, SNMP, Benachrichtigungen).
  Sie verlässt den Server deshalb nur verschlüsselt (AES-256), mit einem Passwort, das du beim Herunterladen vergibst.
  Ohne dieses Passwort ist sie wertlos.

<picture><source media="(prefers-color-scheme: dark)" srcset="images/server-backup-dark.webp"><img src="images/server-backup-light.webp" alt="Einstellungen, Bereich Sicherung: Zeitplan und vorhandene Sicherungen"></picture>

Die Dateien liegen in `/data/backups`, also auf demselben Server. **Bewahre Sicherungen auch woanders auf:** Lade
regelmäßig eine herunter, oder nimm den Ordner in die Sicherung des Docker-Hosts auf. Der Container muss dafür nicht
mehr angehalten werden. Im Ordner sind die Dateien nicht verschlüsselt, wie die Datenbank daneben.

Während der Sicherung braucht der Server etwa das Anderthalbfache der Datenbankgröße als freien Platz. Reicht er nicht,
bricht er vorher ab und meldet es.

### Wiederherstellen

Dabei ersetzt der Stand der Sicherung alle Daten, auch Benutzer und Passwörter. Der Server prüft die Datei zuerst und
startet dann neu. Danach melden sich alle neu an.

- **Neue Installation** (z. B. nach einem Ausfall): Container starten und auf der Seite „Ersteinrichtung“ **Sicherung
  wiederherstellen** wählen. Dazu brauchst du den Einrichtungscode, die Datei und ihr Passwort. Das Zertifikat kommt mit,
  die Agents melden sich also wieder, sobald der neue Server unter der alten Adresse erreichbar ist.
- **Laufender Server:** unter **Einstellungen → Sicherung** eine aus der Liste oder eine Datei wählen. Den jetzigen Stand
  sichert der Server vorher („Vor Wiederherstellung“, die letzten 3 bleiben), der Weg zurück ist also offen.

Ist die laufende Datenbank beschädigt und lässt sich deshalb nicht mehr sichern, hebt der Server vor der
Wiederherstellung ihre Dateien unverändert unter `/data/backups/damaged-…` auf. Das ist keine Sicherung: Der Ordner
erscheint nicht in der Liste und wird nie automatisch gelöscht.

Agents, die erst nach der Sicherung installiert wurden, kennt der Server danach nicht mehr. Dort den
Installationsbefehl noch einmal ausführen. Eine Sicherung lässt sich in derselben oder einer neueren Version
wiederherstellen, nicht in einer älteren. Hast du den Server auf eine ältere Version zurückgesetzt, brauchen auch die
danach angelegten Sicherungen die neuere; darauf weist ein Ereignis hin.

Hinter einem Reverse Proxy muss dieser große Dateien durchlassen. Caddy und Traefik tun das von selbst, nginx braucht
`client_max_body_size 0;` und für große Datenbanken höhere Zeitlimits (`proxy_read_timeout 600s;`).

### Update

Unter **Einstellungen → Aktualisierung** zeigt der Server die installierte und die neueste Version (von
GitHub, alle 12 Stunden oder auf Knopfdruck; dabei geht nur die Versionsnummer hinaus) samt Versionshinweisen. Mit
dem **Update-Helfer** installiert „Installieren“ die neue Version per Klick. Ein Container kann sich nicht selbst
austauschen; der Helfer ist ein kleines Skript mit einer systemd-Einheit auf dem Docker-Host. Er reagiert auf eine
Anforderung im Datenordner und aktualisiert den Container – der Container selbst braucht keinen Zugriff auf Docker.
Einmalig auf dem Docker-Host einrichten (`pk95monitoring` = Name des Containers, bei mehreren Kunden je Container):

```bash
curl -fsSLO https://raw.githubusercontent.com/PhilippKuhlmann/pk95monitoring/main/deploy/updater.sh
sudo sh updater.sh install pk95monitoring
```

Der Helfer führt im compose-Ordner `./update.sh <version>` aus, wenn es dort eines gibt, sonst
`docker compose pull` und `docker compose up -d` – das Image muss dafür `:latest` heißen. Danach wartet er, bis die
neue Version läuft. Startet sie nicht, startet er wieder die bisherige (nicht mit eigenem `update.sh`). Ergebnis und
Protokoll stehen danach auf der Seite. Entfernen: `sudo sh updater.sh uninstall pk95monitoring`.

Der Helfer läuft als root, liest und schreibt im Update-Ordner des Containers aber nur mit dessen Benutzer
(`setpriv` aus util-linux, auf Debian, Ubuntu und RHEL vorhanden). So kann ein übernommener Container über
Verweise im Ordner keine Dateien des Hosts überschreiben.

**Automatische Updates:** Mit eingerichtetem Helfer kann der Server neue Versionen von selbst installieren –
**Einstellungen → Aktualisierung → Automatisch → einrichten**, Wochentage und Uhrzeit wählen (Vorschlag: täglich
04:00 Uhr, Zeitzone aus `TZ`). Ab Werk ist das aus. Klappt ein Update nicht, kommt eine Benachrichtigung, und der Grund
steht auf der Seite. Eine Version, die nicht startet, versucht der Server nicht noch einmal von selbst.

Wurde der Helfer vor Version 0.63 eingerichtet, die beiden Befehle oben einmal wiederholen: Erst der neue Helfer kehrt
zur bisherigen Version zurück, wenn eine neue nicht startet.

Von Hand:

```bash
docker compose pull && docker compose up -d
```

Die Datenbank wird beim Start automatisch migriert. Vorher legt der Server eine Kopie daneben ab
(`/data/pk95monitoring.db.bak`, immer nur die letzte). Der Weg zurück zur bisherigen Version tauscht nur das Image, nicht
die Datenbank: Kommt die alte Version damit nicht zurecht, bei gestopptem Container `pk95monitoring.db-wal` und
`pk95monitoring.db-shm` löschen und die Kopie als `pk95monitoring.db` einsetzen – was seit dem Update dazukam, fehlt dann. Die Agents ziehen mit automatischen Updates selbst nach.

### Vorabversion testen

Vorabversionen (z. B. `1.0.0-rc.1`) bietet der Server nie von selbst an. Zum Testen vorher sichern, in der
`docker-compose.yml` das Image `ghcr.io/philippkuhlmann/pk95monitoring:1.0.0-rc.1` statt `:latest` eintragen und
`docker compose pull && docker compose up -d` ausführen. Die Agents ziehen mit automatischen Updates nach.

Die fertige Version zeigt der Server danach wie gewohnt an. Vor dem Installieren wieder `:latest` eintragen, denn mit der
festen Versionsnummer bliebe das Update ohne Wirkung.

## Sicherheit

- HTTPS mit selbst erzeugtem Zertifikat (`/data/cert.pem`, `key.pem` – durch eigene ersetzbar).
- Anmeldung mit Sitzungscookie, ändernde Anfragen brauchen einen eigenen Header (CSRF-Schutz). Nach 10 Fehlversuchen
  (Passwort oder Passkey) ist eine Adresse 15 Minuten gesperrt, nach 10 falschen Passwörtern auch das Konto für die
  Anmeldung mit Passwort. Wer schon angemeldet ist, kann sein Passwort trotzdem ändern. Optional mit [Zwei-Faktor-Anmeldung](#zwei-faktor-anmeldung) (Authenticator-App).
- Fehlgeschlagene Anmeldungen und Passwortänderungen stehen unter **Ereignisse** (je Adresse höchstens ein Eintrag pro
  Stunde, dazu einer, wenn das Passwort stimmte und nur der Zwei-Faktor-Code falsch war; das Protokoll des Containers nennt jeden Fehlversuch mit Adresse, z. B. für fail2ban). Ein neues Passwort beendet
  auch Anmeldungen, die gerade noch auf den Zwei-Faktor-Code warten.
- Je Adresse können sich in einer Stunde höchstens 300 Agents registrieren, derselbe Agent fünfmal.
- **Automatische Abmeldung:** nach 1 Stunde ohne Benutzung und spätestens 12 Stunden nach der Anmeldung, zwei Minuten
  vorher mit Nachfrage. Seiten, die sich selbst aktualisieren, zählen nicht als Benutzung. Beide Zeiten stehen unter
  Einstellungen → Allgemein → Abmeldung; für eine dauerhafte Anzeige an der Wand beides auf „Nie“ stellen (eine neue
  Anmeldung ist dann erst nach 400 Tagen nötig).
- **Rollen:** siehe [Benutzer und Rollen](#benutzer-und-rollen); was nicht ausdrücklich freigegeben ist, dürfen nur
  Administratoren.
- Passkeys verlangen immer PIN oder Biometrie des Geräts; der Server speichert nur den öffentlichen Schlüssel.
- Proxmox und Agents pinnen Zertifikate per **SHA-256-Fingerabdruck**; Agent-Downloads werden per SHA-256 geprüft.
- Secrets (Proxmox-Token, SNMP-Community und -Passwörter, NUT-Passwort, Benachrichtigungs-Token) werden nie an den Browser
  zurückgegeben. API- und Agent-Tokens liegen nur als Hash in der Datenbank.
- Die Statusseite ist nur über ihren geheimen Link (32 Zeichen) erreichbar, zeigt keine Gerätedaten und ist wie die
  externe API auf 60 Abrufe je Minute und Adresse begrenzt.
- Der Container läuft ohne Root-Rechte. Port 8443 nur dort freigeben, wo Agents und Benutzer ihn brauchen.
