package com.stackstudy.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Planos e assinatura (Fase 22) contra um Stripe FALSO ({@link FakeStripe}): checkout com o preço e
 * o usuário certos, webhook (assinatura, repetição, ordem), trocar/cancelar/retomar, carência de
 * pagamento falho, queda para Grátis com dados só leitura, limites que mudam com o plano, front sem
 * poder de decidir o plano, isolamento e exclusão de conta.
 */
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(
    properties = {
      "stackstudy.billing.enabled=true",
      "stackstudy.billing.stripe.secret-key=" + FakeStripe.SECRET_KEY,
      "stackstudy.billing.stripe.webhook-secret=" + FakeStripe.WEBHOOK_SECRET,
      "stackstudy.billing.stripe.prices.student-monthly=price_student_month",
      "stackstudy.billing.stripe.prices.student-yearly=price_student_year",
      "stackstudy.billing.stripe.prices.pro-monthly=price_pro_month",
      "stackstudy.billing.stripe.prices.pro-yearly=price_pro_year",
      "stackstudy.billing.grace-period=P7D",
      // Espaço pequeno no Grátis para testar a queda (2 KB).
      "stackstudy.billing.plans.free.storage=2KB",
      "stackstudy.signup.app-url=http://app.test",
      "stackstudy.ai.enabled=true",
      "stackstudy.ai.open-to-all=true",
      "stackstudy.ai.plans.free.provider=fake",
      "stackstudy.ai.plans.student.provider=fake",
      "stackstudy.ai.plans.pro.provider=fake",
      "stackstudy.security.jwt.access-token-ttl=P1D",
      "spring.test.mockmvc.print=none",
    })
class BillingIntegrationTest extends IntegrationTest {

  @DynamicPropertySource
  static void fakeStripe(DynamicPropertyRegistry registry) {
    registry.add("stackstudy.billing.stripe.api-base", FakeStripe::baseUrl);
  }

  private static final AtomicInteger EVENTS = new AtomicInteger();

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  private Api alice;
  private UUID aliceId;

  @BeforeEach
  void setUp() throws Exception {
    FakeStripe.failNext = false;
    AuthTestClient.Session s =
        new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "senha-forte-123");
    alice = new Api(mvc, json, s);
    aliceId = UUID.fromString(s.body().path("user").path("id").asText());
  }

  private JsonNode sub(Api api) throws Exception {
    return api.fetch("/api/billing/subscription");
  }

  private String customerOf(UUID userId) {
    return jdbc.queryForObject(
        "SELECT stripe_customer_id FROM subscriptions WHERE user_id = ?", String.class, userId);
  }

  /** Checkout + pagamento no Stripe falso + webhook: o usuário passa a ter a assinatura. */
  private FakeStripe.Sub subscribe(Api api, UUID userId, String plan, String interval, String price)
      throws Exception {
    api.post("/api/billing/checkout", Map.of("plan", plan, "interval", interval))
        .andExpect(status().isOk());
    FakeStripe.Sub s = FakeStripe.subscribe(customerOf(userId), price);
    webhook("checkout.session.completed", Instant.now(), "{\"subscription\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    return s;
  }

  private ResultActions webhook(String type, Instant created, String object) throws Exception {
    return webhook(
        "evt_" + EVENTS.incrementAndGet() + "_" + UUID.randomUUID(), type, created, object);
  }

  private ResultActions webhook(String id, String type, Instant created, String object)
      throws Exception {
    String payload =
        "{\"id\":\""
            + id
            + "\",\"type\":\""
            + type
            + "\",\"created\":"
            + created.getEpochSecond()
            + ",\"data\":{\"object\":"
            + object
            + "}}";
    return mvc.perform(
        post("/api/billing/webhook")
            .contentType(MediaType.APPLICATION_JSON)
            .header(
                "Stripe-Signature",
                StripeSignature.header(payload, FakeStripe.WEBHOOK_SECRET, Instant.now()))
            .content(payload));
  }

  private ResultActions subEvent(String type, FakeStripe.Sub s, Instant created) throws Exception {
    return webhook(type, created, "{\"id\":\"" + s.id + "\"}");
  }

  // -------------------------------------------------------------------------

  @Test
  void checkoutUsesTheServerPriceAndThisUserAndThePlanComesOnlyFromTheWebhook() throws Exception {
    // Campos a mais (preço, cliente, usuário) vindos do front são ignorados.
    JsonNode redirect =
        alice.read(
            alice
                .post(
                    "/api/billing/checkout",
                    Map.of(
                        "plan", "STUDENT",
                        "interval", "MONTH",
                        "price", "price_pro_year",
                        "customerId", "cus_de_outro",
                        "userId", UUID.randomUUID().toString()))
                .andExpect(status().isOk()));
    assertThat(redirect.path("url").asText()).startsWith("https://checkout.stripe.test/");
    FakeStripe.Call session = FakeStripe.calls("POST", "/v1/checkout/sessions").getLast();
    assertThat(session.form().get("line_items[0][price]")).isEqualTo("price_student_month");
    assertThat(session.form().get("customer")).isEqualTo(customerOf(aliceId));
    assertThat(session.form().get("client_reference_id")).isEqualTo(aliceId.toString());
    assertThat(session.form().get("mode")).isEqualTo("subscription");
    assertThat(session.form().get("success_url"))
        .isEqualTo("http://app.test/plano/assinatura?checkout=success");

    // Voltar do checkout não muda nada: só o webhook.
    assertThat(sub(alice).path("plan").asText()).isEqualTo("FREE");
    assertThat(alice.fetch("/api/ai/usage?tz=UTC").path("limit").asInt()).isEqualTo(10);
    assertThat(alice.fetch("/api/ai/material/config").path("maxBytes").asLong())
        .isEqualTo(5L * 1024 * 1024);

    FakeStripe.Sub s = FakeStripe.subscribe(customerOf(aliceId), "price_student_month");
    webhook("checkout.session.completed", Instant.now(), "{\"subscription\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    JsonNode view = sub(alice);
    assertThat(view.path("plan").asText()).isEqualTo("STUDENT");
    assertThat(view.path("state").asText()).isEqualTo("ACTIVE");
    assertThat(view.path("interval").asText()).isEqualTo("MONTH");
    assertThat(view.path("priceCents").asLong()).isEqualTo(1990);
    assertThat(view.path("usage").path("aiLimit").asInt()).isEqualTo(60);
    // Limites de IA e de arquivo seguem o plano.
    assertThat(alice.fetch("/api/ai/usage?tz=UTC").path("limit").asInt()).isEqualTo(60);
    assertThat(alice.fetch("/api/ai/material/config").path("maxBytes").asLong())
        .isEqualTo(20L * 1024 * 1024);
    // Já assinante: checkout de novo = 409 (use "trocar").
    alice
        .post("/api/billing/checkout", Map.of("plan", "PRO", "interval", "MONTH"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("BILLING_ALREADY_SUBSCRIBED"));
    // Grátis não é "comprável".
    alice
        .post("/api/billing/checkout", Map.of("plan", "FREE", "interval", "MONTH"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void invalidSignatureIsRejectedAndRepeatedEventsAreIgnored(CapturedOutput output)
      throws Exception {
    alice.post("/api/billing/checkout", Map.of("plan", "PRO", "interval", "MONTH"));
    FakeStripe.Sub s = FakeStripe.subscribe(customerOf(aliceId), "price_pro_month");
    String payload =
        "{\"id\":\"evt_forjado\",\"type\":\"customer.subscription.updated\",\"created\":"
            + Instant.now().getEpochSecond()
            + ",\"data\":{\"object\":{\"id\":\""
            + s.id
            + "\"}}}";
    for (String signature :
        new String[] {
          StripeSignature.header(payload, "whsec_errado", Instant.now()),
          StripeSignature.header(
              payload, FakeStripe.WEBHOOK_SECRET, Instant.now().minusSeconds(900)),
          "t=1,v1=00",
        }) {
      mvc.perform(
              post("/api/billing/webhook")
                  .contentType(MediaType.APPLICATION_JSON)
                  .header("Stripe-Signature", signature)
                  .content(payload))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("BILLING_INVALID_SIGNATURE"));
    }
    mvc.perform(
            post("/api/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(payload))
        .andExpect(status().isBadRequest());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("FREE");
    assertThat(jdbc.queryForList("SELECT 1 FROM billing_events WHERE event_id = 'evt_forjado'"))
        .isEmpty();

    String id = "evt_repetido_" + UUID.randomUUID();
    int reads = FakeStripe.calls("GET", "/v1/subscriptions/" + s.id).size();
    webhook(id, "customer.subscription.updated", Instant.now(), "{\"id\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("PRO");
    // O Stripe reenviou o mesmo evento: nada muda (nem relê a assinatura).
    s.status = "canceled";
    webhook(id, "customer.subscription.updated", Instant.now(), "{\"id\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("PRO");
    assertThat(FakeStripe.calls("GET", "/v1/subscriptions/" + s.id)).hasSize(reads + 1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM billing_events WHERE event_id = ?", Integer.class, id))
        .isEqualTo(1);
    // Segredos e IDs do Stripe nunca no log.
    assertThat(output.getAll())
        .doesNotContain(FakeStripe.SECRET_KEY)
        .doesNotContain(FakeStripe.WEBHOOK_SECRET)
        .doesNotContain(customerOf(aliceId));
  }

  @Test
  void eventsOutOfOrderDoNotCorruptThePlan() throws Exception {
    FakeStripe.Sub first = subscribe(alice, aliceId, "STUDENT", "MONTH", "price_student_month");
    Instant t0 = Instant.now();
    // Cancelado de vez no Stripe; o "deleted" chega antes de um "updated" mais antigo.
    first.status = "canceled";
    subEvent("customer.subscription.deleted", first, t0.plusSeconds(10)).andExpect(status().isOk());
    subEvent("customer.subscription.updated", first, t0.minusSeconds(60))
        .andExpect(status().isOk());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("FREE");

    // Assina de novo (outra assinatura); um evento atrasado da antiga não derruba a nova.
    FakeStripe.Sub second = subscribe(alice, aliceId, "PRO", "YEAR", "price_pro_year");
    subEvent("customer.subscription.deleted", first, t0.plusSeconds(20)).andExpect(status().isOk());
    webhook("invoice.payment_failed", t0.plusSeconds(30), "{\"subscription\":\"" + first.id + "\"}")
        .andExpect(status().isOk());
    JsonNode view = sub(alice);
    assertThat(view.path("plan").asText()).isEqualTo("PRO");
    assertThat(view.path("interval").asText()).isEqualTo("YEAR");
    assertThat(view.path("priceCents").asLong()).isEqualTo(42000);
    assertThat(second.status).isEqualTo("active");
  }

  @Test
  void upgradeNowDowngradeAtRenewalCancelAndResume() throws Exception {
    FakeStripe.Sub s = subscribe(alice, aliceId, "STUDENT", "MONTH", "price_student_month");

    // Upgrade na mesma periodicidade: troca já, com cobrança proporcional.
    JsonNode up =
        alice.read(
            alice
                .post("/api/billing/change", Map.of("plan", "PRO", "interval", "MONTH"))
                .andExpect(status().isOk()));
    assertThat(up.path("immediate").asBoolean()).isTrue();
    FakeStripe.Call change = FakeStripe.calls("POST", "/v1/subscriptions/" + s.id).getLast();
    assertThat(change.form().get("items[0][price]")).isEqualTo("price_pro_month");
    assertThat(change.form().get("proration_behavior")).isEqualTo("always_invoice");
    // Só o webhook muda o plano.
    assertThat(sub(alice).path("plan").asText()).isEqualTo("STUDENT");
    subEvent("customer.subscription.updated", s, Instant.now()).andExpect(status().isOk());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("PRO");

    // Downgrade: agendado para a renovação (o plano atual continua).
    JsonNode down =
        alice.read(
            alice
                .post("/api/billing/change", Map.of("plan", "STUDENT", "interval", "MONTH"))
                .andExpect(status().isOk()));
    assertThat(down.path("immediate").asBoolean()).isFalse();
    assertThat(s.schedule).isNotNull();
    FakeStripe.Call phases =
        FakeStripe.calls("POST", "/v1/subscription_schedules/" + s.schedule).getLast();
    assertThat(phases.form().get("phases[0][items][0][price]")).isEqualTo("price_pro_month");
    assertThat(phases.form().get("phases[1][items][0][price]")).isEqualTo("price_student_month");
    JsonNode pending = sub(alice);
    assertThat(pending.path("plan").asText()).isEqualTo("PRO");
    assertThat(pending.path("pendingPlan").asText()).isEqualTo("STUDENT");
    // Renovou: o Stripe aplicou a fase nova.
    s.price = "price_student_month";
    s.schedule = null;
    subEvent("customer.subscription.updated", s, Instant.now()).andExpect(status().isOk());
    JsonNode renewed = sub(alice);
    assertThat(renewed.path("plan").asText()).isEqualTo("STUDENT");
    assertThat(renewed.path("pendingPlan").isMissingNode() || renewed.path("pendingPlan").isNull())
        .isTrue();

    // Trocar para o anual também vale na renovação.
    assertThat(
            alice
                .read(
                    alice.post(
                        "/api/billing/change", Map.of("plan", "STUDENT", "interval", "YEAR")))
                .path("immediate")
                .asBoolean())
        .isFalse();

    // Cancelar: continua até o fim do período; a troca agendada é desfeita.
    alice.post("/api/billing/cancel").andExpect(status().isAccepted());
    assertThat(s.cancelAtPeriodEnd).isTrue();
    assertThat(s.schedule).isNull();
    subEvent("customer.subscription.updated", s, Instant.now()).andExpect(status().isOk());
    JsonNode canceling = sub(alice);
    assertThat(canceling.path("state").asText()).isEqualTo("CANCELING");
    assertThat(canceling.path("plan").asText()).isEqualTo("STUDENT");
    assertThat(canceling.path("currentPeriodEnd").asText()).isNotBlank();
    alice
        .post("/api/billing/change", Map.of("plan", "STUDENT", "interval", "YEAR"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("BILLING_RESUME_FIRST"));

    // Retomar.
    alice.post("/api/billing/resume").andExpect(status().isAccepted());
    subEvent("customer.subscription.updated", s, Instant.now()).andExpect(status().isOk());
    assertThat(sub(alice).path("state").asText()).isEqualTo("ACTIVE");
    alice.post("/api/billing/resume").andExpect(status().isConflict());

    // Portal do Cliente: só a URL (forma de pagamento e recibos no Stripe).
    assertThat(alice.read(alice.post("/api/billing/portal")).path("url").asText())
        .startsWith("https://billing.stripe.test/");
  }

  @Test
  void failedPaymentKeepsThePlanDuringGraceThenFree() throws Exception {
    FakeStripe.Sub s = subscribe(alice, aliceId, "STUDENT", "MONTH", "price_student_month");
    s.status = "past_due";
    webhook("invoice.payment_failed", Instant.now(), "{\"subscription\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    JsonNode due = sub(alice);
    assertThat(due.path("state").asText()).isEqualTo("PAST_DUE");
    assertThat(due.path("plan").asText()).isEqualTo("STUDENT");
    Instant grace = Instant.parse(due.path("graceUntil").asText());
    assertThat(grace).isAfter(Instant.now().plusSeconds(6 * 86400));
    // Outro aviso de falha não estende a carência.
    webhook("invoice.payment_failed", Instant.now(), "{\"subscription\":\"" + s.id + "\"}");
    assertThat(Instant.parse(sub(alice).path("graceUntil").asText())).isEqualTo(grace);

    // A carência passou (sem job: calculado na leitura).
    jdbc.update(
        "UPDATE subscriptions SET grace_until = now() - interval '1 minute' WHERE user_id = ?",
        aliceId);
    JsonNode over = sub(alice);
    assertThat(over.path("plan").asText()).isEqualTo("FREE");
    assertThat(over.path("state").asText()).isEqualTo("GRACE_OVER");
    assertThat(alice.fetch("/api/ai/usage?tz=UTC").path("limit").asInt()).isEqualTo(10);

    // Pagou: volta tudo.
    s.status = "active";
    webhook("invoice.paid", Instant.now(), "{\"subscription\":\"" + s.id + "\"}")
        .andExpect(status().isOk());
    JsonNode paid = sub(alice);
    assertThat(paid.path("plan").asText()).isEqualTo("STUDENT");
    assertThat(paid.path("graceUntil").isMissingNode() || paid.path("graceUntil").isNull())
        .isTrue();
  }

  @Test
  void droppingToFreeKeepsDataReadOnlyAndExportableAndUpgradingGivesItBack() throws Exception {
    FakeStripe.Sub s = subscribe(alice, aliceId, "PRO", "MONTH", "price_pro_month");
    String big = "Texto de estudo. ".repeat(200); // ~3,4 KB (> 2 KB do Grátis)
    String noteId =
        alice
            .create("/api/notes", Map.of("title", "Resumo grande", "bodyMd", big))
            .path("id")
            .asText();
    // Antes de cancelar, a tela já mostra o que ficaria só leitura no Grátis.
    JsonNode active = sub(alice);
    assertThat(active.path("readOnly").path("notes").asBoolean()).isFalse();
    assertThat(active.path("onFree").path("notes").asBoolean()).isTrue();

    s.status = "canceled";
    subEvent("customer.subscription.deleted", s, Instant.now()).andExpect(status().isOk());
    JsonNode free = sub(alice);
    assertThat(free.path("plan").asText()).isEqualTo("FREE");
    assertThat(free.path("readOnly").path("notes").asBoolean()).isTrue();

    long version = alice.fetch("/api/notes/" + noteId).path("version").asLong();
    alice
        .put(
            "/api/notes/" + noteId,
            Map.of("title", "Resumo grande", "bodyMd", big + "mais", "version", version))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PLAN_LIMIT_READ_ONLY"));
    alice
        .post("/api/notes", Map.of("title", "Outra", "bodyMd", "x"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PLAN_LIMIT_READ_ONLY"));
    // Nada foi apagado: lê e exporta.
    assertThat(alice.fetch("/api/notes/" + noteId).path("bodyMd").asText()).isEqualTo(big);
    assertThat(alice.fetch("/api/me/export").path("notes").toString()).contains("Resumo grande");

    // Assinar de novo devolve a escrita.
    subscribe(alice, aliceId, "STUDENT", "MONTH", "price_student_month");
    alice
        .put(
            "/api/notes/" + noteId,
            Map.of("title", "Resumo grande", "bodyMd", big + "mais", "version", version))
        .andExpect(status().isOk());
  }

  @Test
  void theFrontCannotForceAPlanAndOtherUsersSeeNothing() throws Exception {
    // Sem assinatura: trocar, cancelar, retomar e portal = 409.
    alice
        .post("/api/billing/change", Map.of("plan", "PRO", "interval", "MONTH"))
        .andExpect(status().isConflict());
    alice.post("/api/billing/cancel").andExpect(status().isConflict());
    alice.post("/api/billing/portal").andExpect(status().isConflict());
    // Campos de plano no perfil são ignorados.
    alice.put("/api/me/profile", Map.of("name", "Alice", "plan", "PRO", "role", "ADMIN"));
    assertThat(sub(alice).path("plan").asText()).isEqualTo("FREE");

    subscribe(alice, aliceId, "PRO", "MONTH", "price_pro_month");
    Api bob =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json)
                .register(AuthTestClient.uniqueEmail(), "senha-forte-123"));
    // Bob só vê o dele (Grátis) e não tem conta no Stripe.
    assertThat(sub(bob).path("plan").asText()).isEqualTo("FREE");
    bob.post("/api/billing/cancel").andExpect(status().isConflict());
    bob.post("/api/billing/portal").andExpect(status().isConflict());
    assertThat(sub(alice).path("plan").asText()).isEqualTo("PRO");
    // Catálogo é público e sem dado pessoal.
    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                "/api/billing/plans"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.billingAvailable").value(true))
        .andExpect(jsonPath("$.provisional").value(true))
        .andExpect(jsonPath("$.plans[1].monthlyCents").value(1990))
        .andExpect(jsonPath("$.plans[2].aiGenerations").value(200));
  }

  @Test
  void deletingTheAccountCancelsInStripeFirstAndExportHasBillingData() throws Exception {
    FakeStripe.Sub s = subscribe(alice, aliceId, "STUDENT", "MONTH", "price_student_month");
    JsonNode export = alice.fetch("/api/me/export");
    assertThat(export.path("subscription").toString()).contains("STUDENT");
    assertThat(export.path("billingEvents").size()).isGreaterThanOrEqualTo(1);
    String email =
        jdbc.queryForObject("SELECT email FROM users WHERE id = ?", String.class, aliceId);

    // Stripe fora do ar: a conta NÃO é apagada (não cobrar uma conta que deixou de existir).
    FakeStripe.failNext = true;
    alice
        .delete("/api/me", Map.of("email", email, "currentPassword", "senha-forte-123"))
        .andExpect(status().isServiceUnavailable());
    assertThat(jdbc.queryForList("SELECT 1 FROM users WHERE id = ?", aliceId)).hasSize(1);

    alice
        .delete("/api/me", Map.of("email", email, "currentPassword", "senha-forte-123"))
        .andExpect(status().isNoContent());
    assertThat(s.status).isEqualTo("canceled");
    assertThat(jdbc.queryForList("SELECT 1 FROM subscriptions WHERE user_id = ?", aliceId))
        .isEmpty();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM billing_events WHERE user_id = ?", Integer.class, aliceId))
        .isZero();
  }
}
