package com.stackstudy.material;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Tickets da geração em duas etapas: só o hash do arquivo, páginas e horários (nada do conteúdo).
 * Sem job: os vencidos/usados do usuário são apagados na próxima leitura dele.
 */
@Repository
class MaterialTicketRepository {

  private final JdbcTemplate jdbc;

  MaterialTicketRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  UUID create(UUID userId, UUID usageId, String sha256, int pageCount, Instant expiresAt) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO ai_material_tickets (id, user_id, usage_id, file_sha256, page_count,"
            + " expires_at) VALUES (?, ?, ?, ?, ?, ?)",
        id,
        userId,
        usageId,
        sha256,
        pageCount,
        Timestamp.from(expiresAt));
    return id;
  }

  /**
   * Usa o ticket (uma vez só): precisa ser do usuário, estar no prazo e ser do mesmo arquivo.
   * Devolve a geração cobrada na etapa A e as páginas; vazio = inválido (nada muda).
   */
  Optional<Claimed> claim(UUID id, UUID userId, String sha256, Instant now) {
    List<Claimed> rows =
        jdbc.query(
            "UPDATE ai_material_tickets SET used_at = ? WHERE id = ? AND user_id = ?"
                + " AND used_at IS NULL AND expires_at > ? AND file_sha256 = ?"
                + " RETURNING usage_id, page_count",
            (rs, i) -> new Claimed(rs.getObject("usage_id", UUID.class), rs.getInt("page_count")),
            Timestamp.from(now),
            id,
            userId,
            Timestamp.from(now),
            sha256);
    return rows.stream().findFirst();
  }

  /** Apaga os tickets do usuário vencidos ou usados há mais de um dia. */
  void cleanup(UUID userId, Instant before) {
    jdbc.update(
        "DELETE FROM ai_material_tickets WHERE user_id = ? AND (expires_at < ? OR used_at < ?)",
        userId,
        Timestamp.from(before),
        Timestamp.from(before));
  }

  record Claimed(UUID usageId, int pageCount) {}
}
