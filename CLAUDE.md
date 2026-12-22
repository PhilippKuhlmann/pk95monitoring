# PK95 Monitoring

Monitoring server (one Docker container per customer): Proxmox VE over its API, Linux/Windows
hosts via pk95agent (push over HTTPS, optionally attached to an API/SNMP device), SNMP devices
(incl. UniFi switches, Sophos and Securepoint firewalls), OPNsense firewalls over its API, Docker/Podman containers via the Linux agent, server hardware over Redfish, UPS over NUT, backup servers (Veeam, PBS), UniFi consoles (Network, Protect), Microsoft 365 /
Entra ID over Microsoft Graph and network checks, plus a public status page for the customer. Single Go binary,
SQLite, embedded vanilla-JS SPA in the PK95 Core design (same as `~/code/pk95proxbackup`).
Architecture, keys, metrics and the REST contract: `DESIGN.md`. Shared types: `internal/model`.

- Run tests: `go test -race ./...` (Proxmox VE, SNMP, NUT, Veeam, PBS, Redfish, Microsoft Graph, UniFi OS, OPNsense and the Docker Engine API are simulated by `internal/fake/fakepve`, `internal/fake/fakesnmp`, `internal/fake/fakenut`, `internal/fake/fakeveeam`, `internal/fake/fakepbs`, `internal/fake/fakeredfish`, `internal/fake/fakegraph`, `internal/fake/fakeunifi`, `internal/fake/fakeopnsense`, `internal/fake/fakedocker`)
- Format: `gofmt -w .`; check JS: `node --check web/app.js web/status.js`; all of CI's static checks: `make check`;
  known vulnerabilities: `make vuln` (govulncheck with the Go version of `go.mod`, which builds the releases – raise it when Go publishes security fixes)
- Demo UI: `.claude/launch.json` → `demo`, or
  `PK95MON_DEMO=1 PK95MON_NO_TLS=1 PK95MON_LISTEN=127.0.0.1:18096 PK95MON_DATA_DIR=data/demo go run .`
- Public demo for the website: `.claude/launch.json` → `public-demo` (`PK95_DEMO=1`): read-only, nothing leaves the
  server. New routes are locked there until listed in `demoOpen` (`internal/api/demo.go`); every connection the server
  opens goes through `internal/netguard`; sample data only from example ranges or the Muster GmbH (192.168.10.0/24).
- Roles: a new route is for administrators only until listed in `routeRole` (`internal/api/users.go`); buttons that change
  something get their selector in `web/style.css` ("roles").
- Sign-in: password sessions only through `startSession` with the checked user (`CreatePasswordSession` compares the hash again);
  a TOTP wait carries that hash. `attempt` limits failures, `quota` successes; password checks of signed-in users use `ownKey`.
  Database errors answer 503 (`unavailable`), never 401. Never log what was typed as an unknown user name.
- Agent cross-build: `GOOS=windows GOARCH=amd64 go build ./cmd/pk95agent` (must stay CGO-free)
- Code is always English: identifiers, comments, file names, URL routes (`/devices`, `/alerts`,
  `/events`, `/agents`, `/settings`), JSON keys, log messages, commits. Only texts shown to end
  users (UI, notifications, check names/messages, validation messages) are German.
- Design: copy of PK95 ProxBackup / PK95 Core (`web/style.css`, Space Grotesk, cerulean palette,
  radii 2–4 px). Reuse ProxBackup's UI helpers and patterns; keep it in sync with ProxBackup.
- Mutating API requests need the header `X-PK95: 1` (CSRF guard); `web/app.js` sets it in `api()`.
- New Proxmox API calls go into `internal/collect/proxmox` and must also be simulated in `internal/fake/fakepve`.
- Docker/packaging: `Dockerfile` needs BuildKit; keep `ping_group_range` at `"0 65535"` (unprivileged LXC);
  keep env defaults in `main.go`, `Dockerfile`, `docs/installation.md` and DESIGN in sync.
- Docs (German): `README.md` is the short landing page (features, screenshots, installation); details belong in `docs/`
  (`installation`, `devices`, `agents`, `monitoring`, `api`, `features`, `development`), screenshots of the demo in `docs/images`.
