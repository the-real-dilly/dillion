package com.dillygaming.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.dillygaming.auth.model.UserAccount;
import com.dillygaming.auth.repo.UserAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Existing accounts keep working: bcrypt passwords and plaintext e-mails migrate on the next sign-in. */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:dillyauthcrypto;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "dilly.auth.jwt-secret=test-suite-jwt-secret-key-at-least-32-chars-long",
    "dilly.auth.data-key=8f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0"
})
class CryptoMigrationIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserAccountRepository userRepo;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private com.dillygaming.auth.config.SchemaUpgrades schemaUpgrades;

    private String rawColumn(String column, String usernameLower) {
        return jdbc.queryForObject("SELECT " + column + " FROM dilly_users WHERE username_lower = ?", String.class, usernameLower);
    }

    @Test
    void legacyBcryptUserSignsInAndIsUpgradedToArgon2id() throws Exception {
        // An account as the old server stored it: bcrypt hash, plaintext e-mail.
        userRepo.save(new UserAccount("OldTimer", "Old Timer", null, new BCryptPasswordEncoder(11).encode("legacy-pass-1")));
        jdbc.update("UPDATE dilly_users SET email = ? WHERE username_lower = ?", "old@example.com", "oldtimer");
        assertTrue(rawColumn("password_hash", "oldtimer").startsWith("$2a$"));

        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"OldTimer\",\"password\":\"legacy-pass-1\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.email").value("old@example.com"));

        String upgraded = rawColumn("password_hash", "oldtimer");
        assertTrue(upgraded.startsWith("$argon2id$"), upgraded);
        String email = rawColumn("email", "oldtimer");
        assertTrue(email.startsWith("enc:v1:"), "plaintext e-mail was encrypted on save: " + email);

        // Same password still works against the new hash; a wrong one does not.
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"oldtimer\",\"password\":\"legacy-pass-1\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"oldtimer\",\"password\":\"legacy-pass-2\"}"))
            .andExpect(status().isUnauthorized());
        assertEquals(upgraded, rawColumn("password_hash", "oldtimer"), "no re-hash once on Argon2id");
    }

    @Test
    void newAccountsGetArgon2idAndEncryptedEmail() throws Exception {
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"NewKid\",\"password\":\"fresh-pass-9\",\"email\":\"kid@example.com\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.user.email").value("kid@example.com"));
        assertTrue(rawColumn("password_hash", "newkid").startsWith("$argon2id$v=19$m=19456,t=2,p=1$"));
        String email = rawColumn("email", "newkid");
        assertTrue(email.startsWith("enc:v1:") && !email.contains("kid@example.com"), email);
    }

    @Test
    void startupCheckRejectsUnknownDataKey() {
        schemaUpgrades.requireDataKeys(); // our own ciphertext: fine
        jdbc.update("INSERT INTO dilly_users (id, username, username_lower, display_name, email, password_hash, created_at, last_login_at) "
            + "VALUES ('k1', 'KeyLost', 'keylost', 'Key Lost', 'enc:v1:deadbeef:AAAA', 'x', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
        try {
            IllegalStateException e = assertThrows(IllegalStateException.class, () -> schemaUpgrades.requireDataKeys());
            assertTrue(e.getMessage().contains("deadbeef"));
        } finally {
            jdbc.update("DELETE FROM dilly_users WHERE id = 'k1'");
        }
    }

    @Test
    void schemaUpgradeWidensOldColumns() {
        jdbc.execute("CREATE TABLE IF NOT EXISTS widen_probe (email varchar(128))");
        schemaUpgrades.widen("widen_probe", "email", 512);
        assertEquals(512, schemaUpgrades.columnLength("widen_probe", "email"));
        schemaUpgrades.widen("widen_probe", "email", 512); // idempotent
        assertEquals(512, schemaUpgrades.columnLength("dilly_users", "email"));
        assertEquals(255, schemaUpgrades.columnLength("dilly_users", "password_hash"));
    }
}
