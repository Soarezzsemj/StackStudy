package com.stackstudy.billing.dto;

import com.stackstudy.billing.BillingInterval;
import com.stackstudy.billing.BillingProperties.StudyPlanLevel;
import com.stackstudy.billing.BillingRules.State;
import com.stackstudy.plan.Plan;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;

/**
 * DTOs de planos e assinatura (Fase 22). Nenhum leva dado de cartão (não existe no app) nem os IDs
 * do Stripe: o cliente e o preço são decididos só no servidor.
 */
public final class BillingDtos {

  private BillingDtos() {}

  /** Um plano do catálogo, com os limites que valem para ele. */
  public record PlanCard(
      Plan plan,
      long monthlyCents,
      long yearlyCents,
      int aiGenerations,
      long maxFileBytes,
      int maxPages,
      long storageBytes,
      int historyDays,
      StudyPlanLevel studyPlan,
      String aiModel,
      boolean earlyAccess) {}

  /**
   * Página "Planos" (pública). {@code billingAvailable}: dá para assinar agora; false = "em breve".
   * {@code provisional}: valores de exemplo. Textos legais = PLACEHOLDER até a revisão jurídica.
   */
  public record Catalog(
      boolean billingAvailable,
      boolean provisional,
      String currency,
      long gracePeriodDays,
      List<PlanCard> plans,
      String withdrawalText,
      String refundText) {}

  public record Usage(
      int aiUsed, int aiLimit, Instant aiRenewsAt, long storageUsed, long storageLimit) {}

  /** O que fica somente leitura (nada é apagado). */
  public record ReadOnly(boolean notes, int studyPlans) {}

  /**
   * "Gerenciar assinatura". {@code plan} é o efetivo (o que vale agora); {@code onFree}: o que
   * ficaria somente leitura se voltasse ao Grátis (mostrado antes de confirmar o cancelamento).
   */
  public record SubscriptionView(
      boolean billingEnabled,
      boolean billingAvailable,
      Plan plan,
      State state,
      BillingInterval interval,
      long priceCents,
      String currency,
      Instant subscribedSince,
      Instant currentPeriodEnd,
      boolean cancelAtPeriodEnd,
      Instant graceUntil,
      Plan pendingPlan,
      BillingInterval pendingInterval,
      Usage usage,
      ReadOnly readOnly,
      ReadOnly onFree) {}

  /** Plano e periodicidade escolhidos; o preço vem da configuração do servidor. */
  public record PlanChoice(@NotNull Plan plan, @NotNull BillingInterval interval) {}

  public record Redirect(String url) {}

  /** {@code immediate}: upgrade já valendo (após o webhook); senão, vale em {@code effectiveAt}. */
  public record ChangeResult(boolean immediate, Instant effectiveAt) {}

  /** Admin: assinaturas por plano e status (só contagens). */
  public record AdminBillingCount(String plan, String status, long users) {}

  public record AdminBilling(boolean enabled, boolean configured, List<AdminBillingCount> counts) {}
}
