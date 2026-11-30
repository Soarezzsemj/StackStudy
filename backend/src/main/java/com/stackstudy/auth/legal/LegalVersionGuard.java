package com.stackstudy.auth.legal;

import com.stackstudy.ai.AiProperties;
import com.stackstudy.auth.SignupProperties;
import com.stackstudy.billing.BillingProperties;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Os recursos novos (IA, cobrança, login com Google) só ligam com os Termos e a Política que falam
 * deles publicados (Fase 23): com qualquer um ligado e {@code TERMS_VERSION}/{@code
 * PRIVACY_VERSION} anteriores a {@link #FEATURES_SINCE}, o app não sobe. Versões são datas
 * AAAA-MM-DD (a 1.0 antiga vem antes de qualquer data na comparação).
 */
@Component
public class LegalVersionGuard {

  /** Primeira versão dos documentos que cobre IA, cadernos, Google e pagamentos. */
  public static final String FEATURES_SINCE = "2026-11-30";

  private final SignupProperties signup;
  private final AiProperties ai;
  private final BillingProperties billing;

  public LegalVersionGuard(SignupProperties signup, AiProperties ai, BillingProperties billing) {
    this.signup = signup;
    this.ai = ai;
    this.billing = billing;
  }

  @EventListener(ApplicationReadyEvent.class)
  void onReady() {
    check(
        ai.enabled(),
        billing.enabled(),
        signup.google().enabled(),
        signup.termsVersion(),
        signup.privacyVersion());
  }

  /** Falha (com os nomes dos recursos ligados) se as versões forem anteriores às necessárias. */
  public static void check(
      boolean aiEnabled,
      boolean billingEnabled,
      boolean googleEnabled,
      String termsVersion,
      String privacyVersion) {
    List<String> on = new ArrayList<>();
    if (aiEnabled) {
      on.add("AI_ENABLED");
    }
    if (billingEnabled) {
      on.add("BILLING_ENABLED");
    }
    if (googleEnabled) {
      on.add("AUTH_GOOGLE_ENABLED");
    }
    if (on.isEmpty()) {
      return;
    }
    if (older(termsVersion) || older(privacyVersion)) {
      throw new IllegalStateException(
          String.join(", ", on)
              + " needs TERMS_VERSION and PRIVACY_VERSION >= "
              + FEATURES_SINCE
              + " (publish the updated Terms and Privacy Policy first; see DEPLOY.md)");
    }
  }

  private static boolean older(String version) {
    return version == null || version.compareTo(FEATURES_SINCE) < 0;
  }
}
