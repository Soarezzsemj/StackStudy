package com.stackstudy.ai;

import com.stackstudy.ai.AiProperties.PlanRoute;
import com.stackstudy.ai.provider.AiProvider;
import com.stackstudy.plan.Plan;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Escolhe provedor e modelo pelo plano do usuário, a partir da configuração ({@code
 * stackstudy.ai.plans.*}). Confere tudo no boot e falha com mensagem clara se:
 *
 * <ul>
 *   <li>um plano aponta para provedor desconhecido ou modelo com nome inválido;
 *   <li>STUDENT ou PRO aponta para modelo com {@code paidTier=false} (quem paga nunca usa o nível
 *       gratuito, em que o provedor pode usar o material para treinar);
 *   <li>o nível declarado no plano não é o da credencial do provedor (ex.: {@code paidTier=true} no
 *       {@code gemini}, que é a chave do projeto gratuito).
 * </ul>
 */
@Component
public class AiRouter {

  /** Nome de modelo seguro para ir no caminho da URL. */
  private static final Pattern MODEL_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,79}");

  /** Rota resolvida: provedor, modelo, nível e cota do plano. */
  public record Route(Plan plan, AiProvider provider, String model, boolean paidTier, int units) {}

  private final Map<Plan, Route> routes;

  public AiRouter(AiProperties properties, List<AiProvider> providers) {
    this.routes = build(properties.plans(), providers);
  }

  public Route route(Plan plan) {
    return routes.get(plan);
  }

  static Map<Plan, Route> build(AiProperties.Plans plans, List<AiProvider> providers) {
    Map<String, AiProvider> byId = new LinkedHashMap<>();
    for (AiProvider p : providers) {
      if (byId.put(p.id(), p) != null) {
        throw new IllegalStateException("Duplicate AI provider id: " + p.id());
      }
    }
    Map<Plan, Route> out = new EnumMap<>(Plan.class);
    for (Plan plan : Plan.values()) {
      PlanRoute config = plans.of(plan);
      String key = "stackstudy.ai.plans." + plan.name().toLowerCase(java.util.Locale.ROOT);
      AiProvider provider = byId.get(config.provider());
      if (provider == null) {
        throw new IllegalStateException(
            key
                + ".provider: unknown AI provider '"
                + config.provider()
                + "' (known: "
                + String.join(", ", byId.keySet())
                + ")");
      }
      if (!MODEL_NAME.matcher(config.model()).matches()) {
        throw new IllegalStateException(key + ".model: invalid model name");
      }
      if (plan.paying() && !config.paidTier()) {
        throw new IllegalStateException(
            key
                + ": plan "
                + plan
                + " must use a model with paidTier=true"
                + " (paying users are never routed to a provider's free tier)");
      }
      provider
          .paidTier()
          .filter(tier -> tier != config.paidTier())
          .ifPresent(
              tier -> {
                throw new IllegalStateException(
                    key
                        + ": provider '"
                        + provider.id()
                        + "' is a "
                        + (tier ? "paid-tier" : "free-tier")
                        + " credential, but paidTier="
                        + config.paidTier()
                        + " was configured");
              });
      out.put(
          plan,
          new Route(plan, provider, config.model(), config.paidTier(), config.monthlyUnits()));
    }
    return out;
  }
}
