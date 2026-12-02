package com.dillygaming.adminauth.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Short-lived, IP-bound, revocable HS256 JWT sessions strictly for the single SUPER_ADMIN owner.
 */
@Service
public class AdminSessionService {

    public record AdminSession(
        String sessionId,
        String username,
        String boundIp,
        String userAgent,
        Instant createdAt,
        Instant lastSeenAt,
        Instant expiresAt
    ) {}

    public record IssuedAdminToken(String token, AdminSession session) {}

    private static final String HEADER_B64 = Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

    private final byte[] signingKey;
    private final long ttlSeconds;
    private final ObjectMapper mapper;
    private final ConcurrentHashMap<String, AdminSession> activeSessions = new ConcurrentHashMap<>();

    public AdminSessionService(
        @Value("${dilly.admin.jwt-secret:}") String configuredSecret,
        @Value("${dilly.admin.session-ttl-minutes:15}") long ttlMinutes,
        ObjectMapper mapper
    ) {
        this.mapper = mapper;
        this.ttlSeconds = Math.max(60L, Math.min(ttlMinutes * 60L, 4L * 3600L));
        if (configuredSecret != null && configuredSecret.trim().length() >= 32) {
            this.signingKey = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
        } else {
            // Ephemeral cryptographically random 256-bit key per boot — never uses a hardcoded default!
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            this.signingKey = random;
        }
    }

    public IssuedAdminToken issueSession(String username, String clientIp, String userAgent) {
        pruneExpired();
        String sid = UUID.randomUUID().toString();
        Instant now = Instant.now();
        Instant exp = now.plusSeconds(ttlSeconds);
        String ua = (userAgent == null || userAgent.isBlank())
            ? "Admin Browser"
            : userAgent.trim().substring(0, Math.min(90, userAgent.trim().length()));

        AdminSession session = new AdminSession(sid, username, clientIp, ua, now, now, exp);
        activeSessions.put(sid, session);

        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("jti", sid);
        claims.put("sub", username);
        claims.put("role", "SUPER_ADMIN");
        claims.put("mfa", "totp");
        claims.put("ip", clientIp);
        claims.put("iat", now.getEpochSecond());
        claims.put("exp", exp.getEpochSecond());

        try {
            String payloadB64 = Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(mapper.writeValueAsBytes(claims));
            String signingInput = HEADER_B64 + "." + payloadB64;
            String sigB64 = sign(signingInput);
            return new IssuedAdminToken(signingInput + "." + sigB64, session);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to sign admin JWT", e);
        }
    }

    public Optional<AdminSession> verifyBearer(String authHeader, String clientIp) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return Optional.empty();
        }
        String token = authHeader.substring(7).trim();
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return Optional.empty();
        }
        String expectedSig = sign(parts[0] + "." + parts[1]);
        if (!MessageDigest.isEqual(
            expectedSig.getBytes(StandardCharsets.UTF_8),
            parts[2].getBytes(StandardCharsets.UTF_8)
        )) {
            return Optional.empty();
        }

        try {
            byte[] json = Base64.getUrlDecoder().decode(parts[1]);
            JsonNode node = mapper.readTree(json);
            String sid = node.path("jti").asText("");
            String role = node.path("role").asText("");
            String mfa = node.path("mfa").asText("");
            String tokenIp = node.path("ip").asText("");
            long exp = node.path("exp").asLong(0L);
            Instant now = Instant.now();

            if (!"SUPER_ADMIN".equals(role) || !"totp".equals(mfa) || now.getEpochSecond() >= exp) {
                return Optional.empty();
            }
            // Strict IP binding: token stolen to another IP is immediately rejected!
            if (clientIp == null || !tokenIp.equals(clientIp)) {
                return Optional.empty();
            }
            AdminSession active = activeSessions.get(sid);
            if (active == null || now.isAfter(active.expiresAt()) || !active.boundIp().equals(clientIp)) {
                activeSessions.remove(sid);
                return Optional.empty();
            }
            AdminSession touched = new AdminSession(
                active.sessionId(),
                active.username(),
                active.boundIp(),
                active.userAgent(),
                active.createdAt(),
                now,
                active.expiresAt()
            );
            activeSessions.put(sid, touched);
            return Optional.of(touched);
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public void revoke(String sessionId) {
        if (sessionId != null) {
            activeSessions.remove(sessionId);
        }
    }

    public int killAllSessions() {
        int count = activeSessions.size();
        activeSessions.clear();
        return count;
    }

    public List<AdminSession> listSessions() {
        pruneExpired();
        return activeSessions.values().stream()
            .sorted(Comparator.comparing(AdminSession::lastSeenAt).reversed())
            .toList();
    }

    public long getTtlSeconds() {
        return ttlSeconds;
    }

    private void pruneExpired() {
        Instant now = Instant.now();
        activeSessions.entrySet().removeIf(e -> now.isAfter(e.getValue().expiresAt()));
    }

    private String sign(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(signingKey, "HmacSHA256"));
            byte[] raw = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (Exception e) {
            throw new IllegalStateException("HMAC-SHA256 failed", e);
        }
    }
}
