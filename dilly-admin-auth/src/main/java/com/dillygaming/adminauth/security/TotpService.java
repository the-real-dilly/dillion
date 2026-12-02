package com.dillygaming.adminauth.security;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

/**
 * Pure JCA RFC 6238 TOTP (HMAC-SHA1, 6-digit, 30s period) with constant-time verification
 * and single-use replay prevention per time step.
 */
@Service
public class TotpService {

    private static final String BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private final Set<Long> consumedSteps = ConcurrentHashMap.newKeySet();

    public static String generateBase32Secret() {
        byte[] bytes = new byte[20]; // 160-bit secret
        new SecureRandom().nextBytes(bytes);
        return encodeBase32(bytes);
    }

    public boolean verifyAndConsume(String base32Secret, String submittedCode) {
        if (base32Secret == null || base32Secret.isBlank() || submittedCode == null) {
            return false;
        }
        String cleanCode = submittedCode.replaceAll("[\\s-]", "");
        if (!cleanCode.matches("^\\d{6}$")) {
            return false;
        }
        byte[] key = decodeBase32(base32Secret);
        if (key.length < 10) {
            return false;
        }
        long currentStep = Instant.now().getEpochSecond() / 30L;
        // Prune old consumed steps (> 5 minutes old)
        consumedSteps.removeIf(step -> step < currentStep - 10);

        // Allow ±1 window (30s) for minor phone clock skew, but never allow replay of a used step!
        for (long offset = -1; offset <= 1; offset++) {
            long step = currentStep + offset;
            if (consumedSteps.contains(step)) {
                continue;
            }
            String expected = generateCodeForStep(key, step);
            if (MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.US_ASCII),
                cleanCode.getBytes(StandardCharsets.US_ASCII)
            )) {
                return consumedSteps.add(step);
            }
        }
        return false;
    }

    public static String generateCurrentCode(String base32Secret) {
        return generateCodeAtEpochSec(base32Secret, Instant.now().getEpochSecond());
    }

    public static String generateCodeAtEpochSec(String base32Secret, long epochSec) {
        return generateCodeForStep(decodeBase32(base32Secret), epochSec / 30L);
    }

    private static String generateCodeForStep(byte[] key, long step) {
        try {
            byte[] data = ByteBuffer.allocate(8).putLong(step).array();
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(key, "HmacSHA1"));
            byte[] hash = mac.doFinal(data);
            int offset = hash[hash.length - 1] & 0x0F;
            int binary = ((hash[offset] & 0x7F) << 24)
                | ((hash[offset + 1] & 0xFF) << 16)
                | ((hash[offset + 2] & 0xFF) << 8)
                | (hash[offset + 3] & 0xFF);
            int otp = binary % 1_000_000;
            return String.format("%06d", otp);
        } catch (Exception e) {
            throw new IllegalStateException("TOTP calculation failed", e);
        }
    }

    public static String encodeBase32(byte[] data) {
        StringBuilder out = new StringBuilder((data.length * 8 + 4) / 5);
        int buffer = 0;
        int bitsLeft = 0;
        for (byte b : data) {
            buffer = (buffer << 8) | (b & 0xFF);
            bitsLeft += 8;
            while (bitsLeft >= 5) {
                int idx = (buffer >> (bitsLeft - 5)) & 0x1F;
                out.append(BASE32_ALPHABET.charAt(idx));
                bitsLeft -= 5;
            }
        }
        if (bitsLeft > 0) {
            int idx = (buffer << (5 - bitsLeft)) & 0x1F;
            out.append(BASE32_ALPHABET.charAt(idx));
        }
        return out.toString();
    }

    public static byte[] decodeBase32(String input) {
        String clean = input.trim().toUpperCase().replaceAll("[^A-Z2-7]", "");
        byte[] out = new byte[clean.length() * 5 / 8];
        int buffer = 0;
        int bitsLeft = 0;
        int pos = 0;
        for (int i = 0; i < clean.length(); i++) {
            int val = BASE32_ALPHABET.indexOf(clean.charAt(i));
            if (val < 0) continue;
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8) {
                out[pos++] = (byte) ((buffer >> (bitsLeft - 8)) & 0xFF);
                bitsLeft -= 8;
            }
        }
        if (pos == out.length) return out;
        byte[] trimmed = new byte[pos];
        System.arraycopy(out, 0, trimmed, 0, pos);
        return trimmed;
    }
}
