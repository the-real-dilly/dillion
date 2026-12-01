package com.dillygaming.auth.service;

import com.dillygaming.auth.model.DeviceSession;
import com.dillygaming.auth.model.UserAccount;
import com.dillygaming.auth.repo.DeviceSessionRepository;
import com.dillygaming.auth.repo.UserAccountRepository;
import com.dillygaming.auth.security.JwtService;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class AuthSessionService {

    public record AuthenticatedSession(UserAccount user, DeviceSession session) {}

    private final UserAccountRepository userRepo;
    private final DeviceSessionRepository sessionRepo;
    private final JwtService jwtService;

    public AuthSessionService(
        UserAccountRepository userRepo,
        DeviceSessionRepository sessionRepo,
        JwtService jwtService
    ) {
        this.userRepo = userRepo;
        this.sessionRepo = sessionRepo;
        this.jwtService = jwtService;
    }

    public record IssuedToken(String token, DeviceSession session) {}

    public IssuedToken issueSession(UserAccount user, String rawDeviceName) {
        String deviceName = sanitizeDevice(rawDeviceName);
        String jti = UUID.randomUUID().toString();
        Instant expiresAt = Instant.now().plusSeconds(jwtService.getTtlSeconds());
        DeviceSession session = sessionRepo.save(new DeviceSession(user.getId(), jti, deviceName, expiresAt));
        String token = jwtService.signToken(user.getId(), user.getUsername(), jti, expiresAt);
        return new IssuedToken(token, session);
    }

    public Optional<AuthenticatedSession> authenticate(String authorizationHeader) {
        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")) {
            return Optional.empty();
        }
        String rawToken = authorizationHeader.substring(7).trim();
        JwtService.TokenClaims claims = jwtService.verifyToken(rawToken);
        if (claims == null) {
            return Optional.empty();
        }
        Optional<DeviceSession> optSess = sessionRepo.findByTokenJti(claims.jti());
        if (optSess.isEmpty()) return Optional.empty();
        DeviceSession session = optSess.get();
        if (session.isRevoked() || Instant.now().isAfter(session.getExpiresAt())) {
            return Optional.empty();
        }
        Optional<UserAccount> optUser = userRepo.findById(claims.userId());
        if (optUser.isEmpty()) return Optional.empty();

        session.setLastSeenAt(Instant.now());
        sessionRepo.save(session);
        return Optional.of(new AuthenticatedSession(optUser.get(), session));
    }

    public String sanitizeDevice(String raw) {
        if (raw == null || raw.isBlank()) return "Web Browser";
        String trimmed = raw.trim().replaceAll("[\\r\\n\\t]+", " ");
        return trimmed.length() > 72 ? trimmed.substring(0, 72) : trimmed;
    }
}
