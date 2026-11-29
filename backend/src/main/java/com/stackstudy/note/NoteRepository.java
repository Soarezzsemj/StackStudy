package com.stackstudy.note;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Toda busca filtra por {@code userId}: nota de outro usuário parece não existir (404). */
public interface NoteRepository extends JpaRepository<Note, UUID> {

  Optional<Note> findByIdAndUserId(UUID id, UUID userId);

  long countByUserId(UUID userId);
}
