#!/usr/bin/env bash
# ============================================================================
# Canonical Registry of All 8 Dilly Gaming Backends (7 Rust + 1 Spring Boot)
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
  dilly-auth
  dilly-admin-auth
)

svc_exists() {
  local target="$1" s
  for s in "${ALL_SERVICES[@]}"; do
    [[ "$s" == "$target" ]] && return 0
  done
  return 1
}

svc_runtime() {
  case "$1" in
    dilly-auth|dilly-admin-auth) echo "spring-boot" ;;
    *)                           echo "rust" ;;
  esac
}

svc_binary() {
  case "$1" in
    dillyverse)       echo "dillyverse-server" ;;
    dilly-strike)     echo "dilly-strike-server" ;;
    dilly-gone-mad)   echo "dilly-gone-mad-server" ;;
    dilly-hub)        echo "dilly-hub-server" ;;
    rome-royale)      echo "rome-royale-server" ;;
    empire-tycoon)    echo "empire-tycoon-server" ;;
    dilly-exchange)   echo "dilly-exchange-server" ;;
    dilly-auth)       echo "dilly-auth-server" ;;
    dilly-admin-auth) echo "dilly-admin-auth-server" ;;
    *) return 1 ;;
  esac
}

svc_dir() {
  case "$1" in
    dillyverse)       echo "dillyverse/server" ;;
    dilly-strike)     echo "dilly-strike/server" ;;
    dilly-gone-mad)   echo "dilly-gone-mad/server" ;;
    dilly-hub)        echo "dilly-hub/server" ;;
    rome-royale)      echo "rome-royale/server" ;;
    empire-tycoon)    echo "empire-tycoon/server" ;;
    dilly-exchange)   echo "dilly-exchange/server" ;;
    dilly-auth)       echo "dilly-auth" ;;
    dilly-admin-auth) echo "dilly-admin-auth" ;;
    *) return 1 ;;
  esac
}

# Docker build context. Rust servers build from the repository root so they can use the
# shared dilly-core crate (their Dockerfile is <dir>/Dockerfile); Java services build in their dir.
svc_build_context() {
  case "$1" in
    dilly-auth|dilly-admin-auth) echo "$(svc_dir "$1")" ;;
    *) echo "." ;;
  esac
}

svc_port() {
  case "$1" in
    dillyverse)       echo "8080" ;;
    dilly-strike)     echo "8081" ;;
    dilly-gone-mad)   echo "8082" ;;
    dilly-hub)        echo "8083" ;;
    rome-royale)      echo "8085" ;;
    empire-tycoon)    echo "8086" ;;
    dilly-exchange)   echo "8087" ;;
    dilly-auth)       echo "8088" ;;
    dilly-admin-auth) echo "8089" ;;
    *) return 1 ;;
  esac
}

svc_health() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub|dilly-auth|dilly-admin-auth) echo "/healthz" ;;
    rome-royale|empire-tycoon|dilly-exchange)                                     echo "/health" ;;
    *) return 1 ;;
  esac
}

svc_ingress_path() {
  case "$1" in
    dillyverse)       echo "/" ;;
    dilly-strike)     echo "/strike" ;;
    dilly-gone-mad)   echo "/mad" ;;
    dilly-hub)        echo "/api" ;;
    rome-royale)      echo "/rome" ;;
    empire-tycoon)    echo "/tycoon" ;;
    dilly-exchange)   echo "/dx" ;;
    dilly-auth)       echo "/auth" ;;
    dilly-admin-auth) echo "(private)" ;;
    *) return 1 ;;
  esac
}

# Returns 0 (true) if the backend requires PostgreSQL (and Redis for Rust HA), 1 if zero-dependency
svc_needs_db() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub|dilly-auth) return 0 ;;
    rome-royale|empire-tycoon|dilly-exchange|dilly-admin-auth)   return 1 ;;
    *) return 1 ;;
  esac
}

# Returns 0 (true) if safe to run >1 replica behind load balancer
svc_multi_replica() {
  case "$1" in
    dillyverse|dilly-strike|dilly-gone-mad|dilly-hub|dilly-auth) return 0 ;;
    rome-royale|empire-tycoon|dilly-exchange|dilly-admin-auth)   return 1 ;;
    *) return 1 ;;
  esac
}

svc_k8s_manifest() {
  echo "deploy/k8s/backends/$1.yaml"
}

# Resolve 'all', 'zero-dep', 'ha', 'auth', 'admin', or comma/space-separated service names into RESOLVED_SERVICES array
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
          for s in dillyverse dilly-strike dilly-gone-mad dilly-hub dilly-auth; do
            RESOLVED_SERVICES+=("$s")
          done
          ;;
        auth)
          RESOLVED_SERVICES+=("dilly-auth")
          ;;
        admin)
          RESOLVED_SERVICES+=("dilly-admin-auth")
          ;;
        *)
          # Allow passing either short key (dilly-exchange) or binary name (dilly-exchange-server)
          local norm="${token%-server}"
          if svc_exists "$norm"; then
            RESOLVED_SERVICES+=("$norm")
          else
            die "Unknown backend service: '$token'. Valid options: all, zero-dep, ha, auth, admin, or any of: ${ALL_SERVICES[*]}"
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

any_uses_runtime() {
  local want="$1"; shift
  local s
  for s in "$@"; do
    if [[ "$(svc_runtime "$s")" == "$want" ]]; then
      return 0
    fi
  done
  return 1
}

print_service_table() {
  printf '%-18s %-25s %-11s %-6s %-9s %-10s %s\n' "KEY" "BINARY / K8S NAME" "RUNTIME" "PORT" "HEALTH" "PATH" "STORAGE"
  printf '%-18s %-25s %-11s %-6s %-9s %-10s %s\n' "------------------" "-------------------------" "-----------" "------" "---------" "----------" "----------------"
  local s db_label
  for s in "${ALL_SERVICES[@]}"; do
    if [[ "$s" == "dilly-auth" ]]; then
      db_label="Postgres / H2"
    elif [[ "$s" == "dilly-admin-auth" ]]; then
      db_label="Locked-Down 2FA"
    elif svc_needs_db "$s"; then
      db_label="Postgres + Redis"
    else
      db_label="Zero-Dep (RAM)"
    fi
    printf '%-18s %-25s %-11s %-6s %-9s %-10s %s\n' \
      "$s" "$(svc_binary "$s")" "$(svc_runtime "$s")" "$(svc_port "$s")" "$(svc_health "$s")" "$(svc_ingress_path "$s")" "$db_label"
  done
}
