# Dilly Gaming — Raspberry Pi & Hardened Kubernetes Deployment Suite

Deploy **ALL 9** or any **SINGLE** backend (7 Rust WebSocket servers + 2 Spring Boot servers: public `dilly-auth` + locked-down loopback-only `dilly-admin-auth`) to a **Raspberry Pi** (native `systemd` or ARM64 Docker) or a **CIS-Hardened Kubernetes Cluster** (K3s on Raspberry Pi / VPS or upstream `kubeadm`).

> **Architecture & Diagrams**: See [`docs/BACKEND_ARCHITECTURE.md`](../docs/BACKEND_ARCHITECTURE.md) for system architecture, Redis Live Ops bus, trading/persistence sequences, Zero-Trust K8s NetworkPolicies, data models, and API/WebSocket protocol specs.

---

## Backend Service Catalog (`deploy/scripts/deploy-pi.sh list`)

| Key | Binary / K8s Service | Runtime | Port | Health Probe | Ingress / Caddy Path | Dependencies |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `dillyverse` | `dillyverse-server` | Rust | `8080` | `/healthz` (`/readyz`) | `/` | PostgreSQL 16 + Redis 7 (HA) |
| `dilly-strike` | `dilly-strike-server` | Rust | `8081` | `/healthz` (`/readyz`) | `/strike` (+ `/strike/ranked`) | PostgreSQL 16 + Redis 7 (HA) |
| `dilly-gone-mad` | `dilly-gone-mad-server` | Rust | `8082` | `/healthz` (`/readyz`) | `/mad` | PostgreSQL 16 + Redis 7 (HA) |
| `dilly-hub` | `dilly-hub-server` | Rust | `8083` | `/healthz` (`/readyz`) | `/api` | PostgreSQL 16 + Redis 7 (HA) |
| `rome-royale` | `rome-royale-server` | Rust | `8085` | `/health` | `/rome` | Zero-Dep (In-Memory 20Hz PvP) |
| `empire-tycoon` | `empire-tycoon-server` | Rust | `8086` | `/health` | `/tycoon` | Zero-Dep (In-Memory Syndicates) |
| `dilly-exchange` | `dilly-exchange-server` | Rust | `8087` | `/health` | `/dx` | Zero-Dep (Stocks + DillyCast) |
| `dilly-auth` | `dilly-auth-server` | **Spring Boot (Java 21)** | `8088` | `/healthz` (`/readyz`) | `/auth` | PostgreSQL 16 (or embedded H2) |
| `dilly-admin-auth` | `dilly-admin-auth-server` | **Spring Boot (Java 21)** | `8089` | `/healthz` (`/readyz`) | **`(private)`** *(NEVER public!)* | Locked-Down Owner 2FA + HMAC Bridge |

> **Groups**: Pass `all`, `zero-dep` (`rome-royale`, `empire-tycoon`, `dilly-exchange`), `ha` (Postgres-backed), `auth` (`dilly-auth`), `admin` (`dilly-admin-auth`), or any single/comma-separated list!
> **Locked-Down Admin Access**: `dilly-admin-auth` binds strictly to `127.0.0.1:8089` (systemd) / `ClusterIP` (K8s, zero Ingress) — access via `ssh -L 8089:127.0.0.1:8089` or `kubectl -n dilly-gaming port-forward svc/dilly-admin-auth-server 8089:8089`.

---

## 1. Harden the Underlying Linux / Raspberry Pi Server

Run first on every Raspberry Pi or Linux server (Ubuntu 22.04/24.04, Debian 12, Raspberry Pi OS 64-bit):

```bash
# Standalone Raspberry Pi server (behind Caddy 80/443):
sudo ./deploy/scripts/harden-linux-server.sh --role pi-standalone --disable-password-auth --headless-pi

# Kubernetes control-plane node (Raspberry Pi or VPS):
sudo ./deploy/scripts/harden-linux-server.sh --role control-plane --allow-lan 192.168.1.0/24 --disable-password-auth

# Kubernetes worker node:
sudo ./deploy/scripts/harden-linux-server.sh --role worker --allow-lan 192.168.1.0/24 --disable-password-auth
```

**What it hardens (CIS Linux aligned):**
- Daily automatic security patches (`unattended-upgrades`), `auditd` file-integrity watches, and locked-down non-root `dilly` user (`uid 10001`).
- OpenSSH hardening (`/etc/ssh/sshd_config.d/99-dilly-hardening.conf`), validated with `sshd -t` and safe `authorized_keys` verification before disabling password auth.
- Role-scoped **UFW firewall** (default-deny incoming) + **Fail2ban** SSH brute-force jail.
- CIS kernel/network `sysctl` hardening + high-concurrency WebSocket socket tuning (`somaxconn=4096`).
- Auto-detects **Raspberry Pi**: enables memory cgroups in `/boot/firmware/cmdline.txt` (reboot once if newly added) and optionally disables Bluetooth/Avahi on headless Pis.

---

## 2. Deploy to a Raspberry Pi (Single or All Backends)

### Option A — Deploy Remotely From Your Laptop to Your Pi Over SSH
```bash
# Deploy ONLY Dilly Exchange (:8087) via lightweight native ARM64 systemd (~10 MB RAM!):
./deploy/scripts/deploy-pi.sh dilly-exchange --host pi@192.168.1.50

# Deploy the 3 zero-dep backends (no Postgres/Redis required):
./deploy/scripts/deploy-pi.sh zero-dep --host pi@192.168.1.50

# Deploy ALL 7 backends via ARM64 Docker + Caddy automatic Let's Encrypt HTTPS/WSS:
./deploy/scripts/deploy-pi.sh all --mode docker --host pi@192.168.1.50 --with-caddy --domain apibuild.dillonmay.com
```

### Option B — Run Directly on the Raspberry Pi
```bash
sudo ./deploy/scripts/deploy-pi.sh dilly-exchange              # single backend (native systemd)
sudo ./deploy/scripts/deploy-pi.sh all --with-caddy            # all 7 backends + Caddy reverse proxy
./deploy/scripts/deploy-pi.sh status all                       # check service states
./deploy/scripts/deploy-pi.sh health all                       # HTTP /health & /healthz probes
./deploy/scripts/deploy-pi.sh logs dilly-exchange              # live journalctl logs
sudo ./deploy/scripts/deploy-pi.sh stop dilly-exchange         # stop one backend
```

---

## 3. Install & Harden a Kubernetes Cluster (K3s or kubeadm)

### K3s (Recommended for Raspberry Pi 4/5 Clusters & Lightweight VPS)
```bash
# Control-plane node (CIS-hardened: secrets encryption at rest, audit logging,
# anonymous-auth=false, protect-kernel-defaults=true, Pod Security Admission,
# plus ingress-nginx, cert-manager & Let's Encrypt ClusterIssuer):
sudo ./deploy/scripts/install-k8s.sh \
  --engine k3s \
  --role control-plane \
  --ha-init \
  --tls-san apibuild.dillonmay.com \
  --install-addons \
  --acme-email ops@dillonmay.com

# Join additional Raspberry Pi / Linux worker nodes:
sudo ./deploy/scripts/install-k8s.sh \
  --engine k3s \
  --role worker \
  --server-url https://<CONTROL_PLANE_IP>:6443 \
  --token <NODE_TOKEN>
```

### Upstream Vanilla Kubernetes (`kubeadm` + `containerd` + Calico CNI)
```bash
sudo ./deploy/scripts/install-k8s.sh \
  --engine kubeadm \
  --role control-plane \
  --tls-san apibuild.dillonmay.com \
  --install-addons \
  --acme-email ops@dillonmay.com
```

### Harden Any Existing Cluster & Run Security Audit
```bash
# Enforces Pod Security Standards, Zero-Trust NetworkPolicies, least-privilege RBAC,
# LimitRange/ResourceQuota, generates strong random Secrets, and audits compliance:
./deploy/scripts/harden-k8s-cluster.sh --audit

# Read-only security audit at any time:
./deploy/scripts/harden-k8s-cluster.sh --audit-only
```

---

## 4. Deploy to Kubernetes (Single or All Backends)

```bash
# Single backend to a Raspberry Pi K3s cluster (builds locally & imports into K3s with ZERO registry!):
./deploy/scripts/deploy-k8s.sh dilly-exchange --profile pi --k3s-import

# All 7 backends to a Raspberry Pi K3s cluster (1 replica + Pi-sized DB/Redis):
./deploy/scripts/deploy-k8s.sh all --profile pi --k3s-import

# Multi-arch (linux/amd64 + linux/arm64) build & push + full HA production rollout:
./deploy/scripts/deploy-k8s.sh all --profile ha --push --registry ghcr.io/the-real-dilly --tag v1.0.0

# Deploy just Imperium Royale + Dilly Exchange to an existing cluster:
./deploy/scripts/deploy-k8s.sh rome-royale dilly-exchange

# Operations:
./deploy/scripts/deploy-k8s.sh status
./deploy/scripts/deploy-k8s.sh health all
./deploy/scripts/deploy-k8s.sh logs dilly-exchange
./deploy/scripts/deploy-k8s.sh rollback dilly-exchange
./deploy/scripts/deploy-k8s.sh delete dilly-exchange
```

---

## 5. Docker Compose (single box, or local test)

```bash
./deploy/scripts/gen-env.sh            # once: writes deploy/.env (mode 600) with strong random secrets
# local testing only: ./deploy/scripts/gen-env.sh --dev   (sets DILLY_ENV=dev)
docker compose -f deploy/docker-compose.ha.yml up -d --build
# Or a single backend:
docker compose -f deploy/docker-compose.ha.yml up -d --build dilly-exchange-server
```

- Compose refuses to start until `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `DILLY_SESSION_SECRET` and `DILLY_AUTH_JWT_SECRET` are set (that is what `gen-env.sh` writes). There are no built-in sample passwords any more.
- Every backend port is bound to `127.0.0.1` only. Players reach the servers through Caddy (`deploy-pi.sh --with-caddy`) or another reverse proxy on the same machine, never directly.
- Every Dockerfile runs as non-root `uid 10001` (`dilly`) on `debian:bookworm-slim` (`amd64` + `arm64`) with read-only root filesystem compatibility and dropped Linux capabilities.
- For Dilly Strike Ranked details (migrations, Redis keys, session tokens), see [`dilly-strike/server/README.md`](../dilly-strike/server/README.md).


---

## 6. Secrets: startup checks and rotation

**Startup checks.** Outside dev mode (`DILLY_ENV` unset or `production`) the servers refuse to start (exit code 78) when:

| Server | Refuses when |
| :--- | :--- |
| dilly-hub, dilly-strike | `DILLY_SESSION_SECRET` missing, shorter than 32 characters, or a placeholder |
| dillyverse, dilly-strike, dilly-gone-mad, dilly-hub, dilly-exchange | `DATABASE_URL` / `REDIS_URL` contain a sample password (`dilly_dev_password`, `CHANGE_ME`, ...) or one shorter than 12 characters |
| dilly-auth | `DILLY_AUTH_JWT_SECRET` missing, shorter than 32 characters, or a placeholder |
| dilly-exchange | `DX_ADMIN_SHARED_SECRET` set but shorter than 32 characters or a placeholder |

Set `DILLY_ENV=dev` to run with weak values on your own machine.

**Separate secrets.** `DILLY_SESSION_SECRET` is shared only by dilly-hub (issues hub sign-in tokens) and dilly-strike (checks them for ranked). Dilly ID (dilly-auth) signs with its own `DILLY_AUTH_JWT_SECRET`; it no longer falls back to the session secret. `deploy-pi.sh` gives existing Pi installs a separate Dilly ID secret on its next run (Dilly ID users sign in once more).

**Rotating a secret without signing everyone out** (same steps for `DILLY_SESSION_SECRET` and `DILLY_AUTH_JWT_SECRET`):

1. Copy the current value into `DILLY_SESSION_SECRET_PREVIOUS` (or `DILLY_AUTH_JWT_SECRET_PREVIOUS`).
2. Set a new current value (`openssl rand -hex 32`).
3. Restart the services (`docker compose up -d`, `systemctl restart dilly-*`, or `kubectl rollout restart`). New sign-ins use the new secret; tokens signed with the old one keep working.
4. After 7 days (the token lifetime) remove the `_PREVIOUS` value and restart again.

## 7. Login protection

- **Hub (callsign + PIN):** at most `HUB_LOGIN_IP_MAX` (default 20) sign-in attempts per IP and `HUB_LOGIN_FAIL_MAX` (default 8) wrong PINs per callsign in 10 minutes; both return HTTP 429. Counters live in Redis (`dilly:rl:hub:login:*`) so every hub replica shares them, and fall back to memory without Redis.
- PINs are stored as salted PBKDF2-HMAC-SHA256 (`v2$...`). Older unsalted hashes still work and are upgraded the next time that player signs in.
- **Dilly ID:** the existing 25 requests/minute per IP limit, plus a lockout after 8 wrong passwords per account in 10 minutes.
- Client IPs come from the last `X-Forwarded-For` entry (the one our proxy adds) only when `HUB_TRUST_PROXY=1` / `DILLY_AUTH_TRUST_PROXY=true`; the compose, Pi and Kubernetes configs set these because the servers are only reachable through the proxy. Earlier entries are ignored because clients can forge them.

## 8. Dilly Exchange keeps its market across restarts

Every 5 seconds (`DX_SAVE_INTERVAL_SECS`) Dilly Exchange saves stock prices and candles, admin-listed stocks, player IPOs, DillyCast markets, the leaderboard and market settings, and restores them on start:

| Setup | Where it is saved |
| :--- | :--- |
| Docker Compose, Kubernetes | PostgreSQL table `dx_state` (via `DATABASE_URL`) |
| Raspberry Pi with PostgreSQL | PostgreSQL table `dx_state` |
| Raspberry Pi without PostgreSQL (`zero-dep`) | `/var/lib/dilly-gaming/dilly-exchange/state.dxsnap` |

`DX_STATE_STORE=postgres|file|none` forces a choice. If the store cannot be read at startup (database down), the exchange trades on a fresh market but does not save until it has read the stored one, so it never overwrites good data. Player portfolios are not stored here; they are in Dilly ID cloud saves.

## 9. Backups and restore

```bash
# One backup now (detects native / compose / k8s Postgres):
./deploy/scripts/backup-postgres.sh
# Raspberry Pi / Linux: nightly at 04:17 UTC, keep 14 days in /var/backups/dilly-gaming/postgres:
sudo ./deploy/scripts/backup-postgres.sh --install-timer
./deploy/scripts/backup-postgres.sh --list

# Restore (checks the .sha256, takes a safety backup first, stops the game servers, restores, restarts them):
sudo ./deploy/scripts/restore-postgres.sh --latest
sudo ./deploy/scripts/restore-postgres.sh /var/backups/dilly-gaming/postgres/dillygaming-20261203T041700Z.dump
```

- **Off-site copy:** a backup on the same SD card dies with it. Install `rclone`, configure a remote (for example Cloudflare R2 or Backblaze B2), and put `BACKUP_RCLONE_REMOTE=r2:dilly-backups/postgres` in `/etc/dilly-gaming/backup.env` (or export it before a manual run). Each new backup is copied there.
- **Kubernetes:** `deploy-k8s.sh` installs the `postgres-backup` CronJob (`deploy/k8s/postgres-backup.yaml`, 04:17 UTC, 10 Gi PVC, 14 days). Run one now with `kubectl -n dilly-gaming create job --from=cronjob/postgres-backup pg-backup-manual`. Restore with `restore-postgres.sh --mode k8s <file>` after copying the dump out (`kubectl cp`), and scale the game Deployments to 0 first.
- **Test a restore** every few months on a spare machine: a backup you have never restored is not a backup yet.

## 10. Shared Rust code (`dilly-core`)

All seven Rust servers use one std-only crate, `dilly-core/` at the repository root, for the
code they used to copy between them: reading a complete HTTP request (`http`), the WebSocket
handshake and frames (`ws`), JSON field helpers (`json`), the Redis/PostgreSQL clients and
startup checks (`ha`) and the Redis bus (`redis_bus`). Fix a bug there once and every server
gets it on its next build. There are still no outside libraries.

- Native builds (`cargo build` in `<game>/server`, `deploy-pi.sh`) find it via `path = "../../dilly-core"`.
- Docker builds now use the **repository root** as build context:
  `docker build -f dilly-hub/server/Dockerfile .` (compose and `deploy-k8s.sh` already do this).
  The root `.dockerignore` sends only `dilly-core/` and the `*/server/` sources.

## 11. Tests behind a packet-splitting proxy

```bash
python3 tests/backend/proxy_test.py --build     # all servers, plus Dilly ID if its jar is built
python3 tests/backend/proxy_test.py --only dilly-hub,dilly-strike
```

Starts the real server binaries, each behind a proxy that hands every request over in tiny,
delayed pieces (and holds the body back after the headers), like Cloudflare + the ingress do.
It checks health, WebSocket handshakes, hub sign-in (right account, wrong PIN, missing fields),
the hub token on Dilly Strike ranked, and Dilly ID register/sign-in. The **Backend tests**
GitHub workflow runs it plus every `cargo test` and the Java tests on each push that touches
a server.

## 12. Sign-in monitor

`deploy/scripts/signin_monitor.py` signs in for real every few minutes through the public URL:
health of every server, hub sign-in, the hub token on ranked, and Dilly ID sign-in. It alerts
a Discord / Slack / ntfy webhook when something breaks and again when it recovers.

```bash
# once: create the Dilly ID monitor account (any password you like)
MONITOR_DILLYID_PASSWORD='...' python3 deploy/scripts/signin_monitor.py --register
# Raspberry Pi / Linux: every 5 minutes (writes /etc/dilly-gaming/monitor.env to fill in)
sudo python3 deploy/scripts/signin_monitor.py --install-timer
sudo bash -c 'set -a; . /etc/dilly-gaming/monitor.env; python3 /opt/dilly-gaming/bin/signin_monitor.py --test-alert'
```

From outside your network, the **Sign-in monitor** GitHub workflow runs it every 10 minutes.
Add the repository secrets `MONITOR_HUB_PIN`, `MONITOR_DILLYID_PASSWORD` and (optionally)
`MONITOR_ALERT_WEBHOOK`; until then it only runs the health checks. The monitor's hub
callsign `DillyMonitor` is kept off the hub leaderboard (add more with `HUB_HIDDEN_CALLSIGNS`).
