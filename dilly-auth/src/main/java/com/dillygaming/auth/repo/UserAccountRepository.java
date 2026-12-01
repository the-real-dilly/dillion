package com.dillygaming.auth.repo;

import com.dillygaming.auth.model.UserAccount;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserAccountRepository extends JpaRepository<UserAccount, String> {
    Optional<UserAccount> findByUsernameLower(String usernameLower);
    boolean existsByUsernameLower(String usernameLower);
}
