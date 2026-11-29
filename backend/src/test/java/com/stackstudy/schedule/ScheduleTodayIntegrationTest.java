package com.stackstudy.schedule;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * "Hoje" pela API com um relógio controlado: fuso do usuário, virada de dia e horário de verão. O
 * token dura 30 dias neste contexto para o relógio poder andar entre os cenários.
 */
@TestPropertySource(properties = "stackstudy.security.jwt.access-token-ttl=P30D")
class ScheduleTodayIntegrationTest extends IntegrationTest {

  /** Relógio que só muda quando o teste manda. */
  static final class TestClock extends Clock {
    final AtomicReference<Instant> now = new AtomicReference<>(Instant.now());

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now.get();
    }
  }

  static final TestClock CLOCK = new TestClock();

  @TestConfiguration
  static class ClockConfig {
    @Bean
    @Primary
    Clock testClock() {
      return CLOCK;
    }
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  Api alice;

  @BeforeEach
  void setUp() throws Exception {
    // Domingo, 1/3/2026, antes do horário de verão de Nova York (8/3).
    CLOCK.now.set(Instant.parse("2026-03-01T12:00:00Z"));
    alice =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "alice-password"));
    String semester =
        alice
            .create(
                "/api/semesters",
                Map.of("name", "2026.1", "startDate", "2026-02-01", "endDate", "2026-06-30"))
            .path("id")
            .asText();
    String anatomy = alice.subject(semester, "Anatomia");
    String history = alice.subject(semester, "História");
    // Domingo de manhã, segunda à noite e terça cedo.
    alice.create(
        "/api/subjects/" + anatomy + "/slots",
        Map.of("weekdays", List.of(7), "startTime", "08:00", "endTime", "10:00", "room", "A-110"));
    alice.create(
        "/api/subjects/" + history + "/slots",
        Map.of("weekdays", List.of(1), "startTime", "22:00", "endTime", "23:30"));
    alice.create(
        "/api/subjects/" + history + "/slots",
        Map.of("weekdays", List.of(2), "startTime", "07:00", "endTime", "08:00"));
  }

  private JsonNode today(String tz) throws Exception {
    return alice.fetch("/api/schedule/today?tz=" + tz);
  }

  @Test
  void currentClassAndNextInTheUserZone() throws Exception {
    // 08:30 em Nova York (UTC-4 depois do horário de verão).
    CLOCK.now.set(Instant.parse("2026-03-08T12:30:00Z"));
    JsonNode ny = today("America/New_York");
    assertThat(ny.path("date").asText()).isEqualTo("2026-03-08");
    assertThat(ny.path("weekday").asInt()).isEqualTo(7);
    assertThat(ny.path("now").asText()).isEqualTo("08:30");
    assertThat(ny.path("slotsInSemester").asInt()).isEqualTo(3);
    assertThat(ny.path("current").path("subjectName").asText()).isEqualTo("Anatomia");
    assertThat(ny.path("current").path("room").asText()).isEqualTo("A-110");
    assertThat(ny.path("currentEndsAt").asText()).isEqualTo("2026-03-08T14:00:00Z");
    assertThat(ny.path("remaining")).isEmpty();
    assertThat(ny.path("next").path("subjectName").asText()).isEqualTo("História");
    assertThat(ny.path("nextDate").asText()).isEqualTo("2026-03-09");
    assertThat(ny.path("nextStartsAt").asText()).isEqualTo("2026-03-10T02:00:00Z");

    // Uma semana antes, ainda UTC-5: o mesmo horário UTC é 07:30, a aula ainda não começou.
    CLOCK.now.set(Instant.parse("2026-03-01T12:30:00Z"));
    JsonNode winter = today("America/New_York");
    assertThat(winter.path("current").isMissingNode()).isTrue();
    assertThat(winter.path("remaining")).hasSize(1);
    assertThat(winter.path("nextStartsAt").asText()).isEqualTo("2026-03-01T13:00:00Z");
  }

  @Test
  void theDayTurnsInTheUserZone() throws Exception {
    // 01:30 UTC de terça = 22:30 de segunda em São Paulo.
    CLOCK.now.set(Instant.parse("2026-03-10T01:30:00Z"));
    JsonNode sp = today("America/Sao_Paulo");
    assertThat(sp.path("weekday").asInt()).isEqualTo(1);
    assertThat(sp.path("current").path("subjectName").asText()).isEqualTo("História");
    assertThat(sp.path("currentEndsAt").asText()).isEqualTo("2026-03-10T02:30:00Z");

    JsonNode utc = today("UTC");
    assertThat(utc.path("weekday").asInt()).isEqualTo(2);
    assertThat(utc.path("current").isMissingNode()).isTrue();
    assertThat(utc.path("remaining")).hasSize(1);
  }

  @Test
  void cockpitShowsTodayOnlyWithSlots() throws Exception {
    CLOCK.now.set(Instant.parse("2026-03-08T12:30:00Z"));
    JsonNode cockpit = alice.fetch("/api/cockpit?tz=America/New_York");
    assertThat(cockpit.path("schedule").path("current").path("subjectName").asText())
        .isEqualTo("Anatomia");

    Api bob =
        new Api(
            mvc,
            json,
            new AuthTestClient(mvc, json).register(AuthTestClient.uniqueEmail(), "bob-password"));
    assertThat(bob.fetch("/api/cockpit?tz=UTC").path("schedule").isMissingNode()).isTrue();
  }
}
