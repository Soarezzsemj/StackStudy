package com.stackstudy.quiz;

import com.stackstudy.material.Difficulty;
import com.stackstudy.material.MaterialKind.SourceKind;
import java.sql.Array;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.BatchPreparedStatementSetter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * SQL do banco de questões e das tentativas. Toda leitura filtra pelo dono ({@code user_id} da
 * questão ou da tentativa); itens e alternativas só são lidos a partir de uma tentativa/questão já
 * conferida. Número fixo de consultas por tela (sem N+1).
 */
@Repository
class QuizRepository {

  record QuestionRow(
      UUID id,
      UUID subjectId,
      String statement,
      String explanation,
      String topic,
      Difficulty difficulty,
      SourceKind sourceKind,
      int sourceNumber,
      String materialName,
      Instant reportedAt,
      Instant createdAt) {}

  record OptionRow(UUID id, UUID questionId, int position, String text, boolean correct) {}

  record NewOption(UUID id, int position, String text, boolean correct) {}

  record AttemptRow(UUID id, UUID retryOf, int total, Instant createdAt, Instant finishedAt) {}

  record ItemRow(
      UUID id,
      int position,
      List<UUID> optionOrder,
      String topic,
      UUID chosenOptionId,
      Boolean correct,
      QuestionRow question) {}

  record NewItem(UUID id, UUID questionId, int position, UUID[] optionOrder, String topic) {}

  record AttemptCounts(AttemptRow attempt, int answered, int correct) {}

  record TopicRow(String topic, int answers, int correct) {}

  private final JdbcTemplate jdbc;

  QuizRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  // ---------------------------------------------------------------------------
  // Questões
  // ---------------------------------------------------------------------------

  int countQuestions(UUID userId) {
    Integer n =
        jdbc.queryForObject(
            "SELECT count(*) FROM quiz_questions WHERE user_id = ?", Integer.class, userId);
    return n == null ? 0 : n;
  }

  void insertQuestion(UUID userId, QuestionRow q, List<NewOption> options) {
    jdbc.update(
        "INSERT INTO quiz_questions (id, user_id, subject_id, topic, difficulty, statement,"
            + " explanation, source_kind, source_number, material_name, created_at)"
            + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        q.id(),
        userId,
        q.subjectId(),
        q.topic(),
        q.difficulty().name(),
        q.statement(),
        q.explanation(),
        q.sourceKind().name(),
        q.sourceNumber(),
        q.materialName(),
        Timestamp.from(q.createdAt()));
    jdbc.batchUpdate(
        "INSERT INTO quiz_options (id, question_id, position, text, correct)"
            + " VALUES (?, ?, ?, ?, ?)",
        new BatchPreparedStatementSetter() {
          @Override
          public void setValues(PreparedStatement ps, int i) throws SQLException {
            NewOption o = options.get(i);
            ps.setObject(1, o.id());
            ps.setObject(2, q.id());
            ps.setInt(3, o.position());
            ps.setString(4, o.text());
            ps.setBoolean(5, o.correct());
          }

          @Override
          public int getBatchSize() {
            return options.size();
          }
        });
  }

  /** Questões do usuário com esses ids (as de outro usuário simplesmente não voltam). */
  List<QuestionRow> findQuestions(UUID userId, Collection<UUID> ids) {
    if (ids.isEmpty()) {
      return List.of();
    }
    return jdbc.query(
        con -> {
          PreparedStatement ps =
              con.prepareStatement(
                  "SELECT * FROM quiz_questions WHERE user_id = ? AND id = ANY(?)");
          ps.setObject(1, userId);
          ps.setArray(2, con.createArrayOf("uuid", ids.toArray()));
          return ps;
        },
        (rs, i) -> question(rs, ""));
  }

  /** Alternativas das questões, por questão, na ordem original (posição 0–3). */
  Map<UUID, List<OptionRow>> findOptions(Collection<UUID> questionIds) {
    Map<UUID, List<OptionRow>> out = new LinkedHashMap<>();
    if (questionIds.isEmpty()) {
      return out;
    }
    jdbc.query(
        con -> {
          PreparedStatement ps =
              con.prepareStatement(
                  "SELECT * FROM quiz_options WHERE question_id = ANY(?)"
                      + " ORDER BY question_id, position");
          ps.setArray(1, con.createArrayOf("uuid", questionIds.toArray()));
          return ps;
        },
        rs -> {
          OptionRow o =
              new OptionRow(
                  rs.getObject("id", UUID.class),
                  rs.getObject("question_id", UUID.class),
                  rs.getInt("position"),
                  rs.getString("text"),
                  rs.getBoolean("correct"));
          out.computeIfAbsent(o.questionId(), k -> new ArrayList<>()).add(o);
        });
    return out;
  }

  int markReported(UUID questionId, UUID userId, Instant now) {
    return jdbc.update(
        "UPDATE quiz_questions SET reported_at = coalesce(reported_at, ?)"
            + " WHERE id = ? AND user_id = ?",
        Timestamp.from(now),
        questionId,
        userId);
  }

  // ---------------------------------------------------------------------------
  // Tentativas
  // ---------------------------------------------------------------------------

  void insertAttempt(UUID id, UUID userId, UUID retryOf, List<NewItem> items, Instant now) {
    jdbc.update(
        "INSERT INTO quiz_attempts (id, user_id, retry_of, total, created_at)"
            + " VALUES (?, ?, ?, ?, ?)",
        id,
        userId,
        retryOf,
        items.size(),
        Timestamp.from(now));
    jdbc.batchUpdate(
        "INSERT INTO quiz_attempt_items (id, attempt_id, question_id, position, option_order,"
            + " topic) VALUES (?, ?, ?, ?, ?, ?)",
        new BatchPreparedStatementSetter() {
          @Override
          public void setValues(PreparedStatement ps, int i) throws SQLException {
            NewItem item = items.get(i);
            ps.setObject(1, item.id());
            ps.setObject(2, id);
            ps.setObject(3, item.questionId());
            ps.setInt(4, item.position());
            ps.setArray(5, ps.getConnection().createArrayOf("uuid", item.optionOrder()));
            ps.setString(6, item.topic());
          }

          @Override
          public int getBatchSize() {
            return items.size();
          }
        });
  }

  Optional<AttemptRow> findAttempt(UUID id, UUID userId) {
    return jdbc
        .query(
            "SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?",
            (rs, i) -> attempt(rs),
            id,
            userId)
        .stream()
        .findFirst();
  }

  /** Itens da tentativa (já conferida) com a questão de cada um, na ordem. */
  List<ItemRow> findItems(UUID attemptId) {
    return jdbc.query(
        "SELECT i.id AS item_id, i.position AS item_position, i.option_order, i.topic AS item_topic,"
            + " i.chosen_option_id, i.correct AS item_correct, q.*"
            + " FROM quiz_attempt_items i JOIN quiz_questions q ON q.id = i.question_id"
            + " WHERE i.attempt_id = ? ORDER BY i.position",
        (rs, n) -> {
          List<UUID> order = new ArrayList<>();
          Array array = rs.getArray("option_order");
          for (Object o : (Object[]) array.getArray()) {
            order.add((UUID) o);
          }
          Object correct = rs.getObject("item_correct");
          return new ItemRow(
              rs.getObject("item_id", UUID.class),
              rs.getInt("item_position"),
              order,
              rs.getString("item_topic"),
              rs.getObject("chosen_option_id", UUID.class),
              correct == null ? null : (Boolean) correct,
              question(rs, ""));
        },
        attemptId);
  }

  /** Grava a resposta uma vez só (corrida entre abas: a segunda não muda nada). */
  boolean answer(UUID itemId, UUID attemptId, UUID optionId, boolean correct, Instant now) {
    return jdbc.update(
            "UPDATE quiz_attempt_items SET chosen_option_id = ?, correct = ?, answered_at = ?"
                + " WHERE id = ? AND attempt_id = ? AND chosen_option_id IS NULL",
            optionId,
            correct,
            Timestamp.from(now),
            itemId,
            attemptId)
        == 1;
  }

  /** Marca a tentativa como terminada quando não sobrar questão sem resposta. */
  void finishIfDone(UUID attemptId, Instant now) {
    jdbc.update(
        "UPDATE quiz_attempts SET finished_at = ? WHERE id = ? AND finished_at IS NULL"
            + " AND NOT EXISTS (SELECT 1 FROM quiz_attempt_items"
            + " WHERE attempt_id = ? AND chosen_option_id IS NULL)",
        Timestamp.from(now),
        attemptId,
        attemptId);
  }

  List<AttemptCounts> listAttempts(UUID userId, int limit, int offset) {
    return jdbc.query(
        "SELECT a.*,"
            + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
            + " AND i.chosen_option_id IS NOT NULL) AS answered,"
            + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
            + " AND i.correct) AS correct_count"
            + " FROM quiz_attempts a WHERE a.user_id = ?"
            + " ORDER BY a.created_at DESC, a.id LIMIT ? OFFSET ?",
        (rs, i) ->
            new AttemptCounts(attempt(rs), rs.getInt("answered"), rs.getInt("correct_count")),
        userId,
        limit,
        offset);
  }

  long countAttempts(UUID userId) {
    Long n =
        jdbc.queryForObject(
            "SELECT count(*) FROM quiz_attempts WHERE user_id = ?", Long.class, userId);
    return n == null ? 0 : n;
  }

  /** Acerto por tópico em todas as respostas do usuário (tópico sem diferenciar maiúsculas). */
  List<TopicRow> topicStats(UUID userId) {
    return jdbc.query(
        "SELECT min(i.topic) AS topic, count(*) AS answers,"
            + " count(*) FILTER (WHERE i.correct) AS correct_count"
            + " FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " WHERE a.user_id = ? AND i.chosen_option_id IS NOT NULL"
            + " GROUP BY lower(i.topic) ORDER BY count(*) DESC, min(i.topic)",
        (rs, i) ->
            new TopicRow(rs.getString("topic"), rs.getInt("answers"), rs.getInt("correct_count")),
        userId);
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  private static AttemptRow attempt(ResultSet rs) throws SQLException {
    Timestamp finished = rs.getTimestamp("finished_at");
    return new AttemptRow(
        rs.getObject("id", UUID.class),
        rs.getObject("retry_of", UUID.class),
        rs.getInt("total"),
        rs.getTimestamp("created_at").toInstant(),
        finished == null ? null : finished.toInstant());
  }

  private static QuestionRow question(ResultSet rs, String prefix) throws SQLException {
    Timestamp reported = rs.getTimestamp(prefix + "reported_at");
    return new QuestionRow(
        rs.getObject(prefix + "id", UUID.class),
        rs.getObject(prefix + "subject_id", UUID.class),
        rs.getString(prefix + "statement"),
        rs.getString(prefix + "explanation"),
        rs.getString(prefix + "topic"),
        Difficulty.valueOf(rs.getString(prefix + "difficulty")),
        SourceKind.valueOf(rs.getString(prefix + "source_kind")),
        rs.getInt(prefix + "source_number"),
        rs.getString(prefix + "material_name"),
        reported == null ? null : reported.toInstant(),
        rs.getTimestamp(prefix + "created_at").toInstant());
  }
}
