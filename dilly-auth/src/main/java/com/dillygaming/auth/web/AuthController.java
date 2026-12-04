package com.dillygaming.auth.web;

import com.dillygaming.auth.config.GameCatalog;
import com.dillygaming.auth.model.CloudSave;
import com.dillygaming.auth.model.DeviceSession;
import com.dillygaming.auth.model.UserAccount;
import com.dillygaming.auth.repo.CloudSaveRepository;
import com.dillygaming.auth.repo.DeviceSessionRepository;
import com.dillygaming.auth.repo.UserAccountRepository;
import com.dillygaming.auth.security.AuthRateLimiter;
import com.dillygaming.auth.service.AuthSessionService;
import com.dillygaming.auth.service.RedisBusService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"", "/auth"})
public class AuthController {

    private static final Pattern USERNAME_RE = Pattern.compile("^[a-zA-Z0-9_-]{3,24}$");

    private final UserAccountRepository userRepo;
    private final CloudSaveRepository saveRepo;
    private final DeviceSessionRepository sessionRepo;
    private final PasswordEncoder passwordEncoder;
    private final AuthSessionService sessionService;
    private final AuthRateLimiter rateLimiter;
    private final GameCatalog gameCatalog;
    private final RedisBusService redisBus;
    private final boolean trustProxy;

    public AuthController(
        UserAccountRepository userRepo,
        CloudSaveRepository saveRepo,
        DeviceSessionRepository sessionRepo,
        PasswordEncoder passwordEncoder,
        AuthSessionService sessionService,
        AuthRateLimiter rateLimiter,
        GameCatalog gameCatalog,
        RedisBusService redisBus,
        @org.springframework.beans.factory.annotation.Value("${dilly.auth.trust-proxy:false}") boolean trustProxy
    ) {
        this.trustProxy = trustProxy;
        this.userRepo = userRepo;
        this.saveRepo = saveRepo;
        this.sessionRepo = sessionRepo;
        this.passwordEncoder = passwordEncoder;
        this.sessionService = sessionService;
        this.rateLimiter = rateLimiter;
        this.gameCatalog = gameCatalog;
        this.redisBus = redisBus;
    }

    public record RegisterRequest(String username, String password, String displayName, String email, String deviceName) {}
    public record LoginRequest(String username, String password, String deviceName) {}
    public record ProfileUpdateRequest(String displayName, String email, String currentPassword, String newPassword) {}

    @GetMapping({"/health", "/healthz", "/readyz"})
    public Map<String, Object> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("ok", true);
        body.put("service", "dilly-auth");
        body.put("platform", "dilly-cloud");
        body.put("users", userRepo.count());
        body.put("cloudSaves", saveRepo.count());
        body.put("redis", redisBus.isRedisConnected());
        body.put("supportedGames", gameCatalog.activeGameIds());
        body.put("comingSoonGames", gameCatalog.comingSoonGames().stream().map(GameCatalog.GameSupport::id).toList());
        return body;
    }

    @GetMapping("/api/auth/games")
    public Map<String, Object> games() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("games", gameCatalog.allGames());
        body.put("active", gameCatalog.activeGameIds());
        body.put("comingSoon", gameCatalog.comingSoonGames());
        return body;
    }

    @PostMapping("/api/auth/register")
    public ResponseEntity<Map<String, Object>> register(
        @RequestBody RegisterRequest req,
        @RequestHeader(value = "X-Device-Name", required = false) String deviceHeader,
        HttpServletRequest httpReq
    ) {
        if (!rateLimiter.allow(clientIp(httpReq))) {
            return error(HttpStatus.TOO_MANY_REQUESTS, "Too many requests — please wait a minute and try again.");
        }
        String username = req.username() == null ? "" : req.username().trim();
        String password = req.password() == null ? "" : req.password();
        if (!USERNAME_RE.matcher(username).matches()) {
            return error(HttpStatus.BAD_REQUEST, "Username must be 3–24 characters (letters, numbers, _ or -).");
        }
        if (password.length() < 6 || password.length() > 128) {
            return error(HttpStatus.BAD_REQUEST, "Password must be at least 6 characters.");
        }
        if (userRepo.existsByUsernameLower(username.toLowerCase())) {
            return error(HttpStatus.CONFLICT, "That username is already taken — try another or Sign In.");
        }

        String displayName = (req.displayName() == null || req.displayName().isBlank())
            ? username
            : req.displayName().trim();
        if (displayName.length() > 44) displayName = displayName.substring(0, 44);
        String email = (req.email() == null || req.email().isBlank()) ? null : req.email().trim();
        if (email != null && email.length() > 120) email = email.substring(0, 120);

        String hash = passwordEncoder.encode(password);
        UserAccount user = userRepo.save(new UserAccount(username, displayName, email, hash));
        String dev = (req.deviceName() != null && !req.deviceName().isBlank()) ? req.deviceName() : deviceHeader;
        AuthSessionService.IssuedToken issued = sessionService.issueSession(user, dev);
        redisBus.emit(
            "USER_REGISTERED",
            "INFO",
            "New Dilly Cloud account @" + user.getUsername() + " registered",
            Map.of("username", user.getUsername(), "ip", clientIp(httpReq))
        );

        return ResponseEntity.status(HttpStatus.CREATED).body(buildAuthResponse(user, issued.token(), issued.session()));
    }

    @PostMapping("/api/auth/login")
    public ResponseEntity<Map<String, Object>> login(
        @RequestBody LoginRequest req,
        @RequestHeader(value = "X-Device-Name", required = false) String deviceHeader,
        HttpServletRequest httpReq
    ) {
        if (!rateLimiter.allow(clientIp(httpReq))) {
            return error(HttpStatus.TOO_MANY_REQUESTS, "Too many login attempts — please wait a minute.");
        }
        String username = req.username() == null ? "" : req.username().trim();
        String password = req.password() == null ? "" : req.password();
        String userKey = username.toLowerCase();
        if (rateLimiter.accountLocked(userKey)) {
            return error(HttpStatus.TOO_MANY_REQUESTS, "Too many wrong passwords for this account — please wait 10 minutes.");
        }
        Optional<UserAccount> optUser = userRepo.findByUsernameLower(userKey);
        if (optUser.isEmpty() || !passwordEncoder.matches(password, optUser.get().getPasswordHash())) {
            rateLimiter.recordFailure(userKey);
            redisBus.emit(
                "USER_LOGIN_FAILED",
                "WARN",
                "Failed sign-in for @" + username + (optUser.isEmpty() ? " (no such account)" : " (wrong password)"),
                Map.of("username", username.length() > 64 ? username.substring(0, 64) : username, "ip", clientIp(httpReq))
            );
            return error(HttpStatus.UNAUTHORIZED, "Invalid username or password.");
        }
        rateLimiter.clearFailures(userKey);

        UserAccount user = optUser.get();
        // Transparent upgrade: a correct password against an older (bcrypt) hash is re-hashed with Argon2id.
        if (passwordEncoder.upgradeEncoding(user.getPasswordHash())) {
            user.setPasswordHash(passwordEncoder.encode(password));
        }
        user.setLastLoginAt(Instant.now());
        userRepo.save(user);

        String dev = (req.deviceName() != null && !req.deviceName().isBlank()) ? req.deviceName() : deviceHeader;
        AuthSessionService.IssuedToken issued = sessionService.issueSession(user, dev);
        redisBus.emit(
            "USER_LOGIN",
            "INFO",
            "@" + user.getUsername() + " signed in on " + issued.session().getDeviceName(),
            Map.of("username", user.getUsername(), "device", issued.session().getDeviceName(), "ip", clientIp(httpReq))
        );
        return ResponseEntity.ok(buildAuthResponse(user, issued.token(), issued.session()));
    }

    @GetMapping("/api/auth/me")
    public ResponseEntity<Map<String, Object>> me(
        @RequestHeader(value = "Authorization", required = false) String authHeader
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return error(HttpStatus.UNAUTHORIZED, "Session expired or invalid — please sign in again.");
        }
        AuthSessionService.AuthenticatedSession auth = opt.get();
        return ResponseEntity.ok(buildAuthResponse(auth.user(), null, auth.session()));
    }

    @PatchMapping("/api/auth/profile")
    public ResponseEntity<Map<String, Object>> updateProfile(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestBody ProfileUpdateRequest req
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return error(HttpStatus.UNAUTHORIZED, "Unauthorized.");
        }
        UserAccount user = opt.get().user();
        if (req.displayName() != null && !req.displayName().isBlank()) {
            String dn = req.displayName().trim();
            user.setDisplayName(dn.length() > 44 ? dn.substring(0, 44) : dn);
        }
        if (req.email() != null) {
            String em = req.email().trim();
            user.setEmail(em.isBlank() ? null : (em.length() > 120 ? em.substring(0, 120) : em));
        }
        if (req.newPassword() != null && !req.newPassword().isBlank()) {
            if (req.currentPassword() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
                return error(HttpStatus.BAD_REQUEST, "Current password is incorrect.");
            }
            if (req.newPassword().length() < 6 || req.newPassword().length() > 128) {
                return error(HttpStatus.BAD_REQUEST, "New password must be at least 6 characters.");
            }
            user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        }
        userRepo.save(user);
        return ResponseEntity.ok(buildAuthResponse(user, null, opt.get().session()));
    }

    @PostMapping("/api/auth/logout")
    public ResponseEntity<Map<String, Object>> logout(
        @RequestHeader(value = "Authorization", required = false) String authHeader
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isPresent()) {
            DeviceSession sess = opt.get().session();
            sess.setRevoked(true);
            sessionRepo.save(sess);
        }
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @DeleteMapping("/api/auth/devices/{deviceId}")
    public ResponseEntity<Map<String, Object>> revokeDevice(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @PathVariable String deviceId
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return error(HttpStatus.UNAUTHORIZED, "Unauthorized.");
        }
        Optional<DeviceSession> target = sessionRepo.findByIdAndUserId(deviceId, opt.get().user().getId());
        if (target.isEmpty()) {
            return error(HttpStatus.NOT_FOUND, "Device session not found.");
        }
        DeviceSession ds = target.get();
        ds.setRevoked(true);
        sessionRepo.save(ds);
        return ResponseEntity.ok(Map.of("ok", true, "revokedDeviceId", deviceId));
    }

    private Map<String, Object> buildAuthResponse(UserAccount user, String token, DeviceSession currentSession) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        if (token != null) {
            out.put("token", token);
        }
        Map<String, Object> u = new LinkedHashMap<>();
        u.put("id", user.getId());
        u.put("username", user.getUsername());
        u.put("displayName", user.getDisplayName());
        u.put("email", user.getEmail());
        u.put("createdAt", user.getCreatedAt());
        u.put("lastLoginAt", user.getLastLoginAt());
        out.put("user", u);

        List<Map<String, Object>> devices = sessionRepo
            .findByUserIdAndRevokedFalseOrderByLastSeenAtDesc(user.getId())
            .stream()
            .filter(d -> Instant.now().isBefore(d.getExpiresAt()))
            .map(d -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", d.getId());
                m.put("deviceName", d.getDeviceName());
                m.put("createdAt", d.getCreatedAt());
                m.put("lastSeenAt", d.getLastSeenAt());
                m.put("current", currentSession != null && d.getId().equals(currentSession.getId()));
                return m;
            })
            .toList();
        out.put("devices", devices);

        List<Map<String, Object>> saves = saveRepo
            .findByUserIdOrderByUpdatedAtDesc(user.getId())
            .stream()
            .map(this::saveMeta)
            .toList();
        out.put("saves", saves);
        out.put("games", gameCatalog.allGames());
        return out;
    }

    private Map<String, Object> saveMeta(CloudSave s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("gameId", s.getGameId());
        m.put("revision", s.getRevision());
        m.put("updatedAt", s.getUpdatedAt());
        m.put("updatedByDevice", s.getUpdatedByDevice());
        m.put("summaryJson", s.getSummaryJson());
        return m;
    }

    private ResponseEntity<Map<String, Object>> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("ok", false, "error", message));
    }

    /**
     * Client IP for rate limiting. Only behind our own proxy (dilly.auth.trust-proxy=true) is
     * X-Forwarded-For used, and then only its LAST entry: the one the proxy appended.
     * Earlier entries are sent by the client and can be forged to dodge the limiter.
     */
    private String clientIp(HttpServletRequest req) {
        if (trustProxy) {
            String xff = req.getHeader("X-Forwarded-For");
            if (xff != null && !xff.isBlank()) {
                String[] parts = xff.split(",");
                return parts[parts.length - 1].trim();
            }
        }
        return req.getRemoteAddr();
    }
}
