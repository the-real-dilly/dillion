package com.dillygaming.auth;

import static org.junit.jupiter.api.Assertions.*;

import com.dillygaming.auth.security.JwtService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

    private static final String OLD = "old-jwt-secret-0123456789abcdef0123456789";
    private static final String NEW = "new-jwt-secret-abcdef0123456789abcdef0123";

    @Test
    void refusesPlaceholderOrShortSecretOutsideDev() {
        ObjectMapper m = new ObjectMapper();
        assertThrows(IllegalStateException.class,
            () -> new JwtService("dilly-dev-local-jwt-secret-change-in-production-94f2a8c1", "", "", 3600, m));
        assertThrows(IllegalStateException.class, () -> new JwtService("too-short", "", "production", 3600, m));
        assertDoesNotThrow(() -> new JwtService("too-short", "", "dev", 3600, m));
        assertDoesNotThrow(() -> new JwtService(NEW, "", "", 3600, m));
    }

    @Test
    void acceptsTokensFromPreviousSecretDuringRotation() {
        ObjectMapper m = new ObjectMapper();
        JwtService before = new JwtService(OLD, "", "", 3600, m);
        String oldToken = before.signToken("u1", "dilly", "j1", Instant.now().plusSeconds(600));

        JwtService rotating = new JwtService(NEW, OLD, "", 3600, m);
        assertNotNull(rotating.verifyToken(oldToken), "old token still valid while rotating");
        String newToken = rotating.signToken("u1", "dilly", "j2", Instant.now().plusSeconds(600));
        assertNotNull(rotating.verifyToken(newToken));

        JwtService after = new JwtService(NEW, "", "", 3600, m);
        assertNull(after.verifyToken(oldToken), "old token rejected once the previous secret is removed");
        assertNotNull(after.verifyToken(newToken));
    }
}
