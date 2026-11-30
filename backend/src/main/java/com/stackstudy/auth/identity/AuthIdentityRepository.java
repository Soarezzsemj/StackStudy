package com.stackstudy.auth.identity;

import com.stackstudy.auth.identity.AuthIdentity.Provider;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Identidades vinculadas. Leitura pelo dono ({@code userId}) ou pelo par (provedor, sub). */
public interface AuthIdentityRepository extends JpaRepository<AuthIdentity, UUID> {

  Optional<AuthIdentity> findByProviderAndSubject(Provider provider, String subject);

  Optional<AuthIdentity> findByIdAndUserId(UUID id, UUID userId);

  List<AuthIdentity> findAllByUserIdOrderByCreatedAt(UUID userId);

  boolean existsByUserIdAndProvider(UUID userId, Provider provider);

  long countByUserId(UUID userId);
}
