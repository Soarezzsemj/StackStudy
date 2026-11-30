package com.stackstudy.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Padrão (BILLING_ENABLED=false): todos no Grátis, planos visíveis, cobrança "em breve". */
class BillingDisabledIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  @Test
  void billingOffMeansFreeForEveryoneAndComingSoon() throws Exception {
    mvc.perform(get("/api/billing/plans"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.billingAvailable").value(false))
        .andExpect(jsonPath("$.plans.length()").value(3))
        .andExpect(
            jsonPath("$.withdrawalText").value(org.hamcrest.Matchers.containsString("PENDENTE")));
    Api api =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json)
                .register(AuthTestClient.uniqueEmail(), "senha-forte-123"));
    var view = api.fetch("/api/billing/subscription");
    assertThat(view.path("plan").asText()).isEqualTo("FREE");
    assertThat(view.path("billingEnabled").asBoolean()).isFalse();
    api.post("/api/billing/checkout", Map.of("plan", "PRO", "interval", "MONTH"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code").value("BILLING_UNAVAILABLE"));
    mvc.perform(
            post("/api/billing/webhook")
                .contentType(MediaType.APPLICATION_JSON)
                .header("Stripe-Signature", "t=1,v1=00")
                .content("{}"))
        .andExpect(status().isNotFound());
    // Sem login, a assinatura pede token.
    mvc.perform(get("/api/billing/subscription")).andExpect(status().isUnauthorized());
  }
}
