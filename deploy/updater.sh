#!/bin/sh
# PK95 Monitoring – update helper on the Docker host.
#
# "Einstellungen → Aktualisierung → Installieren" in the web UI writes update/request.json into
# the data volume of the container. A systemd path unit on the host notices the file and runs
# this script, which updates the container – with ./update.sh <tag> when the compose directory
# has one, otherwise with "docker compose pull" and "docker compose up -d" – and reports back in
# update/status.json and update/update.log. The container itself needs no access to Docker.
# Automatic updates use the same request.
#
# Afterwards it waits until the new version runs (health check of the image). If it does not
# start, the previous image is started again, so a broken release does not stop the monitoring.
#
#   sudo sh updater.sh install [CONTAINER]     set up the units (default container: pk95monitoring)
#   sudo sh updater.sh uninstall [CONTAINER]   remove them
#   updater.sh run CONTAINER DATA DIR SERVICE  called by systemd
#
# The container owns the data volume, so it could place symlinks there. Every file access in
# the volume therefore runs with the uid/gid of the volume's owner (setpriv), never as root:
# a planted link can only reach what the container could reach anyway.
set -eu

LIB=/usr/local/lib/pk95monitoring
UNITS=/etc/systemd/system

die() { echo "updater: $*" >&2; exit 1; }

inspect() { docker inspect -f "$2" "$1" 2>/dev/null || true; }

owner_of() { # sets OWNER_UID/OWNER_GID to the owner of the data directory, OWNER_DIR to it
	OWNER_DIR="$1" OWNER_UID=$(stat -c %u "$1") OWNER_GID=$(stat -c %g "$1")
}

# asowner runs a command as the owner of the data directory (the container's uid), inside that
# directory: paths are relative to it. The owner may not pass the directories above it (a named
# volume lies under /var/lib/docker, mode 0710 root), so root changes into it first.
asowner() {
	(cd "$OWNER_DIR" && setpriv --reuid="$OWNER_UID" --regid="$OWNER_GID" --clear-groups -- "$@")
}

install_units() {
	container="${1:-pk95monitoring}"
	[ "$(id -u)" = 0 ] || die "bitte mit sudo bzw. als root ausführen"
	command -v docker >/dev/null || die "docker nicht gefunden"
	command -v systemctl >/dev/null || die "systemd nicht gefunden"
	command -v setpriv >/dev/null || die "setpriv nicht gefunden (Paket util-linux)"
	data=$(inspect "$container" '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}')
	[ -n "$data" ] || die "Container $container nicht gefunden oder ohne /data – läuft er?"
	dir=$(inspect "$container" '{{index .Config.Labels "com.docker.compose.project.working_dir"}}')
	service=$(inspect "$container" '{{index .Config.Labels "com.docker.compose.service"}}')
	[ -n "$dir" ] && [ -n "$service" ] || die "$container wurde nicht mit docker compose gestartet"
	mode=compose
	[ -x "$dir/update.sh" ] && mode=update.sh

	mkdir -p "$LIB"
	cp "$0" "$LIB/updater.sh"
	chmod 0755 "$LIB/updater.sh"
	# the container (uid 10001) writes the request; the directory belongs to it
	owner_of "$data"
	asowner sh -c 'mkdir -p "$1" && chmod 0755 "$1"' sh update

	unit="pk95mon-update-$container"
	cat >"$UNITS/$unit.path" <<EOF
[Unit]
Description=PK95 Monitoring: update request of $container

[Path]
PathExists=$data/update/request.json
Unit=$unit.service

[Install]
WantedBy=multi-user.target
EOF
	cat >"$UNITS/$unit.service" <<EOF
[Unit]
Description=PK95 Monitoring: update $container

[Service]
Type=oneshot
ExecStart=$LIB/updater.sh run "$container" "$data" "$dir" "$service"
TimeoutStartSec=60min
EOF
	printf '{"version":2,"mode":"%s","installed":%s}\n' "$mode" "$(date +%s)" |
		asowner sh -c 'umask 022; cat >"$1.tmp" && mv -f "$1.tmp" "$1"' sh update/helper.json
	systemctl daemon-reload
	systemctl enable --now "$unit.path" >/dev/null
	echo "Eingerichtet für $container ($mode in $dir). Updates lassen sich jetzt im Monitoring unter Einstellungen → Aktualisierung installieren."
}

uninstall_units() {
	container="${1:-pk95monitoring}"
	unit="pk95mon-update-$container"
	systemctl disable --now "$unit.path" >/dev/null 2>&1 || true
	rm -f "$UNITS/$unit.path" "$UNITS/$unit.service"
	systemctl daemon-reload
	data=$(inspect "$container" '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}')
	if [ -n "$data" ]; then
		owner_of "$data"
		asowner rm -f update/helper.json || true
	fi
	echo "Entfernt für $container."
}

status() { # state tag started [finished code]
	printf '{"state":"%s","tag":"%s","started":%s,"finished":%s,"code":%s}\n' "$1" "$2" "$3" "${4:-0}" "${5:-0}" |
		asowner sh -c 'umask 022; cat >"$1.tmp" && mv -f "$1.tmp" "$1"' sh update/status.json
}

wait_ready() { # container – until it is healthy; fails when it keeps restarting or takes 10 minutes
	waited=0
	while [ "$waited" -lt 600 ]; do
		state=$(inspect "$1" '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.RestartCount}}')
		restarts="${state##* }"
		[ "${restarts:-0}" -ge 3 ] && return 1
		case "$state" in
		"running healthy "*) return 0 ;;
		"running none "*) [ "$waited" -ge 30 ] && return 0 ;; # image without a health check
		"exited "* | "dead "* | "") [ "$waited" -ge 30 ] && return 1 ;;
		esac
		sleep 5
		waited=$((waited + 5))
	done
	return 1
}

compose_update() { # container service – pull, start, and go back when the new version does not start
	old=$(inspect "$1" '{{.Image}}')
	ref=$(inspect "$1" '{{.Config.Image}}')
	docker compose pull "$2" || return 1 # nothing changed yet
	if docker compose up -d "$2" && wait_ready "$1"; then
		return 0
	fi
	echo "--- Die neue Version startet nicht. Letzte Zeilen ihres Protokolls:"
	docker logs --tail 30 "$1" || true
	if [ -z "$old" ] || [ -z "$ref" ] || [ "$old" = "$(inspect "$1" '{{.Image}}')" ]; then
		return 1
	fi
	echo "--- Zurück zur bisherigen Version ($old)"
	if docker tag "$old" "$ref" && docker compose up -d --no-build --pull never "$2" && wait_ready "$1"; then
		echo "Die bisherige Version läuft wieder. Die Datenbank bleibt, wie sie ist; hat das Update sie umgebaut, liegt ihr Stand davor im Datenordner als pk95monitoring.db.bak."
		return 3
	fi
	echo "Auch die bisherige Version startet nicht."
	return 4
}

run_update() {
	[ $# -eq 4 ] || die "Aufruf: updater.sh run CONTAINER DATA DIR SERVICE"
	container="$1" DATA="$2" dir="$3" service="$4"
	owner_of "$DATA"
	req=update/request.json
	asowner test -f "$req" || exit 0
	tag=$(asowner sh -c 'sed -n "s/.*\"tag\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$1" | head -n 1; rm -f "$1"' sh "$req")
	started=$(date +%s)
	if ! printf '%s' "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
		status failed "invalid" "$started" "$started" 2
		exit 1
	fi
	status running "$tag" "$started"
	out=$(mktemp) # root's own file outside the volume; copied into update.log as the owner
	cd "$dir"
	code=0
	if [ -x ./update.sh ]; then
		{ ./update.sh "$tag" && wait_ready "$container"; } >"$out" 2>&1 || code=$?
	else
		compose_update "$container" "$service" >"$out" 2>&1 || code=$?
	fi
	asowner sh -c 'umask 022; cat >"$1.tmp" && mv -f "$1.tmp" "$1"' sh update/update.log <"$out" || true
	rm -f "$out"
	if [ "$code" = 0 ]; then
		status done "$tag" "$started" "$(date +%s)" 0
	else
		status failed "$tag" "$started" "$(date +%s)" "$code"
	fi
}

case "${1:-}" in
install) shift; install_units "$@" ;;
uninstall) shift; uninstall_units "$@" ;;
run) shift; run_update "$@" ;;
*) die "Aufruf: updater.sh install|uninstall [CONTAINER]" ;;
esac
