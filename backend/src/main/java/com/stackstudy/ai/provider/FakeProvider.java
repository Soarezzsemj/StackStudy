package com.stackstudy.ai.provider;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiSchema;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Provedor de mentira, para testes e desenvolvimento ({@code AI_FREE_PROVIDER=fake}): responde
 * textos fixos, sem rede. Os testes podem enfileirar o que as próximas chamadas fazem (resposta,
 * erro ou demora). Em produção o boot recusa plano apontando para cá (ver {@code AiStartupGuard}).
 */
public class FakeProvider implements AiProvider {

  public static final String ID = "fake";

  /** Respostas fixas por tipo (válidas pelo esquema da geração). */
  static final Map<AiKind, String> FIXED =
      Map.of(
          AiKind.FLASHCARDS,
          "{\"cards\":[{\"front\":\"O que é revisão espaçada?\","
              + "\"back\":\"Revisar o conteúdo em intervalos que crescem com o tempo.\"},"
              + "{\"front\":\"Por que se testar ajuda a lembrar?\","
              + "\"back\":\"Buscar a resposta na memória fortalece a lembrança.\"}]}",
          AiKind.NOTE_SUMMARY,
          "{\"points\":[{\"text\":\"Ideia principal da nota.\",\"sources\":[1]},"
              + "{\"text\":\"Um detalhe importante do texto.\",\"sources\":[1]}]}");

  private final ConcurrentLinkedQueue<Function<AiRequest, AiResponse>> script =
      new ConcurrentLinkedQueue<>();
  private final AtomicInteger calls = new AtomicInteger();
  private final AtomicReference<AiRequest> last = new AtomicReference<>();

  @Override
  public String id() {
    return ID;
  }

  @Override
  public boolean available() {
    return true;
  }

  @Override
  public Optional<Boolean> paidTier() {
    return Optional.empty();
  }

  @Override
  public AiResponse generate(AiRequest request) {
    calls.incrementAndGet();
    last.set(request);
    Function<AiRequest, AiResponse> next = script.poll();
    if (next != null) {
      return next.apply(request);
    }
    String content = materialReply(request);
    if (content == null) {
      content = planReply(request);
    }
    if (content == null) {
      content = FIXED.get(request.kind());
    }
    if (content == null) {
      throw new AiProviderException(Reason.UNAVAILABLE);
    }
    int tokensIn = Math.max(1, (request.instructions().length() + request.input().length()) / 4);
    return new AiResponse(content, tokensIn, Math.max(1, content.length() / 4));
  }

  /** Tópicos fixos da etapa A (Fase 19). */
  public static final List<String> TOPICS =
      List.of("Conceitos principais", "Exemplos e aplicações", "Revisão do conteúdo");

  private static final String PARAMS_MARKER = "Parameters (JSON): ";
  private static final ObjectMapper JSON = new ObjectMapper();

  /**
   * Material (Fase 19), reconhecido pelo esquema: tópicos fixos na etapa A; na etapa B, itens
   * válidos no número pedido, com os tópicos escolhidos e fontes dentro das páginas (lidos da linha
   * de parâmetros das instruções). Outro pedido = null.
   */
  static String materialReply(AiRequest request) {
    if (!(request.schema() instanceof AiSchema.ObjectSchema schema)) {
      return null;
    }
    try {
      if (schema.properties().containsKey("topics")) {
        return JSON.writeValueAsString(Map.of("topics", TOPICS));
      }
      if (!schema.properties().containsKey("questions")) {
        return null;
      }
      int at = request.instructions().lastIndexOf(PARAMS_MARKER);
      if (at < 0) {
        return null;
      }
      JsonNode params =
          JSON.readTree(request.instructions().substring(at + PARAMS_MARKER.length()));
      List<String> topics = new ArrayList<>();
      params.path("topics").forEach(t -> topics.add(t.asText()));
      int pages = Math.max(1, params.path("pageCount").asInt(1));
      String level = params.path("difficulty").asText("MEDIUM");
      List<Map<String, Object>> cards = new ArrayList<>();
      for (int i = 0; i < params.path("flashcards").asInt(); i++) {
        String topic = topics.get(i % topics.size());
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("front", "Pergunta " + (i + 1) + " sobre " + topic + "?");
        card.put("back", "Resposta " + (i + 1) + " sobre " + topic + ".");
        card.put("topic", topic);
        card.put("source", (i % pages) + 1);
        cards.add(card);
      }
      List<Map<String, Object>> questions = new ArrayList<>();
      for (int i = 0; i < params.path("questions").asInt(); i++) {
        String topic = topics.get(i % topics.size());
        Map<String, Object> q = new LinkedHashMap<>();
        q.put(
            "statement", "Questão " + (i + 1) + ": qual afirmação sobre " + topic + " é correta?");
        q.put(
            "options",
            List.of(
                "Afirmação correta " + (i + 1),
                "Afirmação incorreta A" + (i + 1),
                "Afirmação incorreta B" + (i + 1),
                "Afirmação incorreta C" + (i + 1)));
        q.put("correctIndex", 0);
        q.put("explanation", "Explicação da questão " + (i + 1) + ".");
        q.put("topic", topic);
        q.put("source", (i % pages) + 1);
        q.put("difficulty", level);
        questions.add(q);
      }
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("flashcards", cards);
      out.put("questions", questions);
      return JSON.writeValueAsString(out);
    } catch (JsonProcessingException | RuntimeException ex) {
      return null;
    }
  }

  private static final Pattern PLAN_LINE = Pattern.compile("^\\d+\\. (.+?)( \\[weak\\])?$");

  /**
   * Plano de estudo (Fase 20), reconhecido pelo esquema ({@code order}): os tópicos da lista
   * numerada do material, na mesma ordem, peso 5 (fraco = 8). Outro pedido = null.
   */
  static String planReply(AiRequest request) {
    if (!(request.schema() instanceof AiSchema.ObjectSchema schema)
        || !schema.properties().containsKey("order")) {
      return null;
    }
    List<Map<String, Object>> order = new ArrayList<>();
    for (String line : request.input().split("\n")) {
      Matcher m = PLAN_LINE.matcher(line.strip());
      if (m.matches()) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("topic", m.group(1));
        item.put("weight", m.group(2) == null ? 5 : 8);
        order.add(item);
      }
    }
    try {
      return JSON.writeValueAsString(Map.of("order", order));
    } catch (JsonProcessingException ex) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Controle para testes
  // ---------------------------------------------------------------------------

  /** A próxima chamada responde este texto. */
  public FakeProvider thenReply(String content) {
    script.add(r -> new AiResponse(content, 10, 5));
    return this;
  }

  /** A próxima chamada falha com este motivo (ex.: BUSY = 429 do provedor). */
  public FakeProvider thenFail(Reason reason) {
    script.add(
        r -> {
          throw new AiProviderException(reason, reason == Reason.BUSY ? 429 : 0);
        });
    return this;
  }

  /** A próxima chamada falha com motivo, status HTTP e código do provedor (ex.: 404 NOT_FOUND). */
  public FakeProvider thenFail(Reason reason, int httpStatus, String providerCode) {
    script.add(
        r -> {
          throw new AiProviderException(reason, httpStatus, providerCode);
        });
    return this;
  }

  /** A próxima chamada espera antes de responder o texto fixo (testes de concorrência). */
  public FakeProvider thenDelay(long millis) {
    script.add(
        r -> {
          try {
            Thread.sleep(millis);
          } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
          }
          String content = FIXED.get(r.kind());
          return new AiResponse(content, 10, 5);
        });
    return this;
  }

  public int calls() {
    return calls.get();
  }

  public AiRequest lastRequest() {
    return last.get();
  }

  public void reset() {
    script.clear();
    calls.set(0);
    last.set(null);
  }
}
