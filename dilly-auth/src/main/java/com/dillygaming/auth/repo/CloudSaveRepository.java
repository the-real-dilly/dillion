package com.dillygaming.auth.repo;

import com.dillygaming.auth.model.CloudSave;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CloudSaveRepository extends JpaRepository<CloudSave, String> {
    Optional<CloudSave> findByUserIdAndGameId(String userId, String gameId);
    List<CloudSave> findByUserIdOrderByUpdatedAtDesc(String userId);
}
