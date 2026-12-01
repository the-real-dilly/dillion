package com.dillygaming.auth.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "dilly_cloud_saves", uniqueConstraints = {
    @UniqueConstraint(name = "uk_cloud_save_user_game", columnNames = {"userId", "gameId"})
})
public class CloudSave {

    @Id
    @Column(length = 36, nullable = false, updatable = false)
    private String id;

    @Column(length = 36, nullable = false)
    private String userId;

    @Column(length = 40, nullable = false)
    private String gameId;

    @Column(nullable = false)
    private long revision;

    @Lob
    @Column(nullable = false, columnDefinition = "TEXT")
    private String payloadJson;

    @Column(length = 512)
    private String summaryJson;

    @Column(length = 80)
    private String updatedByDevice;

    @Column(nullable = false)
    private Instant updatedAt;

    public CloudSave() {}

    public CloudSave(String userId, String gameId, String payloadJson, String summaryJson, String device) {
        this.id = UUID.randomUUID().toString();
        this.userId = userId;
        this.gameId = gameId;
        this.revision = 1L;
        this.payloadJson = payloadJson;
        this.summaryJson = summaryJson;
        this.updatedByDevice = device;
        this.updatedAt = Instant.now();
    }

    public String getId() { return id; }
    public String getUserId() { return userId; }
    public String getGameId() { return gameId; }
    public long getRevision() { return revision; }
    public void setRevision(long revision) { this.revision = revision; }
    public String getPayloadJson() { return payloadJson; }
    public void setPayloadJson(String payloadJson) { this.payloadJson = payloadJson; }
    public String getSummaryJson() { return summaryJson; }
    public void setSummaryJson(String summaryJson) { this.summaryJson = summaryJson; }
    public String getUpdatedByDevice() { return updatedByDevice; }
    public void setUpdatedByDevice(String updatedByDevice) { this.updatedByDevice = updatedByDevice; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
