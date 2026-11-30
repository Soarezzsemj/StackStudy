package com.stackstudy.billing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Chamadas à API do Stripe por HTTPS (formulário), sem SDK: só as que o app usa. A chave secreta
 * vai no cabeçalho e nunca para log; a versão da API é fixa (o formato dos objetos lidos aqui).
 * Qualquer falha vira {@link StripeException} sem o corpo da resposta.
 */
@Component
public class StripeClient {

  /** O que o app lê de uma assinatura do Stripe. */
  public record StripeSubscription(
      String id,
      String customer,
      String status,
      String priceId,
      String itemId,
      Instant currentPeriodStart,
      Instant currentPeriodEnd,
      boolean cancelAtPeriodEnd,
      String scheduleId) {
    @Override
    public String toString() {
      return "StripeSubscription[status=" + status + "]";
    }
  }

  public record Session(String id, String url) {}

  public static class StripeException extends RuntimeException {
    StripeException(String message) {
      super(message);
    }
  }

  private final BillingProperties properties;
  private final ObjectMapper json;
  private final RestClient http = RestClient.create();

  public StripeClient(BillingProperties properties, ObjectMapper json) {
    this.properties = properties;
    this.json = json;
  }

  public String createCustomer(String email, UUID userId) {
    Map<String, String> form = new LinkedHashMap<>();
    form.put("email", email);
    form.put("metadata[user_id]", userId.toString());
    return post("/v1/customers", form, "customer-" + userId).path("id").asText();
  }

  /** Checkout hospedado (modo assinatura): o cartão é digitado só na página do Stripe. */
  public Session createCheckout(
      String customerId, String priceId, UUID userId, String successUrl, String cancelUrl) {
    Map<String, String> form = new LinkedHashMap<>();
    form.put("mode", "subscription");
    form.put("customer", customerId);
    form.put("line_items[0][price]", priceId);
    form.put("line_items[0][quantity]", "1");
    form.put("client_reference_id", userId.toString());
    form.put("metadata[user_id]", userId.toString());
    form.put("subscription_data[metadata][user_id]", userId.toString());
    form.put("success_url", successUrl);
    form.put("cancel_url", cancelUrl);
    JsonNode node = post("/v1/checkout/sessions", form, UUID.randomUUID().toString());
    return new Session(node.path("id").asText(), node.path("url").asText());
  }

  public StripeSubscription getSubscription(String id) {
    return subscription(get("/v1/subscriptions/" + id));
  }

  /** Upgrade imediato: troca o preço do item e cobra a diferença proporcional na hora. */
  public void changePriceNow(String subscriptionId, String itemId, String priceId) {
    Map<String, String> form = new LinkedHashMap<>();
    form.put("items[0][id]", itemId);
    form.put("items[0][price]", priceId);
    form.put("proration_behavior", "always_invoice");
    form.put("cancel_at_period_end", "false");
    post("/v1/subscriptions/" + subscriptionId, form, UUID.randomUUID().toString());
  }

  /**
   * Troca na renovação (downgrade ou outra periodicidade): agenda pelo Subscription Schedule do
   * Stripe (fase atual até o fim do período, depois o preço novo). Devolve o id do agendamento.
   */
  public String scheduleAtRenewal(StripeSubscription sub, String newPriceId) {
    String scheduleId = sub.scheduleId();
    if (scheduleId == null) {
      Map<String, String> create = new LinkedHashMap<>();
      create.put("from_subscription", sub.id());
      scheduleId =
          post("/v1/subscription_schedules", create, UUID.randomUUID().toString())
              .path("id")
              .asText();
    }
    Map<String, String> form = new LinkedHashMap<>();
    form.put("end_behavior", "release");
    form.put("phases[0][items][0][price]", sub.priceId());
    form.put("phases[0][items][0][quantity]", "1");
    form.put("phases[0][start_date]", Long.toString(sub.currentPeriodStart().getEpochSecond()));
    form.put("phases[0][end_date]", Long.toString(sub.currentPeriodEnd().getEpochSecond()));
    form.put("phases[1][items][0][price]", newPriceId);
    form.put("phases[1][items][0][quantity]", "1");
    form.put("phases[1][iterations]", "1");
    post("/v1/subscription_schedules/" + scheduleId, form, UUID.randomUUID().toString());
    return scheduleId;
  }

  /** Desfaz o agendamento (a assinatura continua como está). */
  public void releaseSchedule(String scheduleId) {
    post(
        "/v1/subscription_schedules/" + scheduleId + "/release",
        Map.of(),
        UUID.randomUUID().toString());
  }

  public void setCancelAtPeriodEnd(String subscriptionId, boolean cancel) {
    post(
        "/v1/subscriptions/" + subscriptionId,
        Map.of("cancel_at_period_end", Boolean.toString(cancel)),
        UUID.randomUUID().toString());
  }

  /** Cancela já (exclusão de conta). */
  public void cancelNow(String subscriptionId) {
    try {
      http.delete()
          .uri(properties.stripe().apiBase() + "/v1/subscriptions/" + subscriptionId)
          .headers(this::auth)
          .retrieve()
          .toBodilessEntity();
    } catch (RestClientException e) {
      throw new StripeException("Stripe request failed: DELETE subscription");
    }
  }

  /** Portal do Cliente: forma de pagamento e recibos ficam no Stripe. */
  public String portal(String customerId, String returnUrl) {
    Map<String, String> form = new LinkedHashMap<>();
    form.put("customer", customerId);
    form.put("return_url", returnUrl);
    return post("/v1/billing_portal/sessions", form, UUID.randomUUID().toString())
        .path("url")
        .asText();
  }

  // ---------------------------------------------------------------------------

  private JsonNode post(String path, Map<String, String> form, String idempotencyKey) {
    MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
    form.forEach(body::add);
    try {
      String raw =
          http.post()
              .uri(properties.stripe().apiBase() + path)
              .headers(this::auth)
              .header("Idempotency-Key", idempotencyKey)
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(body)
              .retrieve()
              .body(String.class);
      return json.readTree(raw == null ? "{}" : raw);
    } catch (RestClientException | java.io.IOException e) {
      // Só o caminho-modelo: a resposta pode ter dados da conta.
      throw new StripeException("Stripe request failed: POST " + template(path));
    }
  }

  private JsonNode get(String path) {
    try {
      String raw =
          http.get()
              .uri(properties.stripe().apiBase() + path)
              .headers(this::auth)
              .retrieve()
              .body(String.class);
      return json.readTree(raw == null ? "{}" : raw);
    } catch (RestClientException | java.io.IOException e) {
      throw new StripeException("Stripe request failed: GET " + template(path));
    }
  }

  private void auth(HttpHeaders headers) {
    headers.setBearerAuth(properties.stripe().secretKey());
    headers.set("Stripe-Version", properties.stripe().apiVersion());
  }

  private static String template(String path) {
    return path.replaceAll("/(sub|cus|cs|sub_sched|si|price)_[A-Za-z0-9]+", "/{id}");
  }

  static StripeSubscription subscription(JsonNode s) {
    JsonNode item = s.path("items").path("data").path(0);
    JsonNode schedule = s.path("schedule");
    return new StripeSubscription(
        s.path("id").asText(),
        s.path("customer").isObject()
            ? s.path("customer").path("id").asText()
            : s.path("customer").asText(),
        s.path("status").asText(),
        item.path("price").path("id").asText(null),
        item.path("id").asText(null),
        epoch(s.path("current_period_start")),
        epoch(s.path("current_period_end")),
        s.path("cancel_at_period_end").asBoolean(false),
        schedule.isMissingNode() || schedule.isNull()
            ? null
            : schedule.isObject() ? schedule.path("id").asText() : schedule.asText());
  }

  private static Instant epoch(JsonNode n) {
    return n.isNumber() ? Instant.ofEpochSecond(n.asLong()) : null;
  }
}
