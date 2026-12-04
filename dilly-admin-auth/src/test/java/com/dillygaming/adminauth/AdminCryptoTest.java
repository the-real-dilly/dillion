package com.dillygaming.adminauth;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.dillygaming.adminauth.security.FieldCipher;
import com.dillygaming.adminauth.security.PasswordHashing;
import com.dillygaming.adminauth.security.TotpService;
import com.dillygaming.adminauth.web.AdminAuthController;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

class AdminCryptoTest {

    static final String PASSWORD = "OwnerPassphrase-2026!";
    static final String TOTP = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    static final String DATA_KEY = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

    static void common(DynamicPropertyRegistry r) {
        r.add("dilly.admin.username", () -> "dillon");
        r.add("dilly.admin.jwt-secret", () -> "test-admin-jwt-signing-secret-key-at-least-32-bytes");
        r.add("dilly.admin.allowed-ips", () -> "127.0.0.1");
    }

    static String login(MockMvc mvc, String totpSecret) throws Exception {
        return mvc.perform(post("/api/admin/auth/login")
                .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"dillon\",\"password\":\"%s\",\"totpCode\":\"%s\"}"
                    .formatted(PASSWORD, TotpService.generateCurrentCode(totpSecret))))
            .andReturn().getResponse().getContentAsString();
    }

    /** New owners: Argon2id hash in ADMIN_PASSWORD_HASH, TOTP secret sealed with ADMIN_DATA_KEY. */
    @Nested
    @SpringBootTest
    @AutoConfigureMockMvc
    class Argon2AndSealedTotp {
        @Autowired MockMvc mvc;

        @DynamicPropertySource
        static void props(DynamicPropertyRegistry r) {
            common(r);
            r.add("dilly.admin.password-bcrypt", () -> new PasswordHashing().encode(PASSWORD));
            r.add("dilly.admin.totp-secret", () -> new FieldCipher(DATA_KEY, null).encrypt(TOTP, AdminAuthController.TOTP_CONTEXT));
            r.add("dilly.admin.data-key", () -> DATA_KEY);
        }

        @Test
        void ownerSignsIn() throws Exception {
            mvc.perform(get("/health").with(r -> { r.setRemoteAddr("127.0.0.1"); return r; }))
                .andExpect(jsonPath("$.ownerConfigured").value(true))
                .andExpect(jsonPath("$.passwordHash").value("argon2id"));
            assertTrue(login(mvc, TOTP).contains("\"token\""));
        }
    }

    /** Existing owners: the bcrypt hash and plain TOTP secret from older --init-owner runs keep working. */
    @Nested
    @SpringBootTest
    @AutoConfigureMockMvc
    class LegacyBcryptAndPlainTotp {
        @Autowired MockMvc mvc;

        @DynamicPropertySource
        static void props(DynamicPropertyRegistry r) {
            common(r);
            r.add("dilly.admin.password-bcrypt", () -> new BCryptPasswordEncoder(12).encode(PASSWORD));
            r.add("dilly.admin.totp-secret", () -> TOTP);
        }

        @Test
        void ownerStillSignsIn() throws Exception {
            mvc.perform(get("/health").with(r -> { r.setRemoteAddr("127.0.0.1"); return r; }))
                .andExpect(jsonPath("$.passwordHash").value("bcrypt"));
            assertTrue(login(mvc, TOTP).contains("\"token\""));
        }
    }

    /** A sealed TOTP secret without its key disables sign-in instead of failing open. */
    @Nested
    @SpringBootTest
    @AutoConfigureMockMvc
    class SealedTotpWithoutKey {
        @Autowired MockMvc mvc;

        @DynamicPropertySource
        static void props(DynamicPropertyRegistry r) {
            common(r);
            r.add("dilly.admin.password-bcrypt", () -> new PasswordHashing().encode(PASSWORD));
            r.add("dilly.admin.totp-secret", () -> new FieldCipher(DATA_KEY, null).encrypt(TOTP, AdminAuthController.TOTP_CONTEXT));
            r.add("dilly.admin.data-key", () -> FieldCipher.generateKeyHex());
        }

        @Test
        void signInIsDisabled() throws Exception {
            mvc.perform(get("/health").with(r -> { r.setRemoteAddr("127.0.0.1"); return r; }))
                .andExpect(jsonPath("$.ownerConfigured").value(false));
            mvc.perform(post("/api/admin/auth/login")
                    .with(r -> { r.setRemoteAddr("127.0.0.1"); return r; })
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"dillon\",\"password\":\"x\",\"totpCode\":\"123456\"}"))
                .andExpect(status().isServiceUnavailable());
        }
    }

    @Test
    void initOwnerPrintsArgon2idHashAndSealedTotp() {
        PrintStream original = System.out;
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        System.setOut(new PrintStream(buf, true, StandardCharsets.UTF_8));
        try {
            DillyAdminAuthApplication.main(new String[] {"--init-owner", "--username", "dillon", "--password", PASSWORD});
        } finally {
            System.setOut(original);
        }
        String out = buf.toString(StandardCharsets.UTF_8);
        String hash = value(out, "ADMIN_PASSWORD_HASH=").replace("'", "");
        String sealed = value(out, "ADMIN_TOTP_SECRET=");
        String key = value(out, "ADMIN_DATA_KEY=");
        String plainTotp = value(out, "TOTP 2FA Base32 Secret (Google Auth / 1Password): ");

        assertTrue(hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"), hash);
        assertTrue(new PasswordHashing().matches(PASSWORD, hash));
        assertTrue(sealed.startsWith("enc:v1:"));
        assertEquals(plainTotp, new FieldCipher(key, null).decrypt(sealed, AdminAuthController.TOTP_CONTEXT));
        assertEquals(64, key.length());
        assertFalse(out.contains("ADMIN_PASSWORD_BCRYPT='"), "no new bcrypt hashes");
    }

    private static String value(String out, String prefix) {
        return Arrays.stream(out.split("\\R"))
            .filter(l -> l.startsWith(prefix))
            .findFirst()
            .map(l -> l.substring(prefix.length()).trim())
            .orElseThrow(() -> new AssertionError("missing " + prefix + " in:\n" + out));
    }
}
