package com.stackstudy.ai.provider;

import com.stackstudy.ai.provider.AiProviderException.Reason;
import java.util.Optional;

/**
 * Esqueleto do Claude (Anthropic), ainda sem implementação: fica sempre indisponível e quem for
 * roteado para cá recebe AI_UNAVAILABLE. A API da Anthropic é só paga (o material não treina
 * modelos), então o nível declarado é pago. Como implementar está no DEPLOY.md ("IA").
 */
public class ClaudeProvider implements AiProvider {

  public static final String ID = "claude";

  @Override
  public String id() {
    return ID;
  }

  @Override
  public boolean available() {
    return false;
  }

  @Override
  public Optional<Boolean> paidTier() {
    return Optional.of(true);
  }

  @Override
  public AiResponse generate(AiRequest request) {
    // A implementar: POST https://api.anthropic.com/v1/messages com x-api-key (ANTHROPIC_API_KEY),
    // anthropic-version, system = instructions, messages = [input] e saída estruturada pelo
    // esquema.
    throw new AiProviderException(Reason.UNAVAILABLE);
  }
}
