#!/usr/bin/env bash
# ============================================================================
# Dilly Gaming — Easy Raspberry Pi Deployer (ALL or SINGLE Backend)
# Supports:
#   - Local deployment ON a Raspberry Pi (ARM64/ARMv7) OR remote push via --host pi@<ip>
#   - --mode systemd (native compiled ARM64 Rust binaries + hardened systemd sandboxes)
#   - --mode docker  (hardened ARM64 Docker Compose containers)
#   - --with-caddy   (automatic Let's Encrypt HTTPS/WSS reverse proxy for all 7 paths)
#   - Smart DB detection: only spins up Postgres + Redis if a DB-backed service is selected!
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
# shellcheck source=lib/services.sh
source "${SCRIPT_DIR}/lib/services.sh"

ROOT_DIR="$(repo_root)"
ACTION="deploy"
MODE="systemd"        # systemd | docker
REMOTE_HOST=""
REMOTE_DIR="/opt/dilly-gaming/src"
SSH_PORT="22"
WITH_CADDY=0
DOMAIN=""
SKIP_BUILD=0
SERVICES_ARGS=()

usage() {
  cat <<'EOF'
Usage: ./deploy/scripts/deploy-pi.sh [COMMAND] <SERVICES...> [OPTIONS]

Easily deploy ALL or any SINGLE Dilly Gaming Rust backend to a Raspberry Pi
(locally on the Pi, or pushed remotely over SSH with --host).

Commands:
  deploy <services...>    Build & deploy services (default if omitted)
  list                    List all 7 backends, ports, paths & DB requirements
  status [services...]    Show live systemd/Docker status
  health [services...]    Run HTTP /health & /healthz checks against deployed ports
  logs <service>          Stream logs for one backend
  stop <services...>      Stop & disable one or all backends

Services:
  all                     All 7 Rust backends
  zero-dep                Just rome-royale, empire-tycoon, dilly-exchange (no DB needed!)
  ha                      Just dillyverse, dilly-strike, dilly-gone-mad, dilly-hub (Postgres+Redis)
  <name> [name...]        Any single or subset:
                            dillyverse | dilly-strike | dilly-gone-mad | dilly-hub
                            rome-royale | empire-tycoon | dilly-exchange

Options:
  --mode <systemd|docker> Runtime mode on Pi (default: systemd — lowest RAM on Pi 3/4/5)
  --host <user@ip>        Push repo & run remotely on Raspberry Pi over SSH
  --ssh-port <port>       SSH port for --host (default: 22)
  --with-caddy            Install & configure Caddy reverse proxy (HTTPS/WSS on 80/443)
  --domain <host>         Domain for Caddy TLS (e.g. apibuild.dillonmay.com; omit for HTTP :80)
  --skip-build            Reuse existing compiled binaries / Docker images
  --dry-run               Preview commands without making changes
  -h, --help              Show this help

Examples:
  # Deploy ONLY Dilly Exchange (:8087) natively on your Pi:
  sudo ./deploy/scripts/deploy-pi.sh dilly-exchange

  # Deploy the 3 zero-dependency backends remotely to a Pi over SSH:
  ./deploy/scripts/deploy-pi.sh zero-dep --host pi@192.168.1.50

  # Deploy ALL 7 backends via Docker + Caddy automatic HTTPS/WSS:
  ./deploy/scripts/deploy-pi.sh all --mode docker --host pi@192.168.1.50 --with-caddy --domain apibuild.dillonmay.com

  # Check health of all deployed backends:
  ./deploy/scripts/deploy-pi.sh health all
EOF
}

if [[ $# -eq 0 ]]; then
  usage
  exit 0
fi

# Parse optional subcommand first
case "${1:-}" in
  deploy|list|status|health|logs|stop)
    ACTION="$1"
    shift
    ;;
  -h|--help)
    usage
    exit 0
    ;;
esac

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)       MODE="${2:?missing mode}"; shift 2 ;;
    --host)       REMOTE_HOST="${2:?missing user@host}"; shift 2 ;;
    --ssh-port)   SSH_PORT="${2:?missing ssh-port}"; shift 2 ;;
    --with-caddy) WITH_CADDY=1; shift ;;
    --domain)     DOMAIN="${2:?missing domain}"; shift 2 ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    --dry-run)    DRY_RUN=1; shift ;;
    -h|--help)    usage; exit 0 ;;
    -*)           die "Unknown option: $1 (use --help)" ;;
    *)            SERVICES_ARGS+=("$1"); shift ;;
  esac
done

case "$MODE" in systemd|docker) ;; *) die "Invalid --mode '$MODE'. Use systemd or docker." ;; esac

if [[ "${ACTION}" == "list" ]]; then
  print_service_table
  exit 0
fi

# Default to 'all' for status/health when no services specified
if [[ "${#SERVICES_ARGS[@]}" -eq 0 && ("${ACTION}" == "status" || "${ACTION}" == "health") ]]; then
  SERVICES_ARGS=(all)
fi

resolve_services "${SERVICES_ARGS[@]}"

# ============================================================================
# REMOTE PUSH MODE (--host pi@192.168.1.50)
# Syncs ONLY deploy/ + selected Rust server sources (fast over Wi-Fi!) and executes remotely
# ============================================================================
if [[ -n "${REMOTE_HOST}" ]]; then
  need_cmd ssh tar
  step "Remote Raspberry Pi Execution -> ${REMOTE_HOST} (action=${ACTION}, mode=${MODE}, services=${RESOLVED_SERVICES[*]})"

  if [[ "${ACTION}" == "deploy" ]]; then
    # dilly-core + .dockerignore: Rust builds use the repo root as context and need the shared crate.
    sync_paths=("deploy" "dilly-core" ".dockerignore")
    for s in "${RESOLVED_SERVICES[@]}"; do
      sync_paths+=("$(svc_dir "$s")")
    done
    info "Syncing minimal backend sources (${sync_paths[*]}) to ${REMOTE_HOST}:${REMOTE_DIR}..."
    if [[ "${DRY_RUN}" == "1" ]]; then
      info "[DRY-RUN] Would stream tar archive of (${sync_paths[*]}) over SSH to ${REMOTE_HOST}:${REMOTE_DIR}"
    else
      ssh -p "${SSH_PORT}" "${REMOTE_HOST}" "sudo mkdir -p '${REMOTE_DIR}' && sudo chown -R \$(whoami) '${REMOTE_DIR}'"
      tar -C "${ROOT_DIR}" \
        --exclude='target' --exclude='node_modules' --exclude='.git' \
        -czf - "${sync_paths[@]}" \
        | ssh -p "${SSH_PORT}" "${REMOTE_HOST}" "tar -C '${REMOTE_DIR}' -xzf -"
      ok "Synced backend sources cleanly."
    fi
  fi

  remote_cmd=("sudo" "${REMOTE_DIR}/deploy/scripts/deploy-pi.sh" "${ACTION}" "${RESOLVED_SERVICES[@]}" "--mode" "${MODE}")
  [[ "${WITH_CADDY}" -eq 1 ]] && remote_cmd+=("--with-caddy")
  [[ -n "${DOMAIN}" ]] && remote_cmd+=("--domain" "${DOMAIN}")
  [[ "${SKIP_BUILD}" -eq 1 ]] && remote_cmd+=("--skip-build")
  [[ "${DRY_RUN}" == "1" ]] && remote_cmd+=("--dry-run")

  info "Running on ${REMOTE_HOST}: ${remote_cmd[*]}"
  if [[ "${DRY_RUN}" == "1" ]]; then
    exit 0
  fi
  exec ssh -t -p "${SSH_PORT}" "${REMOTE_HOST}" "$(printf '%q ' "${remote_cmd[@]}")"
fi

# ============================================================================
# LOCAL RASPBERRY PI EXECUTION
# ============================================================================
ENV_FILE="/etc/dilly-gaming/env"
BIN_DIR="/opt/dilly-gaming/bin"

ensure_pi_env_file() {
  if [[ -f "${ENV_FILE}" ]]; then
    ok "Using existing credentials in ${ENV_FILE}"
    # Older installs reused the session secret for Dilly ID JWTs; give Dilly ID its own.
    # (Dilly ID users sign in once more after this; hub/ranked sessions are unaffected.)
    if [[ "${DRY_RUN}" != "1" ]]; then
      local s j
      s="$(grep -E '^DILLY_SESSION_SECRET=' "${ENV_FILE}" | cut -d= -f2-)"
      j="$(grep -E '^DILLY_AUTH_JWT_SECRET=' "${ENV_FILE}" | cut -d= -f2-)"
      if [[ -z "${j}" || "${j}" == "${s}" ]]; then
        sed -i '/^DILLY_AUTH_JWT_SECRET=/d' "${ENV_FILE}"
        echo "DILLY_AUTH_JWT_SECRET=$(gen_secret 32)" >> "${ENV_FILE}"
        warn "Gave Dilly ID (dilly-auth) its own JWT secret in ${ENV_FILE}."
      fi
      grep -q '^HUB_TRUST_PROXY=' "${ENV_FILE}" || echo "HUB_TRUST_PROXY=1" >> "${ENV_FILE}"
      grep -q '^DILLY_AUTH_TRUST_PROXY=' "${ENV_FILE}" || echo "DILLY_AUTH_TRUST_PROXY=true" >> "${ENV_FILE}"
      # AES-256-GCM key for Dilly ID e-mails at rest (only added when missing; never replaced).
      grep -q '^DILLY_DATA_KEY=' "${ENV_FILE}" || echo "DILLY_DATA_KEY=$(gen_secret 32)" >> "${ENV_FILE}"
    fi
    return 0
  fi
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would generate strong random credentials at ${ENV_FILE} (chmod 600)"
    return 0
  fi
  mkdir -p "$(dirname "${ENV_FILE}")"
  local pg_pass redis_pass sess_secret jwt_secret
  pg_pass="$(gen_secret 24)"
  redis_pass="$(gen_secret 24)"
  sess_secret="$(gen_secret 32)"
  jwt_secret="$(gen_secret 32)"
  cat > "${ENV_FILE}" <<EOF
# Managed by Dilly Gaming deploy-pi.sh (chmod 600)
POSTGRES_USER=dilly
POSTGRES_PASSWORD=${pg_pass}
POSTGRES_DB=dillygaming
REDIS_PASSWORD=${redis_pass}
DATABASE_URL=postgres://dilly:${pg_pass}@127.0.0.1:5432/dillygaming
REDIS_URL=redis://:${redis_pass}@127.0.0.1:6379
DILLY_SESSION_SECRET=${sess_secret}
DILLY_AUTH_JWT_SECRET=${jwt_secret}
DILLY_DATA_KEY=$(gen_secret 32)
HUB_TRUST_PROXY=1
DILLY_AUTH_TRUST_PROXY=true
DILLYVERSE_SEED=DILLYVERSE-MP-01
RANKED_TRUST_PROXY=1
EOF
  chmod 600 "${ENV_FILE}"
  chown root:dilly "${ENV_FILE}" 2>/dev/null || true
  chmod 640 "${ENV_FILE}"
  ok "Generated locked-down random credentials at ${ENV_FILE}."
}

ensure_dilly_user() {
  if [[ "${DRY_RUN}" == "1" ]]; then return 0; fi
  if ! id -u dilly >/dev/null 2>&1; then
    groupadd --gid 10001 dilly 2>/dev/null || true
    useradd --system --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home dilly 2>/dev/null || true
  fi
}

ensure_rust_toolchain() {
  if command -v cargo >/dev/null 2>&1; then
    return 0
  fi
  if [[ -x "/root/.cargo/bin/cargo" ]]; then
    export PATH="/root/.cargo/bin:${PATH}"
    return 0
  fi
  if [[ -n "${SUDO_USER:-}" && -x "/home/${SUDO_USER}/.cargo/bin/cargo" ]]; then
    export PATH="/home/${SUDO_USER}/.cargo/bin:${PATH}"
    return 0
  fi
  step "Installing Rust toolchain (rustup) for native ARM64 builds"
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq build-essential pkg-config libssl-dev curl
  if [[ "${DRY_RUN}" != "1" ]]; then
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
    export PATH="/root/.cargo/bin:${PATH}"
  fi
}

ensure_java_toolchain() {
  if command -v java >/dev/null 2>&1 && command -v mvn >/dev/null 2>&1; then
    return 0
  fi
  step "Installing OpenJDK 21 + Maven for Spring Boot (dilly-auth)"
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openjdk-21-jdk-headless maven
}

ensure_docker() {
  if command -v docker >/dev/null 2>&1; then
    return 0
  fi
  step "Installing Docker Engine + Compose plugin on Raspberry Pi"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would install Docker via https://get.docker.com"
    return 0
  fi
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
  if [[ -n "${SUDO_USER:-}" ]]; then
    usermod -aG docker "${SUDO_USER}" || true
  fi
}

ensure_pi_datastores_native() {
  step "Ensuring local PostgreSQL & Redis for DB-backed services"
  ensure_pi_env_file
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would install/configure localhost-only PostgreSQL + Redis + apply deploy/sql/init.sql"
    return 0
  fi
  # shellcheck source=/dev/null
  source "${ENV_FILE}"

  env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql redis-server

  # Lock Redis to localhost + requirepass + AOF
  sed -i 's/^#\? *bind .*/bind 127.0.0.1 ::1/' /etc/redis/redis.conf
  sed -i "s/^#\? *requirepass .*/requirepass ${REDIS_PASSWORD}/" /etc/redis/redis.conf
  sed -i 's/^appendonly .*/appendonly yes/' /etc/redis/redis.conf
  systemctl enable --now redis-server
  systemctl restart redis-server

  # Ensure PostgreSQL user, database & init schema
  systemctl enable --now postgresql
  su - postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='${POSTGRES_USER}'\"" | grep -q 1 \
    || su - postgres -c "psql -c \"CREATE USER ${POSTGRES_USER} WITH PASSWORD '${POSTGRES_PASSWORD}';\""
  su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='${POSTGRES_DB}'\"" | grep -q 1 \
    || su - postgres -c "psql -c \"CREATE DATABASE ${POSTGRES_DB} OWNER ${POSTGRES_USER};\""
  su - postgres -c "psql -d '${POSTGRES_DB}' -f '${ROOT_DIR}/deploy/sql/init.sql'" >/dev/null
  ok "Localhost-only PostgreSQL & Redis configured cleanly."
}

configure_caddy() {
  step "Installing & configuring Caddy HTTPS/WSS Reverse Proxy"
  local site_addr="${DOMAIN:-:80}"
  if [[ "${DRY_RUN}" == "1" ]]; then
    info "[DRY-RUN] Would install Caddy and route ${site_addr} (/api, /strike, /mad, /rome, /tycoon, /dx, /auth, /)"
    return 0
  fi
  if ! command -v caddy >/dev/null 2>&1; then
    env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https curl
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq
    apt-get install -y -qq caddy
  fi

  cat > /etc/caddy/Caddyfile <<EOF
# Managed by Dilly Gaming deploy-pi.sh
${site_addr} {
    encode zstd gzip
    header {
        X-Content-Type-Options nosniff
        X-Frame-Options DENY
        Referrer-Policy strict-origin-when-cross-origin
        -Server
    }

    handle /api* {
        reverse_proxy 127.0.0.1:8083
    }
    handle /strike* {
        reverse_proxy 127.0.0.1:8081
    }
    handle /mad* {
        reverse_proxy 127.0.0.1:8082
    }
    handle /rome* {
        reverse_proxy 127.0.0.1:8085
    }
    handle /tycoon* {
        reverse_proxy 127.0.0.1:8086
    }
    handle /dx* {
        reverse_proxy 127.0.0.1:8087
    }
    handle /auth* {
        reverse_proxy 127.0.0.1:8088
    }
    handle {
        reverse_proxy 127.0.0.1:8080
    }
}
EOF
  caddy validate --config /etc/caddy/Caddyfile
  systemctl enable --now caddy
  systemctl reload caddy
  ok "Caddy active on ${site_addr} with WebSocket upgrades & security headers!"
}

deploy_systemd() {
  [[ "${DRY_RUN}" != "1" ]] && need_root
  ensure_dilly_user
  ensure_pi_env_file

  if any_needs_db "${RESOLVED_SERVICES[@]}"; then
    ensure_pi_datastores_native
  else
    info "Selected services (${RESOLVED_SERVICES[*]}) are zero-dependency — skipping Postgres & Redis!"
  fi

  if [[ "${SKIP_BUILD}" -eq 0 ]]; then
    if any_uses_runtime rust "${RESOLVED_SERVICES[@]}"; then
      ensure_rust_toolchain
    fi
    if any_uses_runtime spring-boot "${RESOLVED_SERVICES[@]}"; then
      ensure_java_toolchain
    fi
  fi

  run_cmd mkdir -p "${BIN_DIR}"

  local s bin sdir port runtime unit_file
  for s in "${RESOLVED_SERVICES[@]}"; do
    bin="$(svc_binary "$s")"
    sdir="${ROOT_DIR}/$(svc_dir "$s")"
    port="$(svc_port "$s")"
    runtime="$(svc_runtime "$s")"
    unit_file="/etc/systemd/system/dilly-${s}.service"

    step "Deploying ${s} (${bin} on :${port}, runtime=${runtime}) via hardened systemd"
    if [[ "${runtime}" == "spring-boot" ]]; then
      if [[ "${SKIP_BUILD}" -eq 0 ]]; then
        info "Packaging Spring Boot JAR for $(detect_arch)..."
        run_cmd mvn -B -f "${sdir}/pom.xml" -DskipTests package
        run_cmd install -m 0644 -o root -g root "${sdir}/target/${bin}.jar" "${BIN_DIR}/${bin}.jar"
      fi
      if [[ "${DRY_RUN}" != "1" ]]; then
        if [[ "${s}" == "dilly-admin-auth" ]]; then
          local admin_env="/etc/dilly-gaming/admin.env"
          if [[ ! -f "${admin_env}" ]]; then
            warn "No ${admin_env} found yet! Run: java -jar ${BIN_DIR}/${bin}.jar --init-owner --username dillon"
          fi
          cat > "${unit_file}" <<EOF
[Unit]
Description=Dilly Exchange LOCKED-DOWN Owner Admin Auth & Control Plane (127.0.0.1:${port})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=dilly
Group=dilly
EnvironmentFile=-${ENV_FILE}
EnvironmentFile=-${admin_env}
Environment=SERVER_ADDRESS=127.0.0.1
Environment=PORT=${port}
Environment=DX_EXCHANGE_URL=http://127.0.0.1:8087
ExecStart=/usr/bin/java -XX:MaxRAMPercentage=60.0 -jar ${BIN_DIR}/${bin}.jar
Restart=always
RestartSec=4
LimitNOFILE=16384
MemoryMax=384M
CPUQuota=60%

# Hardened Systemd Sandbox (Loopback-only Admin Plane)
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
ProtectClock=yes
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
EOF
        else
          mkdir -p /var/lib/dilly-auth
          chown dilly:dilly /var/lib/dilly-auth
          chmod 750 /var/lib/dilly-auth
          # shellcheck source=/dev/null
          source "${ENV_FILE}"
          cat > "${unit_file}" <<EOF
[Unit]
Description=Dilly Gaming Spring Boot Auth & Cloud Save Server - ${bin} (:${port})
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=dilly
Group=dilly
WorkingDirectory=/var/lib/dilly-auth
EnvironmentFile=-${ENV_FILE}
Environment=PORT=${port}
Environment=SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:5432/${POSTGRES_DB}
Environment=SPRING_DATASOURCE_DRIVER=org.postgresql.Driver
Environment=SPRING_DATASOURCE_USERNAME=${POSTGRES_USER}
Environment=SPRING_DATASOURCE_PASSWORD=${POSTGRES_PASSWORD}
ExecStart=/usr/bin/java -XX:MaxRAMPercentage=65.0 -jar ${BIN_DIR}/${bin}.jar
Restart=always
RestartSec=4
LimitNOFILE=65535
MemoryMax=512M
CPUQuota=85%

# Hardened Systemd Sandbox (JVM-safe)
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/dilly-auth
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
ProtectClock=yes
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
EOF
        fi
        systemctl daemon-reload
        systemctl enable "dilly-${s}.service"
        systemctl restart "dilly-${s}.service"
        ok "Started hardened Spring Boot systemd service: dilly-${s}.service (:${port})"
      else
        info "[DRY-RUN] Would install Spring Boot unit ${unit_file} and restart dilly-${s}.service"
      fi
      continue
    fi

    if [[ "${SKIP_BUILD}" -eq 0 ]]; then
      info "Compiling release binary for $(detect_arch)..."
      run_cmd cargo build --release --manifest-path "${sdir}/Cargo.toml"
      run_cmd install -m 0755 -o root -g root "${sdir}/target/release/${bin}" "${BIN_DIR}/${bin}"
    fi

    # Dilly Exchange keeps its market between restarts: in PostgreSQL when this Pi runs it,
    # otherwise in a state file under /var/lib/dilly-gaming/dilly-exchange.
    local extra_env=""
    if [[ "${s}" == "dilly-exchange" ]]; then
      local dx_store="file"
      systemctl is-active --quiet postgresql 2>/dev/null && dx_store="postgres"
      extra_env="Environment=DX_STATE_STORE=${dx_store}
Environment=DX_STATE_FILE=/var/lib/dilly-gaming/dilly-exchange/state.dxsnap
StateDirectory=dilly-gaming/dilly-exchange
StateDirectoryMode=0700"
    fi

    if [[ "${DRY_RUN}" != "1" ]]; then
      cat > "${unit_file}" <<EOF
[Unit]
Description=Dilly Gaming Backend - ${bin} (:${port})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=dilly
Group=dilly
EnvironmentFile=-${ENV_FILE}
Environment=PORT=${port}
${extra_env}
ExecStart=${BIN_DIR}/${bin}
Restart=always
RestartSec=3
LimitNOFILE=65535
MemoryMax=256M
CPUQuota=80%

# Hardened Systemd Sandbox
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
ProtectClock=yes
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
EOF
      systemctl daemon-reload
      systemctl enable "dilly-${s}.service"
      systemctl restart "dilly-${s}.service"
      ok "Started hardened systemd service: dilly-${s}.service (:${port})"
    else
      info "[DRY-RUN] Would install ${unit_file} and restart dilly-${s}.service"
    fi
  done
}

deploy_docker() {
  [[ "${DRY_RUN}" != "1" ]] && need_root
  ensure_docker
  ensure_pi_env_file

  local compose_svcs=() s
  for s in "${RESOLVED_SERVICES[@]}"; do
    compose_svcs+=("$(svc_binary "$s")")
  done

  step "Deploying (${compose_svcs[*]}) via hardened ARM64 Docker Compose"
  local build_flag=()
  [[ "${SKIP_BUILD}" -eq 0 ]] && build_flag=(--build)
  run_cmd docker compose \
    --env-file "${ENV_FILE}" \
    -f "${ROOT_DIR}/deploy/docker-compose.ha.yml" \
    up -d "${build_flag[@]}" "${compose_svcs[@]}"
  ok "Docker Compose deployment complete."
}

run_health() {
  step "Health-Checking Selected Backends (${RESOLVED_SERVICES[*]})"
  local s port path url failures=0
  for s in "${RESOLVED_SERVICES[@]}"; do
    port="$(svc_port "$s")"
    path="$(svc_health "$s")"
    url="http://127.0.0.1:${port}${path}"
    if [[ "${DRY_RUN}" == "1" ]]; then
      info "[DRY-RUN] Would probe ${url}"
      continue
    fi
    if curl -fsS --max-time 3 "${url}" >/dev/null 2>&1; then
      ok "${s} (${url}) -> HEALTHY"
    else
      err "${s} (${url}) -> UNREACHABLE"
      failures=$((failures + 1))
    fi
  done
  [[ "$failures" -eq 0 ]]
}

case "${ACTION}" in
  deploy)
    if [[ "${MODE}" == "systemd" ]]; then
      deploy_systemd
    else
      deploy_docker
    fi
    if [[ "${WITH_CADDY}" -eq 1 ]]; then
      configure_caddy
    fi
    [[ "${DRY_RUN}" != "1" ]] && sleep 1
    run_health || warn "One or more services are still warming up — re-run: $0 health ${RESOLVED_SERVICES[*]}"
    ;;
  status)
    if [[ "${MODE}" == "systemd" ]]; then
      for s in "${RESOLVED_SERVICES[@]}"; do
        printf '%-18s %s\n' "dilly-${s}" "$(systemctl is-active "dilly-${s}.service" 2>/dev/null || echo inactive)"
      done
    else
      docker compose -f "${ROOT_DIR}/deploy/docker-compose.ha.yml" ps
    fi
    ;;
  health)
    run_health
    ;;
  logs)
    [[ "${#RESOLVED_SERVICES[@]}" -eq 1 ]] || die "logs takes a single service name (e.g. $0 logs dilly-exchange)"
    s="${RESOLVED_SERVICES[0]}"
    if [[ "${MODE}" == "systemd" ]]; then
      journalctl -u "dilly-${s}.service" -f -n 100
    else
      docker compose -f "${ROOT_DIR}/deploy/docker-compose.ha.yml" logs -f --tail=100 "$(svc_binary "$s")"
    fi
    ;;
  stop)
    [[ "${DRY_RUN}" != "1" ]] && need_root
    if [[ "${MODE}" == "systemd" ]]; then
      for s in "${RESOLVED_SERVICES[@]}"; do
        run_cmd systemctl disable --now "dilly-${s}.service" 2>/dev/null || true
        ok "Stopped dilly-${s}.service"
      done
    else
      local bins=()
      for s in "${RESOLVED_SERVICES[@]}"; do bins+=("$(svc_binary "$s")"); done
      run_cmd docker compose -f "${ROOT_DIR}/deploy/docker-compose.ha.yml" stop "${bins[@]}"
    fi
    ;;
esac
