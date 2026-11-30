package com.stackstudy.ai;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * Mês da cota: começa no dia 1º às 00:00 no fuso do usuário e renova no dia 1º seguinte. O teto
 * global usa o mês em UTC. Puro (testado com virada de mês e horário de verão).
 *
 * @param start dia 1º do mês corrente (chave da contagem)
 * @param renewsAt instante em que o próximo mês começa nesse fuso
 */
public record AiPeriod(LocalDate start, Instant renewsAt) {

  public static AiPeriod of(ZoneId zone, Instant now) {
    LocalDate start = LocalDate.ofInstant(now, zone).withDayOfMonth(1);
    Instant renews = start.plusMonths(1).atStartOfDay(zone).toInstant();
    return new AiPeriod(start, renews);
  }

  public static LocalDate globalStart(Instant now) {
    return of(ZoneOffset.UTC, now).start();
  }
}
