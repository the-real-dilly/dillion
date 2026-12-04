# Dilly Exchange — Locked-Down Owner Admin Auth & Control Plane (`dilly-admin-auth`)

A **completely separate, zero-trust Spring Boot 3.4 (Java 21)** authentication and control server dedicated exclusively to **Dilly Exchange (DX)** owner operations (launching Stock IPOs, halting/editing/delisting tickers, scripting live DX-TV Press Conferences, creating/settling DillyCast markets, launching Featured Venture IPOs, and triggering circuit breakers).

## Security Controls (Defense-in-Depth)

1. **Zero Public Registration**: No `/register` endpoint exists. Only a single owner account configured via server-side environment secrets can ever log in.
2. **Fail-Closed Startup**: Refuses all logins unless `ADMIN_PASSWORD_HASH` (Argon2id from `--init-owner` / `--hash-password`; the older `ADMIN_PASSWORD_BCRYPT` still works, or `ADMIN_PASSWORD`), `ADMIN_TOTP_SECRET`, and `DX_ADMIN_SHARED_SECRET` are configured.
3. **Strict CIDR IP Allowlist (`ADMIN_ALLOWED_IPS`)**: Defaults to loopback-only (`127.0.0.1,::1`). Requests from any non-allowlisted IP receive `403 Forbidden` before authentication even runs.
4. **Loopback-Only Binding (`SERVER_ADDRESS=127.0.0.1`)**: Never exposed on public NGINX Ingress or Caddy. Access exclusively via SSH tunnel, Tailscale/WireGuard VPN, or `kubectl port-forward`.
5. **Mandatory RFC 6238 TOTP 2FA + Anti-Replay**: 6-digit authenticator codes (Google Authenticator / 1Password / Authy) verified in constant time with single-use step tracking.
6. **Brute-Force Hard Lockout**: 5 failed attempts lock the IP for 15 minutes (`429 Too Many Requests`).
7. **Short-Lived IP-Bound JWTs (15 min) + Panic Switch**: Admin JWTs are cryptographically bound to the owner's IP address and can all be revoked instantly via `POST /api/admin/auth/kill-all`.
8. **HMAC-SHA256 Internal Exchange Bridge**: Every command sent to `dilly-exchange-server:8087/internal/admin/*` is signed with `HMAC-SHA256(DX_ADMIN_SHARED_SECRET, ts + "\n" + method + "\n" + path + "\n" + body)` (±35s freshness window).
9. **Live Security Audit Log**: Tracks every login attempt, blocked IP, lockout, IPO, price override, halt, and market mutation.

---

## 1. One-Command Owner Setup (`--init-owner`)

```bash
cd dilly-admin-auth
mvn -B package
java -jar target/dilly-admin-auth-server.jar --init-owner --username dillon
```

Add the printed `TOTP 2FA Base32 Secret` (or `otpauth://` URI) to **Google Authenticator / 1Password / Authy**, and save the generated env block into `/etc/dilly-gaming/admin.env` (`chmod 600`). Make sure `DX_ADMIN_SHARED_SECRET` matches on both `dilly-admin-auth-server` and `dilly-exchange-server`!

## 2. Safe Private Access (Never Expose Port 8089 Publicly!)

```bash
# Raspberry Pi (SSH Tunnel):
ssh -L 8089:127.0.0.1:8089 pi@<PI_IP>
# Then open http://127.0.0.1:8089/ in your browser!

# Kubernetes (ClusterIP-only — never on Ingress):
kubectl -n dilly-gaming port-forward svc/dilly-admin-auth-server 8089:8089
# Then open http://127.0.0.1:8089/ in your browser!
```
