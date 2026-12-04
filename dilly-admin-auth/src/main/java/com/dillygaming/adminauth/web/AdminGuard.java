package com.dillygaming.adminauth.web;

import com.dillygaming.adminauth.security.AdminSessionService;
import com.dillygaming.adminauth.security.IpAllowlistGuard;
import com.dillygaming.adminauth.service.AuditLogService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

/** IP allowlist + 2FA-verified, IP-bound admin JWT check shared by the data controllers. */
@Component
public class AdminGuard {

    public record Check(AdminSessionService.AdminSession session, String ip, ResponseEntity<Object> error) {
        public String actor() { return session == null ? "anonymous" : session.username(); }
    }

    private final IpAllowlistGuard ipGuard;
    private final AdminSessionService sessions;
    private final AuditLogService audit;

    public AdminGuard(IpAllowlistGuard ipGuard, AdminSessionService sessions, AuditLogService audit) {
        this.ipGuard = ipGuard;
        this.sessions = sessions;
        this.audit = audit;
    }

    public Check check(String authHeader, HttpServletRequest req) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            audit.record("CRITICAL", "blocked", ip, "IP_BLOCKED_DATA", req.getRequestURI());
            return new Check(null, ip, ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("ok", false, "error", "Access denied from this IP.")));
        }
        Optional<AdminSessionService.AdminSession> s = sessions.verifyBearer(authHeader, ip);
        if (s.isEmpty()) {
            return new Check(null, ip, ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Admin authentication required.")));
        }
        return new Check(s.get(), ip, null);
    }
}
