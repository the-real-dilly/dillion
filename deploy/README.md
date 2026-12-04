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
| dilly-auth | `DILLY_AUTH_JWT_SECRET` missing, shorter than 32 characters, or a placeholder; or stored e-mails are encrypted with a data key that is neither `DILLY_DATA_KEY` nor `DILLY_DATA_KEY_PREVIOUS` (this check also applies in dev mode) |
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
- PINs are stored as Argon2id (`$argon2id$v=19$m=19456,t=2,p=1$...`). Older hashes (salted PBKDF2 `v2$...`, and the oldest unsalted ones) still work and are upgraded to Argon2id the next time that player signs in.
- Dilly ID passwords are Argon2id as well; bcrypt hashes from before still work and are upgraded on the next sign-in. See section 14.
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

All seven Rust servers use one shared crate, `dilly-core/` at the repository root, for the
code they used to copy between them: reading a complete HTTP request (`http`), the WebSocket
handshake and frames (`ws`), JSON field helpers (`json`), the Redis/PostgreSQL clients and
startup checks (`ha`) and the Redis bus (`redis_bus`). Fix a bug there once and every server
gets it on its next build. It is std-only except for the RustCrypto `sha2`, `hmac` and `pbkdf2`
crates, used only for the PostgreSQL SCRAM-SHA-256 login (cryptography is never hand-written).
dilly-hub additionally uses the RustCrypto `argon2` crate for PIN hashing. All are pure Rust and
build for `linux/arm/v7`; the lock files pin versions that build with the Dockerfiles' Rust 1.83.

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

---

## 13. DMZ Raspberry Pi (Docker Compose behind cloudflared)

The live DMZ box is a Raspberry Pi (`10.60.0.10`, SSH alias `dmzpi`) running the full stack with Docker Compose: PostgreSQL, Redis, all 9 backends and two read-only data viewers. Public traffic arrives through cloudflared; every port is bound to `127.0.0.1`, and the private tools (admin site, viewers) are reached only through an SSH tunnel.

| Path on the Pi | What it is |
| :--- | :--- |
| `/opt/dilly-gaming/src` | Backend sources synced from this repo (build context) |
| `/etc/dilly-gaming/env` | All secrets (root, `chmod 600`), generated by `deploy-pi.sh` / `gen-env.sh` |
| `/etc/dilly-gaming/docker-compose.dmz.yml` | Copy of [`deploy/docker-compose.dmz.yml`](docker-compose.dmz.yml) |

**The Pi runs 32-bit Raspberry Pi OS (armhf) on a 64-bit kernel.** Docker is the armhf build, and its seccomp filter kills 64-bit containers at startup (exit code `159`, SIGSYS). Every image must be `linux/arm/v7`: the backends are built on the Pi, the Spring Boot Dockerfiles use Debian trixie (Eclipse Temurin has no `arm/v7` Java 21 images), and third-party images are pinned with `platform: linux/arm/v7`.

### 13.1 One-time setup on your machine (`~/.ssh/config`)

```sshconfig
Host dmzpi 10.60.0.10
  HostName 10.60.0.10
  User dmay
  IdentityFile ~/.ssh/id_ed25519_dmzpi
  IdentitiesOnly yes

# Admin site + data viewers (all loopback-only on the Pi). Run: ssh dmzpi-admin
Host dmzpi-admin
  HostName 10.60.0.10
  User dmay
  IdentityFile ~/.ssh/id_ed25519_dmzpi
  IdentitiesOnly yes
  LocalForward 127.0.0.1:8089 127.0.0.1:8089
  LocalForward 127.0.0.1:5540 127.0.0.1:5540
  LocalForward 127.0.0.1:8090 127.0.0.1:8090
  ExitOnForwardFailure yes
  ServerAliveInterval 30
  RequestTTY no
  SessionType none
```

### 13.2 First-time setup on the Pi

1. Harden the host (section 1) and install Docker.
2. Create the secrets file `/etc/dilly-gaming/env` (the first `deploy-pi.sh` run writes it, or use `deploy/scripts/gen-env.sh` and copy the result there with `chmod 600`).
3. Install the DMZ override:
   ```bash
   scp deploy/docker-compose.dmz.yml dmzpi:/tmp/ && ssh dmzpi 'sudo install -m 644 /tmp/docker-compose.dmz.yml /etc/dilly-gaming/'
   ```
4. Deploy (13.3), then create the admin owner credentials (13.4).

### 13.3 Build and deploy

Use `deploy/scripts/deploy-dmz.sh` from the repo root. It syncs only the sources the chosen services need
(plus `dilly-core` and `.dockerignore` for Rust builds), installs the repo's DMZ override on the Pi,
rebuilds and restarts just those services with both compose files and the Pi's secrets file, then
health-checks them.

```bash
./deploy/scripts/deploy-dmz.sh dilly-hub                 # one service
./deploy/scripts/deploy-dmz.sh dilly-hub dilly-strike    # several
./deploy/scripts/deploy-dmz.sh all                       # groups: all zero-dep ha auth admin viewers
./deploy/scripts/deploy-dmz.sh dilly-hub --restart       # restart only (no sync, no rebuild)
./deploy/scripts/deploy-dmz.sh dilly-hub --logs          # follow logs
./deploy/scripts/deploy-dmz.sh status                    # containers + health of all 9 services
```

**Windows app:** `deploy/scripts/deploy-dmz-gui.ps1` opens a window with the same actions: tick services, then
Deploy, Restart, Status or Follow logs, with output streamed into the window. Make a desktop shortcut whose target is
`powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File <repo>\deploy\scripts\deploy-dmz-gui.ps1`.

Add `--dry-run` to see what would run, `--no-build` to skip the image build, `--host <alias>` for another Pi.
Rust and Java builds on the Pi take several minutes; the Java services need about a minute to answer health checks.

Do not use `deploy-pi.sh --host dmzpi` for this box: it runs compose without the DMZ override, which drops the
loopback port bindings, limits, the ops network and the JVM heap settings.

Manual equivalent (what the script runs on the Pi):
```bash
ssh dmzpi 'cd /opt/dilly-gaming/src/deploy && sudo docker compose -p dilly   --env-file /etc/dilly-gaming/env   -f docker-compose.ha.yml -f /etc/dilly-gaming/docker-compose.dmz.yml   up -d --build <service...>'
```

### 13.4 Admin site owner credentials (once, or to reset)

`dilly-admin-auth` refuses every login until an owner password and a TOTP 2FA key exist. Generate them with the app's built-in `--init-owner` command:

```bash
ssh dmzpi 'sudo docker run --rm --entrypoint java dilly-dilly-admin-auth-server \
  -jar /app/dilly-admin-auth-server.jar --init-owner --username dillon'
```

It prints a random password, a TOTP secret, an `otpauth://` URI and a bcrypt hash of the password.

1. Save the password and TOTP secret in your password manager. They are shown only once: the server keeps only the bcrypt hash.
2. On the Pi, back up `/etc/dilly-gaming/env`, then add or replace these lines. Keep the single quotes around the hash: they stop compose from expanding the `$` signs in it.
   ```
   ADMIN_USERNAME=dillon
   ADMIN_PASSWORD_BCRYPT='$2a$12$...'
   ADMIN_TOTP_SECRET=...
   ```
   Keep the existing `ADMIN_JWT_SECRET` and `DX_ADMIN_SHARED_SECRET`. If you take the new ones it prints, set the same `DX_ADMIN_SHARED_SECRET` for `dilly-exchange-server` as well and restart both.
3. Restart only the admin container:
   ```bash
   ssh dmzpi 'cd /opt/dilly-gaming/src/deploy && sudo docker compose -p dilly \
     --env-file /etc/dilly-gaming/env -f docker-compose.ha.yml -f /etc/dilly-gaming/docker-compose.dmz.yml \
     up -d --no-deps --no-build dilly-admin-auth-server'
   ```
4. Add the TOTP key to an authenticator app: enter the secret as a setup key, or show a QR code in the terminal:
   ```bash
   ssh dmzpi "qrencode -t ansiutf8 'otpauth://totp/DillyExchangeAdmin:dillon?secret=<TOTP_SECRET>&issuer=DillyExchangeAdmin&digits=6&period=30'"
   ```

The TOTP secret can be read again later with `ssh dmzpi 'sudo grep ADMIN_TOTP_SECRET /etc/dilly-gaming/env'`. A lost password cannot be recovered: run these steps again to set a new one.

### 13.5 Admin site and data viewers

```bash
ssh dmzpi-admin      # keep it open; Ctrl+C closes the tunnel
```

| Local URL | Tool | Notes |
| :--- | :--- | :--- |
| http://localhost:8089 | Admin site (`dilly-admin-auth`) | Username, password and 6-digit TOTP code |
| http://localhost:5540 | Redis Commander | Read-only (`READ_ONLY=true`), pre-connected to the stack Redis |
| http://localhost:8090 | pgweb | Read-only (`--readonly`), pre-connected to the `dillygaming` database |

The admin site's own tabs (after signing in):

| Tab | What it shows or does |
| :--- | :--- |
| Game Stats | Saved progress and leaderboards per game (hub accounts, Strike kills and ranked ladder, Gone Mad players and chat, DillyVerse worlds, Exchange state, Dilly ID accounts) and 24-hour activity |
| Players & Activity | Every player seen (last seen, games, IPs, failed sign-ins) and a filterable event feed: joins, leaves, sign-ins, failed sign-ins, chat |
| Metrics | Players and rooms per game over time, sampled every minute |
| Database | Browse, filter, sort, edit, add and delete rows in any table by primary key; a read-only SQL box (5 s limit, 500 rows). Password and PIN hashes are hidden and cannot be edited |
| Redis Cache | Search keys with a pattern, view any type, edit strings and hash fields, set TTLs, delete keys |

Every edit is written to the Security tab's audit log with its before and after values. The audit log, player activity
(`dilly_activity`, 90 days) and metrics (`dilly_metrics`, 30 days) are stored in Postgres, so they survive restarts.
Retention is set with `ADMIN_ACTIVITY_RETENTION_DAYS` and `ADMIN_METRICS_RETENTION_DAYS`. The game servers report
player events on the Redis bus (`dilly:bus:events`); the admin site records them.

Both viewers are defined in `deploy/docker-compose.dmz.yml` and start with the deploy in 13.3. RedisInsight is not used: it ships only 64-bit images, which the Pi's armhf Docker cannot run.

### 13.6 Data persistence

- PostgreSQL data is in the Docker volume `dilly_pg_data` and Redis data in `dilly_redis_data`. Restarts, rebuilds and reboots keep them. Redis writes an append-only file plus snapshots.
- `docker compose down -v` (or removing those volumes) **deletes all data**. Use `down` without `-v`.
- There is no backup job on the DMZ Pi yet; see section 9 to install the nightly PostgreSQL backup.

### 13.7 Hardening in place

**Router (Alta, site "gamma", Settings > Firewall)**
- DMZ `10.60.0.0/24` is blocked from every private range, including the WAN side: the rules "Block DMZ to 192.168"
  and "Block DMZ to 10.x" use zones LAN > LAN, so "Block DMZ to WAN private" (LAN > WAN, `192.168.0.0/16`) also
  blocks the ISP modem at `192.168.1.1`. It must stay above "Allow DMZ HTTPS/HTTP out". The guest network has the
  same rule ("Block Guest to WAN private").
- No port forwards: all public traffic arrives through the Cloudflare tunnel.
- IDS/IPS inline at High; offenders are blocked for 6 hours (a false positive on the tunnel would cut the site for that long).

**Pi host**
- UFW: default deny in and out; SSH only from the lab LAN; outbound allow list (DNS to the gateway, HTTP/HTTPS, NTP, tunnel).
- Docker-routed traffic skips UFW's OUTPUT rules, so `/etc/ufw/after.rules` adds a `DOCKER-USER` chain that drops
  container traffic to `10/8`, `172.16/12`, `192.168/16` and `169.254/16` leaving `eth0` (DNS to `10.60.0.1` allowed).
- SSH: keys only, user `dmay` only, no root; forwarding limited to the three tunnel ports
  (`/etc/ssh/sshd_config.d/05-dilly-forwarding.conf`).
- Kernel command line (`/boot/firmware/cmdline.txt`) adds `cgroup_enable=memory cgroup_memory=1` (memory limits work)
  and `lsm=...,apparmor,...` (AppArmor active; containers run with `docker-default`).
- fail2ban, auditd, unattended-upgrades; exim4 masked; `log_martians=1`.

**Containers** (`deploy/docker-compose.dmz.yml`)
- Memory and process limits on every container; all capabilities dropped and `no-new-privileges`
  (Postgres and Redis keep only what their entrypoints need).
- The admin site and both viewers live on a separate `ops` network (`172.30.0.0/24`) with Postgres, Redis and
  Dilly Exchange only, so the other game servers cannot reach them. The admin site accepts only `127.0.0.1` and the
  ops gateway `172.30.0.1` (connections through its published loopback port).

### 13.8 Troubleshooting

- **Container restarts with exit code `159`**: it is a 64-bit image. Use its `linux/arm/v7` image instead.
- **Image pulls from Docker Hub time out** (`Download failed, retrying ... connection timed out` in `journalctl -u docker`): Docker keeps retrying, and large layers eventually arrive. Images on `ghcr.io` download more reliably from this network.
- **`ssh dmzpi-admin` exits right away**: a local port (8089, 5540 or 8090) is already in use, often by another open tunnel. Close it first.
## 14. Passwords, data at rest and post-quantum readiness

**What a quantum computer would and would not break.** Shor's algorithm breaks public-key
key exchange and signatures (RSA, ECDH, ECDSA). It does not apply to hashes, HMAC or AES; Grover's
algorithm at most halves their effective strength. So the upgrades are:

| What | Where | Now | Quantum-safe? |
| :--- | :--- | :--- | :--- |
| Dilly ID passwords | `dilly_users.password_hash` (dilly-auth) | Argon2id m=19 MiB, t=2, p=1 (was bcrypt-11; upgraded on next sign-in) | Yes: one-way, memory-hard; Grover only speeds up guessing, which the cost already limits |
| Hub PINs | `dilly_accounts.pin_hash` (dilly-hub) | Argon2id m=19 MiB, t=2, p=1 (was PBKDF2-HMAC-SHA256 60k; upgraded on next sign-in) | Yes, same reason. A 4-digit PIN stays guessable offline whatever the hash: the sign-in rate limits are what protect it online |
| Admin owner password | `ADMIN_PASSWORD_HASH` env (dilly-admin-auth) | Argon2id from `--init-owner` / `--hash-password` (old bcrypt-12 `ADMIN_PASSWORD_BCRYPT` still accepted) | Yes |
| Dilly ID e-mail addresses | `dilly_users.email` | AES-256-GCM with `DILLY_DATA_KEY` (`enc:v1:<keyid>:...`), encrypted on the next save of each account | Yes: AES-256 keeps ~128-bit strength against Grover |
| Admin TOTP secret | `ADMIN_TOTP_SECRET` env | Optional AES-256-GCM seal with `ADMIN_DATA_KEY` | Yes (only useful when the key is stored apart from the sealed value) |
| Sign-in tokens (hub, Dilly ID, admin), exchange bridge | `DILLY_SESSION_SECRET`, `DILLY_AUTH_JWT_SECRET`, `ADMIN_JWT_SECRET`, `DX_ADMIN_SHARED_SECRET` | HMAC-SHA256, 256-bit keys from `gen-env.sh` (32-character minimum enforced at startup) | Yes: symmetric MACs; nothing to change |
| PostgreSQL login | role password | SCRAM-SHA-256 (was md5 setting) | Not a quantum topic; SCRAM stops the stored verifier from being a password equivalent |
| Browser to Cloudflare | Cloudflare edge TLS | Hybrid X25519MLKEM768 whenever the browser offers it (current Chrome, Edge, Firefox, Safari); automatic | Yes for those browsers |
| Cloudflare to the Pi | cloudflared tunnel (QUIC) | Prefers X25519MLKEM768 by default (cloudflared 2024.2.1+) | Yes; `--post-quantum` makes it mandatory |
| Inside the Pi | cloudflared to containers, containers to Postgres/Redis | Plain TCP on loopback / the Docker bridge, one host | No encryption to break: traffic never leaves the machine. Someone who can read it already controls the host |

**New environment variables**

| Variable | Service | What it is |
| :--- | :--- | :--- |
| `DILLY_DATA_KEY` | dilly-auth | 256-bit AES-GCM key, 64 hex chars (`openssl rand -hex 32`). Unset = e-mails stored as before, with a warning in the log |
| `DILLY_DATA_KEY_PREVIOUS` | dilly-auth | Old key during a rotation (still decrypts) |
| `ADMIN_PASSWORD_HASH` | dilly-admin-auth | Argon2id owner hash; takes precedence over `ADMIN_PASSWORD_BCRYPT` |
| `ADMIN_DATA_KEY` / `ADMIN_DATA_KEY_PREVIOUS` | dilly-admin-auth | Opens an `enc:v1:` sealed `ADMIN_TOTP_SECRET` |

`gen-env.sh` creates `DILLY_DATA_KEY` and `ADMIN_DATA_KEY` for new installs; `deploy-pi.sh` adds a
`DILLY_DATA_KEY` to an existing `/etc/dilly-gaming/env` that has none. **Back up the data keys with
your other secrets:** encrypted e-mails (also in database backups) cannot be read without them, and
dilly-auth refuses to start when the stored values use a key it does not have.

**Rotating `DILLY_DATA_KEY`:** move the current value to `DILLY_DATA_KEY_PREVIOUS`, set a new
`DILLY_DATA_KEY`, restart dilly-auth. Each account is re-encrypted with the new key when it is
next saved (every sign-in saves it). Keep the previous key until no old values remain:
`SELECT count(*) FROM dilly_users WHERE email LIKE 'enc:v1:%' AND substring(email, 8, 8) <> '<new key id>';`
(the key id is the 8 hex characters after `enc:v1:` in a freshly written value).

**Admin owner password and TOTP** (dilly-admin-auth):

```bash
# Upgrade an existing bcrypt owner hash to Argon2id without changing the password (reads the password from stdin):
sudo docker run --rm -it --entrypoint java dilly-dilly-admin-auth-server -jar /app/dilly-admin-auth-server.jar --hash-password
# -> ADMIN_PASSWORD_HASH='$argon2id$...'   (put it in the env file, keep the single quotes)

# Seal the existing TOTP secret with ADMIN_DATA_KEY (the authenticator app keeps working):
sudo docker run --rm -it -e ADMIN_DATA_KEY --entrypoint java dilly-dilly-admin-auth-server -jar /app/dilly-admin-auth-server.jar --seal-secret
# -> ADMIN_TOTP_SECRET=enc:v1:...
```

`--init-owner` now prints `ADMIN_PASSWORD_HASH` (Argon2id) and a sealed `ADMIN_TOTP_SECRET`; it
reuses `ADMIN_DATA_KEY` from its environment, or prints a new one. Sealing only protects the TOTP
secret if `ADMIN_DATA_KEY` is kept somewhere the sealed value is not (for example a separate
root-only env file); with both in one file it only keeps the secret out of casual view
(`grep`, screen sharing). After a successful sign-in with an old bcrypt hash the audit log shows
`PASSWORD_HASH_LEGACY`, and `/health` reports `"passwordHash": "bcrypt"` until it is replaced.

**PostgreSQL: md5 to SCRAM-SHA-256.** The compose and Kubernetes files now start PostgreSQL with
`password_encryption=scram-sha-256` and `POSTGRES_HOST_AUTH_METHOD=scram-sha-256` (new databases).
The Rust servers' client (`dilly-core`) speaks SCRAM-SHA-256 (it used to know only md5, which made
every Rust server fail with `Unsupported PG auth type 10` against a role whose password is stored
as SCRAM). For an **existing** database:

1. Deploy the new images first (Rust servers need the SCRAM-capable `dilly-core`).
2. Restart PostgreSQL with the new compose file, then check `SHOW password_encryption;` says `scram-sha-256`.
3. Re-set the role password once, to the same value as in the env file. Changing
   `password_encryption` does not convert stored md5 hashes; only setting the password again does:
   ```bash
   docker compose exec postgres psql -U dilly -d dillygaming -c '\password dilly'
   # check: SELECT rolname, left(rolpassword, 14) FROM pg_authid WHERE rolcanlogin;  -> SCRAM-SHA-256$
   ```
4. Optional, to refuse md5 logins entirely: in `$PGDATA/pg_hba.conf` change the last line
   `host all all all md5` to `host all all all scram-sha-256` and run `SELECT pg_reload_conf();`.
   (`md5` lines already use SCRAM for roles whose password is stored as SCRAM.)

**cloudflared.** Versions 2024.2.1 and newer prefer post-quantum key agreement on the tunnel by
default (log line `Tunnel connection curve preferences: [X25519MLKEM768 ...]`). To make it mandatory
(the tunnel refuses to connect without it) add `--post-quantum` to `tunnel run`, or set
`TUNNEL_POST_QUANTUM=true`, and keep the default QUIC protocol.
