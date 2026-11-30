package com.stackstudy.auth.legal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Histórico dos aceites dos Termos e da Política (Fase 23). Sempre pelo dono ({@code user_id}). */
@Repository
public class LegalAcceptanceRepository {

  /** De onde veio o aceite. */
  public enum Source {
    SIGNUP,
    GOOGLE_SIGNUP,
    REACCEPT
  }

  public record Acceptance(
      String termsVersion, String privacyVersion, Source source, Instant acceptedAt) {}

  private final JdbcTemplate jdbc;

  public LegalAcceptanceRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public void record(
      UUID userId,
      String termsVersion,
      String privacyVersion,
      Integer ageMin,
      Source source,
      Instant at) {
    jdbc.update(
        "INSERT INTO legal_acceptances (user_id, terms_version, privacy_version,"
            + " age_confirmed_min, source, accepted_at) VALUES (?, ?, ?, ?, ?, ?)",
        userId,
        termsVersion,
        privacyVersion,
        ageMin,
        source.name(),
        Timestamp.from(at));
  }

  public List<Acceptance> history(UUID userId) {
    return jdbc.query(
        "SELECT terms_version, privacy_version, source, accepted_at FROM legal_acceptances"
            + " WHERE user_id = ? ORDER BY accepted_at DESC, id",
        (rs, i) ->
            new Acceptance(
                rs.getString("terms_version"),
                rs.getString("privacy_version"),
                Source.valueOf(rs.getString("source")),
                rs.getTimestamp("accepted_at").toInstant()),
        userId);
  }
}
