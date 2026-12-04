package com.dillygaming.adminauth.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

/**
 * Thread-safe audit trail of every admin login, blocked IP, lockout, market mutation and data
 * edit. Kept in memory (last 500) and, when the database is configured, also in
 * dilly_admin_audit with the before/after values of each edit, so it survives restarts.
 */
@Service
public class AuditLogService {

    private static final Logger log = LoggerFactory.getLogger(AuditLogService.class);

    public record AuditEntry(
        long id,
        Instant timestamp,
        String severity, // INFO | WARN | CRITICAL
        String actor,
        String ip,
        String action,
        String detail,
        String before,   // JSON or null
        String after     // JSON or null
    ) {}

    private static final int MAX_ENTRIES = 500;
    private final Deque<AuditEntry> entries = new ArrayDeque<>(MAX_ENTRIES + 8);
    private final ObjectMapper mapper = new ObjectMapper();
    private final AdminDb db; // null in unit tests / without a database
    private long seq = 1L;

    @org.springframework.beans.factory.annotation.Autowired
    public AuditLogService(ObjectProvider<AdminDb> db) {
        this.db = db.getIfAvailable();
    }

    /** For tests: memory only. */
    public AuditLogService() {
        this.db = null;
    }

    public void record(String severity, String actor, String ip, String action, String detail) {
        record(severity, actor, ip, action, detail, null, null);
    }

    public void record(String severity, String actor, String ip, String action, String detail, Object before, Object after) {
        String b = json(before), a = json(after);
        AuditEntry e;
        synchronized (this) {
            e = new AuditEntry(seq++, Instant.now(), severity, actor == null ? "anonymous" : actor,
                ip == null ? "unknown" : ip, action, detail == null ? "" : detail, b, a);
            entries.addFirst(e);
            while (entries.size() > MAX_ENTRIES) entries.removeLast();
        }
        persist(e);
    }

    public List<AuditEntry> recent(int limit) {
        int take = Math.max(1, Math.min(limit, MAX_ENTRIES));
        if (db != null && db.isConfigured()) {
            try (Connection c = db.connection(); PreparedStatement ps = c.prepareStatement(
                "SELECT id, ts, severity, actor, ip, action, detail, before::text, after::text FROM dilly_admin_audit ORDER BY id DESC LIMIT ?")) {
                ps.setInt(1, take);
                List<AuditEntry> out = new ArrayList<>(take);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        out.add(new AuditEntry(rs.getLong(1), rs.getTimestamp(2).toInstant(), rs.getString(3), rs.getString(4),
                            rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9)));
                    }
                }
                return out;
            } catch (Exception ex) {
                log.debug("Audit read from DB failed, using memory: {}", ex.toString());
            }
        }
        synchronized (this) {
            List<AuditEntry> out = new ArrayList<>(take);
            for (AuditEntry e : entries) {
                if (out.size() >= take) break;
                out.add(e);
            }
            return out;
        }
    }

    private void persist(AuditEntry e) {
        if (db == null || !db.isConfigured()) return;
        try (Connection c = db.connection(); PreparedStatement ps = c.prepareStatement(
            "INSERT INTO dilly_admin_audit (ts, severity, actor, ip, action, detail, before, after) VALUES (?,?,?,?,?,?,CAST(? AS jsonb),CAST(? AS jsonb))")) {
            ps.setTimestamp(1, java.sql.Timestamp.from(e.timestamp()));
            ps.setString(2, e.severity());
            ps.setString(3, e.actor());
            ps.setString(4, e.ip());
            ps.setString(5, e.action());
            ps.setString(6, e.detail());
            ps.setString(7, e.before());
            ps.setString(8, e.after());
            ps.executeUpdate();
        } catch (Exception ex) {
            log.warn("Audit entry kept in memory only (database unavailable): {}", ex.toString());
        }
    }

    private String json(Object o) {
        if (o == null) return null;
        try {
            return mapper.writeValueAsString(o);
        } catch (Exception e) {
            return null;
        }
    }
}
