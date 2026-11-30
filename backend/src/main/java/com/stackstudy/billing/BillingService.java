package com.stackstudy.billing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiAccess;
import com.stackstudy.ai.AiPeriod;
import com.stackstudy.ai.AiQuotaService;
import com.stackstudy.ai.AiRouter;
import com.stackstudy.auth.SignupProperties;
import com.stackstudy.auth.User;
import com.stackstudy.auth.UserRepository;
import com.stackstudy.billing.BillingProperties.PlanConfig;
import com.stackstudy.billing.BillingProperties.PriceRef;
import com.stackstudy.billing.BillingProperties.StudyPlanLevel;
import com.stackstudy.billing.StripeClient.StripeException;
import com.stackstudy.billing.StripeClient.StripeSubscription;
import com.stackstudy.billing.SubscriptionRepository.SubscriptionRow;
import com.stackstudy.billing.SubscriptionRepository.Sync;
import com.stackstudy.billing.dto.BillingDtos.AdminBilling;
import com.stackstudy.billing.dto.BillingDtos.AdminBillingCount;
import com.stackstudy.billing.dto.BillingDtos.Catalog;
import com.stackstudy.billing.dto.BillingDtos.ChangeResult;
import com.stackstudy.billing.dto.BillingDtos.PlanCard;
import com.stackstudy.billing.dto.BillingDtos.PlanChoice;
import com.stackstudy.billing.dto.BillingDtos.ReadOnly;
import com.stackstudy.billing.dto.BillingDtos.Redirect;
import com.stackstudy.billing.dto.BillingDtos.SubscriptionView;
import com.stackstudy.billing.dto.BillingDtos.Usage;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.material.MaterialProperties;
import com.stackstudy.plan.Plan;
import com.stackstudy.plan.PlanService;
import java.io.IOException;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Planos e assinatura (Fase 22).
 *
 * <ul>
 *   <li>Checkout hospedado pelo Stripe: o servidor escolhe o cliente e o preço (nunca o front) e
 *       devolve a URL; o cartão não passa por aqui.
 *   <li>O webhook é a ÚNICA fonte de verdade do plano: assinatura verificada, idempotente por
 *       {@code event.id} e tolerante a ordem (cada evento relê a assinatura atual no Stripe e grava
 *       esse estado; uma assinatura antiga nunca sobrescreve outra ativa).
 *   <li>Ações (trocar, cancelar, retomar) só pedem ao Stripe; a tela mostra "processando" até o
 *       webhook confirmar.
 * </ul>
 *
 * Log: só ação, usuário e resultado; nunca chaves, IDs do Stripe nem corpo de evento.
 */
@Service
public class BillingService {

  private static final Logger log = LoggerFactory.getLogger(BillingService.class);

  private final BillingProperties properties;
  private final SubscriptionRepository repo;
  private final StripeClient stripe;
  private final PlanService plans;
  private final Entitlements entitlements;
  private final AiRouter router;
  private final AiQuotaService quota;
  private final AiAccess aiAccess;
  private final MaterialProperties material;
  private final UserRepository users;
  private final CurrentUser currentUser;
  private final SignupProperties signup;
  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;
  private final ObjectMapper json;
  private final Clock clock;

  public BillingService(
      BillingProperties properties,
      SubscriptionRepository repo,
      StripeClient stripe,
      PlanService plans,
      Entitlements entitlements,
      AiRouter router,
      AiQuotaService quota,
      AiAccess aiAccess,
      MaterialProperties material,
      UserRepository users,
      CurrentUser currentUser,
      SignupProperties signup,
      JdbcTemplate jdbc,
      TransactionTemplate tx,
      ObjectMapper json,
      Clock clock) {
    this.properties = properties;
    this.repo = repo;
    this.stripe = stripe;
    this.plans = plans;
    this.entitlements = entitlements;
    this.router = router;
    this.quota = quota;
    this.aiAccess = aiAccess;
    this.material = material;
    this.users = users;
    this.currentUser = currentUser;
    this.signup = signup;
    this.jdbc = jdbc;
    this.tx = tx;
    this.json = json;
    this.clock = clock;
  }

  // ---------------------------------------------------------------------------
  // Catálogo e "Gerenciar assinatura"
  // ---------------------------------------------------------------------------

  /** Página "Planos" (pública): três planos com os limites de cada um. */
  public Catalog catalog() {
    List<PlanCard> cards = new ArrayList<>();
    for (Plan plan : Plan.values()) {
      PlanConfig c = properties.plans().of(plan);
      MaterialProperties.Limits files = material.of(plan);
      cards.add(
          new PlanCard(
              plan,
              c.monthlyCents(),
              c.yearlyCents(),
              router.route(plan).units(),
              files.maxSize().toBytes(),
              files.maxPages(),
              c.storage().toBytes(),
              c.historyDays(),
              c.studyPlan(),
              c.aiModel(),
              c.earlyAccess()));
    }
    return new Catalog(
        properties.configured(),
        properties.provisional(),
        properties.currency(),
        properties.gracePeriod().toDays(),
        cards,
        properties.legal().withdrawal(),
        properties.legal().refund());
  }

  public SubscriptionView subscription() {
    User user = user();
    SubscriptionRow row = repo.findByUser(user.getId()).orElse(null);
    Instant now = clock.instant();
    Plan plan = plans.planOf(user.getId());
    BillingRules.State state =
        properties.enabled() ? BillingRules.state(row, now) : BillingRules.State.FREE;
    boolean paid = plan != Plan.FREE && row != null;
    BillingInterval interval = paid ? row.interval() : null;
    PlanConfig config = properties.plans().of(plan);
    long price = interval == BillingInterval.YEAR ? config.yearlyCents() : config.monthlyCents();
    AiPeriod period = AiPeriod.of(zoneOf(user), now);
    Usage usage =
        new Usage(
            quota.used(user.getId(), period.start()),
            router.route(plan).units(),
            period.renewsAt(),
            entitlements.storageUsed(user.getId()),
            entitlements.storageLimit(plan));
    boolean invited = aiAccess.invited(user.getEmail());
    return new SubscriptionView(
        properties.enabled(),
        properties.configured(),
        plan,
        state,
        interval,
        paid ? price : 0,
        properties.currency(),
        paid ? row.createdAt() : null,
        row == null ? null : row.currentPeriodEnd(),
        row != null && row.cancelAtPeriodEnd(),
        row == null || state != BillingRules.State.PAST_DUE ? null : row.graceUntil(),
        row == null ? null : row.pendingPlan(),
        row == null ? null : row.pendingInterval(),
        usage,
        readOnly(user.getId(), plan, invited, usage.storageUsed()),
        readOnly(user.getId(), Plan.FREE, invited, usage.storageUsed()));
  }

  /** O que fica só leitura no plano {@code plan} (nada é apagado). */
  private ReadOnly readOnly(UUID userId, Plan plan, boolean invited, long storageUsed) {
    boolean notes = properties.enabled() && storageUsed > entitlements.storageLimit(plan);
    int studyPlans = 0;
    if (!invited) {
      StudyPlanLevel level = entitlements.studyPlanLevel(plan);
      String versions =
          switch (level) {
            case NONE -> "'SIMPLE','FULL'";
            case SIMPLE -> "'FULL'";
            case FULL -> null;
          };
      if (versions != null) {
        Integer n =
            jdbc.queryForObject(
                "SELECT count(*) FROM study_plans WHERE user_id = ? AND version IN ("
                    + versions
                    + ")",
                Integer.class,
                userId);
        studyPlans = n == null ? 0 : n;
      }
    }
    return new ReadOnly(notes, studyPlans);
  }

  // ---------------------------------------------------------------------------
  // Ações (pedem ao Stripe; o plano muda quando o webhook chegar)
  // ---------------------------------------------------------------------------

  /** Checkout hospedado: cliente e preço decididos aqui. Já assinante = 409 (use trocar). */
  public Redirect checkout(PlanChoice choice) {
    requireConfigured();
    if (choice.plan() == Plan.FREE) {
      throw ApiException.invalidField("plan", "choose a paid plan");
    }
    User user = user();
    SubscriptionRow row = repo.findByUser(user.getId()).orElse(null);
    if (BillingRules.manageable(row)) {
      throw new ApiException(
          ErrorCode.BILLING_ALREADY_SUBSCRIBED, "Already subscribed: change the plan instead");
    }
    String price = properties.stripe().prices().of(choice.plan(), choice.interval());
    try {
      String customer = row == null ? null : row.customerId();
      if (customer == null) {
        customer = stripe.createCustomer(user.getEmail(), user.getId());
        repo.createCustomer(user.getId(), customer, clock.instant());
        customer = repo.findByUser(user.getId()).orElseThrow().customerId();
      }
      StripeClient.Session session =
          stripe.createCheckout(
              customer,
              price,
              user.getId(),
              signup.appUrl() + "/plano/assinatura?checkout=success",
              signup.appUrl() + "/plano?checkout=cancelled");
      audit("checkout", user.getId(), choice.plan() + "/" + choice.interval());
      return new Redirect(session.url());
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  /**
   * Trocar de plano: upgrade na mesma periodicidade vale já (cobrança proporcional); downgrade e
   * troca de periodicidade valem na renovação (agendamento no Stripe).
   */
  public ChangeResult changePlan(PlanChoice choice) {
    requireConfigured();
    SubscriptionRow row = manageableRow();
    if (choice.plan() == Plan.FREE) {
      throw ApiException.invalidField("plan", "to go back to Free, cancel the subscription");
    }
    if (choice.plan() == row.plan() && choice.interval() == row.interval()) {
      throw ApiException.invalidField("plan", "this is already your plan");
    }
    String price = properties.stripe().prices().of(choice.plan(), choice.interval());
    try {
      StripeSubscription sub = stripe.getSubscription(row.subscriptionId());
      if (BillingRules.immediate(row.plan(), row.interval(), choice.plan(), choice.interval())) {
        if (sub.scheduleId() != null) {
          stripe.releaseSchedule(sub.scheduleId());
        }
        stripe.changePriceNow(sub.id(), sub.itemId(), price);
        repo.setPending(row.userId(), null, null, null, clock.instant());
        audit("upgrade", row.userId(), choice.plan() + "/" + choice.interval());
        return new ChangeResult(true, clock.instant());
      }
      if (row.cancelAtPeriodEnd()) {
        throw new ApiException(
            ErrorCode.BILLING_RESUME_FIRST, "Resume the subscription before scheduling a change");
      }
      String schedule = stripe.scheduleAtRenewal(sub, price);
      repo.setPending(row.userId(), choice.plan(), choice.interval(), schedule, clock.instant());
      audit("schedule_change", row.userId(), choice.plan() + "/" + choice.interval());
      return new ChangeResult(false, sub.currentPeriodEnd());
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  /** Cancela no fim do período (sem reembolso automático); troca agendada é desfeita. */
  public void cancel() {
    requireConfigured();
    SubscriptionRow row = manageableRow();
    try {
      if (row.scheduleId() != null) {
        stripe.releaseSchedule(row.scheduleId());
        repo.setPending(row.userId(), null, null, null, clock.instant());
      }
      stripe.setCancelAtPeriodEnd(row.subscriptionId(), true);
      audit("cancel", row.userId(), "AT_PERIOD_END");
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  public void resume() {
    requireConfigured();
    SubscriptionRow row = manageableRow();
    if (!row.cancelAtPeriodEnd()) {
      throw new ApiException(ErrorCode.BILLING_NO_SUBSCRIPTION, "Nothing to resume");
    }
    try {
      stripe.setCancelAtPeriodEnd(row.subscriptionId(), false);
      audit("resume", row.userId(), "OK");
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  /** Portal do Cliente do Stripe (forma de pagamento e recibos). */
  public Redirect portal() {
    requireConfigured();
    SubscriptionRow row =
        repo.findByUser(currentUser.id())
            .orElseThrow(
                () -> new ApiException(ErrorCode.BILLING_NO_SUBSCRIPTION, "No billing account"));
    try {
      return new Redirect(stripe.portal(row.customerId(), signup.appUrl() + "/plano/assinatura"));
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  /**
   * Exclusão de conta: cancela a assinatura no Stripe ANTES de apagar. Se o Stripe falhar, a
   * exclusão não acontece (evita cobrança de uma conta que não existe mais).
   */
  public void cancelForAccountDeletion(UUID userId) {
    SubscriptionRow row = repo.findByUser(userId).orElse(null);
    if (row == null
        || row.subscriptionId() == null
        || "canceled".equals(row.status())
        || "incomplete_expired".equals(row.status())) {
      return;
    }
    if (properties.stripe().secretKey() == null || properties.stripe().secretKey().isBlank()) {
      throw new ApiException(
          ErrorCode.BILLING_UNAVAILABLE, "Cannot cancel the subscription right now; try later");
    }
    try {
      stripe.cancelNow(row.subscriptionId());
      audit("cancel_for_deletion", userId, "OK");
    } catch (StripeException e) {
      throw unavailable(e);
    }
  }

  // ---------------------------------------------------------------------------
  // Webhook (única fonte de verdade do plano)
  // ---------------------------------------------------------------------------

  public void webhook(String payload, String signature) {
    if (!properties.configured()) {
      throw ApiException.notFound("Endpoint");
    }
    if (!StripeSignature.valid(
        payload,
        signature,
        properties.stripe().webhookSecret(),
        clock.instant(),
        properties.stripe().webhookTolerance())) {
      log.warn("billing_webhook result=INVALID_SIGNATURE");
      throw new ApiException(ErrorCode.BILLING_INVALID_SIGNATURE, "Invalid signature");
    }
    JsonNode event;
    try {
      event = json.readTree(payload);
    } catch (IOException e) {
      throw ApiException.invalidField("body", "invalid JSON");
    }
    String id = event.path("id").asText("");
    String type = event.path("type").asText("");
    Instant created = Instant.ofEpochSecond(event.path("created").asLong(0));
    if (id.isEmpty() || type.isEmpty()) {
      throw ApiException.invalidField("body", "missing event id or type");
    }
    if (repo.eventSeen(id)) {
      log.info("billing_webhook type={} result=DUPLICATE", type);
      return;
    }
    JsonNode object = event.path("data").path("object");
    String subscriptionId =
        switch (type) {
          case "checkout.session.completed", "invoice.paid", "invoice.payment_failed" ->
              object.path("subscription").asText(null);
          case "customer.subscription.updated", "customer.subscription.deleted" ->
              object.path("id").asText(null);
          default -> null;
        };
    if (subscriptionId == null || subscriptionId.isBlank()) {
      tx.executeWithoutResult(s -> repo.recordEvent(id, type, null, clock.instant()));
      log.info("billing_webhook type={} result=IGNORED", type);
      return;
    }
    // Fora de transação: o estado ATUAL no Stripe (ordem dos eventos deixa de importar). Falha =
    // 503 e o Stripe reenvia (o evento não foi gravado).
    StripeSubscription sub;
    try {
      sub = stripe.getSubscription(subscriptionId);
    } catch (StripeException e) {
      throw unavailable(e);
    }
    tx.executeWithoutResult(s -> apply(id, type, created, sub));
  }

  private void apply(String eventId, String type, Instant created, StripeSubscription sub) {
    Instant now = clock.instant();
    SubscriptionRow row = repo.findByCustomer(sub.customer()).orElse(null);
    if (!repo.recordEvent(eventId, type, row == null ? null : row.userId(), now)) {
      return;
    }
    if (row == null) {
      log.warn("billing_webhook type={} result=UNKNOWN_CUSTOMER", type);
      return;
    }
    if (row.subscriptionId() != null
        && !row.subscriptionId().equals(sub.id())
        && BillingRules.manageable(row)) {
      // Evento atrasado de uma assinatura antiga: não toca na que está valendo.
      log.info("billing_webhook type={} user={} result=STALE_SUBSCRIPTION", type, row.userId());
      return;
    }
    PriceRef price = properties.stripe().prices().find(sub.priceId()).orElse(null);
    if (price == null) {
      log.warn("billing_webhook type={} user={} result=UNKNOWN_PRICE", type, row.userId());
    }
    Plan plan = price == null ? Plan.FREE : price.plan();
    BillingInterval interval = price == null ? null : price.interval();
    Instant grace = null;
    if (BillingRules.PAST_DUE.contains(sub.status())) {
      grace =
          row.graceUntil() != null && BillingRules.PAST_DUE.contains(row.status())
              ? row.graceUntil()
              : now.plus(properties.gracePeriod());
    }
    Plan pendingPlan = row.pendingPlan();
    BillingInterval pendingInterval = row.pendingInterval();
    String schedule = sub.scheduleId();
    if (schedule == null || (pendingPlan == plan && pendingInterval == interval)) {
      pendingPlan = null;
      pendingInterval = null;
    }
    repo.sync(
        row.userId(),
        new Sync(
            sub.id(),
            plan,
            interval,
            sub.status(),
            sub.currentPeriodEnd(),
            sub.cancelAtPeriodEnd(),
            grace,
            pendingPlan,
            pendingInterval,
            schedule,
            created),
        now);
    log.info(
        "billing_webhook type={} user={} plan={} status={} result=SYNCED",
        type,
        row.userId(),
        plan,
        sub.status());
  }

  // ---------------------------------------------------------------------------
  // Admin e apoio
  // ---------------------------------------------------------------------------

  public AdminBilling adminSummary() {
    return new AdminBilling(
        properties.enabled(),
        properties.configured(),
        repo.counts().stream()
            .map(c -> new AdminBillingCount(c.plan(), c.status(), c.users()))
            .toList());
  }

  private SubscriptionRow manageableRow() {
    SubscriptionRow row = repo.findByUser(currentUser.id()).orElse(null);
    if (!BillingRules.manageable(row)) {
      throw new ApiException(ErrorCode.BILLING_NO_SUBSCRIPTION, "No active subscription");
    }
    return row;
  }

  private void requireConfigured() {
    if (!properties.configured()) {
      throw new ApiException(ErrorCode.BILLING_UNAVAILABLE, "Billing is not available yet");
    }
  }

  private User user() {
    return users
        .findById(currentUser.id())
        .orElseThrow(() -> ApiException.unauthorized("User no longer exists"));
  }

  private static ZoneId zoneOf(User user) {
    String tz = user.getTimeZone();
    if (tz == null || tz.isBlank()) {
      return ZoneOffset.UTC;
    }
    try {
      return ZoneId.of(tz);
    } catch (DateTimeException e) {
      return ZoneOffset.UTC;
    }
  }

  private static ApiException unavailable(StripeException e) {
    log.warn("billing_stripe result=ERROR detail={}", e.getMessage());
    return new ApiException(ErrorCode.BILLING_UNAVAILABLE, "Billing provider unavailable");
  }

  private static void audit(String action, UUID userId, String result) {
    log.info("billing action={} user={} result={}", action, userId, result);
  }
}
