package com.stackstudy.quiz;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.material.MaterialTestBase;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Questionários como área própria (Fase 27): criar à mão (sem IA), lista com filtro, tentativa com
 * retomada, em branco, marcar, resultado, refazer erros, "revisar erros", números do topo,
 * exportação e isolamento (IDOR). Questões salvas pelo fluxo de IA também viram questionário.
 */
class QuizzesIntegrationTest extends MaterialTestBase {

  private static Map<String, Object> manual(String statement, int correctIndex, String topic) {
    Map<String, Object> q = new LinkedHashMap<>();
    q.put("statement", statement);
    q.put(
        "options", List.of(statement + " A", statement + " B", statement + " C", statement + " D"));
    q.put("correctIndex", correctIndex);
    if (topic != null) {
      q.put("topic", topic);
    }
    q.put("explanation", "Porque sim: " + statement);
    return q;
  }

  private JsonNode createQuiz(User user, String title, String subjectId, int questions)
      throws Exception {
    List<Map<String, Object>> list = new java.util.ArrayList<>();
    for (int i = 0; i < questions; i++) {
      list.add(manual("Pergunta " + (i + 1), i % 4, i == 0 ? "Tema A" : null));
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("title", title);
    if (subjectId != null) {
      body.put("subjectId", subjectId);
    }
    body.put("questions", list);
    return user.api().create("/api/quizzes", body);
  }

  private static String correctOf(JsonNode item) {
    return item.path("correctOptionId").asText();
  }

  private JsonNode answer(User user, String attemptId, JsonNode item, String optionId, int elapsed)
      throws Exception {
    return user.api()
        .read(
            user.api()
                .post(
                    "/api/quizzes/attempts/" + attemptId + "/answers",
                    Map.of(
                        "itemId",
                        item.path("id").asText(),
                        "optionId",
                        optionId,
                        "elapsedSeconds",
                        elapsed))
                .andExpect(status().isOk()));
  }

  @Test
  void manualQuizFlowFromCreationToResult() throws Exception {
    User alice = newUser();
    String subject = alice.api().subject(alice.api().semester("S1"), "Matéria A");
    JsonNode quiz = createQuiz(alice, "Meu questionário", subject, 3);
    assertThat(quiz.path("origin").asText()).isEqualTo("MANUAL");
    assertThat(quiz.path("questionCount").asInt()).isEqualTo(3);
    assertThat(quiz.path("subjectName").asText()).isEqualTo("Matéria A");
    assertThat(quiz.has("lastAttempt")).isFalse();
    String quizId = quiz.path("id").asText();

    JsonNode list = alice.api().fetch("/api/quizzes");
    assertThat(list).hasSize(1);
    assertThat(alice.api().fetch("/api/quizzes?subjectId=" + subject)).hasSize(1);
    assertThat(alice.api().fetch("/api/quizzes?subjectId=" + java.util.UUID.randomUUID()))
        .isEmpty();

    JsonNode attempt = alice.api().create("/api/quizzes/" + quizId + "/attempts", Map.of());
    String attemptId = attempt.path("id").asText();
    assertThat(attempt.path("total").asInt()).isEqualTo(3);
    assertThat(attempt.path("quizId").asText()).isEqualTo(quizId);
    // Ordem do questionário preservada; sem fonte (questão manual).
    assertThat(attempt.path("items").get(0).path("statement").asText()).isEqualTo("Pergunta 1");

    // Em andamento aparece no cartão (retomar).
    assertThat(alice.api().fetch("/api/quizzes/" + quizId).path("inProgressAttemptId").asText())
        .isEqualTo(attemptId);

    // Marcar para revisar é guardado.
    String firstItem = attempt.path("items").get(0).path("id").asText();
    JsonNode flagged =
        alice
            .api()
            .read(
                alice
                    .api()
                    .put(
                        "/api/quizzes/attempts/" + attemptId + "/flag",
                        Map.of("itemId", firstItem, "flagged", true))
                    .andExpect(status().isOk()));
    assertThat(flagged.path("items").get(0).path("flagged").asBoolean()).isTrue();

    // Responde a 1ª certa (descobre a correta pelo banco) e a 2ª errada; deixa a 3ª em branco.
    String q1 = attempt.path("items").get(0).path("questionId").asText();
    String q2 = attempt.path("items").get(1).path("questionId").asText();
    String right1 =
        jdbc.queryForObject(
            "SELECT id::text FROM quiz_options WHERE question_id = ?::uuid AND correct",
            String.class,
            q1);
    String right2 =
        jdbc.queryForObject(
            "SELECT id::text FROM quiz_options WHERE question_id = ?::uuid AND correct",
            String.class,
            q2);
    JsonNode a1 = answer(alice, attemptId, attempt.path("items").get(0), right1, 20);
    assertThat(a1.path("items").get(0).path("correct").asBoolean()).isTrue();
    assertThat(a1.path("items").get(0).path("explanation").asText()).startsWith("Porque sim");
    assertThat(a1.path("items").get(0).has("source")).isFalse();
    String wrong2 = null;
    for (JsonNode o : attempt.path("items").get(1).path("options")) {
      if (!o.path("id").asText().equals(right2)) {
        wrong2 = o.path("id").asText();
        break;
      }
    }
    JsonNode a2 = answer(alice, attemptId, attempt.path("items").get(1), wrong2, 45);
    assertThat(a2.path("finishedAt").isMissingNode()).isTrue();

    // Terminar com uma em branco: nota sobre o total e gabarito revelado nas em branco.
    JsonNode done =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post(
                        "/api/quizzes/attempts/" + attemptId + "/finish",
                        Map.of("elapsedSeconds", 90))
                    .andExpect(status().isOk()));
    assertThat(done.path("finishedAt").isMissingNode()).isFalse();
    assertThat(done.path("correct").asInt()).isEqualTo(1);
    assertThat(done.path("answered").asInt()).isEqualTo(2);
    assertThat(done.path("scorePercent").asInt()).isEqualTo(33);
    assertThat(done.path("elapsedSeconds").asInt()).isEqualTo(90);
    JsonNode blank = done.path("items").get(2);
    assertThat(blank.path("answered").asBoolean()).isFalse();
    assertThat(correctOf(blank)).isNotBlank();
    assertThat(blank.path("explanation").asText()).startsWith("Porque sim");
    // Tema A só em uma questão respondida; sem tema não entra no desempenho por tema.
    assertThat(done.path("byTopic")).hasSize(1);
    // Depois de terminar, não aceita mais resposta.
    alice
        .api()
        .post(
            "/api/quizzes/attempts/" + attemptId + "/answers",
            Map.of("itemId", blank.path("id").asText(), "optionId", right1))
        .andExpect(status().isConflict());

    // Cartão: última tentativa e nada em andamento.
    JsonNode card = alice.api().fetch("/api/quizzes/" + quizId);
    assertThat(card.path("lastAttempt").path("scorePercent").asInt()).isEqualTo(33);
    assertThat(card.has("inProgressAttemptId")).isFalse();

    // Números do topo: 2 respondidas no mês, 50% de acerto, 1 questão para revisar.
    JsonNode stats = alice.api().fetch("/api/quizzes/stats?tz=America/Sao_Paulo");
    assertThat(stats.path("answeredThisMonth").asInt()).isEqualTo(2);
    assertThat(stats.path("accuracyPercent").asInt()).isEqualTo(50);
    assertThat(stats.path("toReview").asInt()).isEqualTo(1);

    // Refazer só os erros e revisar erros: mesma questão errada.
    JsonNode retry = alice.api().create("/api/quizzes/attempts/" + attemptId + "/retry", Map.of());
    assertThat(retry.path("total").asInt()).isEqualTo(1);
    assertThat(retry.path("quizId").asText()).isEqualTo(quizId);
    JsonNode review = alice.api().create("/api/quizzes/review-errors", Map.of());
    assertThat(review.path("items").get(0).path("questionId").asText()).isEqualTo(q2);

    // Segunda tentativa completa mostra a nota da anterior.
    JsonNode second = alice.api().create("/api/quizzes/" + quizId + "/attempts", Map.of());
    String secondId = second.path("id").asText();
    JsonNode last = second;
    for (int i = 0; i < 3; i++) {
      String qid = second.path("items").get(i).path("questionId").asText();
      String right =
          jdbc.queryForObject(
              "SELECT id::text FROM quiz_options WHERE question_id = ?::uuid AND correct",
              String.class,
              qid);
      last = answer(alice, secondId, second.path("items").get(i), right, 30 * (i + 1));
    }
    assertThat(last.path("finishedAt").isMissingNode()).isFalse();
    assertThat(last.path("scorePercent").asInt()).isEqualTo(100);
    assertThat(last.path("previousScorePercent").asInt()).isEqualTo(33);
    assertThat(last.path("quizTitle").asText()).isEqualTo("Meu questionário");
    assertThat(alice.api().fetch("/api/quizzes/" + quizId + "/attempts")).hasSize(4);
  }

  @Test
  void manualQuizDoesNotNeedAiAndRejectsBadInput() throws Exception {
    User alice = newUser();
    Map<String, Object> repeated = manual("Rep", 0, null);
    repeated.put("options", List.of("A", "a ", "B", "C"));
    alice
        .api()
        .post("/api/quizzes", Map.of("title", "T", "questions", List.of(repeated)))
        .andExpect(status().isBadRequest());
    alice
        .api()
        .post("/api/quizzes", Map.of("title", " ", "questions", List.of(manual("X", 0, null))))
        .andExpect(status().isBadRequest());
    alice
        .api()
        .post("/api/quizzes", Map.of("title", "T", "questions", List.of()))
        .andExpect(status().isBadRequest());
    assertThat(alice.api().fetch("/api/quizzes")).isEmpty();
    // Sem respostas: sem acerto médio.
    assertThat(alice.api().fetch("/api/quizzes/stats").has("accuracyPercent")).isFalse();
    alice.api().post("/api/quizzes/review-errors").andExpect(status().isConflict());
  }

  @Test
  void questionsSavedByTheAiFlowBecomeAQuizOfOriginAi() throws Exception {
    User alice = newUser();
    Map<String, Object> q = new LinkedHashMap<>(manual("Gerada", 1, "Tema"));
    q.put("sourceKind", "PAGE");
    q.put("sourceNumber", 2);
    q.put("difficulty", "HARD");
    JsonNode saved =
        alice
            .api()
            .create(
                "/api/ai/quiz/questions",
                Map.of("materialName", "aula.pdf", "questions", List.of(q)));
    String quizId = saved.get(0).path("quizId").asText();
    JsonNode card = alice.api().fetch("/api/quizzes/" + quizId);
    assertThat(card.path("origin").asText()).isEqualTo("AI");
    assertThat(card.path("title").asText()).isEqualTo("aula.pdf");
    assertThat(card.path("questionCount").asInt()).isEqualTo(1);
  }

  @Test
  void anotherUserCannotSeeOrUseAQuiz() throws Exception {
    User alice = newUser();
    User bob = newUser();
    JsonNode quiz = createQuiz(alice, "Da Alice", null, 2);
    String quizId = quiz.path("id").asText();
    JsonNode attempt = alice.api().create("/api/quizzes/" + quizId + "/attempts", Map.of());
    String attemptId = attempt.path("id").asText();
    String itemId = attempt.path("items").get(0).path("id").asText();
    String optionId = attempt.path("items").get(0).path("options").get(0).path("id").asText();

    bob.api().get("/api/quizzes/" + quizId).andExpect(status().isNotFound());
    bob.api().get("/api/quizzes/" + quizId + "/attempts").andExpect(status().isNotFound());
    bob.api().post("/api/quizzes/" + quizId + "/attempts").andExpect(status().isNotFound());
    bob.api().get("/api/quizzes/attempts/" + attemptId).andExpect(status().isNotFound());
    bob.api()
        .post(
            "/api/quizzes/attempts/" + attemptId + "/answers",
            Map.of("itemId", itemId, "optionId", optionId))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/quizzes/attempts/" + attemptId + "/finish", Map.of())
        .andExpect(status().isNotFound());
    bob.api()
        .put(
            "/api/quizzes/attempts/" + attemptId + "/flag",
            Map.of("itemId", itemId, "flagged", true))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/quizzes/attempts/" + attemptId + "/retry")
        .andExpect(status().isNotFound());
    String bobDeck =
        bob.api().create("/api/flashcards/decks", Map.of("name", "Bob")).path("id").asText();
    bob.api()
        .post("/api/quizzes/attempts/" + attemptId + "/flashcards", Map.of("deckId", bobDeck))
        .andExpect(status().isNotFound());
    assertThat(bob.api().fetch("/api/quizzes")).isEmpty();
    assertThat(bob.api().fetch("/api/quizzes/stats").path("answeredThisMonth").asInt()).isZero();
    // Matéria de outra pessoa ao criar: 404.
    String aliceSubject = alice.api().subject(alice.api().semester("S2"), "Da Alice");
    bob.api()
        .post(
            "/api/quizzes",
            Map.of(
                "title",
                "T",
                "subjectId",
                aliceSubject,
                "questions",
                List.of(manual("X", 0, null))))
        .andExpect(status().isNotFound());
  }

  @Test
  void exportIncludesQuizzes() throws Exception {
    User alice = newUser();
    createQuiz(alice, "Exportado", null, 1);
    JsonNode export = alice.api().fetch("/api/me/export");
    assertThat(export.path("quizzes")).hasSize(1);
    assertThat(export.path("quizzes").get(0).path("title").asText()).isEqualTo("Exportado");
    assertThat(export.path("quizQuestions")).hasSize(1);
  }

  @Test
  void htmlInTheManualQuizTextIsRefused() throws Exception {
    User alice = newUser();
    for (String field : List.of("title", "statement", "option", "explanation", "topic")) {
      Map<String, Object> q = manual("Pergunta", 0, "Tema");
      String title = "Título";
      switch (field) {
        case "title" -> title = "<b>x</b>";
        case "statement" -> q.put("statement", "a <script>x</script>");
        case "option" -> q.put("options", List.of("A", "B > C", "C", "D"));
        case "explanation" -> q.put("explanation", "<img src=x>");
        default -> q.put("topic", "T<");
      }
      alice
          .api()
          .post("/api/quizzes", Map.of("title", title, "questions", List.of(q)))
          .andExpect(status().isBadRequest());
    }
    assertThat(alice.api().fetch("/api/quizzes")).isEmpty();
  }

  @Test
  void quizWritesAreRateLimitedPerUser() throws Exception {
    User alice = newUser();
    User bob = newUser();
    // 60 por minuto (padrão): cada "revisar erros" sem erros gasta uma, mesmo respondendo 409.
    for (int i = 0; i < 60; i++) {
      alice.api().post("/api/quizzes/review-errors").andExpect(status().isConflict());
    }
    alice.api().post("/api/quizzes/review-errors").andExpect(status().isTooManyRequests());
    alice
        .api()
        .post("/api/quizzes", Map.of("title", "T", "questions", List.of(manual("X", 0, null))))
        .andExpect(status().isTooManyRequests());
    // O limite é por usuário.
    bob.api().post("/api/quizzes/review-errors").andExpect(status().isConflict());
  }
}
