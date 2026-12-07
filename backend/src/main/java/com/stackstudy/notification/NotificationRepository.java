package com.stackstudy.notification;

import com.stackstudy.notification.dto.NotificationDtos.Preferences;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** SQL dos avisos. Toda consulta filtra pelo dono ({@code user_id}). */
@Repository
class NotificationRepository {

  record Row(
      UUID id,
      String type,
      String titleKey,
      String bodyKey,
      String params,
      String link,
      Instant readAt,
      Instant createdAt) {}

  record DueTask(UUID id, String title, Instant dueAt) {}

  private final JdbcTemplate jdbc;

  NotificationRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** Cria o aviso; o mesmo {@code dedupe_key} do mesmo usuário nunca duplica. */
  boolean insert(
      UUID userId,
      NotificationType type,
      String paramsJson,
      String link,
      String dedupeKey,
      Instant now) {
    return jdbc.update(
            """
            INSERT INTO notifications (user_id, type, title_key, body_key, params, link, dedupe_key,
                                       created_at)
            VALUES (?, ?, ?, ?, ?::jsonb, ?, ?, ?)
            ON CONFLICT (user_id, dedupe_key) DO NOTHING
            """,
            userId,
            type.name(),
            type.titleKey(),
            type.bodyKey(),
            paramsJson,
            link,
            dedupeKey,
            Timestamp.from(now))
        > 0;
  }

  /** Retenção sem job: apaga de vez os avisos do próprio usuário com mais de 30 dias. */
  int purgeOlderThan(UUID userId, Instant cutoff) {
    return jdbc.update(
        "DELETE FROM notifications WHERE user_id = ? AND created_at < ?",
        userId,
        Timestamp.from(cutoff));
  }

  List<Row> list(UUID userId, boolean unreadOnly, int limit, int offset) {
    return jdbc.query(
        "SELECT id, type, title_key, body_key, params::text AS params, link, read_at, created_at"
            + " FROM notifications WHERE user_id = ? AND deleted_at IS NULL"
            + (unreadOnly ? " AND read_at IS NULL" : "")
            + " ORDER BY created_at DESC, id LIMIT ? OFFSET ?",
        (rs, i) ->
            new Row(
                rs.getObject("id", UUID.class),
                rs.getString("type"),
                rs.getString("title_key"),
                rs.getString("body_key"),
                rs.getString("params"),
                rs.getString("link"),
                instant(rs.getTimestamp("read_at")),
                instant(rs.getTimestamp("created_at"))),
        userId,
        limit,
        offset);
  }

  long unreadCount(UUID userId) {
    Long n =
        jdbc.queryForObject(
            "SELECT count(*) FROM notifications"
                + " WHERE user_id = ? AND deleted_at IS NULL AND read_at IS NULL",
            Long.class,
            userId);
    return n == null ? 0 : n;
  }

  int markRead(UUID userId, UUID id, Instant now) {
    return jdbc.update(
        "UPDATE notifications SET read_at = COALESCE(read_at, ?)"
            + " WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
        Timestamp.from(now),
        id,
        userId);
  }

  int markAllRead(UUID userId, Instant now) {
    return jdbc.update(
        "UPDATE notifications SET read_at = ?"
            + " WHERE user_id = ? AND deleted_at IS NULL AND read_at IS NULL",
        Timestamp.from(now),
        userId);
  }

  int clearAll(UUID userId, Instant now) {
    return jdbc.update(
        "UPDATE notifications SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL",
        Timestamp.from(now),
        userId);
  }

  /** Restaura as limpas depois de {@code since} (a janela do "Desfazer"). */
  int undoClear(UUID userId, Instant since) {
    return jdbc.update(
        "UPDATE notifications SET deleted_at = NULL WHERE user_id = ? AND deleted_at >= ?",
        userId,
        Timestamp.from(since));
  }

  List<DueTask> dueBetween(UUID userId, Instant from, Instant to, int limit) {
    return jdbc.query(
        "SELECT id, title, due_date FROM tasks WHERE user_id = ? AND status <> 'DONE'"
            + " AND due_date > ? AND due_date <= ? ORDER BY due_date LIMIT ?",
        (rs, i) ->
            new DueTask(
                rs.getObject("id", UUID.class),
                rs.getString("title"),
                rs.getTimestamp("due_date").toInstant()),
        userId,
        Timestamp.from(from),
        Timestamp.from(to),
        limit);
  }

  Optional<String> deckName(UUID userId, UUID deckId) {
    return jdbc
        .query(
            "SELECT name FROM decks WHERE id = ? AND user_id = ?",
            (rs, i) -> rs.getString(1),
            deckId,
            userId)
        .stream()
        .findFirst();
  }

  /** Título do questionário (vazio = sem título) ou nada se não for do usuário. */
  Optional<String> quizTitle(UUID userId, UUID quizId) {
    return jdbc
        .query(
            "SELECT COALESCE(title, '') FROM quizzes WHERE id = ? AND user_id = ?",
            (rs, i) -> rs.getString(1),
            quizId,
            userId)
        .stream()
        .findFirst();
  }

  Optional<String> timeZone(UUID userId) {
    return jdbc
        .query("SELECT time_zone FROM users WHERE id = ?", (rs, i) -> rs.getString(1), userId)
        .stream()
        .filter(z -> z != null && !z.isBlank())
        .findFirst();
  }

  Preferences preferences(UUID userId) {
    return jdbc
        .query(
            "SELECT cards_ready, quiz_ready, due_soon, goal_reached"
                + " FROM notification_preferences WHERE user_id = ?",
            (rs, i) ->
                new Preferences(
                    rs.getBoolean(1), rs.getBoolean(2), rs.getBoolean(3), rs.getBoolean(4)),
            userId)
        .stream()
        .findFirst()
        .orElse(new Preferences(true, true, true, true));
  }

  void savePreferences(UUID userId, Preferences p) {
    jdbc.update(
        """
        INSERT INTO notification_preferences (user_id, cards_ready, quiz_ready, due_soon,
                                              goal_reached)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET cards_ready = EXCLUDED.cards_ready,
          quiz_ready = EXCLUDED.quiz_ready, due_soon = EXCLUDED.due_soon,
          goal_reached = EXCLUDED.goal_reached
        """,
        userId,
        p.cardsReady(),
        p.quizReady(),
        p.dueSoon(),
        p.goalReached());
  }

  private static Instant instant(Timestamp t) {
    return t == null ? null : t.toInstant();
  }
}
