# Dilly ID — Spring Boot 3.4 Multi-Device Auth & Cloud Save Server

Java 21 + Spring Boot 3.4 authentication and cross-device cloud save server powering multi-device accounts for:
- **Empire Tycoon** (`empire-tycoon`) — LIVE
- **Dilly Exchange (DX) & DillyCast** (`dilly-exchange`) — LIVE
- **Imperium Royale, Dilly Strike, DillyVerse, Dilly Gone Mad, Dilly Fortress & Last Zone** — *Coming Soon*

## Features
- **Argon2id** password hashing (m=19 MiB, t=2, p=1; old bcrypt hashes upgrade on next sign-in), AES-256-GCM e-mail encryption at rest (`DILLY_DATA_KEY`) + **HS256 JWT** tokens (`7d` TTL) + per-IP brute-force rate limiting.
- **Multi-Device Session Tracking**: Sign in on iPhone, Android, and Desktop simultaneously; view active devices and remotely sign out any device (`DELETE /api/auth/devices/{id}`).
- **Versioned Cloud Saves**: `GET/PUT /api/saves/{gameId}` stores full JSON progress with revision counters and last-synced device metadata.
- **Zero-Config Local/Pi OR HA PostgreSQL**: Defaults to an embedded file-backed H2 SQL database (`./data/dilly-auth`), or set `SPRING_DATASOURCE_URL` + `SPRING_DATASOURCE_DRIVER=org.postgresql.Driver` for PostgreSQL 16 in Kubernetes.

## Run Locally
```bash
cd dilly-auth
mvn spring-boot:run
# Or build fat JAR:
mvn -DskipTests package
PORT=8088 DILLY_AUTH_JWT_SECRET=$(openssl rand -hex 32) java -jar target/dilly-auth-server.jar
```

## Endpoints (`:8088`)
- `GET /health` (`/healthz`, `/readyz`) — Health & supported/coming-soon game catalog
- `GET /api/auth/games` — Active vs Coming Soon cloud-sync matrix
- `POST /api/auth/register` — Create Dilly ID account & issue JWT
- `POST /api/auth/login` — Authenticate & track device session
- `GET /api/auth/me` · `PATCH /api/auth/profile` · `POST /api/auth/logout`
- `DELETE /api/auth/devices/{deviceId}` — Remote sign-out of a device
- `GET /api/saves` · `GET /api/saves/{gameId}` · `PUT /api/saves/{gameId}`
