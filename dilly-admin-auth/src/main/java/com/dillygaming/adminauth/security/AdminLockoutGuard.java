package com.dillygaming.adminauth.security;

import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;

/**
 * Strict brute-force protection for the single-owner admin gate:
 * Locks both per-IP and globally after 5 failed attempts for 15 minutes.
 */
@Component
public class AdminLockoutGuard {

    private static final int MAX_FAILURES = 5;
    private static final long LOCKOUT_SECONDS = 900L; // 15 minutes

    private static class Bucket {
        final AtomicInteger failures = new AtomicInteger(0);
        volatile long lockedUntilEpochSec = 0L;
    }

    private final ConcurrentHashMap<String, Bucket> ipBuckets = new ConcurrentHashMap<>();
    private final Bucket globalBucket = new Bucket();

    public long remainingLockoutSeconds(String ip) {
        long now = Instant.now().getEpochSecond();
        long globalRem = Math.max(0L, globalBucket.lockedUntilEpochSec - now);
        Bucket b = ipBuckets.get(ip);
        long ipRem = b == null ? 0L : Math.max(0L, b.lockedUntilEpochSec - now);
        return Math.max(globalRem, ipRem);
    }

    public boolean recordFailure(String ip) {
        long now = Instant.now().getEpochSecond();
        Bucket b = ipBuckets.computeIfAbsent(ip, k -> new Bucket());
        boolean locked = false;
        if (b.failures.incrementAndGet() >= MAX_FAILURES) {
            b.lockedUntilEpochSec = now + LOCKOUT_SECONDS;
            b.failures.set(0);
            locked = true;
        }
        if (globalBucket.failures.incrementAndGet() >= MAX_FAILURES * 2) {
            globalBucket.lockedUntilEpochSec = now + LOCKOUT_SECONDS;
            globalBucket.failures.set(0);
            locked = true;
        }
        return locked;
    }

    public void recordSuccess(String ip) {
        Bucket b = ipBuckets.get(ip);
        if (b != null) {
            b.failures.set(0);
            b.lockedUntilEpochSec = 0L;
        }
        globalBucket.failures.set(0);
    }
}
