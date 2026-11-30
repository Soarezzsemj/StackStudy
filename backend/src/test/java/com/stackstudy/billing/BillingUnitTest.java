package com.stackstudy.billing;

import static org.assertj.core.api.Assertions.assertThat;

import com.stackstudy.billing.BillingRules.State;
import com.stackstudy.billing.SubscriptionRepository.SubscriptionRow;
import com.stackstudy.plan.Plan;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Assinatura do webhook e regras do plano (puras). */
class BillingUnitTest {

  static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");
  static final Duration TOLERANCE = Duration.ofMinutes(5);

  @Test
  void stripeSignatureChecksSecretTimestampAndTolerance() {
    String body = "{\"id\":\"evt_1\"}";
    String ok = StripeSignature.header(body, "whsec_a", NOW);
    assertThat(StripeSignature.valid(body, ok, "whsec_a", NOW, TOLERANCE)).isTrue();
    // Várias assinaturas (rotação do segredo): vale se alguma bater.
    assertThat(StripeSignature.valid(body, ok + ",v1=abcd", "whsec_a", NOW, TOLERANCE)).isTrue();
    assertThat(StripeSignature.valid(body, ok, "whsec_b", NOW, TOLERANCE)).isFalse();
    assertThat(StripeSignature.valid(body + " ", ok, "whsec_a", NOW, TOLERANCE)).isFalse();
    assertThat(StripeSignature.valid(body, ok, "whsec_a", NOW.plusSeconds(301), TOLERANCE))
        .isFalse();
    assertThat(StripeSignature.valid(body, "v1=" + "0".repeat(64), "whsec_a", NOW, TOLERANCE))
        .isFalse();
    assertThat(StripeSignature.valid(body, null, "whsec_a", NOW, TOLERANCE)).isFalse();
    assertThat(StripeSignature.valid(body, ok, "", NOW, TOLERANCE)).isFalse();
  }

  private static SubscriptionRow row(String status, boolean cancel, Instant grace) {
    return new SubscriptionRow(
        UUID.randomUUID(),
        "cus_1",
        "sub_1",
        Plan.STUDENT,
        BillingInterval.MONTH,
        status,
        NOW.plusSeconds(86400),
        cancel,
        grace,
        null,
        null,
        null,
        NOW,
        NOW);
  }

  @Test
  void effectivePlanAndStateFollowTheStripeStatusAndTheGrace() {
    assertThat(BillingRules.effectivePlan(null, NOW)).isEqualTo(Plan.FREE);
    assertThat(BillingRules.effectivePlan(row("active", false, null), NOW)).isEqualTo(Plan.STUDENT);
    assertThat(BillingRules.state(row("active", false, null), NOW)).isEqualTo(State.ACTIVE);
    assertThat(BillingRules.state(row("active", true, null), NOW)).isEqualTo(State.CANCELING);
    SubscriptionRow due = row("past_due", false, NOW.plusSeconds(60));
    assertThat(BillingRules.effectivePlan(due, NOW)).isEqualTo(Plan.STUDENT);
    assertThat(BillingRules.state(due, NOW)).isEqualTo(State.PAST_DUE);
    SubscriptionRow over = row("unpaid", false, NOW.minusSeconds(1));
    assertThat(BillingRules.effectivePlan(over, NOW)).isEqualTo(Plan.FREE);
    assertThat(BillingRules.state(over, NOW)).isEqualTo(State.GRACE_OVER);
    assertThat(BillingRules.effectivePlan(row("canceled", false, null), NOW)).isEqualTo(Plan.FREE);
    assertThat(BillingRules.effectivePlan(row("incomplete", false, null), NOW))
        .isEqualTo(Plan.FREE);
  }

  @Test
  void onlyUpgradesInTheSameIntervalAreImmediate() {
    BillingInterval m = BillingInterval.MONTH;
    BillingInterval y = BillingInterval.YEAR;
    assertThat(BillingRules.immediate(Plan.STUDENT, m, Plan.PRO, m)).isTrue();
    assertThat(BillingRules.immediate(Plan.PRO, m, Plan.STUDENT, m)).isFalse();
    assertThat(BillingRules.immediate(Plan.STUDENT, m, Plan.STUDENT, y)).isFalse();
    assertThat(BillingRules.immediate(Plan.STUDENT, m, Plan.PRO, y)).isFalse();
  }
}
