package com.dillygaming.auth.repo;

import com.dillygaming.auth.model.DeviceSession;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeviceSessionRepository extends JpaRepository<DeviceSession, String> {
    Optional<DeviceSession> findByTokenJti(String tokenJti);
    List<DeviceSession> findByUserIdAndRevokedFalseOrderByLastSeenAtDesc(String userId);
    Optional<DeviceSession> findByIdAndUserId(String id, String userId);
}
