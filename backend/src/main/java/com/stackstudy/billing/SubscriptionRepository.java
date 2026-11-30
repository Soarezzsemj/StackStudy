package com.stackstudy.billing;

import com.stackstudy.plan.Plan;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** SQL da assinatura (uma linha por usuário) e dos eventos do webhook já processados. */
@Repository
public class SubscriptionRepository {

  /** Cópia local do que o Stripe disse da assinatura. */
  public record SubscriptionRow(
      UUID userId,
      String customerId,
      String subscriptionId,
      Plan plan,
      BillingInterval interval,
      String status,
      Instant currentPeriodEnd,
      boolean cancelAtPeriodEnd,
      Instant graceUntil,
      Plan pendingPlan,
      BillingInterval pendingInterval,
      String scheduleId,
      Instant lastEventAt,
      Instant createdAt) {

    /** Nunca imprime os IDs do Stripe. */
    @Override
    public String toString() {
      return "SubscriptionRow[plan=" + plan + ", status=" + status + "]";
    }
  }

  /** O que o webhook grava (o estado atual da assinatura no Stripe). */
  public record Sync(
      String subscriptionId,
      Plan plan,
      BillingInterval interval,
      String status,
      Instant currentPeriodEnd,
      boolean cancelAtPeriodEnd,
      Instant graceUntil,
      Plan pendingPlan,
      BillingInterval pendingInterval,
      String scheduleId,
      Instant lastEventAt) {}

  public record Count(String plan, String status, long users) {}

  private final JdbcTemplate jdbc;

  public SubscriptionRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<SubscriptionRow> findByUser(UUID userId) {
    return jdbc
        .query("SELECT * FROM subscriptions WHERE user_id = ?", (rs, i) -> row(rs), userId)
        .stream()
        .findFirst();
  }

  Optional<SubscriptionRow> findByCustomer(String customerId) {
    return jdbc
        .query(
            "SELECT * FROM subscriptions WHERE stripe_customer_id = ?",
            (rs, i) -> row(rs),
            customerId)
        .stream()
        .findFirst();
  }

  /** Primeiro checkout: guarda o cliente criado no Stripe. */
  void createCustomer(UUID userId, String customerId, Instant now) {
    jdbc.update(
        "INSERT INTO subscriptions (user_id, stripe_customer_id, created_at, updated_at)"
            + " VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
        userId,
        customerId,
        Timestamp.from(now),
        Timestamp.from(now));
  }

  void sync(UUID userId, Sync s, Instant now) {
    jdbc.update(
        "UPDATE subscriptions SET stripe_subscription_id = ?, plan = ?, interval = ?, status = ?,"
            + " current_period_end = ?, cancel_at_period_end = ?, grace_until = ?,"
            + " pending_plan = ?, pending_interval = ?, stripe_schedule_id = ?,"
            + " last_event_at = greatest(coalesce(last_event_at, ?), ?), updated_at = ?"
            + " WHERE user_id = ?",
        s.subscriptionId(),
        s.plan().name(),
        s.interval() == null ? null : s.interval().name(),
        s.status(),
        ts(s.currentPeriodEnd()),
        s.cancelAtPeriodEnd(),
        ts(s.graceUntil()),
        s.pendingPlan() == null ? null : s.pendingPlan().name(),
        s.pendingInterval() == null ? null : s.pendingInterval().name(),
        s.scheduleId(),
        ts(s.lastEventAt()),
        ts(s.lastEventAt()),
        Timestamp.from(now),
        userId);
  }

  /** Troca agendada (mostrada na tela até o webhook confirmar). */
  void setPending(
      UUID userId, Plan plan, BillingInterval interval, String scheduleId, Instant now) {
    jdbc.update(
        "UPDATE subscriptions SET pending_plan = ?, pending_interval = ?, stripe_schedule_id = ?,"
            + " updated_at = ? WHERE user_id = ?",
        plan == null ? null : plan.name(),
        interval == null ? null : interval.name(),
        scheduleId,
        Timestamp.from(now),
        userId);
  }

  /** Grava o evento; false = já processado (repetição). */
  boolean recordEvent(String eventId, String type, UUID userId, Instant now) {
    return jdbc.update(
            "INSERT INTO billing_events (event_id, type, user_id, processed_at)"
                + " VALUES (?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING",
            eventId,
            type.length() > 80 ? type.substring(0, 80) : type,
            userId,
            Timestamp.from(now))
        == 1;
  }

  boolean eventSeen(String eventId) {
    Boolean seen =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM billing_events WHERE event_id = ?)",
            Boolean.class,
            eventId);
    return Boolean.TRUE.equals(seen);
  }

  /** Painel do admin: linhas por plano e status (sem nenhum dado pessoal). */
  List<Count> counts() {
    return jdbc.query(
        "SELECT plan, status, count(*) AS users FROM subscriptions GROUP BY plan, status"
            + " ORDER BY plan, status",
        (rs, i) -> new Count(rs.getString("plan"), rs.getString("status"), rs.getLong("users")),
        new Object[] {});
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }

  private static Instant instant(ResultSet rs, String col) throws SQLException {
    Timestamp t = rs.getTimestamp(col);
    return t == null ? null : t.toInstant();
  }

  private static SubscriptionRow row(ResultSet rs) throws SQLException {
    String interval = rs.getString("interval");
    String pendingPlan = rs.getString("pending_plan");
    String pendingInterval = rs.getString("pending_interval");
    return new SubscriptionRow(
        rs.getObject("user_id", UUID.class),
        rs.getString("stripe_customer_id"),
        rs.getString("stripe_subscription_id"),
        Plan.valueOf(rs.getString("plan")),
        interval == null ? null : BillingInterval.valueOf(interval),
        rs.getString("status"),
        instant(rs, "current_period_end"),
        rs.getBoolean("cancel_at_period_end"),
        instant(rs, "grace_until"),
        pendingPlan == null ? null : Plan.valueOf(pendingPlan),
        pendingInterval == null ? null : BillingInterval.valueOf(pendingInterval),
        rs.getString("stripe_schedule_id"),
        instant(rs, "last_event_at"),
        instant(rs, "created_at"));
  }
}
