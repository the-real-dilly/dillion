package com.dillygaming.auth.config;

import com.dillygaming.auth.security.FieldCipher;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Widens columns that Hibernate's ddl-auto=update will not widen on an existing database:
 * dilly_users.email (now holds AES-GCM ciphertext) and dilly_users.password_hash (Argon2id PHC
 * strings). Widening a varchar is a metadata-only change in PostgreSQL. Idempotent.
 *
 * <p>Also refuses to start when stored e-mails were encrypted with a data key that is not
 * configured (lost or mistyped DILLY_DATA_KEY), instead of failing every affected sign-in.
 */
@Component
public class SchemaUpgrades implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SchemaUpgrades.class);

    static final int EMAIL_LEN = 512;
    static final int PASSWORD_HASH_LEN = 255;

    private final JdbcTemplate jdbc;
    private final FieldCipher cipher;

    public SchemaUpgrades(JdbcTemplate jdbc, FieldCipher cipher) {
        this.jdbc = jdbc;
        this.cipher = cipher;
    }

    @Override
    public void run(ApplicationArguments args) {
        widen("dilly_users", "email", EMAIL_LEN);
        widen("dilly_users", "password_hash", PASSWORD_HASH_LEN);
        requireDataKeys();
    }

    /** Fails startup if any encrypted e-mail uses a key that is neither DILLY_DATA_KEY nor DILLY_DATA_KEY_PREVIOUS. */
    public void requireDataKeys() {
        List<String> samples = jdbc.queryForList(
            "SELECT DISTINCT substring(email, 1, 16) FROM dilly_users WHERE email LIKE 'enc:v1:%'", String.class);
        for (String sample : samples) {
            String keyId = FieldCipher.keyIdOf(sample);
            if (keyId != null && !cipher.hasKey(keyId)) {
                throw new IllegalStateException("REFUSING TO START: dilly_users.email values are encrypted with data key "
                    + keyId + ", which is not configured. Restore the original DILLY_DATA_KEY (or set it as "
                    + "DILLY_DATA_KEY_PREVIOUS while rotating).");
            }
        }
    }

    public void widen(String table, String column, int length) {
        try {
            Integer current = columnLength(table, column);
            if (current == null || current >= length) {
                return;
            }
            // Identifiers are constants from this class, never user input.
            jdbc.execute("ALTER TABLE " + table + " ALTER COLUMN " + column + " SET DATA TYPE varchar(" + length + ")");
            log.info("Widened {}.{} from varchar({}) to varchar({})", table, column, current, length);
        } catch (RuntimeException e) {
            log.warn("Could not widen {}.{} to varchar({}): {}", table, column, length, e.getMessage());
        }
    }

    public Integer columnLength(String table, String column) {
        return jdbc.query(
            "SELECT character_maximum_length FROM information_schema.columns "
                + "WHERE lower(table_name) = ? AND lower(column_name) = ?",
            rs -> rs.next() ? rs.getObject(1, Integer.class) : null,
            table, column);
    }
}
