package com.stackstudy.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiConsentService.Latest;
import com.stackstudy.ai.AiQuotaService.Reservation;
import com.stackstudy.ai.AiRouter.Route;
import com.stackstudy.ai.dto.AiDtos.ConsentResponse;
import com.stackstudy.ai.dto.AiDtos.ConsentStatus;
import com.stackstudy.ai.dto.AiDtos.Unavailable;
import com.stackstudy.ai.dto.AiDtos.UsageAfter;
import com.stackstudy.ai.dto.AiDtos.UsageResponse;
import com.stackstudy.ai.provider.AiProvider.AiRequest;
import com.stackstudy.ai.provider.AiProvider.AiResponse;
import com.stackstudy.ai.provider.AiProviderException;
import com.stackstudy.auth.User;
import com.stackstudy.auth.UserRepository;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.plan.Plan;
import com.stackstudy.plan.PlanService;
import com.stackstudy.session.DeepWorkStatsService;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Porta única da IA: nenhuma feature chama provedor direto. Ordem de cada geração:
 *
 * <ol>
 *   <li>IA visível para o usuário (senão 404) e limite por minuto (429);
 *   <li>pausa (AI_BUSY), consentimento vigente (AI_CONSENT_REQUIRED) e tamanho do material;
 *   <li>rota pelo plano; provedor indisponível = AI_BUSY, sem cobrar;
 *   <li>reserva das unidades (cota do mês e teto global, atômica);
 *   <li>chamada ao provedor (fora de transação); JSON fora do esquema = uma nova tentativa;
 *   <li>sucesso confirma; qualquer falha devolve as unidades.
 * </ol>
 *
 * <p>Log: só metadados (usuário, tipo, plano, modelo, tokens, duração, resultado). Nunca o
 * material, as instruções, a resposta nem a chave.
 */
@Service
public class AiService {

  private static final Logger log = LoggerFactory.getLogger(AiService.class);

  /** Tentativas quando a resposta não bate com o esquema: a original + uma. */
  static final int MAX_ATTEMPTS = 2;

  /** Resultado de uma geração e a cota depois dela. */
  public record Generated<T>(T value, UsageAfter usage, UUID usageId) {}

  private final AiProperties properties;
  private final AiAccess access;
  private final AiRouter router;
  private final AiQuotaService quota;
  private final AiConsentService consent;
  private final PlanService plans;
  private final UserRepository users;
  private final CurrentUser currentUser;
  private final RateLimiter limiter;
  private final ObjectMapper json;
  private final Clock clock;

  public AiService(
      AiProperties properties,
      AiAccess access,
      AiRouter router,
      AiQuotaService quota,
      AiConsentService consent,
      PlanService plans,
      UserRepository users,
      CurrentUser currentUser,
      RateLimiter limiter,
      ObjectMapper json,
      Clock clock) {
    this.properties = properties;
    this.access = access;
    this.router = router;
    this.quota = quota;
    this.consent = consent;
    this.plans = plans;
    this.users = users;
    this.currentUser = currentUser;
    this.limiter = limiter;
    this.json = json;
    this.clock = clock;
  }

  // ---------------------------------------------------------------------------
  // Uso e consentimento
  // ---------------------------------------------------------------------------

  public UsageResponse usage(String tz) {
    User user = visibleUser();
    Plan plan = plans.planOf(user.getId());
    Route route = router.route(plan);
    ZoneId zone = zoneOf(user, tz);
    AiPeriod period = AiPeriod.of(zone, clock.instant());
    int used = quota.used(user.getId(), period.start());
    Unavailable reason = null;
    if (access.paused()) {
      reason = Unavailable.PAUSED;
    } else if (!route.provider().available()) {
      reason = Unavailable.UNAVAILABLE;
    } else if (quota.globalExhausted()) {
      reason = Unavailable.BUSY;
    }
    return new UsageResponse(
        true,
        reason == null,
        reason,
        plan,
        used,
        route.units(),
        Math.max(0, route.units() - used),
        period.start(),
        period.renewsAt(),
        zone.getId(),
        properties.costs(),
        status(consent.latest(user.getId())));
  }

  public ConsentResponse consentText() {
    User user = visibleUser();
    return new ConsentResponse(
        consent.version(), consent.text(), consent.draft(), status(consent.latest(user.getId())));
  }

  public ConsentStatus acceptConsent(String version) {
    User user = visibleUser();
    consent.accept(user.getId(), version);
    log.info("ai_consent user={} action=ACCEPT version={}", user.getId(), consent.version());
    return status(consent.latest(user.getId()));
  }

  public void revokeConsent() {
    User user = visibleUser();
    consent.revoke(user.getId());
    log.info("ai_consent user={} action=REVOKE", user.getId());
  }

  private ConsentStatus status(Latest latest) {
    return new ConsentStatus(
        consent.version(),
        consent.valid(latest),
        latest == null ? null : latest.version(),
        latest == null ? null : latest.acceptedAt(),
        latest == null ? null : latest.revokedAt());
  }

  // ---------------------------------------------------------------------------
  // Geração
  // ---------------------------------------------------------------------------

  /**
   * Usuário pronto para gerar, o plano dele (limites do material dependem do plano) e se está na
   * lista de convidados (que libera funções de plano pago enquanto elas não existem).
   */
  public record Ready(UUID userId, Plan plan, boolean invited) {}

  /**
   * Checagens baratas ANTES de ler um material (Fase 19): IA visível (404), pausa (AI_BUSY),
   * consentimento (AI_CONSENT_REQUIRED), provedor disponível e cota com espaço para {@code kind}
   * (AI_QUOTA_EXCEEDED). Não reserva nada: a reserva continua sendo feita em {@link #generate}.
   */
  public Ready precheck(AiKind kind, String tz) {
    return precheck(kind, properties.costOf(kind), tz);
  }

  /** Como {@link #precheck(AiKind, String)}, com o custo já decidido ({@code units}). */
  public Ready precheck(AiKind kind, int units, String tz) {
    User user = visibleUser();
    UUID userId = user.getId();
    if (access.paused()) {
      throw busy();
    }
    if (!consent.hasValid(userId)) {
      throw consentRequired();
    }
    Plan plan = plans.planOf(userId);
    Route route = router.route(plan);
    if (!route.provider().available()) {
      throw unavailable();
    }
    ZoneId zone = zoneOf(user, tz);
    int used = quota.used(userId, AiPeriod.of(zone, clock.instant()).start());
    if (used + units > route.units()) {
      throw new ApiException(ErrorCode.AI_QUOTA_EXCEEDED, "Monthly AI limit reached");
    }
    return new Ready(userId, plan, access.invited(user.getEmail()));
  }

  /** Usuário logado com a IA visível (senão 404), para as rotas de IA que não geram nada. */
  public UUID requireVisible() {
    return visibleUser().getId();
  }

  /** Plano e convite do usuário logado, sem outras checagens (a IA precisa estar visível). */
  public Ready currentReady() {
    User user = visibleUser();
    return new Ready(user.getId(), plans.planOf(user.getId()), access.invited(user.getEmail()));
  }

  /** Fuso do usuário logado (perfil; sem ele, {@code tz}; sem nenhum, UTC). */
  public ZoneId currentZone(String tz) {
    return zoneOf(visibleUser(), tz);
  }

  /** Plano do usuário logado (a IA precisa estar visível para ele). */
  public Plan currentPlan() {
    return plans.planOf(visibleUser().getId());
  }

  public <T> Generated<T> generate(AiTask<T> task, String material, String tz) {
    return generate(task, material, properties.maxInputChars(), tz);
  }

  /** Gera cobrando {@code task.kind()}; {@code maxChars} é o teto do material desta chamada. */
  public <T> Generated<T> generate(AiTask<T> task, String material, int maxChars, String tz) {
    Start start = start(task, material, maxChars, tz);
    UUID userId = start.user().getId();
    int units = task.units() == null ? properties.costOf(task.kind()) : task.units();
    Reservation reservation =
        quota.reserve(userId, start.zone(), task.kind(), units, start.route());
    Outcome<T> outcome = call(start, task);
    if (outcome.ok()) {
      quota.confirm(reservation, outcome.tokensIn(), outcome.tokensOut(), outcome.ms());
      logCall(userId, task, start.route(), outcome, "OK");
      return new Generated<>(
          outcome.value(), usageAfter(start, reservation.period()), reservation.id());
    }
    quota.refund(
        reservation, outcome.failure(), outcome.tokensIn(), outcome.tokensOut(), outcome.ms());
    logCall(userId, task, start.route(), outcome, outcome.failure());
    throw failureOf(outcome.failure());
  }

  /**
   * Segunda etapa de uma geração JÁ cobrada ({@code chargedUsageId}, confirmada pela primeira
   * etapa): chama o provedor sem reservar de novo. Qualquer falha (checagens, provedor, esquema,
   * poucos itens) devolve a unidade da primeira etapa: o estudante só paga o que recebeu.
   */
  public <T> Generated<T> generateFollowUp(
      UUID chargedUsageId, AiTask<T> task, String material, int maxChars, String tz) {
    UUID currentId = currentUser.id();
    Start start;
    try {
      start = start(task, material, maxChars, tz);
    } catch (RuntimeException ex) {
      quota.refundConfirmed(chargedUsageId, currentId, "PRECHECK", 0, 0, 0);
      throw ex;
    }
    UUID userId = start.user().getId();
    Outcome<T> outcome = call(start, task);
    if (outcome.ok()) {
      quota.recordFollowUp(
          chargedUsageId, userId, outcome.tokensIn(), outcome.tokensOut(), outcome.ms());
      logCall(userId, task, start.route(), outcome, "OK_FOLLOW_UP");
      AiPeriod period = AiPeriod.of(start.zone(), clock.instant());
      return new Generated<>(outcome.value(), usageAfter(start, period.start()), chargedUsageId);
    }
    quota.refundConfirmed(
        chargedUsageId,
        userId,
        outcome.failure(),
        outcome.tokensIn(),
        outcome.tokensOut(),
        outcome.ms());
    logCall(userId, task, start.route(), outcome, outcome.failure() + "_FOLLOW_UP");
    throw failureOf(outcome.failure());
  }

  /** Tudo que foi conferido antes da reserva. */
  private record Start(User user, ZoneId zone, Route route, String input) {}

  /**
   * Resultado da chamada ao provedor: valor ou motivo da falha (código fixo). {@code httpStatus} e
   * {@code providerCode} vêm do erro do provedor (0 e null quando não houve).
   */
  private record Outcome<T>(
      T value,
      String failure,
      int tokensIn,
      int tokensOut,
      long ms,
      int attempts,
      int httpStatus,
      String providerCode) {
    boolean ok() {
      return failure == null;
    }
  }

  private Start start(AiTask<?> task, String material, int maxChars, String tz) {
    User user = visibleUser();
    UUID userId = user.getId();
    RateLimiter.Decision decision =
        limiter.acquire("ai:" + userId, properties.requestsPerMinute(), Duration.ofMinutes(1));
    if (!decision.allowed()) {
      throw new RateLimitedException(decision.retryAfterSeconds());
    }
    if (access.paused()) {
      log.info("ai_call user={} kind={} result=PAUSED", userId, task.kind());
      throw busy();
    }
    if (!consent.hasValid(userId)) {
      throw consentRequired();
    }
    String input = AiPrompts.clean(material).strip();
    if (input.isEmpty()) {
      throw ApiException.invalidField("text", "must not be blank");
    }
    if (input.length() > maxChars) {
      throw ApiException.invalidField("text", "must be at most " + maxChars + " characters");
    }
    ZoneId zone = zoneOf(user, tz);
    Plan plan = plans.planOf(userId);
    Route route = router.route(plan);
    if (!route.provider().available()) {
      log.warn(
          "ai_call user={} kind={} plan={} provider={} result=PROVIDER_UNAVAILABLE",
          userId,
          task.kind(),
          plan,
          route.provider().id());
      throw unavailable();
    }
    return new Start(user, zone, route, input);
  }

  /** Chama o provedor (fora de transação); esquema inválido ou poucos itens = nova tentativa. */
  private <T> Outcome<T> call(Start start, AiTask<T> task) {
    AiPrompts.Prompt prompt = AiPrompts.build(task.instructions(), start.input());
    AiRequest request =
        new AiRequest(
            task.kind(),
            start.route().model(),
            prompt.instructions(),
            prompt.input(),
            task.schema(),
            properties.maxOutputTokens(),
            properties.timeout());

    long started = System.nanoTime();
    int tokensIn = 0;
    int tokensOut = 0;
    String failure = "INVALID_OUTPUT";
    int attempts = 0;
    int httpStatus = 0;
    String providerCode = null;
    try {
      while (attempts < MAX_ATTEMPTS) {
        attempts++;
        AiResponse response = start.route().provider().generate(request);
        tokensIn += Math.max(0, response.tokensIn());
        tokensOut += Math.max(0, response.tokensOut());
        JsonNode node = parse(response.content());
        if (node != null && task.schema().validate(node).isEmpty()) {
          T value = task.read(node);
          if (task.acceptable(value)) {
            return new Outcome<>(
                value, null, tokensIn, tokensOut, elapsedMs(started), attempts, 0, null);
          }
          failure = "TOO_FEW_ITEMS";
        } else {
          failure = "INVALID_OUTPUT";
        }
      }
    } catch (AiProviderException ex) {
      failure = ex.reason().name();
      httpStatus = ex.httpStatus();
      providerCode = ex.providerCode();
    } catch (RuntimeException ex) {
      // Só o tipo: a mensagem poderia carregar texto do provedor ou do material.
      failure = "ERROR";
      log.error(
          "ai_call user={} kind={} unexpected={}",
          start.user().getId(),
          task.kind(),
          ex.getClass().getName());
    }
    return new Outcome<>(
        null, failure, tokensIn, tokensOut, elapsedMs(started), attempts, httpStatus, providerCode);
  }

  private UsageAfter usageAfter(Start start, LocalDate period) {
    int used = quota.used(start.user().getId(), period);
    int limit = start.route().units();
    return new UsageAfter(
        used,
        limit,
        Math.max(0, limit - used),
        AiPeriod.of(start.zone(), clock.instant()).renewsAt());
  }

  private static ApiException failureOf(String failure) {
    ErrorCode code = errorCodeOf(failure);
    return switch (code) {
      case AI_INVALID_OUTPUT -> new ApiException(code, "AI could not generate a valid answer");
      case AI_TOO_FEW_ITEMS -> new ApiException(code, "AI returned too few valid items");
      case AI_UNAVAILABLE -> unavailable();
      case AI_BUSY -> busy();
      default -> new ApiException(ErrorCode.INTERNAL_ERROR, "Unexpected error");
    };
  }

  /**
   * Falha da chamada → código para a tela. "Cheia" (AI_BUSY) só quando esperar resolve: 429/5xx,
   * rede e tempo esgotado. 4xx do provedor (chave, modelo, API desligada) e provedor sem chave =
   * AI_UNAVAILABLE ("indisponível"), porque tentar de novo não adianta.
   */
  static ErrorCode errorCodeOf(String failure) {
    return switch (failure) {
      case "INVALID_OUTPUT", "BLOCKED" -> ErrorCode.AI_INVALID_OUTPUT;
      case "TOO_FEW_ITEMS" -> ErrorCode.AI_TOO_FEW_ITEMS;
      case "BUSY", "TIMEOUT" -> ErrorCode.AI_BUSY;
      case "REJECTED", "UNAVAILABLE" -> ErrorCode.AI_UNAVAILABLE;
      default -> ErrorCode.INTERNAL_ERROR;
    };
  }

  private static ApiException unavailable() {
    return new ApiException(ErrorCode.AI_UNAVAILABLE, "AI is unavailable right now");
  }

  private static ApiException consentRequired() {
    return new ApiException(ErrorCode.AI_CONSENT_REQUIRED, "Accept the AI consent first");
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  /** Usuário logado, se a IA estiver visível para ele; senão 404 (como rota inexistente). */
  private User visibleUser() {
    User user = users.findById(currentUser.id()).orElseThrow(() -> ApiException.notFound("User"));
    if (!access.visibleTo(user.getEmail())) {
      throw ApiException.notFound("Resource");
    }
    return user;
  }

  /** Fuso do perfil; sem ele, o do navegador ({@code tz}); sem nenhum, UTC. */
  static ZoneId zoneOf(User user, String tz) {
    String saved = user.getTimeZone();
    if (saved != null && !saved.isBlank()) {
      try {
        return DeepWorkStatsService.parseZone(saved);
      } catch (ApiException ignored) {
        // Fuso salvo que deixou de existir: cai no do navegador.
      }
    }
    return tz == null || tz.isBlank() ? ZoneOffset.UTC : DeepWorkStatsService.parseZone(tz);
  }

  /** JSON da resposta; aceita a cerca ```json que alguns modelos põem. Ilegível = null. */
  JsonNode parse(String content) {
    if (content == null) {
      return null;
    }
    String text = content.strip();
    if (text.startsWith("```")) {
      int firstLine = text.indexOf('\n');
      int fence = text.lastIndexOf("```");
      if (firstLine < 0 || fence <= firstLine) {
        return null;
      }
      text = text.substring(firstLine + 1, fence).strip();
    }
    try {
      return json.readTree(text);
    } catch (JsonProcessingException ex) {
      return null;
    }
  }

  private static ApiException busy() {
    return new ApiException(ErrorCode.AI_BUSY, "AI is busy, try again later");
  }

  private static long elapsedMs(long startedNanos) {
    return (System.nanoTime() - startedNanos) / 1_000_000;
  }

  private static void logCall(
      UUID userId, AiTask<?> task, Route route, Outcome<?> outcome, String result) {
    log.info(
        "ai_call user={} kind={} plan={} provider={} model={} tokensIn={} tokensOut={}"
            + " durationMs={} attempts={} httpStatus={} providerError={} result={}",
        userId,
        task.kind(),
        route.plan(),
        route.provider().id(),
        route.model(),
        outcome.tokensIn(),
        outcome.tokensOut(),
        outcome.ms(),
        outcome.attempts(),
        httpStatusField(outcome.httpStatus()),
        providerErrorField(outcome.providerCode()),
        result);
  }

  /** Status HTTP do erro do provedor no log; sem erro HTTP = "-". */
  static String httpStatusField(int status) {
    return status > 0 ? Integer.toString(status) : "-";
  }

  /** Código curto do provedor no log (já filtrado na exceção, filtrado de novo aqui); senão "-". */
  static String providerErrorField(String code) {
    String safe = AiProviderException.safeCode(code);
    return safe == null ? "-" : safe;
  }
}
