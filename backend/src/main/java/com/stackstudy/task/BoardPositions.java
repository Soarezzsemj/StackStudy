package com.stackstudy.task;

import java.util.OptionalInt;

/**
 * Conta pura das posições do quadro. As posições ficam espaçadas de {@link #GAP} em {@link #GAP};
 * mover uma tarefa pega o meio entre as vizinhas, sem tocar nas outras. Quando não há inteiro livre
 * entre as duas (ou estouraria o {@code int}), devolve vazio e o service reindexa a coluna.
 */
final class BoardPositions {

  /** Espaço entre posições depois de uma reindexação (10 movimentos no mesmo ponto até acabar). */
  static final int GAP = 1024;

  private BoardPositions() {}

  /**
   * Posição entre {@code prev} e {@code next} ({@code null} = ponta da coluna).
   *
   * @param prev posição da tarefa logo acima (null = vai para o topo)
   * @param next posição da tarefa logo abaixo (null = vai para o fim)
   */
  static OptionalInt between(Integer prev, Integer next) {
    if (prev == null && next == null) {
      return OptionalInt.of(GAP);
    }
    if (prev == null) {
      long value = (long) next - GAP;
      return value >= Integer.MIN_VALUE ? OptionalInt.of((int) value) : OptionalInt.empty();
    }
    if (next == null) {
      long value = (long) prev + GAP;
      return value <= Integer.MAX_VALUE ? OptionalInt.of((int) value) : OptionalInt.empty();
    }
    long gap = (long) next - prev;
    if (gap <= 1) {
      return OptionalInt.empty();
    }
    return OptionalInt.of((int) (prev + gap / 2));
  }
}
