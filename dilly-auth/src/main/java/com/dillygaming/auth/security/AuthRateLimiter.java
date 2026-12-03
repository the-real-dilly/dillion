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

    /** Wrong passwords allowed per account in FAIL_WINDOW_SECONDS before that account is locked out. */
    private static final int MAX_FAILURES = 8;
    private static final long FAIL_WINDOW_SECONDS = 600;

    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Deque<Long>> failures = new ConcurrentHashMap<>();

    /** True when this account already has too many wrong passwords in the last 10 minutes. */
    public boolean accountLocked(String usernameLower) {
        Deque<Long> q = failures.get(usernameLower);
        if (q == null) return false;
        long now = Instant.now().getEpochSecond();
        synchronized (q) {
            while (!q.isEmpty() && now - q.peekFirst() >= FAIL_WINDOW_SECONDS) q.pollFirst();
            return q.size() >= MAX_FAILURES;
        }
    }

    public void recordFailure(String usernameLower) {
        if (failures.size() > 50_000) failures.clear();
        Deque<Long> q = failures.computeIfAbsent(usernameLower, k -> new ArrayDeque<>());
        synchronized (q) {
            q.addLast(Instant.now().getEpochSecond());
        }
    }

    public void clearFailures(String usernameLower) {
        failures.remove(usernameLower);
    }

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
