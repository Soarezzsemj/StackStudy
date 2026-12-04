package com.stackstudy.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.AuthTestClient.Session;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Estado do tour guiado do primeiro acesso (Fase 28). */
class OnboardingTourIntegrationTest extends IntegrationTest {

  private static final String PATH = "/api/me/onboarding-tour";

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  Api alice;
  Api bob;
  Session bobSession;

  @BeforeEach
  void setUp() throws Exception {
    AuthTestClient auth = new AuthTestClient(mvc, json);
    alice = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "alice-password"));
    bobSession = auth.register(AuthTestClient.uniqueEmail(), "bob-password");
    bob = new Api(mvc, json, bobSession);
  }

  private String statusOf(Api api) throws Exception {
    return api.fetch(PATH).path("status").asText();
  }

  private void finish(Api api, String value) throws Exception {
    api.put(PATH, Map.of("status", value)).andExpect(status().isOk());
  }

  @Test
  void newAccountStartsPendingAndTheProfileCarriesIt() throws Exception {
    assertThat(statusOf(alice)).isEqualTo("PENDING");
    assertThat(alice.fetch("/api/me").path("onboardingTourStatus").asText()).isEqualTo("PENDING");
  }

  @Test
  void skippedCanBeCompletedLaterButCompletedIsNeverUndone() throws Exception {
    finish(alice, "SKIPPED");
    assertThat(statusOf(alice)).isEqualTo("SKIPPED");
    finish(alice, "COMPLETED");
    assertThat(statusOf(alice)).isEqualTo("COMPLETED");
    // "Refazer tour" e pular não apaga o histórico.
    finish(alice, "SKIPPED");
    assertThat(statusOf(alice)).isEqualTo("COMPLETED");
    assertThat(alice.fetch("/api/me/export").toString())
        .contains("\"onboardingTourStatus\":\"COMPLETED\"");
  }

  @Test
  void pendingUnknownOrMissingStatusIsRejected() throws Exception {
    alice.put(PATH, Map.of("status", "PENDING")).andExpect(status().isBadRequest());
    alice.put(PATH, Map.of("status", "NOPE")).andExpect(status().isBadRequest());
    alice.put(PATH, Map.of()).andExpect(status().isBadRequest());
    assertThat(statusOf(alice)).isEqualTo("PENDING");
  }

  @Test
  void eachUserOnlyReachesTheirOwnState() throws Exception {
    String aliceId = alice.fetch("/api/me").path("id").asText();
    // userId no corpo é ignorado: vale sempre o dono do token.
    bob.put(PATH, Map.of("status", "SKIPPED", "userId", aliceId)).andExpect(status().isOk());
    assertThat(statusOf(bob)).isEqualTo("SKIPPED");
    assertThat(statusOf(alice)).isEqualTo("PENDING");
  }

  @Test
  void requiresAuthentication() throws Exception {
    mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
    mvc.perform(
            put(PATH).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SKIPPED\"}"))
        .andExpect(status().isUnauthorized());
  }
}
