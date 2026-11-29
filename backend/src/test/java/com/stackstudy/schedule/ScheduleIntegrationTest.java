package com.stackstudy.schedule;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.support.Api;
import com.stackstudy.support.AuthTestClient;
import com.stackstudy.support.IntegrationTest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/** Horários (Fase 16) pela API: escrita por matéria, semana, conflitos e isolamento. */
class ScheduleIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;

  Api alice;
  Api bob;
  String semester;
  String anatomy;
  String history;

  @BeforeEach
  void setUp() throws Exception {
    AuthTestClient auth = new AuthTestClient(mvc, json);
    alice = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "alice-password"));
    bob = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "bob-password"));
    semester = alice.semester("2026.2");
    anatomy = alice.subject(semester, "Anatomia");
    history = alice.subject(semester, "História do Brasil");
  }

  private static Map<String, Object> group(
      List<Integer> days, String start, String end, String room) {
    Map<String, Object> body = new HashMap<>();
    body.put("weekdays", days);
    body.put("startTime", start);
    body.put("endTime", end);
    body.put("room", room);
    return body;
  }

  private JsonNode add(Api api, String subject, Map<String, Object> body) throws Exception {
    return api.create("/api/subjects/" + subject + "/slots", body);
  }

  @Test
  void createsOneSlotPerWeekdayAndGroupsTheWeek() throws Exception {
    JsonNode created = add(alice, anatomy, group(List.of(1, 3, 3), "08:00", "10:00", " B-204 "));
    assertThat(created.path("slots")).hasSize(2);
    assertThat(created.path("slots").get(0).path("startTime").asText()).isEqualTo("08:00");
    assertThat(created.path("slots").get(0).path("room").asText()).isEqualTo("B-204");
    assertThat(created.path("conflicts")).isEmpty();

    JsonNode week = alice.fetch("/api/schedule");
    assertThat(week.path("semester").path("name").asText()).isEqualTo("2026.2");
    assertThat(week.path("days")).hasSize(7);
    assertThat(week.path("days").get(0).path("weekday").asInt()).isEqualTo(1);
    assertThat(week.path("days").get(0).path("slots").get(0).path("subjectName").asText())
        .isEqualTo("Anatomia");
    assertThat(week.path("days").get(1).path("slots")).isEmpty();
    assertThat(week.path("days").get(2).path("slots")).hasSize(1);
    // História ainda não tem horário.
    assertThat(week.path("unscheduled")).hasSize(1);
    assertThat(week.path("unscheduled").get(0).path("name").asText())
        .isEqualTo("História do Brasil");

    assertThat(alice.fetch("/api/subjects/" + anatomy + "/slots")).hasSize(2);
    assertThat(
            alice.fetch("/api/schedule?semesterId=" + semester).path("days").get(2).path("slots"))
        .hasSize(1);
  }

  @Test
  void conflictsComeBackButDoNotBlock() throws Exception {
    add(alice, anatomy, group(List.of(2), "08:00", "10:00", null));
    JsonNode created = add(alice, history, group(List.of(2, 4), "09:00", "11:00", "C-101"));
    assertThat(created.path("slots")).hasSize(2);
    assertThat(created.path("conflicts")).hasSize(1);
    JsonNode conflict = created.path("conflicts").get(0);
    assertThat(conflict.path("other").path("subjectName").asText()).isEqualTo("Anatomia");
    assertThat(conflict.path("other").path("startTime").asText()).isEqualTo("08:00");
    assertThat(alice.fetch("/api/schedule").path("conflicts")).hasSize(1);
  }

  @Test
  void validationAndLimits() throws Exception {
    String path = "/api/subjects/" + anatomy + "/slots";
    alice
        .post(path, group(List.of(1), "10:00", "09:00", null))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("endTime"));
    alice
        .post(path, group(List.of(1), "05:30", "07:00", null))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("startTime"));
    alice.post(path, group(List.of(1), "8:00", "10:00", null)).andExpect(status().isBadRequest());
    alice.post(path, group(List.of(8), "08:00", "10:00", null)).andExpect(status().isBadRequest());
    alice.post(path, group(List.of(), "08:00", "10:00", null)).andExpect(status().isBadRequest());
    alice
        .post(path, group(List.of(1), "08:00", "10:00", "<script>x</script>"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("room"));
    alice
        .post(path, group(List.of(1), "08:00", "10:00", "x".repeat(41)))
        .andExpect(status().isBadRequest());
    assertThat(alice.fetch(path)).isEmpty();

    // 6 por matéria.
    add(alice, anatomy, group(List.of(1, 2, 3, 4, 5, 6), "08:00", "09:00", null));
    alice
        .post(path, group(List.of(7), "08:00", "09:00", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("SLOT_LIMIT_REACHED"));
    assertThat(alice.fetch(path)).hasSize(6);
  }

  @Test
  void limitOf60PerUser() throws Exception {
    List<String> subjects = new ArrayList<>();
    for (int i = 0; i < 10; i++) {
      subjects.add(alice.subject(semester, "Matéria " + i));
    }
    for (String s : subjects) {
      add(alice, s, group(List.of(1, 2, 3, 4, 5, 6), "07:00", "08:00", null));
    }
    alice
        .post("/api/subjects/" + anatomy + "/slots", group(List.of(1), "08:00", "09:00", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("SLOT_LIMIT_REACHED"));
    // Trocar sem aumentar o total continua permitido.
    alice
        .put(
            "/api/subjects/" + subjects.get(0) + "/slots",
            Map.of("groups", List.of(group(List.of(1, 2), "09:00", "10:00", null))))
        .andExpect(status().isOk());
  }

  @Test
  void replaceUpdateAndDelete() throws Exception {
    add(alice, anatomy, group(List.of(1, 3), "08:00", "10:00", null));
    JsonNode replaced =
        alice.read(
            alice
                .put(
                    "/api/subjects/" + anatomy + "/slots",
                    Map.of("groups", List.of(group(List.of(5), "14:00", "16:00", "Lab 3"))))
                .andExpect(status().isOk()));
    assertThat(replaced.path("slots")).hasSize(1);
    String slotId = replaced.path("slots").get(0).path("id").asText();
    assertThat(alice.fetch("/api/subjects/" + anatomy + "/slots")).hasSize(1);

    alice
        .put(
            "/api/subjects/" + anatomy + "/slots/" + slotId,
            Map.of("weekday", 4, "startTime", "15:00", "endTime", "17:00", "room", ""))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.slots[0].weekday").value(4))
        .andExpect(jsonPath("$.slots[0].room").doesNotExist());

    alice.delete("/api/subjects/" + anatomy + "/slots/" + slotId).andExpect(status().isNoContent());
    assertThat(alice.fetch("/api/subjects/" + anatomy + "/slots")).isEmpty();
  }

  @Test
  void subjectFormSavesSlotsInTheSameAction() throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("semesterId", semester);
    body.put("name", "Estatística");
    body.put("slots", List.of(group(List.of(2, 4), "19:00", "21:00", "Sala 12")));
    String id = alice.create("/api/subjects", body).path("id").asText();
    assertThat(alice.fetch("/api/subjects/" + id + "/slots")).hasSize(2);

    // Sem "slots" no PUT, os horários ficam; com lista vazia, saem.
    alice
        .put("/api/subjects/" + id, Map.of("semesterId", semester, "name", "Estatística I"))
        .andExpect(status().isOk());
    assertThat(alice.fetch("/api/subjects/" + id + "/slots")).hasSize(2);
    alice
        .put(
            "/api/subjects/" + id,
            Map.of("semesterId", semester, "name", "Estatística I", "slots", List.of()))
        .andExpect(status().isOk());
    assertThat(alice.fetch("/api/subjects/" + id + "/slots")).isEmpty();

    // Horário inválido desfaz a matéria inteira (uma transação).
    Map<String, Object> bad = new HashMap<>(body);
    bad.put("name", "Não deve existir");
    bad.put("slots", List.of(group(List.of(1), "22:00", "21:00", null)));
    alice.post("/api/subjects", bad).andExpect(status().isBadRequest());
    JsonNode all = alice.fetch("/api/subjects");
    all.forEach(s -> assertThat(s.path("name").asText()).isNotEqualTo("Não deve existir"));
  }

  @Test
  void deletingTheSubjectDeletesItsSlots() throws Exception {
    add(alice, anatomy, group(List.of(1, 2), "08:00", "10:00", null));
    alice.delete("/api/subjects/" + anatomy).andExpect(status().isNoContent());
    Integer left =
        jdbc.queryForObject(
            "SELECT count(*) FROM class_slots WHERE subject_id = ?::uuid", Integer.class, anatomy);
    assertThat(left).isZero();
  }

  @Test
  void otherUserCannotSeeOrChangeSlots() throws Exception {
    String slotId =
        add(alice, anatomy, group(List.of(1), "08:00", "10:00", "B-204"))
            .path("slots")
            .get(0)
            .path("id")
            .asText();
    String path = "/api/subjects/" + anatomy + "/slots";

    bob.get(path).andExpect(status().isNotFound());
    bob.post(path, group(List.of(2), "08:00", "10:00", null)).andExpect(status().isNotFound());
    bob.put(path, Map.of("groups", List.of())).andExpect(status().isNotFound());
    bob.put(path + "/" + slotId, Map.of("weekday", 2, "startTime", "08:00", "endTime", "09:00"))
        .andExpect(status().isNotFound());
    bob.delete(path + "/" + slotId).andExpect(status().isNotFound());
    bob.get("/api/schedule?semesterId=" + semester).andExpect(status().isNotFound());

    // A aula de Alice também não serve pela matéria de Bob.
    String bobSemester = bob.semester("Bob 2026.2");
    String bobSubject = bob.subject(bobSemester, "Cálculo");
    bob.delete("/api/subjects/" + bobSubject + "/slots/" + slotId).andExpect(status().isNotFound());

    JsonNode bobWeek = bob.fetch("/api/schedule");
    bobWeek.path("days").forEach(d -> assertThat(d.path("slots")).isEmpty());
    assertThat(bob.fetch("/api/schedule/today?tz=UTC").path("slotsInSemester").asInt()).isZero();
    assertThat(alice.fetch(path)).hasSize(1);
  }

  @Test
  void todayValidatesTheZone() throws Exception {
    alice
        .get("/api/schedule/today?tz=Mars/Base")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("tz"));
    alice.get("/api/schedule/today?tz=America/Sao_Paulo").andExpect(status().isOk());
  }

  @Test
  void withoutSemesterTheWeekIsEmpty() throws Exception {
    JsonNode week = bob.fetch("/api/schedule");
    assertThat(week.path("semester").isMissingNode()).isTrue();
    assertThat(week.path("days")).hasSize(7);
  }
}
