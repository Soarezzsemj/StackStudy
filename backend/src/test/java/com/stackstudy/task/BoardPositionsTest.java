package com.stackstudy.task;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.OptionalInt;
import org.junit.jupiter.api.Test;

/** Conta pura das posições espaçadas do quadro. */
class BoardPositionsTest {

  private static final int GAP = BoardPositions.GAP;

  @Test
  void emptyColumnStartsAtGap() {
    assertThat(BoardPositions.between(null, null)).hasValue(GAP);
  }

  @Test
  void endsAddOrSubtractTheGap() {
    assertThat(BoardPositions.between(3 * GAP, null)).hasValue(4 * GAP);
    assertThat(BoardPositions.between(null, GAP)).hasValue(0);
    assertThat(BoardPositions.between(null, 0)).hasValue(-GAP);
  }

  @Test
  void middleIsHalfWay() {
    assertThat(BoardPositions.between(GAP, 2 * GAP)).hasValue(GAP + GAP / 2);
    assertThat(BoardPositions.between(-5, 5)).hasValue(0);
    assertThat(BoardPositions.between(10, 12)).hasValue(11);
  }

  @Test
  void noRoomAsksForReindex() {
    assertThat(BoardPositions.between(10, 11)).isEmpty();
    assertThat(BoardPositions.between(10, 10)).isEmpty();
    // Posições repetidas (corrida antiga) ou fora de ordem também pedem reindexação.
    assertThat(BoardPositions.between(12, 10)).isEmpty();
  }

  @Test
  void neverOverflows() {
    assertThat(BoardPositions.between(Integer.MAX_VALUE - 1, null)).isEmpty();
    assertThat(BoardPositions.between(null, Integer.MIN_VALUE + 1)).isEmpty();
    OptionalInt wide = BoardPositions.between(Integer.MIN_VALUE, Integer.MAX_VALUE);
    assertThat(wide).isPresent();
    assertThat(wide.getAsInt()).isBetween(Integer.MIN_VALUE + 1, Integer.MAX_VALUE - 1);
  }

  @Test
  void tenMovesFitInOneGapBeforeReindexing() {
    // Sempre logo depois da primeira: o espaço cai pela metade a cada movimento.
    int prev = GAP;
    int next = 2 * GAP;
    int moves = 0;
    OptionalInt mid;
    while ((mid = BoardPositions.between(prev, next)).isPresent()) {
      next = mid.getAsInt();
      moves++;
    }
    assertThat(moves).isEqualTo(10);
  }
}
