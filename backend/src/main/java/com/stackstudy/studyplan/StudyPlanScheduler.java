package com.stackstudy.studyplan;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * Monta as datas do plano de estudo (puro, sem IA): a IA só devolve a ordem e o peso dos tópicos;
 * os dias, os minutos e os horários saem daqui. Tempo em passos de {@link #STEP} minutos.
 *
 * <ol>
 *   <li>Dias disponíveis = os dias da semana escolhidos entre hoje e a véspera da prova. Com 2 dias
 *       ou mais, o último é a revisão final (todos os tópicos).
 *   <li>Tempo de estudo dividido pelos pesos (cada tópico tem pelo menos um passo; o resto pelo
 *       maior resto), preenchendo os dias na ordem dos tópicos.
 *   <li>Completa: {@link #REVIEW_SHARE} de cada dia fica para revisões espaçadas (1, 3 e 7 dias
 *       depois do primeiro estudo; tópico fraco também 14 e peso × 1,5) e cada dia vira blocos de
 *       até {@link #BLOCK_MAX} minutos com {@link #BREAK} de pausa, a partir do início do dia.
 * </ol>
 */
public final class StudyPlanScheduler {

  public static final int STEP = 5;
  static final double REVIEW_SHARE = 0.2;
  static final int REVIEW_UNITS = 2;
  static final int BLOCK_MAX = 50;
  static final int BREAK = 10;
  static final int[] REVIEW_GAPS = {1, 3, 7};
  static final int WEAK_EXTRA_GAP = 14;
  static final LocalTime LAST_START = LocalTime.of(23, 30);

  public enum ItemKind {
    STUDY,
    REVIEW,
    FINAL_REVIEW
  }

  /** Tópico na ordem de estudo, com peso relativo (1–10) e se é fraco. */
  public record TopicWeight(String topic, int weight, boolean weak) {}

  /**
   * @param days dias disponíveis (qualquer ordem; repetidos contam uma vez)
   * @param dayStarts início dos blocos por dia (só na completa; sem o dia = sem horário)
   */
  public record Input(
      PlanVersion version,
      List<LocalDate> days,
      int minutesPerDay,
      List<TopicWeight> topics,
      Map<LocalDate, LocalTime> dayStarts) {
    public Input {
      days = List.copyOf(days);
      topics = List.copyOf(topics);
      dayStarts = dayStarts == null ? Map.of() : Map.copyOf(dayStarts);
    }
  }

  /** Um bloco do plano num dia ({@code position} a partir de 1). */
  public record Block(
      LocalDate day,
      int position,
      ItemKind kind,
      String topic,
      int minutes,
      LocalTime startTime,
      boolean weak) {}

  /** Não há dia ou tempo para todos os tópicos. */
  public static final class NoTimeException extends RuntimeException {
    NoTimeException(String message) {
      super(message);
    }
  }

  private StudyPlanScheduler() {}

  public static List<Block> build(Input in) {
    List<LocalDate> days = new ArrayList<>(new TreeSet<>(in.days()));
    List<TopicWeight> topics = in.topics();
    if (days.isEmpty()) {
      throw new NoTimeException("no available day before the exam");
    }
    if (topics.isEmpty()) {
      throw new NoTimeException("no topics");
    }
    boolean full = in.version() == PlanVersion.FULL;
    int dayUnits = in.minutesPerDay() / STEP;
    LocalDate finalDay = days.size() >= 2 ? days.get(days.size() - 1) : null;
    List<LocalDate> studyDays = finalDay == null ? days : days.subList(0, days.size() - 1);

    int reviewUnits =
        full && dayUnits >= 4 ? Math.max(1, (int) Math.round(dayUnits * REVIEW_SHARE)) : 0;
    int studyUnits = dayUnits - reviewUnits;
    int total = studyUnits * studyDays.size();
    if (studyUnits <= 0 || total < topics.size()) {
      throw new NoTimeException("not enough time for the topics");
    }

    // Blocos por dia, na ordem em que entram.
    Map<LocalDate, List<Draft>> byDay = new TreeMap<>();
    days.forEach(d -> byDay.put(d, new ArrayList<>()));

    // 1) Estudo: cotas pelos pesos e preenchimento dos dias.
    int[] quota = allocate(topics, total, full);
    Map<String, LocalDate> firstDay = new LinkedHashMap<>();
    int dayIndex = 0;
    int left = studyUnits;
    for (int t = 0; t < topics.size(); t++) {
      int need = quota[t];
      while (need > 0) {
        if (left == 0) {
          dayIndex++;
          left = studyUnits;
        }
        LocalDate day = studyDays.get(dayIndex);
        int chunk = Math.min(need, left);
        add(byDay.get(day), ItemKind.STUDY, topics.get(t), chunk);
        firstDay.putIfAbsent(topics.get(t).topic(), day);
        need -= chunk;
        left -= chunk;
      }
    }

    // 2) Revisões espaçadas (completa), na reserva de cada dia; antes do estudo do dia.
    if (full && reviewUnits >= REVIEW_UNITS) {
      Map<LocalDate, Integer> reserve = new TreeMap<>();
      studyDays.forEach(d -> reserve.put(d, reviewUnits));
      for (TopicWeight topic : topics) {
        LocalDate first = firstDay.get(topic.topic());
        if (first == null) {
          continue;
        }
        List<Integer> gaps = new ArrayList<>();
        for (int g : REVIEW_GAPS) {
          gaps.add(g);
        }
        if (topic.weak()) {
          gaps.add(WEAK_EXTRA_GAP);
        }
        for (int gap : gaps) {
          LocalDate target = first.plusDays(gap);
          for (LocalDate d : studyDays) {
            if (!d.isBefore(target) && reserve.get(d) >= REVIEW_UNITS) {
              add(byDay.get(d), ItemKind.REVIEW, topic, REVIEW_UNITS);
              reserve.put(d, reserve.get(d) - REVIEW_UNITS);
              break;
            }
          }
        }
      }
      // Revisões ficam no começo do dia, na ordem dos tópicos.
      byDay.values().forEach(list -> list.sort(Comparator.comparingInt(Draft::order)));
    }

    // 3) Revisão final: o dia inteiro dividido entre os tópicos (fracos primeiro na completa).
    if (finalDay != null) {
      List<TopicWeight> order = new ArrayList<>(topics);
      if (full) {
        order.sort(Comparator.comparing((TopicWeight w) -> !w.weak()));
      }
      int n = Math.min(order.size(), dayUnits);
      int each = n == 0 ? 0 : dayUnits / n;
      int extra = n == 0 ? 0 : dayUnits % n;
      for (int i = 0; i < n; i++) {
        add(byDay.get(finalDay), ItemKind.FINAL_REVIEW, order.get(i), each + (i < extra ? 1 : 0));
      }
    }

    // 4) Minutos, blocos e horários.
    List<Block> out = new ArrayList<>();
    for (Map.Entry<LocalDate, List<Draft>> e : byDay.entrySet()) {
      LocalDate day = e.getKey();
      LocalTime clock = full ? in.dayStarts().get(day) : null;
      int position = 0;
      for (Draft draft : e.getValue()) {
        int minutes = draft.units() * STEP;
        List<Integer> parts = new ArrayList<>();
        if (full) {
          while (minutes > BLOCK_MAX) {
            parts.add(BLOCK_MAX);
            minutes -= BLOCK_MAX;
          }
        }
        parts.add(minutes);
        for (int part : parts) {
          LocalTime start = null;
          if (clock != null && !clock.isAfter(LAST_START)) {
            start = clock;
            LocalTime next = clock.plusMinutes(part + BREAK);
            // Passou da meia-noite: os próximos blocos ficam sem horário.
            clock = next.isBefore(clock) ? LocalTime.MAX : next;
          }
          out.add(
              new Block(
                  day,
                  ++position,
                  draft.kind(),
                  draft.topic().topic(),
                  part,
                  start,
                  draft.topic().weak()));
        }
      }
    }
    return out;
  }

  /** Bloco em construção: junta com o anterior se for o mesmo tópico e tipo. */
  private record Draft(ItemKind kind, TopicWeight topic, int units) {
    int order() {
      return kind == ItemKind.REVIEW ? 0 : 1;
    }
  }

  private static void add(List<Draft> list, ItemKind kind, TopicWeight topic, int units) {
    if (units <= 0) {
      return;
    }
    if (!list.isEmpty()) {
      Draft last = list.get(list.size() - 1);
      if (last.kind() == kind && last.topic().topic().equals(topic.topic())) {
        list.set(list.size() - 1, new Draft(kind, topic, last.units() + units));
        return;
      }
    }
    list.add(new Draft(kind, topic, units));
  }

  /**
   * Divide {@code total} passos entre os tópicos: 1 para cada e o resto pelo peso (fraco × 1,5 na
   * completa), pelo maior resto. A soma é exatamente {@code total}.
   */
  static int[] allocate(List<TopicWeight> topics, int total, boolean full) {
    int n = topics.size();
    double[] w = new double[n];
    double sum = 0;
    for (int i = 0; i < n; i++) {
      TopicWeight t = topics.get(i);
      w[i] = Math.max(1, Math.min(10, t.weight())) * (full && t.weak() ? 1.5 : 1.0);
      sum += w[i];
    }
    int extra = total - n;
    int[] out = new int[n];
    double[] rest = new double[n];
    int given = 0;
    for (int i = 0; i < n; i++) {
      double share = extra * w[i] / sum;
      out[i] = 1 + (int) Math.floor(share);
      rest[i] = share - Math.floor(share);
      given += out[i];
    }
    List<Integer> idx = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      idx.add(i);
    }
    // Maior resto primeiro; empate: quem vem antes na ordem.
    idx.sort(Comparator.comparingDouble((Integer i) -> -rest[i]).thenComparingInt(i -> i));
    for (int k = 0; given < total; k++) {
      out[idx.get(k % n)]++;
      given++;
    }
    return out;
  }
}
