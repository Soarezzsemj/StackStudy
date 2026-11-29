package com.stackstudy.schedule.dto;

import com.stackstudy.schedule.ScheduleRules;
import com.stackstudy.schedule.ScheduleRules.Conflict;
import com.stackstudy.schedule.ScheduleRules.Entry;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Respostas dos horários (records pequenos agrupados num arquivo). Horas sempre em "HH:mm". */
public final class ScheduleDtos {

  private ScheduleDtos() {}

  /** Aula com a matéria (nome e cor), como a grade mostra. */
  public record SlotView(
      UUID id,
      UUID subjectId,
      String subjectName,
      String subjectColor,
      int weekday,
      String startTime,
      String endTime,
      String room) {

    public static SlotView from(Entry e) {
      return e == null
          ? null
          : new SlotView(
              e.id(),
              e.subjectId(),
              e.subjectName(),
              e.subjectColor(),
              e.weekday(),
              ScheduleRules.format(e.start()),
              ScheduleRules.format(e.end()),
              e.room());
    }
  }

  /**
   * Duas aulas que se sobrepõem. Não impede salvar: a tela só avisa.
   *
   * @param slotId a aula olhada (a que acabou de ser gravada, na resposta de escrita)
   * @param other a aula que já ocupa o horário
   */
  public record SlotConflict(UUID slotId, SlotView other) {

    public static SlotConflict from(Conflict c) {
      return new SlotConflict(c.slot().id(), SlotView.from(c.other()));
    }
  }

  /** Resposta de criar, trocar ou editar horários. */
  public record SlotsResult(List<SlotView> slots, List<SlotConflict> conflicts) {}

  public record SemesterInfo(UUID id, String name, LocalDate startDate, LocalDate endDate) {}

  public record Day(int weekday, List<SlotView> slots) {}

  public record SubjectRef(UUID id, String name, String color) {}

  /**
   * Semana do semestre (padrão: o atual).
   *
   * @param semester null se ainda não houver semestre
   * @param days sempre os 7 dias (1 = segunda), cada um com as aulas em ordem de início
   * @param conflicts todos os pares que se sobrepõem, uma vez cada
   * @param unscheduled matérias do semestre sem nenhum horário
   */
  public record ScheduleResponse(
      SemesterInfo semester,
      List<Day> days,
      List<SlotConflict> conflicts,
      List<SubjectRef> unscheduled) {}

  /**
   * Hoje no fuso do usuário (semestre atual).
   *
   * @param slotsInSemester quantas aulas a grade tem (0 = a tela nem mostra o cartão)
   * @param now hora local agora, "HH:mm"
   * @param currentEndsAt quando a aula em andamento acaba (instante)
   * @param remaining aulas de hoje que ainda vão começar
   * @param next próxima a começar (hoje ou em outro dia), com a data e o instante
   */
  public record TodayResponse(
      String timeZone,
      LocalDate date,
      int weekday,
      String now,
      int slotsInSemester,
      List<SlotView> today,
      SlotView current,
      Instant currentEndsAt,
      List<SlotView> remaining,
      SlotView next,
      LocalDate nextDate,
      Instant nextStartsAt) {}
}
