package com.stackstudy.ai;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * SQL da cota. A reserva é um {@code INSERT ... ON CONFLICT DO UPDATE ... WHERE} que só soma se
 * couber no limite: o Postgres trava a linha, então duas requisições no limite nunca passam juntas.
 * Ordem das travas sempre usuário → global (reservar, devolver e limpar), sem deadlock.
 */
@Repository
class AiUsageRepository {

  /** Reserva já devolvida ou presa (para devolver às contagens). */
  record Held(UUID id, int units, LocalDate periodStart, LocalDate globalPeriod) {}

  private final JdbcTemplate jdbc;

  AiUsageRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** Soma {@code units} ao mês do usuário se o total couber em {@code limit}. */
  boolean tryReserveUser(UUID userId, LocalDate period, int units, int limit) {
    if (units > limit) {
      return false;
    }
    return jdbc.update(
            "INSERT INTO ai_usage_monthly (user_id, period_start, units_used, updated_at)"
                + " VALUES (?, ?, ?, now())"
                + " ON CONFLICT (user_id, period_start) DO UPDATE"
                + " SET units_used = ai_usage_monthly.units_used + EXCLUDED.units_used,"
                + " updated_at = now()"
                + " WHERE ai_usage_monthly.units_used + EXCLUDED.units_used <= ?",
            userId,
            Date.valueOf(period),
            units,
            limit)
        == 1;
  }

  /** Mesmo para o teto global do mês (UTC). */
  boolean tryReserveGlobal(LocalDate period, int units, int limit) {
    if (units > limit) {
      return false;
    }
    return jdbc.update(
            "INSERT INTO ai_global_monthly (period_start, units_used, updated_at)"
                + " VALUES (?, ?, now())"
                + " ON CONFLICT (period_start) DO UPDATE"
                + " SET units_used = ai_global_monthly.units_used + EXCLUDED.units_used,"
                + " updated_at = now()"
                + " WHERE ai_global_monthly.units_used + EXCLUDED.units_used <= ?",
            Date.valueOf(period),
            units,
            limit)
        == 1;
  }

  void insertReserved(
      UUID id,
      UUID userId,
      AiKind kind,
      int units,
      String plan,
      String provider,
      String model,
      LocalDate period,
      LocalDate globalPeriod,
      Instant now) {
    jdbc.update(
        "INSERT INTO ai_usage (id, user_id, kind, units, plan, provider, model, status,"
            + " period_start, global_period, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'RESERVED',"
            + " ?, ?, ?)",
        id,
        userId,
        kind.name(),
        units,
        plan,
        provider,
        model,
        Date.valueOf(period),
        Date.valueOf(globalPeriod),
        Timestamp.from(now));
  }

  /** RESERVED → SUCCEEDED. Falso se a reserva já não estava mais em aberto. */
  boolean markSucceeded(UUID id, int tokensIn, int tokensOut, long durationMs, Instant now) {
    return jdbc.update(
            "UPDATE ai_usage SET status = 'SUCCEEDED', tokens_in = ?, tokens_out = ?,"
                + " duration_ms = ?, completed_at = ? WHERE id = ? AND status = 'RESERVED'",
            tokensIn,
            tokensOut,
            (int) Math.min(Integer.MAX_VALUE, durationMs),
            Timestamp.from(now),
            id)
        == 1;
  }

  /** RESERVED → REFUNDED (uma vez só); devolve o que precisa sair das contagens. */
  Held markRefunded(
      UUID id, String errorCode, int tokensIn, int tokensOut, long durationMs, Instant now) {
    List<Held> rows =
        jdbc.query(
            "UPDATE ai_usage SET status = 'REFUNDED', error_code = ?, tokens_in = ?,"
                + " tokens_out = ?, duration_ms = ?, completed_at = ?"
                + " WHERE id = ? AND status = 'RESERVED'"
                + " RETURNING id, units, period_start, global_period",
            (rs, i) -> held(rs),
            errorCode,
            tokensIn,
            tokensOut,
            (int) Math.min(Integer.MAX_VALUE, durationMs),
            Timestamp.from(now),
            id);
    return rows.isEmpty() ? null : rows.get(0);
  }

  /**
   * Geração já confirmada que teve uma segunda etapa (Fase 19): soma os tokens e a duração dela.
   */
  void addFollowUp(UUID id, UUID userId, int tokensIn, int tokensOut, long durationMs) {
    jdbc.update(
        "UPDATE ai_usage SET tokens_in = tokens_in + ?, tokens_out = tokens_out + ?,"
            + " duration_ms = coalesce(duration_ms, 0) + ? WHERE id = ? AND user_id = ?",
        tokensIn,
        tokensOut,
        (int) Math.min(Integer.MAX_VALUE, durationMs),
        id,
        userId);
  }

  /**
   * SUCCEEDED → REFUNDED (segunda etapa falhou, Fase 19), uma vez só; devolve o que precisa sair
   * das contagens.
   */
  Held markSucceededRefunded(
      UUID id, UUID userId, String errorCode, int tokensIn, int tokensOut, long durationMs) {
    List<Held> rows =
        jdbc.query(
            "UPDATE ai_usage SET status = 'REFUNDED', error_code = ?,"
                + " tokens_in = tokens_in + ?, tokens_out = tokens_out + ?,"
                + " duration_ms = coalesce(duration_ms, 0) + ?"
                + " WHERE id = ? AND user_id = ? AND status = 'SUCCEEDED'"
                + " RETURNING id, units, period_start, global_period",
            (rs, i) -> held(rs),
            errorCode,
            tokensIn,
            tokensOut,
            (int) Math.min(Integer.MAX_VALUE, durationMs),
            id,
            userId);
    return rows.isEmpty() ? null : rows.get(0);
  }

  /** Reservas do usuário presas desde antes de {@code before} (servidor caiu): viram REFUNDED. */
  List<Held> refundStale(UUID userId, Instant before, Instant now) {
    return jdbc.query(
        "UPDATE ai_usage SET status = 'REFUNDED', error_code = 'STALE', completed_at = ?"
            + " WHERE user_id = ? AND status = 'RESERVED' AND created_at < ?"
            + " RETURNING id, units, period_start, global_period",
        (rs, i) -> held(rs),
        Timestamp.from(now),
        userId,
        Timestamp.from(before));
  }

  void releaseUser(UUID userId, LocalDate period, int units) {
    jdbc.update(
        "UPDATE ai_usage_monthly SET units_used = GREATEST(units_used - ?, 0), updated_at = now()"
            + " WHERE user_id = ? AND period_start = ?",
        units,
        userId,
        Date.valueOf(period));
  }

  void releaseGlobal(LocalDate period, int units) {
    jdbc.update(
        "UPDATE ai_global_monthly SET units_used = GREATEST(units_used - ?, 0), updated_at = now()"
            + " WHERE period_start = ?",
        units,
        Date.valueOf(period));
  }

  int usedByUser(UUID userId, LocalDate period) {
    Integer used =
        jdbc.query(
            "SELECT units_used FROM ai_usage_monthly WHERE user_id = ? AND period_start = ?",
            rs -> rs.next() ? rs.getInt(1) : 0,
            userId,
            Date.valueOf(period));
    return used == null ? 0 : used;
  }

  int usedGlobal(LocalDate period) {
    Integer used =
        jdbc.query(
            "SELECT units_used FROM ai_global_monthly WHERE period_start = ?",
            rs -> rs.next() ? rs.getInt(1) : 0,
            Date.valueOf(period));
    return used == null ? 0 : used;
  }

  private static Held held(java.sql.ResultSet rs) throws java.sql.SQLException {
    return new Held(
        rs.getObject("id", UUID.class),
        rs.getInt("units"),
        rs.getDate("period_start").toLocalDate(),
        rs.getDate("global_period").toLocalDate());
  }
}
