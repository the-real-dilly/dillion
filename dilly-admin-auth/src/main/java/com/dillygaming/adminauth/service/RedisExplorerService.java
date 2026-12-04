package com.dillygaming.adminauth.service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Browse and edit the Redis cache: SCAN with a pattern, read any key by type, and change
 * strings, hash fields, TTLs or delete keys. Uses SCAN (never KEYS) so large keyspaces stay safe.
 */
@Service
public class RedisExplorerService {

    private static final int MAX_ITEMS = 500;
    private final RedisClient redis;

    public RedisExplorerService(RedisClient redis) {
        this.redis = redis;
    }

    public boolean isConfigured() {
        return redis.isConfigured();
    }

    /** One SCAN step: keys plus their type and TTL. Pass the returned cursor back for more ("0" = done). */
    public Map<String, Object> scan(String pattern, String cursor, int count) throws IOException {
        String p = pattern == null || pattern.isBlank() ? "*" : pattern.trim();
        String cur = cursor == null || cursor.isBlank() ? "0" : cursor.trim();
        int n = Math.max(10, Math.min(count, 1000));
        List<String> keys = new ArrayList<>();
        // Keep scanning until we have something to show or the cursor wraps (sparse matches).
        for (int guard = 0; guard < 20; guard++) {
            List<?> reply = (List<?>) redis.cmd("SCAN", cur, "MATCH", p, "COUNT", String.valueOf(n));
            cur = String.valueOf(reply.get(0));
            for (Object k : (List<?>) reply.get(1)) keys.add(String.valueOf(k));
            if (keys.size() >= 50 || "0".equals(cur)) break;
        }
        List<Map<String, Object>> items = new ArrayList<>();
        if (!keys.isEmpty()) {
            List<String[]> cmds = new ArrayList<>();
            for (String k : keys) {
                cmds.add(new String[]{"TYPE", k});
                cmds.add(new String[]{"PTTL", k});
            }
            List<Object> r = redis.pipeline(cmds);
            for (int i = 0; i < keys.size(); i++) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("key", keys.get(i));
                m.put("type", String.valueOf(r.get(2 * i)));
                m.put("ttlMs", r.get(2 * i + 1));
                items.add(m);
            }
            items.sort((a, b) -> String.valueOf(a.get("key")).compareTo(String.valueOf(b.get("key"))));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("cursor", cur);
        out.put("keys", items);
        Object size = redis.cmd("DBSIZE");
        out.put("dbSize", size);
        return out;
    }

    /** Reads a key whatever its type (lists, sets and sorted sets capped at 500 items). */
    public Map<String, Object> get(String key) throws IOException {
        requireKey(key);
        String type = String.valueOf(redis.cmd("TYPE", key));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("key", key);
        out.put("type", type);
        out.put("ttlMs", redis.cmd("PTTL", key));
        String last = String.valueOf(MAX_ITEMS - 1);
        switch (type) {
            case "none" -> throw new IllegalArgumentException("Key not found: " + key);
            case "string" -> out.put("value", redis.cmd("GET", key));
            case "hash" -> {
                List<?> flat = (List<?>) redis.cmd("HGETALL", key);
                Map<String, Object> h = new LinkedHashMap<>();
                for (int i = 0; i + 1 < flat.size(); i += 2) h.put(String.valueOf(flat.get(i)), flat.get(i + 1));
                out.put("value", h);
                out.put("length", h.size());
            }
            case "list" -> {
                out.put("value", redis.cmd("LRANGE", key, "0", last));
                out.put("length", redis.cmd("LLEN", key));
            }
            case "set" -> {
                List<?> reply = (List<?>) redis.cmd("SSCAN", key, "0", "COUNT", String.valueOf(MAX_ITEMS));
                out.put("value", reply.get(1));
                out.put("length", redis.cmd("SCARD", key));
            }
            case "zset" -> {
                List<?> flat = (List<?>) redis.cmd("ZRANGE", key, "0", last, "WITHSCORES");
                List<Map<String, Object>> z = new ArrayList<>();
                for (int i = 0; i + 1 < flat.size(); i += 2) z.add(Map.of("member", flat.get(i), "score", flat.get(i + 1)));
                out.put("value", z);
                out.put("length", redis.cmd("ZCARD", key));
            }
            case "stream" -> {
                out.put("value", redis.cmd("XREVRANGE", key, "+", "-", "COUNT", "100"));
                out.put("length", redis.cmd("XLEN", key));
            }
            default -> out.put("value", null);
        }
        return out;
    }

    /** Sets a string value (keeping its TTL), or one hash field when {@code field} is given. */
    public Map<String, Object> set(String key, String field, String value) throws IOException {
        requireKey(key);
        if (value == null) throw new IllegalArgumentException("Missing value.");
        Map<String, Object> before = snapshot(key, field);
        if (field != null && !field.isBlank()) {
            redis.cmd("HSET", key, field, value);
        } else {
            String type = String.valueOf(redis.cmd("TYPE", key));
            if (!"string".equals(type) && !"none".equals(type)) {
                throw new IllegalArgumentException("Key is a " + type + "; only strings and hash fields can be edited here.");
            }
            redis.cmd("SET", key, value, "KEEPTTL");
        }
        return Map.of("ok", true, "before", before, "after", snapshot(key, field));
    }

    /** Sets a TTL in seconds; 0 or less removes it (PERSIST). */
    public Map<String, Object> expire(String key, long seconds) throws IOException {
        requireKey(key);
        Object before = redis.cmd("PTTL", key);
        if (seconds > 0) redis.cmd("EXPIRE", key, String.valueOf(seconds));
        else redis.cmd("PERSIST", key);
        return Map.of("ok", true, "before", Map.of("ttlMs", before), "after", Map.of("ttlMs", redis.cmd("PTTL", key)));
    }

    public Map<String, Object> delete(String key, String field) throws IOException {
        requireKey(key);
        Map<String, Object> before = snapshot(key, field);
        Object n = field != null && !field.isBlank() ? redis.cmd("HDEL", key, field) : redis.cmd("UNLINK", key);
        return Map.of("ok", true, "removed", n, "before", before);
    }

    private Map<String, Object> snapshot(String key, String field) throws IOException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        if (field != null && !field.isBlank()) {
            m.put("field", field);
            m.put("value", redis.cmd("HGET", key, field));
            return m;
        }
        String type = String.valueOf(redis.cmd("TYPE", key));
        m.put("type", type);
        if ("string".equals(type)) {
            Object v = redis.cmd("GET", key);
            String s = v == null ? null : String.valueOf(v);
            m.put("value", s != null && s.length() > 2000 ? s.substring(0, 2000) + "…" : s);
        }
        return m;
    }

    private static void requireKey(String key) {
        if (key == null || key.isEmpty()) throw new IllegalArgumentException("Missing key.");
    }
}
