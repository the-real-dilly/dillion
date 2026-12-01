package com.dillygaming.auth.security;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Lightweight per-IP sliding-window rate limiter to protect register & login endpoints.
 */
@Component
public class AuthRateLimiter {

    private static final int MAX_ATTEMPTS = 25;
    private static final long WINDOW_SECONDS = 60;

    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

    public boolean allow(String key) {
        long now = Instant.now().getEpochSecond();
        Deque<Long> q = buckets.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            while (!q.isEmpty() && now - q.peekFirst() >= WINDOW_SECONDS) {
                q.pollFirst();
            }
            if (q.size() >= MAX_ATTEMPTS) {
                return false;
            }
            q.addLast(now);
            return true;
        }
    }
}
