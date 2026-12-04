package com.dillygaming.adminauth.security;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * AES-256-GCM encryption for sensitive values stored at rest (JCA only, no custom crypto).
 *
 * <p>Stored format: {@code enc:v1:<keyId>:<base64url(nonce[12] || ciphertext || tag[16])>}
 * <ul>
 *   <li>{@code keyId} = first 8 hex chars of SHA-256("dilly-data-key-id:" || key). Decryption picks
 *       the key by id, so rotation only needs the old key kept in the "previous" slot until every
 *       row has been rewritten.</li>
 *   <li>The associated data binds the ciphertext to its field ({@code context}), so a value cannot
 *       be copied from one column into another.</li>
 *   <li>Values without the {@code enc:v1:} prefix are legacy plaintext and are returned unchanged,
 *       which keeps old rows readable during the migration.</li>
 * </ul>
 * AES-256 keeps ~128-bit strength even against Grover's algorithm, so it is considered quantum-safe.
 */
public final class FieldCipher {

    public static final String PREFIX = "enc:v1:";
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RNG = new SecureRandom();

    private record DataKey(String id, SecretKeySpec spec) {}

    private final DataKey current;
    private final Map<String, DataKey> keysById = new LinkedHashMap<>();

    /**
     * @param currentKey  32-byte key as 64 hex chars or base64/base64url; blank disables encryption
     * @param previousKey optional older key, still accepted for decryption during rotation
     */
    public FieldCipher(String currentKey, String previousKey) {
        this.current = isBlank(currentKey) ? null : parseKey(currentKey, "current");
        if (current != null) {
            keysById.put(current.id(), current);
        }
        if (!isBlank(previousKey)) {
            DataKey prev = parseKey(previousKey, "previous");
            keysById.putIfAbsent(prev.id(), prev);
        }
    }

    public static FieldCipher disabled() {
        return new FieldCipher(null, null);
    }

    /** True when new values are encrypted (a current key is configured). */
    public boolean enabled() {
        return current != null;
    }

    /** True when a value written with key {@code keyId} can be decrypted (current or previous key). */
    public boolean hasKey(String keyId) {
        return keysById.containsKey(keyId);
    }

    /** Key id of an encrypted value, or null for plaintext. */
    public static String keyIdOf(String stored) {
        if (!isEncrypted(stored)) {
            return null;
        }
        String rest = stored.substring(PREFIX.length());
        int colon = rest.indexOf(':');
        return colon > 0 ? rest.substring(0, colon) : null;
    }

    public static boolean isEncrypted(String stored) {
        return stored != null && stored.startsWith(PREFIX);
    }

    /** Encrypts {@code plaintext}; returns it unchanged when no key is configured. Null stays null. */
    public String encrypt(String plaintext, String context) {
        if (plaintext == null || current == null) {
            return plaintext;
        }
        try {
            byte[] nonce = new byte[NONCE_BYTES];
            RNG.nextBytes(nonce);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, current.spec(), new GCMParameterSpec(TAG_BITS, nonce));
            c.updateAAD(aad(current.id(), context));
            byte[] ct = c.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] out = ByteBuffer.allocate(nonce.length + ct.length).put(nonce).put(ct).array();
            return PREFIX + current.id() + ":" + Base64.getUrlEncoder().withoutPadding().encodeToString(out);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("AES-GCM encryption failed", e);
        }
    }

    /**
     * Decrypts a value written by {@link #encrypt}. Legacy plaintext (no prefix) is returned as is.
     *
     * @throws IllegalStateException when the value is encrypted with an unknown key or was tampered
     *     with; never silently returns something that could be written back over the ciphertext
     */
    public String decrypt(String stored, String context) {
        if (!isEncrypted(stored)) {
            return stored;
        }
        String rest = stored.substring(PREFIX.length());
        int colon = rest.indexOf(':');
        if (colon <= 0) {
            throw new IllegalStateException("Malformed encrypted value");
        }
        String keyId = rest.substring(0, colon);
        DataKey key = keysById.get(keyId);
        if (key == null) {
            throw new IllegalStateException("Encrypted value uses data key " + keyId
                + ", which is not configured (set it as the current or previous data key)");
        }
        try {
            byte[] raw = Base64.getUrlDecoder().decode(rest.substring(colon + 1));
            if (raw.length < NONCE_BYTES + TAG_BITS / 8) {
                throw new IllegalStateException("Malformed encrypted value");
            }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key.spec(), new GCMParameterSpec(TAG_BITS, raw, 0, NONCE_BYTES));
            c.updateAAD(aad(keyId, context));
            byte[] pt = c.doFinal(raw, NONCE_BYTES, raw.length - NONCE_BYTES);
            return new String(pt, StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Encrypted value failed authentication (wrong key or tampered)", e);
        }
    }

    /** True when the value should be rewritten: plaintext, or encrypted with a non-current key. */
    public boolean needsReencrypt(String stored) {
        if (stored == null || current == null) {
            return false;
        }
        return !stored.startsWith(PREFIX + current.id() + ":");
    }

    /** Generates a fresh 256-bit key as 64 hex chars (same format as gen-env.sh / openssl rand -hex 32). */
    public static String generateKeyHex() {
        byte[] k = new byte[32];
        RNG.nextBytes(k);
        return HexFormat.of().formatHex(k);
    }

    private static byte[] aad(String keyId, String context) {
        return ("dilly-field:v1:" + keyId + ":" + (context == null ? "" : context)).getBytes(StandardCharsets.UTF_8);
    }

    private static DataKey parseKey(String text, String which) {
        String t = text.trim();
        byte[] bytes;
        try {
            if (t.matches("^[0-9a-fA-F]{64}$")) {
                bytes = HexFormat.of().parseHex(t);
            } else if (t.contains("-") || t.contains("_")) {
                bytes = Base64.getUrlDecoder().decode(t);
            } else {
                bytes = Base64.getDecoder().decode(t);
            }
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("The " + which + " data key is not valid hex or base64", e);
        }
        if (bytes.length != 32) {
            throw new IllegalStateException("The " + which + " data key must be exactly 32 bytes (256 bits); got "
                + bytes.length + ". Generate one with: openssl rand -hex 32");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(
                ByteBuffer.allocate(18 + 32).put("dilly-data-key-id:".getBytes(StandardCharsets.US_ASCII)).put(bytes).array());
            String id = HexFormat.of().formatHex(digest, 0, 4);
            return new DataKey(id, new SecretKeySpec(bytes, "AES"));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
