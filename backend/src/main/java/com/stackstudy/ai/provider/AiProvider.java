package com.stackstudy.ai.provider;

import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiSchema;
import java.time.Duration;
import java.util.Optional;

/**
 * Um provedor de IA. Só o {@code AiService} chama isto (nunca uma feature direto). Recebe
 * instruções + material e devolve o texto da resposta (JSON, conferido depois pelo esquema) e os
 * tokens. Erros saem como {@link AiProviderException} com motivo fixo, sem texto do provedor.
 */
public interface AiProvider {

  /** Identificador usado na configuração dos planos (ex.: {@code gemini}, {@code fake}). */
  String id();

  /**
   * Pronto para chamar (ex.: chave configurada). Indisponível = a geração responde AI_UNAVAILABLE.
   */
  boolean available();

  /**
   * Nível fixo da credencial, quando o provedor sabe: {@code true} = pago (o material não treina o
   * modelo), {@code false} = gratuito. Vazio = não se aplica (ex.: Fake). O roteador recusa subir
   * se a configuração de um plano declarar outro nível para este provedor.
   */
  Optional<Boolean> paidTier();

  AiResponse generate(AiRequest request);

  /**
   * Pedido ao provedor. {@code instructions} são do sistema; {@code input} é o material já
   * delimitado (dado, nunca ordem).
   */
  record AiRequest(
      AiKind kind,
      String model,
      String instructions,
      String input,
      AiSchema schema,
      int maxOutputTokens,
      Duration timeout) {

    /** Nunca imprime instruções nem material (podem conter dado do usuário). */
    @Override
    public String toString() {
      return "AiRequest[kind=" + kind + ", model=" + model + "]";
    }
  }

  /** Resposta crua (ainda não validada) e tokens de entrada e saída. */
  record AiResponse(String content, int tokensIn, int tokensOut) {
    @Override
    public String toString() {
      return "AiResponse[tokensIn=" + tokensIn + ", tokensOut=" + tokensOut + "]";
    }
  }
}
