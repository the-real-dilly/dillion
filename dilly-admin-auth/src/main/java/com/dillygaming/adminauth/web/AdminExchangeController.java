package com.dillygaming.adminauth.web;

import com.dillygaming.adminauth.security.AdminSessionService;
import com.dillygaming.adminauth.security.IpAllowlistGuard;
import com.dillygaming.adminauth.service.AuditLogService;
import com.dillygaming.adminauth.service.ExchangeBridgeClient;
import com.dillygaming.adminauth.service.ExchangeGrantService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Authenticated & IP-allowlisted Control Plane for Dilly Exchange (DX):
 * Launches Stock IPOs, edits/halts/delists equities, triggers custom DX-TV Press Conferences,
 * creates/settles DillyCast markets, launches Featured Venture IPOs, and controls global circuit breakers.
 */
@RestController
@RequestMapping("/api/admin/exchange")
public class AdminExchangeController {

    private final IpAllowlistGuard ipGuard;
    private final AdminSessionService sessionService;
    private final ExchangeBridgeClient bridge;
    private final AuditLogService audit;
    private final ExchangeGrantService grants;

    public AdminExchangeController(
        IpAllowlistGuard ipGuard,
        AdminSessionService sessionService,
        ExchangeBridgeClient bridge,
        AuditLogService audit,
        ExchangeGrantService grants
    ) {
        this.ipGuard = ipGuard;
        this.sessionService = sessionService;
        this.bridge = bridge;
        this.audit = audit;
        this.grants = grants;
    }

    /** Give a player `percent`% of all shares of a stock (edits their Exchange cloud save). */
    @PostMapping("/grant-shares")
    public ResponseEntity<Object> grantShares(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        String user = String.valueOf(body.getOrDefault("username", ""));
        String ticker = String.valueOf(body.getOrDefault("ticker", ""));
        double percent;
        try {
            percent = Double.parseDouble(String.valueOf(body.getOrDefault("percent", "")));
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "error", "Percent must be a number."));
        }
        try {
            ExchangeGrantService.Grant g = grants.grant(user, ticker, percent);
            audit.record(
                "WARN",
                check.session.username(),
                check.ip,
                "GRANT_SHARES",
                "@" + g.username() + " now holds " + g.shares() + " $" + g.ticker() + " (" + g.percent()
                    + "% of all shares; was " + g.previousShares() + ") at $" + g.price()
            );
            return ResponseEntity.ok(ExchangeGrantService.toJson(g));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("ok", false, "error", String.valueOf(e.getMessage())));
        }
    }

    @GetMapping("/state")
    public ResponseEntity<Object> getState(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        return relay(bridge.get("/internal/admin/state"));
    }

    @PostMapping("/ipo")
    public ResponseEntity<Object> launchIpo(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/ipo", body);
        audit.record(
            "INFO",
            check.session.username(),
            check.ip,
            "LAUNCH_STOCK_IPO",
            "Ticker=$" + body.getOrDefault("ticker", "?")
                + " Name=" + body.getOrDefault("name", "?")
                + " Price=$" + body.getOrDefault("price", "?")
        );
        return relay(res);
    }

    @PostMapping("/stock/update")
    public ResponseEntity<Object> updateStock(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/stock/update", body);
        audit.record(
            "INFO",
            check.session.username(),
            check.ip,
            "UPDATE_STOCK",
            "Ticker=$" + body.getOrDefault("ticker", "?") + " params=" + body.keySet()
        );
        return relay(res);
    }

    @PostMapping("/stock/delist")
    public ResponseEntity<Object> delistStock(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/stock/delist", body);
        audit.record(
            "WARN",
            check.session.username(),
            check.ip,
            "DELIST_STOCK",
            "Delisted $" + body.getOrDefault("ticker", "?")
        );
        return relay(res);
    }

    @PostMapping("/press")
    public ResponseEntity<Object> launchPress(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/press", body);
        audit.record(
            "INFO",
            check.session.username(),
            check.ip,
            "LAUNCH_PRESS_CONF",
            "Ticker=$" + body.getOrDefault("ticker", "?") + " shock=" + body.getOrDefault("shockPct", "auto")
        );
        return relay(res);
    }

    @PostMapping("/dillycast")
    public ResponseEntity<Object> createDillyCast(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/dillycast", body);
        audit.record(
            "INFO",
            check.session.username(),
            check.ip,
            "CREATE_DILLYCAST",
            String.valueOf(body.getOrDefault("title", "?"))
        );
        return relay(res);
    }

    @PostMapping("/dillycast/settle")
    public ResponseEntity<Object> settleDillyCast(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/dillycast/settle", body);
        audit.record(
            "WARN",
            check.session.username(),
            check.ip,
            "SETTLE_DILLYCAST",
            "Market #" + body.getOrDefault("marketId", "?") + " -> " + body.getOrDefault("outcome", "?")
        );
        return relay(res);
    }

    @PostMapping("/venture/ipo")
    public ResponseEntity<Object> launchVentureIpo(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/venture/ipo", body);
        audit.record(
            "INFO",
            check.session.username(),
            check.ip,
            "VENTURE_IPO",
            "Ticker=" + body.getOrDefault("ticker", "?") + " Company=" + body.getOrDefault("companyName", "?")
        );
        return relay(res);
    }

    @PostMapping("/market-control")
    public ResponseEntity<Object> marketControl(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody Map<String, Object> body,
        HttpServletRequest req
    ) {
        AuthCheck check = authorize(authHeader, req);
        if (check.error != null) return check.error;
        ExchangeBridgeClient.BridgeResult res = bridge.post("/internal/admin/market-control", body);
        audit.record(
            "WARN",
            check.session.username(),
            check.ip,
            "MARKET_CONTROL",
            "Controls updated: " + body.keySet()
        );
        return relay(res);
    }

    private record AuthCheck(AdminSessionService.AdminSession session, String ip, ResponseEntity<Object> error) {}

    private AuthCheck authorize(String authHeader, HttpServletRequest req) {
        String ip = ipGuard.extractClientIp(req);
        if (!ipGuard.isAllowed(ip)) {
            audit.record("CRITICAL", "blocked", ip, "IP_BLOCKED_API", req.getRequestURI());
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

    private ResponseEntity<Object> relay(ExchangeBridgeClient.BridgeResult res) {
        if (res.error() != null) {
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("ok", false);
            err.put("error", res.error());
            return ResponseEntity.status(res.statusCode()).body(err);
        }
        return ResponseEntity.status(res.statusCode()).body(res.body());
    }
}
