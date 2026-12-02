# Dilly Gaming — Raspberry Pi & Hardened Kubernetes Deployment Suite

Deploy **ALL 9** or any **SINGLE** backend (7 Rust WebSocket servers + 2 Spring Boot servers: public `dilly-auth` + locked-down loopback-only `dilly-admin-auth`) to a **Raspberry Pi** (native `systemd` or ARM64 Docker) or a **CIS-Hardened Kubernetes Cluster** (K3s on Raspberry Pi / VPS or upstream `kubeadm`).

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

## 5. Local Full-Stack Dev Test (Docker Compose)

```bash
export DILLY_SESSION_SECRET=$(openssl rand -hex 32)
docker compose -f deploy/docker-compose.ha.yml up -d --build
# Or single backend only:
docker compose -f deploy/docker-compose.ha.yml up -d --build dilly-exchange-server
```

- Every Dockerfile runs as non-root `uid 10001` (`dilly`) on `debian:bookworm-slim` (`amd64` + `arm64`) with read-only root filesystem compatibility and dropped Linux capabilities.
- For Dilly Strike Ranked details (migrations, Redis keys, session tokens), see [`dilly-strike/server/README.md`](../dilly-strike/server/README.md).
