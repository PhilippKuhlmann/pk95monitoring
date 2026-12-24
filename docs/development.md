[← Zurück zur Übersicht](../README.md)

# Entwicklung

Bauen, testen, Demo-Modus und Releases.

```bash
make test        # go test -race ./... (alle Gegenstellen simuliert: internal/fake)
make check       # go vet (auch für die Linux-/Windows-Dateien des Agents), gofmt, node --check für web/*.js
make vuln        # bekannte Sicherheitslücken in Go und den Modulen (govulncheck, mit der Go-Version aus go.mod)
make demo        # Agents bauen, Demo auf http://127.0.0.1:18096 (Code in data/demo/setup-code)
make agents      # dist/agents/pk95agent-{linux-amd64,linux-arm64,windows-amd64.exe}
make build       # Server ./pk95monitoring
make docker      # Multi-Arch-Image (DOCKER_FLAGS=--push, oder PLATFORMS=linux/amd64 DOCKER_FLAGS=--load)
```

Der Demo-Modus legt die „Muster GmbH“ mit 22 simulierten Geräten an: einen Proxmox-Cluster mit drei Knoten, Proxmox Backup
Server und Veeam, Switches, NAS und Drucker, drei Firewalls (Sophos, Securepoint, OPNsense), eine UniFi-Konsole, zwei USVs,
einen iDRAC, Microsoft 365 und eine Webseite. Dazu kommen sieben Agents (Debian und Windows, mit Active Directory, SQL
Server, Hyper-V und Docker), einer davon gehört zum Knoten pve1 des Clusters. Der Verlauf reicht sieben Tage zurück, auch
bei Demo-Geräten, die eine neuere Version ergänzt. Architektur, Check-Schlüssel, Metriken und die REST-Schnittstelle:
[DESIGN.md](../DESIGN.md).

`PK95_DEMO=1` ist dieselbe Simulation als [öffentliche Demo](installation.md#öffentliche-demo) (nur ansehen, Daten bei
jedem Start neu, 30 Tage Verlauf). Neue Routen sind dort gesperrt, bis sie in `demoOpen` (`internal/api/demo.go`) stehen; Verbindungen
des Servers laufen immer über `internal/netguard`.

Die Screenshots unter `docs/images` zeigen die öffentliche Demo (Fenster 1440 × 900, gespeichert als WebP mit 1800 × 1125,
je einmal hell und dunkel). Für die Seite *Agents* vorher `make agents` ausführen.

CI (`.github/workflows/release.yml`) prüft jeden Push und Pull Request: `make check`, `make vuln`, Tests, Agent-Cross-Build und
einen Build des Images. Release: Tag `vX.Y.Z` pushen – dann schiebt der Workflow das Image
`ghcr.io/<owner>/pk95monitoring` für amd64 und arm64 (Tags `X.Y.Z`, `X.Y` und `latest`) und hängt die
Agent-Dateien mit `SHA256SUMS` an das GitHub-Release.

Vorabversion: Tag mit Zusatz pushen, z. B. `v1.0.0-rc.1`. Das GitHub-Release ist dann als „Pre-release“ gekennzeichnet, und
das Image bekommt nur den Tag `1.0.0-rc.1`. Keine Installation bekommt sie angeboten, auch nicht mit automatischen Updates.

## Agents signieren

Der Release-Workflow baut die Agents einmal, signiert sie (Ed25519, `cmd/pk95release`) und übernimmt dieselben Dateien ins Image und
ins GitHub-Release. Der öffentliche Schlüssel steht in `internal/release/release.go` (`Keys`), der private im Secret
`AGENT_SIGNING_KEY`. Ohne beide (z. B. in einem Fork mit leerem `Keys`) erscheinen Releases unsigniert, mit einer Warnung im
Workflow, und die Agents prüfen nur die SHA-256-Prüfsumme des Servers.

So wurde der Schlüssel eingerichtet, und so geht es für einen neuen:

1. Schlüsselpaar erzeugen. Der private Schlüssel landet in der Datei, der öffentliche wird ausgegeben:

   ```bash
   go run ./cmd/pk95release keygen ~/.config/pk95monitoring/release.key
   ```

2. Den privaten Schlüssel als Secret des Repositorys hinterlegen:

   ```bash
   gh secret set AGENT_SIGNING_KEY < ~/.config/pk95monitoring/release.key
   ```

3. Den öffentlichen Schlüssel in `internal/release/release.go` bei `Keys` eintragen und committen.
4. Die Schlüsseldatei an einem sicheren Ort außerhalb von GitHub aufbewahren, z. B. im Passwortmanager.

Danach schlägt ein Release fehl, wenn das Secret fehlt oder nicht zu `Keys` passt. Agents ab dem ersten Release mit
Schlüssel nehmen nur noch signierte Versionen an; ältere Agents aktualisieren sich darauf wie gewohnt.

- **Schlüssel verloren:** Die Agents nehmen keine neue Version mehr an und müssen neu installiert werden.
- **Schlüssel wechseln:** Zuerst ein Release mit beiden öffentlichen Schlüsseln (durch Komma getrennt), noch mit dem alten signiert.
  Wenn alle Agents es haben, mit dem neuen signieren und den alten entfernen.
- **Selbst gebaute Images** enthalten unsignierte Agents. Agents mit eingebautem Schlüssel aktualisieren sich von dort nicht. Baue
  sie mit eigenem Schlüssel (`-ldflags "-X pk95monitoring/internal/release.Keys=…"`) oder ohne (`Keys` leer).
