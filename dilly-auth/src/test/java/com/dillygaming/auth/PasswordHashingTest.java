package com.dillygaming.auth;

import static org.junit.jupiter.api.Assertions.*;

import com.dillygaming.auth.security.PasswordHashing;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

class PasswordHashingTest {

    private final PasswordHashing hashing = new PasswordHashing();

    @Test
    void newHashesAreArgon2idWithOwaspParameters() {
        String h = hashing.encode("correct horse battery staple");
        assertTrue(h.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"), h);
        assertTrue(h.length() <= 100, "fits even the old varchar(100) column: " + h.length());
        assertTrue(hashing.matches("correct horse battery staple", h));
        assertFalse(hashing.matches("correct horse battery stapl3", h));
        assertFalse(hashing.upgradeEncoding(h), "current parameters need no upgrade");
        assertNotEquals(h, hashing.encode("correct horse battery staple"), "random salt");
    }

    @Test
    void legacyBcryptStillVerifiesAndAsksForUpgrade() {
        String legacy = new BCryptPasswordEncoder(11).encode("supersecret99");
        assertTrue(hashing.matches("supersecret99", legacy));
        assertFalse(hashing.matches("supersecret98", legacy));
        assertTrue(hashing.upgradeEncoding(legacy));
    }

    @Test
    void weakerArgon2AndArgon2iAreUpgraded() {
        String weak = new Argon2PasswordEncoder(16, 32, 1, 4096, 1).encode("pw-123456");
        assertTrue(hashing.matches("pw-123456", weak));
        assertTrue(hashing.upgradeEncoding(weak));
    }

    @Test
    void overlongPasswordAgainstBcryptIsRejectedNotAnError() {
        String legacy = new BCryptPasswordEncoder(4).encode("short-password");
        assertFalse(hashing.matches("x".repeat(100), legacy));
        // Argon2 has no 72-byte limit.
        String longPw = "y".repeat(128);
        assertTrue(hashing.matches(longPw, hashing.encode(longPw)));
    }

    @Test
    void unknownOrEmptyHashesNeverMatch() {
        assertFalse(hashing.matches("anything", ""));
        assertFalse(hashing.matches("anything", null));
        assertFalse(hashing.matches("anything", "plaintext-password"));
        assertFalse(hashing.upgradeEncoding("plaintext-password"));
    }
}
