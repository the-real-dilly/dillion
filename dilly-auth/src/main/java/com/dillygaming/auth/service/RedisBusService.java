package com.dillygaming.auth.service;

import com.dillygaming.auth.repo.CloudSaveRepository;
import com.dillygaming.auth.repo.DeviceSessionRepository;
import com.dillygaming.auth.repo.UserAccountRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Zero-dependency Redis RESP2 telemetry & cross-backend messaging bus for Dilly Auth.
 * Publishes pod heartbeats every 3s, emits live account/save events, and responds to ops commands.
 */
@Service
public class RedisBusService {

    public static final String CH_TELEMETRY = "dilly:bus:telemetry";
    public static final String CH_EVENTS = "dilly:bus:events";
    public static final String CH_COMMANDS = "dilly:bus:commands";
    public static final String KEY_REGISTRY = "dilly:metrics:registry";
    public static final String KEY_EVENT_LOG = "dilly:bus:event_log";

    private final UserAccountRepository userRepo;
    private final CloudSaveRepository saveRepo;
    private final DeviceSessionRepository sessionRepo;
    private final ObjectMapper mapper;
    private final int serverPort;
    private final String redisUrl;
    private final String podId;
    private final long startedMs = System.currentTimeMillis();
    private final AtomicBoolean redisOk = new AtomicBoolean(false);
    private final AtomicBoolean running = new AtomicBoolean(true);
    private final AtomicLong eventsTotal = new AtomicLong(0);
    private final AtomicLong eventSeq = new AtomicLong(1);
    private final BlockingQueue<List<String[]>> writeQueue = new LinkedBlockingQueue<>(512);

    public RedisBusService(
        UserAccountRepository userRepo,
        CloudSaveRepository saveRepo,
        DeviceSessionRepository sessionRepo,
        ObjectMapper mapper,
        @Value("${server.port:8088}") int serverPort,
        @Value("${dilly.auth.redis-url:${REDIS_URL:}}") String configuredRedisUrl,
        @Value("${dilly.auth.redis-password:${REDIS_PASSWORD:}}") String configuredRedisPassword
    ) {
        this.userRepo = userRepo;
        this.saveRepo = saveRepo;
        this.sessionRepo = sessionRepo;
        this.mapper = mapper;
        this.serverPort = serverPort;
        this.redisUrl = injectPassword(configuredRedisUrl, configuredRedisPassword);
        String host = System.getenv("POD_NAME");
        if (host == null || host.isBlank()) host = System.getenv("HOSTNAME");
        if (host == null || host.isBlank()) host = "auth-local";
        this.podId = host;
    }

    @PostConstruct
    public void start() {
        if (redisUrl.isBlank()) return;
        Thread writer = new Thread(this::writerLoop, "dilly-auth-redis-writer");
        writer.setDaemon(true);
        writer.start();

        Thread sub = new Thread(this::subscriberLoop, "dilly-auth-redis-sub");
        sub.setDaemon(true);
        sub.start();

        emit("SERVICE_STARTED", "INFO", "Dilly Auth & Cloud Sync online", Map.of("port", serverPort));
        publishHeartbeat();
    }

    @PreDestroy
    public void stop() {
        running.set(false);
    }

    public boolean isRedisConnected() {
        return redisOk.get();
    }

    @Scheduled(fixedDelay = 3000)
    public void publishHeartbeat() {
        if (redisUrl.isBlank()) return;
        try {
            long now = System.currentTimeMillis();
            long users = userRepo.count();
            long saves = saveRepo.count();
            long sessions = sessionRepo.count();

            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("registeredUsers", users);
            detail.put("cloudSaves", saves);
            detail.put("deviceSessions", sessions);

            Map<String, Object> hb = new LinkedHashMap<>();
            hb.put("service", "dilly-auth");
            hb.put("displayName", "Dilly Auth & Cloud Sync");
            hb.put("flagship", false);
            hb.put("podId", podId);
            hb.put("port", serverPort);
            hb.put("status", "ok");
            hb.put("uptimeSec", (now - startedMs) / 1000L);
            hb.put("ts", now);
            hb.put("onlinePlayers", sessions);
            hb.put("activeRooms", saves);
            hb.put("eventsTotal", eventsTotal.get());
            hb.put("redisConnected", redisOk.get());
            hb.put("postgresConnected", true);
            hb.put("detail", detail);

            String json = mapper.writeValueAsString(hb);
            String podKey = "dilly:metrics:pod:dilly-auth:" + podId;
            String regField = "dilly-auth:" + podId;
            List<String[]> batch = List.of(
                new String[]{"SETEX", podKey, "15", json},
                new String[]{"HSET", KEY_REGISTRY, regField, Long.toString(now)},
                new String[]{"PUBLISH", CH_TELEMETRY, json}
            );
            writeQueue.offer(batch);
        } catch (Exception ignored) {
        }
    }

    public void emit(String kind, String severity, String summary, Map<String, Object> payload) {
        eventsTotal.incrementAndGet();
        if (redisUrl.isBlank()) return;
        try {
            long now = System.currentTimeMillis();
            Map<String, Object> ev = new LinkedHashMap<>();
            ev.put("id", "dilly-auth-" + now + "-" + eventSeq.getAndIncrement());
            ev.put("ts", now);
            ev.put("service", "dilly-auth");
            ev.put("displayName", "Dilly Auth & Cloud Sync");
            ev.put("podId", podId);
            ev.put("kind", kind);
            ev.put("severity", severity);
            ev.put("summary", summary);
            ev.put("payload", payload != null ? payload : Map.of());

            String json = mapper.writeValueAsString(ev);
            List<String[]> batch = List.of(
                new String[]{"LPUSH", KEY_EVENT_LOG, json},
                new String[]{"LTRIM", KEY_EVENT_LOG, "0", "199"},
                new String[]{"PUBLISH", CH_EVENTS, json}
            );
            writeQueue.offer(batch);
        } catch (Exception ignored) {
        }
    }

    private void writerLoop() {
        while (running.get()) {
            try (Socket sock = connect(redisUrl, 3000)) {
                OutputStream out = sock.getOutputStream();
                BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
                redisOk.set(true);
                while (running.get()) {
                    List<String[]> batch = writeQueue.take();
                    for (String[] cmd : batch) {
                        out.write(encodeResp(cmd));
                    }
                    out.flush();
                    for (int i = 0; i < batch.size(); i++) {
                        readResp(in);
                    }
                }
            } catch (Exception e) {
                redisOk.set(false);
                sleepQuiet(2000);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private void subscriberLoop() {
        while (running.get()) {
            try (Socket sock = connect(redisUrl, 0)) {
                OutputStream out = sock.getOutputStream();
                BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
                out.write(encodeResp(new String[]{"SUBSCRIBE", CH_COMMANDS}));
                out.flush();
                redisOk.set(true);
                while (running.get()) {
                    Object resp = readResp(in);
                    if (resp instanceof List<?> items && items.size() >= 3) {
                        String kind = String.valueOf(items.get(0));
                        if ("message".equalsIgnoreCase(kind)) {
                            String raw = String.valueOf(items.get(2));
                            handleCommand(raw);
                        }
                    }
                }
            } catch (Exception e) {
                redisOk.set(false);
                sleepQuiet(2500);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private void handleCommand(String raw) {
        try {
            Map<String, Object> cmd = mapper.readValue(raw, Map.class);
            String target = String.valueOf(cmd.getOrDefault("target", "all"));
            if (!"all".equalsIgnoreCase(target) && !"dilly-auth".equalsIgnoreCase(target)) return;
            String action = String.valueOf(cmd.getOrDefault("action", "")).toUpperCase();
            if ("PING".equals(action)) {
                emit("BUS_PONG", "INFO", "Dilly Auth & Cloud Sync alive (pod " + podId + ")", Map.of("podId", podId));
            }
        } catch (Exception ignored) {
        }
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
        sock.connect(new InetSocketAddress(host, port), 2500);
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

    private static void sleepQuiet(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }
}
