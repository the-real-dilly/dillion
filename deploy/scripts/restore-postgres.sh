#!/usr/bin/env bash
# Restores a backup made by backup-postgres.sh into the "dillygaming" database.
# This REPLACES the current tables with the backup's contents.
#
#   ./deploy/scripts/restore-postgres.sh --latest --yes
#   ./deploy/scripts/restore-postgres.sh /var/backups/dilly-gaming/postgres/dillygaming-20261203T041700Z.dump --yes
#   ./deploy/scripts/restore-postgres.sh --latest --mode compose --yes
#
# Steps: checks the .sha256, takes a safety backup of the current database first, stops the
# game backends (native systemd / compose) so nothing writes mid-restore, restores with
# pg_restore --clean --if-exists, then starts them again.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Repo checkout (for deploy/docker-compose.ha.yml and deploy/.env); the nightly timer passes it in.
ROOT_DIR="${DILLY_REPO_DIR:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

MODE="auto"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dilly-gaming/postgres}"
ENV_FILE="${DILLY_ENV_FILE:-/etc/dilly-gaming/env}"
NAMESPACE="${DILLY_NAMESPACE:-dilly-gaming}"
COMPOSE_FILE="${ROOT_DIR}/deploy/docker-compose.ha.yml"
FILE=""
YES=0
SAFETY=1
STOP_SERVICES=1
BACKENDS=(dilly-hub dilly-strike dilly-gone-mad dillyverse dilly-exchange dilly-auth)

while [[ $# -gt 0 ]]; do
  case "$1" in
    --latest) FILE="__latest__"; shift ;;
    --mode) MODE="$2"; shift 2 ;;
    --dir) BACKUP_DIR="$2"; shift 2 ;;
    --env-file) ENV_FILE="$2"; shift 2 ;;
    --namespace) NAMESPACE="$2"; shift 2 ;;
    --yes) YES=1; shift ;;
    --no-safety-backup) SAFETY=0; shift ;;
    --no-stop) STOP_SERVICES=0; shift ;;
    -h|--help) sed -n 2,12p "$0"; exit 0 ;;
    -*) die "Unknown option: $1" ;;
    *) FILE="$1"; shift ;;
  esac
done

[[ -n "${FILE}" ]] || die "Give a backup file or --latest (see --help)"
if [[ "${FILE}" == "__latest__" ]]; then
  FILE="$(ls -1t "${BACKUP_DIR}"/*.dump 2>/dev/null | head -1 || true)"
  [[ -n "${FILE}" ]] || die "No backups found in ${BACKUP_DIR}"
fi
[[ -r "${FILE}" ]] || die "Cannot read ${FILE}"

for f in "${ENV_FILE}" "${ROOT_DIR}/deploy/.env"; do
  if [[ -r "$f" ]]; then set -a; # shellcheck disable=SC1090
    source "$f"; set +a; fi
done
POSTGRES_USER="${POSTGRES_USER:-dilly}"
POSTGRES_DB="${POSTGRES_DB:-dillygaming}"

if [[ "${MODE}" == "auto" ]]; then
  if command -v docker >/dev/null 2>&1 && docker compose -f "${COMPOSE_FILE}" ps --status running postgres 2>/dev/null | grep -q postgres; then
    MODE=compose
  elif command -v kubectl >/dev/null 2>&1 && kubectl -n "${NAMESPACE}" get pod postgres-ha-0 >/dev/null 2>&1; then
    MODE=k8s
  else
    MODE=native
  fi
fi

if [[ -f "${FILE}.sha256" ]]; then
  (cd "$(dirname "${FILE}")" && sha256sum -c --quiet "$(basename "${FILE}").sha256") || die "Checksum mismatch for ${FILE}; refusing to restore"
  ok "Checksum OK"
else
  warn "No ${FILE}.sha256 next to the backup; skipping checksum check"
fi

echo
warn "This replaces every table in database '${POSTGRES_DB}' (${MODE}) with the contents of:"
echo "    ${FILE}"
if [[ "${YES}" -ne 1 ]]; then
  read -r -p "Type RESTORE to continue: " answer
  [[ "${answer}" == "RESTORE" ]] || die "Cancelled"
fi

if [[ "${SAFETY}" -eq 1 ]]; then
  step "Safety backup of the current database first"
  BACKUP_DIR="${BACKUP_DIR}/pre-restore" "${SCRIPT_DIR}/backup-postgres.sh" --mode "${MODE}" --env-file "${ENV_FILE}" --keep-days 30 \
    || die "Safety backup failed; nothing was changed (use --no-safety-backup to skip)"
fi

stopped=()
stop_backends() {
  [[ "${STOP_SERVICES}" -eq 1 ]] || return 0
  case "${MODE}" in
    native)
      for s in "${BACKENDS[@]}"; do
        if systemctl is-active --quiet "dilly-${s}.service" 2>/dev/null; then
          systemctl stop "dilly-${s}.service" && stopped+=("dilly-${s}.service")
        fi
      done ;;
    compose)
      for s in "${BACKENDS[@]}"; do
        if docker compose -f "${COMPOSE_FILE}" ps --status running "${s}-server" 2>/dev/null | grep -q "${s}"; then
          docker compose -f "${COMPOSE_FILE}" stop "${s}-server" && stopped+=("${s}-server")
        fi
      done ;;
    k8s) warn "Kubernetes: scale the game Deployments to 0 yourself if you need a quiet database (see deploy/README.md)" ;;
  esac
  [[ ${#stopped[@]} -gt 0 ]] && info "Stopped: ${stopped[*]}"
  return 0
}
start_backends() {
  [[ ${#stopped[@]} -gt 0 ]] || return 0
  case "${MODE}" in
    native) systemctl start "${stopped[@]}" ;;
    compose) docker compose -f "${COMPOSE_FILE}" start "${stopped[@]}" ;;
  esac
  ok "Started again: ${stopped[*]}"
}
trap start_backends EXIT

stop_backends
step "Restoring ${FILE} into '${POSTGRES_DB}'"
RESTORE_ARGS=(--clean --if-exists --no-owner --single-transaction --exit-on-error)
case "${MODE}" in
  native)
    if [[ -n "${DATABASE_URL:-}" ]]; then
      pg_restore "${RESTORE_ARGS[@]}" --dbname="${DATABASE_URL}" "${FILE}"
    else
      PGPASSWORD="${POSTGRES_PASSWORD:-}" pg_restore "${RESTORE_ARGS[@]}" \
        -h "${PGHOST:-127.0.0.1}" -p "${PGPORT:-5432}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" "${FILE}"
    fi ;;
  compose)
    docker compose -f "${COMPOSE_FILE}" exec -T postgres \
      sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" pg_restore ${RESTORE_ARGS[*]} -h 127.0.0.1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"" < "${FILE}" ;;
  k8s)
    kubectl -n "${NAMESPACE}" exec -i postgres-ha-0 -- \
      sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" pg_restore ${RESTORE_ARGS[*]} -h 127.0.0.1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"" < "${FILE}" ;;
esac
ok "Restore complete."
