package com.stackstudy.ai.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiProperties.Retry;
import com.stackstudy.ai.FlashcardDraftTask;
import com.stackstudy.ai.provider.AiProvider.AiRequest;
import com.stackstudy.ai.provider.AiProvider.AiResponse;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * Gemini contra um servidor HTTP local (nenhuma chamada ao Google): formato do pedido, chave só no
 * cabeçalho, leitura da resposta e tradução dos erros. Nenhuma mensagem leva a chave ou o texto.
 */
@ExtendWith(OutputCaptureExtension.class)
class GeminiProviderTest {

  static final String KEY = "test-key-NOT-REAL-9f8e7d";
  static final String OK_REPLY =
      "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{}\"}]},\"finishReason\":\"STOP\"}],"
          + "\"usageMetadata\":{\"promptTokenCount\":1,\"candidatesTokenCount\":1}}";

  final ObjectMapper json = new ObjectMapper();
  HttpServer server;
  final AtomicReference<String> path = new AtomicReference<>();
  final AtomicReference<String> query = new AtomicReference<>();
  final AtomicReference<String> keyHeader = new AtomicReference<>();
  final AtomicReference<String> body = new AtomicReference<>();
  volatile int status = 200;
  volatile String reply = "{}";
  volatile long delayMs = 0;

  /** Se preenchida, cada chamada usa o próximo status (o último se repete). */
  volatile List<Integer> script = List.of();

  volatile String retryAfter = null;
  final AtomicInteger calls = new AtomicInteger();

  @BeforeEach
  void start() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          path.set(exchange.getRequestURI().getPath());
          query.set(exchange.getRequestURI().getRawQuery());
          keyHeader.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
          body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          if (delayMs > 0) {
            try {
              Thread.sleep(delayMs);
            } catch (InterruptedException ex) {
              Thread.currentThread().interrupt();
            }
          }
          int n = calls.getAndIncrement();
          int code = script.isEmpty() ? status : script.get(Math.min(n, script.size() - 1));
          if (retryAfter != null && code >= 400) {
            exchange.getResponseHeaders().add("Retry-After", retryAfter);
          }
          String payload = code >= 200 && code < 300 && !script.isEmpty() ? OK_REPLY : reply;
          byte[] out = payload.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(code, out.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(out);
          } catch (IOException ignored) {
            // O cliente desistiu (teste de tempo limite).
          }
        });
    server.start();
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  GeminiProvider provider(String key) {
    return new GeminiProvider(
        "gemini",
        key,
        "http://127.0.0.1:" + server.getAddress().getPort() + "/v1beta/",
        false,
        HttpClient.newHttpClient(),
        json);
  }

  AiRequest request(Duration timeout) {
    return new AiRequest(
        AiKind.FLASHCARDS,
        "gemini-3.5-flash-lite",
        "INSTRUCOES-SECRETAS",
        "MATERIAL-SECRETO",
        new FlashcardDraftTask(3).schema(),
        1024,
        timeout);
  }

  @Test
  void sendsJsonModeWithSchemaAndTheKeyOnlyInTheHeader() throws Exception {
    reply =
        "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"pensando\",\"thought\":true},"
            + "{\"text\":\"{\\\"cards\\\":\"},{\"text\":\"[]}\"}]},\"finishReason\":\"STOP\"}],"
            + "\"usageMetadata\":{\"promptTokenCount\":120,\"candidatesTokenCount\":30,"
            + "\"thoughtsTokenCount\":12}}";
    AiResponse response = provider(KEY).generate(request(Duration.ofSeconds(5)));

    assertThat(response.content()).isEqualTo("{\"cards\":[]}");
    assertThat(response.tokensIn()).isEqualTo(120);
    assertThat(response.tokensOut()).isEqualTo(42);
    assertThat(path.get()).isEqualTo("/v1beta/models/gemini-3.5-flash-lite:generateContent");
    assertThat(query.get()).isNull();
    assertThat(keyHeader.get()).isEqualTo(KEY);
    JsonNode sent = json.readTree(body.get());
    assertThat(sent.path("generationConfig").path("responseMimeType").asText())
        .isEqualTo("application/json");
    assertThat(sent.path("generationConfig").path("responseSchema").path("type").asText())
        .isEqualTo("OBJECT");
    assertThat(sent.path("generationConfig").path("maxOutputTokens").asInt()).isEqualTo(1024);
    assertThat(sent.path("systemInstruction").path("parts").path(0).path("text").asText())
        .isEqualTo("INSTRUCOES-SECRETAS");
    assertThat(sent.path("contents").path(0).path("parts").path(0).path("text").asText())
        .isEqualTo("MATERIAL-SECRETO");
    assertThat(body.get()).doesNotContain(KEY);
  }

  @Test
  void busyAndErrorsMapToFixedReasonsWithoutKeyOrText() {
    reply = "{\"error\":{\"message\":\"quota MATERIAL-SECRETO " + KEY + "\"}}";
    for (int code : new int[] {429, 500, 503}) {
      status = code;
      assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofSeconds(5))))
          .isInstanceOfSatisfying(
              AiProviderException.class,
              ex -> {
                assertThat(ex.reason()).isEqualTo(Reason.BUSY);
                assertThat(ex.httpStatus()).isEqualTo(code);
                assertThat(ex.getMessage()).doesNotContain(KEY).doesNotContain("SECRETO");
              });
    }
    status = 400;
    assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.REJECTED));
  }

  /** Corpo de erro como o Google manda, com a mensagem "suja" (chave e material). */
  static String googleError(int code, String status, String reason) {
    String details =
        reason == null
            ? "[]"
            : "[{\"@type\":\"type.googleapis.com/google.rpc.ErrorInfo\",\"reason\":\""
                + reason
                + "\",\"domain\":\"googleapis.com\"}]";
    return "{\"error\":{\"code\":"
        + code
        + ",\"message\":\"models/x MATERIAL-SECRETO "
        + KEY
        + "\",\"status\":\""
        + status
        + "\",\"details\":"
        + details
        + "}}";
  }

  void expectFailure(int code, String reply, Reason reason, String providerCode) {
    status = code;
    this.reply = reply;
    assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class,
            ex -> {
              assertThat(ex.reason()).as("reason for %s", code).isEqualTo(reason);
              assertThat(ex.httpStatus()).isEqualTo(code);
              assertThat(ex.providerCode()).as("code for %s", code).isEqualTo(providerCode);
              assertThat(ex.getMessage())
                  .doesNotContain(KEY)
                  .doesNotContain("SECRETO")
                  .doesNotContain("models/x");
            });
  }

  @Test
  void clientErrorsAreRejectedWithStatusAndShortCode() {
    expectFailure(
        400,
        googleError(400, "INVALID_ARGUMENT", "API_KEY_INVALID"),
        Reason.REJECTED,
        "INVALID_ARGUMENT:API_KEY_INVALID");
    expectFailure(
        400, googleError(400, "FAILED_PRECONDITION", null), Reason.REJECTED, "FAILED_PRECONDITION");
    expectFailure(
        401, googleError(401, "UNAUTHENTICATED", null), Reason.REJECTED, "UNAUTHENTICATED");
    expectFailure(
        403,
        googleError(403, "PERMISSION_DENIED", "SERVICE_DISABLED"),
        Reason.REJECTED,
        "PERMISSION_DENIED:SERVICE_DISABLED");
    expectFailure(404, googleError(404, "NOT_FOUND", null), Reason.REJECTED, "NOT_FOUND");
  }

  @Test
  void busyAndTimeoutStatusesKeepTheirReasonAndCode() {
    expectFailure(
        429, googleError(429, "RESOURCE_EXHAUSTED", null), Reason.BUSY, "RESOURCE_EXHAUSTED");
    expectFailure(500, googleError(500, "INTERNAL", null), Reason.BUSY, "INTERNAL");
    expectFailure(503, googleError(503, "UNAVAILABLE", null), Reason.BUSY, "UNAVAILABLE");
    expectFailure(504, "<html>gateway</html>", Reason.BUSY, null);
    expectFailure(408, "", Reason.TIMEOUT, null);
  }

  @Test
  void statusToReasonTable() {
    assertThat(GeminiProvider.reasonOf(400)).isEqualTo(Reason.REJECTED);
    assertThat(GeminiProvider.reasonOf(401)).isEqualTo(Reason.REJECTED);
    assertThat(GeminiProvider.reasonOf(403)).isEqualTo(Reason.REJECTED);
    assertThat(GeminiProvider.reasonOf(404)).isEqualTo(Reason.REJECTED);
    assertThat(GeminiProvider.reasonOf(408)).isEqualTo(Reason.TIMEOUT);
    assertThat(GeminiProvider.reasonOf(429)).isEqualTo(Reason.BUSY);
    assertThat(GeminiProvider.reasonOf(500)).isEqualTo(Reason.BUSY);
    assertThat(GeminiProvider.reasonOf(503)).isEqualTo(Reason.BUSY);
  }

  @Test
  void anythingButAnUppercaseIdentifierIsDroppedFromTheCode() {
    GeminiProvider p = provider(KEY);
    // Texto livre, chave, minúsculas ou espaço no lugar do status: nada passa.
    assertThat(p.errorCode("{\"error\":{\"status\":\"" + KEY + "\"}}")).isNull();
    assertThat(p.errorCode("{\"error\":{\"status\":\"NOT FOUND models/x\"}}")).isNull();
    assertThat(p.errorCode("{\"error\":{\"status\":\"not_found\"}}")).isNull();
    assertThat(p.errorCode("{\"error\":{\"status\":\"A" + "B".repeat(80) + "\"}}")).isNull();
    assertThat(p.errorCode("not json")).isNull();
    assertThat(p.errorCode("")).isNull();
    assertThat(p.errorCode(null)).isNull();
    // Motivo inseguro some, o status fica.
    assertThat(
            p.errorCode(
                "{\"error\":{\"status\":\"PERMISSION_DENIED\",\"details\":[{\"@type\":"
                    + "\"type.googleapis.com/google.rpc.ErrorInfo\",\"reason\":\"x y\"}]}}"))
        .isEqualTo("PERMISSION_DENIED");
    assertThat(AiProviderException.safeCode("NOT_FOUND:MODEL")).isEqualTo("NOT_FOUND:MODEL");
    assertThat(AiProviderException.safeCode("A:B:C")).isNull();
  }

  @Test
  void blockedAnswersAreReportedAsBlocked() {
    reply = "{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}";
    assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.BLOCKED));
    reply = "{\"candidates\":[{\"finishReason\":\"SAFETY\"}]}";
    assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.BLOCKED));
  }

  @Test
  void unreadableEnvelopeBecomesAnEmptyAnswer() {
    reply = "not json at all";
    assertThat(provider(KEY).generate(request(Duration.ofSeconds(5))).content()).isEmpty();
  }

  @Test
  void slowAnswerHitsTheTimeout() {
    delayMs = 1500;
    assertThatThrownBy(() -> provider(KEY).generate(request(Duration.ofMillis(200))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.TIMEOUT));
  }

  @Test
  void withoutKeyTheProviderIsUnavailableAndNeverCallsTheNetwork() {
    GeminiProvider noKey = provider("  ");
    assertThat(noKey.available()).isFalse();
    assertThatThrownBy(() -> noKey.generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.UNAVAILABLE));
    assertThat(path.get()).isNull();
  }

  // ---- Nova tentativa (429/503/rede), com espera simulada ----

  static Retry retry(int attempts, long totalBudgetMs) {
    return new Retry(
        attempts,
        Duration.ofMillis(1000),
        Duration.ofMillis(8000),
        Duration.ZERO,
        Duration.ofMillis(totalBudgetMs));
  }

  GeminiProvider retrying(Retry retry, List<Long> sleeps) {
    return new GeminiProvider(
        "gemini",
        KEY,
        "http://127.0.0.1:" + server.getAddress().getPort() + "/v1beta/",
        false,
        HttpClient.newHttpClient(),
        json,
        retry,
        sleeps::add);
  }

  @Test
  void succeedsOnTheSecondAttemptAfter503(CapturedOutput output) {
    script = List.of(503, 200);
    reply = googleError(503, "UNAVAILABLE", null);
    List<Long> sleeps = new ArrayList<>();

    AiResponse response =
        retrying(retry(3, 40_000), sleeps).generate(request(Duration.ofSeconds(5)));

    assertThat(response.content()).isEqualTo("{}");
    assertThat(calls.get()).isEqualTo(2);
    assertThat(sleeps).containsExactly(1000L);
    assertThat(output.getAll())
        .contains("gemini_attempt op=FLASHCARDS model=gemini-3.5-flash-lite tier=free attempt=1/3")
        .contains("httpStatus=503")
        .contains("result=OK_AFTER_RETRY")
        .doesNotContain(KEY)
        .doesNotContain("SECRETO");
  }

  @Test
  void backoffGrowsAndExhaustsAfterTheMaxAttempts(CapturedOutput output) {
    script = List.of(503);
    reply = googleError(503, "UNAVAILABLE", null);
    List<Long> sleeps = new ArrayList<>();

    assertThatThrownBy(
            () -> retrying(retry(3, 40_000), sleeps).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class,
            ex -> {
              assertThat(ex.reason()).isEqualTo(Reason.BUSY);
              assertThat(ex.httpStatus()).isEqualTo(503);
            });

    assertThat(calls.get()).isEqualTo(3);
    assertThat(sleeps).containsExactly(1000L, 2000L);
    assertThat(output.getAll())
        .contains("attempt=3/3")
        .contains("result=EXHAUSTED")
        .contains("ERROR")
        .doesNotContain(KEY)
        .doesNotContain("SECRETO");
  }

  @Test
  void retryAfterIsRespectedWhenItFitsTheBudget() {
    script = List.of(429, 200);
    reply = googleError(429, "RESOURCE_EXHAUSTED", null);
    retryAfter = "3";
    List<Long> sleeps = new ArrayList<>();

    retrying(retry(3, 40_000), sleeps).generate(request(Duration.ofSeconds(5)));

    assertThat(sleeps).containsExactly(3000L);
    assertThat(calls.get()).isEqualTo(2);
  }

  @Test
  void retryAfterBeyondTheTotalBudgetFailsAtOnce() {
    script = List.of(429);
    reply = googleError(429, "RESOURCE_EXHAUSTED", null);
    retryAfter = "120";
    List<Long> sleeps = new ArrayList<>();

    assertThatThrownBy(
            () -> retrying(retry(3, 10_000), sleeps).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.BUSY));

    assertThat(calls.get()).isEqualTo(1);
    assertThat(sleeps).isEmpty();
  }

  @Test
  void clientErrorsAreNeverRetried() {
    for (int code : new int[] {400, 401, 403, 404, 500, 504}) {
      calls.set(0);
      script = List.of(code);
      reply = googleError(code, "INVALID_ARGUMENT", null);
      List<Long> sleeps = new ArrayList<>();
      assertThatThrownBy(
              () -> retrying(retry(3, 40_000), sleeps).generate(request(Duration.ofSeconds(5))))
          .isInstanceOf(AiProviderException.class);
      assertThat(calls.get()).as("calls for %s", code).isEqualTo(1);
      assertThat(sleeps).isEmpty();
    }
  }

  @Test
  void timeoutIsRetriedWithinTheTotalBudget() {
    delayMs = 1500;
    script = List.of(200);
    List<Long> sleeps = new ArrayList<>();

    assertThatThrownBy(
            () -> retrying(retry(2, 40_000), sleeps).generate(request(Duration.ofMillis(200))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.TIMEOUT));

    assertThat(sleeps).hasSize(1);
  }

  @Test
  void logsNeverCarryTheKeyThePromptOrTheMaterial(CapturedOutput output) {
    script = List.of(429, 503, 400);
    reply = googleError(400, "INVALID_ARGUMENT", "API_KEY_INVALID");
    assertThatThrownBy(
            () ->
                retrying(retry(3, 40_000), new ArrayList<>())
                    .generate(request(Duration.ofSeconds(5))))
        .isInstanceOf(AiProviderException.class);
    assertThat(output.getAll())
        .contains("httpStatus=400")
        .contains("retry=no_not_retryable")
        .doesNotContain(KEY)
        .doesNotContain("SECRETO")
        .doesNotContain("INSTRUCOES")
        .doesNotContain("models/x");
  }

  @Test
  void status408IsRetriedLikeATimeout() {
    script = List.of(408, 200);
    reply = "";
    List<Long> sleeps = new ArrayList<>();

    AiResponse response =
        retrying(retry(3, 40_000), sleeps).generate(request(Duration.ofSeconds(5)));

    assertThat(response.content()).isEqualTo("{}");
    assertThat(calls.get()).isEqualTo(2);
    assertThat(sleeps).containsExactly(1000L);
  }

  @Test
  void sleepThatConsumesTheBudgetExhaustsInsteadOfCallingAgain() {
    script = List.of(503);
    reply = googleError(503, "UNAVAILABLE", null);
    // Orçamento de 1,5 s: a espera de 1 s cabe, mas o "sleep" simulado gasta 2 s de verdade.
    GeminiProvider slow =
        new GeminiProvider(
            "gemini",
            KEY,
            "http://127.0.0.1:" + server.getAddress().getPort() + "/v1beta/",
            false,
            HttpClient.newHttpClient(),
            json,
            retry(3, 1_500),
            millis -> Thread.sleep(2_000));

    assertThatThrownBy(() -> slow.generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class,
            ex -> {
              assertThat(ex.reason()).isEqualTo(Reason.BUSY);
              assertThat(ex.httpStatus()).isEqualTo(503);
            });
    assertThat(calls.get()).isEqualTo(1);
  }

  @Test
  void eachSendIsCappedToWhatIsLeftOfTheBudget() {
    // Resposta de 1,5 s com orçamento de 600 ms: o envio é cortado no que resta, não em 5 s.
    delayMs = 1500;
    script = List.of(200);
    long t0 = System.nanoTime();
    assertThatThrownBy(
            () ->
                retrying(retry(3, 600), new ArrayList<>()).generate(request(Duration.ofSeconds(5))))
        .isInstanceOfSatisfying(
            AiProviderException.class, ex -> assertThat(ex.reason()).isEqualTo(Reason.TIMEOUT));
    assertThat((System.nanoTime() - t0) / 1_000_000).isLessThan(1_400);
  }
}
