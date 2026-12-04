#!/usr/bin/env bash
# ============================================================================
# Deploy changes to the DMZ Raspberry Pi, one service or many (README section 13).
#
#   ./deploy/scripts/deploy-dmz.sh dilly-hub                 # sync + rebuild + restart one service
#   ./deploy/scripts/deploy-dmz.sh dilly-hub dilly-strike    # several
#   ./deploy/scripts/deploy-dmz.sh all                       # every backend
#   ./deploy/scripts/deploy-dmz.sh viewers                   # Redis Commander + pgweb only
#   ./deploy/scripts/deploy-dmz.sh dilly-hub --restart       # restart only (no sync, no rebuild)
#   ./deploy/scripts/deploy-dmz.sh dilly-hub --logs          # follow logs
#   ./deploy/scripts/deploy-dmz.sh status                    # containers + health of everything
#
# Groups: all, zero-dep, ha, auth, admin (same as deploy-pi.sh), viewers.
# Options:
#   --host <ssh-host>   SSH host (default: dmzpi, or $DMZ_HOST)
#   --restart           restart the containers without syncing or rebuilding
#   --no-build          sync sources and recreate containers, but skip the image build
#   --logs              follow the logs of the given services (Ctrl+C to stop)
#   --dry-run           print what would run
#
# Always runs compose with BOTH docker-compose.ha.yml and the DMZ override, plus the Pi's
# secrets file, so loopback port bindings, JVM heap limits and the viewers are kept.
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
# shellcheck source=lib/services.sh
source "${SCRIPT_DIR}/lib/services.sh"

HOST="${DMZ_HOST:-dmzpi}"
REMOTE_SRC="/opt/dilly-gaming/src"
REMOTE_ENV="/etc/dilly-gaming/env"
REMOTE_OVERRIDE="/etc/dilly-gaming/docker-compose.dmz.yml"
VIEWERS=(redis-commander pgweb)

MODE="deploy"   # deploy | restart | logs | status
BUILD=1
DRY_RUN=0
ARGS=()

if [[ -t 1 ]]; then B=$'\e[1m'; G=$'\e[32m'; R=$'\e[31m'; Y=$'\e[33m'; N=$'\e[0m'; else B=""; G=""; R=""; Y=""; N=""; fi
step() { printf '\n%s==> %s%s\n' "$B" "$*" "$N"; }
ok()   { printf '%s  ok%s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s  !!%s %s\n' "$Y" "$N" "$*"; }
die()  { printf '%s  error:%s %s\n' "$R" "$N" "$*" >&2; exit 1; }

usage() { sed -n '2,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)  usage 0 ;;
    --host)     HOST="${2:?--host needs a value}"; shift 2 ;;
    --restart)  MODE="restart"; shift ;;
    --no-build) BUILD=0; shift ;;
    --logs)     MODE="logs"; shift ;;
    --dry-run)  DRY_RUN=1; shift ;;
    status)     MODE="status"; shift ;;
    -*)         die "unknown option $1 (see --help)" ;;
    *)          ARGS+=("$1"); shift ;;
  esac
done

# ---- resolve services -> compose service names and source paths --------------------------
COMPOSE_SVCS=()
SYNC_PATHS=()
HEALTH=()   # "name port path"
for a in "${ARGS[@]+"${ARGS[@]}"}"; do
  for item in ${a//,/ }; do
    if [[ "$item" == "viewers" ]]; then
      COMPOSE_SVCS+=("${VIEWERS[@]}")
      continue
    fi
    case "$item" in
      all|zero-dep|ha|auth|admin) RESOLVED_SERVICES=(); resolve_services "$item" ;;
      *) svc_exists "$item" || die "unknown service '$item'. Services: ${ALL_SERVICES[*]} (groups: all zero-dep ha auth admin viewers)"
         RESOLVED_SERVICES=("$item") ;;
    esac
    for s in "${RESOLVED_SERVICES[@]}"; do
      COMPOSE_SVCS+=("$(svc_binary "$s")")
      SYNC_PATHS+=("$(svc_dir "$s")")
      HEALTH+=("$s $(svc_port "$s") $(svc_health "$s")")
    done
  done
done

if [[ "$MODE" != "status" && ${#COMPOSE_SVCS[@]} -eq 0 ]]; then
  usage 1
fi
# de-duplicate
dedupe() { printf '%s\n' "$@" | awk 'NF && !seen[$0]++'; }
mapfile -t COMPOSE_SVCS < <(dedupe "${COMPOSE_SVCS[@]+"${COMPOSE_SVCS[@]}"}")
mapfile -t SYNC_PATHS < <(dedupe "${SYNC_PATHS[@]+"${SYNC_PATHS[@]}"}")

COMPOSE="cd ${REMOTE_SRC}/deploy && sudo docker compose -p dilly --env-file ${REMOTE_ENV} -f docker-compose.ha.yml -f ${REMOTE_OVERRIDE}"

remote() {
  if [[ "$DRY_RUN" == "1" ]]; then printf '  [dry-run] ssh %s %q\n' "$HOST" "$1"; return 0; fi
  ssh "$HOST" "$1"
}

health_check() {
  local fails=0 entry name port path code
  step "Health checks (the Java services can take about a minute to start)"
  for entry in "$@"; do
    read -r name port path <<<"$entry"
    if [[ "$DRY_RUN" == "1" ]]; then echo "  [dry-run] check $name :$port$path"; continue; fi
    code="000"
    for _ in $(seq 1 30); do
      code="$(ssh "$HOST" "curl -s -m4 -o /dev/null -w '%{http_code}' http://127.0.0.1:${port}${path}" || true)"
      [[ "$code" == "200" ]] && break
      sleep 4
    done
    if [[ "$code" == "200" ]]; then ok "$name :$port$path -> 200"; else warn "$name :$port$path -> $code"; fails=$((fails + 1)); fi
  done
  return "$fails"
}

ssh -o ConnectTimeout=8 -o BatchMode=yes "$HOST" true 2>/dev/null || [[ "$DRY_RUN" == "1" ]] \
  || die "cannot reach '$HOST' over SSH (check ~/.ssh/config, README section 13.1)"

case "$MODE" in
  status)
    step "Containers on $HOST"
    remote "sudo docker ps --format '{{.Names}}\t{{.Status}}' | sort"
    ALL_HEALTH=()
    for s in "${ALL_SERVICES[@]}"; do ALL_HEALTH+=("$s $(svc_port "$s") $(svc_health "$s")"); done
    health_check "${ALL_HEALTH[@]}" || exit 1
    ;;

  logs)
    remote "${COMPOSE} logs -f --tail=100 ${COMPOSE_SVCS[*]}"
    ;;

  restart)
    step "Restarting ${COMPOSE_SVCS[*]} on $HOST"
    remote "${COMPOSE} restart ${COMPOSE_SVCS[*]}"
    [[ ${#HEALTH[@]} -gt 0 ]] && { health_check "${HEALTH[@]}" || exit 1; }
    ;;

  deploy)
    # Rust builds use the repo root as context: always ship dilly-core + .dockerignore with them.
    paths=(deploy)
    for p in "${SYNC_PATHS[@]+"${SYNC_PATHS[@]}"}"; do
      [[ "$p" == */server ]] && paths+=(dilly-core .dockerignore)
      paths+=("$p")
    done
    mapfile -t paths < <(dedupe "${paths[@]}")

    step "Syncing ${paths[*]} -> $HOST:$REMOTE_SRC"
    if [[ "$DRY_RUN" == "1" ]]; then
      echo "  [dry-run] tar ${paths[*]} | ssh $HOST tar -x"
    else
      tar -C "$ROOT_DIR" --exclude=target --exclude=node_modules --exclude=.git --exclude=__pycache__ \
        -czf - "${paths[@]}" | ssh "$HOST" "tar -C ${REMOTE_SRC} -xzf -"
      ok "synced"
    fi

    # Keep the Pi's DMZ override in step with the repo copy (it is installed outside the source tree).
    step "Updating DMZ compose override"
    remote "sudo install -m 644 ${REMOTE_SRC}/deploy/docker-compose.dmz.yml ${REMOTE_OVERRIDE}"

    build_flag="--build"; [[ "$BUILD" == "0" ]] && build_flag="--no-build"
    step "Building and starting ${COMPOSE_SVCS[*]} (Pi builds take a few minutes)"
    remote "${COMPOSE} up -d ${build_flag} --no-deps ${COMPOSE_SVCS[*]}"
    [[ ${#HEALTH[@]} -gt 0 ]] && { health_check "${HEALTH[@]}" || exit 1; }
    ok "deployed ${COMPOSE_SVCS[*]}"
    ;;
esac
