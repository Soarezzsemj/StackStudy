package com.stackstudy.auth.legal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Novo aceite dos Termos e da Política (Fase 23): quem aceitou a versão anterior (ou nenhuma)
 * recebe {@code legalUpdateRequired}, aceita as versões vigentes (outra versão = 409, sem 18+ =
 * 400), o histórico guarda cada aceite e entra na exportação; cada um só vê e muda o seu.
 */
class LegalReacceptIntegrationTest extends IntegrationTest {

  static final String CURRENT = "2026-11-30";

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  private record Account(Api api, UUID id) {}

  private Account register() throws Exception {
    AuthTestClient.Session s =
        new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "senha-forte-123");
    return new Account(
        new Api(mvc, json, s), UUID.fromString(s.body().path("user").path("id").asText()));
  }

  private static Map<String, Object> accept(String terms, String privacy, Boolean age) {
    return Map.of(
        "termsVersion", terms, "privacyVersion", privacy, "acceptTerms", true, "confirmAge", age);
  }

  @Test
  void newAccountsAreUpToDateAndOldOnesMustReaccept() throws Exception {
    Account alice = register();
    assertThat(alice.api().fetch("/api/me").path("legalUpdateRequired").asBoolean()).isFalse();
    JsonNode status = alice.api().fetch("/api/me/legal");
    assertThat(status.path("termsVersion").asText()).isEqualTo(CURRENT);
    assertThat(status.path("history")).hasSize(1);
    assertThat(status.path("history").get(0).path("source").asText()).isEqualTo("SIGNUP");

    // Conta que aceitou a versão 1.0 (antes desta fase).
    jdbc.update(
        "UPDATE users SET terms_version = '1.0', privacy_version = '1.0' WHERE id = ?", alice.id());
    assertThat(alice.api().fetch("/api/me").path("legalUpdateRequired").asBoolean()).isTrue();

    // Versão que não é a vigente (tela velha) e sem a confirmação de idade: recusados.
    alice
        .api()
        .post("/api/me/legal/accept", accept("1.0", "1.0", true))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("LEGAL_VERSION_OUTDATED"));
    alice
        .api()
        .post("/api/me/legal/accept", accept(CURRENT, CURRENT, false))
        .andExpect(status().isBadRequest());
    assertThat(alice.api().fetch("/api/me").path("legalUpdateRequired").asBoolean()).isTrue();

    JsonNode me =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post("/api/me/legal/accept", accept(CURRENT, CURRENT, true))
                    .andExpect(status().isOk()));
    assertThat(me.path("legalUpdateRequired").asBoolean()).isFalse();
    Map<String, Object> row =
        jdbc.queryForMap(
            "SELECT terms_version, privacy_version, age_confirmed FROM users WHERE id = ?",
            alice.id());
    assertThat(row.get("terms_version")).isEqualTo(CURRENT);
    assertThat(row.get("age_confirmed")).isEqualTo(true);
    JsonNode history = alice.api().fetch("/api/me/legal").path("history");
    assertThat(history).hasSize(2);
    assertThat(history.get(0).path("source").asText()).isEqualTo("REACCEPT");

    // Exportação traz o histórico.
    assertThat(alice.api().fetch("/api/me/export").path("legalAcceptances")).hasSize(2);
  }

  @Test
  void accountsWithoutAnyAcceptanceMustAcceptAndEachUserSeesOnlyTheirOwn() throws Exception {
    Account bob = register();
    Account carol = register();
    // Conta anterior à V13 (sem aceite gravado).
    jdbc.update(
        "UPDATE users SET terms_version = NULL, privacy_version = NULL, consent_at = NULL"
            + " WHERE id = ?",
        bob.id());
    assertThat(bob.api().fetch("/api/me").path("legalUpdateRequired").asBoolean()).isTrue();
    assertThat(carol.api().fetch("/api/me").path("legalUpdateRequired").asBoolean()).isFalse();

    bob.api()
        .post("/api/me/legal/accept", accept(CURRENT, CURRENT, true))
        .andExpect(status().isOk());
    // O aceite do Bob não mexe na Carol, e cada histórico é só do dono.
    assertThat(carol.api().fetch("/api/me/legal").path("history")).hasSize(1);
    assertThat(bob.api().fetch("/api/me/legal").path("history")).hasSize(2);
    Integer carolRows =
        jdbc.queryForObject(
            "SELECT count(*) FROM legal_acceptances WHERE user_id = ?", Integer.class, carol.id());
    assertThat(carolRows).isEqualTo(1);
  }

  @Test
  void newFeaturesNeedTheNewDocumentsPublished() {
    assertThatCode(() -> LegalVersionGuard.check(false, false, false, "1.0", "1.0"))
        .doesNotThrowAnyException();
    assertThatThrownBy(() -> LegalVersionGuard.check(true, false, false, "1.0", CURRENT))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("AI_ENABLED");
    assertThatThrownBy(() -> LegalVersionGuard.check(false, true, true, CURRENT, "2026-11-21"))
        .hasMessageContaining("BILLING_ENABLED, AUTH_GOOGLE_ENABLED");
    assertThatCode(() -> LegalVersionGuard.check(true, true, true, CURRENT, "2027-01-15"))
        .doesNotThrowAnyException();
  }
}
