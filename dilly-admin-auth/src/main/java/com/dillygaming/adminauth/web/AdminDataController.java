package com.dillygaming.adminauth.web;

import com.dillygaming.adminauth.service.ActivityCollector;
import com.dillygaming.adminauth.service.AuditLogService;
import com.dillygaming.adminauth.service.DbExplorerService;
import com.dillygaming.adminauth.service.InsightsService;
import com.dillygaming.adminauth.service.RedisExplorerService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Game stats, player activity, metrics history, and the database / Redis editors
 * (/api/admin/data/*). Same IP allowlist + 2FA admin session as the rest of the console;
 * every change is written to the audit log with its before and after values.
 */
@RestController
@RequestMapping("/api/admin/data")
public class AdminDataController {

    private static final Logger log = LoggerFactory.getLogger(AdminDataController.class);

    private final AdminGuard guard;
    private final AuditLogService audit;
    private final DbExplorerService dbx;
    private final RedisExplorerService rx;
    private final InsightsService insights;
    private final ActivityCollector collector;

    public AdminDataController(AdminGuard guard, AuditLogService audit, DbExplorerService dbx,
                               RedisExplorerService rx, InsightsService insights, ActivityCollector collector) {
        this.guard = guard;
        this.audit = audit;
        this.dbx = dbx;
        this.rx = rx;
        this.insights = insights;
        this.collector = collector;
    }

    @FunctionalInterface
    private interface Work { Object run() throws Exception; }

    /** Auth check, then run; maps bad input to 400 and backend trouble to 503. */
    private ResponseEntity<Object> handle(String auth, HttpServletRequest req, Work w) {
        AdminGuard.Check c = guard.check(auth, req);
        if (c.error() != null) return c.error();
        try {
            return ResponseEntity.ok(w.run());
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "error", String.valueOf(e.getMessage())));
        } catch (java.sql.SQLException e) {
            String m = e.getMessage() == null ? e.toString() : e.getMessage().split("\n")[0];
            HttpStatus st = e.getSQLState() != null && e.getSQLState().startsWith("08") ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.BAD_REQUEST;
            return ResponseEntity.status(st).body(Map.of("ok", false, "error", m));
        } catch (Exception e) {
            log.warn("Admin data request failed: {}", e.toString());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("ok", false, "error", String.valueOf(e.getMessage())));
        }
    }

    /** Like {@link #handle}, plus an audit entry with before/after when the change succeeds. */
    private ResponseEntity<Object> change(String auth, HttpServletRequest req, String action, String detail, String severity, Work w) {
        AdminGuard.Check c = guard.check(auth, req);
        if (c.error() != null) return c.error();
        ResponseEntity<Object> res = handle(auth, req, w);
        if (res.getStatusCode().is2xxSuccessful() && res.getBody() instanceof Map<?, ?> body) {
            audit.record(severity, c.actor(), c.ip(), action, detail, body.get("before"), body.get("after"));
        } else {
            Object err = res.getBody() instanceof Map<?, ?> b ? b.get("error") : null;
            audit.record("WARN", c.actor(), c.ip(), action + "_FAILED", detail + " error=" + err);
        }
        return res;
    }

    // ---- status / stats / activity / metrics ------------------------------------------------

    @GetMapping("/status")
    public ResponseEntity<Object> status(@RequestHeader(value = "Authorization", required = false) String auth, HttpServletRequest req) {
        return handle(auth, req, () -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ok", true);
            m.put("database", dbx.isConfigured());
            m.put("redis", rx.isConfigured());
            m.put("activityTracking", collector.isEnabled());
            return m;
        });
    }

    @GetMapping("/stats")
    public ResponseEntity<Object> stats(@RequestHeader(value = "Authorization", required = false) String auth, HttpServletRequest req) {
        return handle(auth, req, insights::gameStats);
    }

    @GetMapping("/activity")
    public ResponseEntity<Object> activity(@RequestHeader(value = "Authorization", required = false) String auth,
                                           @RequestParam(required = false) String player,
                                           @RequestParam(required = false) String service,
                                           @RequestParam(required = false) String kind,
                                           @RequestParam(defaultValue = "200") int limit,
                                           @RequestParam(required = false) Long before,
                                           HttpServletRequest req) {
        return handle(auth, req, () -> insights.activity(player, service, kind, limit, before));
    }

    @GetMapping("/players")
    public ResponseEntity<Object> players(@RequestHeader(value = "Authorization", required = false) String auth,
                                          @RequestParam(defaultValue = "168") int hours,
                                          @RequestParam(required = false) String q,
                                          HttpServletRequest req) {
        return handle(auth, req, () -> insights.players(hours, q));
    }

    @GetMapping("/metrics")
    public ResponseEntity<Object> metrics(@RequestHeader(value = "Authorization", required = false) String auth,
                                          @RequestParam(defaultValue = "24") int hours, HttpServletRequest req) {
        return handle(auth, req, () -> insights.metrics(hours));
    }

    // ---- database ---------------------------------------------------------------------------

    @GetMapping("/db/tables")
    public ResponseEntity<Object> tables(@RequestHeader(value = "Authorization", required = false) String auth, HttpServletRequest req) {
        return handle(auth, req, () -> Map.of("ok", true, "tables", dbx.tables()));
    }

    @GetMapping("/db/rows")
    public ResponseEntity<Object> rows(@RequestHeader(value = "Authorization", required = false) String auth,
                                       @RequestParam String table,
                                       @RequestParam(defaultValue = "0") int page,
                                       @RequestParam(defaultValue = "50") int size,
                                       @RequestParam(required = false) String order,
                                       @RequestParam(defaultValue = "false") boolean desc,
                                       @RequestParam(required = false) String filterCol,
                                       @RequestParam(required = false) String filterVal,
                                       HttpServletRequest req) {
        return handle(auth, req, () -> dbx.rows(table, page, size, order, desc, filterCol, filterVal));
    }

    @SuppressWarnings("unchecked")
    @PostMapping("/db/update")
    public ResponseEntity<Object> dbUpdate(@RequestHeader(value = "Authorization", required = false) String auth,
                                           @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String table = String.valueOf(body.get("table"));
        return change(auth, req, "DB_UPDATE", "table=" + table + " key=" + body.get("key"), "WARN",
            () -> dbx.update(table, (Map<String, Object>) body.get("key"), (Map<String, Object>) body.get("changes")));
    }

    @SuppressWarnings("unchecked")
    @PostMapping("/db/insert")
    public ResponseEntity<Object> dbInsert(@RequestHeader(value = "Authorization", required = false) String auth,
                                           @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String table = String.valueOf(body.get("table"));
        return change(auth, req, "DB_INSERT", "table=" + table, "WARN",
            () -> dbx.insert(table, (Map<String, Object>) body.get("values")));
    }

    @SuppressWarnings("unchecked")
    @PostMapping("/db/delete")
    public ResponseEntity<Object> dbDelete(@RequestHeader(value = "Authorization", required = false) String auth,
                                           @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String table = String.valueOf(body.get("table"));
        return change(auth, req, "DB_DELETE", "table=" + table + " key=" + body.get("key"), "CRITICAL",
            () -> dbx.delete(table, (Map<String, Object>) body.get("key")));
    }

    @PostMapping("/db/query")
    public ResponseEntity<Object> dbQuery(@RequestHeader(value = "Authorization", required = false) String auth,
                                          @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String sql = String.valueOf(body.getOrDefault("sql", ""));
        AdminGuard.Check c = guard.check(auth, req);
        if (c.error() == null) {
            audit.record("INFO", c.actor(), c.ip(), "DB_QUERY", sql.length() > 500 ? sql.substring(0, 500) + "…" : sql);
        }
        return handle(auth, req, () -> dbx.query(sql));
    }

    // ---- redis ------------------------------------------------------------------------------

    @GetMapping("/redis/scan")
    public ResponseEntity<Object> scan(@RequestHeader(value = "Authorization", required = false) String auth,
                                       @RequestParam(defaultValue = "*") String pattern,
                                       @RequestParam(defaultValue = "0") String cursor,
                                       @RequestParam(defaultValue = "200") int count,
                                       HttpServletRequest req) {
        return handle(auth, req, () -> rx.scan(pattern, cursor, count));
    }

    @GetMapping("/redis/key")
    public ResponseEntity<Object> key(@RequestHeader(value = "Authorization", required = false) String auth,
                                      @RequestParam String key, HttpServletRequest req) {
        return handle(auth, req, () -> rx.get(key));
    }

    @PostMapping("/redis/set")
    public ResponseEntity<Object> redisSet(@RequestHeader(value = "Authorization", required = false) String auth,
                                           @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String key = str(body.get("key")), field = str(body.get("field"));
        return change(auth, req, "REDIS_SET", "key=" + key + (field == null ? "" : " field=" + field), "WARN",
            () -> rx.set(key, field, str(body.get("value"))));
    }

    @PostMapping("/redis/expire")
    public ResponseEntity<Object> redisExpire(@RequestHeader(value = "Authorization", required = false) String auth,
                                              @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String key = str(body.get("key"));
        long secs = body.get("seconds") instanceof Number n ? n.longValue() : Long.parseLong(String.valueOf(body.getOrDefault("seconds", "0")));
        return change(auth, req, "REDIS_EXPIRE", "key=" + key + " seconds=" + secs, "WARN", () -> rx.expire(key, secs));
    }

    @PostMapping("/redis/delete")
    public ResponseEntity<Object> redisDelete(@RequestHeader(value = "Authorization", required = false) String auth,
                                              @RequestBody Map<String, Object> body, HttpServletRequest req) {
        String key = str(body.get("key")), field = str(body.get("field"));
        return change(auth, req, "REDIS_DELETE", "key=" + key + (field == null ? "" : " field=" + field), "CRITICAL",
            () -> rx.delete(key, field));
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
