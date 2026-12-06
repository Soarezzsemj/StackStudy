package com.stackstudy.ai;

import com.stackstudy.plan.Plan;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Configuração da IA ({@code stackstudy.ai.*}); tudo sobrescrevível por variável (ver DEPLOY.md).
 *
 * @param enabled {@code AI_ENABLED}: false = toda rota {@code /api/ai/**} responde 404
 * @param killSwitch {@code AI_KILL_SWITCH}: true = IA pausada (há também a linha {@code
 *     ai_settings.kill_switch}, lida a cada chamada, que pausa sem reiniciar)
 * @param allowedEmails {@code AI_ALLOWED_EMAILS}: convidados da fase de teste
 * @param openToAll {@code AI_OPEN_TO_ALL}: true = todo usuário enxerga a IA (sem lista)
 * @param timeout tempo máximo de cada chamada ao provedor
 * @param maxInputChars tamanho máximo do material enviado
 * @param maxOutputTokens teto de tokens da resposta pedido ao provedor
 * @param requestsPerMinute gerações por minuto por usuário (além da cota mensal)
 * @param globalMonthlyUnits {@code AI_GLOBAL_MONTHLY_UNITS}: teto de unidades do mês (todos juntos)
 * @param costUnits {@code AI_COST_UNITS}: custo por tipo, ex.: {@code FLASHCARDS=1,STUDY_PLAN=3}
 * @param staleReservationAfter reserva mais velha que isso é devolvida (servidor caiu no meio)
 * @param plans provedor, modelo, nível pago e cota de cada plano
 * @param consent versão e arquivo do texto de consentimento
 * @param gemini chaves e endereço da API do Gemini
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.ai")
public record AiProperties(
    boolean enabled,
    boolean killSwitch,
    List<String> allowedEmails,
    boolean openToAll,
    @NotNull Duration timeout,
    @Min(1) int maxInputChars,
    @Min(1) int maxOutputTokens,
    @Min(1) int requestsPerMinute,
    @Min(0) int globalMonthlyUnits,
    @NotBlank String costUnits,
    @NotNull Duration staleReservationAfter,
    @Valid @NotNull Plans plans,
    @Valid @NotNull Consent consent,
    @Valid @NotNull Gemini gemini) {

  /** Rota de um plano. {@code paidTier}: o modelo está num nível pago do provedor. */
  public record PlanRoute(
      @NotBlank String provider,
      @NotBlank String model,
      boolean paidTier,
      @Min(0) int monthlyUnits) {}

  public record Plans(
      @Valid @NotNull PlanRoute free,
      @Valid @NotNull PlanRoute student,
      @Valid @NotNull PlanRoute pro) {

    public PlanRoute of(Plan plan) {
      return switch (plan) {
        case FREE -> free;
        case STUDENT -> student;
        case PRO -> pro;
      };
    }
  }

  /** {@code version}: {@code AI_CONSENT_VERSION}; {@code file}: Markdown com o texto exibido. */
  public record Consent(@NotBlank @Size(max = 20) String version, @NotBlank String file) {}

  /**
   * {@code apiKey}: {@code GEMINI_API_KEY} (projeto do nível gratuito); {@code paidApiKey}: {@code
   * GEMINI_PAID_API_KEY} (projeto com faturamento, para quem paga). Vazia = provedor indisponível.
   */
  public record Gemini(
      String apiKey, String paidApiKey, @NotBlank String baseUrl, @Valid @NotNull Retry retry) {

    /** Nunca imprime as chaves (o record padrão imprimiria). */
    @Override
    public String toString() {
      return "Gemini[baseUrl=" + baseUrl + ", apiKey=***, paidApiKey=***]";
    }
  }

  /**
   * Nova tentativa do Gemini só para 429, 503 e falha de rede/tempo. {@code maxAttempts}: chamadas
   * no total (1 = sem repetir); espera = {@code initialDelay} dobrando a cada tentativa (teto
   * {@code maxDelay}) mais um aleatório de até {@code jitter}; {@code Retry-After} vale no lugar da
   * espera calculada. {@code totalBudget}: tempo máximo de todas as tentativas e esperas juntas.
   */
  public record Retry(
      @Min(1) int maxAttempts,
      @NotNull Duration initialDelay,
      @NotNull Duration maxDelay,
      @NotNull Duration jitter,
      @NotNull Duration totalBudget) {}

  public AiProperties {
    allowedEmails =
        allowedEmails == null
            ? List.of()
            : allowedEmails.stream()
                .map(e -> e.trim().toLowerCase(Locale.ROOT))
                .filter(e -> !e.isEmpty())
                .distinct()
                .toList();
    // Falha cedo (no boot) se o custo estiver malformado.
    parseCosts(costUnits);
  }

  /** Unidades por tipo de geração. */
  public Map<AiKind, Integer> costs() {
    return parseCosts(costUnits);
  }

  public int costOf(AiKind kind) {
    return costs().get(kind);
  }

  /**
   * {@code FLASHCARDS=1,QUIZ=1,NOTE_SUMMARY=1,STUDY_PLAN=3} (maiúsculas ou minúsculas). Todo tipo
   * precisa aparecer, com custo de 1 a 100.
   */
  static Map<AiKind, Integer> parseCosts(String value) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException("AI_COST_UNITS must not be empty");
    }
    Map<AiKind, Integer> out = new EnumMap<>(AiKind.class);
    for (String pair : value.split(",")) {
      String[] kv = pair.split("=");
      if (kv.length != 2) {
        throw new IllegalArgumentException(
            "AI_COST_UNITS: expected KIND=units, got '" + pair + "'");
      }
      AiKind kind;
      int units;
      try {
        kind = AiKind.valueOf(kv[0].trim().toUpperCase(Locale.ROOT));
        units = Integer.parseInt(kv[1].trim());
      } catch (IllegalArgumentException ex) {
        throw new IllegalArgumentException("AI_COST_UNITS: invalid entry '" + pair + "'", ex);
      }
      if (units < 1 || units > 100) {
        throw new IllegalArgumentException("AI_COST_UNITS: " + kind + " must cost 1 to 100 units");
      }
      out.put(kind, units);
    }
    for (AiKind kind : AiKind.values()) {
      if (!out.containsKey(kind)) {
        throw new IllegalArgumentException("AI_COST_UNITS: missing cost for " + kind);
      }
    }
    return Collections.unmodifiableMap(out);
  }
}
