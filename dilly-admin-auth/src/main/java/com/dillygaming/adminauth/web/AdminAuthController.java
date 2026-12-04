package com.dillygaming.adminauth.web;

import com.dillygaming.adminauth.security.AdminLockoutGuard;
import com.dillygaming.adminauth.security.AdminSessionService;
import com.dillygaming.adminauth.security.FieldCipher;
import com.dillygaming.adminauth.security.IpAllowlistGuard;
import com.dillygaming.adminauth.security.PasswordHashing;
import com.dillygaming.adminauth.security.TotpService;
import com.dillygaming.adminauth.service.AuditLogService;
import com.dillygaming.adminauth.service.ExchangeBridgeClient;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

/**
 * Single-Owner Zero-Trust Admin Auth Controller.
 * - ZERO public registration endpoints
 * - Strict CIDR IP allowlist enforced BEFORE authentication
 * - Brute-force lockout (5 attempts -> 15 min hard lock)
 * - Argon2id password hash (legacy bcrypt still accepted) + mandatory RFC 6238 TOTP 2FA (single-use anti-replay)
 * - TOTP secret may be sealed at rest with AES-256-GCM (ADMIN_DATA_KEY)
 * - Short-lived IP-bound HS256 JWTs + instant Kill-All-Sessions panic button
 */
@RestController
public class AdminAuthController {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AdminAuthController.class);
    public static final String TOTP_CONTEXT = "admin.totp-secret";

    private final String ownerUsername;
    private final String ownerPasswordHash;
    private final String ownerTotpSecret;
    private final boolean ownerConfigured;

    private final PasswordEncoder passwordEncoder;
    private final TotpService totpService;
    private final IpAllowlistGuard ipGuard;
    private final AdminLockoutGuard lockoutGuard;
    private final AdminSessionService sessionService;
    private final AuditLogService auditLog;
    private final ExchangeBridgeClient bridgeClient;

    public AdminAuthController(
        @Value("${dilly.admin.username:dillon}") String ownerUsername,
        @Value("${dilly.admin.password-bcrypt:}") String passwordBcrypt,
        @Value("${dilly.admin.password-plain:}") String passwordPlain,
        @Value("${dilly.admin.totp-secret:}") String totpSecret,
        PasswordEncoder passwordEncoder,
        FieldCipher adminFieldCipher,
        TotpService totpService,
        IpAllowlistGuard ipGuard,
        AdminLockoutGuard lockoutGuard,
        AdminSessionService sessionService,
        AuditLogService auditLog,
        ExchangeBridgeClient bridgeClient
    ) {
        this.ownerUsername = ownerUsername == null ? "" : ownerUsername.trim();
        this.passwordEncoder = passwordEncoder;
        this.totpService = totpService;
        this.ipGuard = ipGuard;
        this.lockoutGuard = lockoutGuard;
        this.sessionService = sessionService;
        this.auditLog = auditLog;
        this.bridgeClient = bridgeClient;

        if (passwordBcrypt != null && !passwordBcrypt.isBlank()) {
            this.ownerPasswordHash = passwordBcrypt.trim();
        } else if (passwordPlain != null && passwordPlain.length() >= 10) {
            this.ownerPasswordHash = passwordEncoder.encode(passwordPlain);
        } else {
            this.ownerPasswordHash = "";
        }
        this.ownerTotpSecret = unsealTotpSecret(totpSecret, adminFieldCipher);
        this.ownerConfigured = !this.ownerUsername.isEmpty()
            && !this.ownerPasswordHash.isEmpty()
            && this.ownerTotpSecret.length() >= 16;
    }

    /** Plain Base32 (legacy) or an "enc:v1:" value sealed with ADMIN_DATA_KEY. Empty when it cannot be unsealed. */
    static String unsealTotpSecret(String configured, FieldCipher cipher) {
        String value = configured == null ? "" : configured.trim();
        if (!FieldCipher.isEncrypted(value)) {
            return value;
        }
        try {
            return cipher.decrypt(value, TOTP_CONTEXT).trim();
        } catch (IllegalStateException e) {
            log.error("ADMIN_TOTP_SECRET is sealed but cannot be opened ({}). Set the matching ADMIN_DATA_KEY. "
                + "Admin sign-in stays disabled until then.", e.getMessage());
            return "";
        }
    }

    public record AdminLoginRequest(String username, String password, String totpCode) {}

    @GetMapping({"/health", "/healthz", "/readyz"})
    public ResponseEntity<Map<String, Object>> health(HttpServletRequest req) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            auditLog.record("WARN", "blocked", ip, "IP_BLOCKED", "Blocked health probe from non-allowlisted IP");
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("ok", false, "error", "Forbidden"));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("service", "dilly-admin-auth");
        out.put("engine", "spring-boot");
        out.put("publicRegistration", false);
        out.put("mfaRequired", "TOTP-RFC6238");
        out.put("ownerConfigured", ownerConfigured);
        out.put("passwordHash", PasswordHashing.isArgon2(ownerPasswordHash) ? "argon2id" : (ownerPasswordHash.isEmpty() ? "none" : "bcrypt"));
        out.put("bridgeConfigured", bridgeClient.isConfigured());
        out.put("activeSessions", sessionService.listSessions().size());
        return ResponseEntity.ok(out);
    }

    @PostMapping("/api/admin/auth/login")
    public ResponseEntity<Map<String, Object>> login(
        @RequestBody AdminLoginRequest body,
        @RequestHeader(value = "User-Agent", required = false) String ua,
        HttpServletRequest req
    ) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            auditLog.record("CRITICAL", "blocked", ip, "IP_BLOCKED_LOGIN", "Login attempt from unauthorized IP");
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("ok", false, "error", "Access denied from this network address."));
        }
        if (!ownerConfigured) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "ok", false,
                "error", "Admin owner credentials not initialized. Run --init-owner to configure ADMIN_PASSWORD_BCRYPT and ADMIN_TOTP_SECRET."
            ));
        }

        long lockedRem = lockoutGuard.remainingLockoutSeconds(ip);
        if (lockedRem > 0) {
            auditLog.record("CRITICAL", body.username(), ip, "LOGIN_LOCKED", "Attempt while locked out (" + lockedRem + "s left)");
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .body(Map.of("ok", false, "error", "Account temporarily locked for security. Retry in " + lockedRem + "s."));
        }

        String submittedUser = body.username() == null ? "" : body.username().trim();
        String submittedPass = body.password() == null ? "" : body.password();
        String submittedTotp = body.totpCode() == null ? "" : body.totpCode().trim();

        boolean userOk = MessageDigest.isEqual(
            ownerUsername.toLowerCase().getBytes(StandardCharsets.UTF_8),
            submittedUser.toLowerCase().getBytes(StandardCharsets.UTF_8)
        );
        boolean passOk = passwordEncoder.matches(submittedPass, ownerPasswordHash);
        boolean totpOk = userOk && passOk && totpService.verifyAndConsume(ownerTotpSecret, submittedTotp);

        if (!userOk || !passOk || !totpOk) {
            boolean triggeredLock = lockoutGuard.recordFailure(ip);
            String reason = !userOk || !passOk ? "Invalid credentials" : "Invalid or already-used 2FA code";
            auditLog.record(
                triggeredLock ? "CRITICAL" : "WARN",
                submittedUser.isEmpty() ? "unknown" : submittedUser,
                ip,
                triggeredLock ? "LOGIN_LOCKOUT_TRIGGERED" : "LOGIN_FAILED",
                reason
            );
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Invalid owner credentials or 2FA code."));
        }

        lockoutGuard.recordSuccess(ip);
        if (passwordEncoder.upgradeEncoding(ownerPasswordHash)) {
            auditLog.record("WARN", ownerUsername, ip, "PASSWORD_HASH_LEGACY",
                "Owner password uses a bcrypt hash. Run --hash-password and set ADMIN_PASSWORD_HASH to upgrade to Argon2id.");
        }
        AdminSessionService.IssuedAdminToken issued = sessionService.issueSession(ownerUsername, ip, ua);
        auditLog.record("INFO", ownerUsername, ip, "LOGIN_SUCCESS", "2FA verified · session " + issued.session().sessionId().substring(0, 8));

        return ResponseEntity.ok(buildSessionPayload(issued.token(), issued.session()));
    }

    @GetMapping("/api/admin/auth/me")
    public ResponseEntity<Map<String, Object>> me(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("ok", false, "error", "Forbidden"));
        }
        Optional<AdminSessionService.AdminSession> opt = sessionService.verifyBearer(authHeader, ip);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Admin session invalid, expired, or bound to a different IP."));
        }
        return ResponseEntity.ok(buildSessionPayload(null, opt.get()));
    }

    @PostMapping("/api/admin/auth/logout")
    public ResponseEntity<Map<String, Object>> logout(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("ok", false, "error", "Forbidden"));
        }
        Optional<AdminSessionService.AdminSession> opt = sessionService.verifyBearer(authHeader, ip);
        if (opt.isPresent()) {
            sessionService.revoke(opt.get().sessionId());
            auditLog.record("INFO", opt.get().username(), ip, "LOGOUT", "Session revoked");
        }
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @PostMapping("/api/admin/auth/kill-all")
    public ResponseEntity<Map<String, Object>> killAll(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("ok", false, "error", "Forbidden"));
        }
        Optional<AdminSessionService.AdminSession> opt = sessionService.verifyBearer(authHeader, ip);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("ok", false, "error", "Unauthorized"));
        }
        int killed = sessionService.killAllSessions();
        auditLog.record("CRITICAL", opt.get().username(), ip, "KILL_ALL_SESSIONS", "Revoked " + killed + " active admin session(s)");
        return ResponseEntity.ok(Map.of("ok", true, "revokedCount", killed));
    }

    @GetMapping("/api/admin/audit")
    public ResponseEntity<Map<String, Object>> audit(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("ok", false, "error", "Forbidden"));
        }
        Optional<AdminSessionService.AdminSession> opt = sessionService.verifyBearer(authHeader, ip);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("ok", false, "error", "Unauthorized"));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("entries", auditLog.recent(100));
        out.put("sessions", sessionService.listSessions());
        out.put("allowedIps", ipGuard.configuredRules());
        out.put("exchangeUrl", bridgeClient.getExchangeBaseUrl());
        out.put("bridgeConfigured", bridgeClient.isConfigured());
        return ResponseEntity.ok(out);
    }

    private Map<String, Object> buildSessionPayload(String token, AdminSessionService.AdminSession current) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        if (token != null) {
            out.put("token", token);
        }
        Map<String, Object> admin = new LinkedHashMap<>();
        admin.put("username", current.username());
        admin.put("role", "SUPER_ADMIN");
        admin.put("mfa", "TOTP-RFC6238");
        admin.put("boundIp", current.boundIp());
        admin.put("expiresAt", current.expiresAt());
        admin.put("ttlSeconds", sessionService.getTtlSeconds());
        out.put("admin", admin);
        out.put("activeSessions", sessionService.listSessions().size());
        out.put("allowedIps", ipGuard.configuredRules());
        out.put("bridgeConfigured", bridgeClient.isConfigured());
        return out;
    }
}
