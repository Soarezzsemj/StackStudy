package com.stackstudy.schedule;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.schedule.ScheduleRules.Entry;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Regras puras dos horários: validação, conflitos e o "hoje" (fuso, virada de dia, verão). */
class ScheduleRulesTest {

  private static final UUID MATH = UUID.randomUUID();
  private static final UUID LAW = UUID.randomUUID();
  private static final LocalDate START = LocalDate.of(2026, 2, 1);
  private static final LocalDate END = LocalDate.of(2026, 6, 30);

  private static Entry slot(UUID subject, int weekday, String start, String end) {
    return new Entry(
        UUID.randomUUID(),
        subject,
        subject == MATH ? "Matemática" : "Direito",
        "#6aa7ff",
        weekday,
        LocalTime.parse(start),
        LocalTime.parse(end),
        null);
  }

  @Test
  void validatesTheWindowAndTheOrder() {
    ScheduleRules.validateTimes(LocalTime.of(6, 0), LocalTime.of(23, 59));
    assertThatThrownBy(() -> ScheduleRules.validateTimes(LocalTime.of(5, 59), LocalTime.of(8, 0)))
        .isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> ScheduleRules.validateTimes(LocalTime.of(10, 0), LocalTime.of(10, 0)))
        .isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> ScheduleRules.validateTimes(LocalTime.of(10, 0), LocalTime.of(9, 0)))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void roomIsPlainTextUpTo40() {
    assertThat(ScheduleRules.cleanRoom("  B-204 ")).isEqualTo("B-204");
    assertThat(ScheduleRules.cleanRoom("   ")).isNull();
    assertThat(ScheduleRules.cleanRoom(null)).isNull();
    assertThatThrownBy(() -> ScheduleRules.cleanRoom("<b>sala</b>"))
        .isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> ScheduleRules.cleanRoom("x".repeat(41)))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void conflictsAreOverlapsOnTheSameDay() {
    Entry a = slot(MATH, 1, "08:00", "10:00");
    Entry b = slot(LAW, 1, "09:30", "11:00");
    Entry touching = slot(LAW, 1, "10:00", "12:00");
    Entry otherDay = slot(LAW, 2, "08:00", "10:00");
    List<Entry> all = List.of(a, b, touching, otherDay);

    var pairs = ScheduleRules.conflicts(all, null);
    // a×b e b×touching; encostar (10:00 = 10:00) não é conflito.
    assertThat(pairs).hasSize(2);
    var focused = ScheduleRules.conflicts(all, Set.of(touching.id()));
    assertThat(focused)
        .singleElement()
        .satisfies(
            c -> {
              assertThat(c.slot()).isEqualTo(touching);
              assertThat(c.other()).isEqualTo(b);
            });
  }

  @Test
  void todayInTheUserZoneWithCurrentRemainingAndNext() {
    Entry morning = slot(MATH, 3, "08:00", "10:00");
    Entry noon = slot(LAW, 3, "10:20", "12:00");
    Entry late = slot(MATH, 3, "14:00", "16:00");
    Entry friday = slot(LAW, 5, "08:00", "10:00");
    ZoneId sp = ZoneId.of("America/Sao_Paulo");
    // Quarta, 11:00 em São Paulo (14:00 UTC).
    Instant now = Instant.parse("2026-03-11T14:00:00Z");

    var t = ScheduleRules.today(List.of(friday, late, noon, morning), START, END, now, sp);
    assertThat(t.weekday()).isEqualTo(3);
    assertThat(t.todaySlots()).containsExactly(morning, noon, late);
    assertThat(t.current()).isEqualTo(noon);
    assertThat(t.currentEndsAt()).isEqualTo(Instant.parse("2026-03-11T15:00:00Z"));
    assertThat(t.remaining()).containsExactly(late);
    assertThat(t.next()).isEqualTo(late);
    assertThat(t.nextStartsAt()).isEqualTo(Instant.parse("2026-03-11T17:00:00Z"));

    // Depois da última aula: a próxima é a de sexta.
    var evening =
        ScheduleRules.today(
            List.of(friday, late), START, END, Instant.parse("2026-03-11T22:00:00Z"), sp);
    assertThat(evening.current()).isNull();
    assertThat(evening.remaining()).isEmpty();
    assertThat(evening.next()).isEqualTo(friday);
    assertThat(evening.nextDate()).isEqualTo(LocalDate.of(2026, 3, 13));
  }

  @Test
  void dayTurnsByTheUserZoneNotUtc() {
    Entry mondayNight = slot(MATH, 1, "22:00", "23:30");
    // 01:30 UTC de terça = 22:30 de segunda em São Paulo.
    Instant now = Instant.parse("2026-03-10T01:30:00Z");
    var sp =
        ScheduleRules.today(List.of(mondayNight), START, END, now, ZoneId.of("America/Sao_Paulo"));
    assertThat(sp.weekday()).isEqualTo(1);
    assertThat(sp.current()).isEqualTo(mondayNight);
    var utc = ScheduleRules.today(List.of(mondayNight), START, END, now, ZoneId.of("UTC"));
    assertThat(utc.weekday()).isEqualTo(2);
    assertThat(utc.current()).isNull();
  }

  @Test
  void daylightSavingKeepsWallTime() {
    // Nova York: o horário de verão começa domingo, 8/3/2026 (02:00 vira 03:00, UTC-4).
    Entry sunday = slot(MATH, 7, "08:00", "10:00");
    ZoneId ny = ZoneId.of("America/New_York");
    var t =
        ScheduleRules.today(List.of(sunday), START, END, Instant.parse("2026-03-08T12:30:00Z"), ny);
    assertThat(t.now()).isEqualTo(LocalTime.of(8, 30));
    assertThat(t.current()).isEqualTo(sunday);
    assertThat(t.currentEndsAt()).isEqualTo(Instant.parse("2026-03-08T14:00:00Z"));
    // Uma semana antes (ainda UTC-5), o mesmo instante UTC é 07:30: aula ainda não começou.
    var before =
        ScheduleRules.today(List.of(sunday), START, END, Instant.parse("2026-03-01T12:30:00Z"), ny);
    assertThat(before.current()).isNull();
    assertThat(before.nextStartsAt()).isEqualTo(Instant.parse("2026-03-01T13:00:00Z"));
  }

  @Test
  void outsideTheSemesterThereIsNoClass() {
    Entry monday = slot(MATH, 1, "08:00", "10:00");
    ZoneId utc = ZoneId.of("UTC");
    var t =
        ScheduleRules.today(
            List.of(monday), START, END, Instant.parse("2026-07-06T09:00:00Z"), utc);
    assertThat(t.todaySlots()).isEmpty();
    assertThat(t.current()).isNull();
    assertThat(t.next()).isNull();
    // Último dia do semestre ainda conta; a próxima não passa do fim.
    var last =
        ScheduleRules.today(
            List.of(monday), START, END, Instant.parse("2026-06-29T09:00:00Z"), utc);
    assertThat(last.current()).isEqualTo(monday);
    assertThat(last.next()).isNull();
  }
}
