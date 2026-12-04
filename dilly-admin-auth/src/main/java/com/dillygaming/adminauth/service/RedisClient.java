package com.dillygaming.adminauth.service;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Minimal Redis command runner for the data explorer and activity collector. Reuses the
 * RESP helpers in {@link RedisOpsService}; one short-lived connection per call (owner console,
 * low traffic), plus {@link #subscribe} for a long-lived Pub/Sub connection.
 */
@Component
public class RedisClient {

    private final String url;

    public RedisClient(
        @Value("${dilly.admin.redis-url:${REDIS_URL:}}") String configuredUrl,
        @Value("${dilly.admin.redis-password:${REDIS_PASSWORD:}}") String password
    ) {
        this.url = RedisOpsService.injectPassword(configuredUrl, password);
    }

    public boolean isConfigured() {
        return !url.isBlank();
    }

    /** Runs one command. Redis errors come back as {@link IOException} with the server's message. */
    public Object cmd(String... parts) throws IOException {
        if (!isConfigured()) throw new IOException("Redis not configured (set REDIS_URL).");
        try (Socket s = RedisOpsService.connect(url, 4000)) {
            OutputStream out = s.getOutputStream();
            out.write(RedisOpsService.encodeResp(parts));
            out.flush();
            return checked(read(new BufferedInputStream(s.getInputStream())));
        }
    }

    /** Runs several commands on one connection (pipelined); returns one reply per command. */
    public List<Object> pipeline(List<String[]> commands) throws IOException {
        if (!isConfigured()) throw new IOException("Redis not configured (set REDIS_URL).");
        try (Socket s = RedisOpsService.connect(url, 4000)) {
            OutputStream out = s.getOutputStream();
            for (String[] c : commands) out.write(RedisOpsService.encodeResp(c));
            out.flush();
            InputStream in = new BufferedInputStream(s.getInputStream());
            List<Object> replies = new java.util.ArrayList<>(commands.size());
            for (int i = 0; i < commands.size(); i++) {
                Object r = read(in);
                replies.add(r instanceof RedisError e ? null : r);
            }
            return replies;
        }
    }

    /** Opens a subscriber connection (no read timeout). The caller reads messages with {@link #read}. */
    public Socket subscribe(String channel) throws IOException {
        Socket s = RedisOpsService.connect(url, 0);
        s.getOutputStream().write(RedisOpsService.encodeResp(new String[]{"SUBSCRIBE", channel}));
        s.getOutputStream().flush();
        return s;
    }

    /** A Redis error reply ("-ERR ..."), kept apart from ordinary string values. */
    public record RedisError(String message) {}

    /** RESP2 reader that returns error replies as {@link RedisError}. */
    public static Object read(InputStream in) throws IOException {
        int prefix = in.read();
        if (prefix < 0) throw new IOException("EOF from Redis");
        String line = readLine(in);
        switch (prefix) {
            case '+': return line;
            case '-': return new RedisError(line);
            case ':': return Long.parseLong(line);
            case '$': {
                int len = Integer.parseInt(line);
                if (len < 0) return null;
                byte[] buf = in.readNBytes(len);
                if (buf.length < len) throw new IOException("Truncated bulk string");
                in.read();
                in.read();
                return new String(buf, java.nio.charset.StandardCharsets.UTF_8);
            }
            case '*': {
                int count = Integer.parseInt(line);
                if (count < 0) return null;
                List<Object> list = new java.util.ArrayList<>(count);
                for (int i = 0; i < count; i++) list.add(read(in));
                return list;
            }
            default: return line;
        }
    }

    private static final int CR = 13, LF = 10;

    private static String readLine(InputStream in) throws IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(64);
        int prev = -1, c;
        while ((c = in.read()) >= 0) {
            if (prev == CR && c == LF) {
                byte[] a = b.toByteArray();
                return new String(a, 0, a.length - 1, java.nio.charset.StandardCharsets.UTF_8);
            }
            b.write(c);
            prev = c;
        }
        throw new IOException("EOF from Redis");
    }

    private static Object checked(Object reply) throws IOException {
        if (reply instanceof RedisError e) throw new IOException(e.message());
        return reply;
    }
}
