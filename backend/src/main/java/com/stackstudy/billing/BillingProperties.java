package com.stackstudy.billing;

import com.stackstudy.plan.Plan;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.util.Optional;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;
import org.springframework.validation.annotation.Validated;

/**
 * Planos e cobrança ({@code stackstudy.billing.*}, Fase 22). Preços e limites são PROVISÓRIOS
 * ({@code provisional}): a tela avisa. Gerações de IA e limites de arquivo vêm das configurações da
 * IA ({@code stackstudy.ai.plans.*} e {@code stackstudy.ai.material.*}); aqui ficam o resto.
 *
 * @param enabled {@code BILLING_ENABLED}: false = todo mundo no Grátis e rotas de cobrança "em
 *     breve" (a página de planos continua)
 * @param provisional valores de exemplo (a tela mostra o aviso)
 * @param currency moeda dos preços (centavos)
 * @param gracePeriod pagamento falho: o plano continua por este tempo antes de cair para Grátis
 * @param stripe chaves e preços do Stripe (só por variável de ambiente)
 * @param legal textos de arrependimento e reembolso (PLACEHOLDER até a revisão jurídica)
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.billing")
public record BillingProperties(
    boolean enabled,
    boolean provisional,
    @NotBlank String currency,
    @NotNull Duration gracePeriod,
    @Valid @NotNull Plans plans,
    @Valid @NotNull Stripe stripe,
    @Valid @NotNull Legal legal) {

  /** Nível do plano de estudo (Fase 20) liberado pelo plano. */
  public enum StudyPlanLevel {
    NONE,
    SIMPLE,
    FULL
  }

  /**
   * Um plano: preço mensal e anual (centavos), espaço dos cadernos, histórico de questionários (0 =
   * completo), nível do plano de estudo, rótulo do modelo de IA e acesso antecipado.
   */
  public record PlanConfig(
      @Min(0) long monthlyCents,
      @Min(0) long yearlyCents,
      @NotNull DataSize storage,
      @Min(0) int historyDays,
      @NotNull StudyPlanLevel studyPlan,
      @NotBlank String aiModel,
      boolean earlyAccess) {}

  public record Plans(
      @Valid @NotNull PlanConfig free,
      @Valid @NotNull PlanConfig student,
      @Valid @NotNull PlanConfig pro) {

    public PlanConfig of(Plan plan) {
      return switch (plan) {
        case FREE -> free;
        case STUDENT -> student;
        case PRO -> pro;
      };
    }
  }

  /**
   * {@code secretKey} ({@code STRIPE_SECRET_KEY}), {@code webhookSecret} ({@code
   * STRIPE_WEBHOOK_SECRET}) e os IDs de preço por plano e periodicidade. {@code apiBase} e {@code
   * apiVersion} fixos (o teste troca a base por um Stripe falso).
   */
  public record Stripe(
      String secretKey,
      String webhookSecret,
      @NotBlank String apiBase,
      @NotBlank String apiVersion,
      @NotNull Duration webhookTolerance,
      @Valid @NotNull Prices prices) {

    /** Nunca imprime as chaves. */
    @Override
    public String toString() {
      return "Stripe[apiBase=" + apiBase + ", secretKey=***, webhookSecret=***]";
    }
  }

  public record Prices(
      String studentMonthly, String studentYearly, String proMonthly, String proYearly) {

    public String of(Plan plan, BillingInterval interval) {
      return switch (plan) {
        case STUDENT -> interval == BillingInterval.MONTH ? studentMonthly : studentYearly;
        case PRO -> interval == BillingInterval.MONTH ? proMonthly : proYearly;
        case FREE -> null;
      };
    }

    /** O plano e a periodicidade de um ID de preço (o que veio do Stripe). */
    public Optional<PriceRef> find(String priceId) {
      if (priceId == null || priceId.isBlank()) {
        return Optional.empty();
      }
      for (Plan plan : new Plan[] {Plan.STUDENT, Plan.PRO}) {
        for (BillingInterval interval : BillingInterval.values()) {
          if (priceId.equals(of(plan, interval))) {
            return Optional.of(new PriceRef(plan, interval));
          }
        }
      }
      return Optional.empty();
    }

    boolean complete() {
      return notBlank(studentMonthly)
          && notBlank(studentYearly)
          && notBlank(proMonthly)
          && notBlank(proYearly);
    }
  }

  public record PriceRef(Plan plan, BillingInterval interval) {}

  /** Textos de arrependimento (7 dias) e reembolso: PLACEHOLDER até a revisão jurídica. */
  public record Legal(@NotBlank String withdrawal, @NotBlank String refund) {}

  /** Cobrança ligada E com chaves e preços: só assim dá para assinar. */
  public boolean configured() {
    return enabled
        && notBlank(stripe.secretKey())
        && notBlank(stripe.webhookSecret())
        && stripe.prices().complete();
  }

  private static boolean notBlank(String s) {
    return s != null && !s.isBlank();
  }
}
