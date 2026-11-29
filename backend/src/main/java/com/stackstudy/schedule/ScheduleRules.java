package com.stackstudy.schedule;

import com.stackstudy.common.error.ApiException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Regras puras dos horários (sem Spring nem banco): validação, conflitos e o "hoje". Horários são
 * hora de parede: o fuso só entra para saber que dia e que hora são agora para o usuário.
 */
public final class ScheduleRules {

  /** Aulas cabem entre 06:00 e 23:59. */
  public static final LocalTime EARLIEST = LocalTime.of(6, 0);

  public static final LocalTime LATEST = LocalTime.of(23, 59);

  public static final int MAX_PER_SUBJECT = 6;
  public static final int MAX_PER_USER = 60;
  public static final int ROOM_MAX = 40;

  /** "HH:mm", 24 h. */
  public static final String TIME_PATTERN = "^([01]\\d|2[0-3]):[0-5]\\d$";

  private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

  /** Quantos dias à frente procurar a próxima aula (uma semana cobre a grade inteira). */
  static final int NEXT_LOOKAHEAD_DAYS = 7;

  private ScheduleRules() {}

  /** Aula com a matéria, como a grade mostra. */
  public record Entry(
      UUID id,
      UUID subjectId,
      String subjectName,
      String subjectColor,
      int weekday,
      LocalTime start,
      LocalTime end,
      String room) {

    boolean overlaps(Entry other) {
      return weekday == other.weekday && start.isBefore(other.end) && other.start.isBefore(end);
    }
  }

  /** Par de aulas que se sobrepõem ({@code slot} é a que foi gravada/olhada). */
  public record Conflict(Entry slot, Entry other) {}

  public static LocalTime parseTime(String value) {
    return LocalTime.parse(value, HH_MM);
  }

  public static String format(LocalTime time) {
    return time.format(HH_MM);
  }

  /** Fim depois do início e tudo dentro da janela 06:00–23:59. */
  public static void validateTimes(LocalTime start, LocalTime end) {
    if (start.isBefore(EARLIEST)) {
      throw ApiException.invalidField("startTime", "must be 06:00 or later");
    }
    if (end.isAfter(LATEST)) {
      throw ApiException.invalidField("endTime", "must be 23:59 or earlier");
    }
    if (!end.isAfter(start)) {
      throw ApiException.invalidField("endTime", "must be after startTime");
    }
  }

  /** Sala: texto puro, sem {@code < >}, até 40 caracteres; vazia = sem sala. */
  public static String cleanRoom(String room) {
    if (room == null || room.isBlank()) {
      return null;
    }
    String trimmed = room.strip();
    if (trimmed.length() > ROOM_MAX) {
      throw ApiException.invalidField("room", "size must be at most " + ROOM_MAX);
    }
    if (trimmed.indexOf('<') >= 0 || trimmed.indexOf('>') >= 0) {
      throw ApiException.invalidField("room", "must be plain text");
    }
    return trimmed;
  }

  /**
   * Aulas que se sobrepõem no mesmo dia. Com {@code focus}, só os pares em que uma das aulas está
   * nele (e ela vem primeiro no par); sem, todos os pares uma vez.
   */
  public static List<Conflict> conflicts(List<Entry> all, Set<UUID> focus) {
    List<Conflict> out = new ArrayList<>();
    for (int i = 0; i < all.size(); i++) {
      Entry a = all.get(i);
      for (int j = i + 1; j < all.size(); j++) {
        Entry b = all.get(j);
        if (!a.overlaps(b)) {
          continue;
        }
        if (focus == null) {
          out.add(new Conflict(a, b));
        } else if (focus.contains(a.id())) {
          out.add(new Conflict(a, b));
        } else if (focus.contains(b.id())) {
          out.add(new Conflict(b, a));
        }
      }
    }
    return out;
  }

  /**
   * O dia de hoje para o usuário.
   *
   * @param current aula em andamento agora (a que começou primeiro, se houver duas)
   * @param currentEndsAt instante em que ela acaba (respeita horário de verão)
   * @param remaining aulas de hoje que ainda vão começar
   * @param next próxima aula a começar, hoje ou nos próximos dias, dentro do semestre
   */
  public record Today(
      LocalDate date,
      int weekday,
      LocalTime now,
      List<Entry> todaySlots,
      Entry current,
      Instant currentEndsAt,
      List<Entry> remaining,
      Entry next,
      LocalDate nextDate,
      Instant nextStartsAt) {}

  /**
   * Calcula o "hoje" no fuso do usuário. Fora do período do semestre ({@code semesterStart} a
   * {@code semesterEnd}, inclusive) não há aula.
   */
  public static Today today(
      List<Entry> entries,
      LocalDate semesterStart,
      LocalDate semesterEnd,
      Instant instant,
      ZoneId zone) {
    ZonedDateTime now = instant.atZone(zone);
    LocalDate date = now.toLocalDate();
    LocalTime time = now.toLocalTime();
    int weekday = date.getDayOfWeek().getValue();
    List<Entry> sorted =
        entries.stream()
            .sorted(Comparator.comparingInt(Entry::weekday).thenComparing(Entry::start))
            .toList();

    List<Entry> todaySlots =
        inSemester(date, semesterStart, semesterEnd) ? onDay(sorted, weekday) : List.of();
    Entry current =
        todaySlots.stream()
            .filter(e -> !time.isBefore(e.start()) && time.isBefore(e.end()))
            .findFirst()
            .orElse(null);
    List<Entry> remaining = todaySlots.stream().filter(e -> e.start().isAfter(time)).toList();

    Entry next = remaining.isEmpty() ? null : remaining.get(0);
    LocalDate nextDate = next == null ? null : date;
    for (int d = 1; next == null && d <= NEXT_LOOKAHEAD_DAYS; d++) {
      LocalDate day = date.plusDays(d);
      if (!inSemester(day, semesterStart, semesterEnd)) {
        continue;
      }
      List<Entry> slots = onDay(sorted, day.getDayOfWeek().getValue());
      if (!slots.isEmpty()) {
        next = slots.get(0);
        nextDate = day;
      }
    }
    return new Today(
        date,
        weekday,
        time,
        todaySlots,
        current,
        current == null ? null : date.atTime(current.end()).atZone(zone).toInstant(),
        remaining,
        next,
        nextDate,
        next == null ? null : nextDate.atTime(next.start()).atZone(zone).toInstant());
  }

  private static boolean inSemester(LocalDate day, LocalDate start, LocalDate end) {
    return start != null && end != null && !day.isBefore(start) && !day.isAfter(end);
  }

  private static List<Entry> onDay(List<Entry> sorted, int weekday) {
    return sorted.stream().filter(e -> e.weekday() == weekday).toList();
  }
}
