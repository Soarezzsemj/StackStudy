package com.stackstudy.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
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
      "stackstudy.ai.allowed-emails=convidada-a@example.com, CONVIDADA-B@Example.com",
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
}
