package com.stackstudy.ai;

import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.plan.Plan;
import java.util.Arrays;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Confere a configuração da IA no boot (o {@link AiRouter} já confere planos e níveis):
 *
 * <ul>
 *   <li>em {@code prod} com a IA ligada, nenhum plano pode usar o {@code fake};
 *   <li>em {@code prod}, abrir para todos ({@code AI_OPEN_TO_ALL}) exige o texto de consentimento
 *       final (sem o marcador de rascunho);
 *   <li>ligada com o texto ainda em rascunho (fase de convidados): só um aviso no log.
 * </ul>
 */
@Component
class AiStartupGuard {

  private static final Logger log = LoggerFactory.getLogger(AiStartupGuard.class);

  AiStartupGuard(AiProperties properties, AiConsentService consent, Environment env) {
    boolean prod = Arrays.asList(env.getActiveProfiles()).contains("prod");
    check(properties, consent.draft(), prod);
    if (properties.enabled() && consent.draft()) {
      log.warn("AI is enabled but the consent text is still a draft (see DEPLOY.md, IA)");
    }
  }

  static void check(AiProperties properties, boolean consentDraft, boolean prod) {
    if (!prod || !properties.enabled()) {
      return;
    }
    for (Plan plan : Plan.values()) {
      if (FakeProvider.ID.equals(properties.plans().of(plan).provider())) {
        throw new IllegalStateException(
            "AI plan " + plan + " uses the fake provider; not allowed in production");
      }
    }
    if (properties.openToAll() && consentDraft) {
      throw new IllegalStateException(
          "AI_OPEN_TO_ALL=true needs the final AI consent text (the current one is a draft)");
    }
  }
}
