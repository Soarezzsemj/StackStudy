package com.stackstudy.notification;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.notification.NotificationRepository.DueTask;
import com.stackstudy.notification.NotificationRepository.Row;
import com.stackstudy.notification.dto.NotificationDtos.Changed;
import com.stackstudy.notification.dto.NotificationDtos.NotificationPage;
import com.stackstudy.notification.dto.NotificationDtos.NotificationView;
import com.stackstudy.notification.dto.NotificationDtos.Preferences;
import com.stackstudy.notification.dto.NotificationDtos.ReadyRequest;
import com.stackstudy.session.DeepWorkStatsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sino de avisos (Fase 29). Sem job: tudo acontece dentro de uma requisição que já existe (listar,
 * abrir o app, salvar uma sessão). O texto não é gravado: só a chave de tradução e os parâmetros.
 */
@Service
public class NotificationService {

  /** Janela do "Desfazer" depois de "Limpar todas". */
  static final Duration UNDO_WINDOW = Duration.ofSeconds(30);

  /** Quanto os avisos ficam (a retenção é aplicada ao listar). */
  static final Duration RETENTION = Duration.ofDays(30);

  private static final int MAX_DUE_PER_SYNC = 20;
  private static final int WRITES_PER_MINUTE = 120;
  private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

  private final NotificationRepository repo;
  private final CurrentUser currentUser;
  private final RateLimiter limiter;
  private final ObjectMapper json;
  private final Clock clock;

  public NotificationService(
      NotificationRepository repo,
      CurrentUser currentUser,
      RateLimiter limiter,
      ObjectMapper json,
      Clock clock) {
    this.repo = repo;
    this.currentUser = currentUser;
    this.limiter = limiter;
    this.json = json;
    this.clock = clock;
  }

  // ---------- leitura e ações do dono ----------

  /** Lista (mais novos primeiro). Aplica a retenção de 30 dias do próprio usuário. */
  @Transactional
  public NotificationPage list(boolean unreadOnly, int page, int size) {
    UUID userId = currentUser.id();
    repo.purgeOlderThan(userId, clock.instant().minus(RETENTION));
    int safeSize = Math.max(1, Math.min(size, 50));
    int safePage = Math.max(0, page);
    List<Row> rows = repo.list(userId, unreadOnly, safeSize + 1, safePage * safeSize);
    boolean hasNext = rows.size() > safeSize;
    List<NotificationView> items = rows.stream().limit(safeSize).map(this::view).toList();
    return new NotificationPage(items, safePage, safeSize, hasNext, repo.unreadCount(userId));
  }

  /** Conta só os não vencidos: aplica a retenção do próprio usuário também aqui (sem job). */
  @Transactional
  public long unreadCount() {
    UUID userId = currentUser.id();
    repo.purgeOlderThan(userId, clock.instant().minus(RETENTION));
    return repo.unreadCount(userId);
  }

  @Transactional
  public void markRead(UUID id) {
    throttle();
    if (repo.markRead(currentUser.id(), id, clock.instant()) == 0) {
      throw ApiException.notFound("Notification");
    }
  }

  @Transactional
  public Changed markAllRead() {
    throttle();
    return new Changed(repo.markAllRead(currentUser.id(), clock.instant()));
  }

  @Transactional
  public Changed clearAll() {
    throttle();
    return new Changed(repo.clearAll(currentUser.id(), clock.instant()));
  }

  /** Restaura o que foi limpo nos últimos 30 segundos. */
  @Transactional
  public Changed undoClear() {
    throttle();
    return new Changed(repo.undoClear(currentUser.id(), clock.instant().minus(UNDO_WINDOW)));
  }

  @Transactional(readOnly = true)
  public Preferences preferences() {
    return repo.preferences(currentUser.id());
  }

  @Transactional
  public Preferences savePreferences(Preferences preferences) {
    throttle();
    repo.savePreferences(currentUser.id(), preferences);
    return preferences;
  }

  // ---------- geração ----------

  /**
   * Geração por IA terminada com a pessoa fora da tela: o item já está salvo e é conferido aqui
   * (deck ou questionário de outro usuário = 404). Devolve quantos avisos novos nasceram (0 ou 1).
   */
  @Transactional
  public Changed ready(ReadyRequest request) {
    throttle();
    UUID userId = currentUser.id();
    Preferences prefs = repo.preferences(userId);
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("count", request.count());
    String link;
    switch (request.type()) {
      case CARDS_READY -> {
        String name =
            repo.deckName(userId, request.targetId())
                .orElseThrow(() -> ApiException.notFound("Deck"));
        params.put("name", name);
        link = "/flashcards/decks/" + request.targetId();
        if (!prefs.cardsReady()) {
          return new Changed(0);
        }
      }
      case QUIZ_READY -> {
        String title =
            repo.quizTitle(userId, request.targetId())
                .orElseThrow(() -> ApiException.notFound("Quiz"));
        params.put("name", title);
        link = "/quizzes/" + request.targetId();
        if (!prefs.quizReady()) {
          return new Changed(0);
        }
      }
      default -> throw ApiException.invalidField("type", "must be CARDS_READY or QUIZ_READY");
    }
    boolean created =
        repo.insert(
            userId,
            request.type(),
            write(params),
            link,
            request.type().name().toLowerCase() + ":" + request.targetId(),
            clock.instant());
    return new Changed(created ? 1 : 0);
  }

  /**
   * Prazo em menos de 24 h: gerado de forma preguiçosa quando a pessoa abre o app. Um aviso por
   * tarefa e por dia local ({@code due:<tarefa>:<dia>}).
   */
  @Transactional
  public Changed sync(String tz) {
    throttle();
    UUID userId = currentUser.id();
    ZoneId zone = DeepWorkStatsService.parseZone(tz);
    if (!repo.preferences(userId).dueSoon()) {
      return new Changed(0);
    }
    Instant now = clock.instant();
    LocalDate today = LocalDate.now(clock.withZone(zone));
    int created = 0;
    for (DueTask task :
        repo.dueBetween(userId, now, now.plus(Duration.ofHours(24)), MAX_DUE_PER_SYNC)) {
      Map<String, Object> params = new LinkedHashMap<>();
      params.put("title", task.title());
      params.put("dueAt", task.dueAt().toString());
      if (repo.insert(
          userId,
          NotificationType.DUE_SOON,
          write(params),
          "/stack",
          "due:" + task.id() + ":" + today,
          now)) {
        created++;
      }
    }
    return new Changed(created);
  }

  /** Fuso do perfil (ou UTC), para o Deep Work calcular a semana da meta. */
  public ZoneId zoneOf(UUID userId) {
    return repo.timeZone(userId)
        .filter(z -> ZoneId.getAvailableZoneIds().contains(z))
        .map(ZoneId::of)
        .orElse(ZoneId.of("UTC"));
  }

  /** Meta da semana batida (chamado ao salvar uma sessão). Uma vez por semana (dedupe). */
  @Transactional
  public void goalReached(UUID userId, LocalDate weekStart, int goalMinutes) {
    if (!repo.preferences(userId).goalReached()) {
      return;
    }
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("hours", goalMinutes / 60.0);
    params.put("minutes", goalMinutes);
    repo.insert(
        userId,
        NotificationType.GOAL_REACHED,
        write(params),
        "/deep-work",
        "goal:" + weekStart,
        clock.instant());
  }

  // ---------- util ----------

  private NotificationView view(Row r) {
    return new NotificationView(
        r.id(),
        NotificationType.valueOf(r.type()),
        r.titleKey(),
        r.bodyKey(),
        read(r.params()),
        r.link(),
        r.readAt(),
        r.createdAt());
  }

  private void throttle() {
    RateLimiter.Decision d =
        limiter.acquire(
            "notification-write:" + currentUser.id(), WRITES_PER_MINUTE, Duration.ofMinutes(1));
    if (!d.allowed()) {
      throw new RateLimitedException(d.retryAfterSeconds());
    }
  }

  private String write(Map<String, Object> params) {
    try {
      return json.writeValueAsString(params);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Could not write notification params", e);
    }
  }

  private Map<String, Object> read(String params) {
    try {
      return json.readValue(params, MAP);
    } catch (JsonProcessingException e) {
      return Map.of();
    }
  }
}
