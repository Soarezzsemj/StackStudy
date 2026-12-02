package com.stackstudy.ai.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Gemini pela API REST ({@code models/{model}:generateContent}) com o {@link HttpClient} do Java,
 * sem SDK. Pede JSON no formato do esquema ({@code responseMimeType} + {@code responseSchema}). A
 * chave vai só no cabeçalho {@code x-goog-api-key} (nunca na URL, que pode parar em log de proxy).
 *
 * <p>Duas instâncias: {@code gemini} (projeto do nível gratuito, {@code GEMINI_API_KEY}) e {@code
 * gemini-paid} (projeto com faturamento, {@code GEMINI_PAID_API_KEY}). Sem chave = indisponível.
 */
public class GeminiProvider implements AiProvider {

  /** Motivos de parada que significam "bloqueado", não "resposta". */
  private static final Set<String> BLOCKED_FINISH =
      Set.of("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE");

  private final String id;
  private final String apiKey;
  private final String baseUrl;
  private final boolean paidTier;
  private final HttpClient http;
  private final ObjectMapper json;

  public GeminiProvider(
      String id,
      String apiKey,
      String baseUrl,
      boolean paidTier,
      HttpClient http,
      ObjectMapper json) {
    this.id = id;
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    this.paidTier = paidTier;
    this.http = http;
    this.json = json;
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
    HttpRequest httpRequest =
        HttpRequest.newBuilder(
                URI.create(baseUrl + "/models/" + request.model() + ":generateContent"))
            .timeout(request.timeout())
            .header("Content-Type", "application/json")
            .header("x-goog-api-key", apiKey)
            .POST(HttpRequest.BodyPublishers.ofString(body(request), StandardCharsets.UTF_8))
            .build();
    HttpResponse<String> response;
    try {
      response = http.send(httpRequest, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    } catch (HttpTimeoutException ex) {
      throw new AiProviderException(Reason.TIMEOUT);
    } catch (IOException ex) {
      throw new AiProviderException(Reason.BUSY);
    } catch (InterruptedException ex) {
      Thread.currentThread().interrupt();
      throw new AiProviderException(Reason.BUSY);
    }
    int status = response.statusCode();
    if (status >= 200 && status < 300) {
      return parse(response.body());
    }
    throw new AiProviderException(reasonOf(status), status, errorCode(response.body()));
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
