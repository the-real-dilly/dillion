package com.dillygaming.adminauth.web;

import com.dillygaming.adminauth.security.AdminSessionService;
import com.dillygaming.adminauth.security.IpAllowlistGuard;
import com.dillygaming.adminauth.service.AuditLogService;
import com.dillygaming.adminauth.service.RedisOpsService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Locked-down Live Ops & Telemetry Control Plane (/api/admin/ops/*).
 * Protected by the same IP allowlist + 2FA-verified IP-bound Admin JWT as exchange controls.
 */
@RestController
@RequestMapping("/api/admin/ops")
public class AdminOpsController {

    private static final Set<String> ALLOWED_ACTIONS = Set.of("ANNOUNCE", "PING", "HALT", "RESUME");

    private final IpAllowlistGuard ipGuard;
    private final AdminSessionService sessionService;
    private final RedisOpsService opsService;
    private final AuditLogService audit;

    public AdminOpsController(
        IpAllowlistGuard ipGuard,
        AdminSessionService sessionService,
        RedisOpsService opsService,
        AuditLogService audit
    ) {
        this.ipGuard = ipGuard;
        this.sessionService = sessionService;
        this.opsService = opsService;
        this.audit = audit;
    }

    @GetMapping("/overview")
    public ResponseEntity<Object> overview(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        return ResponseEntity.ok(opsService.getOverview());
    }

    @GetMapping("/events")
    public ResponseEntity<Object> events(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestParam(value = "limit", defaultValue = "60") int limit,
        @RequestParam(value = "service", required = false) String service,
        @RequestParam(value = "severity", required = false) String severity,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        return ResponseEntity.ok(opsService.getEvents(limit, service, severity));
    }

    @PostMapping("/command")
    public ResponseEntity<Object> sendCommand(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;

        String target = String.valueOf(body.getOrDefault("target", "all")).trim();
        String action = String.valueOf(body.getOrDefault("action", "")).trim().toUpperCase();
        String message = String.valueOf(body.getOrDefault("message", "")).trim();

        if (!ALLOWED_ACTIONS.contains(action)) {
            return ResponseEntity.badRequest().body(Map.of(
                "ok", false,
                "error", "Unsupported action. Allowed: " + ALLOWED_ACTIONS
            ));
        }
        if ("ANNOUNCE".equals(action) && message.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                "ok", false,
                "error", "Announcement message cannot be empty."
            ));
        }

        Map<String, Object> res = opsService.dispatchCommand(target, action, message, check.session.username());
        audit.record(
            "HALT".equals(action) ? "WARN" : "INFO",
            check.session.username(),
            check.ip,
            "OPS_CMD_" + action,
            "target=" + target + (message.isEmpty() ? "" : " msg=" + message)
        );
        boolean ok = Boolean.TRUE.equals(res.get("ok"));
        return ResponseEntity.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(res);
    }

    private record AuthCheck(AdminSessionService.AdminSession session, String ip, ResponseEntity<Object> error) {}

    private AuthCheck authorize(String authHeader, HttpServletRequest req) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            audit.record("CRITICAL", "blocked", ip, "IP_BLOCKED_OPS", req.getRequestURI());
            return new AuthCheck(
                null,
                ip,
                ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("ok", false, "error", "Access denied from this IP."))
            );
        }
        Optional<AdminSessionService.AdminSession> opt = sessionService.verifyBearer(authHeader, ip);
        if (opt.isEmpty()) {
            return new AuthCheck(
                null,
                ip,
                ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("ok", false, "error", "Admin authentication required."))
            );
        }
        return new AuthCheck(opt.get(), ip, null);
    }
}
