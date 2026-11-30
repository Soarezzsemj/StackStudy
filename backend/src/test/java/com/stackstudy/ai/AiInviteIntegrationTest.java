package com.stackstudy.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Ligada, sem AI_OPEN_TO_ALL: só os e-mails da lista de convidados enxergam a IA. */
@TestPropertySource(
    properties = {
      "stackstudy.ai.enabled=true",
      "stackstudy.ai.allowed-emails=convidada-a@example.com, CONVIDADA-B@Example.com,"
          + " convidada-plano@example.com",
      "stackstudy.ai.plans.free.provider=fake",
    })
class AiInviteIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  private Api register(String email) throws Exception {
    return new Api(mvc, json, new AuthTestClient(mvc, json).register(email, "pass-word-1"));
  }

  @Test
  void onlyInvitedEmailsSeeTheAi() throws Exception {
    Api outsider = register("fora-" + UUID.randomUUID() + "@example.com");
    AiDisabledIntegrationTest.expectAllNotFound(outsider);
    assertThat(outsider.fetch("/api/me").path("aiEnabled").asBoolean()).isFalse();

    Api invited = register("convidada-a@example.com");
    assertThat(invited.fetch("/api/me").path("aiEnabled").asBoolean()).isTrue();
    invited.get("/api/ai/usage").andExpect(status().isOk());
    invited.post("/api/ai/consent", Map.of("version", "0.1")).andExpect(status().isOk());
    invited
        .post("/api/ai/flashcards", Map.of("text", "Revolução Francesa", "count", 3))
        .andExpect(status().isOk());

    // A lista não diferencia maiúsculas.
    register("convidada-b@example.com").get("/api/ai/usage").andExpect(status().isOk());
  }

  /**
   * Fase 20: enquanto os planos pagos não existem, o convite libera as duas versões do plano de
   * estudo para quem está no FREE (sem o convite, a mesma conta FREE receberia AI_PLAN_REQUIRED).
   */
  @Test
  void theInviteUnlocksBothStudyPlanVersionsOnTheFreePlan() throws Exception {
    Api invited = register("convidada-plano@example.com");
    invited.post("/api/ai/consent", Map.of("version", "0.1")).andExpect(status().isOk());
    JsonNode config = invited.fetch("/api/ai/study-plans/config");
    assertThat(config.path("simpleAllowed").asBoolean()).isTrue();
    assertThat(config.path("fullAllowed").asBoolean()).isTrue();
    String subject = invited.subject(invited.semester("2026.2"), "Sociologia");
    for (String version : List.of("SIMPLE", "FULL")) {
      invited
          .post(
              "/api/ai/study-plans?tz=UTC",
              Map.of(
                  "subjectId",
                  subject,
                  "examDate",
                  LocalDate.now(ZoneOffset.UTC).plusDays(8).toString(),
                  "hoursPerDay",
                  1,
                  "weekdays",
                  List.of(1, 2, 3, 4, 5, 6, 7),
                  "topics",
                  List.of("Durkheim", "Weber"),
                  "version",
                  version))
          .andExpect(status().isCreated());
    }
    // 2 (simples) + 3 (completa).
    assertThat(invited.fetch("/api/ai/usage?tz=UTC").path("used").asInt()).isEqualTo(5);
  }
}
