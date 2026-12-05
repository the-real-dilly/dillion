package com.dillygaming.auth.web;

import com.dillygaming.auth.config.GameCatalog;
import com.dillygaming.auth.model.CloudSave;
import com.dillygaming.auth.repo.CloudSaveRepository;
import com.dillygaming.auth.service.AuthSessionService;
import com.dillygaming.auth.service.RedisBusService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"/api/saves", "/auth/api/saves"})
public class CloudSaveController {

    private final CloudSaveRepository saveRepo;
    private final AuthSessionService sessionService;
    private final GameCatalog gameCatalog;
    private final ObjectMapper mapper;
    private final RedisBusService redisBus;
    private final int maxSaveBytes;
    private final java.util.concurrent.ConcurrentHashMap<String, Object> saveLocks =
        new java.util.concurrent.ConcurrentHashMap<>();

    public CloudSaveController(
        CloudSaveRepository saveRepo,
        AuthSessionService sessionService,
        GameCatalog gameCatalog,
        ObjectMapper mapper,
        RedisBusService redisBus,
        @Value("${dilly.auth.max-save-bytes:2097152}") int maxSaveBytes
    ) {
        this.saveRepo = saveRepo;
        this.sessionService = sessionService;
        this.gameCatalog = gameCatalog;
        this.mapper = mapper;
        this.redisBus = redisBus;
        this.maxSaveBytes = maxSaveBytes;
    }

    /** updatedByDevice value of saves edited from the admin console (dilly-admin-auth). */
    public static final String ADMIN_DEVICE = "Dilly Admin";

    public record SaveUpsertRequest(JsonNode payload, JsonNode summary, Long baseRevision, String deviceName) {}

    @GetMapping
    public ResponseEntity<Map<String, Object>> listSaves(
        @RequestHeader(value = "Authorization", required = false) String authHeader
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Sign in required."));
        }
        List<Map<String, Object>> list = saveRepo
            .findByUserIdOrderByUpdatedAtDesc(opt.get().user().getId())
            .stream()
            .map(s -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("gameId", s.getGameId());
                m.put("revision", s.getRevision());
                m.put("updatedAt", s.getUpdatedAt());
                m.put("updatedByDevice", s.getUpdatedByDevice());
                m.put("summary", parseQuiet(s.getSummaryJson()));
                return m;
            })
            .toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("saves", list);
        out.put("supportedGames", gameCatalog.activeGameIds());
        out.put("comingSoonGames", gameCatalog.comingSoonGames());
        return ResponseEntity.ok(out);
    }

    @GetMapping("/{gameId}")
    public ResponseEntity<Map<String, Object>> getSave(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @PathVariable String gameId
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Sign in required."));
        }
        if (gameCatalog.isComingSoonGame(gameId)) {
            return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).body(Map.of(
                "ok", false,
                "comingSoon", true,
                "error", "Multi-device cloud sync for '" + gameId + "' is coming soon! Currently live for Empire Tycoon & Dilly Exchange."
            ));
        }
        if (!gameCatalog.isActiveGame(gameId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("ok", false, "error", "Unknown game ID: " + gameId));
        }

        Optional<CloudSave> found = saveRepo.findByUserIdAndGameId(opt.get().user().getId(), gameId);
        if (found.isEmpty()) {
            return ResponseEntity.ok(Map.of(
                "ok", true,
                "exists", false,
                "gameId", gameId
            ));
        }
        CloudSave s = found.get();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("exists", true);
        out.put("gameId", s.getGameId());
        out.put("revision", s.getRevision());
        out.put("updatedAt", s.getUpdatedAt());
        out.put("updatedByDevice", s.getUpdatedByDevice());
        out.put("summary", parseQuiet(s.getSummaryJson()));
        out.put("payload", parseQuiet(s.getPayloadJson()));
        return ResponseEntity.ok(out);
    }

    @PutMapping("/{gameId}")
    public ResponseEntity<Map<String, Object>> putSave(
        @RequestHeader(value = "Authorization", required = false) String authHeader,
        @RequestHeader(value = "X-Device-Name", required = false) String deviceHeader,
        @PathVariable String gameId,
        @RequestBody SaveUpsertRequest req
    ) {
        Optional<AuthSessionService.AuthenticatedSession> opt = sessionService.authenticate(authHeader);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("ok", false, "error", "Sign in required."));
        }
        if (gameCatalog.isComingSoonGame(gameId)) {
            return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).body(Map.of(
                "ok", false,
                "comingSoon", true,
                "error", "Multi-device cloud sync for '" + gameId + "' is coming soon!"
            ));
        }
        if (!gameCatalog.isActiveGame(gameId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("ok", false, "error", "Unknown game ID: " + gameId));
        }
        if (req.payload() == null || req.payload().isNull()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("ok", false, "error", "Save payload is required."));
        }

        String payloadStr;
        String summaryStr = null;
        try {
            payloadStr = mapper.writeValueAsString(req.payload());
            if (req.summary() != null && !req.summary().isNull()) {
                summaryStr = mapper.writeValueAsString(req.summary());
                if (summaryStr.length() > 500) summaryStr = summaryStr.substring(0, 500);
            }
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("ok", false, "error", "Invalid JSON payload."));
        }
        if (payloadStr.getBytes(StandardCharsets.UTF_8).length > maxSaveBytes) {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(Map.of("ok", false, "error", "Cloud save exceeds maximum allowed size."));
        }

        String userId = opt.get().user().getId();
        String device = sessionService.sanitizeDevice(
            (req.deviceName() != null && !req.deviceName().isBlank())
                ? req.deviceName()
                : (deviceHeader != null ? deviceHeader : opt.get().session().getDeviceName())
        );

        // "Dilly Admin" marks saves edited from the admin console; players can't use that name.
        if (ADMIN_DEVICE.equalsIgnoreCase(device)) device = "Device";

        Object lock = saveLocks.computeIfAbsent(userId + ":" + gameId, k -> new Object());
        CloudSave saved;
        synchronized (lock) {
            // An admin edited this save after the client last loaded it: refuse the upload so the
            // client loads the admin's version instead of overwriting it (clients that send
            // baseRevision handle 409 by pulling; older clients keep last-write-wins).
            if (req.baseRevision() != null) {
                Optional<CloudSave> cur = saveRepo.findByUserIdAndGameId(userId, gameId);
                if (cur.isPresent() && cur.get().getRevision() > req.baseRevision()
                    && ADMIN_DEVICE.equals(cur.get().getUpdatedByDevice())) {
                    return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "ok", false,
                        "conflict", true,
                        "revision", cur.get().getRevision(),
                        "error", "This save was changed by an admin. Loading the new version."
                    ));
                }
            }
            try {
                saved = upsertSave(userId, gameId, payloadStr, summaryStr, device);
            } catch (org.springframework.dao.DataIntegrityViolationException race) {
                // Multi-replica DB race fallback: row was inserted concurrently by another pod -> update it
                saved = upsertSave(userId, gameId, payloadStr, summaryStr, device);
            }
        }
        redisBus.emit(
            "CLOUD_SAVE",
            "INFO",
            "@" + opt.get().user().getUsername() + " synced " + gameId + " (rev " + saved.getRevision() + ")",
            Map.of("gameId", gameId, "revision", saved.getRevision(), "device", device)
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("gameId", saved.getGameId());
        out.put("revision", saved.getRevision());
        out.put("updatedAt", saved.getUpdatedAt());
        out.put("updatedByDevice", saved.getUpdatedByDevice());
        return ResponseEntity.ok(out);
    }

    private CloudSave upsertSave(
        String userId,
        String gameId,
        String payloadStr,
        String summaryStr,
        String device
    ) {
        Optional<CloudSave> existing = saveRepo.findByUserIdAndGameId(userId, gameId);
        if (existing.isPresent()) {
            CloudSave cur = existing.get();
            cur.setPayloadJson(payloadStr);
            cur.setSummaryJson(summaryStr);
            cur.setUpdatedByDevice(device);
            cur.setUpdatedAt(Instant.now());
            cur.setRevision(cur.getRevision() + 1L);
            return saveRepo.save(cur);
        }
        return saveRepo.save(new CloudSave(userId, gameId, payloadStr, summaryStr, device));
    }

    private JsonNode parseQuiet(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return mapper.readTree(json);
        } catch (Exception e) {
            return null;
        }
    }
}
