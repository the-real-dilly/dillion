package com.dillygaming.auth.security;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Compact RFC 7519 HS256 JWT signer & constant-time verifier using standard JCA HmacSHA256.
 */
@Service
public class JwtService {

    private static final String HEADER_B64 = Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

    private final byte[] secretBytes;
    /** Previous signing secret, still accepted for verification during a rotation window (may be null). */
    private final byte[] previousSecretBytes;
    private final long ttlSeconds;
    private final ObjectMapper mapper;

    public JwtService(
        @Value("${dilly.auth.jwt-secret}") String secret,
        @Value("${dilly.auth.jwt-secret-previous:}") String previousSecret,
        @Value("${dilly.auth.env:}") String env,
        @Value("${dilly.auth.token-ttl-seconds:604800}") long ttlSeconds,
        ObjectMapper mapper
    ) {
        boolean dev = isDevEnv(env);
        if (!dev && !strongSecret(secret)) {
            throw new IllegalStateException(
                "REFUSING TO START: DILLY_AUTH_JWT_SECRET must be at least 32 characters and not a placeholder. "
                    + "Generate one with deploy/scripts/gen-env.sh, or set DILLY_ENV=dev for local testing.");
        }
        boolean hasPrev = previousSecret != null && !previousSecret.isBlank();
        if (hasPrev && !dev && !strongSecret(previousSecret)) {
            throw new IllegalStateException("REFUSING TO START: DILLY_AUTH_JWT_SECRET_PREVIOUS is too short or a placeholder.");
        }
        this.secretBytes = secret.getBytes(StandardCharsets.UTF_8);
        this.previousSecretBytes = hasPrev ? previousSecret.trim().getBytes(StandardCharsets.UTF_8) : null;
        this.ttlSeconds = ttlSeconds;
        this.mapper = mapper;
    }

    public record TokenClaims(String userId, String username, String jti, Instant expiresAt) {}

    public String signToken(String userId, String username, String jti, Instant expiresAt) {
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("sub", userId);
            payload.put("usr", username);
            payload.put("jti", jti);
            payload.put("iat", Instant.now().getEpochSecond());
            payload.put("exp", expiresAt.getEpochSecond());

            String payloadB64 = Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(mapper.writeValueAsBytes(payload));
            String signingInput = HEADER_B64 + "." + payloadB64;
            String sigB64 = hmacSha256(secretBytes, signingInput);
            return signingInput + "." + sigB64;
        } catch (Exception e) {
            throw new IllegalStateException("Failed to sign JWT", e);
        }
    }

    public TokenClaims verifyToken(String token) {
        if (token == null || token.isBlank()) return null;
        String[] parts = token.split("\\.");
        if (parts.length != 3) return null;
        if (!HEADER_B64.equals(parts[0])) return null;

        String signingInput = parts[0] + "." + parts[1];
        byte[] provided = parts[2].getBytes(StandardCharsets.UTF_8);
        boolean ok = MessageDigest.isEqual(hmacSha256(secretBytes, signingInput).getBytes(StandardCharsets.UTF_8), provided);
        if (!ok && previousSecretBytes != null) {
            ok = MessageDigest.isEqual(hmacSha256(previousSecretBytes, signingInput).getBytes(StandardCharsets.UTF_8), provided);
        }
        if (!ok) return null;

        try {
            byte[] json = Base64.getUrlDecoder().decode(parts[1]);
            Map<String, Object> claims = mapper.readValue(json, new TypeReference<>() {});
            long exp = ((Number) claims.get("exp")).longValue();
            Instant expiresAt = Instant.ofEpochSecond(exp);
            if (Instant.now().isAfter(expiresAt)) return null;

            String sub = String.valueOf(claims.get("sub"));
            String usr = String.valueOf(claims.get("usr"));
            String jti = String.valueOf(claims.get("jti"));
            return new TokenClaims(sub, usr, jti, expiresAt);
        } catch (Exception e) {
            return null;
        }
    }

    public long getTtlSeconds() {
        return ttlSeconds;
    }

    static boolean isDevEnv(String env) {
        String e = env == null ? "" : env.trim().toLowerCase();
        return e.equals("dev") || e.equals("development") || e.equals("local") || e.equals("test");
    }

    static boolean strongSecret(String s) {
        if (s == null || s.trim().length() < 32) return false;
        String l = s.toLowerCase();
        for (String p : new String[] {"change_me", "change-me", "changeme", "change-in-production", "dilly-dev-local", "dilly_dev_pass"}) {
            if (l.contains(p)) return false;
        }
        return true;
    }

    private static String hmacSha256(byte[] key, String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] raw = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (Exception e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }
}
