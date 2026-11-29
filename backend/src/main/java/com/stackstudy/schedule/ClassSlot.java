package com.stackstudy.schedule;

import com.stackstudy.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalTime;
import java.util.UUID;
import org.hibernate.annotations.JdbcType;
import org.hibernate.type.descriptor.jdbc.LocalTimeJdbcType;

/**
 * Uma aula da grade semanal: dia da semana (1 = segunda) e horário de parede, sem fuso. Vale toda
 * semana dentro do período do semestre da matéria.
 */
@Entity
@Table(name = "class_slots")
public class ClassSlot extends BaseEntity {

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Column(name = "subject_id", nullable = false, updatable = false)
  private UUID subjectId;

  @Column(nullable = false)
  private short weekday;

  // Hora de parede: grava o LocalTime como está (setObject), sem a conversão para UTC que o
  // hibernate.jdbc.time_zone aplicaria (22:00 viraria 01:00 num servidor em UTC-3).
  @JdbcType(LocalTimeJdbcType.class)
  @Column(name = "start_time", nullable = false)
  private LocalTime startTime;

  @JdbcType(LocalTimeJdbcType.class)
  @Column(name = "end_time", nullable = false)
  private LocalTime endTime;

  @Column(length = 40)
  private String room;

  protected ClassSlot() {}

  public ClassSlot(UUID userId, UUID subjectId) {
    this.userId = userId;
    this.subjectId = subjectId;
  }

  public void update(int weekday, LocalTime startTime, LocalTime endTime, String room) {
    this.weekday = (short) weekday;
    this.startTime = startTime;
    this.endTime = endTime;
    this.room = room;
  }

  public UUID getUserId() {
    return userId;
  }

  public UUID getSubjectId() {
    return subjectId;
  }

  public int getWeekday() {
    return weekday;
  }

  public LocalTime getStartTime() {
    return startTime;
  }

  public LocalTime getEndTime() {
    return endTime;
  }

  public String getRoom() {
    return room;
  }
}
