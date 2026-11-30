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
  public record Generated<T>(T value, UsageAfter usage) {}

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
    } else if (quota.globalExhausted() || !route.provider().available()) {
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

  public <T> Generated<T> generate(AiTask<T> task, String material, String tz) {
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
      throw new ApiException(ErrorCode.AI_CONSENT_REQUIRED, "Accept the AI consent first");
    }
    String input = AiPrompts.clean(material).strip();
    if (input.isEmpty()) {
      throw ApiException.invalidField("text", "must not be blank");
    }
    if (input.length() > properties.maxInputChars()) {
      throw ApiException.invalidField(
          "text", "must be at most " + properties.maxInputChars() + " characters");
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
      throw busy();
    }

    Reservation reservation = quota.reserve(userId, zone, task.kind(), route);
    AiPrompts.Prompt prompt = AiPrompts.build(task.instructions(), input);
    AiRequest request =
        new AiRequest(
            task.kind(),
            route.model(),
            prompt.instructions(),
            prompt.input(),
            task.schema(),
            properties.maxOutputTokens(),
            properties.timeout());

    long started = System.nanoTime();
    int tokensIn = 0;
    int tokensOut = 0;
    String failure;
    try {
      for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        AiResponse response = route.provider().generate(request);
        tokensIn += Math.max(0, response.tokensIn());
        tokensOut += Math.max(0, response.tokensOut());
        JsonNode node = parse(response.content());
        if (node != null && task.schema().validate(node).isEmpty()) {
          T value = task.read(node);
          long ms = elapsedMs(started);
          quota.confirm(reservation, tokensIn, tokensOut, ms);
          logCall(userId, task, route, tokensIn, tokensOut, ms, "OK", attempt);
          int used = quota.used(userId, reservation.period());
          return new Generated<>(
              value,
              new UsageAfter(
                  used,
                  route.units(),
                  Math.max(0, route.units() - used),
                  AiPeriod.of(zone, clock.instant()).renewsAt()));
        }
      }
      failure = "INVALID_OUTPUT";
    } catch (AiProviderException ex) {
      failure = ex.reason().name();
    } catch (RuntimeException ex) {
      // Só o tipo: a mensagem poderia carregar texto do provedor ou do material.
      failure = "ERROR";
      log.error(
          "ai_call user={} kind={} unexpected={}", userId, task.kind(), ex.getClass().getName());
    }

    long ms = elapsedMs(started);
    quota.refund(reservation, failure, tokensIn, tokensOut, ms);
    logCall(userId, task, route, tokensIn, tokensOut, ms, failure, 0);
    throw switch (failure) {
      case "INVALID_OUTPUT", "BLOCKED" ->
          new ApiException(ErrorCode.AI_INVALID_OUTPUT, "AI could not generate a valid answer");
      case "ERROR" -> new ApiException(ErrorCode.INTERNAL_ERROR, "Unexpected error");
      default -> busy();
    };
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
      UUID userId,
      AiTask<?> task,
      Route route,
      int tokensIn,
      int tokensOut,
      long ms,
      String result,
      int attempts) {
    log.info(
        "ai_call user={} kind={} plan={} provider={} model={} tokensIn={} tokensOut={}"
            + " durationMs={} attempts={} result={}",
        userId,
        task.kind(),
        route.plan(),
        route.provider().id(),
        route.model(),
        tokensIn,
        tokensOut,
        ms,
        attempts,
        result);
  }
}
