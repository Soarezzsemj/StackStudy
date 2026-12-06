package com.stackstudy.ai.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiProperties.Retry;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Gemini pela API REST ({@code models/{model}:generateContent}) com o {@link HttpClient} do Java,
 * sem SDK. Pede JSON no formato do esquema ({@code responseMimeType} + {@code responseSchema}). A
 * chave vai só no cabeçalho {@code x-goog-api-key} (nunca na URL, que pode parar em log de proxy).
 *
 * <p>Duas instâncias: {@code gemini} (projeto do nível gratuito, {@code GEMINI_API_KEY}) e {@code
 * gemini-paid} (projeto com faturamento, {@code GEMINI_PAID_API_KEY}). Sem chave = indisponível.
 *
 * <p>Nova tentativa automática só para 429, 503 e falha de rede/tempo (espera crescente +
 * aleatório, {@code Retry-After} respeitado, tudo dentro de um tempo total). 400, 401, 403 e 404
 * falham na hora. Cada tentativa que falha vira um log {@code gemini_attempt} (sem chave, prompt ou
 * material).
 */
public class GeminiProvider implements AiProvider {

  /** Motivos de parada que significam "bloqueado", não "resposta". */
  private static final Set<String> BLOCKED_FINISH =
      Set.of("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE");

  private static final Logger log = LoggerFactory.getLogger(GeminiProvider.class);

  /** Espera entre tentativas (trocada nos testes para não dormir de verdade). */
  @FunctionalInterface
  interface Sleeper {
    void sleep(long millis) throws InterruptedException;
  }

  /** Sem nova tentativa: o comportamento antigo (usado por quem não configura a espera). */
  static final Retry NO_RETRY =
      new Retry(1, Duration.ZERO, Duration.ZERO, Duration.ZERO, Duration.ofMinutes(5));

  private final String id;
  private final String apiKey;
  private final String baseUrl;
  private final boolean paidTier;
  private final HttpClient http;
  private final ObjectMapper json;
  private final Retry retry;
  private final Sleeper sleeper;

  public GeminiProvider(
      String id,
      String apiKey,
      String baseUrl,
      boolean paidTier,
      HttpClient http,
      ObjectMapper json) {
    this(id, apiKey, baseUrl, paidTier, http, json, NO_RETRY);
  }

  public GeminiProvider(
      String id,
      String apiKey,
      String baseUrl,
      boolean paidTier,
      HttpClient http,
      ObjectMapper json,
      Retry retry) {
    this(id, apiKey, baseUrl, paidTier, http, json, retry, Thread::sleep);
  }

  GeminiProvider(
      String id,
      String apiKey,
      String baseUrl,
      boolean paidTier,
      HttpClient http,
      ObjectMapper json,
      Retry retry,
      Sleeper sleeper) {
    this.id = id;
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    this.paidTier = paidTier;
    this.http = http;
    this.json = json;
    this.retry = retry;
    this.sleeper = sleeper;
  }

  @Override
  public String id() {
    return id;
  }

  @Override
  public boolean available() {
    return !apiKey.isEmpty();
  }

  @Override
  public Optional<Boolean> paidTier() {
    return Optional.of(paidTier);
  }

  @Override
  public AiResponse generate(AiRequest request) {
    if (!available()) {
      throw new AiProviderException(Reason.UNAVAILABLE);
    }
    long started = System.nanoTime();
    long budgetMs = Math.max(1, retry.totalBudget().toMillis());
    int maxAttempts = Math.max(1, retry.maxAttempts());
    AiProviderException previous = null;
    for (int attempt = 1; ; attempt++) {
      long remainingMs = budgetMs - elapsedMs(started);
      if (previous != null && remainingMs <= 0) {
        // A espera consumiu o que restava: nunca passa do total (esgota com o último erro).
        logExhausted(request, previous, attempt - 1, started);
        throw previous;
      }
      AiProviderException failure;
      long retryAfterMs = -1;
      long attemptStarted = System.nanoTime();
      try {
        HttpResponse<String> response = send(request, remainingMs);
        int status = response.statusCode();
        if (status >= 200 && status < 300) {
          if (attempt > 1) {
            log.info(
                "gemini_call op={} model={} tier={} attempt={}/{} httpStatus={} totalMs={}"
                    + " result=OK_AFTER_RETRY",
                request.kind(),
                request.model(),
                tier(),
                attempt,
                maxAttempts,
                status,
                elapsedMs(started));
          }
          return parse(response.body());
        }
        failure = new AiProviderException(reasonOf(status), status, errorCode(response.body()));
        retryAfterMs = retryAfterMillis(response);
      } catch (HttpTimeoutException ex) {
        failure = new AiProviderException(Reason.TIMEOUT);
      } catch (IOException ex) {
        failure = new AiProviderException(Reason.BUSY);
      } catch (InterruptedException ex) {
        Thread.currentThread().interrupt();
        throw new AiProviderException(Reason.BUSY);
      }

      long waitMs = waitBeforeRetry(attempt, retryAfterMs);
      boolean retryable = retryable(failure);
      boolean hasAttemptsLeft = attempt < maxAttempts;
      boolean fitsBudget = elapsedMs(started) + waitMs < budgetMs;
      boolean willRetry = retryable && hasAttemptsLeft && fitsBudget;
      logAttempt(
          request,
          failure,
          attempt,
          maxAttempts,
          elapsedMs(attemptStarted),
          willRetry,
          waitMs,
          retryable);
      if (!willRetry) {
        if (retryable) {
          logExhausted(request, failure, attempt, started);
        }
        throw failure;
      }
      previous = failure;
      try {
        sleeper.sleep(waitMs);
      } catch (InterruptedException ex) {
        Thread.currentThread().interrupt();
        throw failure;
      }
    }
  }

  private void logExhausted(
      AiRequest request, AiProviderException failure, int attempts, long started) {
    log.error(
        "gemini_call op={} model={} tier={} attempts={} httpStatus={} providerError={}"
            + " totalMs={} result=EXHAUSTED",
        request.kind(),
        request.model(),
        tier(),
        attempts,
        failure.httpStatus() > 0 ? failure.httpStatus() : "-",
        failure.providerCode() == null ? "-" : failure.providerCode(),
        elapsedMs(started));
  }

  private HttpResponse<String> send(AiRequest request, long remainingMs)
      throws IOException, InterruptedException {
    // Cada chamada respeita o tempo da requisição e o que sobrou do total.
    Duration timeout =
        remainingMs < request.timeout().toMillis()
            ? Duration.ofMillis(Math.max(1, remainingMs))
            : request.timeout();
    HttpRequest httpRequest =
        HttpRequest.newBuilder(
                URI.create(baseUrl + "/models/" + request.model() + ":generateContent"))
            .timeout(timeout)
            .header("Content-Type", "application/json")
            .header("x-goog-api-key", apiKey)
            .POST(HttpRequest.BodyPublishers.ofString(body(request), StandardCharsets.UTF_8))
            .build();
    return http.send(httpRequest, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  }

  /** Só 429, 503, 408 e rede/tempo esgotado voltam a tentar; o resto é configuração ou pedido. */
  static boolean retryable(AiProviderException ex) {
    int status = ex.httpStatus();
    if (status == 0) {
      return ex.reason() == Reason.BUSY || ex.reason() == Reason.TIMEOUT;
    }
    // 408 é "tempo esgotado" (Reason.TIMEOUT), então repete como o timeout de rede.
    return status == 429 || status == 503 || status == 408;
  }

  /** Espera crescente (inicial × 2^(tentativa-1), com teto) + aleatório; Retry-After manda. */
  long waitBeforeRetry(int attempt, long retryAfterMs) {
    if (retryAfterMs >= 0) {
      return retryAfterMs;
    }
    long base = retry.initialDelay().toMillis() << Math.min(attempt - 1, 20);
    long capped = Math.min(base, retry.maxDelay().toMillis());
    long jitterMax = retry.jitter().toMillis();
    long jitter = jitterMax > 0 ? ThreadLocalRandom.current().nextLong(jitterMax + 1) : 0;
    return capped + jitter;
  }

  /** {@code Retry-After} em segundos (a forma em data não é usada pelo Google); ausente = -1. */
  static long retryAfterMillis(HttpResponse<?> response) {
    String raw = response.headers().firstValue("Retry-After").orElse(null);
    if (raw == null) {
      return -1;
    }
    try {
      long seconds = Long.parseLong(raw.strip());
      return seconds < 0 ? -1 : Math.min(seconds, 3600) * 1000;
    } catch (NumberFormatException ex) {
      return -1;
    }
  }

  private void logAttempt(
      AiRequest request,
      AiProviderException failure,
      int attempt,
      int maxAttempts,
      long attemptMs,
      boolean willRetry,
      long waitMs,
      boolean retryable) {
    log.warn(
        "gemini_attempt op={} model={} tier={} attempt={}/{} httpStatus={} providerError={}"
            + " reason={} attemptMs={} retry={} waitMs={}",
        request.kind(),
        request.model(),
        tier(),
        attempt,
        maxAttempts,
        failure.httpStatus() > 0 ? failure.httpStatus() : "-",
        failure.providerCode() == null ? "-" : failure.providerCode(),
        failure.reason(),
        attemptMs,
        willRetry
            ? "yes"
            : !retryable
                ? "no_not_retryable"
                : attempt >= maxAttempts ? "no_attempts_left" : "no_budget",
        willRetry ? waitMs : 0);
  }

  private String tier() {
    return paidTier ? "paid" : "free";
  }

  private static long elapsedMs(long startedNanos) {
    return (System.nanoTime() - startedNanos) / 1_000_000;
  }

  /**
   * Status HTTP fora de 2xx → motivo: 429/5xx = cheia (BUSY), 408 = tempo esgotado, outro 4xx
   * (chave inválida, API desligada, modelo inexistente, pedido inválido) = REJECTED.
   */
  static Reason reasonOf(int status) {
    if (status == 429 || status >= 500) {
      return Reason.BUSY;
    }
    if (status == 408) {
      return Reason.TIMEOUT;
    }
    return Reason.REJECTED;
  }

  /**
   * Código curto do erro do Google: {@code error.status} (ex.: {@code NOT_FOUND}) e, se houver, o
   * {@code reason} do {@code ErrorInfo} (ex.: {@code INVALID_ARGUMENT:API_KEY_INVALID}). Nunca a
   * {@code message}, que pode ecoar o pedido. Só identificadores em maiúsculas passam.
   */
  String errorCode(String raw) {
    JsonNode error;
    try {
      error = json.readTree(raw == null ? "" : raw).path("error");
    } catch (IOException ex) {
      return null;
    }
    String status = AiProviderException.safeCode(error.path("status").asText(null));
    String detail = null;
    for (JsonNode d : error.path("details")) {
      if (d.path("@type").asText("").endsWith("google.rpc.ErrorInfo")) {
        detail = AiProviderException.safeCode(d.path("reason").asText(null));
        break;
      }
    }
    if (status == null) {
      return detail;
    }
    return detail == null ? status : status + ":" + detail;
  }

  String body(AiRequest request) {
    Map<String, Object> generation = new LinkedHashMap<>();
    generation.put("responseMimeType", "application/json");
    generation.put("responseSchema", request.schema().toJsonSchema());
    generation.put("maxOutputTokens", request.maxOutputTokens());
    generation.put("temperature", 0.4);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", request.instructions()))));
    body.put(
        "contents",
        List.of(Map.of("role", "user", "parts", List.of(Map.of("text", request.input())))));
    body.put("generationConfig", generation);
    try {
      return json.writeValueAsString(body);
    } catch (IOException ex) {
      throw new AiProviderException(Reason.REJECTED);
    }
  }

  /** Texto do primeiro candidato (sem as partes de "pensamento") e os tokens cobrados. */
  AiResponse parse(String raw) {
    JsonNode root;
    try {
      root = json.readTree(raw);
    } catch (IOException ex) {
      // Envelope ilegível: vira resposta vazia, que o esquema descarta (com uma nova tentativa).
      return new AiResponse("", 0, 0);
    }
    JsonNode usage = root.path("usageMetadata");
    int tokensIn = usage.path("promptTokenCount").asInt(0);
    // Tokens de "pensamento" também são cobrados como saída.
    int tokensOut =
        usage.path("candidatesTokenCount").asInt(0) + usage.path("thoughtsTokenCount").asInt(0);
    if (!root.path("promptFeedback").path("blockReason").isMissingNode()) {
      throw new AiProviderException(Reason.BLOCKED);
    }
    JsonNode candidate = root.path("candidates").path(0);
    if (candidate.isMissingNode()) {
      throw new AiProviderException(Reason.BLOCKED);
    }
    if (BLOCKED_FINISH.contains(candidate.path("finishReason").asText(""))) {
      throw new AiProviderException(Reason.BLOCKED);
    }
    StringBuilder text = new StringBuilder();
    for (JsonNode part : candidate.path("content").path("parts")) {
      if (!part.path("thought").asBoolean(false)) {
        text.append(part.path("text").asText(""));
      }
    }
    return new AiResponse(text.toString(), tokensIn, tokensOut);
  }
}
