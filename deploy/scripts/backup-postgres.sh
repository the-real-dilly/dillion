#!/usr/bin/env bash
# Dilly Gaming PostgreSQL backups (database "dillygaming": hub accounts, rooms, Dilly Strike
# ranked, Dilly Gone Mad, DillyVerse blocks, Dilly ID accounts + cloud saves, Dilly Exchange market).
#
#   ./deploy/scripts/backup-postgres.sh                     # one backup now (auto-detects where Postgres runs)
#   ./deploy/scripts/backup-postgres.sh --mode compose      # force: native | compose | k8s
#   sudo ./deploy/scripts/backup-postgres.sh --install-timer  # Raspberry Pi / Linux: nightly systemd timer
#   ./deploy/scripts/backup-postgres.sh --list              # show backups on this machine
#
# Each backup is a compressed pg_dump custom-format file plus a .sha256 checksum, checked with
# pg_restore --list before it is kept. Old backups are deleted after --keep-days (default 14).
# Off-site copy: set BACKUP_RCLONE_REMOTE (e.g. "r2:dilly-backups/postgres") and install rclone;
# every new backup is copied there too. Restore with deploy/scripts/restore-postgres.sh.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Repo checkout (for deploy/docker-compose.ha.yml and deploy/.env); the nightly timer passes it in.
ROOT_DIR="${DILLY_REPO_DIR:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

MODE="auto"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dilly-gaming/postgres}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
ENV_FILE="${DILLY_ENV_FILE:-/etc/dilly-gaming/env}"
NAMESPACE="${DILLY_NAMESPACE:-dilly-gaming}"
COMPOSE_FILE="${ROOT_DIR}/deploy/docker-compose.ha.yml"
ACTION="backup"
ON_CALENDAR="${BACKUP_ON_CALENDAR:-*-*-* 04:17:00}"

usage() { sed -n 2,13p "$0"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode) MODE="$2"; shift 2 ;;
    --dir) BACKUP_DIR="$2"; shift 2 ;;
    --keep-days) KEEP_DAYS="$2"; shift 2 ;;
    --env-file) ENV_FILE="$2"; shift 2 ;;
    --namespace) NAMESPACE="$2"; shift 2 ;;
    --install-timer) ACTION="install-timer"; shift ;;
    --list) ACTION="list"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
done

load_env() {
  # Native installs keep credentials in /etc/dilly-gaming/env; compose in deploy/.env.
  local f
  for f in "${ENV_FILE}" "${ROOT_DIR}/deploy/.env"; do
    if [[ -r "$f" ]]; then
      set -a; # shellcheck disable=SC1090
      source "$f"; set +a
    fi
  done
  POSTGRES_USER="${POSTGRES_USER:-dilly}"
  POSTGRES_DB="${POSTGRES_DB:-dillygaming}"
}

detect_mode() {
  [[ "${MODE}" != "auto" ]] && { echo "${MODE}"; return; }
  if command -v docker >/dev/null 2>&1 && docker compose -f "${COMPOSE_FILE}" ps --status running postgres 2>/dev/null | grep -q postgres; then
    echo compose; return
  fi
  if command -v kubectl >/dev/null 2>&1 && kubectl -n "${NAMESPACE}" get pod postgres-ha-0 >/dev/null 2>&1; then
    echo k8s; return
  fi
  echo native
}

# Writes a custom-format dump of the whole database to stdout.
dump_to_stdout() {
  case "$1" in
    native)
      command -v pg_dump >/dev/null || die "pg_dump not found (apt install postgresql-client)"
      if [[ -n "${DATABASE_URL:-}" ]]; then
        pg_dump --format=custom --compress=6 --no-owner --dbname="${DATABASE_URL}"
      else
        PGPASSWORD="${POSTGRES_PASSWORD:-}" pg_dump --format=custom --compress=6 --no-owner \
          -h "${PGHOST:-127.0.0.1}" -p "${PGPORT:-5432}" -U "${POSTGRES_USER}" "${POSTGRES_DB}"
      fi ;;
    compose)
      docker compose -f "${COMPOSE_FILE}" exec -T postgres \
        sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump --format=custom --compress=6 --no-owner -h 127.0.0.1 -U "$POSTGRES_USER" "$POSTGRES_DB"' ;;
    k8s)
      kubectl -n "${NAMESPACE}" exec -i postgres-ha-0 -- \
        sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump --format=custom --compress=6 --no-owner -h 127.0.0.1 -U "$POSTGRES_USER" "$POSTGRES_DB"' ;;
    *) die "Unknown mode: $1 (native | compose | k8s)" ;;
  esac
}

# pg_restore --list must parse the archive; run it wherever pg_restore exists.
verify_dump() {
  local f="$1" mode="$2"
  if command -v pg_restore >/dev/null 2>&1; then
    pg_restore --list "$f" >/dev/null
  elif [[ "$mode" == compose ]]; then
    docker compose -f "${COMPOSE_FILE}" exec -T postgres pg_restore --list < "$f" >/dev/null
  elif [[ "$mode" == k8s ]]; then
    kubectl -n "${NAMESPACE}" exec -i postgres-ha-0 -- pg_restore --list < "$f" >/dev/null
  else
    warn "pg_restore not installed; skipped archive check"
  fi
}

do_backup() {
  load_env
  local mode stamp out tmp
  mode="$(detect_mode)"
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "${BACKUP_DIR}"
  chmod 700 "${BACKUP_DIR}"
  out="${BACKUP_DIR}/${POSTGRES_DB}-${stamp}.dump"
  tmp="${out}.partial"
  umask 077
  step "Backing up database '${POSTGRES_DB}' (${mode}) to ${out}"
  if ! dump_to_stdout "${mode}" > "${tmp}"; then
    rm -f "${tmp}"
    die "pg_dump failed; no backup written"
  fi
  [[ -s "${tmp}" ]] || { rm -f "${tmp}"; die "pg_dump produced an empty file"; }
  if ! verify_dump "${tmp}" "${mode}"; then
    mv "${tmp}" "${out}.corrupt"
    die "Backup failed its archive check; kept as ${out}.corrupt for inspection"
  fi
  mv "${tmp}" "${out}"
  (cd "${BACKUP_DIR}" && sha256sum "$(basename "${out}")" > "$(basename "${out}").sha256")
  ok "Backup written: ${out} ($(du -h "${out}" | cut -f1))"

  if [[ -n "${BACKUP_RCLONE_REMOTE:-}" ]]; then
    if command -v rclone >/dev/null 2>&1; then
      rclone copy "${out}" "${BACKUP_RCLONE_REMOTE}" && rclone copy "${out}.sha256" "${BACKUP_RCLONE_REMOTE}" \
        && ok "Copied off-site to ${BACKUP_RCLONE_REMOTE}" \
        || warn "Off-site copy to ${BACKUP_RCLONE_REMOTE} failed; local backup is still fine"
    else
      warn "BACKUP_RCLONE_REMOTE is set but rclone is not installed; skipped off-site copy"
    fi
  fi

  # Retention: delete local dumps older than KEEP_DAYS, but always keep the newest 3.
  local old
  old="$(find "${BACKUP_DIR}" -maxdepth 1 -name "${POSTGRES_DB}-*.dump" -mtime "+${KEEP_DAYS}" -print | sort)"
  local total
  total="$(find "${BACKUP_DIR}" -maxdepth 1 -name "${POSTGRES_DB}-*.dump" | wc -l)"
  if [[ -n "${old}" && "${total}" -gt 3 ]]; then
    while IFS= read -r f; do
      [[ "$(find "${BACKUP_DIR}" -maxdepth 1 -name "${POSTGRES_DB}-*.dump" | wc -l)" -le 3 ]] && break
      rm -f "$f" "$f.sha256"
      info "Removed old backup $(basename "$f")"
    done <<< "${old}"
  fi
}

install_timer() {
  [[ "${EUID}" -eq 0 ]] || die "Run with sudo to install the systemd timer"
  local svc=/etc/systemd/system/dilly-pg-backup.service tim=/etc/systemd/system/dilly-pg-backup.timer
  install -d -m 0755 /opt/dilly-gaming/bin
  install -m 0755 "${BASH_SOURCE[0]}" /opt/dilly-gaming/bin/backup-postgres.sh
  install -d -m 0755 /opt/dilly-gaming/bin/lib
  install -m 0644 "${SCRIPT_DIR}/lib/common.sh" /opt/dilly-gaming/bin/lib/common.sh
  cat > "${svc}" <<EOF
[Unit]
Description=Dilly Gaming nightly PostgreSQL backup
After=postgresql.service docker.service network-online.target

[Service]
Type=oneshot
Environment=BACKUP_DIR=${BACKUP_DIR}
Environment=BACKUP_KEEP_DAYS=${KEEP_DAYS}
Environment=DILLY_ENV_FILE=${ENV_FILE}
Environment=DILLY_REPO_DIR=${ROOT_DIR}
EnvironmentFile=-/etc/dilly-gaming/backup.env
ExecStart=/opt/dilly-gaming/bin/backup-postgres.sh --mode ${MODE}
Nice=10
IOSchedulingClass=idle
EOF
  cat > "${tim}" <<EOF
[Unit]
Description=Run Dilly Gaming PostgreSQL backup nightly

[Timer]
OnCalendar=${ON_CALENDAR}
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now dilly-pg-backup.timer
  ok "Installed dilly-pg-backup.timer (${ON_CALENDAR} UTC, keeps ${KEEP_DAYS} days in ${BACKUP_DIR})."
  info "Off-site copies: put BACKUP_RCLONE_REMOTE=<remote:path> in /etc/dilly-gaming/backup.env and configure rclone."
  info "Run one now:  sudo systemctl start dilly-pg-backup.service && journalctl -u dilly-pg-backup -n 20"
}

case "${ACTION}" in
  backup) do_backup ;;
  install-timer) install_timer ;;
  list) ls -lh "${BACKUP_DIR}"/*.dump 2>/dev/null || info "No backups in ${BACKUP_DIR} yet." ;;
esac
