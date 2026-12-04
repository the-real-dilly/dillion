# Dilly Gaming — Backend Architecture & Reference Documentation

This document describes the complete backend architecture for **Dilly Gaming** (`apibuild.dillonmay.com`), covering all **9 production services** (7 Rust WebSocket/HTTP game servers + 2 Spring Boot Java 21 security/identity servers), the **Redis Live Ops & Inter-Backend Messaging Bus**, **PostgreSQL 16 HA persistence**, **Zero-Trust Kubernetes hardening**, and **wire protocols**.

> **Deployment & Operations**: For step-by-step Raspberry Pi, Docker Compose, and Kubernetes deployment instructions, see [`deploy/README.md`](../deploy/README.md).

---

## 1. High-Level System Architecture

All public web and mobile clients connect over HTTPS/WSS to `apibuild.dillonmay.com`, terminated by **NGINX Ingress** (Kubernetes) or **Caddy** (Raspberry Pi / standalone) with automatic Let's Encrypt TLS. The **Owner Admin Control Plane** (`dilly-admin-auth`) is never exposed to the public internet and is reachable strictly over loopback SSH port-forwarding or `kubectl port-forward`.

```mermaid
flowchart TB
    subgraph Clients["Clients (Web & Mobile)"]
        WEB["Static Site & Game Frontends\n(Dilly Exchange, Empire Tycoon, DGM, Strike, Royale, Hub)"]
        ADMIN_UI["Owner Admin Console\n(admin/index.html via SSH / port-forward)"]
    end

    subgraph Edge["TLS Edge & Reverse Proxy (apibuild.dillonmay.com)"]
        PROXY["NGINX Ingress / Caddy\nTLS 1.3 · WS Upgrade · Rate Limits (40 rps / 64 conns)"]
    end

    subgraph PublicRust["Game Backends (Rust · Zero-Runtime Overhead)"]
        DV["dillyverse-server :8080\nPath: /"]
        DS["dilly-strike-server :8081\nPath: /strike & /strike/ranked"]
        DGM["dilly-gone-mad-server :8082\nPath: /mad"]
        HUB["dilly-hub-server :8083\nPath: /api"]
        RR["rome-royale-server :8085\nPath: /rome"]
        ET["empire-tycoon-server :8086\nPath: /tycoon"]
        DX["dilly-exchange-server :8087\nPath: /dx"]
    end

    subgraph JavaServices["Identity & Control Plane (Spring Boot · Java 21)"]
        AUTH["dilly-auth-server :8088\nPath: /auth (Dilly ID + Cloud Saves)"]
        ADMIN["dilly-admin-auth-server :8089\nPRIVATE ONLY (Loopback / ClusterIP)"]
    end

    subgraph DataLayer["Data & Messaging Layer"]
        PG[("PostgreSQL 16 HA\n:5432")]
        REDIS[("Redis 7 HA\n:6379\nTelemetry · Pub/Sub · KV · Rate Limits")]
    end

    WEB -->|"HTTPS / WSS"| PROXY
    ADMIN_UI -->|"Loopback Tunnel ONLY"| ADMIN

    PROXY -->|"/"| DV
    PROXY -->|"/strike"| DS
    PROXY -->|"/mad"| DGM
    PROXY -->|"/api"| HUB
    PROXY -->|"/rome"| RR
    PROXY -->|"/tycoon"| ET
    PROXY -->|"/dx"| DX
    PROXY -->|"/auth"| AUTH

    DV & DS & DGM & HUB & DX & AUTH -->|"SQL (5432)"| PG
    DV & DS & DGM & HUB & RR & ET & DX & AUTH -->|"RESP (6379)"| REDIS
    ADMIN -->|"HMAC-SHA256 /internal/admin/*"| DX
    ADMIN -->|"Ops Telemetry & Commands (6379)"| REDIS
```

---

## 2. Backend Service Catalog

| Service | Binary / Artifact | Runtime | Port | Public Path | Health / Ready | K8s Scaling (HA) | Primary Stores | Role |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **Dillyverse** | `dillyverse-server` | Rust | `8080` | `/` | `/healthz`, `/readyz` | 3–12 pods (HPA 70% CPU, PDB min 2) | PostgreSQL + Redis | Shared open-world multiplayer rooms |
| **Dilly Strike** | `dilly-strike-server` | Rust | `8081` | `/strike` | `/healthz`, `/readyz` | 3–12 pods (HPA) | PostgreSQL + Redis | Tactical shooter rooms + Ranked MMR matchmaking |
| **Dilly Gone Mad** | `dilly-gone-mad-server` | Rust | `8082` | `/mad` | `/healthz`, `/readyz` | 3–12 pods (HPA) | PostgreSQL + Redis | Flagship 3D open-world multiplayer & heist sync |
| **Dilly Hub** | `dilly-hub-server` | Rust | `8083` | `/api` | `/healthz`, `/readyz` | 3–12 pods (HPA) | PostgreSQL + Redis | Callsign+PIN hub auth, global profiles, login rate limits |
| **Imperium Royale** | `rome-royale-server` | Rust | `8085` | `/rome` | `/health` | 2–8 pods (HPA) | In-Memory + Redis Bus | 20Hz authoritative card-battler PvP matchmaking |
| **Empire Tycoon** | `empire-tycoon-server` | Rust | `8086` | `/tycoon` | `/health` | 2–8 pods (HPA) | In-Memory + Redis Bus | Real-time syndicates, co-op mega-projects, order-driven stocks |
| **Dilly Exchange** | `dilly-exchange-server` | Rust | `8087` | `/dx` | `/health` | Stateful HA + Persist | PostgreSQL (`dx_state`) + Redis KV/Bus | Flagship 100% order-driven stock/options exchange, Level-2 book, DillyCast |
| **Dilly ID Auth** | `dilly-auth-server` | Spring Boot (Java 21) | `8088` | `/auth` | `/healthz`, `/readyz` | 2–6 pods (HPA) | PostgreSQL (or H2 dev) + Redis Bus | Cross-game user accounts, JWT sessions, multi-device cloud saves |
| **Owner Admin Auth** | `dilly-admin-auth-server` | Spring Boot (Java 21) | `8089` | *(Private)* | `/healthz`, `/readyz` | 1–2 pods (No Ingress) | Redis Ops Bus + Audit Log | 2FA owner vault, Live Ops dashboard API, signed HMAC exchange controls |

---

## 3. Redis Telemetry & Cross-Backend Messaging Bus

Every one of the **9 backends** embeds a zero-dependency RESP client (`redis_bus.rs` in all 7 Rust services, `RedisOpsService` / `RedisTelemetryPublisher` in both Spring Boot services). Outbound writes run on a **bounded non-blocking background writer thread** so game ticks and WebSocket locks never stall if Redis is temporarily unreachable.

```mermaid
flowchart LR
    subgraph Publishers["All 9 Backends (7 Rust + 2 Spring Boot)"]
        S1["dilly-exchange :8087"]
        S2["empire-tycoon :8086"]
        S3["rome-royale :8085"]
        S4["dilly-gone-mad :8082"]
        S5["dilly-strike :8081"]
        S6["dillyverse :8080"]
        S7["dilly-hub :8083"]
        S8["dilly-auth :8088"]
    end

    subgraph Redis["Redis 7 HA (:6379)"]
        POD["SETEX dilly:metrics:pod:*\n(15s TTL · 3s heartbeat)"]
        REG["HSET dilly:metrics:registry\n(pod -> last_seen_ms)"]
        EVLOG["LPUSH/LTRIM dilly:bus:event_log\n(Ring buffer: latest 200 events)"]
        PUB_TEL["Pub/Sub: dilly:bus:telemetry"]
        PUB_EV["Pub/Sub: dilly:bus:events"]
        PUB_CMD["Pub/Sub: dilly:bus:commands"]
        KV["KV & App State\ndilly:dx:prices · dilly:dx:leaderboard\ndilly:rl:hub:login:* · dilly:ranked:*"]
    end

    subgraph Control["Owner Admin Control Plane"]
        ADM["dilly-admin-auth :8089\n/api/admin/ops/overview\n/api/admin/ops/events\n/api/admin/ops/command"]
        DASH["Admin Live Ops UI\n(admin/index.html)"]
    end

    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 -->|"3s Heartbeats"| POD
    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 -->|"Register Pod"| REG
    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 -->|"Live Telemetry"| PUB_TEL
    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 -->|"Game / Trade / Ops Events"| EVLOG
    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 -->|"Event Fan-Out"| PUB_EV

    PUB_CMD -->|"Broadcast / Announce / Control"| S1 & S2 & S3 & S4 & S5 & S6 & S7
    PUB_EV -->|"Cross-Service Awareness"| S1 & S2 & S3 & S4 & S5 & S6 & S7

    POD & REG & EVLOG -->|"Live Snapshot"| ADM
    ADM -->|"PUBLISH Command"| PUB_CMD
    DASH <-->|"Authenticated HTTPS/Loopback"| ADM
```

### Redis Key & Channel Taxonomy

| Key / Channel Pattern | Type | Owner(s) | TTL / Cap | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `dilly:metrics:pod:<service>:<pod_id>` | String (JSON) | All 9 services | `15s` (refreshed every 3s) | Per-pod live status, online players, active rooms, Postgres status, uptime, custom metrics |
| `dilly:metrics:registry` | Hash | All 9 services | Stale entries pruned on read | Index of active `<service>:<pod_id>` -> epoch ms |
| `dilly:bus:event_log` | List (JSON) | All 9 services | Ring buffer (`200` items) | Persistent recent activity stream (trades, IPOs, halts, matchmaking, logins, admin ops) |
| `dilly:bus:telemetry` | Pub/Sub | All 9 services | Ephemeral | Real-time heartbeat stream |
| `dilly:bus:events` | Pub/Sub | All 9 services | Ephemeral | Real-time cross-backend domain event fan-out |
| `dilly:bus:commands` | Pub/Sub | `dilly-admin-auth` -> Game backends | Ephemeral | Live admin commands (e.g., global announcements, market alerts, broadcast actions) |
| `dilly:dx:prices` | String (JSON) | `dilly-exchange-server` | Persistent | Fast Redis backup of live order-driven stock prices & volumes |
| `dilly:dx:leaderboard` | String (JSON) | `dilly-exchange-server` | Persistent | Live Global Wall Street Leaderboard persisted across restarts |
| `dilly:rl:hub:login:ip:<ip>` | Counter | `dilly-hub-server` | 10 min window | Distributed per-IP login rate limit (`HUB_LOGIN_IP_MAX`, default 20) |
| `dilly:rl:hub:login:fail:<callsign>` | Counter | `dilly-hub-server` | 10 min window | Distributed failed PIN lockout (`HUB_LOGIN_FAIL_MAX`, default 8) |
| `dilly:ranked:queue` / `mm_lock` / `active:*` / `cooldown:*` | Lists / Locks / Keys | `dilly-strike-server` | Session / Cooldown | Multi-replica Ranked matchmaking queue, leader lock, active matches, dodge cooldowns |

---

## 4. Dilly Exchange: Order-Driven Flow, Level-2 Book & Persistence

Dilly Exchange (`dilly-exchange-server :8087`) connects **cloud-first** (`wss://apibuild.dillonmay.com/dx`) and operates **100% order-driven** in cloud mode: stock prices and volume never drift on fake random ticks and there are zero fake bot traders.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Dilly Exchange Client (React)
    participant DX as dilly-exchange-server (:8087)
    participant Redis as Redis 7 (:6379)
    participant PG as PostgreSQL 16 (dx_state)
    participant Admin as dilly-admin-auth (:8089)

    Note over DX,PG: Startup Hydration
    DX->>PG: Load dx_state snapshot (stocks, candles, IPOs, DillyCast, halts)
    DX->>Redis: GET dilly:dx:prices & GET dilly:dx:leaderboard

    Note over Client,DX: Cloud-First Connect & Immediate Hydration
    Client->>DX: GET /api/market & GET /api/leaderboard
    DX-->>Client: Live stocks, halts, restingOrders, real leaderboard
    Client->>DX: WebSocket Upgrade (wss://apibuild.dillonmay.com/dx)
    DX-->>Client: Initial exchange_tick + leaderboard

    Note over Client,Redis: Real Market Trade (Stock or Option)
    Client->>DX: WS {"type":"trade_stock", ticker, side, shares}
    DX->>DX: Enforce !market_halted && !stock.halted
    DX->>DX: Apply real order-impact price move + prune crossed resting_orders
    DX->>Redis: SET dilly:dx:prices + LPUSH/PUBLISH dilly:bus:events
    DX-->>Client: Broadcast updated exchange_tick to all clients
    Client->>DX: WS {"type":"sync_trader", name, netWorth, rankTitle}
    DX->>Redis: SET dilly:dx:leaderboard
    DX-->>Client: Broadcast updated leaderboard to all clients

    Note over Client,DX: Live Cloud Level-2 Order Book
    Client->>DX: WS {"type":"place_limit_order", orderId, ticker, side, shares, limitPrice}
    DX-->>Client: Broadcast snapshot with updated restingOrders[]
    Client->>DX: WS {"type":"cancel_limit_order", orderId}
    DX-->>Client: Broadcast snapshot with order removed

    Note over DX,PG: Periodic Durable Snapshot (every 5s)
    DX->>PG: Upsert full market snapshot into dx_state

    Note over Admin,Client: Owner Admin Circuit Breaker (HMAC-SHA256)
    Admin->>DX: POST /internal/admin/market-control {"marketHalted":true}\n(X-DX-Admin-Timestamp + X-DX-Admin-Signature)
    DX->>DX: Verify HMAC-SHA256 + timestamp freshness
    DX->>Redis: Emit MARKET_CONTROL event
    DX-->>Client: Broadcast exchange_tick (marketHalted: true)
    Client->>Client: Display Circuit Breaker Banner & Block New Orders
```

### Cross-Game Bridge: Empire Tycoon <-> Dilly Exchange
- **Empire Tycoon** (`empire-tycoon/app`) auto-connects on startup to BOTH:
  1. `wss://apibuild.dillonmay.com/tycoon` (`empire-tycoon-server :8086`) for real-time syndicates, co-op mega-projects, cash gifts, and its own order-driven 5-ticker exchange.
  2. `wss://apibuild.dillonmay.com/dx` (`dilly-exchange-server :8087`) via `useDillyExchangeBridge` so a player's live Empire Tycoon company registers as a tradable Player Venture IPO (`register_tycoon_player`) and pulls live Dilly Exchange stocks & Global Wall Street Leaderboard data.

---

## 5. Identity, Session Security & Admin Vault Flows

The platform enforces strict secret separation and zero-trust boundaries between public player accounts, hub ranked sessions, and the owner admin vault.

```mermaid
sequenceDiagram
    autonumber
    participant Player as Player Browser
    participant Auth as dilly-auth (:8088)
    participant Hub as dilly-hub (:8083)
    participant Strike as dilly-strike (:8081)
    participant Owner as Owner Browser (Tunnel)
    participant Admin as dilly-admin-auth (:8089)
    participant DX as dilly-exchange (:8087)

    Note over Player,Auth: 1. Dilly ID Cross-Game Account & Cloud Saves
    Player->>Auth: POST /auth/api/auth/login (username, password)
    Auth->>Auth: Rate limit (25/min IP, 8 fails/10m lockout) + Argon2id verify (bcrypt legacy, upgraded on sign-in)
    Auth-->>Player: JWT signed with DILLY_AUTH_JWT_SECRET (7d, supports _PREVIOUS rotation)
    Player->>Auth: PUT /auth/api/saves/{gameId} (Bearer JWT + save JSON)
    Auth-->>Player: Synced across devices (PostgreSQL)

    Note over Player,Strike: 2. Hub Callsign+PIN & Dilly Strike Ranked Token
    Player->>Hub: POST /api/login (callsign, PIN)
    Hub->>Hub: Redis rate limit (dilly:rl:hub:login:*) + Argon2id PIN check (PBKDF2 legacy, upgraded on sign-in)
    Hub-->>Player: Session token signed with DILLY_SESSION_SECRET
    Player->>Strike: WS /strike/ranked (Bearer Hub Session Token)
    Strike->>Strike: Verify DILLY_SESSION_SECRET (or _PREVIOUS) -> Join Ranked MMR Queue

    Note over Owner,DX: 3. Owner-Only Admin Vault (NEVER Public)
    Owner->>Admin: POST /api/admin/auth/login (username, password, TOTP 2FA code)
    Admin-->>Owner: Short-lived Admin Session Token + Audit Log Entry
    Owner->>Admin: POST /api/admin/exchange/ipo (Bearer Admin Token)
    Admin->>DX: POST /internal/admin/ipo\nSigned HMAC-SHA256(ts + method + path + body, DX_ADMIN_SHARED_SECRET)
    DX-->>Admin: 200 OK (Updated market state)
    Admin-->>Owner: 200 OK + Recorded in /api/admin/audit
```

### Secret Separation & Startup Fail-Closed Checks

Outside `DILLY_ENV=dev`, servers exit immediately with code `78` if required secrets are missing, placeholder values, or below minimum entropy:

| Secret Environment Variable | Used By | Purpose | Rotation Support |
| :--- | :--- | :--- | :--- |
| `DILLY_AUTH_JWT_SECRET` | `dilly-auth` | Signs Dilly ID player JWTs (>= 32 chars) | `DILLY_AUTH_JWT_SECRET_PREVIOUS` |
| `DILLY_SESSION_SECRET` | `dilly-hub`, `dilly-strike` | Signs Hub sessions verified by Strike Ranked (>= 32 chars) | `DILLY_SESSION_SECRET_PREVIOUS` |
| `DX_ADMIN_SHARED_SECRET` | `dilly-admin-auth`, `dilly-exchange` | HMAC-SHA256 authentication on `/internal/admin/*` (>= 32 chars) | Rolling update both pods |
| `DATABASE_URL` | `dillyverse`, `dilly-strike`, `dilly-gone-mad`, `dilly-hub`, `dilly-exchange`, `dilly-auth` | PostgreSQL 16 connection string (password >= 12 chars) | K8s Secret + rollout |
| `REDIS_URL` | All 9 services | Redis 7 connection string (password >= 12 chars in prod) | K8s Secret + rollout |

---

## 6. Zero-Trust Kubernetes NetworkPolicy Topology

Defined in [`deploy/k8s/hardening/network-policies.yaml`](../deploy/k8s/hardening/network-policies.yaml), the `dilly-gaming` namespace enforces **`default-deny-all`** for both Ingress and Egress, opening only minimal port-scoped paths. All pods run non-root (`uid 10001`), `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `seccompProfile: RuntimeDefault`, and `capabilities.drop: ["ALL"]`.

```mermaid
flowchart TB
    subgraph External["External / Cluster System Namespaces"]
        ING["ingress-nginx / kube-system\n(Public Edge Controller)"]
        DNS["kube-system\nCoreDNS (UDP/TCP 53)"]
        KUBECTL["Owner Loopback\n(kubectl port-forward)"]
    end

    subgraph NS["Namespace: dilly-gaming (default-deny-all)"]
        subgraph HA_Backends["Label: dilly.role=game-backend + dilly.datastore-access=true"]
            HA_PODS["dillyverse (:8080) · dilly-strike (:8081)\ndilly-gone-mad (:8082) · dilly-hub (:8083)\ndilly-exchange (:8087) · dilly-auth (:8088)"]
        end

        subgraph Stat_Backends["Label: dilly.role=game-backend (NO DB access)"]
            MEM_PODS["rome-royale (:8085)\nempire-tycoon (:8086)"]
        end

        subgraph AdminPlane["Label: dilly.role=admin-control (ZERO Public Ingress)"]
            ADM_POD["dilly-admin-auth (:8089)"]
        end

        subgraph Stores["Stateful Datastores"]
            PG_POD[("postgres-ha\nTCP :5432")]
            RD_POD[("redis-ha\nTCP :6379")]
        end
    end

    ING -->|"TCP 8080-8083, 8085-8088"| HA_PODS
    ING -->|"TCP 8085-8086"| MEM_PODS
    KUBECTL -.->|"Port-Forward ONLY"| ADM_POD

    HA_PODS -->|"TCP 5432"| PG_POD
    HA_PODS -->|"TCP 6379"| RD_POD
    MEM_PODS -->|"TCP 6379 ONLY (Blocked from Postgres)"| RD_POD

    ADM_POD -->|"TCP 8087 (HMAC Bridge)"| HA_PODS
    ADM_POD -->|"TCP 6379 (Live Ops Bus)"| RD_POD

    HA_PODS & MEM_PODS & ADM_POD -->|"DNS 53"| DNS
```

---

## 7. Data Persistence & Core Schema Model

```mermaid
erDiagram
    DILLY_AUTH_USERS ||--o{ DILLY_AUTH_DEVICES : "owns"
    DILLY_AUTH_USERS ||--o{ DILLY_AUTH_CLOUD_SAVES : "syncs"
    HUB_PLAYERS ||--o{ RANKED_MATCH_HISTORY : "plays"
    DX_STATE_SNAPSHOT ||--o{ REDIS_DX_CACHE : "mirrored_fast_kv"

    DILLY_AUTH_USERS {
        uuid id PK
        string username UK
        string display_name
        string password_hash
        timestamp created_at
    }

    DILLY_AUTH_DEVICES {
        uuid id PK
        uuid user_id FK
        string device_name
        timestamp last_seen_at
    }

    DILLY_AUTH_CLOUD_SAVES {
        uuid id PK
        uuid user_id FK
        string game_id
        jsonb payload
        bigint version
        timestamp updated_at
    }

    HUB_PLAYERS {
        string callsign PK
        string pin_hash_argon2id
        int ranked_mmr
        int wins
        int losses
    }

    RANKED_MATCH_HISTORY {
        uuid match_id PK
        string winner_callsign
        string loser_callsign
        int mmr_delta
        timestamp completed_at
    }

    DX_STATE_SNAPSHOT {
        string id PK
        jsonb stocks_and_candles
        jsonb ventures
        jsonb predictions
        jsonb leaderboard
        boolean market_halted
        timestamp updated_at
    }

    REDIS_DX_CACHE {
        string dilly_dx_prices
        string dilly_dx_leaderboard
        string dilly_metrics_pod_star
        list dilly_bus_event_log
    }
```

### Backup & Recovery Architecture
- **Automated Nightly Dumps (`04:17 UTC`)**:
  - **Kubernetes**: `postgres-backup` CronJob ([`deploy/k8s/postgres-backup.yaml`](../deploy/k8s/postgres-backup.yaml)) writes SHA-256 checksummed `pg_dump` archives to a `10 Gi` PVC (14-day retention) with optional `rclone` off-site sync (Cloudflare R2 / Backblaze B2).
  - **Raspberry Pi / Standalone**: `deploy/scripts/backup-postgres.sh --install-timer` schedules nightly dumps under `/var/backups/dilly-gaming/postgres`.
- **Verified Restore**: `deploy/scripts/restore-postgres.sh` verifies `.sha256`, captures a pre-restore safety backup, stops game writes, restores cleanly, and restarts services.

---

## 8. API & WebSocket Protocol Reference

### 8.1 Dilly Exchange (`dilly-exchange-server :8087`, path `/dx`)

| Transport | Endpoint / `type` | Direction | Description |
| :--- | :--- | :--- | :--- |
| HTTP `GET` | `/health` | Public | Liveness JSON (online count, stock/venture/prediction counts, `marketHalted`, `adminBridgeEnabled`) |
| HTTP `GET` | `/api/market` | Public | Full immediate market snapshot (`stocks`, `ventures`, `predictions`, `tape`, `restingOrders`, `marketHalted`) |
| HTTP `GET` | `/api/leaderboard` | Public | Live Global Wall Street Leaderboard (real synced players only) |
| WS | `trade_stock` | C -> S | Execute `BUY`, `SELL`, `SHORT`, or `COVER`; moves price via real order impact, enforces halts, prunes crossed limit orders |
| WS | `trade_option` | C -> S | Relay option contract delta-hedging flow (`BTO`, `STC`, `STO`, `BTC`) into underlying price & live tape |
| WS | `place_limit_order` | C -> S | Post working `LIMIT`, `STOP`, or `STOP_LIMIT` order to live cloud Level-2 Order Book (`restingOrders`) |
| WS | `cancel_limit_order` | C -> S | Remove working order from live cloud Level-2 Order Book and broadcast updated snapshot |
| WS | `sync_trader` | C -> S | Sync player name, net worth & rank title; persists to Redis and broadcasts updated `leaderboard` |
| WS | `bet_kalshi` | C -> S | Buy `YES` or `NO` contracts on a DillyCast event market |
| WS | `trigger_press_conf` | C -> S | Trigger a live CEO Press Conference price catalyst |
| WS | `register_tycoon_player` / `trade_venture` | C -> S | List live Empire Tycoon player company IPO and trade venture shares |
| WS | `chat` / `ping` / `leaderboard` | C -> S | Floor pit chat, latency probe, explicit leaderboard refresh |
| HTTP `POST` (HMAC) | `/internal/admin/*` | Admin -> DX | Locked-down owner endpoints: `ipo`, `stock/update`, `stock/delist`, `press`, `dillycast`, `dillycast/settle`, `venture/ipo`, `market-control` |

### 8.2 Empire Tycoon (`empire-tycoon-server :8086`, path `/tycoon`)
- **HTTP**: `GET /health`
- **WebSocket (`C -> S`)**: `ping`, `leaderboard`, `sync_stats`, `join_global`, `create_room`, `join_room`, `chat`, `gift_cash`, `trigger_bull_boost`, `contribute_project`, `start_sprint`, `trade_stock` (order-driven shared exchange).

### 8.3 Imperium Royale (`rome-royale-server :8085`, path `/rome`)
- **HTTP**: `GET /health`
- **WebSocket (`C -> S`)**: `ping`, `leaderboard`, `queue`, `cancel_queue`, `create_room`, `join_room`, `play_card`, `ability`, `emote`, `forfeit` (20Hz authoritative combat simulation).

### 8.4 Dilly ID Auth (`dilly-auth-server :8088`, path `/auth`)
- **Health**: `GET /health`, `/healthz`, `/readyz`
- **Auth**: `GET /api/auth/games`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `DELETE /api/auth/devices/{deviceId}` (mirrored under `/auth/api/auth/*`)
- **Cloud Saves**: `GET /api/saves`, `GET /api/saves/{gameId}`, `PUT /api/saves/{gameId}` (mirrored under `/auth/api/saves/*`)

### 8.5 Owner Admin Vault (`dilly-admin-auth-server :8089`, private loopback / ClusterIP only)
- **Auth & Audit**: `GET /healthz`, `POST /api/admin/auth/login`, `GET /api/admin/auth/me`, `POST /api/admin/auth/logout`, `POST /api/admin/auth/kill-all`, `GET /api/admin/audit`
- **Redis Live Ops**: `GET /api/admin/ops/overview`, `GET /api/admin/ops/events`, `POST /api/admin/ops/command`
- **Signed Exchange Bridge**: `GET /api/admin/exchange/state`, `POST /api/admin/exchange/{ipo, stock/update, stock/delist, press, dillycast, dillycast/settle, venture/ipo, market-control}`
