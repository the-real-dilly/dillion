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
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Browse and edit the game database (public schema). Every identifier is checked against
 * information_schema before it reaches SQL, and every value is a bound parameter cast to the
 * column's own type. Secret columns (password / PIN hashes, tokens) are masked and read-only.
 */
@Service
public class DbExplorerService {

    public static final int MAX_PAGE = 200;
    private static final int SQL_ROW_LIMIT = 500;
    private static final Pattern SECRET_COLUMN = Pattern.compile("(?i).*(password|pin_hash|secret|token|hash).*");
    private static final String MASK = "•••• hidden";

    public record Column(String name, String type, boolean nullable, boolean primaryKey, boolean secret, boolean hasDefault) {}

    private final AdminDb db;

    public DbExplorerService(AdminDb db) {
        this.db = db;
    }

    public boolean isConfigured() {
        return db.isConfigured();
    }

    public List<Map<String, Object>> tables() throws SQLException {
        String sql = """
            SELECT c.relname AS name, c.reltuples::bigint AS estimate,
                   pg_total_relation_size(c.oid) AS bytes
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
            ORDER BY c.relname""";
        List<Map<String, Object>> out = new ArrayList<>();
        try (Connection c = db.connection(); Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                Map<String, Object> t = new LinkedHashMap<>();
                t.put("name", rs.getString("name"));
                t.put("rowsEstimate", Math.max(0, rs.getLong("estimate")));
                t.put("bytes", rs.getLong("bytes"));
                out.add(t);
            }
        }
        return out;
    }

    public List<Column> columns(Connection c, String table) throws SQLException {
        String sql = """
            SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
                   NOT a.attnotnull AS nullable, a.atthasdef AS has_default,
                   COALESCE(a.attnum = ANY(i.indkey), false) AS pk
            FROM pg_attribute a
            JOIN pg_class t ON t.oid = a.attrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            LEFT JOIN pg_index i ON i.indrelid = t.oid AND i.indisprimary
            WHERE n.nspname = 'public' AND t.relname = ? AND a.attnum > 0 AND NOT a.attisdropped
            ORDER BY a.attnum""";
        List<Column> cols = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String name = rs.getString("name");
                    cols.add(new Column(name, rs.getString("type"), rs.getBoolean("nullable"),
                        rs.getBoolean("pk"), SECRET_COLUMN.matcher(name).matches(), rs.getBoolean("has_default")));
                }
            }
        }
        if (cols.isEmpty()) throw new IllegalArgumentException("Unknown table: " + table);
        return cols;
    }

    /** One page of rows, optionally sorted and filtered on one column (case-insensitive contains). */
    public Map<String, Object> rows(String table, int page, int size, String orderBy, boolean desc,
                                    String filterCol, String filterVal) throws SQLException {
        size = Math.max(1, Math.min(size, MAX_PAGE));
        page = Math.max(0, page);
        try (Connection c = db.connection()) {
            List<Column> cols = columns(c, table);
            String where = "";
            if (filterCol != null && !filterCol.isBlank() && filterVal != null && !filterVal.isBlank()) {
                Column fc = find(cols, filterCol);
                where = " WHERE " + q(fc.name()) + "::text ILIKE ?";
            }
            String order = "";
            if (orderBy != null && !orderBy.isBlank()) {
                order = " ORDER BY " + q(find(cols, orderBy).name()) + (desc ? " DESC" : " ASC") + " NULLS LAST";
            } else {
                List<String> pk = cols.stream().filter(Column::primaryKey).map(col -> q(col.name())).toList();
                if (!pk.isEmpty()) order = " ORDER BY " + String.join(", ", pk);
            }
            long total;
            try (PreparedStatement ps = c.prepareStatement("SELECT count(*) FROM " + q(table) + where)) {
                if (!where.isEmpty()) ps.setString(1, "%" + filterVal + "%");
                try (ResultSet rs = ps.executeQuery()) { rs.next(); total = rs.getLong(1); }
            }
            List<Map<String, Object>> rows = new ArrayList<>();
            String sql = "SELECT * FROM " + q(table) + where + order + " LIMIT " + size + " OFFSET " + ((long) page * size);
            try (PreparedStatement ps = c.prepareStatement(sql)) {
                if (!where.isEmpty()) ps.setString(1, "%" + filterVal + "%");
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) rows.add(rowMap(rs, cols));
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("ok", true);
            out.put("table", table);
            out.put("columns", cols);
            out.put("rows", rows);
            out.put("total", total);
            out.put("page", page);
            out.put("size", size);
            return out;
        }
    }

    /** Updates one row by primary key. Returns {before, after}. */
    public Map<String, Object> update(String table, Map<String, Object> key, Map<String, Object> changes) throws SQLException {
        if (changes == null || changes.isEmpty()) throw new IllegalArgumentException("Nothing to change.");
        try (Connection c = db.connection()) {
            c.setAutoCommit(false);
            try {
                List<Column> cols = columns(c, table);
                Where w = where(cols, key);
                Map<String, Object> before = selectOne(c, table, cols, w);
                if (before == null) throw new IllegalArgumentException("Row not found.");
                List<String> sets = new ArrayList<>();
                List<Object[]> params = new ArrayList<>();
                for (Map.Entry<String, Object> e : changes.entrySet()) {
                    Column col = find(cols, e.getKey());
                    if (col.secret()) throw new IllegalArgumentException("Column " + col.name() + " is protected.");
                    sets.add(q(col.name()) + " = CAST(? AS " + col.type() + ")");
                    params.add(new Object[]{e.getValue()});
                }
                String sql = "UPDATE " + q(table) + " SET " + String.join(", ", sets) + w.sql;
                int n;
                try (PreparedStatement ps = c.prepareStatement(sql)) {
                    int i = 1;
                    for (Object[] p : params) setText(ps, i++, p[0]);
                    for (Object v : w.values) setText(ps, i++, v);
                    n = ps.executeUpdate();
                }
                if (n != 1) throw new IllegalStateException("Expected to update 1 row, would update " + n + ".");
                Map<String, Object> after = selectOne(c, table, cols, where(cols, mergeKey(cols, key, changes)));
                c.commit();
                return Map.of("ok", true, "before", before, "after", after == null ? Map.of() : after);
            } catch (SQLException | RuntimeException e) {
                c.rollback();
                throw e;
            }
        }
    }

    public Map<String, Object> insert(String table, Map<String, Object> values) throws SQLException {
        if (values == null || values.isEmpty()) throw new IllegalArgumentException("No values given.");
        try (Connection c = db.connection()) {
            List<Column> cols = columns(c, table);
            List<String> names = new ArrayList<>();
            List<String> marks = new ArrayList<>();
            List<Object> vals = new ArrayList<>();
            for (Map.Entry<String, Object> e : values.entrySet()) {
                if (e.getValue() == null || String.valueOf(e.getValue()).isEmpty()) continue; // leave to default
                Column col = find(cols, e.getKey());
                if (col.secret()) throw new IllegalArgumentException("Column " + col.name() + " is protected.");
                names.add(q(col.name()));
                marks.add("CAST(? AS " + col.type() + ")");
                vals.add(e.getValue());
            }
            if (names.isEmpty()) throw new IllegalArgumentException("No values given.");
            String sql = "INSERT INTO " + q(table) + " (" + String.join(", ", names) + ") VALUES ("
                + String.join(", ", marks) + ") RETURNING *";
            try (PreparedStatement ps = c.prepareStatement(sql)) {
                for (int i = 0; i < vals.size(); i++) setText(ps, i + 1, vals.get(i));
                try (ResultSet rs = ps.executeQuery()) {
                    rs.next();
                    return Map.of("ok", true, "after", rowMap(rs, cols));
                }
            }
        }
    }

    public Map<String, Object> delete(String table, Map<String, Object> key) throws SQLException {
        try (Connection c = db.connection()) {
            c.setAutoCommit(false);
            try {
                List<Column> cols = columns(c, table);
                Where w = where(cols, key);
                Map<String, Object> before = selectOne(c, table, cols, w);
                if (before == null) throw new IllegalArgumentException("Row not found.");
                try (PreparedStatement ps = c.prepareStatement("DELETE FROM " + q(table) + w.sql)) {
                    for (int i = 0; i < w.values.size(); i++) setText(ps, i + 1, w.values.get(i));
                    int n = ps.executeUpdate();
                    if (n != 1) throw new IllegalStateException("Expected to delete 1 row, would delete " + n + ".");
                }
                c.commit();
                return Map.of("ok", true, "before", before);
            } catch (SQLException | RuntimeException e) {
                c.rollback();
                throw e;
            }
        }
    }

    /** Read-only SQL console: runs in a READ ONLY transaction with a 5 s timeout, at most 500 rows. */
    public Map<String, Object> query(String sql) throws SQLException {
        if (sql == null || sql.isBlank()) throw new IllegalArgumentException("Enter a query.");
        String trimmed = sql.strip();
        if (trimmed.endsWith(";")) trimmed = trimmed.substring(0, trimmed.length() - 1);
        if (trimmed.contains(";")) throw new IllegalArgumentException("One statement at a time.");
        try (Connection c = db.connection()) {
            c.setAutoCommit(false);
            try (Statement st = c.createStatement()) {
                st.execute("SET TRANSACTION READ ONLY");
                st.execute("SET LOCAL statement_timeout = '5s'");
                st.setMaxRows(SQL_ROW_LIMIT);
                long t0 = System.nanoTime();
                boolean hasRows = st.execute(trimmed);
                List<String> names = new ArrayList<>();
                List<List<Object>> rows = new ArrayList<>();
                if (hasRows) {
                    try (ResultSet rs = st.getResultSet()) {
                        ResultSetMetaData md = rs.getMetaData();
                        for (int i = 1; i <= md.getColumnCount(); i++) names.add(md.getColumnLabel(i));
                        while (rs.next()) {
                            List<Object> r = new ArrayList<>(names.size());
                            for (int i = 1; i <= names.size(); i++) {
                                String n = names.get(i - 1);
                                r.add(SECRET_COLUMN.matcher(n).matches() && rs.getObject(i) != null ? MASK : display(rs.getObject(i)));
                            }
                            rows.add(r);
                        }
                    }
                }
                long ms = (System.nanoTime() - t0) / 1_000_000;
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("ok", true);
                out.put("columns", names);
                out.put("rows", rows);
                out.put("truncated", rows.size() >= SQL_ROW_LIMIT);
                out.put("ms", ms);
                return out;
            } finally {
                c.rollback();
            }
        }
    }

    // ---- helpers --------------------------------------------------------------------------

    private record Where(String sql, List<Object> values) {}

    private static Where where(List<Column> cols, Map<String, Object> key) {
        List<Column> pk = cols.stream().filter(Column::primaryKey).toList();
        if (pk.isEmpty()) throw new IllegalArgumentException("This table has no primary key; edit it with SQL instead.");
        if (key == null) throw new IllegalArgumentException("Missing row key.");
        List<String> parts = new ArrayList<>();
        List<Object> vals = new ArrayList<>();
        for (Column col : pk) {
            if (!key.containsKey(col.name())) throw new IllegalArgumentException("Missing key column " + col.name());
            parts.add(q(col.name()) + " = CAST(? AS " + col.type() + ")");
            vals.add(key.get(col.name()));
        }
        return new Where(" WHERE " + String.join(" AND ", parts), vals);
    }

    private static Map<String, Object> mergeKey(List<Column> cols, Map<String, Object> key, Map<String, Object> changes) {
        Map<String, Object> k = new LinkedHashMap<>(key);
        for (Column col : cols) if (col.primaryKey() && changes.containsKey(col.name())) k.put(col.name(), changes.get(col.name()));
        return k;
    }

    private Map<String, Object> selectOne(Connection c, String table, List<Column> cols, Where w) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT * FROM " + q(table) + w.sql)) {
            for (int i = 0; i < w.values.size(); i++) setText(ps, i + 1, w.values.get(i));
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rowMap(rs, cols) : null;
            }
        }
    }

    private static Map<String, Object> rowMap(ResultSet rs, List<Column> cols) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        for (Column col : cols) {
            Object v = rs.getObject(col.name());
            row.put(col.name(), col.secret() && v != null ? MASK : display(v));
        }
        return row;
    }

    /** JSON-friendly value: numbers and booleans as-is, everything else as text. */
    private static Object display(Object v) {
        if (v == null || v instanceof Number || v instanceof Boolean) return v;
        return v.toString();
    }

    private static void setText(PreparedStatement ps, int i, Object v) throws SQLException {
        if (v == null) ps.setNull(i, java.sql.Types.VARCHAR);
        else ps.setString(i, String.valueOf(v));
    }

    private static Column find(List<Column> cols, String name) {
        for (Column col : cols) if (col.name().equals(name)) return col;
        throw new IllegalArgumentException("Unknown column: " + name);
    }

    /** Quoted identifier. Callers only pass names that came from the catalog. */
    static String q(String ident) {
        return "\"" + ident.replace("\"", "\"\"") + "\"";
    }

    static String lower(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }
}
