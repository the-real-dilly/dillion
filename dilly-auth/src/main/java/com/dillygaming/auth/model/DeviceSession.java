package com.dillygaming.auth.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "dilly_device_sessions", indexes = {
    @Index(name = "idx_device_sessions_user", columnList = "userId"),
    @Index(name = "idx_device_sessions_jti", columnList = "tokenJti", unique = true)
})
public class DeviceSession {

    @Id
    @Column(length = 36, nullable = false, updatable = false)
    private String id;

    @Column(length = 36, nullable = false)
    private String userId;

    @Column(length = 36, nullable = false, unique = true)
    private String tokenJti;

    @Column(length = 80, nullable = false)
    private String deviceName;

    @Column(nullable = false)
    private boolean revoked;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant lastSeenAt;

    @Column(nullable = false)
    private Instant expiresAt;

    public DeviceSession() {}

    public DeviceSession(String userId, String tokenJti, String deviceName, Instant expiresAt) {
        this.id = UUID.randomUUID().toString();
        this.userId = userId;
        this.tokenJti = tokenJti;
        this.deviceName = deviceName;
        this.revoked = false;
        Instant now = Instant.now();
        this.createdAt = now;
        this.lastSeenAt = now;
        this.expiresAt = expiresAt;
    }

    public String getId() { return id; }
    public String getUserId() { return userId; }
    public String getTokenJti() { return tokenJti; }
    public String getDeviceName() { return deviceName; }
    public boolean isRevoked() { return revoked; }
    public void setRevoked(boolean revoked) { this.revoked = revoked; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getLastSeenAt() { return lastSeenAt; }
    public void setLastSeenAt(Instant lastSeenAt) { this.lastSeenAt = lastSeenAt; }
    public Instant getExpiresAt() { return expiresAt; }
}
