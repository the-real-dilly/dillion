package com.dillygaming.adminauth.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.BufferedInputStream;
import java.io.InputStream;
import java.net.Socket;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Records "who is doing what": every event the game servers publish on the Redis bus
 * (dilly:bus:events) is stored in dilly_activity, and a per-minute snapshot of players, rooms
 * and pods per service goes into dilly_metrics. Old rows are purged daily.
 */
@Service
public class ActivityCollector {

    private static final Logger log = LoggerFactory.getLogger(ActivityCollector.class);
    static final String CHANNEL = "dilly:bus:events";
    static final String EVENT_LOG = "dilly:bus:event_log";
    private static final String INSERT = """
        INSERT INTO dilly_activity (id, ts, service, kind, severity, player, ip, summary, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb)) ON CONFLICT (id) DO NOTHING""";

    private final AdminDb db;
    private final RedisClient redis;
    private final RedisOpsService ops;
    private final ObjectMapper mapper = new ObjectMapper();
    private final int activityDays;
    private final int metricsDays;
    private volatile boolean running = true;
    private volatile Socket subscriber;
    private Thread thread;

    public ActivityCollector(
        AdminDb db, RedisClient redis, RedisOpsService ops,
        @Value("${dilly.admin.activity-retention-days:90}") int activityDays,
        @Value("${dilly.admin.metrics-retention-days:30}") int metricsDays
    ) {
        this.db = db;
        this.redis = redis;
        this.ops = ops;
        this.activityDays = Math.max(1, activityDays);
        this.metricsDays = Math.max(1, metricsDays);
    }

    public boolean isEnabled() {
        return db.isConfigured() && redis.isConfigured();
    }

    @PostConstruct
    void start() {
        if (!isEnabled()) {
            log.info("Activity tracking off (needs both ADMIN_DB_URL and REDIS_URL)");
            return;
        }
        thread = new Thread(this::loop, "activity-collector");
        thread.setDaemon(true);
        thread.start();
    }

    @PreDestroy
    void stop() {
        running = false;
        Socket s = subscriber;
        if (s != null) try { s.close(); } catch (Exception ignored) { }
    }

    private void loop() {
        long backoff = 2000;
        while (running) {
            try (Socket s = redis.subscribe(CHANNEL)) {
                subscriber = s;
                InputStream in = new BufferedInputStream(s.getInputStream());
                backfill(); // after subscribing, so nothing published in between is missed
                backoff = 2000;
                while (running) {
                    Object msg = RedisClient.read(in);
                    if (msg instanceof List<?> l && l.size() == 3 && "message".equals(String.valueOf(l.get(0)))) {
                        store(List.of(String.valueOf(l.get(2))));
                    }
                }
            } catch (Exception e) {
                if (!running) return;
                log.warn("Activity collector reconnecting in {} ms: {}", backoff, e.toString());
                try { Thread.sleep(backoff); } catch (InterruptedException ie) { return; }
                backoff = Math.min(backoff * 2, 60_000);
            }
        }
    }

    /** Copies the bus's recent-event ring (last 200) so restarts of the admin lose nothing. */
    void backfill() {
        try {
            Object r = redis.cmd("LRANGE", EVENT_LOG, "0", "199");
            if (r instanceof List<?> l) store(l.stream().map(String::valueOf).toList());
        } catch (Exception e) {
            log.warn("Activity backfill failed: {}", e.toString());
        }
    }

    void store(List<String> jsons) {
        if (jsons.isEmpty()) return;
        try (Connection c = db.connection(); PreparedStatement ps = c.prepareStatement(INSERT)) {
            int n = 0;
            for (String json : jsons) {
                Map<String, Object> ev;
                try {
                    ev = mapper.readValue(json, new TypeReference<>() {});
                } catch (Exception bad) {
                    continue;
                }
                Map<?, ?> payload = ev.get("payload") instanceof Map<?, ?> p ? p : Map.of();
                long ts = ev.get("ts") instanceof Number num ? num.longValue() : System.currentTimeMillis();
                String id = str(ev.get("id"));
                if (id == null) id = str(ev.get("service")) + "-" + ts + "-" + json.hashCode();
                ps.setString(1, id);
                ps.setTimestamp(2, new Timestamp(ts));
                ps.setString(3, nz(str(ev.get("service")), "unknown"));
                ps.setString(4, nz(str(ev.get("kind")), "EVENT"));
                ps.setString(5, nz(str(ev.get("severity")), "INFO"));
                ps.setString(6, player(payload));
                ps.setString(7, str(payload.get("ip")));
                ps.setString(8, nz(str(ev.get("summary")), ""));
                ps.setString(9, mapper.writeValueAsString(payload));
                ps.addBatch();
                n++;
            }
            if (n > 0) ps.executeBatch();
        } catch (Exception e) {
            log.warn("Could not store activity: {}", e.toString());
        }
    }

    /** Player name from the common payload fields the game servers use. */
    static String player(Map<?, ?> payload) {
        for (String k : new String[]{"player", "callsign", "username", "user", "name"}) {
            String v = str(payload.get(k));
            if (v != null && !v.isBlank()) return v.length() > 64 ? v.substring(0, 64) : v;
        }
        return null;
    }

    /** Per-minute players / rooms / pods per service, from the same overview the Live Ops tab shows. */
    @Scheduled(initialDelay = 20_000, fixedRate = 60_000)
    void snapshotMetrics() {
        if (!db.isConfigured()) return;
        try {
            Map<String, Object> ov = ops.getOverview();
            if (!(ov.get("services") instanceof List<?> services)) return;
            Timestamp minute = Timestamp.from(Instant.now().truncatedTo(ChronoUnit.MINUTES));
            try (Connection c = db.connection(); PreparedStatement ps = c.prepareStatement("""
                INSERT INTO dilly_metrics (ts, service, pods, players, rooms, healthy) VALUES (?,?,?,?,?,?)
                ON CONFLICT (ts, service) DO UPDATE SET pods = EXCLUDED.pods, players = EXCLUDED.players,
                  rooms = EXCLUDED.rooms, healthy = EXCLUDED.healthy""")) {
                for (Object o : services) {
                    if (!(o instanceof Map<?, ?> s)) continue;
                    ps.setTimestamp(1, minute);
                    ps.setString(2, String.valueOf(s.get("service")));
                    ps.setInt(3, (int) num(s.get("podCount")));
                    ps.setInt(4, (int) num(s.get("onlinePlayers")));
                    ps.setInt(5, (int) num(s.get("activeRooms")));
                    ps.setBoolean(6, "ok".equals(String.valueOf(s.get("status"))));
                    ps.addBatch();
                }
                ps.executeBatch();
            }
        } catch (Exception e) {
            log.warn("Metrics snapshot failed: {}", e.toString());
        }
    }

    @Scheduled(initialDelay = 120_000, fixedRate = 6 * 3600_000L)
    void purgeOld() {
        if (!db.isConfigured()) return;
        try (Connection c = db.connection();
             PreparedStatement a = c.prepareStatement("DELETE FROM dilly_activity WHERE ts < NOW() - make_interval(days => ?)");
             PreparedStatement m = c.prepareStatement("DELETE FROM dilly_metrics WHERE ts < NOW() - make_interval(days => ?)")) {
            a.setInt(1, activityDays);
            m.setInt(1, metricsDays);
            int na = a.executeUpdate(), nm = m.executeUpdate();
            if (na + nm > 0) log.info("Purged {} activity and {} metric rows", na, nm);
        } catch (Exception e) {
            log.warn("Purge failed: {}", e.toString());
        }
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static String nz(String s, String d) {
        return s == null || s.isBlank() ? d : s;
    }

    private static long num(Object o) {
        if (o instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(o)); } catch (Exception e) { return 0; }
    }
}
