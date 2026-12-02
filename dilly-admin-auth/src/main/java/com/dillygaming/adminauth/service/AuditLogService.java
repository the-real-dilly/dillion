package com.dillygaming.adminauth.service;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * Thread-safe audit trail of every admin login, blocked IP, lockout, and market mutation.
 */
@Service
public class AuditLogService {

    public record AuditEntry(
        long id,
        Instant timestamp,
        String severity, // INFO | WARN | CRITICAL
        String actor,
        String ip,
        String action,
        String detail
    ) {}

    private static final int MAX_ENTRIES = 500;
    private final Deque<AuditEntry> entries = new ArrayDeque<>(MAX_ENTRIES + 8);
    private long seq = 1L;

    public synchronized void record(String severity, String actor, String ip, String action, String detail) {
        entries.addFirst(new AuditEntry(
            seq++,
            Instant.now(),
            severity,
            actor == null ? "anonymous" : actor,
            ip == null ? "unknown" : ip,
            action,
            detail == null ? "" : detail
        ));
        while (entries.size() > MAX_ENTRIES) {
            entries.removeLast();
        }
    }

    public synchronized List<AuditEntry> recent(int limit) {
        int take = Math.max(1, Math.min(limit, MAX_ENTRIES));
        List<AuditEntry> out = new ArrayList<>(take);
        int i = 0;
        for (AuditEntry e : entries) {
            if (i++ >= take) break;
            out.add(e);
        }
        return out;
    }
}
