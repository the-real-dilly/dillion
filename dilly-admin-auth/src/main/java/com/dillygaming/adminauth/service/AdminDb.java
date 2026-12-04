package com.dillygaming.adminauth.service;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Lazily opened PostgreSQL pool for the admin's data explorer, game stats, activity tracking
 * and persistent audit log. The admin starts and works without a database: callers check
 * {@link #isConfigured()} and handle {@link SQLException} when Postgres is down.
 */
@Service
public class AdminDb {

    private static final Logger log = LoggerFactory.getLogger(AdminDb.class);

    /** Tables the admin owns. Created on first connection; never dropped. */
    static final String[] SCHEMA = {
        """
        CREATE TABLE IF NOT EXISTS dilly_activity (
          id        TEXT PRIMARY KEY,
          ts        TIMESTAMPTZ NOT NULL,
          service   TEXT NOT NULL,
          kind      TEXT NOT NULL,
          severity  TEXT NOT NULL DEFAULT 'INFO',
          player    TEXT,
          ip        TEXT,
          summary   TEXT NOT NULL DEFAULT '',
          payload   JSONB NOT NULL DEFAULT '{}'::jsonb
        )""",
        "CREATE INDEX IF NOT EXISTS dilly_activity_ts_idx ON dilly_activity (ts DESC)",
        "CREATE INDEX IF NOT EXISTS dilly_activity_player_idx ON dilly_activity (lower(player), ts DESC)",
        "CREATE INDEX IF NOT EXISTS dilly_activity_service_idx ON dilly_activity (service, ts DESC)",
        """
        CREATE TABLE IF NOT EXISTS dilly_metrics (
          ts        TIMESTAMPTZ NOT NULL,
          service   TEXT NOT NULL,
          pods      INTEGER NOT NULL DEFAULT 0,
          players   INTEGER NOT NULL DEFAULT 0,
          rooms     INTEGER NOT NULL DEFAULT 0,
          healthy   BOOLEAN NOT NULL DEFAULT FALSE,
          PRIMARY KEY (ts, service)
        )""",
        "CREATE INDEX IF NOT EXISTS dilly_metrics_service_idx ON dilly_metrics (service, ts DESC)",
        """
        CREATE TABLE IF NOT EXISTS dilly_admin_audit (
          id        BIGSERIAL PRIMARY KEY,
          ts        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          severity  TEXT NOT NULL,
          actor     TEXT NOT NULL,
          ip        TEXT NOT NULL,
          action    TEXT NOT NULL,
          detail    TEXT NOT NULL DEFAULT '',
          before    JSONB,
          after     JSONB
        )""",
        "CREATE INDEX IF NOT EXISTS dilly_admin_audit_ts_idx ON dilly_admin_audit (ts DESC)",
    };

    private final String url;
    private final String user;
    private final String password;
    private volatile HikariDataSource pool;
    private volatile boolean schemaReady;

    public AdminDb(
        @Value("${dilly.admin.db-url:}") String url,
        @Value("${dilly.admin.db-user:}") String user,
        @Value("${dilly.admin.db-password:}") String password
    ) {
        this.url = normalizeJdbcUrl(url);
        this.user = user == null ? "" : user.trim();
        this.password = password == null ? "" : password;
    }

    public boolean isConfigured() {
        return !url.isBlank();
    }

    /** A pooled connection with the admin schema in place. Callers must close it. */
    public Connection connection() throws SQLException {
        if (!isConfigured()) throw new SQLException("Database not configured (set ADMIN_DB_URL).");
        Connection c = pool().getConnection();
        if (!schemaReady) {
            try {
                ensureSchema(c);
            } catch (SQLException e) {
                c.close();
                throw e;
            }
        }
        return c;
    }

    private synchronized void ensureSchema(Connection c) throws SQLException {
        if (schemaReady) return;
        boolean auto = c.getAutoCommit();
        c.setAutoCommit(true);
        try (Statement st = c.createStatement()) {
            for (String ddl : SCHEMA) st.execute(ddl);
        } finally {
            c.setAutoCommit(auto);
        }
        schemaReady = true;
        log.info("Admin schema ready (dilly_activity, dilly_metrics, dilly_admin_audit)");
    }

    private HikariDataSource pool() {
        HikariDataSource p = pool;
        if (p != null) return p;
        synchronized (this) {
            if (pool == null) {
                HikariConfig cfg = new HikariConfig();
                cfg.setJdbcUrl(url);
                if (!user.isEmpty()) cfg.setUsername(user);
                if (!password.isEmpty()) cfg.setPassword(password);
                cfg.setPoolName("dilly-admin-db");
                // Small pool: this is a single-owner console on a Raspberry Pi.
                cfg.setMaximumPoolSize(4);
                cfg.setMinimumIdle(0);
                cfg.setConnectionTimeout(4000);
                cfg.setInitializationFailTimeout(-1); // never fail at startup; retry per request
                pool = new HikariDataSource(cfg);
            }
            return pool;
        }
    }

    @PreDestroy
    public void close() {
        if (pool != null) pool.close();
    }

    /** Accepts jdbc:postgresql://..., postgres://user:pass@host/db or postgresql://... */
    static String normalizeJdbcUrl(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String s = raw.trim();
        if (s.startsWith("jdbc:")) return s;
        if (s.startsWith("postgres://")) s = "postgresql://" + s.substring("postgres://".length());
        if (s.startsWith("postgresql://")) {
            // Credentials belong in ADMIN_DB_USER / ADMIN_DB_PASSWORD; drop any user:pass@ part.
            String rest = s.substring("postgresql://".length());
            int at = rest.indexOf('@');
            int slash = rest.indexOf('/');
            if (at >= 0 && (slash < 0 || at < slash)) rest = rest.substring(at + 1);
            return "jdbc:postgresql://" + rest;
        }
        return s;
    }
}
