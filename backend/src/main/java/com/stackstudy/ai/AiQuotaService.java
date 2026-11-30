package com.stackstudy.ai;

import com.stackstudy.ai.AiRouter.Route;
import com.stackstudy.ai.AiUsageRepository.Held;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reserva e confirmação de unidades. Reservar ANTES de chamar o provedor (cada passo na sua
 * transação curta; a chamada ao provedor fica fora de qualquer transação), confirmar no sucesso e
 * devolver na falha. Sem job em segundo plano: reservas presas (servidor caiu no meio) voltam na
 * próxima reserva do mesmo usuário.
 */
@Service
public class AiQuotaService {

  /** Reserva aberta; vai junto até a confirmação ou a devolução. */
  public record Reservation(UUID id, UUID userId, int units, LocalDate period, LocalDate global) {}

  private final AiUsageRepository usage;
  private final AiProperties properties;
  private final Clock clock;

  public AiQuotaService(AiUsageRepository usage, AiProperties properties, Clock clock) {
    this.usage = usage;
    this.properties = properties;
    this.clock = clock;
  }

  /**
   * Separa as unidades do mês do usuário (fuso {@code zone}) e do teto global. Sem espaço no mês:
   * AI_QUOTA_EXCEEDED; sem espaço no global: AI_BUSY (e a reserva do usuário é desfeita junto).
   */
  @Transactional
  public Reservation reserve(UUID userId, ZoneId zone, AiKind kind, Route route) {
    return reserve(userId, zone, kind, properties.costOf(kind), route);
  }

  /** Como {@link #reserve(UUID, ZoneId, AiKind, Route)}, com o custo da geração já decidido. */
  @Transactional
  public Reservation reserve(UUID userId, ZoneId zone, AiKind kind, int units, Route route) {
    if (units < 1) {
      throw new IllegalArgumentException("units must be positive");
    }
    Instant now = clock.instant();
    for (Held stale :
        usage.refundStale(userId, now.minus(properties.staleReservationAfter()), now)) {
      release(userId, stale);
    }
    LocalDate period = AiPeriod.of(zone, now).start();
    LocalDate global = AiPeriod.globalStart(now);
    if (!usage.tryReserveUser(userId, period, units, route.units())) {
      throw new ApiException(ErrorCode.AI_QUOTA_EXCEEDED, "Monthly AI limit reached");
    }
    if (!usage.tryReserveGlobal(global, units, properties.globalMonthlyUnits())) {
      // A exceção desfaz a transação inteira, inclusive a reserva do usuário.
      throw new ApiException(ErrorCode.AI_BUSY, "AI is busy, try again later");
    }
    UUID id = UUID.randomUUID();
    usage.insertReserved(
        id,
        userId,
        kind,
        units,
        route.plan().name(),
        route.provider().id(),
        route.model(),
        period,
        global,
        now);
    return new Reservation(id, userId, units, period, global);
  }

  @Transactional
  public void confirm(Reservation r, int tokensIn, int tokensOut, long durationMs) {
    usage.markSucceeded(r.id(), tokensIn, tokensOut, durationMs, clock.instant());
  }

  /** Devolve as unidades (uma vez só, mesmo se chamado de novo). */
  @Transactional
  public void refund(
      Reservation r, String errorCode, int tokensIn, int tokensOut, long durationMs) {
    Held held =
        usage.markRefunded(r.id(), errorCode, tokensIn, tokensOut, durationMs, clock.instant());
    if (held != null) {
      release(r.userId(), held);
    }
  }

  /** Segunda etapa de uma geração já cobrada deu certo: só acrescenta tokens e duração. */
  @Transactional
  public void recordFollowUp(
      UUID usageId, UUID userId, int tokensIn, int tokensOut, long durationMs) {
    usage.addFollowUp(usageId, userId, tokensIn, tokensOut, durationMs);
  }

  /**
   * Segunda etapa falhou: devolve as unidades da geração já confirmada (uma vez só). Usado pela
   * leitura de material em duas etapas (Fase 19), que cobra uma geração só.
   */
  @Transactional
  public void refundConfirmed(
      UUID usageId, UUID userId, String errorCode, int tokensIn, int tokensOut, long durationMs) {
    Held held =
        usage.markSucceededRefunded(usageId, userId, errorCode, tokensIn, tokensOut, durationMs);
    if (held != null) {
      release(userId, held);
    }
  }

  @Transactional(readOnly = true)
  public int used(UUID userId, LocalDate period) {
    return usage.usedByUser(userId, period);
  }

  @Transactional(readOnly = true)
  public boolean globalExhausted() {
    return usage.usedGlobal(AiPeriod.globalStart(clock.instant()))
        >= properties.globalMonthlyUnits();
  }

  private void release(UUID userId, Held held) {
    usage.releaseUser(userId, held.periodStart(), held.units());
    usage.releaseGlobal(held.globalPeriod(), held.units());
  }
}
