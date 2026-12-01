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
    private final long ttlSeconds;
    private final ObjectMapper mapper;

    public JwtService(
        @Value("${dilly.auth.jwt-secret}") String secret,
        @Value("${dilly.auth.token-ttl-seconds:604800}") long ttlSeconds,
        ObjectMapper mapper
    ) {
        this.secretBytes = secret.getBytes(StandardCharsets.UTF_8);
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
            String sigB64 = hmacSha256(signingInput);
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
        byte[] expected = hmacSha256(signingInput).getBytes(StandardCharsets.UTF_8);
        byte[] provided = parts[2].getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expected, provided)) return null;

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

    private String hmacSha256(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            byte[] raw = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (Exception e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }
}
