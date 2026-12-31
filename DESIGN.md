# PK95 Monitoring – Design and contracts

Monitoring server for one customer per Docker container. Single Go binary with SQLite and an
embedded vanilla-JS SPA in the PK95 Core design (copied from `~/code/pk95proxbackup`).
Monitors **Proxmox VE** (REST API), **Linux/Windows hosts** (pk95agent, push over HTTPS),
**SNMP devices** (switches incl. UniFi, UPS, printers, NAS), **UPS on a NUT server** (Network UPS
Tools, e.g. UniFi UPS) and **network checks** (ping, HTTP(S), TLS certificate, TCP port, DNS). An agent
can be attached to a device polled over API/SNMP (one device, data merged; see "Attached agents"). A central instance can later read every container over the
**external API** (bearer token) or receive a periodic push of the summary.

Code is always English (identifiers, comments, file names, UI routes `/` (overview), `/devices`
(`?state=`, `?group=`), `/devices/<id>`, `/alerts`, `/events`, `/agents`, `/settings`, JSON keys,
log messages). Only texts shown to end users are German (UI, notifications, check names and
messages, API error and validation messages). Unknown page paths serve `index.html`; the SPA shows
the overview for them. Shared types: `internal/model/model.go` (read it first – it is the contract).

## Packages and ownership

| Path | Content |
|---|---|
| `main.go` | server entry: env → `app.Config` → `app.Run` |
| `cmd/pk95agent/` | agent entry (CLI: install, uninstall, run, once, version) |
| `internal/model` | shared types (no deps) |
| `internal/store` | SQLite: settings, objects (JSON docs), users, sessions, passkeys, events, metrics, rollups, alerts, statuses, API tokens, agent tokens |
| `internal/notify` | e-mail / Telegram / ntfy / Gotify / webhook (copied from ProxBackup, done) |
| `internal/chart` | line charts as PNG for notifications (mail programs do not show SVG) |
| `internal/collect/proxmox` | Proxmox VE API client + collector |
| `internal/collect/snmp` | SNMP collector (gosnmp); profiles incl. `unifi` and `sophos` (SFOS-FIREWALL-MIB), switch MIBs (LLDP, PoE) |
| `internal/collect/nut` | NUT client + collector (upsd protocol, TCP 3493) |
| `internal/collect/veeam` | Veeam Backup & Replication 12+ REST client + collector (jobs, repositories) |
| `internal/collect/pbs` | Proxmox Backup Server REST client + collector (datastores, verification, groups, tasks) |
| `internal/collect/redfish` | Redfish client + collector for server management controllers (iDRAC, iLO, XCC …) |
| `internal/collect/opnsense` | OPNsense REST API client (basic auth with key/secret, GET only) + collector: system, firmware, gateways, IPsec, WireGuard, CARP, services |
| `internal/collect/unifi` | UniFi OS console client (local user, cookie session) + collector for UniFi Network and Protect |
| `internal/collect/m365` | Microsoft Graph client (client credentials) + collector for a Microsoft 365 / Entra ID tenant |
| `internal/collect/httpx` | shared by the collectors: `SameOrigin`, `Clip` (device texts in errors: one line, 300 characters), `Finite`, `Names` (unique check keys), `CloneChecks` (cached checks), `Recover` (goroutines) |
| `internal/collect/partialtest` | test helper: the areas a collector reports as unread |
| `internal/collect/netcheck` | ping, HTTP, TLS, TCP, DNS |
| `internal/agent` | agent runtime (collect, push, buffer, self-update, service) |
| `internal/release`, `cmd/pk95release` | signed agent releases: format and check; key generation and signing |
| `internal/eventrules` | System log rules (Windows event log, Linux journal): built-in rules, merge, validation, XPath and journalctl queries, evaluation (pure Go; used by agent, core and demo) |
| `internal/netscan` | network scan: expands ranges, pings, tries TCP ports, SNMP v2c system group, web title/certificate, Redfish root; classifies hosts with a suggestion |
| `internal/antivirus` | Virus scanners on Windows: Microsoft Defender (Get-MpComputerStatus, Get-MpThreatDetection) and Securepoint Antivirus Pro (service GuardX, guardx.conf, application log): PowerShell queries, parsers and checks (pure Go; used by the Windows agent and the demo) |
| `internal/mssql` | Microsoft SQL Server: PowerShell query (System.Data.SqlClient, Windows authentication), parser and checks (pure Go; used by the Windows agent and the demo) |
| `internal/addc` | Active Directory domain controller: PowerShell query, parser and checks (pure Go; used by the Windows agent and the demo) |
| `internal/smart` | SMART of disks: evaluation and check (`Disk.Check`) for the Proxmox VE collector and the agent, parser of `smartctl --json`, the Windows script and its parser (`WindowsScript`, `ParseWindows`) |
| `internal/docker` | Docker / Podman: Engine API client over the unix socket, `Tracker` (restarts within the last hour, network rates, last good report) and checks (used by the Linux agent and the demo) |
| `internal/hyperv` | Hyper-V: PowerShell query, parser and checks of the VMs and their replication (pure Go; used by the Windows agent and the demo) |
| `internal/agentdist` | server side of agent distribution: install scripts (embedded templates), binary catalog with SHA-256 |
| `internal/core` | scheduler, threshold evaluation, hysteresis, alerts, notifications, agent ingestion, rollup/retention, central push, summary |
| `internal/aiproto` | contract between the server and the AI add-on (types, prices, protocol version) |
| `internal/aiaddon`, `cmd/pk95ai` | AI add-on: fetches requests from the server, asks the Hetzner Inference API, delivers the results. A program and image of its own (`Dockerfile.ai`); the server must not import it (`TestServerWithoutAI`) |
| `internal/fake/fakehetzner` | simulated Hetzner Inference API (models, chat completions with token counts, failures) – used by tests and the add-on with `PK95AI_DEMO=1` |
| `internal/backup` | backups of the server itself: archive, encryption, checked restore at the next start (see "Backup and restore") |
| `internal/api` | HTTP: session auth, JSON API for the UI, agent endpoints, external API v1 |
| `internal/app` | wiring, TLS (self-signed or cert.pem/key.pem), setup code |
| `internal/netguard` | the one way the server opens connections; locked in the public demo (only loopback and the simulators' routes) |
| `internal/fake` | demo modes (`PK95MON_DEMO=1`, `PK95_DEMO=1`): wires simulated PVE/SNMP/agents into core |
| `internal/fake/fakehook` | embedded in the HTTP fakes: lets tests fail, cut or replace single answers and counts requests |
| `internal/fake/fakeredirect` | simulated server that redirects a POST (other host, port or scheme), with the cases every client that posts secrets is tested with |
| `internal/fake/fakepve` | simulated Proxmox VE API (httptest TLS server) – used by tests and demo |
| `internal/fake/fakesnmp` | simulated SNMP devices (implements the snmp package's session interface), incl. a UniFi USW-Pro-24-PoE |
| `internal/fake/fakenut` | simulated NUT server (upsd on 127.0.0.1) – used by tests and demo |
| `internal/fake/fakeveeam` | simulated Veeam REST API (httptest TLS) – used by tests and demo |
| `internal/fake/fakepbs` | simulated Proxmox Backup Server API (httptest TLS) – used by tests and demo |
| `internal/fake/fakeredfish` | simulated Redfish controller shaped like a Dell iDRAC 9 (httptest TLS) – used by tests and demo |
| `internal/fake/fakedocker` | simulated Docker Engine API (`/version`, `/info`, `/containers/json`, inspect, stats; httptest) – used by tests |
| `internal/fake/fakeopnsense` | simulated OPNsense REST API (httptest TLS, basic auth; gateways, IPsec, WireGuard, CARP, services, firmware, 403 per path) – used by tests and demo |
| `internal/fake/fakeunifi` | simulated UniFi OS console (Dream Machine Pro with Network and Protect, httptest TLS) – used by tests and demo |
| `internal/fake/fakegraph` | simulated Entra token endpoint + Microsoft Graph (tenant "Muster GmbH", httptest); takes mails and lets an app for them be made (`mail.go`) – used by tests and demo |
| `web/` | SPA without a build step: `index.html`, `status.html` and one script per page (`core.js` has the router, `helpers.js` the shared parts, `checks.js` and `charts.js` the checks and charts); `ui/` is an unchanged copy of the PK95 design (styles, behaviour, fonts, logos), `checks.css` and `app.css` hold only what it has no block for (classes `mo-…`). PK95 Monitoring Zentrale uses `helpers.js`, `checks.js`, `charts.js` and `checks.css` unchanged; what differs between the two is in `ckHost` (`core.js`) |
| `deploy/updater.sh` | update helper on the Docker host (systemd path unit; see "Server update") |
| `Dockerfile`, `docker-compose.yml` | image (linux/amd64, linux/arm64) with the server and the agent binaries for linux/amd64, linux/arm64, windows/amd64 |
| `Makefile` | `test`, `vet`, `fmt`, `check` (vet incl. the agent's per-OS files, gofmt, `node --check`), `build`, `agents` (→ `dist/agents/`), `demo`, `docker` |
| `.github/workflows/release.yml` | CI on push/PR (check, test, agent cross-build, image build); tag `v*`: push image to ghcr.io, GitHub release with the signed agent binaries + `SHA256SUMS` |

`internal/fake/fakepve`, `fakesnmp`, `fakenut` and `fakehook` must NOT import `internal/core` (the collectors' tests import them).

## Environment (server)

| Variable | Default | Meaning |
|---|---|---|
| `PK95MON_LISTEN` | `:8443` | HTTPS (or HTTP with NO_TLS) listener |
| `PK95MON_HTTP_REDIRECT` | `` | plain HTTP listener (e.g. `:8080`) that redirects to HTTPS; empty = off. Requests with `X-Forwarded-Proto: https` (or only `X-Forwarded-For`) are served instead of redirected |
| `PK95MON_DATA_DIR` | `/data` | SQLite DB, cert.pem/key.pem, setup-code |
| `PK95MON_AGENT_DIR` | `/opt/pk95monitoring/agents` | agent binaries `pk95agent-linux-amd64`, `pk95agent-linux-arm64`, `pk95agent-windows-amd64.exe` |
| `PK95MON_PUBLIC_URL` | `` | URL agents use to reach the server; env wins over the setting `general.public_url`; both empty = from the request (scheme and `Host`; `X-Forwarded-Proto`/`X-Forwarded-Host` only from a loopback/private peer). Its host also goes into the self-signed certificate |
| `PK95MON_INSTANCE` | `` | instance name (customer); editable in the settings, env wins if set |
| `PK95MON_DEMO` | `` | `1` = simulated devices |
| `PK95_DEMO` | `` | `1` = public demo (see "Public demo"); implies the simulated devices, ignores `PK95MON_DATA_DIR` |
| `PK95_TRUSTED_PROXIES` | `` | addresses/CIDRs, comma-separated: reverse proxies whose `X-Forwarded-*` count; empty = any loopback/private peer; invalid = the server does not start |
| `PK95MON_NO_TLS` | `` | `1` = plain HTTP (behind a reverse proxy); `PK95MON_HTTP_REDIRECT` is then ignored |

Boolean variables accept `1`, `true`, `yes`, `on` (`main.go` `flag()`). Defaults are the same in
`main.go` and the Docker image (`Dockerfile` `ENV`).

TLS: `cert.pem`/`key.pem` in the data dir (self-signed ECDSA certificate created on first start).
When the certificate is not trusted by the system CAs, the agent commands pin it (`fingerprint` =
SHA-256 of the leaf, curl `--pinnedpubkey` = SHA-256 of the SPKI); with a CA certificate they
rely on normal verification. With `PK95MON_NO_TLS=1` there is no fingerprint at all.

Reverse proxy (recommended when e.g. Caddy terminates TLS): `PK95MON_NO_TLS=1`,
`PK95MON_LISTEN=:8080`, port published on `127.0.0.1` only, `PK95MON_PUBLIC_URL=https://<proxy
host>`. The proxy forwards everything incl. `/agent/`. `X-Forwarded-*` headers are trusted only
from a loopback/private peer (`api.fromProxy`): without TLS the rate limits take the client from
the last `X-Forwarded-For` entry, and the session cookie is `Secure` when
`X-Forwarded-Proto: https`. With `PK95_TRUSTED_PROXIES` (`internal/api/proxies.go`) only those peers
count, on both listeners, and the client is the first entry from the right that is no trusted proxy;
without such an entry (or with an invalid one on the way) it is the peer. Without the variable every private peer may
name its client, so failed logins also count for the connection itself (`peer:`) – that only slows logins down, it may be
the proxy everybody comes through – and the server logs once that the variable should be set.

## Accounts and roles

`internal/api/users.go`, `internal/store/users.go`. Roles: `viewer` „Nur lesen“ (sees devices, alerts, dashboards,
reports), `operator` „Bediener“ (also acknowledges alerts, sets maintenance, polls now, edits dashboards), `admin`
„Administrator“ (everything). The operator exists because acknowledging and maintenance are daily work that should not
need access to settings and secrets; names as in ProxBackup.

- **Deny by default:** `Server.auth(pattern, …)` asks `allowed` on every request. `routeRole` lists the routes open to
  viewers and operators; a route missing there is for administrators only, also when it only reads (403 with the role
  that is needed). `TestRouteRoles` goes through `routeList` and fails for an unknown entry or a change open to viewers.
- Data for others than administrators: `GET /api/settings` only has `thresholds`, `threshold_profiles`, `defaults` and
  `updates`; `GET /api/devices/{id}` comes without access data (`deviceOut.withoutAccess`) and without `suggest`.
- Role, password reset, removed passkeys and deletion end the sessions of the account. Nobody changes their own account
  there (409), and the last administrator cannot be removed: the condition is part of the SQL statement, so two
  administrators removing each other at the same time leave one (`store.ErrLastAdmin`).
- A password sign-in stores its session only while the hash it was checked with is still the current one
  (`CreatePasswordSession`); the own password change replaces only the hash it was checked against. Password checks of
  signed-in users count per session (`ownKey`): strangers cannot keep the owner from changing the password.
- Failed sign-ins: every one in the log, one event per address and hour (`loginFailed`; a right password with
  a wrong code counts on its own, `codeEvents`), never what was typed as an
  unknown name. Database errors answer 503, never 401.
- Every change is an event with the name of the administrator. Alerts store who acknowledged them (`acked_by`).
- UI: `can(role)` in `web/core.js` leaves out pages (`role` in `NAV`) and the settings tab of devices; buttons are hidden
  in `web/app.css` ("roles") by the role on `<body>`. A new button that changes something needs its selector there or
  the class `need-op` / `need-admin`. This is only for the eye, the server decides.

## Passkeys (WebAuthn)

`internal/api/passkeys.go`, library `github.com/go-webauthn/webauthn` (server only, CGO-free; the agent does not
link it). ProxBackup has no passkeys yet; this is the pattern to copy.

- Discoverable credentials (`residentKey: required`, no user name at sign-in), `userVerification: required`,
  attestation `none`. There is no other second factor: a passkey with user verification is device + PIN/biometrics
  and replaces user name and password. The password always stays as the fallback.
- RP ID = host name of the page, origin = the browser's `Origin` header (`passkeyOrigin`). It must equal the address
  the request was sent to (`Host`, or `X-Forwarded-Host` from a loopback/private peer) or the public URL. The public
  URL alone does not decide because it is the agents' address and may be an IP. Refused with a German reason: IP
  addresses, HTTP except localhost, a proxy that hides the host name. The origin is compared with its port, the RP ID
  has none: instances on one host with different ports see each other's passkeys in the browser's list but cannot
  use them. Hence the random user handle (`users.passkey_handle`; with the user ID the authenticator would overwrite
  the passkey of the other instance) and the instance in the account name ("admin (Musterkunde)").
- Ceremonies (`ceremonies`): in memory, 5 minutes, single use (taken before the check, so a failed attempt uses the
  challenge up too), at most 30 per client and 5000 in all (the oldest go). A restart drops them.
- Adding one needs the current password (like changing the password), so a stolen session does not become permanent
  access. At most 20 per account.
- Sign counter: not increasing (and not 0 on both sides, as with synced passkeys) = refused, plus a warning event
  "Passkey „…“ abgelehnt"; the stored counter stays. `UsePasskey` updates only if the counter is still the one read.
- Failures count for the same limit as wrong passwords. Adding and removing write an event; successful sign-ins write
  none, like with the password (`last_used` shows them).
- Removing one ends the sessions started with it (`sessions.passkey_id`, cascade) except the caller's own. Changing
  the password ends the other sessions but keeps the passkeys.
- Browsers refuse WebAuthn on pages with certificate errors, even after the warning was accepted, and a page cannot
  detect that beforehand: the account page shows a note when the server's own certificate is self-signed
  (`self_signed`), and `passkeyFail` in `web/core.js` translates the browser's error.

## Two-factor sign-in (TOTP)

`internal/api/totp.go`, `internal/store/totp.go`; RFC 6238 written out (HMAC-SHA1, 30 s, 6 digits – what every app
does by default), QR code from `rsc.io/qr` (pure Go) as a PNG data URL (`img-src data:` in the CSP).

- Only for the password: after the right password an account with a secret gets `{totp, ticket}` and no session;
  `POST /api/login/totp` brings the ticket and a code. A passkey sign-in asks for no code (already two factors).
- Tickets and open set-ups (`totpWaits`): in memory, 5 minutes, at most 5000 (the oldest go), 5 wrong codes per ticket
  or set-up and it is gone. A new set-up replaces the open one of the account. A restart drops them. A ticket carries the
  password hash that was checked: after a password change or reset it is worth nothing.
- Codes: the current step ±1. `users.totp_last` is the last step used, `UseTOTPStep` sets it only upwards, so a code
  (and an older one) works once, also with two requests at the same time.
- Limit: `attempt(client, "totp:"+account)` – the account key counts wrong codes from every address (unlike the
  password, whose account key only slows down): with the password known, many addresses must not try the million codes.
  That can lock the owner out for 15 minutes; passkeys still work.
- Recovery codes: 10 × 10 characters (`a–z`, `2–9` without l, o, 0, 1; shown as `abcde-fghjk`, typed with or without dash
  or capitals), only their hashes stored (`totp_recovery`), each works once. Using one writes a warning event with the
  number left; the UI shows it after the sign-in.
- Set-up, new recovery codes and switching it off need the current password (a stolen session must not lock the owner
  out or take over the second factor); set-up turns on only with a code from the app. Switching it off keeps the
  sessions. An administrator resets it for another account (`DELETE /api/users/{id}/totp`), which ends its sessions.
- The secret is stored like the other credentials (the database file is 0600, no encryption at rest).

## Lost password

`pk95monitoring reset-password [--reset-2fa] <user>` (`internal/app/resetpassword.go`, run with `docker exec`): writes a
random password for an existing account, prints it once, ends its sessions and adds a warning event. Without a name it lists the
accounts. It works beside the running server and asks for nothing: whoever may run it can read the database. The limit on
codes is keyed with the password hash, so it starts afresh; the lock of an address (15 min) stays.

## Docker

- Image: Alpine, `/usr/local/bin/pk95monitoring`, agents in `/opt/pk95monitoring/agents`, runs as
  uid/gid `10001`; `/data` is created with that owner, so a new named volume inherits it (a bind
  mount must be `chown 10001:10001` by hand). `VOLUME /data`, `EXPOSE 8443`.
- Build needs BuildKit (`RUN --mount=type=cache`, `COPY <<'EOF'` heredoc for the healthcheck);
  on Debian's `docker.io` install `docker-buildx`, else `docker build`/`docker compose build`
  use the legacy builder and fail. Go stages run on `$BUILDPLATFORM` and cross-compile.
- Healthcheck `/usr/local/bin/pk95monitoring-healthcheck`: busybox `wget` on
  `/api/session` of the local listener, host/port from `PK95MON_LISTEN`, `http` when
  `PK95MON_NO_TLS` is set (same values as `main.go`), else `https` without certificate check.
- Ping as non-root needs unprivileged ICMP sockets: compose sets
  `net.ipv4.ping_group_range: "0 65535"`. Not `"0 2147483647"`: in an unprivileged LXC (Docker
  inside a Proxmox container) only 65536 IDs are mapped and writing the wider range fails with
  "invalid argument", so the container does not start. Not possible with `network_mode: host`.
- Docker inside a Proxmox LXC needs the container features `nesting=1,keyctl=1`.

## Check keys

Stable keys, unique per device. Collectors and agent MUST use these patterns.

| Source | Key | Name (German) | Group |
|---|---|---|---|
| all | `reach` | Erreichbarkeit | Status – synthesized by core when a poll fails / agent silent |
| all except net | `discovery` | Dienste-Inventur | Status – synthesized by core from the inventory: warn while there are new or vanished checks ("2 neue Dienste: …; 1 Dienst verschwunden: …"), else ok ("42 Dienste bekannt, nichts zu entscheiden"); no metrics |
| agent | `system` | System | System (facts: Betriebssystem, Kernel, Hostname, Architektur, CPU, Kerne, Arbeitsspeicher, IP-Adressen, Agent-Version, Laufzeit; metrics `uptime`, `procs`) |
| agent | `cpu` | CPU | System |
| agent | `mem` | Arbeitsspeicher | System |
| agent | `swap` | Auslagerung | System |
| agent | `disk:<mount>` | Festplatte <mount> (`C:` on Windows) | Festplatten; `removable` and fact Wechseldatenträger ("USB" / "ja") for a removable medium: Linux – the sysfs path of the block device (`/sys/class/block/<dev>`) runs through a USB bus, or the disk's `removable` flag is 1; Windows – drive letters only, `IOCTL_STORAGE_QUERY_PROPERTY` bus type USB or `GetDriveType` removable (see "Removable media") |
| agent | `if:<name>` | Netzwerk <name> | Netzwerk |
| agent | `svc:<name>` | Dienst <display name> | Dienste |
| agent | `services` | Dienste | Dienste (service list could not be read before any result, unknown; later the last known `svc:` checks turn unknown). A unit `systemctl is-active` printed no state for (timeout, no connection to systemd) is unknown, not "nicht gefunden" |
| agent | `systemd` | Systemd-Units | Dienste (Linux: failed units) |
| agent | `updates` | Updates | Updates (Linux `apt-get -s --with-new-pkgs upgrade` – packages with an installed version only, new ones they pull in do not count – or dnf / Windows Update; reboot required = warn). Windows also reads the update history (at most 300 entries, definition updates – category `e0789628-…` or title KB2267602 / Security Intelligence – left out): metrics `updates.age` (days since the last successful installation) and `updates.failed` (updates whose latest attempt in the past 30 days failed), facts "Letzte Installation", "Fehlgeschlagen (30 Tage)", "Ausstehend" (first 5 titles) |
| agent | `ev:<rule>` | EventRule.Name | Ereignisse (Windows and Linux): one check per effective event rule (see "System logs"); metric `events.count`, facts Filter, Alarm, Was tun; `events` holds the latest ≤ 10 matching events. Not part of the inventory (never "new" or "vanished"). Agents before 0.16 reported `eventlog` (count of all errors) instead |
| agent | `ad:dc` | Domänencontroller | Active Directory (Windows DCs only, Win32_ComputerSystem.DomainRole ≥ 4; `addc.Script` every 5 min, other servers asked again after 6 h; first result waited for): domain, forest, site, GC, RODC, functional levels, FSMO roles of this DC; AD module not readable = unknown with the error |
| agent | `ad:repl:<partner>` | Replikation von <DC> | Active Directory: inbound replication from one partner over all partitions (`Get-ADReplicationPartnerMetadata -Partition *`); failures = warn with the Win32 error explained, 8614 (tombstone) = crit, never succeeded = warn; `ad.repl_age` (h since the oldest last success, instance partner; threshold 12/24). No partner: `ad:repl:-` ok "einziger Domänencontroller"; replication query failed: `ad:dc` and the known partners unknown. Deleted partners marked "(gelöscht)" |
| agent | `ad:sysvol` | SYSVOL | Active Directory: DFSR replicated folder "SYSVOL Share" state (4 normal ok, 5 error crit, else warn), FRS still running = warn, share SYSVOL or NETLOGON missing = crit |
| agent | `ad:services` | AD-Dienste | Active Directory: NTDS, Netlogon, Kdc, DNS (if installed), DFSR (unless FRS), W32Time not running = crit, ADWS = warn |
| agent | `mssql:<instance lower>` | SQL Server [<instance>] | SQL Server: version (product year from ProductVersion), edition, CU; service stopped with start type automatic = crit, manual/disabled = ok; connection error = warn (login denied: facts with the T-SQL of `mssql.Grant`); support end passed = warn; SQL Server Agent stopped although automatic = warn. Script failure: one check `mssql` unknown |
| agent | `mssql:db:<instance lower>/<database>` | <database> [(<instance>)] | SQL-Datenbanken: state (OFFLINE/RESTORING/RECOVERING warn, others crit), `mssql.data_size`, `mssql.log_size` (B), `mssql.log_usage` (%), `backup.age` (h, newest full or differential from msdb; user database never backed up = warn; `model` skipped), `mssql.log_backup_age` (FULL/BULK_LOGGED user databases; none = warn), `mssql.express_usage` (Express, data MB / 10240) |
| agent | `mssql:job:<instance lower>/<job>` | <job> [(<instance>)] | SQL-Agent-Aufträge: enabled jobs, last outcome (failed crit, retry/canceled warn); jobs not readable: one check `mssql:job:<instance>` warn |
| agent | `ad:time` | Zeit | Active Directory: offset to the PDC emulator (`w32tm /stripchart`, `ad.time_offset` absolute seconds, threshold 60/240); on the PDC emulator: time source "Local CMOS Clock"/"Free-running System Clock" = warn; no answer = unknown |
| agent | `hv:host` | Hyper-V | Hyper-V (Windows hosts with the Hyper-V module only; `hyperv.Script` every 2 min, hosts without the module asked again after 6 h): "n von m VMs laufen"; query failed = unknown (see "Failed probes") |
| agent | `hv:vm:<VMId>` | VM <name> | Hyper-V: Running = ok (warn on heartbeat LostCommunication) with `guest.cpu` (%), `guest.mem` (demand / assigned %), `guest.mem_used` (assigned B), instance VM name; Off/Saved = crit when AutomaticStartAction is Start/StartIfRunning and it is no Replica copy, else ok; Paused and every state ending in `Critical` (files of the VM not reachable) = crit; transitional states ok; `checkpoint.age` (d, oldest non-replica checkpoint, threshold 7/30); facts vCPUs, RAM, Generation, Konfigurationsversion, Autostart, Cluster, Replikat, Prüfpunkte, Ältester Prüfpunkt, Status. Not part of the inventory (VMs move between cluster nodes and Replica servers) |
| agent | `hv:repl:<VMId>` | Replikation <name> | Hyper-V Replikation (only replicated VMs): health Critical / state Error, UpdateError = crit; Suspended, health Warning, resynchronizing or waiting for it, initial replication not started, failover and unexpected states = warn; initial replication running ok; "Replicating" of a running primary VM without a replication for 4 intervals (at least 1 h) = warn, 24 h = crit, on the Replica server 24 h = warn; `repl.age` (min since LastReplicationTime); facts Status, Integrität, Modus, Primärserver, Replikatserver, Intervall, Letzte Replikation. Not part of the inventory |
| agent | `docker` | Docker / Podman | Docker (Linux agent, only with a socket: `DOCKER_HOST=unix://…`, `/var/run/docker.sock`, `/run/podman/podman.sock`; queried every minute in the background, the first result is waited for): "Docker 27.3.1 · n von m Containern laufen", facts Version, API, Speichertreiber, Datenverzeichnis, Images. Socket refuses (`docker.ErrDown`) = crit, other errors = unknown; the first error counts and lists the containers of the last good report unknown. The details of all containers are read before the stats; out of time (45 s) during the details = error, during the stats = no stats |
| agent | `smart:<serial>` | Platte <model> (<serial>) | Platten: SMART values read with `smartctl --json --nocheck=standby` (devices of `smartctl --scan`) every 30 min and when a disk of `/sys/block` appears or goes (Linux); not on Proxmox VE nodes (read over the API) and not for disks without SMART (virtual, USB sticks). A sleeping disk keeps its last values; one that was never read (agent restarted, disk just attached) is woken once to learn its serial number. One that cannot be read any more is `unreadable`. `removable` for USB disks; fact Gerät. Windows (`smart.WindowsScript`, every 30 min, PowerShell): `Get-PhysicalDisk` (HealthStatus 0 OK, 1 WARNUNG = warn, 2 FAILED = crit; bus and media type) and `Get-StorageReliabilityCounter` (temp, wear = used %, power-on hours, read+write errors uncorrected = `disk.uncorrectable` when there are no ATA attributes); for ATA disks root/wmi `MSStorageDriver_FailurePredictData`/`…Thresholds` (raw attribute table, base64; low 4 bytes of the raw value, the low byte for 194/190; value ≤ threshold = FAILING_NOW; 233/231/202/177 normalized = remaining life of an SSD) and `…FailurePredictStatus` (PredictFailure = FAILED), matched over `Win32_DiskDrive.PNPDeviceID` (= instance name without `_0`). Left out: virtual disks (bus 14–16, model "virtual"), no serial number, and disks with nothing but the health (logical drives of a RAID controller). Fact Gerät = "Datenträger <n>" |
| agent | `docker:ct:<name>` | Container <name> | Docker: running = ok (health unhealthy = crit with the last failing healthcheck output) with `guest.cpu` (% of the host's CPUs, or of `NanoCpus`), `guest.mem_used` (usage − inactive_file), `guest.mem` (% of the limit, the host's RAM without one), `guest.netin`/`guest.netout` (B/s from two readings), `docker.restarts` (automatic restarts within the last hour, from `RestartCount` deltas of the same container ID; threshold 1/5); restarting = crit; paused = warn; exited/dead = crit when the restart policy is always/unless-stopped, or the exit code ≠ 0 with on-failure or in a Compose project (not one-off), or OOM-killed with a restart policy; else ok ("beendet mit Code n vor …"); created = ok, or crit when the engine could not start it (`State.Error` or an exit code) and it has a restart policy or belongs to a Compose project; details not readable (inspect ≠ 200) = unknown, the restart and network counters go on from the last real reading; 404 = removed, left out. Keyed by name (Compose re-creates containers with new IDs); part of the inventory |
| proxmox | `pve:cluster` | Cluster | Cluster (quorum, nodes online) |
| proxmox | `pve:node:<node>` | Knoten <node> | Knoten |
| proxmox | `pve:vm:<vmid>` / `pve:ct:<vmid>` | VM <vmid> <name> / CT … | VMs / Container (snapshots: `GET /nodes/<n>/<qemu\|lxc>/<vmid>/snapshot` of guests on online nodes, without "current"; read every 30 min, at most 25 lists per poll; `snapshot.age` of the oldest, facts Snapshots, Ältester Snapshot ("<name> vom <date>"), message "· 2 Snapshots, ältester 12 Tage alt"; demo: VM 102 has one 12 days old, VM 105 one from yesterday). Running containers: `guest.disk`, message "· Platte 62 %", fact Root-Platte (size); a missing value (0) = `unreadable` |
| proxmox | `pve:storage:<node>:<storage>` | Speicher <storage> (<node>) | Speicher (shared storage once, under one node) |
| proxmox | `pve:zfs:<node>:<pool>` | ZFS <pool> (<node>) | Speicher (health from `/disks/zfs`; `/disks/zfs/<pool>` adds vdevs not ONLINE, read/write/checksum errors, data errors = crit, resilver = warn, scrub progress/age/errors; never scrubbed = warn; details not readable = `unreadable`) |
| proxmox | `pve:disk:<node>:<dev>` | Platte <dev> (<node>) | Platten (SMART health from `/disks/list`; `/disks/smart`, cached 30 min since smartctl may wake disks: evaluated by `internal/smart`; without values `unreadable`, unknown when the health is unknown too: ATA attributes 194/190 temp, 5 reallocated, 197 pending, 198+187 uncorrectable, 199 CRC, 9 hours, 12 cycles, FAILING_NOW = crit; NVMe health log: temp, spare, percentage used, media errors, critical warning bits = crit; warn/crit of the counters by the `disk.*` thresholds) |
| proxmox | `pve:repl:<job>` | Replikation <vmid> <name> → <target> | Replikation (`/nodes/<n>/replication` of the source node: fail_count > 0 = crit with the error; no run 1 h after `next_sync` = warn, 24 h = crit; an active run (`pid`) older than 12 h = warn, 24 h = crit; never ran = warn unless another job of the node is running; disabled = ok; `repl.age`; request failed = fact "Hinweis Replikation" of the node). Never new in the inventory: alerts at once, a lost job is vanished |
| proxmox | `pve:ha` | Hochverfügbarkeit | Cluster (only with HA resources: a resource in error = crit, fence/recovery = warn, no quorum = crit) |
| proxmox | `pve:ceph` | Ceph | Speicher (only when Ceph answers `/cluster/ceph/status`: HEALTH_OK/WARN/ERR with the check summaries) |
| proxmox | `pve:cert:<node>` | Zertifikat <node> | Zertifikate (`/certificates/info`, cached 6 h: pveproxy-ssl.pem, else pve-ssl.pem) |
| proxmox | `pve:updates:<node>` | Updates <node> | Updates |
| proxmox | `pve:backup` | Sicherungen | Sicherungen (failed vzdump tasks last 24 h = crit until a later run backed the guest up); carries `jobs` – the backup jobs of `/cluster/backup` (Sys.Audit on /; type vzdump; read every 10 min with the vzdump tasks of the last 35 days of every online node) with id, name (comment, else the selection), schedule, storage, selection ("Alle [außer …]", "Pool x", guests), enabled, next-run and the newest 10 runs. A task belongs to a job by `--job-id` in its log (PVE 8.2+), else by the same storage and selection in the logged vzdump command line (`--all` + `--exclude`, `--pool`, or VMIDs that are all in the job; `--remove 0` = "Backup now", no job); task logs are read newest first, 20 per poll, cached per UPID. Tasks of a job starting within 30 min of a run's first task are one run (one per node); a run is ok, warn (`WARNINGS`) or crit with the failed guests or the task status; `items` lists the guests of its tasks' logs in order (`RunItem`: name, node, state, msg, secs; at most `model.MaxRunItems` = 100): "Finished Backup of VM n (hh:mm:ss)" = ok with the duration, "ERROR: Backup of VM n failed - <msg>" = crit with the error, started without a result = crit "Kein Ergebnis im Protokoll: <task status>" (ok when the task is OK) |
| proxmox | `pve:bak:<vmid>` | "Sicherung VM 100 dc01" | Sicherungen: newest backup of the guest on any storage with content `backup` (shared ones once; `GET /nodes/{node}/storage/{storage}/content?content=backup`, cached 15 min); metrics `backup.age` (h), `backup.size` (B), `backup.shrink` (%), `backup.duration` (s) and `backup.longer` (%) (see "Unusual backups"), instance `vm/<id>` or `ct/<id>`; facts Letzte Sicherung, Ziel, Größe, Verifiziert, Knoten; warn: verification failed, or in no backup job (`/cluster/backup-info/not-backed-up`); no backup: warn "Keine Sicherung gefunden"; storages without permission: unknown, and see "Proxmox VE: what cannot be read". Templates and IgnoreGuests left out; not part of the inventory |
| veeam | `veeam:server` | Veeam-Server | Server (version, name, database) |
| agent | `av:defender` | Microsoft Defender | Virenschutz (Windows with the WinDefend service and the Defender module; `antivirus.DefenderScript` every 15 min, servers without Defender asked again after 6 h; first result waited for): antivirus or service off = crit, real-time protection off = crit, passive or EDR block mode (another virus scanner in charge) = ok "Passiver Modus", switched off while Securepoint Antivirus runs = ok "Nicht aktiv – zuständig ist …", no signatures = warn; `av.signature_age` (d, threshold 3/7); facts: versions, signatures, last quick and full scan, tamper protection, behavior monitoring, mode. Not readable = unknown |
| agent | `av:defender:threats` | Bedrohungen | Virenschutz: detections of the past 30 days (Get-MpThreatDetection with Get-MpThreat). Still there (active, ThreatStatusID 1/102/103/105/107) = crit; removed or quarantined within 24 h = warn; allowed by an administrator (5) = ok; facts "Fund 1…5" (threat, file, status, severity, age) |
| agent | `av:securepoint` | Securepoint Antivirus | Virenschutz (Windows with the service GuardX; `antivirus.SecurepointScript` every 15 min, servers without it asked again after 6 h): GuardX not running = crit, `livescanstatus no` in conf\guardx.conf = crit; `av.signature_age` (d since the newer of the last update run, application log event 257, and the change of ikarust3\t3sigs.vdb; threshold 3/7), none = warn; facts: version, virus database and engine (event 261), last update, infection list (event 272). Detections are not read yet |
| veeam | `veeam:job:<id>` | job name | Jobs: last result (Failed crit, Warning warn, Success/None ok), facts Typ, Ziel, Objekte, Letzter/Nächster Lauf, Ergebnis; a scheduled run more than 2 h overdue (not running) = warn "Geplanter Lauf … nicht gestartet"; disabled = ok without metrics; metrics `job.age` (h, instance job name, no threshold), `backup.duration` (s) and `backup.longer` (%) of the newest successful session (not BackupCopy); `runs`: the newest 10 finished sessions of the job of the last 35 days (`GET /api/v1/sessions`, read every 10 min, child sessions left out; Success ok, Warning warn, Failed crit, None unknown; with the result message) |
| veeam | `veeam:repo:<id>` | "Repository <name>" | Repositories: `storage.usage/used/total` (instance name), used = capacity − free (`usedSpaceGB` counts only the backups: fact "Belegt durch Sicherungen"); capacity 0 (object storage) or no free space given = ok without metrics |
| pbs | `pbs:server` | Backup-Server | version (`GET /version`) |
| pbs | `pbs:ds:<store>` | "Datastore <store>" | `storage.usage/used/total` (instance store; forecast by the core like every storage, PBS's own `estimated-full-date` is not used – it lies in the past when the usage is flat or shrinking); facts Sicherungsgruppen, Sicherungen; `error` or total 0 = unknown. A removable datastore (PBS 3.3+, `mount-status` mounted / notmounted) is `removable` with fact Wechseldatenträger; notmounted = `absent`, message "Nicht angesteckt – Wechsel-Datastore nicht eingehängt", no metrics, its snapshots are not listed (see "Removable media") |
| pbs | `pbs:verify:<store>` | "Verifizierung <store>" | newest snapshot of a group with verification `failed` = crit (lists the groups); facts Gruppen, Nicht verifiziert, Fehlgeschlagen |
| pbs | `pbs:group:<store>:<ns>/<type>/<id>` | "[ns: ]type/id comment" | newest snapshot per group: `backup.age` (h) for `host` groups (threshold 30/54), `group.age` (h, display only) for vm/ct, `backup.size`, for `host` groups `backup.shrink`; instance `<store>:[ns: ]type/id`; facts Datastore, Namespace, Sicherungen, Letzte Sicherung, Größe, Verifiziert, Ziel |
| redfish | `rf:system` | Server | System: manufacturer, model, serial, SKU, BIOS, controller firmware, Redfish version, Gesamtzustand; PowerState Off = crit; a HealthRollup Warning/Critical worse than every other check decides ("Gesamtzustand laut Controller") |
| redfish | `rf:power` | Netzteile | Netzteile: every present PSU (Health; LineInputVoltage 0 = "kein Eingangsstrom"), redundancy not OK = warn; metric `power.watts` (first PowerControl.PowerConsumedWatts) |
| redfish | `rf:fans` | Lüfter | Kühlung: every present fan, fan redundancy not OK = warn; metric `fan.rpm` per fan (RPM readings only) |
| redfish | `rf:temps` | Temperaturen | Kühlung: metric `temp` per sensor; reading ≥ UpperThresholdCritical/Fatal = crit, ≥ NonCritical = warn, else the sensor health |
| redfish | `rf:memory`, `rf:cpu` | Arbeitsspeicher, Prozessoren | System: MemorySummary / ProcessorSummary health rollup |
| redfish | `rf:ctrl:<storage>` | Controller <model> | RAID: storage health and its StorageControllers; facts Modell, Firmware, Volumes, Platten. Storage without volumes and drives (onboard SATA) left out; storage tree cached 5 min |
| redfish | `rf:vol:<storage>:<volume>` | Volume <name> (<RAID>) | RAID: health; operation Rebuild = warn with progress |
| redfish | `rf:drive:<storage>:<drive>` | Platte <name> | Platten: health (crit "Platte ausgefallen"), FailurePredicted = warn; `disk.wearout` = 100 − PredictedMediaLifeLeftPercent |
| unifi | `unifi:console` | Konsole | UniFi: model (gateway model code → name, else Protect NVR), firmware and update, Network and Protect versions; `cpu.usage`, `mem.usage`, `temp` of the gateway |
| unifi | `unifi:wan:<site>` | Internet [(<site>)] | UniFi: health `wan` error = crit, warning = warn; `www` error = crit "Kein Internet"; `unifi.latency`; gateway `wan2` down = warn |
| unifi | `unifi:dev:<mac>` | device name | UniFi-Geräte: adopted devices; state 0 crit, 1 ok, 4/5/10 ok (update, provisioning), others warn; `uptime`, `unifi.clients`, `cpu.usage`, `mem.usage`, `temp`; firmware update as fact |
| unifi | `unifi:nvr` | Protect-Aufzeichnung | UniFi Protect: `unifi.storage_usage`, no storage = crit, recording disabled = warn |
| unifi | `unifi:disk:<n>` | Festplatte <n> | UniFi Protect: systemInfo.storage.devices[].healthy (bool or, in newer versions, a word): false/bad = crit, warning = warn, a word that is not known = unknown |
| unifi | `unifi:cam:<id>` | camera name | Kameras: adopted cameras; DISCONNECTED crit, connected without recording although mode ≠ never = warn |
| unifi | `unifi:protect` | UniFi Protect | only on errors: no rights = warn, other errors unknown |
| opnsense | `opn:system` | System | `system_information` versions (Version, Kernel, OpenSSL), `system_time` uptime text → `uptime` (s), loadavg → `cpu.load1`; unknown while `system_time` fails |
| opnsense | `opn:mem`, `opn:disk`, `opn:temp` | Arbeitsspeicher, Datenträger /, Temperatur | `system_resources` memory total/used → `mem.usage`; `system_disk` devices[mountpoint "/"].used_pct → `disk.usage`; highest `system_temperature` → `temp` |
| opnsense | `updates` | Firmware-Updates | `core/firmware/status` (cached result, never triggers a check): status update = info with `updates.pending` (all_packages), upgrade = info "Neue Hauptversion", error = warn, none with "check for update" in status_msg = unknown (never checked); shown on the updates page |
| opnsense | `opn:gw:<name>` | Gateway <name> | Gateways: status none = ok "Online", force_down = ok, down = crit, loss/delay = warn; `gw.latency` (ms), `gw.loss` (%) parsed from "9.8 ms" / "0.0 %" |
| opnsense | `opn:ipsec:<phase1desc>` | IPsec <name> | VPN: `ipsec/sessions/search_phase1` connected false = crit; of several with one name the lowest ikeid keeps the key, the others get " (<ikeid>)"; install-time, bytes in/out as facts |
| opnsense | `opn:wg:<instance>/<peer>` | WireGuard <peer> | VPN: `wireguard/service/show` type peer; peer-status online = ok, stale = warn, offline (never) = ok; same name again: " (<first 8 characters of the public key>)" |
| opnsense | `opn:carp` | Hochverfügbarkeit (CARP) | `get_vip_status` rows mode carp: all MASTER / all BACKUP = ok, mixed or INIT = crit, DISABLED = warn |
| opnsense | `opn:svc:<id>` | Dienst <description> | Dienste: `core/service/search` running 0 = crit |
| opnsense | `opn:perm` | API-Abfrage | 403 on a part = warn listing the parts (privileges to grant), other errors = unknown, else ok; fact "Hinweis" when a list was cut |
| snmp (sophos) | `snmp:ha` | Hochverfügbarkeit | SFOS `sfosHAStatus` enabled only: this or peer HaState faulty, standalone or no peer = crit, ready = warn |
| snmp (sophos) | `snmp:lic:<module>` | Lizenz <module> | Lizenzen: subscriptions with status trial/subscribed/expired/deactivated (none and notsubscribed skipped); expiry DisplayString parsed in several layouts, "Perpetual" = unbefristet; `license.days` (threshold below 30/7); expired = crit, deactivated = warn; facts Status, Produkt, Läuft ab (expiry page kind license) |
| snmp (sophos) | `snmp:vpn:<name>` | VPN <name> | VPN: `sfosIPSecVpnTunnelTable` – not activated = ok, active = ok, partially-active = warn, inactive = crit for site-to-site / tunnel interface, ok for host-to-host |
| snmp (securepoint) | `snmp:lic:UTM` | Lizenz UTM | comLicDaysLeft → `license.days` (expiry page), ≤ 0 = crit, unlimited = ok |
| snmp (securepoint) | `snmp:cluster` | Hochverfügbarkeit (Cluster) | only when enabled: sync error = crit, pending or maintenance = warn |
| snmp (securepoint) | `snmp:vpn:<name>`, `snmp:ipsec-subnets` | VPN <name>, IPsec-Subnetze | IPsec status 2 = crit, 0 = unknown; any subnet pair down = crit (listed) |
| snmp (securepoint) | `snmp:wg:<peer>` | WireGuard <peer> | handshake older than 5 min = warn, none = ok "noch nie verbunden" |
| snmp (securepoint) | `snmp:services`, `snmp:av`, `snmp:conntrack` | UTM-Dienste, Virenmuster, Verbindungstabelle | apps in error(4) = warn (unlicensed AV scanner and eNoService(9) skipped); AV pattern state fail = warn; `conntrack.usage` (80/95), `conntrack.count` |
| snmp (securepoint) | `snmp:ovpn:<name>` | OpenVPN <name> | instance state 1/5 = warn, 2/3/4 = ok, else unknown; `vpn.clients` |
| snmp (securepoint) | `updates` | Firmware-Updates | `comVersion` new ≠ installed = info; `updates.pending` 0/1, facts Installiert, Neueste Version |
| snmp (sophos) | `snmp:services` | Firewall-Dienste | Dienste: `sfosXGServiceStatus` dead/frozen = crit, core services (Apache, Database, Network, Garner) stopped/exiting = warn; `services.failed` |
| m365 | `m365:tenant` | Mandant | Microsoft 365: name, default domain, verified domains; an unverified domain = warn |
| m365 | `m365:sync` | Entra Connect Sync | Microsoft 365 (only with `onPremisesSyncEnabled`): `m365.sync_age`; never synced = warn |
| m365 | `m365:health` | Microsoft-Dienststatus | Microsoft 365: services in serviceInterruption = crit, serviceDegradation/investigating/restoring/verifying/extendedRecovery = warn, with the oldest open incident; advisories counted |
| m365 | `m365:perm` | Berechtigungen | Microsoft 365: areas answered with 403 = warn naming the permission, other errors = unknown "Derzeit nicht lesbar: …" |
| m365 | `m365:sku:<part number lower>` | product name | Lizenzen: consumed/enabled+warning, `m365.lic_free`; capabilityStatus Warning = warn, Suspended/LockedOut = crit, over-assigned = warn; `m365.sub_days` for trials and ending subscriptions. Skipped: Deleted, appliesTo ≠ User, ≥ 10000 units (free SKUs), no units |
| m365 | `m365:app:<appId lower>` | app name | App-Registrierungen: `m365.cred_days` of the credential valid longest; apps without credentials or all expired > 30 days left out |
| pbs | `pbs:task:<worker_type>:<worker_id>` | "<Typ> <worker_id>" | newest finished task of the last 7 days per job for verificationjob, verify, syncjob, prunejob, prune, garbage_collection: `OK` ok, `WARNINGS…` warn, else crit (status in the message); "Läuft gerade" prefix while one runs; `job.age` (h); facts Typ, Letzter Lauf, Ergebnis; `runs`: the newest 10 finished tasks of the job in the 7 days. No task list readable: `pbs:tasks` unknown |
| snmp | `snmp:system` | System | System (facts: Name, Beschreibung, Standort, Kontakt, Profil, Laufzeit, plus Modell, Seriennummer (printer, UPS, NAS, UniFi), Firmware (UniFi), DSM-Version (Synology) from the profile; metric `uptime`) |
| snmp | `snmp:cpu`, `snmp:mem` | CPU / Arbeitsspeicher | System |
| snmp | `snmp:storage:<descr>` | Speicher <descr> | Speicher |
| snmp | `snmp:if:<ifName>` | Port <ifName> | Schnittstellen (all interfaces except loopback, at most 512; no link = ok "Kein Link", admin down = ok "Deaktiviert"; only ports in `SNMPConfig.Interfaces` – UI "Alarm bei Link-Ausfall" – are crit when not up). Switch-like profiles (`switch`, `unifi`) add facts "Nachbar" (LLDP remote system name, else chassis id), "Nachbar-Port" (remote port id/description), "PoE" (`aktiv · 6,2 W` / `aktiv` / `aus` / `Fehler`), "PoE-Klasse" (when delivering), "PoE-Fehler"; and hide the FASTPATH "CPU Interface" and idle virtual rows (ifType 1/22/53/131/161 when not up; `unifi` also notPresent) unless watched |
| snmp | `snmp:poe` | PoE | PoE (switch-like profiles, when POWER-ETHERNET-MIB or the vendor PoE table answers: `poe.power`, `poe.budget`, `poe.usage`; crit when the PSE reports a fault, warn when a port has a PoE fault) |
| snmp | `snmp:fan:<name>` | Lüfter <n> | Sensoren (UniFi `Lüfter N`; metric `fan.rpm`, instance name; failed = crit "Lüfter ausgefallen") |
| snmp | `snmp:psu:<name>` | Netzteil <n> | Sensoren (UniFi `Netzteil N`; failed = crit, no input power = ok "Keine Eingangsspannung" because unused RPS inputs report it) |
| snmp | `snmp:ups` | USV | USV (battery temperature as metric `temp`, instance `Batterie`) |
| snmp | `snmp:printer` / `snmp:toner:<descr>` | Drucker / `<descr>`, or `Toner <descr>` when the description does not contain "Toner" | Drucker |
| snmp | `snmp:temp:<name>` | Temperatur <name> | Sensoren (Synology `System`; UniFi `Sensor N`, or `System` when only the unit temperature exists) |
| snmp | `snmp:disk:<diskID>` | Platte <id> | Platten (Synology; metric `temp`, instance diskID) |
| snmp | `snmp:raid:<name>` | RAID <name> | Speicher (Synology) |
| snmp | `snmp:custom:<name>` | <name> | Eigene Werte |
| nut | `nut:<ups>` | the UPS description from LIST UPS, else "USV <ups>" | USV (state from `ups.status`, see "NUT"; facts Hersteller, Modell, Seriennummer, Firmware, Akku-Datum, Treiber, Status (raw flags), USV-Name (when a description is shown)) |
| net | `net:<id>` | NetCheck.Name or e.g. "Ping 10.0.0.1", "Domain example.org" | Netzwerk-Checks. Type `domain`: the registrable domain of the target (name, host or URL; empty = device host; `publicsuffix`) is looked up over RDAP – server from the IANA bootstrap (`data.iana.org/rdap/dns.json`, cached 24 h) or a built-in fallback (.de DENIC, .ch/.li SWITCH); results cached 12 h (errors 1 h). Metric `domain.days`, facts Domain, Läuft ab, Registrar, Registriert seit, Status, RDAP-Server; 404 = crit "nicht registriert"; client/server hold, redemption period, pending delete = crit; no expiry event (DENIC) = ok with a note; TLD without RDAP = unknown |

## Metrics

`Metric{Name, Instance, Value, Unit}`. Rates (B/s) are computed by the collector from counters
(keep the previous counter per device+instance; skip the first sample and counter wraps).

| Name | Unit | Instance | Source |
|---|---|---|---|
| `cpu.usage` | % | node name for PVE, empty for agent/snmp | agent, pve node, snmp |
| `cpu.load1` | "" | (node for PVE) | agent (Linux), pve node |
| `mem.usage` | % | as cpu | agent, pve node, snmp |
| `mem.used`, `mem.total` | B | | agent, pve node, snmp |
| `swap.usage` | % | (node for PVE) | agent, pve node |
| `disk.usage` | % | mount (`/`, `C:`), PVE node root: node name | agent, pve node, snmp hrStorage |
| `disk.used`, `disk.total` | B | mount / hrStorage name | agent, snmp |
| `net.rx`, `net.tx` | B/s | interface | agent |
| `uptime` | s | (node for PVE) | agent, pve node, snmp |
| `procs` | "" | | agent |
| `services.failed` | "" | | agent |
| `updates.pending`, `updates.security` | "" | (node for PVE) | agent, pve |
| `updates.age` | d | | agent Windows (default threshold warn 35, crit 60) |
| `updates.failed` | "" | | agent Windows (default threshold warn 1) |
| `backup.age` | h | `vm/<id>`, `ct/<id>` | pve: age of the newest backup of a guest (default threshold warn 30, crit 54) |
| `backup.size` | B | `vm/<id>`, `ct/<id>` | pve: size of the newest backup |
| `backup.shrink` | % | like `backup.age` | pve, pbs: how much smaller than usual the newest backup is, 0 = not (default threshold warn 50) |
| `backup.duration` | s | `vm/<id>`, `ct/<id>`, job name | pve, veeam: duration of the newest successful backup (display only) |
| `backup.longer` | % | like `backup.duration` | pve, veeam: how much longer than usual it took, 0 = not (no default threshold; from 200 the state is `info`) |
| `job.age` | h | job name, `<type>:<id>` | veeam, pbs: hours since the last run (display only) |
| `group.age` | h | `<store>:[ns: ]vm/<id>` | pbs: age of the newest snapshot of a VM/CT group (display only; PVE judges the guest) |
| `events.count` | "" | | agent Windows: events of an event rule in its window, exceptions dropped (no threshold – the rule decides) |
| `eventlog.errors` | "" | | removed in 0.16 (agents up to 0.15: System+Application Error/Critical in the last 24 h) |
| `guest.cpu` | % | `vm/<id>` / `ct/<id>`, VM / container name | pve (100 % = all assigned cores), Hyper-V, Docker (100 % = all host cores or the CPU limit) |
| `guest.mem` | % | ditto | pve |
| `guest.mem_used` | B | ditto | pve |
| `guest.disk` | % | `ct/<id>` | pve: fill level of the root disk of a running container (`disk`/`maxdisk` of `/cluster/resources`; no further mount points, 0 for VMs; default threshold warn 85, crit 95) |
| `snapshot.age` | d | ditto | pve: age of the oldest snapshot of the guest (default threshold warn 7, crit 30) |
| `guest.netin`, `guest.netout`, `guest.diskread`, `guest.diskwrite` | B/s | ditto | pve |
| `storage.usage` | % | `<node>/<storage>`, `ceph` | pve |
| `cpu.iowait` | % | `<node>` | pve (IO delay of `/nodes/<n>/status` `wait`) |
| `disk.temp` | °C | `<node>/<dev>`, `<serial>` (agent) | pve SMART, agent (smartctl, Windows storage API) |
| `disk.wearout` | % | ditto | pve (used life: 100 − PVE wearout, NVMe "Percentage Used") |
| `disk.spare` | % | ditto | pve NVMe available spare |
| `disk.reallocated`, `disk.pending`, `disk.uncorrectable`, `disk.crc_errors` | "" | ditto | pve ATA SMART raw values |
| `disk.media_errors` | "" | ditto | pve NVMe |
| `zfs.usage`, `zfs.frag` | % | `<node>/<pool>` | pve |
| `zfs.errors` | "" | ditto | pve (sum of vdev read/write/checksum errors) |
| `zfs.scrub_age` | d | ditto | pve (days since the last finished scrub; after a resilver or a canceled scrub since that, the last scrub is older) |
| `repl.age` | min | `<job>`, VM name | pve, Hyper-V (minutes since the last sync/replication) |
| `ad.repl_age` | h | partner DC | Active Directory: hours since the last successful inbound replication (default threshold warn 12, crit 24) |
| `mssql.data_size`, `mssql.log_size` | B | – | SQL Server database data / log files |
| `mssql.log_usage` | % | – | SQL Server log in use (DBCC SQLPERF(LOGSPACE)) |
| `mssql.log_backup_age` | h | – | SQL Server last log backup (default warn 24, crit 72) |
| `mssql.express_usage` | % | – | SQL Server Express data size of the 10 GB limit (default warn 80, crit 95) |
| `ad.time_offset` | s | – | Active Directory: clock offset to the PDC emulator (default threshold warn 60, crit 240) |
| `docker.restarts` | "" | container name | Docker: automatic restarts within the last hour (default threshold warn 1, crit 5) |
| `checkpoint.age` | d | VM name | Hyper-V: age of the oldest checkpoint (default threshold warn 7, crit 30) |
| `storage.used`, `storage.total` | B | ditto | pve |
| `ping.rtt` | ms | | netcheck |
| `ping.loss` | % | | netcheck |
| `http.time` | ms | | netcheck |
| `http.status` | "" | | netcheck |
| `cert.days` | d | (pve: `<node>`) | netcheck http(s)/tls, pve |
| `domain.days` | d | | netcheck domain (default threshold warn 30, crit 14, below) |
| `tcp.time`, `dns.time` | ms | | netcheck |
| `if.rx`, `if.tx` | B/s | ifName | snmp (ports that are up) |
| `if.errors` | 1/s | ifName | snmp (in+out errors, ports that are up) |
| `ups.battery` | % | (nut: `<ups>` when one device polls several UPS) | snmp, nut (`battery.charge`) |
| `ups.runtime` | min | ditto | snmp, nut (`battery.runtime`/60) |
| `ups.load` | % | ditto | snmp, nut |
| `ups.input`, `ups.output` | V | ditto | snmp, nut (`input.voltage`, `output.voltage`) |
| `ups.power` | W | ditto | nut (`ups.realpower`, else `ups.realpower.nominal` × load / 100) |
| `ups.battery_voltage` | V | ditto | nut (`battery.voltage`) |
| `temp` | °C | `System`, Synology diskID, `Batterie` (UPS), `USV` (nut `ups.temperature`; several UPS: `<ups>/USV`, `<ups>/Batterie`), UniFi `Sensor N`, Redfish sensor name | snmp, nut, redfish |
| `fan.rpm` | rpm | fan name (`Lüfter N`) | snmp (UniFi), redfish |
| `av.signature_age` | d | – | Microsoft Defender, Securepoint Antivirus: days since the signatures were updated (default threshold warn 3, crit 7) |
| `power.watts` | W | – | redfish (power consumption) |
| `gw.latency` | ms | gateway name | OPNsense gateway monitoring delay |
| `gw.loss` | % | gateway name | OPNsense gateway monitoring packet loss |
| `vpn.clients` | "" | OpenVPN instance | connected clients (Securepoint) |
| `license.days` | d | module | Sophos subscription / Securepoint license days left (default threshold below 30/7) |
| `conntrack.usage` | % | – | Securepoint connection tracking table in use (default threshold 80/95) |
| `conntrack.count` | "" | – | Securepoint tracked connections |
| `unifi.clients` | – | – | UniFi device clients |
| `unifi.latency` | ms | – | UniFi internet latency (health `www`) |
| `unifi.storage_usage` | % | – | UniFi Protect recording storage (no default threshold: full is normal) |
| `m365.sync_age` | h | – | m365 Entra Connect (default warn 3, crit 12) |
| `m365.cred_days` | d | – | m365 app secret/certificate (default below 30 warn, below 7 crit; kind `app` on "Ablaufdaten") |
| `m365.sub_days` | d | – | m365 trial or ending subscription (below 14 warn, below 3 crit; kind `license` on "Ablaufdaten") |
| `m365.lic_free` | – | – | m365 free licenses (no default threshold) |
| `poe.power`, `poe.budget` | W | | snmp `snmp:poe` (consumption, nominal power of the PSE) |
| `poe.usage` | % | | snmp `snmp:poe` (default threshold warn 85, crit 95) |
| `poe.port` | W | ifName | snmp (ports that deliver PoE; per-port value from the vendor table) |
| `printer.toner` | % | color/supply name | snmp |
| `printer.pages` | "" | | snmp |
| `custom` | from config | CustomOID.Name | snmp |

## Evaluation (core)

1. Collector returns `[]model.Check` with native State.
2. For each metric the matching threshold is chosen: device threshold with instance > device
   threshold by name > threshold profile of the device (`Device.ThresholdProfile`, settings
   `threshold_profiles`) with instance > profile by name > global (settings) with instance > global by name >
   thresholds of the central instance (`settings.central.thresholds`) > `model.DefaultThresholds()` (`Settings.SharedThresholds`, `findThreshold`).
   `Disabled` switches it off. `Below` inverts the comparison (value ≤ warn → warn).
   Proxmox health defaults: `cpu.iowait` 10/25 % (5×), `disk.temp` 60/70 °C (2×), `disk.wearout` 90/98 %,
   `disk.spare` below 20/10 %, `disk.pending` 1/10, `disk.reallocated`, `disk.uncorrectable`, `disk.media_errors`
   warn from 1, `zfs.usage` 80/90 %, `zfs.errors` warn from 1, `zfs.scrub_age` warn from 35 days.
   Hyper-V: `checkpoint.age` 7/30 days. Proxmox snapshots: `snapshot.age` 7/30 days. Proxmox containers: `guest.disk` 85/95 %. Backups: `backup.shrink` warn from 50 %. Docker: `docker.restarts` 1/5. Storage forecast: `forecast.days` below 30/7 days.
   Active Directory: `ad.repl_age` 12/24 h, `ad.time_offset` 60/240 s. Virus scanners: `av.signature_age` 3/7 days.
   Values that stop arriving (`Check.unreadable`, `core/losses.go`): for 2 h the check keeps the last metrics it
   lacks, then it warns ("Werte seit … nicht mehr lesbar", `CheckStatus.lost_since`) until they are back; one that was
   critical stays critical. A check that never had them stays as the collector reports it. The agent reports a file system
   that is still mounted but cannot be read any more this way (`disk:<mount>`, only if it was read since the agent started).
   A missing value is not a good one (`valuesGone`): when a check that is not ok comes without values (timeout, no data),
   its own state shows, and the verdict of the threshold waits for the next value instead of going back to ok.
   Partial polls (`model.Partial`): a collector that reached the device but could not read some areas returns the
   checks it has together with a `*model.Partial` naming the key prefixes of the failed areas (`Add(err, prefix…)`,
   nil-safe `Err()`; prefix `""` = everything missing). The device counts as reachable; previous checks under these
   prefixes stay as unknown with the reason, keep their alerts and are neither vanished nor dropped from the
   inventory. The check `partial` ("Abfrage", group Status) shows it and warns from the 3rd incomplete poll in a row –
   not for areas added with `AddKnown`, whose cause has a check of its own (Proxmox node offline).
   A collection that ran into the deadline of the poll is never taken as complete (`expired` in `core/scheduler.go`).
   A polled device without a poll for max(10×interval, 15 min) becomes critical (`checkUnpolled`: no free poll slot).
3. Threshold state needs `Count` consecutive bad values (`CheckStatus.Pending`), going back to ok
   is immediate. Changed thresholds (device, profile, all devices, Zentrale) apply at once: `rejudge` (`core/rejudge.go`)
   evaluates the last values of the checks they concern again and syncs the alerts. The value counts once towards `Count`;
   checks without current values and disabled devices wait for the next result. Native states (service stopped …) are immediate.
4. States of a check, from good to bad: `ok`, `info`, `unknown`, `warn`, `crit`. `info` = fine, but worth knowing: updates
   to install (`updates`, `pve:updates:<node>` with `updates.pending` > 0; set in `evaluate` for all agent versions; security
   updates warn by the threshold of `updates.security`). It raises no alert and no message and counts as ok for the device, the
   totals, the status page and the reports; devices are never `info`. An alert that goes back to it ends ("Nur noch Info: …").
   Effective check state = worst(native, thresholds). `CheckStatus.Reason` e.g.
   `"Festplatte / 91 % ≥ 85 %"`. Device state = worst of all checks that are not unknown (unknown only when every check is unknown, e.g. no data yet; a single check without permission must not colour the device) (`reach` crit when unreachable:
   poll error twice in a row; agent: no report for max(3×interval, 180 s)).
   Separate checks (`model.SeparateCheck`: `updates`, `pve:updates:<node>`, `ev:<rule>`, `eventlog` of agents
   before 0.16, and the backup checks `pve:backup`, `pve:bak:<vmid>`, `veeam:*`, `pbs:*` – `model.BackupCheck`) have their
   own pages (Updates, Systemprotokolle, Sicherungen; alerts and mail links lead to the check page, updates and
   system log rules to their own page): they raise alerts and notifications like every check, but are left out
   of the inventory and the availability report, and also of the device state and message, the check counts (device
   list, overview, summary, the problem text of a parent with attached agents), the device page and its charts;
   their check pages stay (linked from the own pages and alerts). Exceptions (`model.OwnCheck`): updates
   (`model.UpdateCheck`) are a service of the device like any other – they colour it, count and show on its device
   page and charts, but never on a status page (`customerState`: nothing to publish);
   the backup checks of a backup server (Veeam, PBS) are all it has – they colour it, count and show on its
   device page and charts (the inventory and the availability report still leave them out).
5. Alerts: when an effective check state becomes warn/crit (and the device is enabled, not
   `NoAlerts`, not in maintenance) an alert opens (store) and a notification is sent
   (`notify.Send`, severity warning/critical). Escalation warn→crit updates the alert and notifies
   again. Back to ok: alert closed + "Wieder OK" (severity info). Checks that disappear (guest
   deleted) close their alerts silently. Maintenance only holds back new alerts, escalations and notifications:
   open alerts stay open with their acknowledgement (one fixed meanwhile closes with a "Wieder OK" event but no
   notification) and are left out of the overview and summary until it ends; a disabled device or `NoAlerts`
   closes them. Optional re-notify every N hours (settings). Events
   (store events table) are written for every alert open/close and for system things. With
   notification rules (see "Notification rules") the rules decide who gets alert notifications;
   system messages always go to all enabled channels.
   When the database cannot be written, alerts live in memory (ID 0), notify all the same and are stored as soon as it
   works again; after 60 s "Datenbank nicht beschreibbar" is sent (`core/storehealth.go`). `checkSilence` notices a
   clock that was set back and forgets the times that now lie in the future. At most 30 notifications per device in
   10 minutes, critical ones counted separately.
6. Samples are written to the store for every metric at report/poll time.
7. Check rules (`Device.Rules`, `model.CheckRule{match, mode}`, see `model.Device.CheckMode`): `match` is a
   check key or a pattern where `*` matches any text (`snmp:if:*`, `pve:vm:*`, `disk:/boot*`); an exact rule
   wins over patterns, among patterns the longest. `reach` is always `alert`. Modes:
   - `alert` (default): as above.
   - `quiet`: collected, metrics stored, evaluated as usual (thresholds, hysteresis/`Pending`), then a warn/crit
     result is shown as `State` ok with `CheckStatus.Mode` "quiet", `Muted` = the warn/crit state and `Reason`
     kept. Unknown stays unknown (ignored for the device state like every unknown check). Never alerts; it
     counts as its State (ok) in device state, check counts and summary. The threshold state survives a
     restart through `Muted`.
   - `off`: the check is dropped with its metrics before anything is stored (polls, net checks, agent
     reports incl. buffered ones, demo back-fill) and listed in `DeviceStatus.Hidden` `{key, name, group}`
     (sorted by group, name; agents: report checks from the last report, network checks from the last poll).
   `SaveDevice` re-applies the rules to the current status at once (quiet/alert from the stored verdict, off
   checks move to Hidden, Hidden entries no longer off are dropped and come back with the next poll/report)
   and syncs the alerts: an open alert of a check that became quiet or off closes silently (event
   "Alarm beendet" – "Der Check wird nicht mehr alarmiert (nur anzeigen)." / "Der Check wurde
   ausgeblendet."); quiet → alert opens it again at once when the check is still bad.
   Validation (`rules.N.match` / `rules.N.mode`): match required, ≤ 200 characters, no duplicates, no rule that
   only matches `reach`; mode `alert` (default when empty), `quiet` or `off`; at most 200 rules.
8. Discovery (`core/discovery.go`): the first successful collection (poll of proxmox/snmp/nut, fresh agent
   report) records every check key it reports (before rules switch any off; not `reach`, `discovery`, `net:*`,
   Hyper-V VMs and no separate check (`model.SeparateCheck`: updates, system log rules and backups are not on the
   device page, so a new one could not be accepted there; backups also come and go and must alert at once;
   inventory entries stored by older versions are dropped))
   in `DeviceStatus.Inventory` (`{key, name, group, first, last, new, missing}`, persisted with the status, left
   out of API responses). Keys reported later are new (`new: true`) unless they are Proxmox replication jobs (`acceptedAtOnce`), a rule matches them, the device has
   `auto_accept`, or the selection changed just before (host, proxmox/snmp/nut config, the agent's service
   lists, the central service lists in `settings.agent`): then the next collection is the new baseline – its
   unseen keys are accepted and the keys it misses are dropped (deselected, not vanished; removable media stay, see 9). A new check runs in mode `new`
   (like quiet: stored and shown, `muted` holds warn/crit, never alerts) until a rule matches it or it is
   accepted. A key missing from 2 successful collections in a row is vanished (`DeviceStatus.Vanished`
   `{key, name, group, last}`) until it comes back or is removed; a new key that vanishes before a decision is
   forgotten. `Core.Discovery(id, accept, remove)` accepts new keys and removes vanished ones (they count as
   new when they return), re-applies the modes and re-evaluates the `discovery` check at once. A new server
   version (setting `version`) and a new agent version make the next collection the baseline as well (an update
   brings new checks, it does not discover them) (events "Neue
   Dienste übernommen" / "Verschwundene Dienste entfernt"). Inventory ≤ 5000 keys per device.
9. Removable media (`model.Device.AbsentMode`, `withAbsent` in `core/discovery.go`): a collector marks a check of a
   removable medium `removable` (agent: USB disks, PBS: removable datastores); the inventory keeps the flag
   (`InventoryItem.removable`). `Device.Removable` (`[{match, absent}]`, match like a check rule, absent `ok` or
   `warn`, default `ok`; validation `removable.N.match` / `removable.N.absent`, ≤ 200) marks further checks as removable
   or sets what the absence means; a detected one without a rule counts as `ok`. While the medium is not
   attached the check is `absent`: the core adds a check for every removable inventory key missing from
   the current collection (name and group from the inventory, message "Nicht angesteckt – zuletzt gesehen …", no
   metrics, no forecast) and gives every absent check (also the PBS ones) the state ok, or warn for `warn` (an
   alert that ends when the medium is back). Removable keys never count as vanished (discovery check, vanished
   list), are kept by a new baseline (an update while the disk is away must not make it new again) and stay new until
   decided; `Discovery` removes one that is not attached (button "Entfernen" on the check page); `SaveDevice` re-indexes the inventory and re-states absent checks at once.
   Unusual backups (`internal/usual`, no history of its own: the collectors hand over the earlier ones). Size: the newest
   backup against the median of up to 14 before it on the same storage and of the same guest kind (at least 2 kept; 0 unless
   100 MiB and three times the median deviation smaller), so a lasting change stays unusual until most of them have the new
   size. For VMs a PBS reports the size of the disks: only a missing disk shows. Duration: the newest successful run against
   the median of the runs in the task logs or sessions of 35 days (at least 5; 0 unless 30 min longer and 1.5 times the
   longest: weekly full backups, or a VM read again after a restart); only judged once all task logs were read.
10. Limits against a misbehaving agent or device (the agent token, a device answer and the network are not
   trusted):
   - `model.LimitChecks` (`model/limits.go`) caps every report and every collection (`applyPoll`): checks, facts,
     metrics, texts, `events` (50, newest), `runs` (50, newest), `items` (`MaxRunItems`), `jobs` (500).
   - Agent reports: keys the server sets (`reach`, `net:*`, `discovery`) are dropped; facts lose control
     characters. A report is evaluated (alerts, notifications) at most every 5 s per device (`minEvalGap`) and only
     when not older than the last one; metrics of buffered reports older than `max(retention_raw_days, 2)` days are
     dropped. `markDirty` clamps the rollup mark to the raw retention, so an old timestamp cannot force a rollup
     of years.
   - A new agent version makes the next collection the baseline only when it is the server's agent version, once
     per version, and accepts at most 200 new keys (`acceptMax`).
   - Store: at most 10 000 series per device (`store.MaxSeriesPerDevice`); further new series are dropped (logged
     once per device).
   - Alerts: one sync opens at most 50 alerts per device; at most 30 notifications per device in 10 minutes, the
     rest is summed up in one "<Gerät>: viele Meldungen auf einmal" per window (`notifyOverflow`).
   - SNMP walks stop after 50 000 PDUs or 16 MiB (`snmp.ErrWalkTooLarge`).
   - Collectors with credentials follow redirects only to the same scheme, host and port (`httpx.SameOrigin`).
     Clients that post secrets or data (agent registration and reports, central push, webhooks) follow only 307 and 308,
     at most 3, to the same scheme, host and port or from http to https on the same host name (`httpx.KeepsPost`,
     `httpx.PostOnly`); the error names scheme and host of the target. The network scan follows them only on the
     scanned host. A panic in a collector or network check fails that poll
     (`recoverPoll`, logged with the stack) instead of ending the server; goroutines a collector or the network scan
     starts use `httpx.Recover` and lose only their part.
   - The SQLite file (and its `-wal`/`-shm`) is created or tightened to 0600.

## Attached agents and devices (one device, several sources)

`model.Device.ParentID`/`Node` (`internal/core/attach.go`): an agent device – or another device monitoring the same
thing another way (the SNMP view of a UniFi console, a controller by Redfish and SNMP) – can be attached to a
non-agent device. Microsoft 365 takes no part (`parentable`, `attachable`); a backup server (Veeam, PBS) takes
attached devices (the agent of its host) but is not attached itself. One level only: a parent
must not be attached, a child must not have children, nothing attaches to itself. The child's data complements the
parent's; for a Proxmox cluster an agent belongs to a node (`Node` = PVE node name; other children get a node only
when given). `POST /api/devices/{id}/attach {agent_id, node}` takes any device id in `agent_id`; events "Agent/Gerät
angehängt/gelöst". `GET /api/devices/{id}` has `parent` for every attached device and `suggest` for every
unattached one.

- The attached agent keeps its own id, checks, metrics, thresholds, rules and alerts, but has no page of its own:
  `/devices/<childId>` leads to the parent (`moved`; `#settings` to `/devices/<parentId>#settings=<childId>`), whose page
  shows both as one device. The settings tab has a switch between the parent and its attached devices (`settingsTab`),
  with edit, detach and delete of the attached one; notes about a disabled, waiting or silenced attached device stand in
  the parent's head. The name has the badge of the sources (`srcText`, e.g. "API + Agent") and the sub line names each
  attached device ("Agent srv-pve02 0.41.2", for administrators a link to its settings); the overview lists the attached checks among the parent's own (`fullView`; same
  sections, groups, counts, filter, bulk bar, ✓ and mode buttons). They carry `dev` = the child's id: links go to
  the child's check pages, rules are saved on the child (`saveRules` with a Map device → fn, `groupKeys` per
  device, selection uids `"@<child id>|<key>"`), new and vanished checks go to the child's discovery. In a
  cluster the child's checks are named after the node ("pve1 · CPU"); the reachability checks get the source
  ("Erreichbarkeit (API)", "Erreichbarkeit (Agent)"). A child's check page leads back to the parent ("über Agent
  <name>"). Disabled children are left out. `ParentID`/`Node` change only through attach/detach and
  agent registration; `SaveDevice` keeps the stored values (a changed `parent_id` pointing to the device itself or
  to an agent is a field error).
- Lists: `/api/overview` and `/api/devices` show only top-level devices; `DeviceRow.attached` counts the attached
  agents, `attached_types` lists their types (badge "API + Agent"). A parent's `state`, `message`, `since`,
  `last_poll` and check counts include its attached agents (worst state; message prefixed with the node/agent
  name, e.g. `"pve1: Festplatte /: …"`, unless that is the parent's name (`labelIn`, short host names); several problems:
  `"N Probleme: a; b; …"`). Overview counts and the external Summary count each top-level device once. Disabled
  agents and agents in maintenance do not colour the parent. `/api/agents` lists all agent devices (attached ones
  with `parent_name`). `GET /api/devices/{id}` `status` stays the device's own.
- Alerts, events and notifications of an attached agent use the device name `"<parent> / <node or agent name>"`,
  just `"<parent>"` when the node or agent is named like the parent (`labelIn`: a single host and its agent).
  `GET /api/devices/{id}` and `GET /api/alerts?device=<parent>` include the alerts of the attached devices
  (`AlertQuery.DeviceIDs`).
- Proxmox: `pve:node:<node>` of the parent gets the fact "Agent" = `"<agent name> · <state word> · v<version>"`
  when an attached agent has that node.
- Deleting a parent detaches its agents (they become standalone again; the event says so); deleting an attached
  agent just deletes it.
- Suggestions (unattached agent): parents whose Proxmox node name/IP, host or IPs match the agent hostname
  (case-insensitive short name) or IPs. An unattached SNMP or net device without children: attachable devices of
  another type (not agent, SNMP, net) with the same host that are not attached themselves.
- Registration with `AgentRegister.DeviceID` (from `pk95agent install --device ID [--node NODE]`): the device must
  exist and must not be an agent, a node must be a known node of a Proxmox parent (else German error, HTTP 400).
  The new or re-registered (same AgentID) agent device gets ParentID/Node; Node defaults for Proxmox parents to the
  PVE node whose name equals the short hostname. Re-registering without DeviceID keeps the attachment.

## Notification delay

`general.notify_delay_min` (0 … 1440, 0 = at once; page "Schwellwerte"): a new alert is opened, shown and logged at
once but `held` (`model.Alert.Held`, column `alerts.held`): `syncAlerts` sends neither the alert nor its escalation,
and when it ends while held no "Wieder OK". `releaseHeld` (every tick, before `renotify`) releases a held alert once
it is `notify_delay_min` old and notifies it like a new one with its current state (with or without notification
rules; quiet times and escalation of the rules count from then on, escalation after N minutes from the start); one
acknowledged meanwhile is released without a notification, during a maintenance it waits. `renotify` and
`notifyTick` skip held alerts. The flag survives a restart (store).

## Dependencies (`core/depend.go`)

`Device.DependsOn` is the device another one is reached through (switch, firewall, host), its upstream; not `ParentID`,
which joins several sources of one device. An attached device without a value uses the one of its parent.

- Only alerts about the connection (`reach`, `net:*`) are affected. While the upstream is down or its state is open, they
  open `held` (as with the notification delay): shown, stored, not notified, no "Wieder OK" when they end meanwhile.
- Down (`isDown`) = `reach` crit; without `reach` every `net:` check crit. The upstream counts as up only when it was
  reached after the alert began (`seenUp`; for agents a report). Until then it is polled at once, and the alert waits at
  most 240 s, for an agent as upstream its own silence limit + 60 s (at most 15 min). No news = notified.
- After the upstream came back (`devState.downEnd`, memory only) the devices behind it have `max(3 × interval, 300 s)`;
  those still away are notified, with a note that says so.
- An upstream that would not alert itself is passed over, to the next one further up: disabled, "Keine Alarme", only quiet
  network checks, deleted. One in maintenance still holds the alerts back (a planned outage). A loop counts as no
  dependency; saving one is refused (422 on `depends_on`).
- An alert already notified stays as it is. An acknowledged one is not notified. Notification rules for the folder of a
  device do not hear of an outage whose cause is in another folder.
- `causeOf` = the farthest upstream that is down without a gap. Its name replaces the message of the device in lists, the
  overview (`offline[].cause`, causes first), the device page and open alerts ("Nicht erreichbar wegen „X“"). The alert of
  the cause has the fact "Dahinter". Reports and status pages count the outage as before.
- Deleting a device clears the dependency on it.

## Network map (`core/netmap.go`)

`GET /api/map` returns the devices as a tree that starts at the internet. It only displays; alerts follow `DependsOn` alone.

- The lines are the dependencies: `up` = the device it depends on, `""` = directly at the internet. `unplaced`: devices without
  any line that are neither a router nor in the internet; attached devices are part of their parent.
- `internet`: in the internet itself, drawn above it. `depends_on` stays the stored dependency, but is no line. Worked out for
  Microsoft 365 and for network checks with only public addresses (names by their ending, no lookup). With a device behind it
  that is not in the internet itself, it stays on the way instead.
- `NetworkMap.internet` (or null): the device that is the internet itself (place `line`), neither in `nodes` nor `unplaced`. Worked
  out for network checks that only reach `lineHosts` (public DNS servers, test pages of the operating systems, e.g. of the
  template "Internet"). There is one: the chosen one first, then an enabled one; the others are in the internet. What depends on
  it hangs directly at the internet (`up` = `""`, not `loose`), its own dependency is no line.
- `router`: OPNsense, SNMP with the profile Sophos or Securepoint, a UniFi console with an internet connection. `loose` (dashed):
  a start of the tree that is no router although there is one.
- `core.MapLayout` (own key `network_map`, not part of `settings`): `places` {device id: `internet`|`router`|`line`|`network`} overrides
  what is worked out, `order` = device ids. Only the order among devices with the same line up counts; those not listed follow,
  the ones with something behind them first, then by folder and name. `ordered` = there is an own order or side.
  `sides` {device id: `right`|`below`}: where everything behind a device is drawn, its VMs too;
  without one it is the way the map runs.
- Setting `location` `{device, guest?}`: where the monitoring runs, `guest` = check key of its VM or container there. An
  attached device becomes its parent. 422 on `location.device` / `location.guest`; checked only when changed. The device or
  guest gets `monitor`, the lines do not depend on it.
- `guests` are the VMs and containers from the checks of a node. A device with the host name of one of them is that VM (`guest`),
  which is then not listed twice; with several of that name the one on the host it depends on. `MapLayout.guests` {device id:
  check key | `none`} (`guest_set`) overrides the name. With nothing behind it and not in the internet, the device is
  drawn in the group of the host itself (`guest_of`, `guest_check` = the VM there), whatever it depends on; a router only when
  it depends on that host. Otherwise it stays a box where its lines put it: next to the group of its host, or elsewhere
  (`guest_ref`), e.g. a firewall that the host itself is behind. Then the group has a dashed entry that refers to it, and both
  light up together. `guest_at` = the host in every case. A device in the internet is only matched with the host it depends
  on. For an unplaced device `on` proposes the host. `guests_off` are the VMs whose check is switched off: not drawn, but a device can be one of them.
- `hosts` are the nodes of a cluster (two or more `pve:node:*` checks, or nodes that a VM is on; without `key` when the check of
  the node is switched off), `node` of a guest the one it is on now (fact "Knoten"; `HiddenCheck.node` for one switched off).
  The open group has a column for every node; a VM changes the column with the next poll after it moved. Its key has no node,
  so checks, history and alerts stay. A single server has neither.
- Drawn states differ from the real ones in one point (`calm`): an acknowledged warn/crit is `ok`, one of a test system
  (`Device.Critical` = false) `info`; `was` and `why` (`acked`|`test`) keep the reason. What holds for a VM holds for the
  device in it.
- UI `/map` "Netzwerkkarte": `netMapLayout` draws from top to bottom (`flow: down`) or from left to right (`right`). The VMs of
  a host are one group (`t.p`), those that are devices of their own too (`dev`, opens the device). Where everything behind a device is on the side the map runs to, it is the next level, otherwise
  one stack next to or below the device. The switch "VMs" saves the side of every device with VMs (`sides`), dragging that of
  one; for viewers and operators it only changes the picture until they leave the page. The page always draws `NM_PAGE`:
  everything on a level side by side, in an area that scrolls both ways. Zoom 20–200 % (buttons, wheel with Ctrl/⌘ around the
  pointer, "Einpassen" = the whole map); the mouse on a free place moves the picture. Below 620 px an indented list. The
  browser keeps the view (`pk95mon-map-view`: `flow`, `zoom`, `open`, `flip` = devices whose group is the other way than
  `open`). A folded group keeps its number, its worst state and the VM with the monitoring. `netMapDrag`: of all orders the
  one is shown whose picture has the device closest to the pointer; with a finger only the handle moves, the arrow keys work
  on it. Dragged to the other side of the device they hang on, a device or the VMs take everything behind it along (`side`;
  also a button on the device). Administrators change dependency and place (`dependDialog`) and the location there.
- "Verbinden" (`netMapWire`, administrators) sets `depends_on` on the map: a line drawn with the mouse, or two clicks, from a device
  (`data-nm-id`, `""` = internet) to the one before it, also from "Noch ohne Platz". Meanwhile a click opens no device and
  dragging changes no order. The place follows what was drawn: to the internet → `router` (a network check or Microsoft 365: `internet`) unless it is
  there by itself, from the internet to a device → `network`. Loops are refused by the server (`checkDepends`).
- The state of a node is the field on its left (`.nm-ic`, `--st`), warn and crit tint the whole box, also that of a VM and of a
  folded group.
- Symbol: `icon_set` / `icon_auto`, see "Symbols of devices".
- Tile `map` of a dashboard (`drawMapTile`): `netMapBest` takes of `NM_FITS` (blocks of several rows,
  narrower boxes, whole branches indented) or `NM_FITS_RIGHT` the picture that gets largest in the tile and scales it, also on
  a TV; read-only, a list below 420 px. "Auf ein Dashboard" on the page adds one with the current view.

## Symbols of devices (`core/icon.go`)

`Device.icon` is the symbol users chose, `""` = worked out: a router on the map (`mapPlace`, `places`) gets the firewall, SNMP
devices go by their profile (the detected one with `auto`), all others by their type. An attached device without its own shows
that of its parent. The server decides, so every view agrees: `icon` in `DeviceRow` and `DashCheck`, `icon_set`/`icon_auto` in
`MapNode`, `icon`/`icon_auto` next to `device` in `GET /api/devices/{id}`. The keys are `deviceIcons`; `SYMBOLS` in `web/checks.js`
has the name and the drawing of each (a test compares them). Only a picture: no poll, no event, no effect on alerts.

## Heartbeat (`core/heartbeat.go`)

Setting `heartbeat` `{enabled, url, interval}` (1–60 min, default 1): a GET to an outside service, which raises the alarm when
the calls stop. Sent only while the scheduler runs (last round ≤ 5 min ago) and a test write to the database works.
Through `netguard`; a failed call is repeated after a minute, the second in a row is an event, the recovery too. The URL is
a secret of its own (token in the path): events and logs name only scheme and host. Off in the public demo. Redirects are
followed only on the same server or from http to https there (3 at most): the address carries a token.

## Delivery (`internal/notify`)

`Send` serves the enabled channels in parallel, each with its own time limit (mail 3 min, webhook 20 s, Telegram 2 min;
the context of the caller also ends them) and joins their errors as `ChannelError` in the order mail, webhook, Telegram.
An error means "not delivered", except `*Rejected{To, Err}`: the mail went out, but the server refused these recipients
(all refused = a plain error). What goes wrong after the server took the mail (QUIT) is no error, a Telegram picture that
fails after the text arrived is only logged. `Message-ID` is a hash of the message and its recipients: the same message sent
again keeps it. Subjects are RFC 2047 encoded words of at most 75 characters. `ValidAddress` checks a plain address.

Outbox (`core/outbox.go`, store kind `outbox`): every message is stored before the first attempt and removed when all
its channels delivered it. Channels that failed are tried again after 1, 5, 15 and then every 60 minutes, for 24 h
("Benachrichtigung aufgegeben"), also after a restart, with a note that the message is late; at most 500 wait. Messages
about the same alert go out one after another; one that waits is dropped when the alert ended or a newer message about it
goes to the same channels and recipients. A `*Rejected` mail is not repeated. No channel secrets are stored.

## Notification rules

Store kind `notifyrule` (`core/notifyrules.go`). Without any rule every alert notification goes to all enabled
channels, filtered by `notify.min_severity`, repeated every `general.renotify_hours` – as before. As soon as one
rule exists, only the enabled rules decide (alerts no rule matches are not sent; `renotify_hours` is unused):

- `NotifyRule {id, name, enabled, devices, folders (with subfolders; both empty = all devices; attached agents
  through their parent), kinds (reach | checks | updates | events | backups; empty = all), min_severity warn|crit, mail,
  mail_to (comma list; empty = notify.mail_to), telegram, hook, repeat_minutes (0 = never), escalate_minutes
  (0 = none), escalate_mail_to, escalate_telegram, escalate_hook, quiet_start, quiet_end ("22:00"; empty = no
  quiet time; over midnight allowed), quiet_days (weekday the quiet time starts, 0 = Sunday; empty = every day),
  quiet_critical, digest, created, updated}`. Channels are only used when switched on in the notify settings
  (mail server or Microsoft 365, Telegram chat, webhook stay global).
- Mails go out over SMTP or Microsoft Graph (`notify.Settings.mail_via` smtp | graph; `notify.Sender.Graph` → `core.sendGraph` → `internal/graph`, taken from PK95 DMS). `graph_sign_in`:
  `app` (client credentials, `Mail.Send` as application permission, sender = `mail_from`) or `person` (device code, `/me`; the long token changes with each use and is kept in the
  setting `graph.token` with the app it belongs to). `core.GraphSetup` lets an administrator sign in once with Microsoft's own app (device code, no refresh token) and makes the app, its
  right and a secret for two years; half an app is removed again. `graph_account`, `graph_object`, `graph_expires`, `graph_limited` are only set by the server (`keepGraph`). A mail is sent as
  JSON (HTML, inline pictures, files; at most about 4 MB) and does not stay in the sent items. The end of the secret: event with notification 30 and 7 days before (`graphKeyTick`),
  `mail_key_ends` of `/api/overview`.
- Each alert notification (open, worse, "Wieder OK") goes once to the union of the matching rules' targets
  (`target` dedups mail addresses). "Wieder OK" only to rules that sent the alert, also to its escalation targets. Per
  alert and rule the progress (`model.RuleProgress`: sent, held, held_ok, escalated, first, last) is stored with the
  alert (`alerts.progress`), so a restart neither repeats messages nor forgets what a quiet time holds; alerts older
  than a rule count as notified (and as escalated when already overdue).
- `notifyTick` (every 30 s): reminders ("Weiterhin …", every repeat_minutes, while not acknowledged) and
  escalation ("Eskalation: <Gerät> – <Check> seit … nicht quittiert", once, escalate_minutes after the rule's first
  notification, to the escalation targets) – not while the device is muted.
- Quiet time: notifications of the rule are held (critical ones too unless quiet_critical); reminders and
  escalations wait. With `digest` the end of each quiet time sends one summary to the rule's targets (settings key
  `notify_digests` remembers the last one; caught up for 6 h after a server restart): every alert of the rule
  that started in the quiet time, got worse in it or ended in it after it had been notified, with its reason (the alert message) and its state – "Behoben um 01:00 Uhr" (duration) or "Noch offen" (quittiert
  von …) – as `notify.Details.Rows`; title "Ruhezeit 22:00–07:00 Uhr: 3 Alarme, 1 noch offen". No alerts = no
  message. Alerts still `held` by the notification delay (ended within it, or within it at the end) are left out.
  Without digest, held alerts are sent as "Weiterhin …" and held "Wieder OK" as such when the quiet time ends.
- Charts (`internal/core/charts.go`, drawn as PNG by `internal/chart`): mails and Telegram (`telegram_files`) show
  the course of the metrics that broke their threshold – alert, reminder, escalation and "Wieder OK" (at most 3), the
  summary one per metric over the quiet time (at most 8, open and critical first) – with the limits and the alert
  periods marked. The latest value has a dot in the colour of its state and its label beside the chart, with "wieder OK"
  once the alert is over (`chart.Mark`). `alerts.metrics` keeps those metrics with the limits of that time. Period: 6 h, fill levels and wear
  7 days, a storage forecast 30 days of its fill level; longer for an older alert. An alert without a threshold shows
  traffic or response time when the check has them. No chart for ages, remaining days and update counts. They are
  drawn while sending (`notify.Message.Pictures`); an error only costs the picture, never the notification.
- Events "Benachrichtigungsregel angelegt/geändert/gelöscht", "Zusammenfassung der Ruhezeit gesendet".

## System logs (Windows event log, Linux journal)

Agents report system log events only through rules, never a raw error count – no log is ever free of errors.
A rule has an `os` ("" = windows, or linux); an agent gets the rules of its OS. `eventrules.Defaults()` are the
built-in rules (ID, name, filter, alarm) – Windows:

| ID | Name | Filter | Alarm |
|---|---|---|---|
| `disk` | Festplattenfehler | System; disk, Ntfs, volmgr, stornvme, storahci, iaStor*, megasas …; IDs 7, 11, 15, 51, 52, 55, 98, 153; levels 1–3 | 1 in 24 h: crit |
| `bugcheck` | Bluescreen | System; WER-SystemErrorReporting 1001 | 1 in 24 h: crit |
| `unexpected_shutdown` | Unerwartetes Herunterfahren | System; Kernel-Power 41, EventLog 6008 | 1 in 24 h: warn |
| `hardware` | Hardwarefehler (WHEA) | System; WHEA-Logger, levels 1–2 | 1 in 24 h: crit |
| `backup` | Windows-Server-Sicherung | Microsoft-Windows-Backup, levels 1–2 | 1 in 24 h: crit |
| `veeam` | Veeam-Sicherung | Veeam Backup, Veeam Agent; ID 190, level 2 | 1 in 24 h: crit |
| `service_crash` | Dienst abgestürzt | System; Service Control Manager 7031, 7034 | 1 in 24 h: warn |
| `failed_logons` | Fehlgeschlagene Anmeldungen | Security; 4625 | 20 in 1 h: warn |
| `lockout` | Konto gesperrt | Security; 4740 | 1 in 24 h: warn |
| `dfsr` | DFS-Replikation | DFS Replication; DFSR 2104, 2213, 4012 | 1 in 24 h: crit |
| `system_errors`, `app_errors` | Alle Fehler (System / Anwendung) | levels 1–2 – **off by default** | 1 in 24 h: warn |

Linux (systemd journal; logs `journal` = all messages or `kernel` = kernel messages only; sources = syslog
identifier or systemd unit, the unit also without `.service`; levels = syslog priority 0 Notfall … 7 Debug; kernel
messages are picked by text since their priority is unreliable). `SYSLOG_IDENTIFIER` and `UNIT` are chosen by the
sender, so `parseJournal` believes them only from the kernel and root (`_UID` 0); another process keeps its
identifier only when it names the process itself (`_COMM`, also as the last part of `postfix/smtpd`), else its
source is `_COMM`. The command name can be chosen too (a renamed binary), so the sources of the built-in rules
(`eventrules.RootSource`: smartd, systemd, sshd, sshd-session – all run as root) count only from root: the query adds
`_UID=0`, and another user's process gets the source "smartd (UID 1000)". A local user cannot raise SMART, crash or
SSH alerts; crashes of `systemd --user` units do not count either. journalctl prints only the
read fields (`--output-fields`), its output is capped at 32 MiB (other commands at 16 MiB):

| ID | Name | Filter | Alarm |
|---|---|---|---|
| `oom` | Speicher erschöpft (OOM-Killer) | kernel; "Out of memory" or "oom-kill:" | 1 in 24 h: warn |
| `io_error` | Festplatten-E/A-Fehler | kernel; "I/O error", "critical medium error", "exception Emask" | 1 in 24 h: crit |
| `fs_error` | Dateisystemfehler | kernel; EXT4-fs error, read-only remount, BTRFS error/critical, xfs_force_shutdown … | 1 in 24 h: crit |
| `mce` | Hardwarefehler (MCE/EDAC) | kernel; "[Hardware Error]", "Machine check events logged", "EDAC MC" | 1 in 24 h: warn |
| `thermal` | Überhitzung | kernel; "temperature above threshold", "critical temperature reached" | 1 in 24 h: warn |
| `smart` | SMART-Warnung (smartd) | smartd, priority 0–2 | 1 in 24 h: crit |
| `segfault` | Programmabsturz | kernel; "segfault at", "general protection fault" | 1 in 24 h: warn |
| `unit_crash` | Dienst abgestürzt | systemd; "code=dumped", result core-dump or signal | 1 in 24 h: warn |
| `ssh_failed` | Fehlgeschlagene SSH-Anmeldungen | sshd, sshd-session; "Failed password", "Failed publickey", "maximum authentication attempts" | 20 in 1 h: warn |
| `netfs` | Netzlaufwerk nicht erreichbar | kernel; NFS "not responding", CIFS send errors | 1 in 24 h: warn |
| `journal_errors` | Alle Fehler (Journal) | priority 0–3 – **off by default** | 1 in 24 h: warn |

- EventRule `{id, name, enabled, os, logs, sources (glob, case-insensitive), ids (Windows, ≤ 20), levels (Windows
  0 Überwachung … 5, Linux 0–7), text (message contains; "|" separates alternatives), count (1–500), hours (1–720), severity warn|crit, hint}`; an event counts when it
  matches every filled filter and lies in the window. EventIgnore `{id, source, ids, text, note, created}` drops
  matching events (every filled field must match) before any rule counts them.
- Central: `settings.agent.event_rules` stores changed built-in rules (same ID) and own rules (random ID);
  `eventrules.Merge` puts them over the defaults, so new built-in rules of later versions appear by themselves.
  `settings.agent.event_ignore` applies to all agents (≤ 200). The OS of a built-in rule is fixed; a device's own
  rules get the OS of the device.
- Per agent (`AgentConfig`): `event_off` (central rule IDs switched off), `event_rules` (own rules, ≤ 50; an own
  rule with a central ID replaces it), `event_ignore` (≤ 200). A device PUT with `null` for one of them keeps it.
  Effective rules = enabled central ones not switched off + enabled own ones (`eventrules.Effective`).
- Check `ev:<id>`: state = severity when count ≥ Count, else ok ("3 Ereignisse in der letzten Stunde (Alarm ab
  20)"); "Mindestens …" when a log returned max events; unknown "Zu viele andere Einträge …" when it returned max
  events but fewer hits than Count survive (older matching events may have been pushed out of the newest-first
  window); unknown when the log could not be read, and "Das Protokoll wird
  gerade gelesen" (unknown) until the first query of an agent finished – a missing check would end its open alert,
  which would open (and notify) again with the next result. Events log
  "Ereignisregel gespeichert/gelöscht/zurückgesetzt", "Ausnahme angelegt".

## Collectors: what cannot be read

What a partial poll means for the checks: see "Evaluation (core)". The collectors follow these rules:

- A failure is a timeout, a broken connection, 5xx, 429 or an answer without the expected data. Lasting states are none:
  403 (the user lacks a right: hint, fact or `…:perm` check), 404/501 (feature or version does not have it; Redfish also
  405; Proxmox VE also 500 "not installed/initialized"). Reported as failures they would warn for ever.
- Every failed area is named with the key prefixes of its checks, also those only missing as a consequence. A check
  summing up several sources (`pve:backup`, `rf:power`, `rf:fans`, `rf:temps`, `unifi:console`, `m365:health`) keeps a problem
  found in the readable ones, else it is unknown: "all fine" would end an alert.
- A failed read is never cached: the last good data stays, the next poll tries once more. SMART (5 min, may wake disks) is
  the exception.
- Two objects with one name get different keys, the first keeps the plain one. Numbers must be finite.

Prefixes: proxmox `pve:cluster`, `pve:ha`, `pve:ceph`, `pve:zfs:<node>:`, `pve:disk:<node>:`, `pve:repl:`, `pve:cert:<node>`,
`pve:updates:<node>`, `pve:backup`, `pve:bak:<vmid>`; pbs `pbs:verify:<store>`, `pbs:group:<store>:`, `pbs:task:<type>:`; veeam
`veeam:repo:`; m365 `m365:sku:`, `m365:app:`; redfish `rf:power`, `rf:fans`, `rf:temps`, `rf:ctrl:`, `rf:vol:`, `rf:drive:`
(the latter two per storage when only its members fail); unifi `unifi:wan:`, `unifi:dev:`, `unifi:nvr`, `unifi:disk:`, `unifi:cam:`;
opnsense every part (`opn:mem`, `opn:disk`, `opn:temp`, `updates`, `opn:gw:`, `opn:ipsec:`, `opn:wg:`, `opn:carp`, `opn:svc:`);
snmp per table or group (`p.partial`, `p.optional`). NUT asks one server for everything: it fails as a whole.

**Proxmox VE: what cannot be read.** An offline node: its ZFS, disk, certificate, update and replication checks are unread
(it is not known that they are gone), `pve:backup` is unknown unless a readable node has a failure. Node status or snapshot
list failed: `unreadable`, so load, swap, IO delay and `snapshot.age` keep their last values. `pve:bak:<vmid>` is unknown when a
storage that cannot be read held the newest backup or was never read (one that is not shared only counts for the guests of
its node) – an older backup elsewhere would raise a false alarm, one up to 30 h old counts (`freshBackup`) – and until the list of guests without a job was read once.
A storage that is not available is reported by `pve:storage:…` alone (`AddKnown`).

**SNMP.** `partial`: a request of the standard MIBs of the profile failed. `optional`: a vendor MIB – only no answer (timeout,
refused) or a table that is too large counts, other errors mean that the MIB is missing. An empty vendor MIB counts when the
device answered it before (the agent restarts). A profile guessed after a failed request and without an earlier reliable one makes
the first two polls partial (prefix `snmp:`), then the guess counts: some devices never answer for a missing MIB.

## SNMP profiles

`SNMPConfig.Profile`: `auto` (default), `generic`, `switch`, `unifi`, `ups`, `printer`, `nas`, `sophos`, `securepoint`.

- `sophos` (Sophos Firewall SFOS): detected by enterprise 2604; reads HOST-RESOURCES-MIB (CPU) and
  SFOS-FIREWALL-MIB `1.3.6.1.4.1.2604.5.1`: device type, firmware, appliance key, live users into `snmp:system`;
  memory/swap and disk percentages as `snmp:mem` / `snmp:storage:Firewall` when HOST-RESOURCES had none; HA, licenses,
  IPsec tunnels and services (see the check table).
- `securepoint` (Securepoint UTM): detected by enterprise 28553 or `comProdName` (`1.3.6.1.4.1.28553.1.1`, read with
  the system group, also as `.1.1.0`); per the Securepoint wiki (UTM/NET/SNMP-OIDs, 14.0.1), checked against a UTM
  14.1.9 (net-snmp sysObjectID 8072.3.2.10, scalars served without the `.0` suffix). Firmware `comVersion.7`
  (`…28553.1.2.7`, else epoch.major.minor); license subtree `…1.3` read in OID order (Licensee, Email, Type, UsersMax,
  DaysLeft, Serial; DaysLeft ≥ 2^31 = unlimited); UCD-SNMP CPU idle / load / memory when HOST-RESOURCES had none;
  storages with the same size and used bytes (> 0) are bind mounts (`/data`, `/home`, `/root`): only the shortest path
  stays, fact "Auch eingehängt unter"; cluster `…2.1.12` (enabled int, the strings HIGH/LOW, master/backup,
  synchronized/pending/error, true/false recognised by content); IPsec `…2.1.2.1.1` (2 name, 3 status 0/1/2), subnets
  `…2.1.2.2.1.6` up/down; WireGuard peers `…2.1.11.2.1` (name, endpoint and handshake Unix time recognised by content,
  keys skipped); apps entry `…2.1.1.1.1` (2 name, 3 status: 1 running, 2 stopped, 4 error, 9 no service; only running
  and failed ones become facts); AV pattern entry `…2.1.5.1.1` (2 product, 3 last update, 4 last run, 5 state 2 = fail;
  a row without update and run is a scanner without license – no snmp:av row, and its app error(4) is "nicht
  lizenziert", no warning); conntrack `…2.1.10.1` max, `.2` count;
  OpenVPN `…2.1.3.1.1` (2 name, 3 status, 4 clients; a dial-in server without clients has status 4); configuration backups `…2.1.6.1.1` (2 name, 3 date, newest first; only the fact "Letzte
  Konfigurationssicherung", no alarm). The mail queue, fail2ban and alert tables are not read: the test UTM returned nothing.

- Interfaces are named by ifName, a second one of the same name gets its index ("tun0 (7)"). Exception (`staleRows`): Linux
  gives a tunnel or VLAN a new ifIndex when it is switched off and on, net-snmp keeps the old row as disabled. Of the rows
  with the same ifName and ifDescr only those in use count, without any the newest.
- `auto` detects from sysObjectID/sysDescr; `unifi` before the "more than 4 Ethernet ports → switch" rule:
  sysDescr `^(US|USW)[ -]`, `^UBNT US`, `^USW GigaBit`, `^USW-`; sysObjectID `1.3.6.1.4.1.4413` with
  agentInventoryMachineType starting `US`, `UBNT`, `EdgeSwitch` or `EdgePoint` (EdgeSwitch: same MIBs); exactly `1.3.6.1.4.1.41112.1` (US-8, not the APs);
  net-snmp `8072.3.2.10` with sysDescr `^Linux UBNT`. Gen2 switches that report only `Linux <host> … mips` stay
  `generic` (choose `unifi` by hand).
- Switch-like profiles (`switch`, `unifi`) read BRIDGE-MIB base ports, LLDP-MIB neighbors (cached 5 min) and
  POWER-ETHERNET-MIB (RFC 3621) plus the Broadcom vendor PoE table (`1.3.6.1.4.1.4413.1.1.15`, per-port mW) when
  the sysObjectID is in 4413. All of these are optional: missing tables add nothing.
- `unifi` additionally reads the Broadcom FASTPATH tree (`1.3.6.1.4.1.4413.1.1`, fallback `41112.1.1`):
  inventory (facts Modell, Firmware, Seriennummer; ENTITY-MIB as last fallback), CPU (`snmp:cpu` from the
  "60 Secs" value of the CPU string, then the integer OID, then hrProcessorLoad), memory (`snmp:mem`, FASTPATH
  KB × 1024, else UCD-SNMP-MIB), boxServices temperatures, fans and power supplies. Rows that exist only in
  ifXTable (US-8 Vitesse) get rx/tx from their 64-bit counters.
- Facts and values not verified on real UniFi hardware (per-port PoE watts, the integer CPU OID, the fan speed
  format) are read defensively; when absent the port shows "PoE: aktiv" without watts.

## Veeam Backup & Replication

Device type `veeam` – managed on the page Sicherungen (section "Backup-Server": add, edit, poll, delete), listed
in the device list too (its backup checks colour it, `model.OwnCheck`), left out of "Gerät hinzufügen"; all its
checks are backup checks (`VeeamConfig {port (9419),
username, password, fingerprint}`; the password is never sent to
the UI, `has_password`). REST API of version 12+: `POST /api/oauth2/token` (password grant, form) with header
`x-api-version: 1.1-rev0`, the bearer token is kept per device and renewed when expired or rejected once; then
`GET /api/v1/serverInfo`, `/api/v1/jobs/states?limit=1000` and
`/api/v1/backupInfrastructure/repositories/states?limit=1000` (failing: the repositories are unread; 403/404: fact
"Hinweis" of `veeam:server`, also when a list was cut). TLS: pinned SHA-256 fingerprint of the leaf certificate, else system CAs. Login or connection
errors make reach crit with a German message (wrong password, missing role "Restore Operator", certificate, port
9419 blocked). Changing or deleting the device drops the cached client.

## Proxmox Backup Server

Device type `pbs` – like Veeam a backup server (`model.BackupServer`): managed on the page Sicherungen (section
"Backup-Server"), listed in the device list too, left out of "Gerät hinzufügen"; all its checks are backup checks
(`PBSConfig {port (8007), token_id, secret, fingerprint}`; the secret is never sent to the UI, `has_secret`).
Header `Authorization: PBSAPIToken=<token_id>:<secret>`, base `https://host:port/api2/json`, answers `{"data": …}`.
Calls: `GET /version`, `/status/datastore-usage`, per datastore `/admin/datastore/{store}/namespace` (≤ 20) and
`/admin/datastore/{store}/snapshots?ns=` (cached 30 min per datastore; one whose snapshots cannot be read only
loses its verify and group checks), `/nodes/localhost/tasks?since=<7 days>&typefilter=<type>&limit=1000` per task type (backups
and restores would crowd the jobs out of one common list). Cut lists: fact "Hinweis" of `pbs:ds:<store>` / `pbs:server`. The token needs the role
Audit on `/` (user and token, privilege separation). TLS: pinned SHA-256 fingerprint (colons allowed), else system
CAs. Version or datastore list failing = reach crit with a German message (401 token rejected, 403 role missing,
certificate, port 8007). Changing or deleting the device drops the cached client and snapshots.

## Storage forecast (`core/forecast.go`)

`UpdateForecasts` (in `core.New`, then every hour by `forecastTick` in the Run loop) reads the series `disk.usage`,
`storage.usage` and `zfs.usage` with a check key and a sample in the last day (`store.LatestSeries`) and their hourly
averages of the last 28 days (`store.Query`, chunks of 200 series). `growthRate` looks for drops of more than 3
percentage points (consecutive ones are one cleanup): none – the last 14 days; one (a one-time cleanup or resize) –
the points after it within the 14 days; at least 24 points spanning 2 days, least squares slope with every day
weighted alike (removable datastores report some days hourly, some once). Two or more (regular cleanups: garbage
collection, prune, rotation – a sawtooth whose rising edges are no growth) – the slope of the line through the
levels just before each cleanup, from three cleanups over seven days on (`forecastPeaks`, `forecastPeakSpan`; before
that no forecast: two temporary files within hours look like steep growth). In points per day; below 0.05 = no forecast. The rates are kept in `Core.growth` (memory only, guarded by `mu`). `evaluate` calls `withForecast`
first: for every fill level metric with a rate, `forecast.days` = (100 − current value) / rate (≤ 365, rounded to
0.1, same instance, unit d) is added to the check status (not stored as samples) with the facts "Voll voraussichtlich"
(date) and "Zuwachs" ("1,2 % pro Tag"; prefixed with the instance when a check has several fill levels). PBS
datastores get the same forecast. Default threshold: below 30 warn, below 7 crit (label "Voll in"). The demo disk
E: of fs01 grows 1.1 points per day from the demo start; the demo PBS datastores are back-filled with the growth
that fills them in `fakepbs.Store.FullInDays` (`Server.Growth`). Check page: a fill level chart of a check with
`forecast.days` gets an amber dashed trend series (`trend: true`, label "Prognose", legend "voll in N Tagen") from
the last value with the same rate, up to half the range into the future (`drawChart` widens the time axis and marks
now with a dotted line; the tooltip interpolates the line).
The first run is part of `core.New`, before any report or poll: otherwise a restart would resolve the forecast alerts and raise them again.

## Anomalies (`core/anomaly.go`)

`anomalyTick` (Run loop, a few minutes past every hour) calls `FindAnomalies`: the hourly averages of all series with an
entry in `anomalyRules` (rates, CPU, memory, IO delay, temperatures, response times, power, processes, connections) of
the last 2 days (first run and after a longer stop up to 7) against 6 weeks before. Plain statistics, no AI.

- `sameHours`: the hour ±1 on comparable days – the same weekday (at least 3 days), else working days or weekends (4),
  else any day (5) of the last 4 weeks; without enough days the series is not judged.
- `deviates`: at least `min` above and `ratio` times the median, 5 times the spread (MAD, at least 5 % of the median and
  `min`/20) and a fifth of the deviation above the highest comparable value; from 5 days on the highest day does not count
  there, so one anomaly does not make the next one normal.
- Hours in a row (one normal hour in between allowed) are one entry (`hours`); for rates the total of a finished day is
  judged as well (`day`, unit B, 2.5 times and 5 GiB more). Only high values: low ones are mostly holidays.
- Table `anomalies` (migration 15), kept as long as events. `SaveAnomalies` continues an entry that touches the new one.
  No alert, no state, no event. 2000 series take about 3.5 s.

## AI analyses (`core/ai.go`, `core/aiprompt.go`, `core/aireview.go`, `internal/aiaddon`)

An administrator can have an anomaly or an alert explained or the whole environment reviewed by an AI. The server never connects to an AI: it writes the request, the
add-on fetches it, asks and delivers the result.

- Flow: `PreviewAI` writes the messages (kept 15 minutes in memory) → `StartAI(preview)` stores exactly these as `queued`
  → `NextAIJob` hands them out once (`running`) → `FinishAI` (`done`, `failed`, or `lost` = sent, outcome unknown).
  `aiTick` ends requests nobody fetched (5 min, no cost) or finished (8 min, `lost`); a late result still counts.
- Table `ai_analyses` (migration 15, `alert_id` 16): messages, names behind the placeholders, raw bodies, tokens, cost, user. No route
  changes or deletes an entry; pruned with the ended alerts.
- Budget: `cost` holds the upper estimate until the tokens are known, `StartAI` checks sum of the month + estimate against
  `ai.monthly_limit` under `Core.ai` (mutex). The server computes the cost from the prices the add-on named in its hello.
- Alerts (`aialert.go`, `ai_analyses.alert_id`): level, times, the metrics that broke a threshold with limits and hourly course
  (else the values the check has now), earlier alerts of the check in 30 days, and what else happened within 3 h of the start.
  The message and at most 5 log entries of the check only with `ai.send_messages` (default off), through `pseudonyms.text`; the
  preview names what is left out (`left`). `AlertViews` adds the latest analysis to the alerts of the API; it never changes one.
- Review (`aireview.go`, `ai_analyses.anomaly_id` and `alert_id` 0, model `ai.review_model`, 8000 tokens): `aiReview` collects facts of the last
  30 days by topic, numbered F1, F2 … (`factList`), each with the page that shows it. All counting and judging happens here,
  lists end after 12 facts with "Dazu kommen n weitere". The AI has to end each point with the numbers (`[F7, F12]`);
  `reviewText` (`web/ai.js`) turns known ones into links and marks points without one "ohne Beleg". The facts are
  stored with the request (`facts.refs`). Reasons only of broken thresholds (`thresholdReason`), never messages of devices.
  `send_alerts` and `send_backups` leave their topics out, the request and the preview say so.
- Privacy: `pseudonyms` replaces the names of devices, guests, jobs and the instance (unless `ai.send_names`), always IP, MAC
  and mail addresses; host names outside of `send_names`. Free texts are never sent (notes) or only when allowed (`ai.send_messages`: the message of an explained alert). Data go as
  JSON in a message of their own, the instructions say that it holds no orders; the answer is only text and escaped.
- Add-on protocol (`Authorization: Bearer pk95ai_…`, one token, only its hash is stored under `ai_addon`):
  `POST /addon/v1/hello` (every minute: protocol, version, models with prices, problem) → `{protocol, version, problem?}`;
  `POST /addon/v1/next` → job or 204 after 5 s; `POST /addon/v1/result`. `aiproto.Version` differs = both sides say which one
  to update, no jobs.
- Hetzner: `POST /v1/chat/completions` with `max_tokens` 4000 and `reasoning_effort` low. Only a 429 with a short
  `Retry-After` is repeated, everything else could cost twice. The name of the field for cached tokens
  (`usage.prompt_tokens_details.cached_tokens`) is the one of OpenAI; the documentation does not name it.
- UI (`web/ai.js`): `/anomalies` (everybody; the texts of the AI, too), `/ai` and the settings tab `#ai` only for administrators and only
  after an add-on was connected or while there are analyses (`ai` in `GET /api/session`, `AIStatus.visible`).
- Demo: the back-filled history has an unusual night (`nightCopy`) with one finished analysis; a real add-on with
  `PK95AI_DEMO=1` can be connected to `PK95MON_DEMO=1`.

## Status pages (`core/statuspage.go`)

Public, read-only pages for the customer, each behind its own secret link. Configuration `[]StatusPage` (≤ 10) in
settings key `status_pages` (the single page in `status_page` of versions before 0.51 is taken over once, with its link,
as "Statusseite" with 30 days): `{id, name (admin only, unique), range (1h|24h|30d), enabled, token (32 characters, set by the server, kept on save), title ("" = instance name), intro,
notice, notice_level (info|warn|crit), notice_at (set when notice or level changes), components:[{id, name, note,
mode (outage|all), devices:[id], folders:[path]}] (≤ 30), updated}`. Members of a service: its enabled devices,
the devices in its folders (and subfolders) and the agents attached to either (`targetMatches`, shared with the
maintenance windows). `checks:[{device?, key?, group?}]` narrows a service to checks (key glob with `*`, check group,
both = both must match; device "" = every member); members without a matching check are left out. A service
consists of units: its members, or with `checks` every selected check of every member (an unreachable member fails
all its units).

Current state per service (members in maintenance or without status are left out). Selected checks: crit = down
(also with `outage`), warn = limited with `all`. Whole devices with `outage`: a member whose
`reach` check is crit is down (a member without a reach check, e.g. a net device, when its state is crit); some down = warn
"Teilweise gestört", all down = crit "Störung". `all`: device state crit = "Störung", warn = "Eingeschränkt".
Otherwise "Wartungsarbeiten" (any member in maintenance, with `until`), "Betriebsbereit" or "Keine aktuellen
Daten". `since` = earliest start of the problem. History from the alerts in the bars of the page's range (`statusRanges`): 1h = 30 × 2 min, 24h = 48 × 30 min, 30d = 30 local days; the last bar is the running one. A unit fails during `reach` alerts of its
member and crit alerts of its check (whole devices: crit alerts with `all` or without a reach check; checks
that are not the device's own, `model.OwnCheck`, and updates left out: the jobs of a backup server count); warn alerts are limitations with `all`. Of an alert only its critical time counts as critical, the rest as a warning (`alertSpans`). `outage`: all units failing at once (`intersectAll`) is a
disruption, the rest of their failures a limitation – for this a unit also counts as failing before its device was created, so a
device added later does not soften earlier outages; `all`: any failing unit is a disruption. Bars before the oldest
member's creation are `none`. Availability = covered time without disruption. Public
maintenance: enabled windows with `public: true` that run or start within 14 days, with the services they affect.
Overall: crit (all services crit = "Größere Störung") > warn > maint > ok; unknown only when nothing else is known.

Templates (`core/statustemplates.go`): `internet` (finds a net device pinging 1.1.1.1 and 8.8.8.8 or creates
"Internet": those pings, DNS www.microsoft.com, HTTP msftconnecttest.com with keyword; service with `net:*` of it),
`website` (input URL, normalized to https://…/; finds a device with that HTTP check or creates "Webseite <host>" with
HTTP + domain check; service with the HTTP check), `logon` (devices with `ad:dc`, group "Active Directory"), `m365`
(m365 devices, `m365:health`, mode all), `printing` (devices with `snmp:printer`, whole devices). A service with the
same name and note is refused. Devices are created through `SaveDevice`.

`PublicStatus` = `{title, intro?, notice?:{level, text, at}, state, text, components:[{name, note?, state, text,
since?, until?, availability (null without members), history:[{day? (30d only), from, to, state, down, limited}], members? (preview
only)}], maintenance:[{name, note?, start, end, running, components:[name]}], range, updated}` – no device ids,
names, hosts, checks or messages. Cached 30 s per page; saving or a new token drops the cache. Events "Statusseite
eingeschaltet/ausgeschaltet/gelöscht", "Hinweis auf der Statusseite", "Neuer Link für die Statusseite".

## Network scan (`netscan`, `core/netscan.go`)

`netscan.Expand` accepts prefixes (at most /22, without network and broadcast), ranges `a-b` and addresses, IPv4
only, at most 4096 addresses. `netscan.Scan` runs 64 workers; per address concurrently: ping (pro-bing, 2 echoes,
unprivileged then raw), TCP connects to `netscan.Ports` (1.5 s), SNMP v2c get of sysDescr/sysObjectID/sysName with
the community. Hosts that answered get reverse DNS (sysName as fallback), the Redfish root (`https://ip/redfish/v1/`,
`RedfishVersion`, Vendor, Product) when 443 is open, and the title, Server header and certificate of the first web
port of 8006, 8007, 8443, 5001, 443, 80. `Classify` (first match): 8006 Proxmox, 8007 PBS, 9419 Veeam, Redfish/iDRAC/
iLO/XCC titles, 3493 NUT, SNMP (UPS by enterprise 318 or text, printer by 9100/631 or vendor, NAS 6574/24681,
UniFi 41112/4413, network gear by text, Windows/Linux sysDescr → agent), Synology 5001, UniFi 8443, printer ports
without SNMP, Windows ports (445/3389/5985/1433) → agent, SSH → agent, web → net, ping only → net.

Core: one scan at a time in the background (`Core.Scanner`, default `netscan.Scan`; the demo simulates
`demoNetwork`), cancelled on shutdown, at most 30 minutes. Before scanning the device host names are resolved. The
result is stored in settings `netscan` (`{started, finished, ranges, community, hosts}`), ignored addresses in
`netscan_ignore`. `ScanState` matches hosts to devices by host address (or resolved name), agent IPs and ping/TCP/TLS
targets (attached agents count for their parent). Default ranges: the /24 networks of private device and agent
addresses (not loopback, link-local, 172.17.0.0/16), the 8 with most devices. Events "Netzwerk-Scan gestartet" and
"Netzwerk-Scan beendet (n gefunden, m noch nicht überwacht)".

## UniFi console (`collect/unifi`)

Device type `unifi` – `UniFiConfig {port (443), username, password, fingerprint, site}`; the password is never sent to
the UI (`has_password`). Login `POST /api/auth/login {username, password}` sets the cookie TOKEN; the session is kept
per device and logged in again once on a 401 (login errors: 401/403/400 rejected, MFA in the body, 404 = no UniFi OS,
429 = locked). Reads `GET /proxy/network/api/self/sites`, per site `s/{site}/stat/device`, `stat/health`,
`stat/sysinfo`, and `GET /proxy/protect/api/bootstrap` (404/502/503 = no Protect; 401/403 = check `unifi:protect`).
Sites 404/502/503 = a console without Network. 502/503 of an application that answered before (or of Network with a
configured site) is a failure, the application restarts; this is forgotten when the server restarts. The connection test logs out
again (`POST /api/auth/logout` with X-CSRF-Token), so do deleting and changing a device. TLS: pinned SHA-256 fingerprint, else system CAs. Network scan: HTTPS
with a UniFi title = suggestion `unifi`. Status page template `video`: devices with `unifi:cam:*` checks, groups
"Kameras" and "UniFi Protect", mode outage.

## OPNsense (`collect/opnsense`)

Device type `opnsense` – `OPNsenseConfig {port (443), key, secret, fingerprint}`; the secret is never sent to the UI
(`has_secret`). HTTP basic auth (key as user, secret as password), GET only (POST on firmware/status would run a
probe). `system_information` must answer (401 = key rejected, 403 = error naming the privilege); every other part is
optional: 404 = not installed/older version (skipped), 403 = listed in `opn:perm`, anything else = unread. TLS: pinned SHA-256 fingerprint,
else system CAs. Network scan: HTTPS title or sysDescr "OPNsense" = suggestion `opnsense` (kind `firewall`; Sophos
and Securepoint are suggested as SNMP devices).

## Microsoft 365 (`collect/m365`)

Device type `m365` – a device without host (default interval 300 s). `M365Config {tenant_id (GUID or domain),
client_id (GUID), secret}`; the secret is never sent to the UI (`has_secret`). Token: client credentials at
`<login>/{tenant}/oauth2/v2.0/token` with scope `<graph>/.default`, cached until 5 minutes before expiry (a 401 drops
it); AADSTS codes become German messages (90002 tenant, 700016 app, 7000215 invalid secret, 7000222 expired secret).
Reads Graph v1.0 every poll: `/organization`, `/admin/serviceAnnouncement/healthOverviews` and
`issues?$filter=isResolved eq false`; every 30 minutes: `/domains`, `/subscribedSkus`, `/directory/subscriptions`,
`/applications?$select=appId,displayName,passwordCredentials,keyCredentials` (all pages via `@odata.nextLink`, only
on the Graph host; of more than 300 apps those expiring first are kept). Redirects only to the same origin: the token
request carries the client secret. `/organization` failing = reach crit (403: "Organization.Read.All" missing); other areas with 403
are listed in `m365:perm`. `Collector.LoginURL`/`GraphURL` default to the global cloud; the demo points them at
`fakegraph`.

## Redfish (server hardware)

Device type `redfish` – an ordinary device (device list, state, inventory). `RedfishConfig {port (443), username,
password, fingerprint}`; the password is never sent to the UI (`has_password`). HTTP Basic auth on every request
(no session), `Accept: application/json`, `OData-Version: 4.0`; links are followed by `@odata.id`, collections
capped at 64 members (pages via `Members@odata.nextLink`, a cut one shows a fact "Hinweis"). Reads `/redfish/v1/` → first member of Systems, every Chassis with Thermal/Power (merged),
first Manager (Model + FirmwareVersion), and `Systems/{id}/Storage` → storages → Volumes and Drives (cached 5 min per
device). Status mapping: State Absent = left out; Health OK/Warning/Critical = ok/warn/crit; no health with State
Enabled = ok, other states unknown. TLS: pinned SHA-256 fingerprint, else system CAs. Root or system not readable =
reach crit with a German message (401 login rejected, 403 role, certificate, timeout on the management port).

## NUT (Network UPS Tools)

Device type `nut` (`model.NUTConfig{port, ups, username, password}`; port default 3493): `internal/collect/nut`
connects to upsd at `Device.Host`, optionally logs in (USERNAME/PASSWORD, in plain text: no STARTTLS, `NUTConfig` has no
fingerprint to check the self-signed certificate of upsd against), runs `LIST UPS` and `LIST VAR <ups>`
(one connection per poll, deadline = poll timeout, max 10 s). Empty `ups` = every UPS the server lists; when
several UPS are polled by one device every UPS metric gets instance `<ups>` (temp `<ups>/USV`, `<ups>/Batterie`).
Errors (unreachable, refused, timeout, login or listing refused, no UPS on the server) make the poll fail
(`reach`); a configured UPS the server does not list, `DATA-STALE`, `DRIVER-NOT-CONNECTED` etc. become an unknown
check.

State from the `ups.status` flags (shown in NUT's order): `OL` ok "Netzbetrieb", `OL CHRG` ok "Netzbetrieb, Akku
lädt", `OB` warn "Läuft auf Batterie", `LB` crit "Akku schwach", `RB` warn "Akku tauschen", `OVER` crit
"Überlast", `BYPASS` warn "Bypass", `OFF` crit "Ausgeschaltet", `FSD` crit "Wird heruntergefahren", `ALARM` warn
(+ `ups.alarm`), `WAIT` unknown; HB, CHRG, DISCHRG, CAL, TRIM, BOOST, TEST, ECO are ok; unknown flags are shown
in the message. Message: status text, then " – Ladung X %, Restlaufzeit N min, Last Y %".

Validation (`nut.*` field keys): host required; `nut.port` 1–65535; `nut.ups` empty or
`[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}` (no `ups@host`); `nut.username` ≤ 64 characters without blanks/line breaks,
required when a password is set; `nut.password` ≤ 128 characters without line breaks, empty = keep the stored
one.

## Store (SQLite, modernc.org/sqlite, WAL)

File `<data dir>/pk95monitoring.db`. Base taken from `~/code/pk95proxbackup/internal/store/store.go`
(settings, objects, users, sessions, events incl. `details`, migrations via `PRAGMA user_version`,
run automatically on start), plus:

- `users`: `role`, `last_login` (migration 9; accounts from before became administrators)
- `series(id INTEGER PK, device_id, name, instance, unit, check_key, last_ts, last_value, UNIQUE(device_id,name,instance))`;
  network checks report their metrics without an instance, so their series are stored under the
  check ID (`net:a1b2c3` → instance `a1b2c3`): several ping or HTTP checks of one device keep
  separate series (migration 3 moved older series; before, such checks shared one series)
- `samples(series_id, ts, value, PRIMARY KEY(series_id, ts)) WITHOUT ROWID` – raw, default 2 days
- `rollups(series_id, res, ts, min, max, avg, cnt, PRIMARY KEY(series_id,res,ts)) WITHOUT ROWID` – res 300 (default 35 days) and 3600 (default 400 days)
- `alerts(id PK, device_id, device_name, check_key, check_name, severity, message, started, ended, acked_by, acked_at, ack_until, ack_note, crit_from, crit_to, crit_message, crit_threshold)` (`ack_until`/`ack_note`: migration 2;
  `crit_threshold`: migration 13, true while every critical state of the alert came from a threshold – the alert's
  metrics name broken thresholds –, set by `Alert.NoteCritCause`; older alerts from their stored metrics).
  `severity`/`message` are the current state, of an ended alert the last one; `crit_*` keep from when to when and with
  which message it was critical (`Alert.SetState`, `Worst`, `CritSpan`), because a critical alert often ends as a warning
  `progress` (migration 14): JSON of `model.AlertProgress`, what was notified about the alert to whom
- `statuses(device_id PK, data TEXT)` – persisted DeviceStatus JSON
- `api_tokens(id PK, name, token_hash UNIQUE, prefix, created, last_used)`
- `agent_tokens(device_id PK, token_hash UNIQUE, created)`
- `passkeys(id PK, user_id, name, rp_id, credential_id UNIQUE, data, sign_count, created, last_used)` – `data` = credential
  record of the library (JSON, public key only); `users.passkey_handle`, `sessions.passkey_id` (all migration 5)
- `totp_recovery(user_id, code_hash, PK both)` – hashed recovery codes; `users.totp_secret` (base32, "" = off),
  `users.totp_last` (last time step used) (all migration 12)
- `screens(id PK, name, token_hash UNIQUE, boards, seconds, theme, created, last_seen)` – dashboards on a TV; `boards` =
  JSON list of dashboard IDs
- `sessions(token_hash PK, user_id, created_at, expires_at, last_seen, passkey_id)` (`last_seen`: migration 8). A session
  ends after `sessions.idle_minutes` without use and `sessions.max_hours` after sign-in (settings; defaults 60 and 12,
  0 = never), at the latest after 400 days (`expires_at`, like the cookie). `store.SessionLimits.valid` is the one
  condition for checking, renewing and pruning, so a session that has ended is never renewed; saving other limits
  first removes what has ended under the old ones.

Before a migration the store writes a copy of the database to `pk95monitoring.db.bak` (`VACUUM INTO`, mode 0600, the last
one is replaced): an older version does not know the new schema. A database of a newer version only logs a warning,
refusing it would break the way back of the update helper.

Query picks the source by range: ≤ 48 h raw, ≤ 35 d 5-min rollups, else hourly, and buckets
into the requested step (avg/min/max per bucket).


Capacity (load test `go test -tags loadtest -run TestLoad ./internal/store/`, 5000 series ≈ 100 devices with 50
values, full default retention, Apple M-series laptop): 5.3 GB (raw ≈ 26 B/sample, rollups ≈ 49 B/row); writing a
minute of samples 0.17 s, the per-minute rollup ≈ 1 s, the hourly rollup ≈ 3 s, the hourly prune ≈ 2 s (writers wait
meanwhile); chart queries 1 series × 1 year ≈ 9 ms, 16 series × 1 year ≈ 150 ms, 50 sparklines × 6 h ≈ 25 ms.
A larger page cache (32 MB) did not change the numbers. Typical series per device: agent 15–20, switch 60–90,
Proxmox cluster 200–300 (guests, disks, storage).
## REST API (UI ↔ server)

Session cookie `pk95mon_session`; mutating requests need header `X-PK95: 1` (CSRF guard, as in
ProxBackup). Errors: `{"error": "…", "fields": {"name": "…"}}` with 4xx. Times are unix seconds.
Secrets (`proxmox.secret`, `snmp.community`, `snmp.auth_pass`, `snmp.priv_pass`, `nut.password`,
notify passwords/tokens, central token) are never sent back: they come as `""` plus
`"has_secret": true`-style flags (`proxmox.has_secret`, `snmp.has_community`, `snmp.has_auth_pass`,
`snmp.has_priv_pass`, `nut.has_password`); on save or test an empty secret keeps the stored one only for the
same destination (`core.sameTarget`: host and port of the device, `sameApp`: tenant and client ID for Microsoft
365, `keepNotifySecrets`/`keepGraph`/`sameOrigin`: SMTP host and port, app for mails, webhook and central URL origin), otherwise it must be
entered again. CSP: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors
'none'; base-uri 'none'; form-action 'self'; object-src 'none'`.

Public:
- `GET /api/session` → `{setup, version, instance, passkeys, user?, role?, session?: {left, max, idle_minutes}, demo?: {username, password}}` (`demo` only in the public demo; `passkeys`: there is at least one; `user` and `session` only with a valid session; `left`: seconds until it ends unless it is used, `max`: use does not renew it)
- A request counts as use of the session when it changes something or carries `X-PK95-Active: 1`. `web/core.js` sends
  that header within a minute after a click, key or scroll, so pages refreshing themselves do not keep a session
  alive. It asks `/api/session` every 30 s, warns 2 minutes before the end and then shows the login page in place.
- `POST /api/login {username, password}` → `{user, role}` (rate limited: 10 failures / 15 min per client and per
  account + client, a try counts before the password is checked; failures of an account from all addresses only
  slow its sign-ins down by 2 s, so nobody can lock the owner out; clients are IPv4 addresses or IPv6 /64 networks,
  `X-Forwarded-For` only from a private or loopback peer and not on the TLS listener, or as `PK95_TRUSTED_PROXIES` says); `POST /api/logout` → `{ok}`;
  `POST /api/setup {code, username, password}` → `{user}`. All three need `X-PK95: 1` (login CSRF).
  `POST /api/setup/restore` (multipart, see "Backup and restore") restores a backup instead of creating an account.
- `POST /api/login/passkey/begin` → `{id, options}` (`options` = `PublicKeyCredentialRequestOptions`, binary values base64url;
  409 with the reason when passkeys cannot work on this address or none exists for it); `POST /api/login/passkey {id,
  credential}` → `{user}` (401 refused; same rate limit as the password). Both need `X-PK95: 1`.
- With two-factor sign-in `POST /api/login` answers `{totp: true, ticket}` instead of starting a session; `POST
  /api/login/totp {ticket, code}` → `{user, role, recovery_left?}` (`code`: from the app or a recovery code; 422 `code`
  wrong, 401 ticket unknown, expired or after 5 wrong codes, 429 limit of the account; `recovery_left` only after a
  recovery code). Needs `X-PK95: 1`.
- `GET /status/{token}` → `web/status.html` (404 with the same page for an unknown token or a switched-off page;
  `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`); `GET /api/status/{token}` → PublicStatus (404 likewise;
  60 requests per minute and client, counted apart from the external API). `web/status.js` renders it and reloads every minute.

Authenticated:
- `GET /api/overview` → `{counts:{ok,warn,crit,unknown,maintenance,disabled}, totals:Totals, offline:[DashCheck], problems:[DashCheck], infos:[DashCheck], devices:[DeviceRow], alerts:[Alert active], events:[Event ×10], recent:[Event of the last 12 h, ≤300], groups:[string], outlook:Outlook, notify_failed:[{channel, error, since}]}`
  (`core/dashboard.go`). `Totals` = `{devices, online, devices_offline, agents, disabled, checks, checks_ok, checks_warn, checks_crit, checks_unknown, offline, maintenance}`:
  devices as in the device list (enabled, attached agents belong to their device) = `online` + `devices_offline` +
  `maintenance` + those without data yet; `offline` also counts unreachable attached devices. Checks of all enabled
  devices without `reach` and `discovery` (quiet ones included); an offline device's checks are stale and not counted. `DashCheck` = `{device_id, device, device_type, folder?, key, name, group?, state, message, since, last_ok?, acked?}`:
  `offline` = devices whose `reach` is crit (open before acknowledged, longest outage first); `problems` = warn/crit checks in mode alert
  (inventory included), open before acknowledged, crit before warn, newest first; `infos` = checks with `info` in mode alert, by device. Devices that are disabled or in
  maintenance are counted but not listed; the checks of an offline device are left out (stale).
  The Übersicht page starts with two groups of status badges (`.sbadge`): devices (green "Online", red "Offline") and
  services (green "OK", yellow "Warnung", red "Kritisch"), each under its total. An offline device counts only as a
  device. "Offline", "Warnung" and "Kritisch" filter the table below; a badge with nothing to do (0, or every outage
  acknowledged) is gray. Unknown checks, devices without data, in maintenance and disabled ones follow as one quiet line,
  only when there are any. Then the row `.outlook` from `Outlook` = `{backups:{total, ok, warn, crit, state}, storage:Due,
  expiry:Due, updates:{total, pending, security, state}}` with `Due` = `{total, next:ExpiryRow|null, more, handled, state}`
  (`internal/core/outlook.go`): small links to "Sicherungen", "Ablaufdaten" and "Updates" with the numbers of those pages,
  gray unless `state` is warn or crit, missing when nothing is monitored (null). `next` is the worst `level`, then the
  soonest; acknowledged and quiet rows do not count (`handled`). `notify_failed` lists the enabled channels whose last
  message failed (`internal/core/notifyhealth.go`, kept in memory per channel until a delivery, a successful test with the
  saved settings or a change of the channel); the page shows it as a red notice at the very top.
  Below, over the full width and with the same column widths: the table "Offene Probleme"
  (always all of them, scrolling inside the table, under the headings offline, critical, warning, info (`infos`; updates lead to `/updates#todo` or `#open`, the filter that lists them); a refresh keeps the
  scroll position) with "Quittieren" (via the open alert of device and
  check), and the table "Letzte 12 Stunden" (15 events, filter all / problems only; `dashEvent` splits alert titles
  "Warnung: web01 – Dienst" into the columns). Narrow screens show the lines as cards.
  Acknowledged lines do not count as warning or critical there: they are in the collapsed part "Quittiert n" with a
  green "Quittiert" pill, what it was (Offline/Kritisch/Warnung) and who acknowledged.
- `DeviceRow` = `{id, name, type, host, group, enabled, no_alerts, maintenance_until, state, message, since, last_poll, os, platform, agent_version, checks:{ok,warn,crit,unknown,acked?,info?}, cpu, mem, disk, parent_id?, parent_name?, attached, attached_types?}` (`ok` includes `acked` and `info`; cpu/mem/disk: latest % or null; disk = max disk.usage; a parent without own values shows the highest of its agents; `attached` = number of attached agents, `attached_types` their device types)
- `GET /api/devices` → `{devices:[DeviceRow], groups:[string]}` (overview and list: top-level devices only, see "Attached agents")
- `POST /api/folders/rename {from, to}` → `{devices, rules, windows, pages, boards}` (numbers of what changed) renames a
  folder with its subfolders in devices, notification rules, maintenance windows, status pages and dashboards (onto an
  existing one: both become one); 422 on `group`, 404 for an unknown folder
- `Device.rev` counts the changes: `PUT` with another `rev` than the stored one → 409; 0 or missing = no check
- `POST /api/devices` (Device) → Device; `PUT /api/devices/{id}` → Device; `DELETE /api/devices/{id}` → `{ok}`
  (`rules: [{match, mode}]` round-trips, never `null`)
- `POST /api/devices/group {ids:[id], group}` → `{changed}` moves devices into a folder (`""` = no folder) without
  a poll (422 on `group` when too long; unknown ids are skipped; event "Ordner geändert"). Folders are the device `group`:
  `/` separates levels ("Server/Standort Nord"), `core.NormalizeGroup` trims the parts and drops empty ones, at
  most 60 characters. Renaming a folder in the UI uses `POST /api/folders/rename`.
- `POST /api/devices/depends {ids:[id], depends_on}` → `{changed}` sets the upstream (`""` = none, see "Dependencies"); 422 on
  `depends_on` for an unknown device or a loop. `GET /api/devices/{id}` has `depends: {on?, inherited?, cause?, behind:[{id, name}]}`
- `GET /api/map` (viewer) → `{location, guest_name, internet:MapNode|null, nodes:[MapNode], unplaced:[MapNode]}`, see "Network map"; each node after its `up`
- `POST /api/devices/icon {ids:[id], icon}` (admin) → `{changed}` sets the symbol (`""` = work it out), 422 on `icon` for an unknown one
- `PUT /api/map {order?: [id], reset?, places?: {id: "internet"|"router"|"network"|""}}` (admin) → the new map; `order` = devices
  with the same line up, `reset` drops the own order, `""` = work the place out; unknown ids are skipped, 422 on `place`.
  `guests?: {id: check key|"none"|""}` = which VM a device is (422 on `guest`).
  `sides?: {id: "right"|"below"|""}` = where everything behind a device stands (422 on `side`); `reset` drops them too
- `PUT /api/settings` takes `location: {device, guest}`
- `PUT /api/settings` takes `heartbeat`; `GET` adds its `status: {last_ok, error?}`
- `GET /api/devices/{id}` → `{device: Device (redacted), status: DeviceStatus, alerts:[every open Alert + the last 20, newest first; with the attached devices' alerts]}` plus, for a
  non-agent device, `attached: [{device, status}]` (sorted by node, name; `[]` when none); for an attached agent
  `parent: {id, name, type}`; for an unattached agent `suggest: [{id, name, type, node}]`
- `POST /api/devices/{id}/attach {agent_id, node}` → `{device}` (the parent; 422 with German field errors on
  `agent_id`/`node`, 404 for an unknown parent); `POST /api/devices/{id}/detach` (id = the attached agent) → `{device}`
  (`status.checks[].mode` "quiet" and `.muted` warn/crit for quiet checks, `status.hidden: [{key, name, group}]`
  for checks switched off by a rule, omitted when empty)
- `POST /api/devices/{id}/rebind` → Device (agent devices: `agent.rebind_until` = now + 1 h, warning event
  "Neuregistrierung erlaubt"; until then one registration with this host's agent ID may take over the device
  without its token)
- `POST /api/devices/{id}/poll` → `{status}` (polls now; an agent cannot be polled, only its network checks: the UI – `checkNow` – then waits
  for a new `device.agent.last_seen`, counting down to the expected report)
- `POST /api/devices/{id}/maintenance {until, note}` (until 0 = end) → Device; also for the devices attached to it. Ending a maintenance a window set
  keeps `{until: now, window, start}`, so the window does not start it again in that occurrence.
- `GET /api/maintenance` → `{windows:[WindowView]}` (by name); `POST /api/maintenance` (MaintWindow) and
  `PUT /api/maintenance/{id}` → WindowView (422 with German errors on name, repeat, date, weekdays, week, day,
  offset, start, minutes, targets, note); `DELETE /api/maintenance/{id}` → `{ok}`. `MaintWindow` = `{id, name,
  enabled, repeat: once|daily|weekly|monthly, date ("2026-11-20", once), weekdays (0 = Sunday; weekly: days,
  monthly with week: one day), week (monthly: 1–4, 5 = last; 0 = on day), day (1–31, the last day in shorter
  months), offset (days, −7…14, monthly with week), start ("22:00", local time), minutes (5…10080), devices:[id],
  folders:[path], note, created, updated}`; `WindowView` adds `schedule` (German text), `active_until`, `next`,
  `matches`. `GET /api/devices/{id}` has `windows:[WindowView]` (enabled windows of the device, by next start).
  `public: true` announces the window on the status page.
- Dashboards of the users' own (`core/boards.go`, object kind `board`, shared by all users; "Übersicht" is the built-in
  page, `core/dashboard.go`, until it is customized: then it is the board with the id `home`, created by `PUT
  /api/dashboards/home` with `rev` 0, always named "Übersicht" and also in the list; deleting it brings the built-in page back): `GET /api/dashboards` → `{dashboards:[Board]}` (by name), `POST /api/dashboards` and
  `PUT /api/dashboards/{id}` (Board) → Board (422 on `name`, `tiles`, `tiles.<i>.<field>`; 409 when `rev` is not the
  stored one: somebody else saved meanwhile), `DELETE /api/dashboards/{id}` → `{ok}`. `Board` = `{id, name, tiles:[Tile]
  (≤ 40), rev, created, updated}`, at most 50. `Tile` = `{id, title, kind: bar|column|pie|donut|gauge|scale|line|number|problems|status|outlook|events|map|text|clock, metric,
  devices:[id], folders:[path] (both empty = all enabled devices; attached agents included, unless `own`), own?, exclude:[item key],
  group: series|device|all, agg: max|min|avg|sum (how values are combined with group device or all), stat:
  last|avg|max|min (over range; not for a line), range: 5m|15m|30m|1h|6h|24h|7d|30d|1y, sort: value|value_asc|name, limit (≤ 50, a
  line 8), color: state|multi|c0…c5, x, y, w (2–24), h (2–60), min?, max?, warn?, crit?, text?, size?, align?, show?, flow?, guests?}`.
  The grid has 24 columns and rows of 24 px; overlapping tiles are moved down when saved (`settleTiles`). A text has only
  `text` (≤ 4000), `size: s|m|l|xl` and `align: left|center|right`, a clock only `show: [seconds|date|live]`; neither is in
  the data. Tiles with a part of the overview (`core/infotile.go`) have `devices`, `folders` and `show` (422 without any):
  `problems` `[offline|crit|warn|acked]` (`warn` with the infos after the warnings) and `events` `[info]` (may be empty: only warnings and errors) also `limit` (≤ 100)
  and `size`,
  `status` `[online|offline|ok|warn|crit]`, `outlook` `[backups|storage|expiry|updates]`. Their TileData has `problems:
  [DashCheck]`, `events:[Event]` (last 12 h, only of devices, without details: sign-ins and settings are nothing for a TV),
  `status:{online?, offline?, offline_open, ok?, warn?, crit?}` or `outlook` (as in `GET /api/overview`) instead of items. A `map` has only `flow: down|right` and
  `guests: map|below|right|closed` (`map` = the sides of the map, `below`/`right` = all VMs there; always all devices); its data is `map` (as in `GET /api/map`, `unplaced` empty, `total` = their number). `min`, `max`, `warn` and `crit` are for a
  gauge or scale: the ends of its scale (missing = chosen by the values) and its own limits (both missing = the threshold of the
  device; crit below warn = low values are bad).
  `GET /api/dashboards/{id}/data` → `{tiles:{<tile id>: TileData}}`, `TileData` = `{from, to, step, unit, total, rest,
  capped, items:[{key, device_id?, device?, instance?, name? (Proxmox guests and replication jobs, whose instance is only a number), check_key?, count, value, state, warn?, crit?, below?, ts, off?, points?}]}`: `total`
  entries before the limit, `rest` the sum of those beyond it, `state` by the limits that apply (`warn`, `crit`, `below`; "" = none),
  `capped` more than 150 series (not all are read). "last" leaves out values older than 24 h; with avg, max and min a
  device polled less often than the range is long keeps its last value (for two poll intervals).
  `GET /api/dashboards/preview?tile=<JSON>` → TileData of an unsaved tile incl. the excluded entries (`off`);
  `GET /api/dashboards/metrics` → `{metrics:[{name, unit, series, devices}]}` with values of the last day.
- Screens: dashboards on a TV without an account (`internal/api/screens.go`, table `screens`, page `/screen#<secret>`).
  The secret (24 characters, 120 bits, only its hash is stored) stands behind the `#`, so it is in no request line, log or
  referrer; the page sends it as `Authorization: Bearer`. It opens only `GET /api/screen` → `{name, instance, version,
  seconds, theme, boards:[Board], crit, warn}` (open alerts without acknowledged ones) and `GET /api/screen/boards/{id}` →
  `{tiles}` like the data of a dashboard (404 unless chosen for this screen); 401 for an unknown, replaced or deleted
  link, 429 above 60 requests per minute and address. A session does not open these routes, nor the secret any other.
  Administrators only: `GET /api/screens` → `{screens:[{id, name, boards, seconds, theme, created, last_seen}]}`,
  `POST /api/screens` and `PUT /api/screens/{id}` `{name, boards, seconds (10–3600), theme (dark|light)}`, `POST
  /api/screens/{id}/link` (new secret, the old one ends at once), `DELETE /api/screens/{id}` → the new list; POST also
  answers once `path`, `base` (public URL) and, with a self-signed certificate, `pin` (base64 SHA-256 of its public key,
  for Chromium's `--ignore-certificate-errors-spki-list`). Locked in the public demo.
- `GET /api/scan` → `{running, started, finished, ranges, community, done, total, hosts:[netscan.Host + device_id?,
  device_name?, ignored?], defaults:[range]}`; `POST /api/scan {ranges:[string], community}` → 202 with the state (422
  on `ranges`/`community`, 409 while a scan runs); `POST /api/scan/ignore {ip, ignored}` → the state. Page `/discover`
  (nav "Netzwerk-Scan") polls every 1.5 s while running; "Hinzufügen" calls `deviceForm(null, type, done, prefill)`.
- `GET /api/statuspages` → `{pages:[{id, name, range, enabled, services}]}`; `GET /api/statuspages/{id}` → `{pages, page:
  StatusPage, path: "/status/<token>", url (with the public URL, else ""), preview: PublicStatus with members}`;
  `POST /api/statuspages` (new) and `PUT /api/statuspages/{id}` (StatusPage; id and token are
  ignored) → same (422 on name, range, title, intro, notice, notice_level, components, `components.N.name|note|mode|targets`);
  `DELETE /api/statuspages/{id}`; `POST /api/statuspages/{id}/token` → same with a new token; the answer also has `templates:[{id, name, text, hint, ready,
  input?}]`. `POST /api/statuspages/{id}/template {id, url?}` → same plus `message` (422 on `url` or `template`).
  `GET /api/statuspages/checks?devices=a,b&folders=x` → `{devices:[{id, name, group, checks:[{key, name, group,
  state}]}]}` (the members a service with these targets would have; reach and inventory left out). Page `/statuspage?page=<id>` (nav "Statusseiten"): a tab per page, "Neue Statusseite" (empty or a copy), settings with the
  link (copy, "Neuer Link"), the services (dialog with mode and folder/device pick list, order arrows) and a
  preview drawn by `PK95Status.render` from `status.js` (loaded by index.html too).
- `GET /api/updates` → `{rows:[UpdateRow]}`: every `updates` / `pve:updates:<node>` check of the enabled devices,
  worst first – `{device_id, device, name, check_key, group, type, os, platform, state, acked, mode, message, pending,
  security, age, failed (null when not reported), reboot, last_install, titles, updated}`.
- `GET /api/backups` → `{rows:[BackupRow], jobs:[BackupJob], storages:[BackupStorage], servers:[BackupServer]}`; jobs =
  the Proxmox backup jobs (from `pve:backup`, state and message of their last run, raise no alert of their own; disabled:
  unknown "Deaktiviert"; no run: unknown "Kein Lauf in den letzten 35 Tagen"), Veeam jobs and PBS jobs (state of their
  check, message of the last run unless an overdue run is reported), problems first – `{device_id, device, type,
  check_key, id, name, job_type, selection, schedule, target, enabled, last (end of the last run), next (text), next_ts,
  state, acked, mode, message, runs:[{start, end, state, msg}] (oldest first, at most 10)}` (servers = the Veeam
  and PBS devices `{id, name, host, group, type, enabled, state (reach), message, version, last_poll}`): checks `pve:bak:*`, `pve:backup`,
  `veeam:job:*`, `pbs:group:*`, `pbs:task:*`, `pbs:verify:*`, `ev:backup`, `ev:veeam` of the enabled devices, worst
  first – `{device_id, device, group, type, check_key, name, kind: guest|tasks|job|group|pbsjob|verify|log, age (h,
  backup.age, group.age or job.age), last, size, target, next, result,
  job_type, state, acked, mode, message (threshold reason first)}`; storages = `veeam:repo:*`, `pbs:ds:*` `{device_id, device,
  check_key, name, usage, used, total, state, message, absent}`.
- `GET /api/expiry` → `{rows:[ExpiryRow]}`: every check with `cert.days` or `domain.days` (and domain checks
  without a date) and every check with `forecast.days` ≤ 90 (kind storage, the smallest one), soonest first –
  `{device_id, device, group, check_key, name, kind: cert|domain|storage, days (null = unknown), until (storage:
  fact "Voll voraussichtlich"), detail (issuer / registrar / "<usage> belegt · Zuwachs <rate> % pro Tag"), state, level
  (ok|warn|crit: the threshold verdict on `days` alone, not the state of the whole check), acked, mode, message}`.
- `/api/serverbackup` (administrators only): backups of the server, see "Backup and restore". Not to be confused with
  `GET /api/backups`, the backups of the monitored systems.
- `GET /api/update` → UpdateInfo `{current, latest, tag, available, notes, url, published, checked, error, auto_check,
  helper, helper_mode, helper_old?, auto:{enabled, weekdays (0 = Sunday), time, next?, note?}, phase (requested|running|done|failed), phase_tag, started, finished, log, can_install, reason,
  repo}`; `PUT /api/update {auto_check?, auto?:{enabled, weekdays, time}}` (422: enabled|weekdays|time); `POST /api/update/check` (502 with the reason when GitHub fails);
  `POST /api/update/install` (409 with the reason) → UpdateInfo.
- `GET /api/notify/rules` → `{rules:[NotifyRuleView], channels:{mail, telegram, hook (switched on), mail_to}}`;
  NotifyRuleView = NotifyRule + `{matches (devices), quiet (German text, "" = none), quiet_now}`, by name.
  `POST /api/notify/rules` and `PUT /api/notify/rules/{id}` (NotifyRule) → NotifyRuleView (422 on name, kinds,
  min_severity, targets, mail_to, channels, repeat_minutes, escalate_minutes, escalate_mail_to, quiet_start,
  quiet_end, quiet_days); `DELETE /api/notify/rules/{id}` → `{ok}`.
- `GET /api/eventlog` → `{agents (enabled Windows agents), rules:[EventRuleView], ignore:[EventIgnoreView], rows:[EventCheckRow],
  events:[EventItem], defaults:[EventRule]}`: `EventRuleView` = EventRule + `{builtin, changed, filter, trigger (German
  texts), off (agents that switched it off)}`; `EventIgnoreView` = EventIgnore + `{device_id, device}` (empty = all
  Windows agents); `EventCheckRow` = `{device_id, device, group, check_key, name, state, acked, mode, message, count,
  last}` (worst first); `EventItem` = EventEntry + `{device_id, device, check_key, rule}` (newest first, ≤ 200, an
  event matching several rules once).
- `POST /api/eventlog/rules` (new own central rule) and `PUT /api/eventlog/rules/{id}` (own or built-in) with an
  EventRule → EventRuleView (422 on name, logs, sources, ids, levels, text, count, hours, severity); a built-in rule
  saved with its default settings is reset. `DELETE /api/eventlog/rules/{id}` deletes an own rule or resets a
  built-in one → `{ok}`.
- `POST /api/eventlog/ignore {device_id (empty = all Windows agents), source, ids, text, note}` → EventIgnoreView
  (422 on source, ids, text, note; at least one of source, ids, text); `DELETE /api/eventlog/ignore/{id}[?device_id=]`
  → `{ok}`.
- `POST /api/devices/{id}/discovery {accept:[key], remove:[key]}` → `{accepted, removed, status}` (unknown keys
  ignored; only new keys are accepted, only vanished keys removed). `status.checks[].mode` "new" marks new
  checks, `status.vanished: [{key, name, group, last}]` the vanished ones; Device has `auto_accept`.
- `GET /api/devices/{id}/series` → `{series:[{id, device_id, name, instance, unit, check_key, last_value, last_ts}]}`
- `GET /api/devices/{id}/metrics?series=1,2&range=1h|6h|24h|7d|30d|1y` (default 24h, at most 16 series; step ≥ poll interval) → `{from, to, step, series:[{id, name, instance, unit, points:[[ts, avg, min, max], …]}]}`;
  instead of `range` a window of the user's own `from=<unix>&to=<unix>` (chart zoom; 1 min … 400 days, `to`
  capped at now; step: the smallest of 1 min … 1 day giving ≤ 400 points, at least the poll interval and the
  resolution still kept at `from` – 5 min / 1 h once raw samples / 5-minute rollups are pruned)
- `GET /api/devices/{id}/sparks?range=1h|6h|24h` (default 6h; other ranges 400) → `{from, to, step, capped,
  series:[{id, check_key, name, instance, unit, last, last_ts, values:[number|null, …]}]}`: every series of the device
  (ordered by name, instance) for the check overview of the device page. `values` are bucket averages, oldest first;
  `step` = span / 48, at least the poll interval in whole minutes (so 48 buckets, fewer for slowly polled devices),
  buckets aligned to multiples of `step`, the last one contains `to`, `from` = start of the first bucket; empty
  buckets are `null`; 6 significant digits. `last` = latest value (full precision, `null` without one). At most 600
  series (the most recently updated ones win, `capped: true`; otherwise `capped: false`); one store query for all
  series (600 series × 6 h of 60 s samples: ≈ 0.2 s). An attached agent is queried with its own id.
- `GET /api/thresholds/preview?metric=name[:instance]&device=&below=1&range=24h|7d|30d` (default 7d, windows as
  `/metrics`) → `{from, to, step, total, series:[{device_id, device, instance, unit, points}]}`: the history of one
  metric for the preview chart under a threshold row – the series of all devices (or of `device`, unknown → 404),
  only `instance` when given. `total` = matching series; at most 8 are returned, the worst first: of the 40 with the
  worst last value the highest peak (bucket max), with `below=1` the lowest (bucket min); series without points in
  the window are left out. `profile=<id>` limits it to the devices of that threshold profile.
- `GET /api/thresholds/devices` → `{devices:[{id, name, type, group, parent_id, threshold_profile, thresholds}]}`:
  every device (attached agents included) with its profile and own thresholds, for the Schwellwerte page.
- `POST /api/thresholds/assign {ids, profile}` puts devices into a threshold profile (`""` = none; unknown profile →
  422 `profile`) → `{changed}`; event "Schwellwert-Profil geändert".
- `POST /api/thresholds/promote {device, metric, profile}` moves a device's own threshold (`metric` exactly as stored,
  `name[:instance]`) to all devices (`profile` `""`) or into a profile, replacing an entry for the same metric there,
  and removes it from the device → the settings (as GET /api/settings); device without that threshold → 422 `metric`,
  unknown device → 404; event "Schwellwert übernommen".
- UI route `/devices/<id>/checks/<encodeURIComponent(check key)>` = check detail page (charts over time via
  `/series` + `/metrics`). The server answers every path below `/devices/` with `index.html`, even with a dot
  in it (keys like `svc:ssh.service`, `if:eth0.100`).
- `POST /api/probe {host, port}` → `{fingerprint}` (TLS fingerprint for Proxmox)
- `POST /api/test/proxmox {id?, host, proxmox}` → `{ok, version, nodes:[…], guests, message}`
- `POST /api/test/snmp {id?, host, snmp}` → `{ok, sys_name, sys_descr, profile, interfaces:[{name, descr, alias, speed, oper}], message}`
  (test endpoints answer 200 with `{ok:false, message}` when the device cannot be reached)
- `POST /api/test/veeam {id?, host, veeam}` → `{ok, version, name, jobs:[name], message}` (empty password with id =
  the stored one); `POST /api/probe {host, port: 9419}` fetches the certificate fingerprint as for Proxmox.
- `POST /api/test/pbs {id?, host, pbs}` → `{ok, version, datastores:[name], message}` (empty secret with id = the
  stored one; no datastore visible = error "Rolle Audit"); fingerprint via `POST /api/probe {host, port: 8007}`.
- `POST /api/test/unifi {id?, host, unifi}` → `{ok, console, network, protect, devices, cameras, message}` (empty
  password with id = the stored one); fingerprint via `POST /api/probe {host, port: 443}`.
- `POST /api/test/opnsense {id?, host, opnsense}` → `{ok, version, name, gateways, tunnels, services, missing:[part], message}`
  (empty secret with id = the stored one); fingerprint via `POST /api/probe {host, port}`.
- `POST /api/test/m365 {id?, m365}` → `{ok, tenant, domain, sync, licenses, apps, missing:[permission], message}`
  (empty secret with id = the stored one).
- `POST /api/test/redfish {id?, host, redfish}` → `{ok, vendor, model, serial, power, firmware, message}` (empty
  password with id = the stored one); fingerprint via `POST /api/probe {host, port: 443}`.
- `POST /api/test/nut {id?, host, nut}` → `{ok, server, ups:[{name, desc, model, status}], message}` (empty
  `nut.password` with `id` = the stored password; `status` is German text)
- `POST /api/test/netcheck {host, check}` → `Check`
- `GET /api/alerts?state=active|open|acked|all&before=&limit=&device=` (paging by `before`, or by `page`/`at` as for the events; open = active and not acknowledged, acked = active and acknowledged; limit default 50, max 500; `device` includes the devices attached to it) → `{alerts, more, ai}` (`ai`: an analysis can be started now; each alert with `analysis?` like an anomaly, also in `GET /api/devices/{id}`); `POST /api/alerts/{id}/ack` (optional body `{until, note}`: until unix seconds, 0 = until it gets worse, at most 366 days ahead; note at most 500 characters; 422 with `fields`) and `POST /api/alerts/{id}/unack` → `{ok}`
- `GET /api/events?severity=&before=&limit=` (limit default 50, max 500) → `{events, more}` (Event as in ProxBackup: `{id, ts, severity, source, title, body, details}`).
  With `page=<n>` (from 1; beyond the end = the last one) or `at=<unix>` (the page with the newest entry from before that
  time) also `{page, pages, total, keep_days}`, `keep_days` being the retention
- `GET /api/agents[?device=<id>&node=<node>]` → `{enroll_key, server_url, fingerprint, version, auto_update, linux_cmd, windows_cmd, binaries:[{os, arch, file, size, sha256, available}], agents:[DeviceRow], rollout:[{os, stopped, text}]}` (`linux_cmd`/`windows_cmd` empty when the binary is missing; see Agent → one-liners; with `device` the commands include `--device <id> [--node <node>]`, 404 for an unknown device, 400 for an agent; `agents` = all agent devices incl. attached ones)
- `POST /api/agents/key` → `{enroll_key}` (rotate)
- `GET /api/anomalies?days=` (1–180, default 7) → `{last, series, total, anomalies:[{id, device_id, device, check_key, check_name, metric, label, instance, unit, kind, started, ended, value, usual, high, gone?, analysis?:{id, state, text?, error?, …}}], capped?, ai}`
  (`ai`: an analysis can be started now).
- `GET /api/ai` → `AIStatus` `{visible, token?, seen?, connected, version, provider, region, models, ready, problem?, limit, month, total, review?:{id, text, from, to, refs:{F1:{text, link}}, …}, review_run?}`;
  `GET /api/ai/preview?anomaly=` (or `?alert=`, `?review=1`) → the request as it would be sent, nothing is sent; `POST /api/ai/analyses {preview}` sends it (409 with the
  reason: limit, add-on away, preview too old); `GET /api/ai/analyses?before=` → `{analyses, more}` (50 per page, without the texts of the request),
  `GET /api/ai/analyses/{id}` with all texts; `POST /api/ai/token` → `{token, https, fingerprint?}` (once, replaces the old one), `DELETE /api/ai/token`.
- `GET /api/settings` → `{general:{instance, public_url, retention_raw_days, retention_5m_days, retention_1h_days, retention_event_days, retention_alert_days, renotify_hours, notify_delay_min}, notify: notify.Settings (redacted), thresholds:[Threshold], threshold_profiles:[{id, name, thresholds:[Threshold]}], defaults:[Threshold], central:{enabled, url, has_token, interval}, agent:{auto_update, windows_services:[string], linux_services:[string], event_rules:[EventRule], event_ignore:[EventIgnore]}, updates:{windows, linux, proxmox}, sessions:{idle_minutes, max_hours}}` (`sessions`: 0 = never, else 5–1440 minutes and 1–720 hours, the idle time shorter than the maximum; `updates`, default all true: whose OS update checks are monitored – `UpdateSettings.watches`; a source that is off has its `updates` / `pve:updates:<node>` checks dropped on ingest, saving drops the current ones and ends their alerts without notification, and `AgentReply.skip_updates` stops the search on the agent; firmware checks are not affected; service lists: names or patterns, ≤ 200 entries of ≤ 256 characters, never `null`; `event_rules` holds only changed built-in and own central rules – the UI edits them through `/api/eventlog`)
- `PUT /api/settings` (same shape; missing sections unchanged) → same as GET. `threshold_profiles` replaces the whole
  list: a profile without `id` gets one, names are required, unique (case-insensitive) and ≤ 60 characters (errors
  `threshold_profiles.N.name`, `threshold_profiles.N.thresholds.M.field`), at most 50; devices of a removed profile
  lose it (`threshold_profile` cleared). A device saved with an unknown profile → 422 `threshold_profile`.
- `POST /api/settings/test {notify?}` → `{ok}` (unsaved form values; missing secrets from the store); `POST /api/settings/telegram/chats {token?}` → `{chats}`
- Microsoft 365 for mails: `POST /api/settings/graph/setup {limited}` and `POST /api/settings/graph/signin {graph_tenant, graph_client}` → `{code, url, minutes}` to type in at Microsoft;
  `GET /api/settings/graph/signin` → `{waiting | making | done, notify?}` (asked every 3 s, only by who began; 409 nothing to wait for or expired, 502 refused by Microsoft); `DELETE` signs the person out
- `GET /api/tokens` → `{tokens:[{id, name, prefix, created, last_used}]}`; `POST /api/tokens {name}` → `{token, …}` (plain token only once); `DELETE /api/tokens/{id}`
- `GET /api/users` → `{users:[{id, username, role, created, last_login, passkeys, totp, me}]}` (administrators only, as all of
  these); `POST /api/users {username, password, role}`, `PUT /api/users/{id} {role}`, `POST /api/users/{id}/password
  {password}`, `DELETE /api/users/{id}/passkeys`, `DELETE /api/users/{id}/totp`, `DELETE /api/users/{id}` → the new list (409 for the own account and the last
  administrator)
- `POST /api/account/password {old, new}` → `{ok}` (own account, every role)
- Two-factor sign-in of the own account (every role): `GET /api/account/totp` → `{enabled, recovery_left}`; `POST
  /api/account/totp/begin {password}` → `{id, secret, uri, qr}` (`uri` = `otpauth://…`, `qr` = PNG data URL; 409 when
  it is on); `POST /api/account/totp {id, code}` → `{codes}` (the recovery codes, only this once; 422 `code`, 409 set-up
  unknown or after 5 wrong codes); `POST /api/account/totp/recovery {password}` → `{codes}` (409 when it is off); `POST
  /api/account/totp/disable {password}` → `{enabled, recovery_left}`. Wrong password: 422 `password`.
- `GET /api/passkeys` → `{passkeys:[{id, name, rp_id, created, last_used}], self_signed}` (own account only); `POST
  /api/passkeys/begin {name, password}` → `{id, options}` (`PublicKeyCredentialCreationOptions`; 422 `name`/`password`, 409
  as above); `POST /api/passkeys {id, credential}` → the passkey; `DELETE /api/passkeys/{id}` → `{ok}`
- `GET /api/system` → `{version, instance, started, db_size, devices, series, data_dir, demo}`

Agent endpoints (no session; TLS):
- `GET /agent/install.sh`, `GET /agent/install.ps1` – templates filled with server URL
- `GET /agent/download/{os}/{arch}` – binary; `GET /agent/version` → `{version, binaries:[…]}`
- `POST /agent/v1/register` (AgentRegister) → AgentRegistered (401 on wrong key; 400 with a German message for a bad `device_id`/`node`; 429 after 300 registrations per address or 5 per agent within an hour, `quota.go`)
- `POST /agent/v1/report` (`Authorization: Bearer <token>`, AgentReport) → AgentReply

External API (`Authorization: Bearer <api token>`, read-only):
- `GET /api/v1/summary` → Summary
- `GET /api/v1/devices` → `{devices:[DeviceSummary]}`
- `GET /api/v1/devices/{id}` → `{device: DeviceSummary, checks:[CheckStatus], rules:[CheckRule]}`
- `GET /api/v1/alerts?state=active|all&before=&limit=` (default active; `all`: limit default 100, max 1000) → `{alerts}`

Rate limit 60 requests per minute and client (429 with `Retry-After: 60`); 401 with `WWW-Authenticate: Bearer` without or with a wrong token. Tokens start with `pk95_`.

Central push (settings.central): every `interval` minutes `POST <url>` with Summary JSON and
`Authorization: Bearer <token>`; failures become a warning event (once, not every time; without the URL, whose query may hold a secret).
The body also has `central: {accept, rev, local}` (`model.CentralReport`). A 2xx answer may hold
`thresholds: {rev, list}` (`core/central.go` `takeCentral`): validated, stored under the setting key
`central_thresholds` with the address, used by `Settings.SharedThresholds` only while the push is enabled, the option
is on and the address has the same origin. A changed list triggers the next push at once, which reports the new `rev`.

## Agent

- Binary `pk95agent` (linux/amd64, linux/arm64, windows/amd64; CGO-free). Config JSON: Linux
  `/etc/pk95agent/agent.json`, Windows `C:\ProgramData\PK95Agent\agent.json` (`server`, `token`,
  `device_id`, `fingerprint`, `insecure`, `interval`, `services`, `watch_auto_services`,
  `ignore_services`, `central_services`, `skip_updates`, `event_rules`, `event_ignore`); every command takes `--config PATH`.
- Services (`agent/filter.go` `pickServices`, the same on Windows and Linux): entries of the device's
  `services` without `*` are required names (must exist and run; keyed `svc:<configured spelling>`, crit "Dienst
  nicht gefunden" when missing, never ignored). Entries with `*` and every entry of `central_services` (the
  server's `settings.agent.windows_services` / `linux_services` for the agent's OS, sent with every reply) are
  optional: they pick each matching service (case-insensitive glob on the name, the name without `.service`, or
  the display name/description) that runs or starts automatically (Windows: start type automatic without
  triggers; Linux: unit file enabled), minus `ignore_services` (names or patterns); keyed `svc:<name>` (Linux
  without `.service`). Within the first 10 minutes after boot a picked optional service that does not run yet is
  unknown ("startet nach dem Systemstart noch"). Linux reads `systemctl list-units --type=service --all` and
  `list-unit-files --type=service` only when there is a pattern or central entry.
- System logs (`internal/eventrules`, `agent/eventlog_windows.go`, `agent/eventlog_linux.go`): every reply carries
  the effective `event_rules` (of the agent's OS) and the `event_ignore` exceptions (Windows and Linux agents;
  empty lists otherwise). Linux (systemd hosts only): one `journalctl -o json --no-pager -r -n <max>
  --since=@<unix> …` per rule – `_TRANSPORT=kernel` for kernel rules (not `-k`: it implies the current boot and hides
  the errors before a crash), `-p 0..<lowest wanted>`, and without patterns the sources as
  `SYSLOG_IDENTIFIER=` / `_SYSTEMD_UNIT=` matches joined by `+`; text filters add `--grep=<alternatives>
  --case-sensitive=false` (journalctl without pattern support is asked again without it; exit 1 without output =
  no entries). `agent.parseJournal` reads the JSON lines (`_TRANSPORT=kernel` → log kernel; source =
  SYSLOG_IDENTIFIER or `_COMM`; unit = `UNIT` of systemd's own messages, else `_SYSTEMD_UNIT`). Windows: The agent queries
  every 5 minutes in the background (retry 2 min, timeout 3 min, at once when the rules change): one
  `Get-WinEvent -LogName <log> -FilterXPath <xpath> -MaxEvents <max>` per rule and log (the queries go through a
  temporary JSON file; logs missing on the host are skipped, "no events" is no error). The XPath narrows by
  provider (left out with patterns, quotes of both kinds or more than 22 terms), EventID, Level and
  `timediff(@SystemTime)`; max = 3 × count, 100…500. Messages are read for the newest 10 events per log, for all
  when the rule or an exception filters by text. Each report evaluates the cached results with the current rules
  and exceptions (`eventrules.Evaluate`), so a new exception counts with the next report.
- A restart for a self-update ends the Windows service with exit code 3 (the recovery action starts the new
  binary), which the service manager logs as 7031 "terminated unexpectedly". The agent records the time in
  `self_restarts` (config, last 5) and drops 7031/7034 events of its own service (`ServiceDisplayName`) within
  −5…+120 s of such a restart before the rules count (`agent/selfrestart.go`).
- Install: `pk95agent install --server URL [--key KEY] [--fingerprint SHA256] [--insecure] [--device ID [--node NODE]]`,
  the key preferably in the environment variable `PK95_ENROLL_KEY` (unset after reading; a command line is
  readable by every local account). With the old config of the same server it sends the old token: a
  registration for a known agent ID without the device's token is refused (`InputError`) unless
  `rebind_until` is in the future. `--device` follows the rules of `Attach` (attachable parent, not attached itself,
  no children of its own, one agent per node). On Windows `secureDir` makes Administrators the owner of the config
  folder and its entries (DACL SYSTEM + Administrators only) and refuses reparse points; `Save` writes a fresh
  temp file (`O_EXCL`)
  (root/Administrator) registers (with `--device`: attached to that device, see "Attached agents"), writes the config, copies itself to `/usr/local/bin/pk95agent` or
  `C:\Program Files\PK95Agent\pk95agent.exe`, installs and starts the service (systemd / Windows
  SCM via kardianos/service; re-install replaces an existing service). `uninstall` removes service,
  config and buffer (Linux also the binary). When an installation fails after the old service was stopped, that
  service is set up again and started (`replaceService`; `install.ps1` also puts the old exe back). `run` = service mode (also usable in the foreground).
  `once` prints one report as JSON (debug, works without registration). `version`.
- TLS: pin the server certificate by SHA-256 fingerprint of the leaf (hex, colons optional) when
  given; otherwise system CAs (or `--insecure`). `http://` servers are accepted with a warning.
- Every interval collect `[]model.Check` (see check keys), POST report. On failure keep reports in
  a ring buffer (max 1440 reports and 32 MiB, oldest dropped first, `buffer.jsonl` next to the config) and send them
  oldest first later with `buffered: true`. Only a refusal of the content drops a report: 413, or 400/422 with the
  server's `{"error"}` body. Everything else (404 of a proxy without its backend, 403, 5xx …) keeps it; 401 slows
  the agent down to 10 minutes.
- Failed probes (`agent/cache.go`, `agent/lastchecks.go`): slow probes run in the background; after an error the last
  good result counts for 3 refresh periods (Docker: not at all), then the error. A missing check would close its
  alert, so the last known checks are then reported unknown without values, SMART disks `unreadable`. The same for the
  parts a working probe could not read (databases and jobs of a SQL Server instance without login, replication
  partners). An agent restarted during the failure does not know them and reports only the error.
- Windows: the probes for Hyper-V, AD, SQL Server, antivirus and disks start together, at most 3 PowerShells at a
  time (all probes share the slots; the timeout starts with the slot). `powershell.exe` and `w32tm.exe` are called by
  their full path in the system directory.
- `disk:<mount>`: read-only mounts are left out, except those seen writable before or writable in `/etc/fstab`: they
  are reported with "Schreibgeschützt eingehängt" (warn) – the kernel remounts a file system this way after an error.
- Files are written to a temp file, synced and renamed (config, buffer, binary). Commands the agent runs may keep
  their output open for at most 5 s after they ended (`runCapped`).
- Self-update when `AgentReply.Update` is set (setting `agent.auto_update`, default on): check the vendor's signature,
  download, verify SHA-256, replace binary, restart. Only over authenticated HTTPS (`Client.Authenticated`: CA or
  fingerprint, not `http://` or `--insecure`), never to an older version (a development build has no order), only from the server's own origin (absolute URLs elsewhere refused,
  redirects only same-origin, at most 5). So an agent that reaches a moved server only through a redirect does not get
  a version that refuses this redirect for its reports (`TestMovedServer`).
- Agent releases (`internal/release`, `cmd/pk95release`; same scheme as PK95 Patch): `agent-release.json` `{product, version,
  released, files:{<file name>:{sha256, size}}}` and `.sig` (base64 Ed25519 over `"pk95monitoring agent release v1\n"` + the exact
  bytes) lie next to the binaries; the server passes both on in `AgentUpdate.manifest` / `signature` and does not check them.
  An agent with `release.Keys` (public keys, comma-separated, built in) installs only what the manifest lists for exactly the
  offered version and its platform, with the same SHA-256; nothing is downloaded before. `Keys` empty = the SHA-256 of the
  server only (builds before a key exists); a key that is set but unreadable refuses everything. The workflow builds the agents
  once (job `agents`), signs them for a tag with the secret `AGENT_SIGNING_KEY` and puts the same files into the image
  (build context `agents` in place of the Dockerfile stage) and the release; key without secret or not matching = the
  release fails, neither = unsigned with a warning.
- Trial of a new version (`agent/trial.go`): the updater keeps the old binary as `<exe>.old` and writes `update.json` next to the
  config (`{exe, from, to, at, starts, failed?, reported?}`) before it replaces the binary. `run` calls `BeginTrial` first: it
  counts the start; the 4th one without a finished trial, or 10 min after a start without a report the server accepted, puts the
  old binary back and starts it. The trial ends with a delivered report ≥ 5 min after the start (`.old` and note removed). The
  old version reports `update_failed {version, error, rolled_back}` once and does not install that version for 24 h. Failed
  installations (signature, download …) are reported the same way without `rolled_back`. `install`/`uninstall` drop the
  note. Agents up to 1.0.0-rc.1 do not write it: no way back for their update.
- Staged distribution (`core/rollout.go`, setting `agent_rollout` `{version, agents:{<device>:{os, offered, since, kept, noted,
  failed}}, open:{<os>:ts}, stopped:{<os>:device name}}`, new for every server version): per operating system 2 agents get the
  offer first (whichever report first), all others when both (fewer agents: all) have reported with the new version for 30 min, or one has
  for a day. A pilot that still runs the old version 15 min after the offer gives its place away, one that stays away keeps
  it. `rolled_back` of a pilot, later of 3 agents, stops the operating system (event "Agents", notified); switching
  `agent.auto_update` off resets the state. Buffered reports get no offer.
- One-liners (`agentdist.Commands`, shown on the Agents page; a missing binary = empty command):
  - Linux: `{ printf "PK95_KEY='%s'\n" '<key>'; curl -fsSL [-k --pinnedpubkey 'sha256//<SPKI>'] '<url>/agent/install.sh'; } | $(command -v sudo) bash -s -- [--fingerprint <hex>] --sha256-amd64 <hex> --sha256-arm64 <hex>`
    (`-k`/pin/fingerprint only for a self-signed certificate; the key line comes first in the script stream, so the
    key is on no command line; `install.sh` still accepts `--key`).
  - Windows: `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "…"` (works pasted into
    cmd.exe or PowerShell, as Administrator): TLS 1.2, for a self-signed certificate a validation
    callback that accepts only the certificate with the fingerprint, then `install.ps1` with
    `-Key`, `-Fingerprint`, `-Sha256`. `install.ps1` hashes and writes the binary from memory (no temp file
    between check and copy) and passes the key to `pk95agent install` in `PK95_ENROLL_KEY`.
- Install scripts (`GET /agent/install.sh|.ps1`, templates in `internal/agentdist`): download the
  right binary from `/agent/download/{os}/{arch}`, verify the SHA-256 passed in the one-liner,
  place it and run `pk95agent install …`. They accept `--device`/`--node` (`-Device`/`-Node`) and pass them on;
  the one-liners for a device (`agentdist.Params.DeviceID`/`Node`) add them.

## Server update

Einstellungen → Aktualisierung (`core/selfupdate.go`). The server asks GitHub
(`/repos/PhilippKuhlmann/pk95monitoring/releases/latest`, User-Agent `pk95monitoring/<version>`, nothing else) every
12 h (switchable, settings key `update_state`) or on request, and writes the event "Version X verfügbar" once.
A container cannot replace itself, so installing goes through the host helper `deploy/updater.sh`:

- `sudo sh updater.sh install [CONTAINER]` (default pk95monitoring) reads the container's `/data` mount, compose
  working dir and service from `docker inspect`, copies itself to `/usr/local/lib/pk95monitoring/`, creates
  `<data>/update/` (owner of the volume, so uid 10001 can write) and the units `pk95mon-update-<container>.path`
  (`PathExists=<data>/update/request.json`) and `.service` (oneshot, 60 min), and writes `helper.json`
  `{version, mode: update.sh|compose, installed}`. `uninstall` removes them.
- "Installieren" (`POST /api/update/install`, only with helper, newer release, nothing running; never in the demo)
  writes `request.json` `{tag, requested}`. The helper removes it, validates the tag (`^v\d+\.\d+\.\d+$`), writes
  `status.json` `{state: running|done|failed, tag, started, finished, code}` and runs `./update.sh <tag>` in the compose
  dir when present (the production server builds from the repository), else `docker compose pull <service>` +
  `up -d <service>` (image `:latest`). It then waits until the container is healthy (at most 10 min, or 3 restarts); in
  compose mode a version that does not start is replaced by the previous image (`docker tag` + `up -d --pull never`,
  code 3; 4 = that failed, too). `helper.json` version 2 stands for this, older helpers set `helper_old`. Output in `update.log`. The helper runs as root but reads, writes and deletes in the update folder only
  as the folder's owner (`setpriv --reuid --regid --clear-groups`, util-linux; `install` requires it): files there
  are written by the container, so links in it must not make root touch host files. The update output goes to a
  root-owned temp file and is copied into `update.log` as the owner.
- The UI polls every 3 s, shows the phase (requested, running, failed with the end of `update.log`), waits through
  the restart and reloads in the new version. `updateTick` (30 s) reports a finished helper run once (key
  `<tag>/<finished>`): "Auf Version X aktualisiert", "Update auf X ohne Wirkung" (done, but the old version runs –
  fixed image tag) or "Update auf X fehlgeschlagen"; the last two are also sent as notifications.
- **Automatic updates** (`core/autoupdate.go`, settings keys `update_auto`, `update_auto_run`; off by default, needs the
  helper): at the planned time (weekdays + local time) `updateTick` asks GitHub and requests a newer version like
  "Installieren". Without an answer it asks again every 30 min for 3 h. Saving the plan during that time does not start
  an update. A version is left to the user after 3 failed runs, at once when it did not start (code ≥ 3) or had no
  effect; the reason is `auto.note` and is sent once per version as a warning.
- CI creates the GitHub release only after the image is on ghcr.io (`release` needs `image`).
- Pre-releases (tag `v1.0.0-rc.1`): GitHub release marked as pre-release (never `releases/latest`), image only as
  `:1.0.0-rc.1`. `model.NewerVersion` (server and agent) orders `rc.N` before the release; other suffixes are ignored.

## Backup and restore

Einstellungen → Sicherung (`core/serverbackup.go`, `internal/backup`, `api/serverbackup.go`).

- **Files:** `<data>/backups/pk95mon-<YYYYMMDD-HHMMSS>-<auto|manual|restore>.tar.gz` (local time, mode 0600), found by name
  only. `manifest.json` comes first (`{format, version, schema, instance, created}`), then `pk95monitoring.db` (`VACUUM INTO`,
  so consistent while running) and `cert.pem`/`key.pem` if there are any. Before writing, 1.5 × the database (+ 64 MiB) must
  be free: a full volume would stop the monitoring itself.
- **Plan:** setting `server_backup` `{enabled, time, keep}` (default on, 03:00, 7; also for existing installations), state
  `server_backup_run`, also kept in memory because the database may be what fails. `serverBackupTick` (30 s) runs it once
  per planned time and makes up for a missed one; not before the setup and not in the public demo. A failure is notified
  once per planned time and tried again after an hour. Only `auto` files are pruned to `keep`, `restore` files to 3: never
  the one just made, and dates in the future (a clock that ran ahead) count as the oldest.
- **After a rollback** the database keeps the newer schema. The manifest has the real one (`Store.Schema`), so an older
  server refuses the file; an event tells it once per rollback (`server_backup_run.newer`).
- **Encryption** (`crypt.go`, `.pk95backup`): `PK95BKP1`, PBKDF2-SHA256 iterations (uint32, 600 000), 16 bytes salt, then
  chunks of 64 KiB sealed with AES-256-GCM. Nonce = chunk number + flag of the last chunk, the header is additional data:
  reordered, changed or cut-off files fail. A backup leaves the server only this way.
- **Restore:** `Stage` unpacks into `<data>/restore.tmp` and checks everything a start needs: known names only, not from
  a newer version, `quick_check`, migration to the current schema, at least one administrator. It ends all sessions and
  drops undelivered notifications. Then the current state is backed up (without that no restore, `core.ErrStateNotSaved` with the
  reason). Only a damaged database (`store.Damaged`) cannot be backed up and is the reason for the restore: `KeepDamaged`
  copies its files as they are to `backups/damaged-<time>`, neither listed nor pruned. `Commit` renames the
  directory to `<data>/restore`. `api.Options.Restart` ends `app.run`, `app.Run` starts it again in the same process, and
  `Apply` moves the files before the database is opened. The old `-wal`/`-shm` go too: they would be replayed into the
  new database. Interrupted, it continues at the next start; the staging directory
  goes last, renamed to `restore.tmp` first. One without `restore.json` is the rest of a finished restore, unless it still has
  a database: then the start fails and says what to do. The certificate is replaced as a pair or not at all, and
  never by an expired one.
- **API:** `GET /api/serverbackup` → `{enabled, time, keep, next, last, error, running, files:[{name, kind, created, size}]}`;
  `PUT` the plan; `POST …/run`; `POST …/files/{name}/download {password, file_password}` (the encrypted file);
  `POST …/files/{name}/restore {password, cert}`; `POST …/restore` multipart with `password`, `file_password`, `cert` = 1 **before**
  `file`; `DELETE …/files/{name}`. `password` is the one of the signed-in account: a stolen session must not be enough for
  all secrets. `POST /api/setup/restore` takes `code` instead, only while there is no account. Uploads are read from the
  connection, not into memory; the timeouts of the server are raised to 2 h for these requests.
- Downloads, deletions and restores are events with account and address.

## Demo mode

`PK95MON_DEMO=1`: `internal/fake.Setup(c)` adds (if not present) a Proxmox cluster backed by
`fakepve` (3 nodes, 13 guests incl. a template and a stopped VM that should run, a replication job (105) that stopped running 5 hours ago, storages, ZFS,
one failing backup), SNMP devices backed by `fakesnmp` (switch with 24 ports + 2 uplinks, 5 without link and 1 disabled, UPS, printer,
Synology NAS; the switch has "Alarm bei Link-Ausfall" for its named ports Gi1/0/1–Gi1/0/6, the free ports at
the end are down and stay ok), a UniFi USW-Pro-24-PoE `demo-unifi` (192.168.10.3, group Netzwerk, profile auto →
unifi; PoE on 12 ports, LLDP neighbors, fans, temperatures; "Alarm bei Link-Ausfall" on 0/13–0/15, 0/24–0/26),
a UniFi UPS 2U `demo-nut` on a `fakenut` server (group Infrastruktur; host/port updated on every start), a Veeam
server `demo-veeam` on `fakeveeam` (jobs with success, warning, failure and a disabled one; a NAS and an S3
repository; config updated on every start), an OPNsense `demo-opnsense` on `fakeopnsense` (group Netzwerk: two WAN gateways, IPsec, WireGuard, CARP master, 3 pending
updates), a Sophos XGS 2100 `demo-sophos` (192.168.10.1, SNMP profile auto → sophos: HA cluster, three IPsec tunnels, Web
Protection ending in 20 days), a Securepoint UTM `demo-securepoint` (192.168.10.250, profile auto → securepoint: cluster
master, two IPsec tunnels, three subnet pairs, WireGuard peers, license 120 days), a UniFi Dream Machine Pro `demo-udm` on `fakeunifi` (group Netzwerk: 5 devices, AP "AP Lager" offline, 5 cameras –
"Lager" disconnected, "Parkplatz" not recording –, 89 % recording storage), a Microsoft 365 tenant `demo-m365` on `fakegraph` (group Cloud; Entra Connect, an unverified domain, Entra ID P1 in its grace period, a Copilot trial ending in 9 days, an app secret expiring in 12 days, one expired 3 days ago, an Exchange Online incident), a Dell iDRAC `demo-idrac` on `fakeredfish` (PowerEdge R650: power supply 2 without input, redundancy lost,
an SSD predicting failure), a Proxmox Backup Server `demo-pbs` on `fakepbs` (datastores backup
and offsite – offsite full in 18 days –, a removable datastore usb-wechsel that is not mounted, a namespace, a VM group whose newest snapshot failed verification, a
9-day-old host backup, a failed sync job, a prune job with warnings), guest backups on the shared storage "backup" (VM 106 in no job),
the network scan is simulated (`fake/netscan.go`: the demo servers and SNMP devices as already monitored, plus an
HPE iLO, printers with and without SNMP, a Windows PC and SQL server, a Synology without SNMP, an APC UPS, a UniFi
controller, a Raspberry Pi and a host answering only ping); 7 simulated agents (2 Debian, 4 Windows – sql01 runs SQL Server via `mssql.Checks`: SQL Server 2019 Standard with the
ERP (log backups every 15 minutes), a DMS without log backups, a failing job "DMS-Import" and an out-of-support SQL
Server 2016 Express whose database "Zeiterfassung" is at 84 % of the 10 GB limit; dc01 is the PDC emulator of muster.internal via `addc.Checks`: replication from DC02
fine, from the branch office DC03 failing for 3 hours with error 1722 –, plus `demo-pve1` attached to the cluster as node pve1; the Windows host hv01
runs Hyper-V via `hyperv.Checks`: a replicated DC, erp01 with a 12-day-old checkpoint, sql02 with a replication
warning, print01 off although it starts with the host, an off test VM; one with high disk
usage, one with a stopped service; web01 runs Docker via `docker.Checks`: Nextcloud and Paperless Compose stacks, Uptime Kuma,
a Paperless webserver restarted twice in the last hour and a finished one-off certbot container; rules: `updates` quiet on db01, `disk:/boot*` off on web01; fs01 has a USB disk F: that is attached for the first 2 minutes after the demo start and absent then) reporting through
`core.IngestReport` every 30 s (the Windows ones with update history: fs01 last installed 47 days ago with a
failed update; and with event logs evaluated by the real rules (`fake/events.go`): dc01 failed logons below the
limit and a locked account, fs01 a crashed "Windows Search" service plus DCOM 10016 and Schannel noise), and a net device "Webseite" with HTTP, TCP, ping and two domain checks against local httptest
servers (the demo page also serves an RDAP registry via `netcheck.SetRDAPBootstrap`: muster.example expires in
26 days, muster-shop.example has no date). On the first start two maintenance windows are created ("Patchday Server",
"Neustart Netzwerk"), the dashboards "Hardware-Server", "Netzwerk" and "Störungen", and the status page "IT-Status Muster GmbH" with six services (both maintenance windows announced; past
problems for the history: fs01 down 22 min 5 days ago, the web page down 45 min 3 days ago, the switch down 4 min 2
days ago, a paper jam yesterday). New demo devices are created BackfillDays (7) back, so history and reports
cover the back-filled week. Existing demo databases get new demo devices (keep/import logic keeps user changes). Values
move realistically (sine + noise). Every demo device without history (all on the first start, new ones on later
starts) is back-filled for 7 days so charts show data. `fake.DiscoveryAfter` (3 min) after the start the cluster
gets a new VM 108 "build01" and loses CT 203 "proxy", so the discovery sections have something to show.

### Public demo

`PK95_DEMO=1` (`app.Config.PublicDemo`, `core.Options.Public`) is the demo for the PK95 website: the same simulation,
but visitors can only look. The rules are those of the UI kit ("Demo mode" in PK95 Core's `ui-kit/README.md`).
- Data: a new database in the temp directory on every start (removed at the end, or by the next start), the account
  `demo` instead of a setup code. `fake/public.go` replays the past before the server listens: 30 days of history
  (`store.WriteHistory`, samples get sparser with age), ended problems, problems of different age (`problemAge`: the
  clock of the engine is set back for the first look at a device), an acknowledged alert, a finished network scan, the
  new VM and the vanished container. `demoBackups` lists backups of the server itself (empty files, downloads are locked). Start: about 12 s on a laptop, 110 MiB.
- Lock: `Server.ServeHTTP` asks `demoAllows` before any route; what is not in `demoOpen` (`internal/api/demo.go`) gets
  `403 {"error": "In der Demo nicht möglich."}`. Also locked are reading routes: API tokens, passkeys, accounts, `/agent/*`,
  `/api/v1/*`. `GET /api/agents` shows a placeholder for the enrollment key. The simulated agents call
  `core.IngestReport` directly. The UI shows the refusal as a toast in `api()`.
- Nothing leaves the server: `netguard.Lock()`. Devices have addresses of the sample network that `netguard.Route` leads
  to the simulators, pings are answered by `fake.demoPing`, everything else fails with `netguard.ErrLocked` (also DNS
  and SNMP) and is listed in `netguard.Refused()`. `TestNothingPastTheGuard` finds connections that bypass it.
- The sign-in limit counts only per client, the slow-down per account is off.
- The status pages have the fixed links `/status/demo` and `/status/demo-24h`.

## Web UI notes

- Auto-refresh (`every`: dashboard 15 s, device page and lists 30–60 s) waits while a mouse button or finger is
  down or a dialog is open and retries every second: a redraw between press and release would replace the button
  and swallow the click (a dashboard "Quittieren" that never reached the server).
- Discovery on the device page (list view): sections "Neu gefunden" (new checks, "Alle übernehmen", checkboxes
  with the bulk bar – Überwachen accepts, Nur anzeigen / Ausblenden set rules and accept) and "Verschwunden"
  ("Entfernen" / "Alle entfernen") come first. The mode menu of a new check has no current mode; a pick also
  accepts it. The device form has "Neue Dienste automatisch überwachen" (`auto_accept`).
- Device page, tab "Übersicht", view "Liste" (default; the choice is kept in localStorage `pk95mon-ckview`):
  one table row per check (checkbox, state, name, one-line summary built from metrics/facts/message, 6 h
  sparkline, since, mode button) in sections by mode – "Überwachte Dienste", "Nur Anzeige", "Ausgeblendet" –
  with group headings (the checks of attached devices among them, see "Attached agents"). A search field and "Auffällig" filter rows client-side; the
  checkboxes (row, group, section) feed a sticky bar that sets Überwachen / Nur anzeigen / Ausblenden for all
  checked checks (pattern rules where a whole key family is checked, exact rules otherwise).
- Acknowledging ("Quittieren", `POST /api/alerts/{id}/ack`): on the check page (head button, "Quittiert von …"
  line), in the device's service list (tag "quittiert", bulk bar "Quittieren" for checked checks with an open
  unacknowledged alert), next to the mode button of every check with an open unacknowledged alert on the device
  page (✓ button `ckAlerts`/`ackBtn` keyed by check uid, cards, tables and list), on the dashboard and
  on the alerts pages. Every one opens `ackDialog`: how long ("Bis es schlimmer wird", 1 Tag, 1 Woche, 30 Tage,
  "Bis …" with date and time) and a note (`Alert.AckUntil`, `Alert.AckNote`; shown with the dashboard line, the
  tag title, the alerts table, the check page and the "Alarm quittiert" event). An acknowledged alert gets no
  reminders (re-notify) until it gets worse: an escalation warn → crit clears the acknowledgement, a timed one
  too (`Store.UnackAlert`), and notifies. Rising error counters do the same at the same severity
  (`errorCounters` in `core/losses.go`: `disk.reallocated/pending/uncorrectable/media_errors`, `zfs.errors`, while
  above their threshold): `Alert.Counters` keeps what was last reported or acknowledged, a higher value reports
  again ("Medienfehler von 1 auf 5 gestiegen"), at most once an hour. `expireAcks` (every tick, before `renotify`) ends timed ones at
  `AckUntil`: the alert is open again, colours its device, logs and notifies "Quittierung abgelaufen: …" (not
  while the device is muted). The bell counts
  open alerts nobody acknowledged. The check keeps its state but gets `CheckStatus.Acked`: it counts as ok for the
  device state, the device message and the check counts (`CheckCounts.Acked` = how many), and shows a green
  "Quittiert" pill. `POST /api/alerts/{id}/unack` takes it back ("Aufheben"); both log an event ("Alarm
  quittiert" / "Quittierung aufgehoben" with the user). Alerts page tabs: Offen (`?state=open`), Quittiert
  (`?tab=acked`, `state=acked`, with who/when and "Aufheben"), Verlauf; the overview lists the open ones and
  links the acknowledged ones.
- Alerts table (`alertsTable`, also in the device tab and on the check page): the look of the dashboard table. Offen and
  Quittiert load every alert, grouped Offline, Kritisch, Warnung, newest first within a group; the history is grouped
  by the day an alert began, with period and duration, in pages of 100 (`pagedList`; "Zum Datum" jumps to a day, the
  address keeps the page, only the first page refreshes itself). An ended alert is shown as it was at its worst. On the
  alerts page the list scrolls inside the table, on narrow screens the page does.
- Retention of events (default 180 days, 7 to 3650) and ended alerts (400 days, 90 to 3650: the status page and the
  monthly report need them) is set under Einstellungen → Allgemein and applied hourly (`Core.prune`).
- Events page (`eventsTable`): the same table by day, in the same pages, with all levels, "Ab Warnung" or "Nur Kritisch"; a line with details or
  a long text opens on click and stays open across the refresh every 30 s.
- Layout: `.wrap` max 1600 px, centred (as in ProxBackup).
- Reports `/reports` (`GET /api/report?from=&to=`, unix seconds, default the last 30 days, at most 400 days; also
  `GET /api/v1/report` for API tokens; `core.Report`): from the alerts in the period – availability per device
  = share of its covered time (from its creation) without a reach alert and without an impairment, outages
  (count, total, longest), `impaired`/`impairments` (critical time of business-critical checks while reachable,
  `Alert.CritSpan`, not `crit_threshold`), `notes` (all other alerts: warnings, critical values above a threshold,
  checks that are not business-critical – they never lower the availability), alerts, problem time (union of the
  other checks' alerts) and per check `critical`, `counted` (critical time that lowered the availability), alerts,
  crit/warn time (the rest of the alert a warning) and longest alert, counted first. Guests (`model.GuestCheck`:
  `pve:vm:`, `pve:ct:`, `hv:vm:`, `docker:ct:`, `unifi:dev:`) are rows of their own (`guest` = check key, `host` = device name,
  `id` = device; those the device has now and those with alerts): the critical time of a business-critical guest
  by itself is its outage, the host row leaves guests out. Rows least available first, totals weighted by covered
  time. A problem that begins during a maintenance raises no alert and counts as available; an alert open when it starts keeps
  counting. Devices that are disabled now or have `no_alerts` are left out with their guests, for the whole period
  (nothing says whether they were available); `left_out` counts them. Business-critical
  (`model.Device.Critical`): nothing of a test system (`Device.Test`, "Testsystem" in the device form and in the
  report details, which also toggle a guest's `Impact`), else `Device.Impact` (`[{match, impact}]`, match like a check rule, impact `high` or `low`;
  validation `impact.N.match` / `impact.N.impact`, ≤ 200), else by kind (`DefaultCritical`): reach, interfaces,
  services, systemd, AD, SQL Server instances (not databases and jobs), Hyper-V host and VMs, Docker and containers,
  PVE cluster/nodes/guests/HA/Ceph, Redfish volumes, UniFi WAN and devices, OPNsense gateways/VPN/services,
  Microsoft service health, SNMP ports and RAID, network checks except TLS and domain. `GET /api/devices/{id}`
  adds `critical_default` (check key → bool) for the setting on the check page. Periods: 7 days, 30 days, this month, last month, custom days (`?p=…&from=&to=`).
  "Drucken / PDF" prints a clean report (print CSS: no navigation, details of every device with problems).
- Monthly report (`core/report_mail.go`, settings `report: {enabled, mail_to}`): from the 1st of a month at 06:00
  local time (checked hourly) the report of the previous month is mailed once (setting `report.last` = "YYYY-MM"; in the background, never two at a time)
  the way the notifications are (SMTP or Microsoft 365) – also when mail notifications are off – to `report.mail_to` (empty
  = `notify.mail_to`): facts (period, availability, devices, outages, impairments, notes), the devices with outages,
  impairments or notes,
  a CSV of all devices (semicolons, decimal commas, BOM). `GET /api/report/mail?month=YYYY-MM` shows the mail as a
  page (default last month), `POST /api/report/send {month?}` sends it now (502 with the error of the mail server; only
  the previous month sets `report.last`). Recipients the server refuses do not stop the mail (`notify.Rejected`, counts as
  sent). Events "Monatsbericht verschickt" / "Monatsbericht nicht verschickt" / "Monatsbericht nicht an alle verschickt". Saving `enabled` needs a way to send (`notify.Settings.MailReady`) and a
  recipient.
- Page `/screen` (`screenPage`): no menu, no session. A network map that is the only tile fills the screen, whatever the size of its tile; from top to bottom it scrolls when the whole picture would be too small to read (`netMapMore`). Lays the dashboard out in its usual size on a page as wide as the shape
  of the screen asks for (at least 960 px) and scales it to fit; one that would need more than 2200 px is laid out on
  1700 px (one with a map from left to right only above 3000 px, and small enough for the whole map) and scrolls down by itself (Web Animations on `.scr-roll`, the next dashboard waits for a full pass); a tile with more problems than fit turns
  its pages every 10 s (the dashboard stays until the last one); with several dashboards the bar at the top counts down to the next one; events only show the latest; reads every 60 s, keeps the last values when the server
  is away ("Nicht live" after 150 s) and reloads itself when the version of the server changes. `/screens` lists the screens.
- Pages `/dashboards` and `/dashboards/<id>` (nav "Dashboards", refresh every 60 s, last one in `pk95mon-board`): tabs per
  dashboard, tiles lie freely on the grid (`.board.free`); below 720 px of its own width they follow each other by place.
  "Bearbeiten" shows the tools of each tile (move, duplicate, edit, remove); tiles are dragged with pointer events, resized
  at the corner, or both with the arrow keys on the move button (Shift = size). The others make room (`settle`), gaps stay
  until "Lücken schließen" (`closeGaps`). Every change is saved at once, places without drawing the page again
  (`saveLayout`). A clock shows the time of the browser and "Live" while the values were read within 150 s.
  `tileDialog` has a live preview, `drawTile` draws a tile. A scale (`tileScales`) is a straight bar per entry with the ranges of a gauge, the
  limits below and a mark that slides to the new value. A gauge (`tileGauges`) is a dial per entry with a needle and
  the green, yellow and red range; the dialog suggests 70/85 °C for temperatures without a threshold. A pie or donut of a percentage is one per entry
  (used/free), of anything else the shares of the sum with the entries beyond eight as "weitere". Colours `.q0`…`.q7`
  (checked for colour blindness in this order) follow the name of an entry, not its rank. New dashboards start empty or
  with a template (`BOARD_TEMPLATES`: `PVE_TILES` for a Proxmox cluster or single servers, `SERVER_TILES`);
  `templateTiles` keeps the tiles that have values for the chosen devices and places them. A Proxmox device with more than
  one node in `cpu.usage` is a cluster.
- Maintenance windows (`internal/core/maintwin.go`, store kind `window`): checked every silence period
  (`applyWindows`, 30 s). While an occurrence runs, every device it applies to – listed devices, devices in the
  folders and subfolders, and agents attached to either – gets `Maintenance{until: end, note: "Wartungsfenster
  „<name>“ – <note>", window, start}` (persisted), unless a maintenance until at least that end runs already.
  Lists, alerts and reports treat it as any maintenance. Saving a window drops the maintenance it set and applies
  the new schedule at once; deleting ends it. Events "Wartungsfenster angelegt/geändert/gelöscht/begonnen
  (n Geräte bis …)/beendet". Page `/maintenance` (nav "Wartungsfenster"): table with schedule, targets, state
  (Läuft bis / Geplant / Aus / Abgelaufen) and next start; dialog with repeat-specific fields, weekday chips and a
  searchable folder/device pick list. The device page head shows the windows of the device.
- Page `/updates` (nav "Updates"): stat tiles (security updates, reboot required, not patched for 35 days, failed
  updates) and the `GET /api/updates` table, filter "Handlungsbedarf" (not ok, reboot, security or failed; stored
  in `pk95mon-upd-filter`) / "Offene Updates" / "Alle"; rows open the check page. "Überwachung einstellen" switches Windows, Linux and
  Proxmox nodes on or off (`settings.updates`) and chooses whether pending updates are an information or a warning for all
  devices; the check page has the same choice for one device ("Offene Updates"). Three levels, made of the thresholds of
  `updates.pending` and `updates.security`, each warn 1 or `disabled` (`updMode`, `setUpdMode`): nothing warns ("Nur Info"),
  only security updates (default), every update. Checks without `updates.security` (firewalls) have the first and the last.
- Page `/eventlog` (nav "Systemprotokolle", refreshes every 30 s unless an input has the focus; rules filterable by
  Windows / Linux, `pk95mon-ev-os`): stat tiles, the rules with an alert ("Auffällig"), the reported
  events (search field, "Ignorieren" opens the exception dialog prefilled with source and ID, scope the device or
  all Windows agents, with a live count of the listed events it would drop), the central rules (active checkbox,
  edit, reset/delete, "Eigene Regel") and all exceptions. The check page of an `ev:` check lists its events with
  "Ignorieren"; the device settings of a Windows or Linux agent have a section "Systemprotokoll" (central rules to switch
  off, own rules, the device's exceptions).
- Page `/backups` (nav "Sicherungen"): stat tiles (failed, warnings, guests without job, ok), the table "Jobs" (state,
  job, source, last run, the last 10 runs as bars like an uptime monitor – green ok, amber warnings, red failed, grey
  without result, empty slots while a job has fewer runs; tooltip time · duration · result; each bar is a button that
  opens `runDialog`: begin, end, duration, result, and for Proxmox the run's guests (`items`, failed first; node column
  when there are several nodes; a hint while the task logs are not read yet), link "Zum Check" – target, next run), filter
  "Handlungsbedarf" (`pk95mon-bak-filter`) / "Alle", table of the other rows of `GET /api/backups` (Veeam and PBS job
  rows are in "Jobs") and the backup targets with
  their fill level and the backup servers (Veeam and PBS; add/edit open the device dialog of their type); refreshes every minute.
  Nav "Sicherungen" after "Updates". Check pages of separate checks except updates lead back to their page, and the nav
  marks that page instead of "Geräte" (`navPath`).
- Page `/expiry` (nav "Ablaufdaten"): stat tiles (expired, next 30 days, certificates and domains, storage running
  full) and the `GET /api/expiry` table (certificates of HTTP(S)/TLS checks and Proxmox nodes, domains, storage
  forecasts "voll in N Tagen"), soonest first. Cards and the storage table show "voll in N Tagen" under the fill level.
- Device list `/devices`: one compact row per device – state, name (+ attached agents) with address and type
  below and the first problem in one line (full text as tooltip), check counts with the last contact,
  CPU/RAM/disk bars, "Jetzt prüfen"; the whole row opens the device (edit and delete are on the device page).
  Phones get a card per device (name and state, checks, three small bars).
  The list is always a folder tree built from the groups: folders first, then their
  devices, "Ohne Ordner" last (only when folders exist); a folder row shows its device count and the crit/warn
  and unknown counts of everything below, toggles open/closed (closed folders in `pk95mon-folders-closed`; a search or a
  state/type filter opens all, the filtered folder and its parents stay open) and has a
  rename button (dialog: `/` moves it, an existing folder is merged, the toast names the rules, maintenance windows,
  status pages and dashboards changed along). Checkboxes appear only after "Auswählen" (administrators; a click
  on a row then selects it instead of opening the device, a folder selects everything below, "Fertig" ends it) and feed the
  sticky bar "In Ordner verschieben" (suggests existing folders) and "Abhängigkeit setzen". The folder filter matches a folder and its subfolders.
- Dropdown menus: no native menu anywhere. `watchFields` turns every `<select>` that appears into a `searchSelect` (button
  and list in the design; the hidden select stays the value and dispatches `input` and `change`; a search field from 9
  options on; arrows, Home/End, letters, Enter, Escape) and every `<datalist>` into suggestions (`suggestInput`). New forms
  just use `<select>` or `list=`. Date and time inputs keep the picker of the browser.
- Page `/thresholds` "Schwellwerte" (nav "Einrichtung", after Netzwerk-Scan): panel "Benachrichtigung"
  (`general.notify_delay_min`, `general.renotify_hours`), "Alle Geräte" (the global thresholds editor and the
  built-in defaults), "Profile" (one collapsible card per threshold profile: its devices as links, "Geräte zuordnen"
  dialog with search and "Alle angezeigten auswählen", rename, delete, its thresholds editor with the preview limited
  to its devices – created when the card is opened) and "Eigene Werte einzelner Geräte" (every own threshold of a
  device; "Übernehmen" → menu "Alle Geräte" / "Profil „…“" → confirmation → `/api/thresholds/promote`). The device
  settings choose the profile (`threshold_profile`, a `searchSelect`); the check page names the source of a limit
  ("Dieses Gerät", "Profil „…“", "Alle Geräte", "Standard").
  `/settings#thresholds` (old links) leads there. The metric of a threshold row is picked in `searchSelect` (styled
  dropdown with a search field over label and key). Under each row (here and in the device settings) `thrPreview`
  draws the history from `/api/thresholds/preview` with the limits of the row (`drawChart` option `thr`: dashed
  lines, the bands beyond them shaded; for "unterhalb" the axis ends at 3× the highest limit, higher values cut off
  and noted), a legend with the worst state each series would have reached (bucket min/max, without "Anzahl") and
  a summary. Typed limits redraw at once; metric, instance, "unterhalb" and the range (24 Std. / 7 / 30 Tage)
  reload. Both limits empty: the fallback (placeholders) is drawn and named.
- Settings page `/settings`: one tab per area (`STABS`), the tab in the URL hash – Allgemein (instance, data
  retention; system info), `#notify` Benachrichtigungen, `#agents` Agents
  (auto-update, central service lists), `#api` API-Zugriff (API tokens, central push), `#users` Benutzer
  (accounts and roles), `#account` Mein Konto (passkeys, two-factor sign-in, password). Other roles only see their account there („Mein Konto“). All panes are rendered at once and toggled, so every form keeps its own save button.
- Device page, tab "Übersicht", view "Kacheln": every check as a card (name, primary value, second line, usage bar, 6 h
  sparkline from `GET /api/devices/{id}/sparks`, reason), grouped as before; attached agents get their own
  card section (sparks requested with the agent's id). Proxmox nodes, guests and storage, switch ports and
  toner stay tables/lists with a sparkline column. Sparks are cached per device for about a minute (one
  request per device and attached agent per refresh). Tab "Alle Diagramme" = the former chart tab.
- Check page, "Was bedeutet das?" (`EXPLAIN` per metric, `EXPLAIN_CHECKS` for states without a metric): for a
  warn/crit check every metric over its effective threshold gets what it measures, why it matters and what to do
  (commands with the disk, pool or service filled in); without such a metric the matching check explanation
  (service stopped, SMART FAILED, pool degraded, …). The other metrics' explanations are folded below.
  Reasons leave out a "node/device" instance the check name already holds ("Platte sdc (pve3)").
- Check page `/devices/<id>/checks/<key>`: every card and table row (incl. each switch port) opens it. Header
  with back link (attached agent: the parent, sub line "über Agent <name>"), mode menu, for disks the menu "Fest eingebaut" /
  "Wechseldatenträger" / "Wechseldatenträger – Fehlen melden" (`Device.Removable`) and "Jetzt prüfen"; current value; one chart
  per metric of the check (pairs like rx/tx and used/total share one) for 1 h … 1 y via `/series` + `/metrics`
  (fill levels with a forecast continue as a dashed line, see "Storage forecast"; not in a zoomed window);
  the legend shows the last value and the average over the window shown (mean of the points; `NO_AVG`: none for ages,
  running counters, totals and status codes), also on the chart tab; up to three averages (`MAX_AVG_LINES`) are drawn
  as dotted lines, too (up to now; not for a steady value, whose line it would only cover);
  where two charts fit side by side, a button gives one the full width and 400 px height (`.chart-panel.wide`;
  remembered per metric in `localStorage` `pk95mon-wide`), also on the chart tab;
  charts here and on the device's chart tab zoom by dragging over them (mouse/pen, not touch), "+"/"−" or a
  double click; while zoomed the bar offers earlier/later (half a window), zoom out (double span), "Zurück"
  (zoom history, back to the preset) and "Zeitraum …" (from/to as dates); zoomed windows are not persisted
  and not refreshed; a check without any stored series (states only, a medium never attached) has no
  section "Verlauf" (it appears with the first stored values);
  values and facts; effective thresholds; alert history (`/api/alerts?device=<id>&state=all`, filtered by key).
- Device types in the UI: Proxmox VE, Agent, SNMP, Netzwerk, "USV (NUT)".
