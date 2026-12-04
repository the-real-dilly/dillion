package com.dillygaming.auth;

import static org.junit.jupiter.api.Assertions.*;

import com.dillygaming.auth.security.FieldCipher;
import java.util.Base64;
import org.junit.jupiter.api.Test;

class FieldCipherTest {

    private static final String KEY_A = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
    private static final String KEY_B = FieldCipher.generateKeyHex();

    @Test
    void roundTripIsVersionedAndRandomized() {
        FieldCipher c = new FieldCipher(KEY_A, null);
        String ct = c.encrypt("dilly@example.com", "dilly_users.email");
        assertTrue(ct.startsWith("enc:v1:"), ct);
        assertFalse(ct.contains("dilly@example.com"));
        assertNotEquals(ct, c.encrypt("dilly@example.com", "dilly_users.email"), "fresh nonce every time");
        assertEquals("dilly@example.com", c.decrypt(ct, "dilly_users.email"));
        assertNull(c.encrypt(null, "x"));
        assertNull(c.decrypt(null, "x"));
    }

    @Test
    void legacyPlaintextIsStillReadable() {
        FieldCipher c = new FieldCipher(KEY_A, null);
        assertEquals("old@example.com", c.decrypt("old@example.com", "dilly_users.email"));
        assertTrue(c.needsReencrypt("old@example.com"));
    }

    @Test
    void ciphertextIsBoundToItsField() {
        FieldCipher c = new FieldCipher(KEY_A, null);
        String ct = c.encrypt("secret", "dilly_users.email");
        assertThrows(IllegalStateException.class, () -> c.decrypt(ct, "other.column"));
    }

    @Test
    void tamperingIsDetected() {
        FieldCipher c = new FieldCipher(KEY_A, null);
        String ct = c.encrypt("secret", "ctx");
        int split = ct.lastIndexOf(':') + 1;
        byte[] raw = Base64.getUrlDecoder().decode(ct.substring(split));
        raw[raw.length - 1] ^= 1;
        String tampered = ct.substring(0, split) + Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        assertThrows(IllegalStateException.class, () -> c.decrypt(tampered, "ctx"));
    }

    @Test
    void rotationKeepsOldValuesReadable() {
        FieldCipher oldCipher = new FieldCipher(KEY_A, null);
        String oldCt = oldCipher.encrypt("rotate-me", "ctx");

        FieldCipher rotated = new FieldCipher(KEY_B, KEY_A);
        assertEquals("rotate-me", rotated.decrypt(oldCt, "ctx"));
        assertTrue(rotated.needsReencrypt(oldCt));
        String newCt = rotated.encrypt("rotate-me", "ctx");
        assertFalse(rotated.needsReencrypt(newCt));

        FieldCipher newOnly = new FieldCipher(KEY_B, null);
        assertThrows(IllegalStateException.class, () -> newOnly.decrypt(oldCt, "ctx"),
            "an unknown key must fail loudly, never return garbage that could be written back");
    }

    @Test
    void disabledCipherStoresPlaintextButRefusesToGuessCiphertext() {
        FieldCipher off = FieldCipher.disabled();
        assertFalse(off.enabled());
        assertEquals("plain", off.encrypt("plain", "ctx"));
        String ct = new FieldCipher(KEY_A, null).encrypt("x", "ctx");
        assertThrows(IllegalStateException.class, () -> off.decrypt(ct, "ctx"));
    }

    @Test
    void keysMustBe256Bits() {
        assertThrows(IllegalStateException.class, () -> new FieldCipher("abcd", null));
        assertThrows(IllegalStateException.class, () -> new FieldCipher("00112233445566778899aabbccddeeff", null));
        String b64 = Base64.getEncoder().encodeToString(new byte[32]);
        assertTrue(new FieldCipher(b64, null).enabled());
    }
}
