package com.stackstudy.ai;

import com.stackstudy.ai.dto.AiDtos.AdminAiDay;
import com.stackstudy.ai.dto.AiDtos.AdminAiKind;
import com.stackstudy.ai.dto.AiDtos.AdminAiSummary;
import com.stackstudy.plan.Plan;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Uso da IA para o painel do admin: só agregados (dia, tipo, unidades, tokens). Nada de conteúdo,
 * e-mail ou id de usuário. 6 consultas fixas.
 */
@Service
public class AiAdminService {

  static final int DAYS = 30;

  private final JdbcTemplate jdbc;
  private final AiProperties properties;
  private final AiAccess access;
  private final AiRouter router;
  private final Clock clock;

  public AiAdminService(
      JdbcTemplate jdbc, AiProperties properties, AiAccess access, AiRouter router, Clock clock) {
    this.jdbc = jdbc;
    this.properties = properties;
    this.access = access;
    this.router = router;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public AdminAiSummary summary() {
    Instant now = clock.instant();
    LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
    LocalDate from = today.minusDays(DAYS - 1L);
    Timestamp since = Timestamp.from(from.atStartOfDay(ZoneOffset.UTC).toInstant());

    Map<LocalDate, AdminAiDay> byDay = new LinkedHashMap<>();
    for (LocalDate d = from; !d.isAfter(today); d = d.plusDays(1)) {
      byDay.put(d, new AdminAiDay(d, 0, 0, 0, 0, 0));
    }
    jdbc.query(
        "SELECT (created_at AT TIME ZONE 'UTC')::date AS day,"
            + " count(*) FILTER (WHERE status = 'SUCCEEDED') AS ok,"
            + " count(*) FILTER (WHERE status = 'REFUNDED') AS refunded,"
            + " coalesce(sum(units) FILTER (WHERE status = 'SUCCEEDED'), 0) AS units,"
            + " coalesce(sum(tokens_in), 0) AS tin, coalesce(sum(tokens_out), 0) AS tout"
            + " FROM ai_usage WHERE created_at >= ? GROUP BY 1",
        rs -> {
          LocalDate day = rs.getDate("day").toLocalDate();
          if (byDay.containsKey(day)) {
            byDay.put(
                day,
                new AdminAiDay(
                    day,
                    rs.getInt("ok"),
                    rs.getInt("refunded"),
                    rs.getInt("units"),
                    rs.getLong("tin"),
                    rs.getLong("tout")));
          }
        },
        since);

    List<AdminAiKind> kinds = new ArrayList<>();
    jdbc.query(
        "SELECT kind, count(*) FILTER (WHERE status = 'SUCCEEDED') AS ok,"
            + " count(*) FILTER (WHERE status = 'REFUNDED') AS refunded,"
            + " coalesce(sum(units) FILTER (WHERE status = 'SUCCEEDED'), 0) AS units"
            + " FROM ai_usage WHERE created_at >= ? GROUP BY kind ORDER BY kind",
        rs -> {
          kinds.add(
              new AdminAiKind(
                  AiKind.valueOf(rs.getString("kind")),
                  rs.getInt("ok"),
                  rs.getInt("refunded"),
                  rs.getInt("units")));
        },
        since);

    Integer active =
        jdbc.queryForObject(
            "SELECT count(DISTINCT user_id) FROM ai_usage WHERE created_at >= ?"
                + " AND status = 'SUCCEEDED'",
            Integer.class,
            since);
    LocalDate globalPeriod = AiPeriod.globalStart(now);
    Integer globalUsed =
        jdbc.query(
            "SELECT units_used FROM ai_global_monthly WHERE period_start = ?",
            rs -> rs.next() ? rs.getInt(1) : 0,
            Date.valueOf(globalPeriod));

    // Fase 19: questões salvas e marcadas "com erro" (só contagens, nunca o conteúdo).
    int[] questions = new int[2];
    jdbc.query(
        "SELECT count(*) FILTER (WHERE created_at >= ?) AS saved,"
            + " count(*) FILTER (WHERE reported_at >= ?) AS reported FROM quiz_questions"
            + " WHERE created_at >= ? OR reported_at >= ?",
        rs -> {
          questions[0] = rs.getInt("saved");
          questions[1] = rs.getInt("reported");
        },
        since,
        since,
        since,
        since);

    Map<Plan, String> models = new EnumMap<>(Plan.class);
    for (Plan plan : Plan.values()) {
      AiRouter.Route route = router.route(plan);
      models.put(plan, route.provider().id() + " · " + route.model());
    }
    return new AdminAiSummary(
        properties.enabled(),
        access.paused(),
        properties.openToAll(),
        properties.allowedEmails().size(),
        globalPeriod,
        globalUsed == null ? 0 : globalUsed,
        properties.globalMonthlyUnits(),
        active == null ? 0 : active,
        models,
        List.copyOf(byDay.values()),
        kinds,
        questions[0],
        questions[1]);
  }
}
