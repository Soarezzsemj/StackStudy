package com.stackstudy.quiz;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Padrão do application.yml: IA desligada (AI_ENABLED=false). O questionário escrito à mão continua
 * funcionando por inteiro em {@code /api/quizzes}; as rotas de IA seguem 404.
 */
class QuizzesAiDisabledIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired FakeProvider fake;

  @Test
  void manualQuizWorksWithAiOffWhileTheAiQuizRoutesStay404() throws Exception {
    Api api =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "pass-word-1"));
    fake.reset();
    assertThat(api.fetch("/api/me").path("aiEnabled").asBoolean()).isFalse();

    JsonNode quiz =
        api.create(
            "/api/quizzes",
            Map.of(
                "title",
                "Sem IA",
                "questions",
                List.of(
                    Map.of(
                        "statement",
                        "Pergunta",
                        "options",
                        List.of("A", "B", "C", "D"),
                        "correctIndex",
                        2))));
    String quizId = quiz.path("id").asText();
    assertThat(quiz.path("origin").asText()).isEqualTo("MANUAL");
    assertThat(api.fetch("/api/quizzes")).hasSize(1);
    JsonNode attempt = api.create("/api/quizzes/" + quizId + "/attempts", Map.of());
    assertThat(attempt.path("total").asInt()).isEqualTo(1);
    api.get("/api/quizzes/attempts/" + attempt.path("id").asText()).andExpect(status().isOk());
    assertThat(api.fetch("/api/quizzes/stats").path("answeredThisMonth").asInt()).isZero();

    // As rotas de IA do banco de questões continuam como se não existissem.
    api.get("/api/ai/quiz/attempts")
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    api.get("/api/ai/quiz/attempts/" + attempt.path("id").asText())
        .andExpect(status().isNotFound());
    api.post("/api/ai/quiz/attempts", Map.of("questionIds", List.of(attempt.path("id").asText())))
        .andExpect(status().isNotFound());
    api.get("/api/ai/quiz/weak-topics").andExpect(status().isNotFound());
    assertThat(fake.calls()).isZero();
  }
}
