package com.stackstudy.quiz;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Upgrade da V24 (Fase 27): banco no estado da V23 com questões, alternativas, tentativas e
 * respostas antigas; depois da migração, ids, respostas e tentativas ficam como estavam e cada
 * gravação antiga (mesmo usuário e mesmo instante) vira um questionário de origem IA.
 */
class QuizBackfillMigrationTest {

  private static Flyway flyway(PostgreSQLContainer<?> pg, String target) {
    return Flyway.configure()
        .dataSource(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword())
        .locations("classpath:db/migration")
        .target(target)
        .load();
  }

  private static void exec(Connection c, String sql, Object... args) throws Exception {
    try (PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) {
        ps.setObject(i + 1, args[i]);
      }
      ps.executeUpdate();
    }
  }

  private static List<String> column(Connection c, String sql) throws Exception {
    List<String> out = new ArrayList<>();
    try (Statement st = c.createStatement();
        ResultSet rs = st.executeQuery(sql)) {
      while (rs.next()) {
        out.add(rs.getString(1));
      }
    }
    return out;
  }

  @Test
  void legacyQuestionsAttemptsAndAnswersSurviveAndBecomeQuizzes() throws Exception {
    try (PostgreSQLContainer<?> pg = new PostgreSQLContainer<>("postgres:16-alpine")) {
      pg.start();
      flyway(pg, "23").migrate();

      UUID ana = UUID.randomUUID();
      UUID bia = UUID.randomUUID();
      // Duas gravações da Ana (instantes diferentes, uma com nome de material) e uma da Bia.
      UUID q1 = UUID.randomUUID();
      UUID q2 = UUID.randomUUID();
      UUID q3 = UUID.randomUUID();
      UUID q4 = UUID.randomUUID();
      UUID o1 = UUID.randomUUID();
      UUID o2 = UUID.randomUUID();
      UUID attempt = UUID.randomUUID();
      UUID empty = UUID.randomUUID();
      try (Connection c =
          DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword())) {
        for (UUID u : List.of(ana, bia)) {
          exec(
              c,
              "INSERT INTO users (id, name, email, password_hash) VALUES (?, 'U', ?, 'x')",
              u,
              u + "@legacy.test");
        }
        String question =
            "INSERT INTO quiz_questions (id, user_id, topic, difficulty, statement, explanation,"
                + " source_kind, source_number, material_name, created_at)"
                + " VALUES (?, ?, 'T', 'BASIC', 'Q', 'E', 'PAGE', 1, ?, ?::timestamptz)";
        exec(c, question, q1, ana, "aula.pdf", "2026-10-01T10:00:00Z");
        exec(c, question, q2, ana, "aula.pdf", "2026-10-01T10:00:00Z");
        exec(c, question, q3, ana, null, "2026-11-01T10:00:00Z");
        exec(c, question, q4, bia, "outra.pdf", "2026-10-01T10:00:00Z");
        for (UUID[] pair : new UUID[][] {{o1, q1}, {o2, q3}}) {
          exec(
              c,
              "INSERT INTO quiz_options (id, question_id, position, text, correct)"
                  + " VALUES (?, ?, 0, 'A', true)",
              pair[0],
              pair[1]);
        }
        exec(
            c,
            "INSERT INTO quiz_attempts (id, user_id, total, created_at, finished_at)"
                + " VALUES (?, ?, 2, now(), now())",
            attempt,
            ana);
        exec(
            c,
            "INSERT INTO quiz_attempt_items (attempt_id, question_id, position, option_order,"
                + " topic, chosen_option_id, correct, answered_at)"
                + " VALUES (?, ?, 1, ARRAY[?]::uuid[], 'T', ?, true, now())",
            attempt,
            q1,
            o1,
            o1);
        exec(
            c,
            "INSERT INTO quiz_attempt_items (attempt_id, question_id, position, option_order,"
                + " topic) VALUES (?, ?, 2, ARRAY[?]::uuid[], 'T')",
            attempt,
            q2,
            o1);
        // Tentativa sem itens (resto de um erro antigo): não pode derrubar a migração.
        exec(c, "INSERT INTO quiz_attempts (id, user_id, total) VALUES (?, ?, 1)", empty, bia);
      }

      flyway(pg, "24").migrate();

      try (Connection c =
          DriverManager.getConnection(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword())) {
        // Nada se perdeu e os ids são os mesmos.
        assertThat(column(c, "SELECT id::text FROM quiz_questions ORDER BY id"))
            .containsExactlyInAnyOrder(q1.toString(), q2.toString(), q3.toString(), q4.toString());
        assertThat(column(c, "SELECT id::text FROM quiz_options"))
            .containsExactlyInAnyOrder(o1.toString(), o2.toString());
        assertThat(column(c, "SELECT id::text FROM quiz_attempts"))
            .containsExactlyInAnyOrder(attempt.toString(), empty.toString());
        // Respostas intactas: a respondida segue respondida e a em branco segue em branco.
        assertThat(
                column(
                    c,
                    "SELECT chosen_option_id::text || ':' || correct FROM quiz_attempt_items"
                        + " WHERE question_id = '"
                        + q1
                        + "'"))
            .containsExactly(o1 + ":true");
        assertThat(
                column(
                    c,
                    "SELECT count(*)::text FROM quiz_attempt_items WHERE question_id = '"
                        + q2
                        + "' AND chosen_option_id IS NULL AND correct IS NULL"))
            .containsExactly("1");

        // Três gravações antigas = três questionários de origem IA.
        assertThat(column(c, "SELECT origin FROM quizzes")).containsExactly("AI", "AI", "AI");
        // q1 e q2 (mesma gravação) dividem o questionário, com o nome do material como título.
        assertThat(
                column(
                    c,
                    "SELECT count(DISTINCT quiz_id)::text FROM quiz_questions WHERE id IN ('"
                        + q1
                        + "', '"
                        + q2
                        + "')"))
            .containsExactly("1");
        assertThat(
                column(
                    c,
                    "SELECT z.title FROM quizzes z JOIN quiz_questions q ON q.quiz_id = z.id"
                        + " WHERE q.id = '"
                        + q1
                        + "'"))
            .containsExactly("aula.pdf");
        // Sem nome de material, sem título (a tela mostra o texto traduzido).
        assertThat(
                column(
                    c,
                    "SELECT coalesce(z.title, '<nulo>') FROM quizzes z JOIN quiz_questions q"
                        + " ON q.quiz_id = z.id WHERE q.id = '"
                        + q3
                        + "'"))
            .containsExactly("<nulo>");
        // O questionário é do dono das questões.
        assertThat(
                column(
                    c,
                    "SELECT count(*)::text FROM quizzes z JOIN quiz_questions q ON q.quiz_id = z.id"
                        + " WHERE z.user_id <> q.user_id"))
            .containsExactly("0");
        // A tentativa ligou ao questionário da primeira questão; a sem itens fica sem questionário.
        assertThat(
                column(
                    c,
                    "SELECT (a.quiz_id = q.quiz_id)::text FROM quiz_attempts a, quiz_questions q"
                        + " WHERE a.id = '"
                        + attempt
                        + "' AND q.id = '"
                        + q1
                        + "'"))
            .containsExactly("true");
        assertThat(
                column(
                    c,
                    "SELECT coalesce(quiz_id::text, 'nulo') FROM quiz_attempts WHERE id = '"
                        + empty
                        + "'"))
            .containsExactly("nulo");
        // Tempo e marcação começam zerados.
        assertThat(column(c, "SELECT DISTINCT elapsed_seconds::text FROM quiz_attempts"))
            .containsExactly("0");
        assertThat(column(c, "SELECT DISTINCT flagged::text FROM quiz_attempt_items"))
            .containsExactly("false");
        // A tabela de apoio do backfill não fica para trás.
        assertThat(column(c, "SELECT to_regclass('quiz_backfill')::text"))
            .containsExactly((String) null);
      }
    }
  }
}
