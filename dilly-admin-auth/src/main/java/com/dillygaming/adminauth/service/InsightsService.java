package com.dillygaming.adminauth.service;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Read-only views for the console: per-game stats, player activity ("who is doing what")
 * and the per-minute metrics history. Each game query runs on its own, so a missing table
 * (a game that never saved anything yet) only blanks that one card.
 */
@Service
public class InsightsService {

    private final AdminDb db;

    public InsightsService(AdminDb db) {
        this.db = db;
    }

    // ---- game stats -------------------------------------------------------------------------

    private record Q(String key, String sql) {}

    private static final Map<String, List<Q>> GAMES = new LinkedHashMap<>();
    static {
        GAMES.put("hub", List.of(
            new Q("totals", "SELECT count(*) AS accounts, coalesce(sum(xp),0) AS total_xp, count(*) FILTER (WHERE updated_at > NOW() - interval '24 hours') AS active_24h FROM dilly_accounts"),
            new Q("topXp", "SELECT callsign, rp_job, xp, mad_cash, updated_at FROM dilly_accounts ORDER BY xp DESC NULLS LAST LIMIT 10"),
            new Q("rooms", "SELECT game, count(*) AS rooms, count(*) FILTER (WHERE is_private) AS private FROM dilly_rooms GROUP BY game ORDER BY rooms DESC")));
        GAMES.put("dilly-strike", List.of(
            new Q("totals", "SELECT count(*) AS players, coalesce(sum(kills),0) AS kills, coalesce(sum(deaths),0) AS deaths, coalesce(sum(headshots),0) AS headshots FROM dilly_strike_stats"),
            new Q("topKills", "SELECT callsign, kills, deaths, headshots, round(kills::numeric / greatest(deaths,1), 2) AS kd FROM dilly_strike_stats ORDER BY kills DESC NULLS LAST LIMIT 10"),
            new Q("ranked", "SELECT (SELECT count(*) FROM ranked_players) AS ranked_players, (SELECT count(*) FROM ranked_matches) AS matches, (SELECT count(*) FROM ranked_matches WHERE ended_at > NOW() - interval '24 hours') AS matches_24h"),
            new Q("ladder", "SELECT display_name, rr, peak_rr, wins, losses, draws FROM ranked_players WHERE placements >= 5 ORDER BY rr DESC LIMIT 10")));
        GAMES.put("dilly-gone-mad", List.of(
            new Q("totals", "SELECT (SELECT count(*) FROM dilly_mad_players) AS players, (SELECT count(*) FROM dilly_mad_chat) AS chat_messages, (SELECT count(*) FROM dilly_mad_chat WHERE created_at > NOW() - interval '24 hours') AS chat_24h"),
            new Q("modes", "SELECT mode, count(*) AS players FROM dilly_mad_players GROUP BY mode ORDER BY players DESC"),
            new Q("recentChat", "SELECT created_at, callsign, message FROM dilly_mad_chat ORDER BY created_at DESC LIMIT 15")));
        GAMES.put("dillyverse", List.of(
            new Q("totals", "SELECT count(*) AS blocks_placed, count(DISTINCT seed) AS worlds, max(updated_at) AS last_edit FROM dillyverse_blocks"),
            new Q("worlds", "SELECT seed, count(*) AS blocks, max(updated_at) AS last_edit FROM dillyverse_blocks GROUP BY seed ORDER BY blocks DESC LIMIT 10")));
        GAMES.put("dilly-exchange", List.of(
            new Q("totals", "SELECT version, saved_at, length(body) AS state_bytes FROM dx_state WHERE id = 1")));
        GAMES.put("dilly-auth", List.of(
            new Q("totals", "SELECT (SELECT count(*) FROM dilly_users) AS accounts, (SELECT count(*) FROM dilly_cloud_saves) AS cloud_saves, (SELECT count(*) FROM dilly_device_sessions) AS device_sessions")));
        GAMES.put("activity", List.of(
            new Q("byService24h", "SELECT service, count(*) AS events, count(DISTINCT lower(player)) AS players FROM dilly_activity WHERE ts > NOW() - interval '24 hours' GROUP BY service ORDER BY events DESC"),
            new Q("peak7d", "SELECT service, max(players) AS peak_players, round(avg(players)::numeric, 1) AS avg_players FROM dilly_metrics WHERE ts > NOW() - interval '7 days' GROUP BY service ORDER BY peak_players DESC")));
    }

    public Map<String, Object> gameStats() throws SQLException {
        Map<String, Object> games = new LinkedHashMap<>();
        try (Connection c = db.connection()) {
            c.setAutoCommit(true);
            for (Map.Entry<String, List<Q>> g : GAMES.entrySet()) {
                Map<String, Object> sections = new LinkedHashMap<>();
                for (Q q : g.getValue()) {
                    try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(q.sql())) {
                        sections.put(q.key(), table(rs));
                    } catch (SQLException e) {
                        sections.put(q.key(), Map.of("error", shortMsg(e)));
                    }
                }
                games.put(g.getKey(), sections);
            }
        }
        return Map.of("ok", true, "games", games);
    }

    // ---- activity -----------------------------------------------------------------------------

    public Map<String, Object> activity(String player, String service, String kind, int limit, Long beforeMs) throws SQLException {
        StringBuilder sql = new StringBuilder("SELECT id, ts, service, kind, severity, player, ip, summary, payload::text AS payload FROM dilly_activity WHERE true");
        List<Object> args = new ArrayList<>();
        if (notBlank(player)) { sql.append(" AND lower(player) = lower(?)"); args.add(player.trim()); }
        if (notBlank(service)) { sql.append(" AND service = ?"); args.add(service.trim()); }
        if (notBlank(kind)) { sql.append(" AND kind = ?"); args.add(kind.trim().toUpperCase()); }
        if (beforeMs != null) { sql.append(" AND ts < to_timestamp(? / 1000.0)"); args.add(beforeMs); }
        sql.append(" ORDER BY ts DESC LIMIT ").append(Math.max(1, Math.min(limit, 500)));
        return Map.of("ok", true, "events", query(sql.toString(), args));
    }

    /** One row per player seen in the window: last seen, event count, games, IPs. */
    public Map<String, Object> players(int hours, String search) throws SQLException {
        String sql = """
            SELECT player, max(ts) AS last_seen, min(ts) AS first_seen, count(*) AS events,
                   string_agg(DISTINCT service, ', ') AS services,
                   string_agg(DISTINCT ip, ', ') FILTER (WHERE ip IS NOT NULL) AS ips,
                   count(*) FILTER (WHERE kind LIKE '%FAIL%' OR severity <> 'INFO') AS warnings
            FROM dilly_activity
            WHERE player IS NOT NULL AND ts > NOW() - make_interval(hours => ?)
              AND (? = '' OR player ILIKE '%' || ? || '%')
            GROUP BY player ORDER BY last_seen DESC LIMIT 500""";
        String s = search == null ? "" : search.trim();
        return Map.of("ok", true, "players", query(sql, List.of(Math.max(1, Math.min(hours, 24 * 90)), s, s)));
    }

    /** Players / rooms per service over time, bucketed so a chart stays around 120 points. */
    public Map<String, Object> metrics(int hours) throws SQLException {
        int h = Math.max(1, Math.min(hours, 24 * 30));
        int bucketMin = Math.max(1, h * 60 / 120);
        String sql = """
            SELECT service,
                   (extract(epoch FROM date_bin(make_interval(mins => ?), ts, TIMESTAMPTZ '2000-01-01')) * 1000)::bigint AS t,
                   max(players) AS players, max(rooms) AS rooms, bool_and(healthy) AS healthy
            FROM dilly_metrics WHERE ts > NOW() - make_interval(hours => ?)
            GROUP BY service, t ORDER BY t""";
        return Map.of("ok", true, "bucketMinutes", bucketMin, "points", query(sql, List.of(bucketMin, h)));
    }

    // ---- helpers ------------------------------------------------------------------------------

    private List<Map<String, Object>> query(String sql, List<Object> args) throws SQLException {
        try (Connection c = db.connection(); PreparedStatement ps = c.prepareStatement(sql)) {
            for (int i = 0; i < args.size(); i++) ps.setObject(i + 1, args.get(i));
            try (ResultSet rs = ps.executeQuery()) {
                return table(rs);
            }
        }
    }

    private static List<Map<String, Object>> table(ResultSet rs) throws SQLException {
        ResultSetMetaData md = rs.getMetaData();
        List<Map<String, Object>> rows = new ArrayList<>();
        while (rs.next()) {
            Map<String, Object> row = new LinkedHashMap<>();
            for (int i = 1; i <= md.getColumnCount(); i++) {
                Object v = rs.getObject(i);
                row.put(md.getColumnLabel(i), v == null || v instanceof Number || v instanceof Boolean ? v : v.toString());
            }
            rows.add(row);
        }
        return rows;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    static String shortMsg(SQLException e) {
        String m = e.getMessage() == null ? e.toString() : e.getMessage();
        if (m.contains("does not exist")) return "No data yet (table not created by the game).";
        int nl = m.indexOf('\n');
        return nl > 0 ? m.substring(0, nl) : m;
    }
}
