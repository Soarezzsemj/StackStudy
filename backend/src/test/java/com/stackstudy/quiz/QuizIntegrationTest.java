package com.stackstudy.quiz;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.material.MaterialFixtures;
import com.stackstudy.material.MaterialTestBase;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Banco de questões e questionário: uma questão por vez, alternativas embaralhadas pelo servidor,
 * correção pelo id da alternativa, gabarito só depois de responder, resultado por tópico, refazer
 * erros e flashcards dos erros sem cota, histórico, "questão com erro" e isolamento (IDOR).
 */
class QuizIntegrationTest extends MaterialTestBase {

  private static Map<String, Object> question(String statement, String topic, int correctIndex) {
    Map<String, Object> q = new LinkedHashMap<>();
    q.put("statement", statement);
    q.put(
        "options", List.of(statement + " A", statement + " B", statement + " C", statement + " D"));
    q.put("correctIndex", correctIndex);
    q.put("explanation", "Explicação de " + statement);
    q.put("topic", topic);
    q.put("sourceKind", "PAGE");
    q.put("sourceNumber", 3);
    q.put("difficulty", "MEDIUM");
    return q;
  }

  /** Salva questões e devolve id → id da alternativa correta. */
  private Map<String, String> save(User user, List<Map<String, Object>> questions)
      throws Exception {
    JsonNode saved =
        user.api()
            .create(
                "/api/ai/quiz/questions",
                Map.of("materialName", "aula.pdf", "questions", questions));
    Map<String, String> out = new LinkedHashMap<>();
    for (JsonNode q : saved) {
      out.put(q.path("id").asText(), q.path("correctOptionId").asText());
    }
    return out;
  }

  private JsonNode start(User user, Set<String> questionIds) throws Exception {
    return user.api()
        .create("/api/ai/quiz/attempts", Map.of("questionIds", List.copyOf(questionIds)));
  }

  private JsonNode answer(User user, JsonNode attempt, int index, String optionId)
      throws Exception {
    JsonNode item = attempt.path("items").get(index);
    return user.api()
        .read(
            user.api()
                .post(
                    "/api/ai/quiz/attempts/" + attempt.path("id").asText() + "/answers",
                    Map.of("itemId", item.path("id").asText(), "optionId", optionId))
                .andExpect(status().isOk()));
  }

  private static String wrongOption(JsonNode item, String correctId) {
    for (JsonNode o : item.path("options")) {
      if (!o.path("id").asText().equals(correctId)) {
        return o.path("id").asText();
      }
    }
    throw new AssertionError("no wrong option");
  }

  @Test
  void quizShowsOneAtATimeAndGradesByOptionId() throws Exception {
    User alice = newUser();
    Map<String, String> correct =
        save(
            alice,
            List.of(
                question("Q1", "Fotossíntese", 0),
                question("Q2", "Fotossíntese", 1),
                question("Q3", "Respiração", 2),
                question("Q4", "Respiração", 3)));
    JsonNode attempt = start(alice, correct.keySet());
    assertThat(attempt.path("total").asInt()).isEqualTo(4);
    assertThat(attempt.path("answered").asInt()).isZero();
    assertThat(attempt.path("scorePercent").isMissingNode()).isTrue();

    // Antes de responder: sem gabarito, explicação nem fonte.
    JsonNode first = attempt.path("items").get(0);
    assertThat(first.path("options")).hasSize(4);
    assertThat(first.has("correctOptionId")).isFalse();
    assertThat(first.has("explanation")).isFalse();
    assertThat(first.has("source")).isFalse();
    assertThat(attempt.toString()).doesNotContain("\"correct\":true");

    // Correção pelo id, qualquer que seja a posição sorteada.
    List<String> keys = new ArrayList<>(correct.keySet());
    JsonNode after = null;
    for (int i = 0; i < 4; i++) {
      JsonNode item = (after == null ? attempt : after).path("items").get(i);
      String qid = item.path("questionId").asText();
      String right = correct.get(qid);
      boolean answerRight = i < 3;
      after = answer(alice, attempt, i, answerRight ? right : wrongOption(item, right));
      JsonNode fed = after.path("items").get(i);
      assertThat(fed.path("correct").asBoolean()).isEqualTo(answerRight);
      assertThat(fed.path("correctOptionId").asText()).isEqualTo(right);
      assertThat(fed.path("explanation").asText()).startsWith("Explicação de");
      assertThat(fed.path("source").path("number").asInt()).isEqualTo(3);
      assertThat(fed.path("source").path("materialName").asText()).isEqualTo("aula.pdf");
      assertThat(after.path("answered").asInt()).isEqualTo(i + 1);
      assertThat(keys).contains(qid);
    }

    assertThat(after.path("finishedAt").isMissingNode()).isFalse();
    assertThat(after.path("correct").asInt()).isEqualTo(3);
    assertThat(after.path("scorePercent").asInt()).isEqualTo(75);
    Map<String, int[]> byTopic = new LinkedHashMap<>();
    after
        .path("byTopic")
        .forEach(
            t ->
                byTopic.put(
                    t.path("topic").asText(),
                    new int[] {t.path("answered").asInt(), t.path("correct").asInt()}));
    assertThat(byTopic.values().stream().mapToInt(s -> s[0]).sum()).isEqualTo(4);
    assertThat(byTopic.values().stream().mapToInt(s -> s[1]).sum()).isEqualTo(3);

    // Responder de novo: 409.
    JsonNode item = after.path("items").get(0);
    alice
        .api()
        .post(
            "/api/ai/quiz/attempts/" + attempt.path("id").asText() + "/answers",
            Map.of(
                "itemId",
                item.path("id").asText(),
                "optionId",
                item.path("options").get(0).path("id").asText()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("QUIZ_ALREADY_ANSWERED"));

    // Desempenho por tópico (todas as respostas).
    JsonNode topics = alice.api().fetch("/api/ai/quiz/topics");
    int answers = 0;
    for (JsonNode t : topics) {
      answers += t.path("answers").asInt();
      assertThat(t.path("accuracyPercent").asInt()).isBetween(0, 100);
    }
    assertThat(answers).isEqualTo(4);

    // Histórico com a nota; revisar a tentativa antiga mostra respostas e gabarito.
    JsonNode history = alice.api().fetch("/api/ai/quiz/attempts");
    assertThat(history.path("items").get(0).path("scorePercent").asInt()).isEqualTo(75);
    JsonNode review = alice.api().fetch("/api/ai/quiz/attempts/" + attempt.path("id").asText());
    assertThat(review.path("items").get(0).has("correctOptionId")).isTrue();
  }

  @Test
  void optionsAreShuffledByTheServerAndAnOptionOfAnotherQuestionIsRefused() throws Exception {
    User alice = newUser();
    Map<String, String> correct = save(alice, List.of(question("Ordem", "Tópico", 0)));
    Set<String> firstPositions = new HashSet<>();
    for (int i = 0; i < 12; i++) {
      JsonNode attempt = start(alice, correct.keySet());
      firstPositions.add(attempt.path("items").get(0).path("options").get(0).path("id").asText());
    }
    // 12 sorteios com a mesma alternativa sempre em primeiro: chance de 1 em 4^11.
    assertThat(firstPositions.size()).isGreaterThan(1);

    Map<String, String> other = save(alice, List.of(question("Outra", "Tópico", 0)));
    JsonNode attempt = start(alice, correct.keySet());
    alice
        .api()
        .post(
            "/api/ai/quiz/attempts/" + attempt.path("id").asText() + "/answers",
            Map.of(
                "itemId",
                attempt.path("items").get(0).path("id").asText(),
                "optionId",
                other.values().iterator().next()))
        .andExpect(status().isBadRequest());
  }

  @Test
  void retryWrongAndFlashcardsFromErrorsDoNotUseQuota() throws Exception {
    User alice = newUser();
    Map<String, String> correct =
        save(
            alice,
            List.of(
                question("R1", "Ética", 0), question("R2", "Ética", 1), question("R3", "Leis", 2)));
    JsonNode attempt = start(alice, correct.keySet());
    for (int i = 0; i < 3; i++) {
      JsonNode item = attempt.path("items").get(i);
      String right = correct.get(item.path("questionId").asText());
      // Erra as duas primeiras.
      attempt = answer(alice, attempt, i, i < 2 ? wrongOption(item, right) : right);
    }
    String attemptId = attempt.path("id").asText();
    int callsBefore = fake.calls();

    JsonNode retry = alice.api().create("/api/ai/quiz/attempts/" + attemptId + "/retry", Map.of());
    assertThat(retry.path("total").asInt()).isEqualTo(2);
    assertThat(retry.path("retryOf").asText()).isEqualTo(attemptId);
    Set<String> retried = new HashSet<>();
    retry.path("items").forEach(i -> retried.add(i.path("questionId").asText()));
    Set<String> wrong = new HashSet<>();
    attempt
        .path("items")
        .forEach(
            i -> {
              if (!i.path("correct").asBoolean()) {
                wrong.add(i.path("questionId").asText());
              }
            });
    assertThat(retried).isEqualTo(wrong);

    String deckId =
        alice.api().create("/api/flashcards/decks", Map.of("name", "Erros")).path("id").asText();
    JsonNode cards =
        alice
            .api()
            .create("/api/ai/quiz/attempts/" + attemptId + "/flashcards", Map.of("deckId", deckId));
    assertThat(cards.path("created").asInt()).isEqualTo(2);
    JsonNode inDeck = alice.api().fetch("/api/flashcards/cards?deckId={id}", deckId);
    assertThat(inDeck.path("items")).hasSize(2);
    assertThat(inDeck.toString()).contains("Explicação de");

    // Nada disso chamou a IA nem gastou cota.
    assertThat(fake.calls()).isEqualTo(callsBefore);
    assertThat(unitsUsed(alice.id())).isZero();

    // Tentativa sem erros: nada para refazer.
    JsonNode clean = start(alice, Set.of(correct.keySet().iterator().next()));
    JsonNode item = clean.path("items").get(0);
    clean = answer(alice, clean, 0, correct.get(item.path("questionId").asText()));
    alice
        .api()
        .post("/api/ai/quiz/attempts/" + clean.path("id").asText() + "/retry")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("QUIZ_NOTHING_TO_RETRY"));
  }

  @Test
  void savedQuestionsComeFromTheMaterialFlowAndReportsAreOnlyCounted() throws Exception {
    User alice = newUser();
    byte[] pdf = MaterialFixtures.pdf(List.of("Um", "Dois"));
    JsonNode analyzed =
        body(upload(alice, "/api/ai/material/analyze", "aula.pdf", pdf).andExpect(status().isOk()));
    String topic = analyzed.path("topics").get(0).asText();
    JsonNode generated =
        body(
            upload(
                    alice,
                    "/api/ai/material/generate?ticket="
                        + analyzed.path("ticket").asText()
                        + "&questions=2&topics="
                        + topic,
                    "aula.pdf",
                    pdf)
                .andExpect(status().isOk()));
    List<Map<String, Object>> questions = new ArrayList<>();
    for (JsonNode q : generated.path("questions")) {
      Map<String, Object> in = new LinkedHashMap<>();
      in.put("statement", q.path("statement").asText());
      in.put("options", json.convertValue(q.path("options"), List.class));
      in.put("correctIndex", q.path("correctIndex").asInt());
      in.put("explanation", q.path("explanation").asText());
      in.put("topic", q.path("topic").asText());
      in.put("sourceKind", generated.path("sourceKind").asText());
      in.put("sourceNumber", q.path("source").asInt());
      in.put("difficulty", q.path("difficulty").asText());
      questions.add(in);
    }
    Map<String, String> saved = save(alice, questions);
    assertThat(saved).hasSize(2);

    String questionId = saved.keySet().iterator().next();
    alice
        .api()
        .post("/api/ai/quiz/questions/" + questionId + "/report")
        .andExpect(status().isNoContent());
    assertThat(
            jdbc.queryForObject(
                "SELECT reported_at IS NOT NULL FROM quiz_questions WHERE id = ?::uuid",
                Boolean.class,
                questionId))
        .isTrue();
  }

  @Test
  void invalidQuestionsAreRefused() throws Exception {
    User alice = newUser();
    Map<String, Object> repeated = question("Rep", "T", 0);
    repeated.put("options", List.of("A", "a ", "B", "C"));
    alice
        .api()
        .post("/api/ai/quiz/questions", Map.of("questions", List.of(repeated)))
        .andExpect(status().isBadRequest());
    Map<String, Object> three = question("Três", "T", 0);
    three.put("options", List.of("A", "B", "C"));
    alice
        .api()
        .post("/api/ai/quiz/questions", Map.of("questions", List.of(three)))
        .andExpect(status().isBadRequest());
    Map<String, Object> index = question("Índice", "T", 0);
    index.put("correctIndex", 4);
    alice
        .api()
        .post("/api/ai/quiz/questions", Map.of("questions", List.of(index)))
        .andExpect(status().isBadRequest());
  }

  @Test
  void anotherUserCannotSeeOrUseAnything() throws Exception {
    User alice = newUser();
    User bob = newUser();
    Map<String, String> correct = save(alice, List.of(question("Minha", "T", 0)));
    String questionId = correct.keySet().iterator().next();
    JsonNode attempt = start(alice, correct.keySet());
    String attemptId = attempt.path("id").asText();
    String itemId = attempt.path("items").get(0).path("id").asText();

    bob.api().get("/api/ai/quiz/attempts/" + attemptId).andExpect(status().isNotFound());
    bob.api()
        .post(
            "/api/ai/quiz/attempts/" + attemptId + "/answers",
            Map.of("itemId", itemId, "optionId", correct.get(questionId)))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/quiz/attempts/" + attemptId + "/retry")
        .andExpect(status().isNotFound());
    String bobDeck =
        bob.api().create("/api/flashcards/decks", Map.of("name", "Bob")).path("id").asText();
    bob.api()
        .post("/api/ai/quiz/attempts/" + attemptId + "/flashcards", Map.of("deckId", bobDeck))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/quiz/attempts", Map.of("questionIds", List.of(questionId)))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/quiz/questions/" + questionId + "/report")
        .andExpect(status().isNotFound());
    assertThat(bob.api().fetch("/api/ai/quiz/attempts").path("items")).isEmpty();
    assertThat(bob.api().fetch("/api/ai/quiz/topics")).isEmpty();

    // Alice errando de propósito e mandando as cartas para o deck do Bob: 404.
    JsonNode item = attempt.path("items").get(0);
    answer(alice, attempt, 0, wrongOption(item, correct.get(questionId)));
    alice
        .api()
        .post("/api/ai/quiz/attempts/" + attemptId + "/flashcards", Map.of("deckId", bobDeck))
        .andExpect(status().isNotFound());
    // Questões com matéria de outra pessoa: 404.
    String bobSubject = bob.api().subject(bob.api().semester("Bob 2026"), "Matéria do Bob");
    alice
        .api()
        .post(
            "/api/ai/quiz/questions",
            Map.of("subjectId", bobSubject, "questions", List.of(question("X", "T", 0))))
        .andExpect(status().isNotFound());
  }

  @Test
  void exportIncludesQuestionsAttemptsAndAnswers() throws Exception {
    User alice = newUser();
    Map<String, String> correct = save(alice, List.of(question("Exportada", "T", 1)));
    JsonNode attempt = start(alice, correct.keySet());
    answer(
        alice, attempt, 0, correct.get(attempt.path("items").get(0).path("questionId").asText()));
    JsonNode export = alice.api().fetch("/api/me/export");
    assertThat(export.path("quizQuestions")).hasSize(1);
    assertThat(export.path("quizOptions")).hasSize(4);
    assertThat(export.path("quizAttempts")).hasSize(1);
    assertThat(export.path("quizAnswers")).hasSize(1);
    assertThat(export.path("quizAnswers").get(0).path("optionOrder")).hasSize(4);
    assertThat(export.path("quizAnswers").get(0).path("correct").asBoolean()).isTrue();
  }
}
