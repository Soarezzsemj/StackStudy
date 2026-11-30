package com.stackstudy.ai.provider;

import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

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
              + "\"back\":\"Buscar a resposta na memória fortalece a lembrança.\"}]}");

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
    String content = FIXED.get(request.kind());
    if (content == null) {
      throw new AiProviderException(Reason.UNAVAILABLE);
    }
    int tokensIn = Math.max(1, (request.instructions().length() + request.input().length()) / 4);
    return new AiResponse(content, tokensIn, Math.max(1, content.length() / 4));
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
