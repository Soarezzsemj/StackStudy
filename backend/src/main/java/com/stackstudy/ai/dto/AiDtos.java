package com.stackstudy.ai.dto;

import com.stackstudy.ai.AiKind;
import com.stackstudy.plan.Plan;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** DTOs da IA (Fase 18). Nenhum carrega material, prompt ou resposta crua do provedor. */
public final class AiDtos {

  private AiDtos() {}

  /** Por que a IA está indisponível agora: pausada, cheia (teto global) ou sem provedor pronto. */
  public enum Unavailable {
    PAUSED,
    BUSY,
    UNAVAILABLE
  }

  /**
   * GET /api/ai/usage. {@code available} = dá para gerar agora; {@code used}/{@code limit} em
   * unidades do mês, que renova em {@code renewsAt} (dia 1º, 00:00 no fuso {@code timeZone}).
   */
  public record UsageResponse(
      boolean enabled,
      boolean available,
      Unavailable unavailableReason,
      Plan plan,
      int used,
      int limit,
      int remaining,
      LocalDate periodStart,
      Instant renewsAt,
      String timeZone,
      Map<AiKind, Integer> costs,
      ConsentStatus consent) {}

  /** Situação do consentimento (sem o texto). */
  public record ConsentStatus(
      String version,
      boolean accepted,
      String acceptedVersion,
      Instant acceptedAt,
      Instant revokedAt) {}

  /**
   * GET /api/ai/consent: texto em Markdown e situação. {@code draft} = ainda sem texto jurídico.
   */
  public record ConsentResponse(String version, String text, boolean draft, ConsentStatus status) {}

  public record ConsentRequest(@NotBlank @Size(max = 20) String version) {}

  /** POST /api/ai/flashcards: material (texto) e quantas cartas, no máximo. */
  public record FlashcardsRequest(@NotBlank String text, @Min(1) @Max(30) Integer count) {}

  public record CardDraft(String front, String back) {}

  /** Rascunho gerado (nada foi salvo) e a cota depois da geração. */
  public record FlashcardsResponse(List<CardDraft> cards, UsageAfter usage) {}

  /** Cota resumida devolvida junto de cada geração. */
  public record UsageAfter(int used, int limit, int remaining, Instant renewsAt) {}

  // ---------------------------------------------------------------------------
  // Admin: só agregados (sem conteúdo, sem e-mail, sem id de usuário)
  // ---------------------------------------------------------------------------

  public record AdminAiDay(
      LocalDate day, int generations, int refunded, int units, long tokensIn, long tokensOut) {}

  public record AdminAiKind(AiKind kind, int generations, int refunded, int units) {}

  public record AdminAiSummary(
      boolean enabled,
      boolean paused,
      boolean openToAll,
      int invitedCount,
      LocalDate globalPeriod,
      int globalUsed,
      int globalLimit,
      int activeUsers30d,
      Map<Plan, String> models,
      List<AdminAiDay> days,
      List<AdminAiKind> kinds,
      int questionsSaved30d,
      int questionReports30d) {}
}
