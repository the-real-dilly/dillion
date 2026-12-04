package com.dillygaming.auth.model;

import com.dillygaming.auth.security.EncryptedEmailConverter;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "dilly_users", indexes = {
    @Index(name = "idx_dilly_users_username_lower", columnList = "usernameLower", unique = true)
})
public class UserAccount {

    @Id
    @Column(length = 36, nullable = false, updatable = false)
    private String id;

    @Column(length = 32, nullable = false)
    private String username;

    @Column(length = 32, nullable = false, unique = true)
    private String usernameLower;

    @Column(length = 48, nullable = false)
    private String displayName;

    /** AES-256-GCM ciphertext when DILLY_DATA_KEY is set (see EncryptedEmailConverter). */
    @Convert(converter = EncryptedEmailConverter.class)
    @Column(length = 512)
    private String email;

    /** Argon2id PHC string (97 chars today); legacy bcrypt hashes are upgraded on sign-in. */
    @Column(length = 255, nullable = false)
    private String passwordHash;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant lastLoginAt;

    public UserAccount() {}

    public UserAccount(String username, String displayName, String email, String passwordHash) {
        this.id = UUID.randomUUID().toString();
        this.username = username;
        this.usernameLower = username.toLowerCase();
        this.displayName = displayName;
        this.email = email;
        this.passwordHash = passwordHash;
        Instant now = Instant.now();
        this.createdAt = now;
        this.lastLoginAt = now;
    }

    public String getId() { return id; }
    public String getUsername() { return username; }
    public String getUsernameLower() { return usernameLower; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getLastLoginAt() { return lastLoginAt; }
    public void setLastLoginAt(Instant lastLoginAt) { this.lastLoginAt = lastLoginAt; }
}
