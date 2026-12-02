package com.stackstudy.ai.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiKind;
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
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Gemini contra um servidor HTTP local (nenhuma chamada ao Google): formato do pedido, chave só no
 * cabeçalho, leitura da resposta e tradução dos erros. Nenhuma mensagem leva a chave ou o texto.
 */
class GeminiProviderTest {

  static final String KEY = "test-key-NOT-REAL-9f8e7d";

  final ObjectMapper json = new ObjectMapper();
  HttpServer server;
  final AtomicReference<String> path = new AtomicReference<>();
  final AtomicReference<String> query = new AtomicReference<>();
  final AtomicReference<String> keyHeader = new AtomicReference<>();
  final AtomicReference<String> body = new AtomicReference<>();
  volatile int status = 200;
  volatile String reply = "{}";
  volatile long delayMs = 0;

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
          byte[] out = reply.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(status, out.length);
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
}
