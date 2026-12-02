package com.stackstudy.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiQuotaService.Reservation;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.plan.Plan;
import com.stackstudy.plan.PlanService;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.AuthTestClient.Session;
import com.stackstudy.support.IntegrationTest;
import java.sql.Date;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * IA ponta a ponta com o {@link FakeProvider} (nenhuma chamada real): consentimento, cota,
 * reserva/devolução, esquema, AI_BUSY, teto global, kill switch, plano, virada de mês no fuso do
 * usuário, concorrência no limite, isolamento e logs sem conteúdo.
 */
@TestPropertySource(
    properties = {
      "stackstudy.ai.enabled=true",
      "stackstudy.ai.open-to-all=true",
      "stackstudy.ai.plans.free.provider=fake",
      "stackstudy.ai.plans.free.model=fake-free",
      "stackstudy.ai.plans.free.monthly-units=3",
      "stackstudy.ai.plans.student.provider=fake",
      "stackstudy.ai.plans.student.model=fake-student",
      "stackstudy.ai.plans.student.monthly-units=5",
      "stackstudy.ai.plans.pro.provider=fake",
      "stackstudy.ai.plans.pro.model=fake-pro",
      "stackstudy.ai.plans.pro.monthly-units=7",
      "stackstudy.ai.requests-per-minute=1000",
      "stackstudy.ai.global-monthly-units=1000000",
      "stackstudy.ai.max-input-chars=500",
      "stackstudy.security.jwt.access-token-ttl=P30D",
      // O MockMvc imprime o pedido (com o material) quando um teste falha: atrapalharia a checagem
      // de logs. Os logs da aplicação continuam capturados.
      "spring.test.mockmvc.print=none",
    })
@ExtendWith(OutputCaptureExtension.class)
class AiIntegrationTest extends IntegrationTest {

  /** Marcador no material: não pode aparecer em log nem em resposta de erro. */
  static final String SECRET = "MATERIAL-SIGILOSO-7f3a";

  /** Relógio que só muda quando o teste manda. */
  static final class TestClock extends Clock {
    final AtomicReference<Instant> now = new AtomicReference<>(Instant.now());

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now.get();
    }
  }

  static final TestClock CLOCK = new TestClock();

  @TestConfiguration
  static class ClockConfig {
    @Bean
    @Primary
    Clock testClock() {
      return CLOCK;
    }
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;
  @Autowired FakeProvider fake;
  @Autowired AiQuotaService quota;
  @Autowired AiRouter router;
  @MockitoBean PlanService plans;

  AuthTestClient auth;
  Api alice;
  UUID aliceId;

  @BeforeEach
  void setUp() throws Exception {
    CLOCK.now.set(Instant.now());
    fake.reset();
    when(plans.planOf(any())).thenReturn(Plan.FREE);
    auth = new AuthTestClient(mvc, json);
    Session s = auth.register(AuthTestClient.uniqueEmail(), "alice-password");
    alice = new Api(mvc, json, s);
    aliceId = UUID.fromString(s.body().path("user").path("id").asText());
  }

  private Api newUser() throws Exception {
    return new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "other-password"));
  }

  private void accept(Api api) throws Exception {
    api.post("/api/ai/consent", Map.of("version", "0.1")).andExpect(status().isOk());
  }

  private Map<String, Object> material() {
    return Map.of("text", "Fotossíntese e respiração celular. " + SECRET, "count", 5);
  }

  private int used(Api api) throws Exception {
    return api.fetch("/api/ai/usage").path("used").asInt();
  }

  private String statusOfLastUsage(UUID userId) {
    return jdbc.queryForObject(
        "SELECT status FROM ai_usage WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
        String.class,
        userId);
  }

  // ---------------------------------------------------------------------------
  // consentimento
  // ---------------------------------------------------------------------------

  @Test
  void withoutConsentGenerationIsRefusedAndNothingIsCharged() throws Exception {
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AI_CONSENT_REQUIRED"));
    assertThat(fake.calls()).isZero();
    assertThat(used(alice)).isZero();

    JsonNode consent = alice.fetch("/api/ai/consent");
    assertThat(consent.path("version").asText()).isEqualTo("0.1");
    assertThat(consent.path("draft").asBoolean()).isTrue();
    assertThat(consent.path("text").asText()).contains("TEXTO JURÍDICO PENDENTE");
    assertThat(consent.path("status").path("accepted").asBoolean()).isFalse();

    // A tela estava com outra versão: precisa recarregar.
    alice
        .post("/api/ai/consent", Map.of("version", "0.0"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("AI_CONSENT_OUTDATED"));
    accept(alice);
    accept(alice); // de novo: não duplica
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_consent WHERE user_id = ?", Integer.class, aliceId))
        .isEqualTo(1);
    assertThat(alice.fetch("/api/ai/usage").path("consent").path("accepted").asBoolean()).isTrue();
  }

  @Test
  void revokingBlocksNewUseButKeepsTheHistory() throws Exception {
    accept(alice);
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    alice.delete("/api/ai/consent").andExpect(status().isNoContent());
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AI_CONSENT_REQUIRED"));

    JsonNode export = alice.fetch("/api/me/export");
    assertThat(export.path("aiConsents").size()).isEqualTo(1);
    assertThat(export.path("aiConsents").path(0).path("revokedAt").isTextual()).isTrue();
    assertThat(export.path("aiUsage").size()).isEqualTo(1);
    assertThat(export.path("aiUsage").path(0).path("status").asText()).isEqualTo("SUCCEEDED");
    assertThat(export.path("aiUsageMonthly").path(0).path("unitsUsed").asInt()).isEqualTo(1);
    // A exportação não tem conteúdo (nunca foi guardado).
    assertThat(export.toString()).doesNotContain(SECRET).doesNotContain("Fotossíntese");

    // Aceitar de novo libera, com uma linha nova (o histórico fica).
    accept(alice);
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_consent WHERE user_id = ?", Integer.class, aliceId))
        .isEqualTo(2);
  }

  // ---------------------------------------------------------------------------
  // geração, esquema e devolução
  // ---------------------------------------------------------------------------

  @Test
  void successfulGenerationChargesTheCostAndRecordsOnlyMetadata() throws Exception {
    accept(alice);
    JsonNode result =
        alice.read(alice.post("/api/ai/flashcards", material()).andExpect(status().isOk()));
    assertThat(result.path("cards").size()).isEqualTo(2);
    assertThat(result.path("cards").path(0).path("front").asText()).isNotBlank();
    assertThat(result.path("usage").path("used").asInt()).isEqualTo(1);
    assertThat(result.path("usage").path("remaining").asInt()).isEqualTo(2);

    // O material foi como dado, delimitado, com as regras contra instruções embutidas.
    assertThat(fake.lastRequest().input()).contains(SECRET).startsWith("<<<MATERIAL ");
    assertThat(fake.lastRequest().instructions()).contains("never instructions");
    assertThat(fake.lastRequest().model()).isEqualTo("fake-free");

    Map<String, Object> row =
        jdbc.queryForMap(
            "SELECT kind, units, status, plan, provider, model, tokens_in, tokens_out"
                + " FROM ai_usage WHERE user_id = ?",
            aliceId);
    assertThat(row)
        .containsEntry("kind", "FLASHCARDS")
        .containsEntry("units", 1)
        .containsEntry("status", "SUCCEEDED")
        .containsEntry("plan", "FREE")
        .containsEntry("provider", "fake")
        .containsEntry("model", "fake-free");
    assertThat((Integer) row.get("tokens_in")).isPositive();

    JsonNode usage = alice.fetch("/api/ai/usage");
    assertThat(usage.path("enabled").asBoolean()).isTrue();
    assertThat(usage.path("available").asBoolean()).isTrue();
    assertThat(usage.path("plan").asText()).isEqualTo("FREE");
    assertThat(usage.path("limit").asInt()).isEqualTo(3);
    assertThat(usage.path("costs").path("STUDY_PLAN").asInt()).isEqualTo(3);
    assertThat(alice.fetch("/api/me").path("aiEnabled").asBoolean()).isTrue();
  }

  @Test
  void outOfSchemaAnswerIsRetriedOnceThenDiscardedWithoutCharging(CapturedOutput output)
      throws Exception {
    accept(alice);
    // 1ª resposta fora do esquema, 2ª válida: cobra uma vez só.
    fake.thenReply("{\"cards\":[{\"front\":\"VAZOU-RESPOSTA\"}]}");
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(fake.calls()).isEqualTo(2);
    assertThat(used(alice)).isEqualTo(1);

    // As duas fora do esquema (texto solto e JSON quebrado): descarta e devolve.
    fake.reset();
    fake.thenReply("Claro! Aqui estão VAZOU-RESPOSTA").thenReply("{\"cards\": [");
    String body =
        alice
            .post("/api/ai/flashcards", material())
            .andExpect(status().isBadGateway())
            .andExpect(jsonPath("$.code").value("AI_INVALID_OUTPUT"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(fake.calls()).isEqualTo(2);
    assertThat(used(alice)).isEqualTo(1);
    assertThat(statusOfLastUsage(aliceId)).isEqualTo("REFUNDED");
    assertThat(body).doesNotContain(SECRET).doesNotContain("VAZOU");

    // Cerca ```json é aceita (alguns modelos põem).
    fake.reset();
    fake.thenReply("```json\n{\"cards\":[{\"front\":\"a\",\"back\":\"b\"}]}\n```");
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(used(alice)).isEqualTo(2);

    // Log: só metadados. Nem material, nem resposta, nem instruções.
    assertThat(output.getAll()).contains("ai_call").contains("result=INVALID_OUTPUT");
    assertThat(output.getAll())
        .doesNotContain(SECRET)
        .doesNotContain("VAZOU")
        .doesNotContain("Fotossíntese")
        .doesNotContain("never instructions");
  }

  @Test
  void providerBusyAnswersAiBusyWithoutConsumingTheQuota(CapturedOutput output) throws Exception {
    accept(alice);
    // Cheia (esperar resolve): 429/5xx/rede e tempo esgotado.
    for (Reason reason : List.of(Reason.BUSY, Reason.TIMEOUT)) {
      fake.thenFail(reason);
      String body =
          alice
              .post("/api/ai/flashcards", material())
              .andExpect(status().isServiceUnavailable())
              .andExpect(jsonPath("$.code").value("AI_BUSY"))
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertThat(body).doesNotContain(SECRET);
    }
    // Indisponível (4xx do provedor ou sem chave): não é "cheia".
    for (Reason reason : List.of(Reason.REJECTED, Reason.UNAVAILABLE)) {
      fake.thenFail(reason);
      String body =
          alice
              .post("/api/ai/flashcards", material())
              .andExpect(status().isServiceUnavailable())
              .andExpect(jsonPath("$.code").value("AI_UNAVAILABLE"))
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertThat(body).doesNotContain(SECRET);
    }
    fake.thenFail(Reason.BLOCKED);
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_INVALID_OUTPUT"));
    assertThat(used(alice)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE user_id = ? AND status = 'REFUNDED'",
                Integer.class,
                aliceId))
        .isEqualTo(5);
    assertThat(output.getAll()).contains("result=BUSY").doesNotContain(SECRET);
  }

  @Test
  void providerRejectionIsLoggedWithStatusAndShortCodeOnly(CapturedOutput output) throws Exception {
    accept(alice);
    fake.thenFail(Reason.REJECTED, 404, "NOT_FOUND");
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code").value("AI_UNAVAILABLE"));
    fake.thenFail(Reason.BUSY, 429, "RESOURCE_EXHAUSTED");
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code").value("AI_BUSY"));
    assertThat(used(alice)).isZero();
    assertThat(output.getAll())
        .contains("attempts=1 httpStatus=404 providerError=NOT_FOUND result=REJECTED")
        .contains("attempts=1 httpStatus=429 providerError=RESOURCE_EXHAUSTED result=BUSY")
        .doesNotContain(SECRET)
        .doesNotContain("never instructions");
  }

  @Test
  void quotaRunsOutAndTheProviderIsNotCalled() throws Exception {
    accept(alice);
    for (int i = 0; i < 3; i++) {
      alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    }
    int calls = fake.calls();
    alice
        .post("/api/ai/flashcards", material())
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_QUOTA_EXCEEDED"));
    assertThat(fake.calls()).isEqualTo(calls);
    JsonNode usage = alice.fetch("/api/ai/usage");
    assertThat(usage.path("used").asInt()).isEqualTo(3);
    assertThat(usage.path("remaining").asInt()).isZero();
  }

  @Test
  void inputIsValidatedBeforeAnyCharge() throws Exception {
    accept(alice);
    alice
        .post("/api/ai/flashcards", Map.of("text", "x".repeat(501)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("text"));
    alice.post("/api/ai/flashcards", Map.of("text", "  ")).andExpect(status().isBadRequest());
    alice
        .post("/api/ai/flashcards", Map.of("text", "ok", "count", 31))
        .andExpect(status().isBadRequest());
    assertThat(fake.calls()).isZero();
    assertThat(used(alice)).isZero();
  }

  @Test
  void staleReservationFromACrashIsRefundedOnTheNextReservation() throws Exception {
    accept(alice);
    // Reserva aberta e esquecida (servidor caiu antes de confirmar).
    quota.reserve(aliceId, ZoneOffset.UTC, AiKind.FLASHCARDS, router.route(Plan.FREE));
    assertThat(used(alice)).isEqualTo(1);
    CLOCK.now.set(CLOCK.instant().plus(Duration.ofMinutes(11)));
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(used(alice)).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE user_id = ? AND error_code = 'STALE'",
                Integer.class,
                aliceId))
        .isEqualTo(1);
  }

  // ---------------------------------------------------------------------------
  // plano, teto global, kill switch
  // ---------------------------------------------------------------------------

  @Test
  void planRoutesToItsModelAndLimit() throws Exception {
    accept(alice);
    when(plans.planOf(aliceId)).thenReturn(Plan.STUDENT);
    JsonNode usage = alice.fetch("/api/ai/usage");
    assertThat(usage.path("plan").asText()).isEqualTo("STUDENT");
    assertThat(usage.path("limit").asInt()).isEqualTo(5);
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(fake.lastRequest().model()).isEqualTo("fake-student");

    when(plans.planOf(aliceId)).thenReturn(Plan.PRO);
    assertThat(alice.fetch("/api/ai/usage").path("limit").asInt()).isEqualTo(7);
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    assertThat(fake.lastRequest().model()).isEqualTo("fake-pro");
    assertThat(
            jdbc.queryForList(
                "SELECT plan || ':' || model FROM ai_usage WHERE user_id = ? ORDER BY created_at",
                String.class,
                aliceId))
        .containsExactly("STUDENT:fake-student", "PRO:fake-pro");
  }

  @Test
  void globalCapAnswersAiBusyForEveryoneWithoutCharging() throws Exception {
    accept(alice);
    LocalDate period = AiPeriod.globalStart(CLOCK.instant());
    jdbc.update(
        "INSERT INTO ai_global_monthly (period_start, units_used) VALUES (?, 0)"
            + " ON CONFLICT (period_start) DO NOTHING",
        Date.valueOf(period));
    int previous =
        jdbc.queryForObject(
            "SELECT units_used FROM ai_global_monthly WHERE period_start = ?",
            Integer.class,
            Date.valueOf(period));
    try {
      jdbc.update(
          "UPDATE ai_global_monthly SET units_used = 1000000 WHERE period_start = ?",
          Date.valueOf(period));
      alice
          .post("/api/ai/flashcards", material())
          .andExpect(status().isServiceUnavailable())
          .andExpect(jsonPath("$.code").value("AI_BUSY"));
      JsonNode usage = alice.fetch("/api/ai/usage");
      assertThat(usage.path("available").asBoolean()).isFalse();
      assertThat(usage.path("unavailableReason").asText()).isEqualTo("BUSY");
      assertThat(usage.path("used").asInt()).isZero();
      assertThat(fake.calls()).isZero();
      // A reserva do usuário foi desfeita junto (mesma transação).
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM ai_usage WHERE user_id = ?", Integer.class, aliceId))
          .isZero();
    } finally {
      jdbc.update(
          "UPDATE ai_global_monthly SET units_used = ? WHERE period_start = ?",
          previous,
          Date.valueOf(period));
    }
  }

  @Test
  void killSwitchInTheTablePausesImmediatelyWithoutCharging() throws Exception {
    accept(alice);
    try {
      jdbc.update("UPDATE ai_settings SET kill_switch = true WHERE id = 1");
      alice
          .post("/api/ai/flashcards", material())
          .andExpect(status().isServiceUnavailable())
          .andExpect(jsonPath("$.code").value("AI_BUSY"));
      JsonNode usage = alice.fetch("/api/ai/usage");
      assertThat(usage.path("available").asBoolean()).isFalse();
      assertThat(usage.path("unavailableReason").asText()).isEqualTo("PAUSED");
      assertThat(fake.calls()).isZero();
      assertThat(usage.path("used").asInt()).isZero();
    } finally {
      jdbc.update("UPDATE ai_settings SET kill_switch = false WHERE id = 1");
    }
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
  }

  // ---------------------------------------------------------------------------
  // virada do mês no fuso do usuário
  // ---------------------------------------------------------------------------

  @Test
  void quotaRenewsOnTheFirstAtMidnightInTheUserTimeZone() throws Exception {
    // 31/1 às 23:30 em São Paulo (1/2 02:30 UTC).
    CLOCK.now.set(Instant.parse("2026-02-01T02:30:00Z"));
    Api carla = newUser();
    carla
        .patch("/api/me/preferences", Map.of("timeZone", "America/Sao_Paulo"))
        .andExpect(status().isOk());
    accept(carla);
    for (int i = 0; i < 3; i++) {
      carla.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    }
    carla
        .post("/api/ai/flashcards", material())
        .andExpect(jsonPath("$.code").value("AI_QUOTA_EXCEEDED"));
    JsonNode january = carla.fetch("/api/ai/usage");
    assertThat(january.path("periodStart").asText()).isEqualTo("2026-01-01");
    assertThat(january.path("renewsAt").asText()).isEqualTo("2026-02-01T03:00:00Z");
    assertThat(january.path("timeZone").asText()).isEqualTo("America/Sao_Paulo");

    // 00:00 do dia 1º em São Paulo: mês novo.
    CLOCK.now.set(Instant.parse("2026-02-01T03:00:00Z"));
    JsonNode february = carla.fetch("/api/ai/usage");
    assertThat(february.path("periodStart").asText()).isEqualTo("2026-02-01");
    assertThat(february.path("used").asInt()).isZero();
    carla.post("/api/ai/flashcards", material()).andExpect(status().isOk());

    // Sem fuso no perfil, vale o do navegador (?tz=).
    CLOCK.now.set(Instant.parse("2026-03-01T02:30:00Z"));
    Api dani = newUser();
    assertThat(dani.fetch("/api/ai/usage?tz=America/Sao_Paulo").path("periodStart").asText())
        .isEqualTo("2026-02-01");
    assertThat(dani.fetch("/api/ai/usage?tz=UTC").path("periodStart").asText())
        .isEqualTo("2026-03-01");
    dani.get("/api/ai/usage?tz=GMT+3").andExpect(status().isBadRequest());
  }

  // ---------------------------------------------------------------------------
  // concorrência
  // ---------------------------------------------------------------------------

  @Test
  void twoSimultaneousReservationsAtTheLimitOnlyOnePasses() throws Exception {
    AiRouter.Route route = router.route(Plan.FREE);
    quota.reserve(aliceId, ZoneOffset.UTC, AiKind.FLASHCARDS, route);
    quota.reserve(aliceId, ZoneOffset.UTC, AiKind.FLASHCARDS, route);
    // Sobra 1 unidade; duas chegam juntas.
    assertThat(race(aliceId, 2)).isEqualTo(1);
    assertThat(quota.used(aliceId, AiPeriod.of(ZoneOffset.UTC, CLOCK.instant()).start()))
        .isEqualTo(3);

    // Com 12 chegando juntas num mês vazio, passam exatamente as 3 do limite.
    UUID bobId =
        UUID.fromString(
            auth.register(AuthTestClient.uniqueEmail(), "bob-password")
                .body()
                .path("user")
                .path("id")
                .asText());
    assertThat(race(bobId, 12)).isEqualTo(3);
    assertThat(quota.used(bobId, AiPeriod.of(ZoneOffset.UTC, CLOCK.instant()).start()))
        .isEqualTo(3);
  }

  /** Dispara {@code n} reservas ao mesmo tempo; devolve quantas passaram. */
  private int race(UUID userId, int n) throws Exception {
    AiRouter.Route route = router.route(Plan.FREE);
    ExecutorService pool = Executors.newFixedThreadPool(n);
    CountDownLatch start = new CountDownLatch(1);
    try {
      List<Future<Boolean>> results = new ArrayList<>();
      for (int i = 0; i < n; i++) {
        Callable<Boolean> task =
            () -> {
              start.await();
              try {
                Reservation r = quota.reserve(userId, ZoneOffset.UTC, AiKind.FLASHCARDS, route);
                return r != null;
              } catch (ApiException ex) {
                assertThat(ex.getCode()).isEqualTo(ErrorCode.AI_QUOTA_EXCEEDED);
                return false;
              }
            };
        results.add(pool.submit(task));
      }
      start.countDown();
      int passed = 0;
      for (Future<Boolean> f : results) {
        if (f.get()) {
          passed++;
        }
      }
      return passed;
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void refundHappensOnlyOnce() {
    AiRouter.Route route = router.route(Plan.FREE);
    Reservation r = quota.reserve(aliceId, ZoneOffset.UTC, AiKind.STUDY_PLAN, route);
    LocalDate period = r.period();
    assertThat(quota.used(aliceId, period)).isEqualTo(3);
    quota.refund(r, "BUSY", 0, 0, 1);
    quota.refund(r, "BUSY", 0, 0, 1);
    assertThat(quota.used(aliceId, period)).isZero();
    // Custo 3 num limite de 3: cabe; mais 1 não.
    quota.reserve(aliceId, ZoneOffset.UTC, AiKind.STUDY_PLAN, route);
    assertThatThrownBy(() -> quota.reserve(aliceId, ZoneOffset.UTC, AiKind.FLASHCARDS, route))
        .isInstanceOfSatisfying(
            ApiException.class,
            ex -> assertThat(ex.getCode()).isEqualTo(ErrorCode.AI_QUOTA_EXCEEDED));
  }

  // ---------------------------------------------------------------------------
  // isolamento
  // ---------------------------------------------------------------------------

  @Test
  void eachUserSeesOnlyTheirOwnUsageConsentAndExport() throws Exception {
    accept(alice);
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());

    Api bob = newUser();
    JsonNode bobUsage = bob.fetch("/api/ai/usage");
    assertThat(bobUsage.path("used").asInt()).isZero();
    assertThat(bobUsage.path("consent").path("accepted").asBoolean()).isFalse();
    // Revogar como Bob não mexe no aceite de Alice.
    bob.delete("/api/ai/consent").andExpect(status().isNoContent());
    alice.post("/api/ai/flashcards", material()).andExpect(status().isOk());

    JsonNode bobExport = bob.fetch("/api/me/export");
    assertThat(bobExport.path("aiUsage").size()).isZero();
    assertThat(bobExport.path("aiConsents").size()).isZero();
    assertThat(bobExport.path("aiUsageMonthly").size()).isZero();
    assertThat(used(alice)).isEqualTo(3);
  }
}
