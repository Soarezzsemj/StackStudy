package com.stackstudy.studyplan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.studyplan.StudyPlanScheduler.Block;
import com.stackstudy.studyplan.StudyPlanScheduler.Input;
import com.stackstudy.studyplan.StudyPlanScheduler.ItemKind;
import com.stackstudy.studyplan.StudyPlanScheduler.NoTimeException;
import com.stackstudy.studyplan.StudyPlanScheduler.TopicWeight;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Datas do plano de estudo (puro): quem monta os dias é o servidor, nunca a IA. */
class StudyPlanSchedulerTest {

  private static final LocalDate MONDAY = LocalDate.of(2026, 11, 30);

  private static List<LocalDate> days(int n) {
    List<LocalDate> out = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      out.add(MONDAY.plusDays(i));
    }
    return out;
  }

  private static List<TopicWeight> topics(String... names) {
    List<TopicWeight> out = new ArrayList<>();
    for (String n : names) {
      out.add(new TopicWeight(n, 5, false));
    }
    return out;
  }

  private static int minutes(List<Block> blocks, ItemKind kind) {
    return blocks.stream().filter(b -> b.kind() == kind).mapToInt(Block::minutes).sum();
  }

  @Test
  void simpleFillsEveryDayAndEndsWithAFinalReview() {
    List<Block> blocks =
        StudyPlanScheduler.build(
            new Input(PlanVersion.SIMPLE, days(5), 60, topics("A", "B", "C"), Map.of()));
    // 4 dias de estudo × 60 + revisão final de 60, dividida entre os 3 tópicos.
    assertThat(minutes(blocks, ItemKind.STUDY)).isEqualTo(240);
    assertThat(minutes(blocks, ItemKind.FINAL_REVIEW)).isEqualTo(60);
    assertThat(blocks).noneMatch(b -> b.kind() == ItemKind.REVIEW);
    assertThat(blocks).allMatch(b -> b.startTime() == null);
    List<Block> last = blocks.stream().filter(b -> b.day().equals(MONDAY.plusDays(4))).toList();
    assertThat(last).extracting(Block::topic).containsExactly("A", "B", "C");
    assertThat(last).allMatch(b -> b.kind() == ItemKind.FINAL_REVIEW);
    // Ordem dos tópicos respeitada: A antes de B antes de C.
    List<String> firstSeen =
        blocks.stream()
            .filter(b -> b.kind() == ItemKind.STUDY)
            .map(Block::topic)
            .distinct()
            .toList();
    assertThat(firstSeen).containsExactly("A", "B", "C");
    // Cada dia soma no máximo o tempo disponível, e as posições começam em 1.
    Map<LocalDate, Integer> perDay =
        blocks.stream()
            .collect(Collectors.groupingBy(Block::day, Collectors.summingInt(Block::minutes)));
    assertThat(perDay.values()).allMatch(m -> m == 60);
    assertThat(blocks.get(0).position()).isEqualTo(1);
  }

  @Test
  void oneDayHasNoFinalReview() {
    List<Block> blocks =
        StudyPlanScheduler.build(
            new Input(PlanVersion.SIMPLE, days(1), 30, topics("A", "B"), Map.of()));
    assertThat(blocks).allMatch(b -> b.kind() == ItemKind.STUDY);
    assertThat(minutes(blocks, ItemKind.STUDY)).isEqualTo(30);
  }

  @Test
  void weightsSplitTheTimeAndEveryTopicGetsSome() {
    int[] quota =
        StudyPlanScheduler.allocate(
            List.of(
                new TopicWeight("A", 10, false),
                new TopicWeight("B", 1, false),
                new TopicWeight("C", 5, true)),
            20,
            false);
    assertThat(quota[0] + quota[1] + quota[2]).isEqualTo(20);
    assertThat(quota[1]).isGreaterThanOrEqualTo(1);
    assertThat(quota[0]).isGreaterThan(quota[2]).isGreaterThan(quota[1]);
    // Completa: fraco pesa × 1,5.
    int[] full =
        StudyPlanScheduler.allocate(
            List.of(new TopicWeight("A", 4, false), new TopicWeight("B", 4, true)), 22, true);
    assertThat(full[1]).isGreaterThan(full[0]);
  }

  @Test
  void fullAddsSpacedReviewsAndTimedBlocksOfAtMostFiftyMinutes() {
    Map<LocalDate, LocalTime> starts = new HashMap<>();
    days(25).forEach(d -> starts.put(d, LocalTime.of(18, 0)));
    List<TopicWeight> topics =
        List.of(new TopicWeight("A", 5, false), new TopicWeight("B", 5, true));
    List<Block> blocks =
        StudyPlanScheduler.build(new Input(PlanVersion.FULL, days(25), 120, topics, starts));
    assertThat(blocks).anyMatch(b -> b.kind() == ItemKind.REVIEW);
    assertThat(blocks).allMatch(b -> b.minutes() <= 50);
    assertThat(blocks).allMatch(b -> b.startTime() != null);
    // Revisões de A em +1, +3 e +7 do primeiro estudo (ou no primeiro dia livre depois).
    LocalDate firstA =
        blocks.stream()
            .filter(b -> b.topic().equals("A") && b.kind() == ItemKind.STUDY)
            .map(Block::day)
            .min(LocalDate::compareTo)
            .orElseThrow();
    List<LocalDate> reviewsA =
        blocks.stream()
            .filter(b -> b.topic().equals("A") && b.kind() == ItemKind.REVIEW)
            .map(Block::day)
            .distinct()
            .toList();
    assertThat(reviewsA)
        .containsExactly(firstA.plusDays(1), firstA.plusDays(3), firstA.plusDays(7));
    // Fraco também revisa em +14 (se couber antes da revisão final).
    long reviewsB =
        blocks.stream().filter(b -> b.topic().equals("B") && b.kind() == ItemKind.REVIEW).count();
    assertThat(reviewsB).isGreaterThan(reviewsA.size());
    // Horários do dia em sequência, com pausa de 10 min, a partir do início.
    List<Block> day0 = blocks.stream().filter(b -> b.day().equals(MONDAY)).toList();
    assertThat(day0.get(0).startTime()).isEqualTo(LocalTime.of(18, 0));
    assertThat(day0.get(1).startTime())
        .isEqualTo(LocalTime.of(18, 0).plusMinutes(day0.get(0).minutes() + 10L));
  }

  @Test
  void blocksPastMidnightHaveNoTime() {
    Map<LocalDate, LocalTime> starts = Map.of(MONDAY, LocalTime.of(23, 0));
    List<Block> blocks =
        StudyPlanScheduler.build(
            new Input(PlanVersion.FULL, List.of(MONDAY), 180, topics("A"), starts));
    assertThat(blocks.get(0).startTime()).isEqualTo(LocalTime.of(23, 0));
    assertThat(blocks.subList(1, blocks.size())).allMatch(b -> b.startTime() == null);
  }

  @Test
  void noDayOrNotEnoughTimeIsRefused() {
    assertThatThrownBy(
            () ->
                StudyPlanScheduler.build(
                    new Input(PlanVersion.SIMPLE, List.of(), 60, topics("A"), Map.of())))
        .isInstanceOf(NoTimeException.class);
    // 1 dia de 10 min (2 passos) para 3 tópicos.
    assertThatThrownBy(
            () ->
                StudyPlanScheduler.build(
                    new Input(PlanVersion.SIMPLE, days(1), 10, topics("A", "B", "C"), Map.of())))
        .isInstanceOf(NoTimeException.class);
  }

  @Test
  void theAiAnswerOnlyOrdersAndWeighs() throws Exception {
    StudyPlanTask task =
        new StudyPlanTask(
            PlanVersion.FULL, List.of("Óptica", "Ondas", "Calor"), List.of(true, false, false), 3);
    assertThat(task.units()).isEqualTo(3);
    assertThat(task.material()).contains("1. Óptica [weak]", "2. Ondas", "3. Calor");
    ObjectMapper json = new ObjectMapper();
    // Inventado sai; repetido conta uma vez; esquecido entra no fim com peso médio.
    StudyPlanTask.Ordering o =
        task.read(
            json.readTree(
                "{\"order\":[{\"topic\":\"calor\",\"weight\":2},"
                    + "{\"topic\":\"Inventado\",\"weight\":9},"
                    + "{\"topic\":\"Óptica [weak]\",\"weight\":9},"
                    + "{\"topic\":\"Calor\",\"weight\":1}]}"));
    assertThat(o.topics())
        .extracting(TopicWeight::topic)
        .containsExactly("Calor", "Óptica", "Ondas");
    assertThat(o.topics().get(0).weight()).isEqualTo(2);
    assertThat(o.topics().get(1).weak()).isTrue();
    assertThat(o.topics().get(2).weight()).isEqualTo(StudyPlanTask.DEFAULT_WEIGHT);
    assertThat(o.recognized()).isEqualTo(2);
    assertThat(task.acceptable(o)).isTrue();
    // Item com data (campo a mais) não passa no esquema do item: descartado.
    StudyPlanTask.Ordering dated =
        task.read(
            json.readTree(
                "{\"order\":[{\"topic\":\"Ondas\",\"weight\":2,\"date\":\"2020-01-01\"}]}"));
    assertThat(dated.recognized()).isZero();
    assertThat(task.acceptable(dated)).isFalse();
    // Simples não marca fraco no material.
    assertThat(new StudyPlanTask(PlanVersion.SIMPLE, List.of("A"), List.of(true), 2).material())
        .isEqualTo("1. A");
  }
}
