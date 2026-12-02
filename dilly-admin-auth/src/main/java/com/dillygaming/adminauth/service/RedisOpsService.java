package com.dillygaming.adminauth.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Reads live cross-game metrics and event streams from the Dilly Cloud Redis bus,
 * dispatches ops commands across all game backends via Redis Pub/Sub, and falls back
 * to direct HTTP /health checks when a service is not reporting via Redis.
 */
@Service
public class RedisOpsService {

    public static final String CH_TELEMETRY = "dilly:bus:telemetry";
    public static final String CH_EVENTS = "dilly:bus:events";
    public static final String CH_COMMANDS = "dilly:bus:commands";
    public static final String KEY_REGISTRY = "dilly:metrics:registry";
    public static final String KEY_EVENT_LOG = "dilly:bus:event_log";

    public record ServiceSpec(
        String id,
        String displayName,
        String category,
        int defaultPort,
        boolean flagship,
        String healthPath
    ) {}

    public static final List<ServiceSpec> CATALOG = List.of(
        new ServiceSpec("dilly-exchange", "Dilly Exchange (DX)", "Flagship · Stock Market", 8087, true, "/health"),
        new ServiceSpec("dilly-gone-mad", "Dilly Gone Mad", "Flagship · Open-World Action", 8082, true, "/health"),
        new ServiceSpec("empire-tycoon", "Empire Tycoon", "Multiplayer · Business Tycoon", 8086, false, "/health"),
        new ServiceSpec("rome-royale", "Imperium Royale", "Multiplayer · Arena Strategy", 8085, false, "/health"),
        new ServiceSpec("dilly-strike", "Dilly Strike", "Multiplayer · Tactical FPS", 8081, false, "/health"),
        new ServiceSpec("dillyverse", "DillyVerse", "Multiplayer · Voxel Sandbox", 8080, false, "/health"),
        new ServiceSpec("dilly-hub", "Dilly Hub Lobby", "Platform · Rooms & Profiles", 8083, false, "/health"),
        new ServiceSpec("dilly-auth", "Dilly Auth & Cloud Sync", "Platform · Accounts & Saves", 8088, false, "/health"),
        new ServiceSpec("dilly-admin-auth", "Admin Control Plane", "Owner · Vault & Ops", 8089, false, "/api/admin/auth/health")
    );

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofMillis(900))
        .build();
    private final String redisUrl;
    private final Map<String, String> healthUrls;
    private final int adminPort;
    private final long startedMs = System.currentTimeMillis();
    private final AtomicLong cmdSeq = new AtomicLong(1);

    public RedisOpsService(
        @Value("${dilly.admin.redis-url:${REDIS_URL:}}") String configuredRedisUrl,
        @Value("${dilly.admin.redis-password:${REDIS_PASSWORD:}}") String configuredRedisPassword,
        @Value("${dilly.admin.service-health-urls:}") String configuredHealthUrls,
        @Value("${dilly.admin.exchange-url:http://127.0.0.1:8087}") String exchangeUrl,
        @Value("${server.port:8089}") int adminPort
    ) {
        this.redisUrl = injectPassword(configuredRedisUrl, configuredRedisPassword);
        this.adminPort = adminPort;
        this.healthUrls = parseHealthUrls(configuredHealthUrls, exchangeUrl);
    }

    public boolean isRedisConfigured() {
        return !redisUrl.isBlank();
    }

    public Map<String, Object> getOverview() {
        long now = System.currentTimeMillis();
        boolean redisConnected = false;
        String redisError = null;
        Map<String, List<Map<String, Object>>> podsByService = new LinkedHashMap<>();
        int eventLogDepth = 0;

        if (isRedisConfigured()) {
            try (Socket sock = connect(redisUrl, 2500)) {
                OutputStream out = sock.getOutputStream();
                BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
                redisConnected = true;

                // Read registry hash + event list length
                out.write(encodeResp(new String[]{"HGETALL", KEY_REGISTRY}));
                out.write(encodeResp(new String[]{"LLEN", KEY_EVENT_LOG}));
                out.flush();

                Object regObj = readResp(in);
                Object lenObj = readResp(in);
                if (lenObj instanceof Long l) eventLogDepth = l.intValue();

                List<String> podFields = new ArrayList<>();
                if (regObj instanceof List<?> flat) {
                    for (int i = 0; i + 1 < flat.size(); i += 2) {
                        podFields.add(String.valueOf(flat.get(i)));
                    }
                }

                if (!podFields.isEmpty()) {
                    String[] mget = new String[podFields.size() + 1];
                    mget[0] = "MGET";
                    for (int i = 0; i < podFields.size(); i++) {
                        mget[i + 1] = "dilly:metrics:pod:" + podFields.get(i);
                    }
                    out.write(encodeResp(mget));
                    out.flush();
                    Object valsObj = readResp(in);
                    if (valsObj instanceof List<?> vals) {
                        for (int i = 0; i < vals.size(); i++) {
                            Object raw = vals.get(i);
                            if (raw instanceof String json && !json.isBlank()) {
                                try {
                                    Map<String, Object> pod = mapper.readValue(json, new TypeReference<>() {});
                                    String svc = String.valueOf(pod.getOrDefault("service", "unknown"));
                                    podsByService.computeIfAbsent(svc, k -> new ArrayList<>()).add(pod);
                                } catch (Exception ignored) {
                                }
                            }
                        }
                    }
                }
            } catch (Exception e) {
                redisConnected = false;
                redisError = e.getMessage();
            }
        }

        List<Map<String, Object>> services = new ArrayList<>();
        int onlineCount = 0;
        int degradedCount = 0;
        int offlineCount = 0;
        long totalPlayers = 0;
        long totalRooms = 0;
        long totalEvents = 0;

        for (ServiceSpec spec : CATALOG) {
            if ("dilly-admin-auth".equals(spec.id())) {
                Map<String, Object> self = new LinkedHashMap<>();
                self.put("service", spec.id());
                self.put("displayName", spec.displayName());
                self.put("category", spec.category());
                self.put("flagship", false);
                self.put("port", adminPort);
                self.put("status", "ok");
                self.put("source", "self");
                self.put("onlinePlayers", 1);
                self.put("activeRooms", 0);
                self.put("podCount", 1);
                self.put("uptimeSec", (now - startedMs) / 1000L);
                self.put("lastSeenMs", now);
                self.put("redisConnected", redisConnected);
                self.put("postgresConnected", false);
                self.put("detail", Map.of("redisBus", redisConnected ? "connected" : (isRedisConfigured() ? "reconnecting" : "not-configured")));
                self.put("pods", List.of());
                services.add(self);
                onlineCount++;
                continue;
            }

            List<Map<String, Object>> pods = podsByService.getOrDefault(spec.id(), List.of());
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("service", spec.id());
            entry.put("displayName", spec.displayName());
            entry.put("category", spec.category());
            entry.put("flagship", spec.flagship());
            entry.put("port", spec.defaultPort());

            if (!pods.isEmpty()) {
                long players = 0;
                long rooms = 0;
                long events = 0;
                long maxUptime = 0;
                long latestTs = 0;
                boolean anyDegraded = false;
                boolean anyPg = false;
                boolean anyRedis = false;
                Map<String, Object> detail = new LinkedHashMap<>();

                for (Map<String, Object> p : pods) {
                    players += toLong(p.get("onlinePlayers"));
                    rooms += toLong(p.get("activeRooms"));
                    events += toLong(p.get("eventsTotal"));
                    maxUptime = Math.max(maxUptime, toLong(p.get("uptimeSec")));
                    latestTs = Math.max(latestTs, toLong(p.get("ts")));
                    if ("degraded".equalsIgnoreCase(String.valueOf(p.get("status")))) anyDegraded = true;
                    if (Boolean.TRUE.equals(p.get("postgresConnected"))) anyPg = true;
                    if (Boolean.TRUE.equals(p.get("redisConnected"))) anyRedis = true;
                    if (p.get("detail") instanceof Map<?, ?> d) {
                        for (Map.Entry<?, ?> e : d.entrySet()) {
                            detail.put(String.valueOf(e.getKey()), e.getValue());
                        }
                    }
                }
                boolean stale = latestTs > 0 && (now - latestTs) > 15_000L;
                String status = stale ? "stale" : (anyDegraded ? "degraded" : "ok");
                if ("ok".equals(status)) onlineCount++;
                else if ("degraded".equals(status) || "stale".equals(status)) degradedCount++;
                else offlineCount++;

                totalPlayers += players;
                totalRooms += rooms;
                totalEvents += events;

                entry.put("status", status);
                entry.put("source", "redis");
                entry.put("onlinePlayers", players);
                entry.put("activeRooms", rooms);
                entry.put("eventsTotal", events);
                entry.put("podCount", pods.size());
                entry.put("uptimeSec", maxUptime);
                entry.put("lastSeenMs", latestTs);
                entry.put("redisConnected", anyRedis || redisConnected);
                entry.put("postgresConnected", anyPg);
                entry.put("detail", detail);
                entry.put("pods", pods);
            } else {
                // HTTP fallback probe when service is running without Redis configured
                Map<String, Object> probed = probeHttpHealth(spec);
                if (probed != null) {
                    onlineCount++;
                    long players = toLong(probed.getOrDefault("players", probed.getOrDefault("online", 0)));
                    totalPlayers += players;
                    entry.put("status", "ok");
                    entry.put("source", "http-health");
                    entry.put("onlinePlayers", players);
                    entry.put("activeRooms", toLong(probed.getOrDefault("rooms", 0)));
                    entry.put("eventsTotal", 0);
                    entry.put("podCount", 1);
                    entry.put("uptimeSec", 0);
                    entry.put("lastSeenMs", now);
                    entry.put("redisConnected", Boolean.TRUE.equals(probed.get("redis")));
                    entry.put("postgresConnected", Boolean.TRUE.equals(probed.get("postgres")));
                    entry.put("detail", probed);
                    entry.put("pods", List.of());
                } else {
                    offlineCount++;
                    entry.put("status", "offline");
                    entry.put("source", "none");
                    entry.put("onlinePlayers", 0);
                    entry.put("activeRooms", 0);
                    entry.put("eventsTotal", 0);
                    entry.put("podCount", 0);
                    entry.put("uptimeSec", 0);
                    entry.put("lastSeenMs", 0);
                    entry.put("redisConnected", false);
                    entry.put("postgresConnected", false);
                    entry.put("detail", Map.of());
                    entry.put("pods", List.of());
                }
            }
            services.add(entry);
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("servicesTotal", services.size());
        summary.put("servicesOnline", onlineCount);
        summary.put("servicesDegraded", degradedCount);
        summary.put("servicesOffline", offlineCount);
        summary.put("totalPlayers", totalPlayers);
        summary.put("totalRooms", totalRooms);
        summary.put("totalEvents", totalEvents);
        summary.put("eventLogDepth", eventLogDepth);

        Map<String, Object> redisInfo = new LinkedHashMap<>();
        redisInfo.put("configured", isRedisConfigured());
        redisInfo.put("connected", redisConnected);
        redisInfo.put("channels", List.of(CH_TELEMETRY, CH_EVENTS, CH_COMMANDS));
        if (redisError != null) redisInfo.put("error", redisError);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("ts", now);
        out.put("redis", redisInfo);
        out.put("summary", summary);
        out.put("services", services);
        return out;
    }

    public Map<String, Object> getEvents(int limit, String serviceFilter, String severityFilter) {
        int capped = Math.max(1, Math.min(limit, 200));
        List<Map<String, Object>> events = new ArrayList<>();
        boolean redisConnected = false;
        String error = null;

        if (isRedisConfigured()) {
            try (Socket sock = connect(redisUrl, 2500)) {
                OutputStream out = sock.getOutputStream();
                BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
                redisConnected = true;
                out.write(encodeResp(new String[]{"LRANGE", KEY_EVENT_LOG, "0", Integer.toString(capped - 1)}));
                out.flush();
                Object res = readResp(in);
                if (res instanceof List<?> list) {
                    for (Object item : list) {
                        if (item instanceof String json && !json.isBlank()) {
                            try {
                                Map<String, Object> ev = mapper.readValue(json, new TypeReference<>() {});
                                if (serviceFilter != null && !serviceFilter.isBlank() && !"all".equalsIgnoreCase(serviceFilter)) {
                                    if (!serviceFilter.equalsIgnoreCase(String.valueOf(ev.get("service")))) continue;
                                }
                                if (severityFilter != null && !severityFilter.isBlank() && !"all".equalsIgnoreCase(severityFilter)) {
                                    if (!severityFilter.equalsIgnoreCase(String.valueOf(ev.get("severity")))) continue;
                                }
                                events.add(ev);
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
            } catch (Exception e) {
                error = e.getMessage();
            }
        }
        events.sort(Comparator.comparingLong((Map<String, Object> m) -> toLong(m.get("ts"))).reversed());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("redisConnected", redisConnected);
        out.put("count", events.size());
        out.put("events", events);
        if (error != null) out.put("error", error);
        return out;
    }

    public Map<String, Object> dispatchCommand(String target, String action, String message, String operator) {
        if (!isRedisConfigured()) {
            return Map.of("ok", false, "error", "Redis bus is not configured (set REDIS_URL).");
        }
        String cleanTarget = (target == null || target.isBlank()) ? "all" : target.trim();
        String cleanAction = (action == null || action.isBlank()) ? "PING" : action.trim().toUpperCase();
        String cleanMessage = message == null ? "" : message.trim();
        if (cleanMessage.length() > 240) cleanMessage = cleanMessage.substring(0, 240);

        long now = System.currentTimeMillis();
        try (Socket sock = connect(redisUrl, 2500)) {
            OutputStream out = sock.getOutputStream();
            BufferedInputStream in = new BufferedInputStream(sock.getInputStream());

            Map<String, Object> cmd = new LinkedHashMap<>();
            cmd.put("id", "cmd-" + now + "-" + cmdSeq.getAndIncrement());
            cmd.put("ts", now);
            cmd.put("target", cleanTarget);
            cmd.put("action", cleanAction);
            cmd.put("message", cleanMessage);
            cmd.put("from", operator == null ? "owner" : operator);
            String cmdJson = mapper.writeValueAsString(cmd);

            Map<String, Object> ev = new LinkedHashMap<>();
            ev.put("id", "admin-cmd-" + now + "-" + cmdSeq.getAndIncrement());
            ev.put("ts", now);
            ev.put("service", "dilly-admin-auth");
            ev.put("displayName", "Admin Control Plane");
            ev.put("podId", "admin-vault");
            ev.put("kind", "OPS_COMMAND_" + cleanAction);
            ev.put("severity", ("HALT".equals(cleanAction) ? "WARN" : "INFO"));
            ev.put("summary", "Dispatched " + cleanAction + " → " + cleanTarget + (cleanMessage.isEmpty() ? "" : (": \"" + cleanMessage + "\"")));
            ev.put("payload", cmd);
            String evJson = mapper.writeValueAsString(ev);

            out.write(encodeResp(new String[]{"PUBLISH", CH_COMMANDS, cmdJson}));
            out.write(encodeResp(new String[]{"LPUSH", KEY_EVENT_LOG, evJson}));
            out.write(encodeResp(new String[]{"LTRIM", KEY_EVENT_LOG, "0", "199"}));
            out.write(encodeResp(new String[]{"PUBLISH", CH_EVENTS, evJson}));
            out.flush();

            Object deliveredObj = readResp(in);
            readResp(in);
            readResp(in);
            readResp(in);

            long subscribers = deliveredObj instanceof Long l ? l : 0L;
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("ok", true);
            res.put("deliveredSubscribers", subscribers);
            res.put("command", cmd);
            return res;
        } catch (Exception e) {
            return Map.of("ok", false, "error", "Redis publish failed: " + e.getMessage());
        }
    }

    private Map<String, Object> probeHttpHealth(ServiceSpec spec) {
        String baseUrl = healthUrls.get(spec.id());
        if (baseUrl == null || baseUrl.isBlank()) return null;
        try {
            String url = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url + spec.healthPath()))
                .timeout(Duration.ofMillis(700))
                .GET()
                .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                try {
                    return mapper.readValue(resp.body(), new TypeReference<>() {});
                } catch (Exception ignored) {
                    return Map.of("ok", true);
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static Map<String, String> parseHealthUrls(String raw, String exchangeUrl) {
        Map<String, String> map = new LinkedHashMap<>();
        if (exchangeUrl != null && !exchangeUrl.isBlank()) {
            map.put("dilly-exchange", exchangeUrl.trim());
        }
        if (raw != null && !raw.isBlank()) {
            for (String entry : raw.split(",")) {
                int eq = entry.indexOf('=');
                if (eq > 0) {
                    String k = entry.substring(0, eq).trim();
                    String v = entry.substring(eq + 1).trim();
                    if (!k.isEmpty() && !v.isEmpty()) map.put(k, v);
                }
            }
        }
        return map;
    }

    private static long toLong(Object v) {
        if (v instanceof Number n) return n.longValue();
        if (v instanceof String s) {
            try {
                return Long.parseLong(s.trim());
            } catch (Exception ignored) {
            }
        }
        return 0L;
    }

    static String injectPassword(String url, String password) {
        if (url == null || url.isBlank()) return "";
        String trimmed = url.trim();
        if (password != null && !password.isBlank() && !trimmed.contains("@")) {
            if (trimmed.startsWith("redis://")) {
                return "redis://:" + password.trim() + "@" + trimmed.substring("redis://".length());
            }
            return "redis://:" + password.trim() + "@" + trimmed;
        }
        return trimmed;
    }

    static Socket connect(String url, int readTimeoutMs) throws IOException {
        String stripped = url.startsWith("redis://") ? url.substring("redis://".length()) : url;
        int slash = stripped.indexOf('/');
        if (slash >= 0) stripped = stripped.substring(0, slash);
        String password = null;
        String hostPort = stripped;
        int at = stripped.lastIndexOf('@');
        if (at >= 0) {
            String auth = stripped.substring(0, at);
            hostPort = stripped.substring(at + 1);
            int colon = auth.indexOf(':');
            password = colon >= 0 ? auth.substring(colon + 1) : auth;
        }
        String host = hostPort;
        int port = 6379;
        int colon = hostPort.lastIndexOf(':');
        if (colon >= 0) {
            host = hostPort.substring(0, colon);
            port = Integer.parseInt(hostPort.substring(colon + 1));
        }
        Socket sock = new Socket();
        sock.connect(new InetSocketAddress(host, port), 2000);
        if (readTimeoutMs > 0) sock.setSoTimeout(readTimeoutMs);
        if (password != null && !password.isEmpty()) {
            OutputStream out = sock.getOutputStream();
            out.write(encodeResp(new String[]{"AUTH", password}));
            out.flush();
            BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
            Object r = readResp(in);
            if (r instanceof String s && s.startsWith("ERR")) {
                sock.close();
                throw new IOException("Redis AUTH failed: " + s);
            }
        }
        return sock;
    }

    static byte[] encodeResp(String[] parts) {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(128);
        try {
            baos.write(("*" + parts.length + "\r\n").getBytes(StandardCharsets.UTF_8));
            for (String p : parts) {
                byte[] b = (p == null ? "" : p).getBytes(StandardCharsets.UTF_8);
                baos.write(("$" + b.length + "\r\n").getBytes(StandardCharsets.UTF_8));
                baos.write(b);
                baos.write("\r\n".getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException ignored) {
        }
        return baos.toByteArray();
    }

    static Object readResp(InputStream in) throws IOException {
        int prefix = in.read();
        if (prefix < 0) throw new IOException("EOF");
        String line = readLine(in);
        switch (prefix) {
            case '+':
            case '-':
                return line;
            case ':':
                return Long.parseLong(line);
            case '$': {
                int len = Integer.parseInt(line);
                if (len < 0) return null;
                byte[] buf = in.readNBytes(len);
                if (buf.length < len) throw new IOException("Truncated bulk string");
                in.read();
                in.read();
                return new String(buf, StandardCharsets.UTF_8);
            }
            case '*': {
                int count = Integer.parseInt(line);
                if (count < 0) return null;
                List<Object> list = new ArrayList<>(count);
                for (int i = 0; i < count; i++) {
                    list.add(readResp(in));
                }
                return list;
            }
            default:
                return line;
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(64);
        int prev = -1;
        int c;
        while ((c = in.read()) >= 0) {
            if (prev == '\r' && c == '\n') {
                byte[] b = baos.toByteArray();
                return new String(b, 0, b.length - 1, StandardCharsets.UTF_8);
            }
            baos.write(c);
            prev = c;
        }
        throw new IOException("EOF reading RESP line");
    }
}
