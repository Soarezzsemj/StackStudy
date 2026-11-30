package com.stackstudy.billing;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Stripe FALSO para os testes (Fase 22): servidor HTTP local com só os endpoints que o app usa
 * (clientes, Checkout, assinaturas, agendamentos e Portal). Confere a chave e o Idempotency-Key,
 * guarda cada chamada e deixa o teste mudar o estado da assinatura (como se o cliente pagasse,
 * falhasse ou renovasse). Nenhuma chamada sai da máquina.
 */
public final class FakeStripe {

  public static final String SECRET_KEY = "sk_test_fake_not_real";
  public static final String WEBHOOK_SECRET = "whsec_test_fake_not_real";

  /** Uma chamada recebida: método, caminho e o formulário. */
  public record Call(String method, String path, Map<String, String> form) {}

  /** Estado de uma assinatura no Stripe falso. */
  public static final class Sub {
    public final String id;
    public final String customer;
    public volatile String status = "active";
    public volatile String price;
    public volatile String item;
    public volatile Instant start = Instant.now().minusSeconds(86400);
    public volatile Instant end = Instant.now().plusSeconds(29 * 86400L);
    public volatile boolean cancelAtPeriodEnd;
    public volatile String schedule;

    Sub(String id, String customer, String price) {
      this.id = id;
      this.customer = customer;
      this.price = price;
      this.item = "si_" + id;
    }

    String json() {
      return "{\"id\":\""
          + id
          + "\",\"object\":\"subscription\",\"customer\":\""
          + customer
          + "\",\"status\":\""
          + status
          + "\",\"current_period_start\":"
          + start.getEpochSecond()
          + ",\"current_period_end\":"
          + end.getEpochSecond()
          + ",\"cancel_at_period_end\":"
          + cancelAtPeriodEnd
          + ",\"schedule\":"
          + (schedule == null ? "null" : "\"" + schedule + "\"")
          + ",\"items\":{\"data\":[{\"id\":\""
          + item
          + "\",\"price\":{\"id\":\""
          + price
          + "\"}}]}}";
    }
  }

  public static final Map<String, Sub> SUBS = new ConcurrentHashMap<>();
  public static final List<Call> CALLS = new CopyOnWriteArrayList<>();
  private static final AtomicInteger SEQ = new AtomicInteger();
  public static volatile boolean failNext;
  private static HttpServer server;

  private FakeStripe() {}

  public static synchronized String baseUrl() {
    if (server == null) {
      try {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      } catch (IOException e) {
        throw new IllegalStateException(e);
      }
      server.createContext("/", FakeStripe::handle);
      server.start();
    }
    return "http://127.0.0.1:" + server.getAddress().getPort();
  }

  /** O cliente pagou o Checkout: nasce uma assinatura ativa no Stripe. */
  public static Sub subscribe(String customer, String price) {
    Sub s = new Sub("sub_" + SEQ.incrementAndGet(), customer, price);
    SUBS.put(s.id, s);
    return s;
  }

  public static List<Call> calls(String method, String prefix) {
    return CALLS.stream()
        .filter(c -> c.method().equals(method) && c.path().startsWith(prefix))
        .toList();
  }

  private static void handle(HttpExchange ex) throws IOException {
    String method = ex.getRequestMethod();
    String path = ex.getRequestURI().getPath();
    Map<String, String> form = new ConcurrentHashMap<>();
    String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
    for (String pair : body.split("&")) {
      String[] kv = pair.split("=", 2);
      if (kv.length == 2) {
        form.put(
            URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
            URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
      }
    }
    CALLS.add(new Call(method, path, form));
    if (!("Bearer " + SECRET_KEY).equals(ex.getRequestHeaders().getFirst("Authorization"))) {
      send(ex, 401, "{\"error\":{\"type\":\"authentication_error\"}}");
      return;
    }
    if ("POST".equals(method) && ex.getRequestHeaders().getFirst("Idempotency-Key") == null) {
      send(ex, 400, "{\"error\":{\"message\":\"missing idempotency key\"}}");
      return;
    }
    if (failNext) {
      failNext = false;
      send(ex, 500, "{\"error\":{\"type\":\"api_error\"}}");
      return;
    }
    String[] parts = path.split("/");
    int n = SEQ.incrementAndGet();
    if (path.equals("/v1/customers")) {
      send(ex, 200, "{\"id\":\"cus_" + n + "\"}");
    } else if (path.equals("/v1/checkout/sessions")) {
      send(
          ex,
          200,
          "{\"id\":\"cs_" + n + "\",\"url\":\"https://checkout.stripe.test/cs_" + n + "\"}");
    } else if (path.equals("/v1/billing_portal/sessions")) {
      send(ex, 200, "{\"url\":\"https://billing.stripe.test/p_" + n + "\"}");
    } else if (path.startsWith("/v1/subscriptions/") && parts.length == 4) {
      Sub s = SUBS.get(parts[3]);
      if (s == null) {
        send(ex, 404, "{\"error\":{\"type\":\"invalid_request_error\"}}");
        return;
      }
      if ("POST".equals(method)) {
        if (form.containsKey("items[0][price]")) {
          s.price = form.get("items[0][price]");
        }
        if (form.containsKey("cancel_at_period_end")) {
          s.cancelAtPeriodEnd = Boolean.parseBoolean(form.get("cancel_at_period_end"));
        }
      } else if ("DELETE".equals(method)) {
        s.status = "canceled";
      }
      send(ex, 200, s.json());
    } else if (path.equals("/v1/subscription_schedules")) {
      Sub s = SUBS.get(form.get("from_subscription"));
      String id = "sub_sched_" + n;
      if (s != null) {
        s.schedule = id;
      }
      send(ex, 200, "{\"id\":\"" + id + "\"}");
    } else if (path.startsWith("/v1/subscription_schedules/") && path.endsWith("/release")) {
      SUBS.values().stream()
          .filter(s -> parts[3].equals(s.schedule))
          .forEach(s -> s.schedule = null);
      send(ex, 200, "{\"id\":\"" + parts[3] + "\"}");
    } else if (path.startsWith("/v1/subscription_schedules/")) {
      send(ex, 200, "{\"id\":\"" + parts[3] + "\"}");
    } else {
      send(ex, 404, "{\"error\":{\"type\":\"invalid_request_error\"}}");
    }
  }

  private static void send(HttpExchange ex, int status, String json) throws IOException {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    ex.getResponseHeaders().add("Content-Type", "application/json");
    ex.sendResponseHeaders(status, bytes.length);
    try (OutputStream out = ex.getResponseBody()) {
      out.write(bytes);
    }
  }
}
