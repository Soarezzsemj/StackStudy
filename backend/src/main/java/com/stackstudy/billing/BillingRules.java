package com.stackstudy.billing;

import com.stackstudy.billing.SubscriptionRepository.SubscriptionRow;
import com.stackstudy.plan.Plan;
import java.time.Instant;
import java.util.Set;

/**
 * Regras puras do plano a partir do que o Stripe disse (testadas sem banco).
 *
 * <ul>
 *   <li>{@code active}/{@code trialing}: o plano da assinatura.
 *   <li>{@code past_due}/{@code unpaid} (pagamento falho): o plano até {@code grace_until}; depois,
 *       Grátis. Sem job: calculado a cada leitura.
 *   <li>Qualquer outro ({@code canceled}, {@code incomplete}, sem assinatura): Grátis.
 * </ul>
 */
public final class BillingRules {

  static final Set<String> ACTIVE = Set.of("active", "trialing");
  static final Set<String> PAST_DUE = Set.of("past_due", "unpaid");

  /** Situação mostrada na tela "Gerenciar assinatura". */
  public enum State {
    FREE,
    ACTIVE,
    CANCELING,
    PAST_DUE,
    GRACE_OVER
  }

  private BillingRules() {}

  public static Plan effectivePlan(SubscriptionRow row, Instant now) {
    if (row == null || row.plan() == null) {
      return Plan.FREE;
    }
    if (ACTIVE.contains(row.status())) {
      return row.plan();
    }
    if (PAST_DUE.contains(row.status())
        && row.graceUntil() != null
        && now.isBefore(row.graceUntil())) {
      return row.plan();
    }
    return Plan.FREE;
  }

  public static State state(SubscriptionRow row, Instant now) {
    if (row == null || row.plan() == Plan.FREE) {
      return State.FREE;
    }
    if (ACTIVE.contains(row.status())) {
      return row.cancelAtPeriodEnd() ? State.CANCELING : State.ACTIVE;
    }
    if (PAST_DUE.contains(row.status())) {
      return effectivePlan(row, now) == Plan.FREE ? State.GRACE_OVER : State.PAST_DUE;
    }
    return State.FREE;
  }

  /** Tem uma assinatura que ainda pode ser trocada, cancelada ou retomada. */
  public static boolean manageable(SubscriptionRow row) {
    return row != null
        && row.subscriptionId() != null
        && (ACTIVE.contains(row.status()) || PAST_DUE.contains(row.status()));
  }

  /** Ordem dos planos (para saber se a troca é upgrade). */
  public static int rank(Plan plan) {
    return switch (plan) {
      case FREE -> 0;
      case STUDENT -> 1;
      case PRO -> 2;
    };
  }

  /**
   * Upgrade imediato (cobrança proporcional) só para um plano maior na MESMA periodicidade.
   * Downgrade e troca de periodicidade valem na renovação.
   */
  public static boolean immediate(
      Plan current, BillingInterval currentInterval, Plan target, BillingInterval interval) {
    return rank(target) > rank(current) && interval == currentInterval;
  }
}
