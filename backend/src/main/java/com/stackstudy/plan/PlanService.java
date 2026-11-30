package com.stackstudy.plan;

import com.stackstudy.billing.BillingProperties;
import com.stackstudy.billing.BillingRules;
import com.stackstudy.billing.SubscriptionRepository;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Diz o plano de cada usuário (Fase 22): o da assinatura que o Stripe confirmou pelo webhook, com a
 * carência de pagamento falho ({@link BillingRules}). Cobrança desligada ({@code BILLING_ENABLED}
 * false) = todo mundo no Grátis. Quem decide limites (IA, arquivos, plano de estudo, espaço)
 * pergunta aqui; o front nunca decide o plano.
 */
@Service
public class PlanService {

  private final BillingProperties billing;
  private final SubscriptionRepository subscriptions;
  private final Clock clock;

  public PlanService(BillingProperties billing, SubscriptionRepository subscriptions, Clock clock) {
    this.billing = billing;
    this.subscriptions = subscriptions;
    this.clock = clock;
  }

  public Plan planOf(UUID userId) {
    if (!billing.enabled()) {
      return Plan.FREE;
    }
    return BillingRules.effectivePlan(
        subscriptions.findByUser(userId).orElse(null), clock.instant());
  }
}
