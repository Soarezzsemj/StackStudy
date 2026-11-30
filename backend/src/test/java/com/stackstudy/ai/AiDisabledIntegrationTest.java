package com.stackstudy.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Padrão do application.yml: AI_ENABLED=false. Toda rota de IA = 404 (como se não existisse). */
class AiDisabledIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired FakeProvider fake;

  /** Rotas de IA; todas precisam responder 404 para quem não enxerga a IA. */
  static void expectAllNotFound(Api api) throws Exception {
    for (ResultActions r :
        new ResultActions[] {
          api.get("/api/ai/usage"),
          api.get("/api/ai/consent"),
          api.post("/api/ai/consent", Map.of("version", "0.1")),
          api.delete("/api/ai/consent"),
          api.post("/api/ai/flashcards", Map.of("text", "Revolução Francesa")),
          // Fase 19: material e questionário.
          api.get("/api/ai/material/config"),
          api.post(
              "/api/ai/material/cards",
              Map.of(
                  "deckId",
                  java.util.UUID.randomUUID(),
                  "cards",
                  java.util.List.of(Map.of("front", "a", "back", "b")))),
          api.get("/api/ai/quiz/attempts"),
          api.get("/api/ai/quiz/topics"),
          api.get("/api/ai/quiz/attempts/" + java.util.UUID.randomUUID()),
          api.post(
              "/api/ai/quiz/attempts",
              Map.of("questionIds", java.util.List.of(java.util.UUID.randomUUID()))),
          // Fase 20: cadernos, tópicos fracos e plano de estudo.
          api.get("/api/ai/notes/config"),
          api.post(
              "/api/ai/notes/" + java.util.UUID.randomUUID() + "/summary", Map.of("version", 0)),
          api.post(
              "/api/ai/notes/" + java.util.UUID.randomUUID() + "/flashcards", Map.of("version", 0)),
          api.post("/api/ai/notes/" + java.util.UUID.randomUUID() + "/quiz", Map.of("version", 0)),
          api.get("/api/ai/quiz/weak-topics"),
          api.post("/api/ai/quiz/topics/retry", Map.of("topic", "Genética")),
          api.get("/api/ai/study-plans/config"),
          api.get("/api/ai/study-plans"),
          api.get("/api/ai/study-plans/" + java.util.UUID.randomUUID()),
          api.get("/api/ai/study-plans/topics?subjectId=" + java.util.UUID.randomUUID()),
          api.post(
              "/api/ai/study-plans",
              Map.of(
                  "subjectId", java.util.UUID.randomUUID(),
                  "examDate", java.time.LocalDate.now().plusDays(10).toString(),
                  "hoursPerDay", 1,
                  "weekdays", java.util.List.of(1, 2, 3),
                  "topics", java.util.List.of("Genética"),
                  "version", "SIMPLE"))
        }) {
      r.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }
  }

  @Test
  void everyAiRouteIs404AndTheProfileSaysOff() throws Exception {
    Api api =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "pass-word-1"));
    fake.reset();
    expectAllNotFound(api);
    assertThat(api.fetch("/api/me").path("aiEnabled").asBoolean()).isFalse();
    assertThat(fake.calls()).isZero();
    // Sem login continua 401 (como qualquer rota).
    mvc.perform(get("/api/ai/usage")).andExpect(status().isUnauthorized());
  }
}
