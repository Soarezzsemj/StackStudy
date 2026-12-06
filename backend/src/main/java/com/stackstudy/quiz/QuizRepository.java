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
      Integer sourceNumber,
      String materialName,
      Instant reportedAt,
      Instant createdAt,
      UUID quizId) {}

  record OptionRow(UUID id, UUID questionId, int position, String text, boolean correct) {}

  record NewOption(UUID id, int position, String text, boolean correct) {}

  record AttemptRow(
      UUID id,
      UUID retryOf,
      int total,
      Instant createdAt,
      Instant finishedAt,
      UUID quizId,
      int elapsedSeconds) {}

  record ItemRow(
      UUID id,
      int position,
      List<UUID> optionOrder,
      String topic,
      UUID chosenOptionId,
      Boolean correct,
      QuestionRow question,
      boolean flagged) {}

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

  void insertQuestion(UUID userId, QuestionRow q, List<NewOption> options, int position) {
    jdbc.update(
        "INSERT INTO quiz_questions (id, user_id, subject_id, topic, difficulty, statement,"
            + " explanation, source_kind, source_number, material_name, created_at, quiz_id, position)"
            + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        q.id(),
        userId,
        q.subjectId(),
        q.topic(),
        q.difficulty().name(),
        q.statement(),
        q.explanation(),
        q.sourceKind() == null ? null : q.sourceKind().name(),
        q.sourceNumber(),
        q.materialName(),
        Timestamp.from(q.createdAt()),
        q.quizId(),
        position);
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

  void insertAttempt(
      UUID id, UUID userId, UUID quizId, UUID retryOf, List<NewItem> items, Instant now) {
    jdbc.update(
        "INSERT INTO quiz_attempts (id, user_id, quiz_id, retry_of, total, created_at)"
            + " VALUES (?, ?, ?, ?, ?, ?)",
        id,
        userId,
        quizId,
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
            + " i.chosen_option_id, i.correct AS item_correct, i.flagged AS item_flagged, q.*"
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
              question(rs, ""),
              rs.getBoolean("item_flagged"));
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

  /** Termina a tentativa mesmo com questões em branco (idempotente). */
  void finish(UUID attemptId, Instant now) {
    jdbc.update(
        "UPDATE quiz_attempts SET finished_at = ? WHERE id = ? AND finished_at IS NULL",
        Timestamp.from(now),
        attemptId);
  }

  /** Guarda o maior tempo já informado (a tela soma entre retomadas). */
  void touchElapsed(UUID attemptId, int seconds) {
    jdbc.update(
        "UPDATE quiz_attempts SET elapsed_seconds = GREATEST(elapsed_seconds, ?) WHERE id = ?",
        seconds,
        attemptId);
  }

  boolean setFlag(UUID itemId, UUID attemptId, boolean flagged) {
    return jdbc.update(
            "UPDATE quiz_attempt_items SET flagged = ? WHERE id = ? AND attempt_id = ?",
            flagged,
            itemId,
            attemptId)
        == 1;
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
            + " WHERE a.user_id = ? AND i.chosen_option_id IS NOT NULL AND i.topic <> ''"
            + " GROUP BY lower(i.topic) ORDER BY count(*) DESC, min(i.topic)",
        (rs, i) ->
            new TopicRow(rs.getString("topic"), rs.getInt("answers"), rs.getInt("correct_count")),
        userId);
  }

  // ---------------------------------------------------------------------------
  // Tópicos fracos e tópicos por matéria (Fase 20)
  // ---------------------------------------------------------------------------

  record WeakRow(
      UUID subjectId,
      String subjectName,
      String subjectColor,
      String topic,
      int answers,
      int correct,
      int questionCount) {}

  record CardsOfTag(String tag, UUID deckId, int total) {}

  record SubjectTopicRow(String topic, int answers, int correct) {}

  /**
   * Os {@code limit} tópicos (por matéria) com menor acerto, só com pelo menos {@code minAnswers}
   * respostas e algum erro. Empate: mais respostas primeiro, depois o nome.
   */
  List<WeakRow> weakTopics(UUID userId, int minAnswers, int limit) {
    return jdbc.query(
        "WITH t AS ("
            + " SELECT q.subject_id, lower(i.topic) AS k, min(i.topic) AS topic,"
            + " count(*) AS answers, count(*) FILTER (WHERE i.correct) AS correct_count"
            + " FROM quiz_attempt_items i"
            + " JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " JOIN quiz_questions q ON q.id = i.question_id AND q.user_id = a.user_id"
            + " WHERE a.user_id = ? AND i.chosen_option_id IS NOT NULL AND i.topic <> ''"
            + " GROUP BY q.subject_id, lower(i.topic)"
            + " HAVING count(*) >= ? AND count(*) FILTER (WHERE i.correct) < count(*))"
            + " SELECT t.*, s.name AS subject_name, s.color AS subject_color,"
            + " (SELECT count(*) FROM quiz_questions q2 WHERE q2.user_id = ?"
            + " AND lower(q2.topic) = t.k AND q2.subject_id IS NOT DISTINCT FROM t.subject_id)"
            + " AS question_count"
            + " FROM t LEFT JOIN subjects s ON s.id = t.subject_id"
            + " ORDER BY t.correct_count::numeric / t.answers, t.answers DESC, t.topic"
            + " LIMIT ?",
        (rs, i) ->
            new WeakRow(
                rs.getObject("subject_id", UUID.class),
                rs.getString("subject_name"),
                rs.getString("subject_color"),
                rs.getString("topic"),
                rs.getInt("answers"),
                rs.getInt("correct_count"),
                rs.getInt("question_count")),
        userId,
        minAnswers,
        userId,
        limit);
  }

  /** Já respondeu alguma questão? (estado vazio do cartão). */
  boolean hasAnswers(UUID userId) {
    Boolean any =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM quiz_attempt_items i"
                + " JOIN quiz_attempts a ON a.id = i.attempt_id"
                + " WHERE a.user_id = ? AND i.chosen_option_id IS NOT NULL)",
            Boolean.class,
            userId);
    return Boolean.TRUE.equals(any);
  }

  /** Cartas do usuário com cada tag e o deck com mais delas (para "Estudar este tópico"). */
  List<CardsOfTag> cardsOfTags(UUID userId, Collection<String> tags) {
    if (tags.isEmpty()) {
      return List.of();
    }
    Map<String, CardsOfTag> best = new LinkedHashMap<>();
    jdbc.query(
        con -> {
          PreparedStatement ps =
              con.prepareStatement(
                  "SELECT tag, deck_id, n, sum(n) OVER (PARTITION BY tag) AS total FROM ("
                      + " SELECT lower(t) AS tag, c.deck_id, count(*) AS n"
                      + " FROM cards c CROSS JOIN LATERAL unnest(c.tags) AS t"
                      + " WHERE c.user_id = ? AND lower(t) = ANY(?)"
                      + " GROUP BY lower(t), c.deck_id) x"
                      + " ORDER BY tag, n DESC, deck_id");
          ps.setObject(1, userId);
          ps.setArray(2, con.createArrayOf("text", tags.toArray()));
          return ps;
        },
        rs -> {
          String tag = rs.getString("tag");
          best.putIfAbsent(
              tag, new CardsOfTag(tag, rs.getObject("deck_id", UUID.class), rs.getInt("total")));
        });
    return List.copyOf(best.values());
  }

  /**
   * Questões do usuário de um tópico (sem diferenciar maiúsculas) e da matéria ({@code null} = sem
   * matéria): primeiro as que já errou, depois as nunca respondidas, depois as outras.
   */
  List<QuestionRow> questionsOfTopic(UUID userId, UUID subjectId, String topic, int limit) {
    return jdbc.query(
        "SELECT q.* FROM quiz_questions q"
            + " LEFT JOIN LATERAL (SELECT bool_or(NOT i.correct) AS wrong, count(i.id) AS answered"
            + " FROM quiz_attempt_items i WHERE i.question_id = q.id"
            + " AND i.chosen_option_id IS NOT NULL) h ON true"
            + " WHERE q.user_id = ? AND lower(q.topic) = lower(?)"
            + " AND q.subject_id IS NOT DISTINCT FROM ?"
            + " ORDER BY coalesce(h.wrong, false) DESC, h.answered, q.created_at DESC, q.id"
            + " LIMIT ?",
        (rs, i) -> question(rs, ""),
        userId,
        topic,
        subjectId,
        limit);
  }

  /** Tópicos das questões de uma matéria com o acerto (sugestões do plano de estudo). */
  List<SubjectTopicRow> topicsOfSubject(UUID userId, UUID subjectId, int limit) {
    return jdbc.query(
        "SELECT min(q.topic) AS topic,"
            + " count(i.id) FILTER (WHERE i.chosen_option_id IS NOT NULL) AS answers,"
            + " count(i.id) FILTER (WHERE i.correct) AS correct_count"
            + " FROM quiz_questions q LEFT JOIN quiz_attempt_items i ON i.question_id = q.id"
            + " WHERE q.user_id = ? AND q.subject_id = ? AND q.topic <> ''"
            + " GROUP BY lower(q.topic) ORDER BY min(q.created_at), min(q.topic) LIMIT ?",
        (rs, i) ->
            new SubjectTopicRow(
                rs.getString("topic"), rs.getInt("answers"), rs.getInt("correct_count")),
        userId,
        subjectId,
        limit);
  }

  // ---------------------------------------------------------------------------
  // Questionários (Fase 27)
  // ---------------------------------------------------------------------------

  record QuizRow(
      UUID id,
      UUID subjectId,
      String subjectName,
      String subjectColor,
      String title,
      String origin,
      Instant createdAt,
      int questionCount) {}

  record LastRow(UUID quizId, UUID attemptId, Instant finishedAt, int total, int correct) {}

  record MonthRow(int answered, int correct) {}

  void insertQuiz(UUID id, UUID userId, UUID subjectId, String title, String origin, Instant now) {
    jdbc.update(
        "INSERT INTO quizzes (id, user_id, subject_id, title, origin, created_at)"
            + " VALUES (?, ?, ?, ?, ?, ?)",
        id,
        userId,
        subjectId,
        title,
        origin,
        Timestamp.from(now));
  }

  private static final String QUIZ_SELECT =
      "SELECT z.id, z.subject_id, z.title, z.origin, z.created_at, s.name AS subject_name,"
          + " s.color AS subject_color,"
          + " (SELECT count(*) FROM quiz_questions q WHERE q.quiz_id = z.id) AS question_count"
          + " FROM quizzes z LEFT JOIN subjects s ON s.id = z.subject_id";

  private static QuizRow quizRow(ResultSet rs) throws SQLException {
    return new QuizRow(
        rs.getObject("id", UUID.class),
        rs.getObject("subject_id", UUID.class),
        rs.getString("subject_name"),
        rs.getString("subject_color"),
        rs.getString("title"),
        rs.getString("origin"),
        rs.getTimestamp("created_at").toInstant(),
        rs.getInt("question_count"));
  }

  /** Questionários do usuário, do mais novo ao mais antigo; {@code subjectId} nulo = todos. */
  List<QuizRow> listQuizzes(UUID userId, UUID subjectId) {
    return jdbc.query(
        QUIZ_SELECT
            + " WHERE z.user_id = ? AND (?::uuid IS NULL OR z.subject_id = ?::uuid)"
            + " ORDER BY z.created_at DESC, z.id",
        (rs, i) -> quizRow(rs),
        userId,
        subjectId,
        subjectId);
  }

  Optional<QuizRow> findQuiz(UUID id, UUID userId) {
    return jdbc
        .query(
            QUIZ_SELECT + " WHERE z.id = ? AND z.user_id = ?", (rs, i) -> quizRow(rs), id, userId)
        .stream()
        .findFirst();
  }

  /** Última tentativa terminada de cada questionário (uma consulta para a lista toda). */
  Map<UUID, LastRow> lastAttempts(UUID userId, Collection<UUID> quizIds) {
    Map<UUID, LastRow> out = new LinkedHashMap<>();
    if (quizIds.isEmpty()) {
      return out;
    }
    jdbc.query(
        con -> {
          PreparedStatement ps =
              con.prepareStatement(
                  "SELECT DISTINCT ON (a.quiz_id) a.quiz_id, a.id, a.finished_at, a.total,"
                      + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
                      + " AND i.correct) AS correct_count"
                      + " FROM quiz_attempts a WHERE a.user_id = ? AND a.quiz_id = ANY(?)"
                      + " AND a.finished_at IS NOT NULL"
                      + " ORDER BY a.quiz_id, a.finished_at DESC, a.id");
          ps.setObject(1, userId);
          ps.setArray(2, con.createArrayOf("uuid", quizIds.toArray()));
          return ps;
        },
        rs -> {
          LastRow r =
              new LastRow(
                  rs.getObject("quiz_id", UUID.class),
                  rs.getObject("id", UUID.class),
                  rs.getTimestamp("finished_at").toInstant(),
                  rs.getInt("total"),
                  rs.getInt("correct_count"));
          out.put(r.quizId(), r);
        });
    return out;
  }

  /** Tentativa em andamento (a mais recente) de cada questionário. */
  Map<UUID, UUID> inProgress(UUID userId, Collection<UUID> quizIds) {
    Map<UUID, UUID> out = new LinkedHashMap<>();
    if (quizIds.isEmpty()) {
      return out;
    }
    jdbc.query(
        con -> {
          PreparedStatement ps =
              con.prepareStatement(
                  "SELECT DISTINCT ON (quiz_id) quiz_id, id FROM quiz_attempts"
                      + " WHERE user_id = ? AND quiz_id = ANY(?) AND finished_at IS NULL"
                      + " ORDER BY quiz_id, created_at DESC, id");
          ps.setObject(1, userId);
          ps.setArray(2, con.createArrayOf("uuid", quizIds.toArray()));
          return ps;
        },
        rs -> {
          out.put(rs.getObject("quiz_id", UUID.class), rs.getObject("id", UUID.class));
        });
    return out;
  }

  /** Questões do questionário na ordem dele (do usuário; de outro, nada volta). */
  List<QuestionRow> questionsOfQuiz(UUID userId, UUID quizId) {
    return jdbc.query(
        "SELECT * FROM quiz_questions WHERE user_id = ? AND quiz_id = ?"
            + " ORDER BY position, created_at, id",
        (rs, i) -> question(rs, ""),
        userId,
        quizId);
  }

  /** Respostas e acertos dadas no intervalo (números do topo da lista). */
  MonthRow answersBetween(UUID userId, Instant from, Instant to) {
    return jdbc.queryForObject(
        "SELECT count(*) AS answered, count(*) FILTER (WHERE i.correct) AS correct_count"
            + " FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " WHERE a.user_id = ? AND i.answered_at >= ? AND i.answered_at < ?",
        (rs, i) -> new MonthRow(rs.getInt("answered"), rs.getInt("correct_count")),
        userId,
        Timestamp.from(from),
        Timestamp.from(to));
  }

  /** Questões cuja resposta mais recente foi errada (as que valem revisar), mais novas antes. */
  List<QuestionRow> wrongQuestions(UUID userId, int limit) {
    return jdbc.query(
        "SELECT q.* FROM quiz_questions q JOIN ("
            + " SELECT DISTINCT ON (i.question_id) i.question_id, i.correct, i.answered_at"
            + " FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " WHERE a.user_id = ? AND i.answered_at IS NOT NULL"
            + " ORDER BY i.question_id, i.answered_at DESC) lq ON lq.question_id = q.id"
            + " WHERE q.user_id = ? AND lq.correct = false"
            + " ORDER BY lq.answered_at DESC, q.id LIMIT ?",
        (rs, i) -> question(rs, ""),
        userId,
        userId,
        limit);
  }

  int countWrongQuestions(UUID userId) {
    Integer n =
        jdbc.queryForObject(
            "SELECT count(*) FROM (SELECT DISTINCT ON (i.question_id) i.correct"
                + " FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
                + " WHERE a.user_id = ? AND i.answered_at IS NOT NULL"
                + " ORDER BY i.question_id, i.answered_at DESC) x WHERE x.correct = false",
            Integer.class,
            userId);
    return n == null ? 0 : n;
  }

  /** Histórico de tentativas de um questionário (do mais novo ao mais antigo). */
  List<AttemptCounts> attemptsOfQuiz(UUID userId, UUID quizId, int limit) {
    return jdbc.query(
        "SELECT a.*,"
            + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
            + " AND i.chosen_option_id IS NOT NULL) AS answered,"
            + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
            + " AND i.correct) AS correct_count"
            + " FROM quiz_attempts a WHERE a.user_id = ? AND a.quiz_id = ?"
            + " ORDER BY a.created_at DESC, a.id LIMIT ?",
        (rs, i) ->
            new AttemptCounts(attempt(rs), rs.getInt("answered"), rs.getInt("correct_count")),
        userId,
        quizId,
        limit);
  }

  /** Nota (acertos e total) da tentativa completa anterior do mesmo questionário, se houver. */
  Optional<int[]> previousScore(UUID userId, UUID quizId, UUID attemptId, Instant before) {
    return jdbc
        .query(
            "SELECT a.total,"
                + " (SELECT count(*) FROM quiz_attempt_items i WHERE i.attempt_id = a.id"
                + " AND i.correct) AS correct_count"
                + " FROM quiz_attempts a WHERE a.user_id = ? AND a.quiz_id = ? AND a.id <> ?"
                + " AND a.retry_of IS NULL AND a.finished_at IS NOT NULL AND a.created_at <= ?"
                + " ORDER BY a.created_at DESC LIMIT 1",
            (rs, i) -> new int[] {rs.getInt("correct_count"), rs.getInt("total")},
            userId,
            quizId,
            attemptId,
            Timestamp.from(before))
        .stream()
        .findFirst();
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
        finished == null ? null : finished.toInstant(),
        rs.getObject("quiz_id", UUID.class),
        rs.getInt("elapsed_seconds"));
  }

  private static QuestionRow question(ResultSet rs, String prefix) throws SQLException {
    Timestamp reported = rs.getTimestamp(prefix + "reported_at");
    String kind = rs.getString(prefix + "source_kind");
    int number = rs.getInt(prefix + "source_number");
    boolean noNumber = rs.wasNull();
    return new QuestionRow(
        rs.getObject(prefix + "id", UUID.class),
        rs.getObject(prefix + "subject_id", UUID.class),
        rs.getString(prefix + "statement"),
        rs.getString(prefix + "explanation"),
        rs.getString(prefix + "topic"),
        Difficulty.valueOf(rs.getString(prefix + "difficulty")),
        kind == null ? null : SourceKind.valueOf(kind),
        noNumber ? null : number,
        rs.getString(prefix + "material_name"),
        reported == null ? null : reported.toInstant(),
        rs.getTimestamp(prefix + "created_at").toInstant(),
        rs.getObject(prefix + "quiz_id", UUID.class));
  }
}
