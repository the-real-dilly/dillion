#!/usr/bin/env bash
# ============================================================================
# Canonical Registry of All 7 Dilly Gaming Rust Backends
# Sourced by deploy-pi.sh, deploy-k8s.sh, and harden-k8s-cluster.sh
# ============================================================================

ALL_SERVICES=(
  dillyverse
  dilly-strike
  dilly-gone-mad
  dilly-hub
  rome-royale
  empire-tycoon
  dilly-exchange
)

svc_exists() {
  local target="$1" s
  for s in "${ALL_SERVICES[@]}"; do
    [[ "$s" == "$target" ]] && return 0
  done
  return 1
}

svc_binary() {
  case "$1" in
    dillyverse)     echo "dillyverse-server" ;;
    dilly-strike)   echo "dilly-strike-server" ;;
    dilly-gone-mad) echo "dilly-gone-mad-server" ;;
    dilly-hub)      echo "dilly-hub-server" ;;
    rome-royale)    echo "rome-royale-server" ;;
    empire-tycoon)  echo "empire-tycoon-server" ;;
    dilly-exchange) echo "dilly-exchange-server" ;;
    *) return 1 ;;
  esac
}

svc_dir() {
  case "$1" in
    dillyverse)     echo "dillyverse/server" ;;
    dilly-strike)   echo "dilly-strike/server" ;;
    dilly-gone-mad) echo "dilly-gone-mad/server" ;;
    dilly-hub)      echo "dilly-hub/server" ;;
    rome-royale)    echo "rome-royale/server" ;;
    empire-tycoon)  echo "empire-tycoon/server" ;;
    dilly-exchange) echo "dilly-exchange/server" ;;
    *) return 1 ;;
  esac
}

svc_port() {
  case "$1" in
    dillyverse)     echo "8080" ;;
    dilly-strike)   echo "8081" ;;
    dilly-gone-mad) echo "8082" ;;
    dilly-hub)      echo "8083" ;;
    rome-royale)    echo "8085" ;;
    empire-tycoon)  echo "8086" ;;
    dilly-exchange) echo "8087" ;;
    *) return 1 ;;
  esac
}

svc_health() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub) echo "/healthz" ;;
    rome-royale|empire-tycoon|dilly-exchange)         echo "/health" ;;
    *) return 1 ;;
  esac
}

svc_ingress_path() {
  case "$1" in
    dillyverse)     echo "/" ;;
    dilly-strike)   echo "/strike" ;;
    dilly-gone-mad) echo "/mad" ;;
    dilly-hub)      echo "/api" ;;
    rome-royale)    echo "/rome" ;;
    empire-tycoon)  echo "/tycoon" ;;
    dilly-exchange) echo "/dx" ;;
    *) return 1 ;;
  esac
}

# Returns 0 (true) if the backend requires PostgreSQL + Redis, 1 if zero-dependency
svc_needs_db() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub) return 0 ;;
    rome-royale|empire-tycoon|dilly-exchange)         return 1 ;;
    *) return 1 ;;
  esac
}

# Returns 0 (true) if safe to run >1 replica behind load balancer
svc_multi_replica() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub) return 0 ;;
    rome-royale|empire-tycoon|dilly-exchange)         return 1 ;;
    *) return 1 ;;
  esac
}

svc_k8s_manifest() {
  echo "deploy/k8s/backends/$1.yaml"
}

# Resolve 'all', 'zero-dep', 'ha', or comma/space-separated service names into RESOLVED_SERVICES array
resolve_services() {
  RESOLVED_SERVICES=()
  local raw token
  for raw in "$@"; do
    IFS=',' read -ra parts <<< "$raw"
    for token in "${parts[@]}"; do
      [[ -z "$token" ]] && continue
      case "$token" in
        all)
          RESOLVED_SERVICES=("${ALL_SERVICES[@]}")
          return 0
          ;;
        zero-dep|standalone)
          for s in rome-royale empire-tycoon dilly-exchange; do
            RESOLVED_SERVICES+=("$s")
          done
          ;;
        ha|db)
          for s in dillyverse dilly-strike dilly-gone-mad dilly-hub; do
            RESOLVED_SERVICES+=("$s")
          done
          ;;
        *)
          # Allow passing either short key (dilly-exchange) or binary name (dilly-exchange-server)
          local norm="${token%-server}"
          if svc_exists "$norm"; then
            RESOLVED_SERVICES+=("$norm")
          else
            die "Unknown backend service: '$token'. Valid options: all, zero-dep, ha, or any of: ${ALL_SERVICES[*]}"
          fi
          ;;
      esac
    done
  done

  if [[ "${#RESOLVED_SERVICES[@]}" -eq 0 ]]; then
    die "No services specified. Pass 'all' or one or more of: ${ALL_SERVICES[*]}"
  fi

  # Deduplicate while preserving order
  local unique=() s existing dup
  for s in "${RESOLVED_SERVICES[@]}"; do
    dup=0
    for existing in "${unique[@]:-}"; do
      [[ "$existing" == "$s" ]] && dup=1 && break
    done
    [[ "$dup" -eq 0 ]] && unique+=("$s")
  done
  RESOLVED_SERVICES=("${unique[@]}")
}

any_needs_db() {
  local s
  for s in "$@"; do
    if svc_needs_db "$s"; then
      return 0
    fi
  done
  return 1
}

print_service_table() {
  printf '%-16s %-24s %-6s %-9s %-10s %s\n' "KEY" "BINARY / K8S NAME" "PORT" "HEALTH" "PATH" "STORAGE"
  printf '%-16s %-24s %-6s %-9s %-10s %s\n' "----------------" "------------------------" "------" "---------" "----------" "----------------"
  local s db_label
  for s in "${ALL_SERVICES[@]}"; do
    if svc_needs_db "$s"; then db_label="Postgres + Redis"; else db_label="Zero-Dep (RAM)"; fi
    printf '%-16s %-24s %-6s %-9s %-10s %s\n' \
      "$s" "$(svc_binary "$s")" "$(svc_port "$s")" "$(svc_health "$s")" "$(svc_ingress_path "$s")" "$db_label"
  done
}
