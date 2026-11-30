package com.stackstudy.studyplan;

import com.stackstudy.studyplan.StudyPlanScheduler.ItemKind;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.BatchPreparedStatementSetter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * SQL do plano de estudo. Plano sempre lido pelo dono ({@code user_id}); blocos só a partir de um
 * plano já conferido. Número fixo de consultas por tela.
 */
@Repository
class StudyPlanRepository {

  record PlanRow(
      UUID id,
      UUID subjectId,
      String title,
      PlanVersion version,
      LocalDate startDate,
      LocalDate examDate,
      int minutesPerDay,
      int weekdays,
      LocalTime dayStart,
      boolean usedSchedule,
      boolean usedSemester,
      Instant createdAt,
      Instant updatedAt) {}

  record ItemRow(
      UUID id,
      LocalDate day,
      int position,
      ItemKind kind,
      String topic,
      int minutes,
      LocalTime startTime,
      boolean weak,
      UUID taskId) {}

  record SummaryRow(PlanRow plan, int itemCount, int tasksCreated) {}

  private final JdbcTemplate jdbc;

  StudyPlanRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  int countPlans(UUID userId) {
    Integer n =
        jdbc.queryForObject(
            "SELECT count(*) FROM study_plans WHERE user_id = ?", Integer.class, userId);
    return n == null ? 0 : n;
  }

  /** Plano e blocos numa transação (tudo ou nada). */
  @Transactional
  public void insert(UUID userId, PlanRow p, List<ItemRow> items) {
    jdbc.update(
        "INSERT INTO study_plans (id, user_id, subject_id, title, version, start_date, exam_date,"
            + " minutes_per_day, weekdays, day_start, used_schedule, used_semester, created_at,"
            + " updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        p.id(),
        userId,
        p.subjectId(),
        p.title(),
        p.version().name(),
        p.startDate(),
        p.examDate(),
        p.minutesPerDay(),
        p.weekdays(),
        p.dayStart(),
        p.usedSchedule(),
        p.usedSemester(),
        Timestamp.from(p.createdAt()),
        Timestamp.from(p.updatedAt()));
    insertItems(p.id(), items);
  }

  Optional<PlanRow> find(UUID id, UUID userId) {
    return jdbc
        .query(
            "SELECT * FROM study_plans WHERE id = ? AND user_id = ?",
            (rs, i) -> plan(rs),
            id,
            userId)
        .stream()
        .findFirst();
  }

  List<SummaryRow> list(UUID userId) {
    return jdbc.query(
        "SELECT p.*,"
            + " (SELECT count(*) FROM study_plan_items i WHERE i.plan_id = p.id) AS item_count,"
            + " (SELECT count(*) FROM study_plan_items i WHERE i.plan_id = p.id"
            + " AND i.task_id IS NOT NULL) AS task_count"
            + " FROM study_plans p WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id",
        (rs, i) -> new SummaryRow(plan(rs), rs.getInt("item_count"), rs.getInt("task_count")),
        userId);
  }

  /** Blocos do plano (já conferido), por dia e posição. */
  List<ItemRow> items(UUID planId) {
    return jdbc.query(
        "SELECT * FROM study_plan_items WHERE plan_id = ? ORDER BY day, position",
        (rs, i) ->
            new ItemRow(
                rs.getObject("id", UUID.class),
                rs.getObject("day", LocalDate.class),
                rs.getInt("position"),
                ItemKind.valueOf(rs.getString("kind")),
                rs.getString("topic"),
                rs.getInt("minutes"),
                rs.getObject("start_time", LocalTime.class),
                rs.getBoolean("weak"),
                rs.getObject("task_id", UUID.class)),
        planId);
  }

  /** Troca todos os blocos do plano (edição) e marca a alteração. */
  @Transactional
  public void replaceItems(UUID planId, UUID userId, List<ItemRow> items, Instant now) {
    jdbc.update(
        "UPDATE study_plans SET updated_at = ? WHERE id = ? AND user_id = ?",
        Timestamp.from(now),
        planId,
        userId);
    jdbc.update("DELETE FROM study_plan_items WHERE plan_id = ?", planId);
    insertItems(planId, items);
  }

  void linkTask(UUID itemId, UUID planId, UUID taskId) {
    jdbc.update(
        "UPDATE study_plan_items SET task_id = ? WHERE id = ? AND plan_id = ? AND task_id IS NULL",
        taskId,
        itemId,
        planId);
  }

  int delete(UUID id, UUID userId) {
    return jdbc.update("DELETE FROM study_plans WHERE id = ? AND user_id = ?", id, userId);
  }

  /**
   * Dias (no fuso {@code zone}) com outra prova em aberto do usuário entre as datas, fora a matéria
   * do plano ("Dados do semestre", só com a marcação).
   */
  List<LocalDate> otherExamDays(
      UUID userId, UUID subjectId, LocalDate from, LocalDate to, String zone) {
    return jdbc.query(
        "SELECT DISTINCT (due_date AT TIME ZONE ?)::date AS day FROM tasks"
            + " WHERE user_id = ? AND type = 'EXAM' AND status <> 'DONE' AND due_date IS NOT NULL"
            + " AND subject_id IS DISTINCT FROM ?"
            + " AND (due_date AT TIME ZONE ?)::date BETWEEN ? AND ?",
        (rs, i) -> rs.getObject("day", LocalDate.class),
        zone,
        userId,
        subjectId,
        zone,
        from,
        to);
  }

  /** Fim da última aula de cada dia da semana (1 = segunda) no semestre atual do usuário. */
  Map<Integer, LocalTime> lastClassEnd(UUID userId) {
    Map<Integer, LocalTime> out = new HashMap<>();
    jdbc.query(
        "SELECT c.weekday, max(c.end_time) AS last_end FROM class_slots c"
            + " JOIN subjects s ON s.id = c.subject_id"
            + " JOIN semesters se ON se.id = s.semester_id"
            + " WHERE c.user_id = ? AND se.user_id = ? AND se.is_current GROUP BY c.weekday",
        rs -> {
          out.put(rs.getInt("weekday"), rs.getObject("last_end", LocalTime.class));
        },
        userId,
        userId);
    return out;
  }

  private void insertItems(UUID planId, List<ItemRow> items) {
    jdbc.batchUpdate(
        "INSERT INTO study_plan_items (id, plan_id, day, position, kind, topic, minutes,"
            + " start_time, weak, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        new BatchPreparedStatementSetter() {
          @Override
          public void setValues(PreparedStatement ps, int i) throws SQLException {
            ItemRow item = items.get(i);
            ps.setObject(1, item.id());
            ps.setObject(2, planId);
            ps.setObject(3, item.day());
            ps.setInt(4, item.position());
            ps.setString(5, item.kind().name());
            ps.setString(6, item.topic());
            ps.setInt(7, item.minutes());
            ps.setObject(8, item.startTime());
            ps.setBoolean(9, item.weak());
            ps.setObject(10, item.taskId());
          }

          @Override
          public int getBatchSize() {
            return items.size();
          }
        });
  }

  private static PlanRow plan(ResultSet rs) throws SQLException {
    return new PlanRow(
        rs.getObject("id", UUID.class),
        rs.getObject("subject_id", UUID.class),
        rs.getString("title"),
        PlanVersion.valueOf(rs.getString("version")),
        rs.getObject("start_date", LocalDate.class),
        rs.getObject("exam_date", LocalDate.class),
        rs.getInt("minutes_per_day"),
        rs.getInt("weekdays"),
        rs.getObject("day_start", LocalTime.class),
        rs.getBoolean("used_schedule"),
        rs.getBoolean("used_semester"),
        rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("updated_at").toInstant());
  }
}
