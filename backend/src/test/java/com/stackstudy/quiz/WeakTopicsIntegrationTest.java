package com.stackstudy.quiz;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.material.MaterialTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiPredicate;
import org.junit.jupiter.api.Test;

/**
 * Tópicos fracos (Fase 20): amostra mínima, ordenação pelo menor acerto, 100% fora, matéria e
 * cartas do tópico, estado vazio, "refazer questões deste tópico" sem cota e isolamento (IDOR).
 */
class WeakTopicsIntegrationTest extends MaterialTestBase {

  private static Map<String, Object> question(String statement, String topic) {
    Map<String, Object> q = new LinkedHashMap<>();
    q.put("statement", statement);
    q.put(
        "options", List.of(statement + " A", statement + " B", statement + " C", statement + " D"));
    q.put("correctIndex", 0);
    q.put("explanation", "Explicação de " + statement);
    q.put("topic", topic);
    q.put("sourceKind", "PAGE");
    q.put("sourceNumber", 1);
    q.put("difficulty", "MEDIUM");
    return q;
  }

  /** Salva {@code n} questões do tópico; devolve id da questão → id da correta. */
  private Map<String, String> save(User user, String subjectId, String topic, int n)
      throws Exception {
    List<Map<String, Object>> qs = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      qs.add(question(topic + " questão " + i, topic));
    }
    Map<String, Object> body = new HashMap<>();
    body.put("questions", qs);
    if (subjectId != null) {
      body.put("subjectId", subjectId);
    }
    JsonNode saved = user.api().create("/api/ai/quiz/questions", body);
    Map<String, String> out = new LinkedHashMap<>();
    saved.forEach(q -> out.put(q.path("id").asText(), q.path("correctOptionId").asText()));
    return out;
  }

  /** Um questionário com as questões; acerta quando {@code right(topic, índice no tópico)}. */
  private void play(User user, Map<String, String> correct, BiPredicate<String, Integer> right)
      throws Exception {
    JsonNode attempt =
        user.api()
            .create("/api/ai/quiz/attempts", Map.of("questionIds", List.copyOf(correct.keySet())));
    Map<String, Integer> seen = new HashMap<>();
    for (JsonNode item : attempt.path("items")) {
      String topic = item.path("topic").asText();
      int index = seen.merge(topic, 1, Integer::sum) - 1;
      String correctId = correct.get(item.path("questionId").asText());
      String option = correctId;
      if (!right.test(topic, index)) {
        for (JsonNode o : item.path("options")) {
          if (!o.path("id").asText().equals(correctId)) {
            option = o.path("id").asText();
            break;
          }
        }
      }
      user.api()
          .post(
              "/api/ai/quiz/attempts/" + attempt.path("id").asText() + "/answers",
              Map.of("itemId", item.path("id").asText(), "optionId", option))
          .andExpect(status().isOk());
    }
  }

  @Test
  void showsTheLowestAccuracyTopicsWithEnoughAnswers() throws Exception {
    User alice = newUser();
    String subject = alice.api().subject(alice.api().semester("2026.2"), "Química");
    Map<String, String> all = new LinkedHashMap<>();
    all.putAll(save(alice, subject, "Ligações químicas", 4));
    all.putAll(save(alice, subject, "Estequiometria", 4));
    all.putAll(save(alice, subject, "Tabela periódica", 2));
    all.putAll(save(alice, null, "Cinética", 4));

    // 1ª rodada: Ligações 0/4, Estequiometria 2/4, Tabela 0/2, Cinética 4/4.
    play(
        alice,
        all,
        (topic, i) ->
            switch (topic) {
              case "Estequiometria" -> i < 2;
              case "Cinética" -> true;
              default -> false;
            });
    // 2ª rodada: Ligações 2/4, Estequiometria 4/4, Tabela 0/2, Cinética 4/4.
    play(
        alice,
        all,
        (topic, i) ->
            switch (topic) {
              case "Ligações químicas" -> i < 2;
              case "Tabela periódica" -> false;
              default -> true;
            });

    // Uma carta com a tag do tópico, para "Estudar este tópico".
    String deck =
        alice.api().create("/api/flashcards/decks", Map.of("name", "Química")).path("id").asText();
    alice
        .api()
        .create(
            "/api/flashcards/cards",
            Map.of(
                "deckId",
                deck,
                "front",
                "O que é ligação iônica?",
                "back",
                "Transferência de elétrons.",
                "tags",
                List.of("ligacoes-quimicas")));

    JsonNode weak = alice.api().fetch("/api/ai/quiz/weak-topics");
    assertThat(weak.path("minAnswers").asInt()).isEqualTo(8);
    assertThat(weak.path("hasAnswers").asBoolean()).isTrue();
    JsonNode items = weak.path("items");
    // Tabela periódica (4 respostas) fica fora pela amostra; Cinética (100%) não é fraco.
    assertThat(items.size()).isEqualTo(2);
    JsonNode first = items.get(0);
    assertThat(first.path("topic").asText()).isEqualTo("Ligações químicas");
    assertThat(first.path("answers").asInt()).isEqualTo(8);
    assertThat(first.path("correct").asInt()).isEqualTo(2);
    assertThat(first.path("accuracyPercent").asInt()).isEqualTo(25);
    assertThat(first.path("subjectId").asText()).isEqualTo(subject);
    assertThat(first.path("subjectName").asText()).isEqualTo("Química");
    assertThat(first.path("questionCount").asInt()).isEqualTo(4);
    assertThat(first.path("tag").asText()).isEqualTo("ligacoes-quimicas");
    assertThat(first.path("cardCount").asInt()).isEqualTo(1);
    assertThat(first.path("deckId").asText()).isEqualTo(deck);
    assertThat(items.get(1).path("topic").asText()).isEqualTo("Estequiometria");
    assertThat(items.get(1).path("accuracyPercent").asInt()).isEqualTo(75);
    assertThat(items.get(1).path("cardCount").asInt()).isZero();

    // Refazer as questões do tópico: mesmas questões do banco, sem IA e sem cota.
    int calls = fake.calls();
    JsonNode retry =
        alice
            .api()
            .create(
                "/api/ai/quiz/topics/retry",
                Map.of("topic", "LIGAÇÕES QUÍMICAS", "subjectId", subject));
    assertThat(retry.path("total").asInt()).isEqualTo(4);
    retry
        .path("items")
        .forEach(i -> assertThat(i.path("topic").asText()).isEqualTo("Ligações químicas"));
    assertThat(fake.calls()).isEqualTo(calls);
    assertThat(unitsUsed(alice.id())).isZero();

    // Bob não vê nem refaz nada da Alice.
    User bob = newUser();
    JsonNode bobs = bob.api().fetch("/api/ai/quiz/weak-topics");
    assertThat(bobs.path("items").size()).isZero();
    assertThat(bobs.path("hasAnswers").asBoolean()).isFalse();
    bob.api()
        .post(
            "/api/ai/quiz/topics/retry", Map.of("topic", "Ligações químicas", "subjectId", subject))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/quiz/topics/retry", Map.of("topic", "Cinética"))
        .andExpect(status().isNotFound());
  }

  @Test
  void answersBelowTheSampleShowTheEmptyStateWithHistory() throws Exception {
    User carol = newUser();
    Map<String, String> qs = save(carol, null, "Genética", 3);
    play(carol, qs, (topic, i) -> false);
    JsonNode weak = carol.api().fetch("/api/ai/quiz/weak-topics");
    assertThat(weak.path("items").size()).isZero();
    assertThat(weak.path("hasAnswers").asBoolean()).isTrue();
  }
}
