package com.stackstudy.studyplan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.material.MaterialTestBase;
import com.stackstudy.plan.Plan;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Plano de estudo (Fase 20) com o FakeProvider: versão por plano (simples no Estudante, completa no
 * Pro), custo de cada versão, datas montadas pelo servidor (a ordem vem da IA, as datas nunca),
 * tarefas só depois de confirmar e com limite, edição, sem dia disponível, isolamento (IDOR) e
 * exportação/exclusão (LGPD).
 */
class StudyPlanIntegrationTest extends MaterialTestBase {

  private static Map<String, Object> request(
      String subjectId,
      LocalDate exam,
      double hours,
      List<Integer> weekdays,
      List<String> topics,
      String version) {
    Map<String, Object> r = new LinkedHashMap<>();
    r.put("subjectId", subjectId);
    r.put("examDate", exam.toString());
    r.put("hoursPerDay", hours);
    r.put("weekdays", weekdays);
    r.put("topics", topics);
    r.put("version", version);
    return r;
  }

  private static final List<Integer> ALL_DAYS = List.of(1, 2, 3, 4, 5, 6, 7);

  private String subject(User user, String name) throws Exception {
    return user.api().subject(user.api().semester("2026.2"), name);
  }

  private static List<JsonNode> items(JsonNode plan) {
    List<JsonNode> out = new ArrayList<>();
    plan.path("days").forEach(d -> d.path("items").forEach(out::add));
    return out;
  }

  private int tasksOf(User user) {
    Integer n =
        jdbc.queryForObject(
            "SELECT count(*) FROM tasks WHERE user_id = ?", Integer.class, user.id());
    return n == null ? 0 : n;
  }

  @Test
  void freePlanOutsideTheInviteCannotGenerate() throws Exception {
    User alice = newUser();
    String subject = subject(alice, "Física");
    JsonNode config = alice.api().fetch("/api/ai/study-plans/config");
    assertThat(config.path("simpleAllowed").asBoolean()).isFalse();
    assertThat(config.path("fullAllowed").asBoolean()).isFalse();
    assertThat(config.path("simpleCost").asInt()).isEqualTo(2);
    assertThat(config.path("fullCost").asInt()).isEqualTo(3);

    alice
        .api()
        .post(
            "/api/ai/study-plans",
            request(
                subject,
                LocalDate.now(ZoneOffset.UTC).plusDays(10),
                1,
                ALL_DAYS,
                List.of("Cinemática"),
                "SIMPLE"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AI_PLAN_REQUIRED"));
    assertThat(fake.calls()).isZero();
    assertThat(unitsUsed(alice.id())).isZero();
  }

  @Test
  void simpleVersionSpreadsTopicsUntilTheExamWithAFinalReview() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    User alice = newUser();
    String subject = subject(alice, "História");
    LocalDate exam = LocalDate.now(ZoneOffset.UTC).plusDays(10);

    // A completa é do Pro: recusada sem cobrar.
    alice
        .api()
        .post(
            "/api/ai/study-plans?tz=UTC",
            request(subject, exam, 1, ALL_DAYS, List.of("Brasil Colônia"), "FULL"))
        .andExpect(status().isForbidden());

    // A IA devolve outra ordem, um tópico inventado e esquece um: a ordem vale, o inventado sai e
    // o esquecido entra no fim.
    fake.thenReply(
        "{\"order\":[{\"topic\":\"Era Vargas\",\"weight\":3},"
            + "{\"topic\":\"Brasil Colônia\",\"weight\":7},"
            + "{\"topic\":\"Tópico inventado\",\"weight\":5}]}");
    JsonNode plan =
        alice
            .api()
            .create(
                "/api/ai/study-plans?tz=UTC",
                request(
                    subject,
                    exam,
                    1,
                    ALL_DAYS,
                    List.of("Brasil Colônia", "Império", "Era Vargas"),
                    "SIMPLE"));
    assertThat(unitsUsed(alice.id())).isEqualTo(2);
    assertThat(plan.path("usage").path("used").asInt()).isEqualTo(2);
    assertThat(plan.path("version").asText()).isEqualTo("SIMPLE");
    assertThat(plan.path("title").asText()).isEqualTo("História");

    LocalDate start = LocalDate.parse(plan.path("startDate").asText());
    int dayCount = (int) java.time.temporal.ChronoUnit.DAYS.between(start, exam);
    JsonNode days = plan.path("days");
    assertThat(days.size()).isEqualTo(dayCount);
    for (JsonNode d : days) {
      LocalDate date = LocalDate.parse(d.path("date").asText());
      assertThat(date).isBetween(start, exam.minusDays(1));
      assertThat(d.path("minutes").asInt()).isEqualTo(60);
    }
    List<JsonNode> all = items(plan);
    assertThat(all.get(0).path("topic").asText()).isEqualTo("Era Vargas");
    Set<String> topics = new HashSet<>();
    all.forEach(i -> topics.add(i.path("topic").asText()));
    assertThat(topics).containsExactlyInAnyOrder("Brasil Colônia", "Império", "Era Vargas");
    // Simples: sem revisões espaçadas nem horários; o último dia é a revisão final.
    assertThat(all)
        .allSatisfy(
            i -> {
              assertThat(i.path("kind").asText()).isNotEqualTo("REVIEW");
              assertThat(i.path("startTime").isNull() || i.path("startTime").isMissingNode())
                  .isTrue();
            });
    JsonNode last = days.get(days.size() - 1);
    assertThat(last.path("date").asText()).isEqualTo(exam.minusDays(1).toString());
    assertThat(last.path("items").size()).isEqualTo(3);
    last.path("items").forEach(i -> assertThat(i.path("kind").asText()).isEqualTo("FINAL_REVIEW"));
    // Nenhuma tarefa criada sem confirmação.
    assertThat(tasksOf(alice)).isZero();
  }

  @Test
  void theAiNeverSetsDates() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    User alice = newUser();
    String subject = subject(alice, "Geografia");
    // Resposta com datas: fora do esquema (campo extra) → descartada e nova tentativa.
    fake.thenReply(
        "{\"order\":[{\"topic\":\"Relevo\",\"weight\":5,\"date\":\"2020-01-01\"},"
            + "{\"topic\":\"Clima\",\"weight\":5,\"date\":\"2020-01-02\"}]}");
    JsonNode plan =
        alice
            .api()
            .create(
                "/api/ai/study-plans?tz=UTC",
                request(
                    subject,
                    LocalDate.now(ZoneOffset.UTC).plusDays(5),
                    1,
                    ALL_DAYS,
                    List.of("Relevo", "Clima"),
                    "SIMPLE"));
    assertThat(fake.calls()).isEqualTo(2);
    LocalDate start = LocalDate.parse(plan.path("startDate").asText());
    plan.path("days")
        .forEach(d -> assertThat(LocalDate.parse(d.path("date").asText())).isAfterOrEqualTo(start));
    assertThat(plan.toString()).doesNotContain("2020-01-0");
    assertThat(unitsUsed(alice.id())).isEqualTo(2);
  }

  @Test
  void fullVersionHasSpacedReviewsWeakTopicsAndTimeBlocks() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.PRO);
    User alice = newUser();
    String subject = subject(alice, "Física");

    // "Óptica" fica fraco: 8 respostas erradas.
    List<Map<String, Object>> qs = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      Map<String, Object> q = new LinkedHashMap<>();
      q.put("statement", "Óptica " + i);
      q.put("options", List.of("a" + i, "b" + i, "c" + i, "d" + i));
      q.put("correctIndex", 0);
      q.put("explanation", "e");
      q.put("topic", "Óptica");
      q.put("sourceKind", "PAGE");
      q.put("sourceNumber", 1);
      q.put("difficulty", "MEDIUM");
      qs.add(q);
    }
    JsonNode saved =
        alice.api().create("/api/ai/quiz/questions", Map.of("subjectId", subject, "questions", qs));
    List<String> ids = new ArrayList<>();
    Map<String, String> correct = new LinkedHashMap<>();
    saved.forEach(
        q -> {
          ids.add(q.path("id").asText());
          correct.put(q.path("id").asText(), q.path("correctOptionId").asText());
        });
    JsonNode attempt = alice.api().create("/api/ai/quiz/attempts", Map.of("questionIds", ids));
    for (JsonNode item : attempt.path("items")) {
      String right = correct.get(item.path("questionId").asText());
      String wrong = null;
      for (JsonNode o : item.path("options")) {
        if (!o.path("id").asText().equals(right)) {
          wrong = o.path("id").asText();
        }
      }
      alice
          .api()
          .post(
              "/api/ai/quiz/attempts/" + attempt.path("id").asText() + "/answers",
              Map.of("itemId", item.path("id").asText(), "optionId", wrong))
          .andExpect(status().isOk());
    }
    JsonNode suggestions = alice.api().fetch("/api/ai/study-plans/topics?subjectId=" + subject);
    assertThat(suggestions.get(0).path("topic").asText()).isEqualTo("Óptica");
    assertThat(suggestions.get(0).path("weak").asBoolean()).isTrue();

    LocalDate exam = LocalDate.now(ZoneOffset.UTC).plusDays(21);
    Map<String, Object> body =
        request(
            subject,
            exam,
            2,
            List.of(1, 2, 3, 4, 5),
            List.of("Óptica", "Ondas", "Termologia"),
            "FULL");
    body.put("dayStart", "08:00");
    JsonNode plan = alice.api().create("/api/ai/study-plans?tz=UTC", body);
    assertThat(unitsUsed(alice.id())).isEqualTo(3);
    assertThat(plan.path("version").asText()).isEqualTo("FULL");

    List<JsonNode> all = items(plan);
    assertThat(all).anySatisfy(i -> assertThat(i.path("kind").asText()).isEqualTo("REVIEW"));
    assertThat(all)
        .filteredOn(i -> i.path("topic").asText().equals("Óptica"))
        .allSatisfy(i -> assertThat(i.path("weak").asBoolean()).isTrue());
    assertThat(all)
        .filteredOn(i -> !i.path("topic").asText().equals("Óptica"))
        .allSatisfy(i -> assertThat(i.path("weak").asBoolean()).isFalse());
    // Blocos de até 50 min, com horário a partir das 08:00.
    assertThat(all)
        .allSatisfy(
            i -> {
              assertThat(i.path("minutes").asInt()).isBetween(5, 50);
              assertThat(LocalTime.parse(i.path("startTime").asText()))
                  .isAfterOrEqualTo(LocalTime.of(8, 0));
            });
    // Só dias úteis.
    plan.path("days")
        .forEach(
            d -> {
              DayOfWeek dow = LocalDate.parse(d.path("date").asText()).getDayOfWeek();
              assertThat(dow).isNotIn(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY);
            });
    // Tópico fraco tem mais tempo de estudo que os outros (peso × 1,5 e peso maior da IA).
    int optica = studyMinutes(all, "Óptica");
    assertThat(optica).isGreaterThan(studyMinutes(all, "Ondas"));
    assertThat(fake.lastRequest().input()).contains("Óptica [weak]");
  }

  private static int studyMinutes(List<JsonNode> items, String topic) {
    return items.stream()
        .filter(i -> i.path("topic").asText().equals(topic))
        .filter(i -> i.path("kind").asText().equals("STUDY"))
        .mapToInt(i -> i.path("minutes").asInt())
        .sum();
  }

  @Test
  void tasksOnlyAfterConfirmationWithALimitAndNoDuplicates() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    User alice = newUser();
    String subject = subject(alice, "Literatura");
    JsonNode plan =
        alice
            .api()
            .create(
                "/api/ai/study-plans?tz=UTC",
                request(
                    subject,
                    LocalDate.now(ZoneOffset.UTC).plusDays(6),
                    1,
                    ALL_DAYS,
                    List.of("Romantismo", "Realismo"),
                    "SIMPLE"));
    String planId = plan.path("id").asText();
    List<JsonNode> all = items(plan);
    assertThat(tasksOf(alice)).isZero();

    // Mais que o limite por vez (3 nos testes) = 400, nada criado.
    List<Map<String, Object>> four = new ArrayList<>();
    for (int i = 0; i < 4; i++) {
      four.add(Map.of("itemId", all.get(i).path("id").asText(), "title", "Estudar " + i));
    }
    alice
        .api()
        .post("/api/ai/study-plans/" + planId + "/tasks?tz=UTC", Map.of("items", four))
        .andExpect(status().isBadRequest());
    assertThat(tasksOf(alice)).isZero();

    JsonNode first = all.get(0);
    JsonNode created =
        alice
            .api()
            .create(
                "/api/ai/study-plans/" + planId + "/tasks?tz=UTC",
                Map.of("items", four.subList(0, 2)));
    assertThat(created.path("created").asInt()).isEqualTo(2);
    assertThat(tasksOf(alice)).isEqualTo(2);
    Map<String, Object> task =
        jdbc.queryForMap(
            "SELECT t.title, t.subject_id::text AS subject, t.due_all_day,"
                + " (t.due_date AT TIME ZONE 'UTC')::date AS day FROM tasks t"
                + " JOIN study_plan_items i ON i.task_id = t.id WHERE i.id = ?",
            java.util.UUID.fromString(first.path("id").asText()));
    assertThat(task.get("title")).isEqualTo("Estudar 0");
    assertThat(task.get("subject")).isEqualTo(subject);
    assertThat(task.get("due_all_day")).isEqualTo(true);
    assertThat(task.get("day").toString())
        .isEqualTo(plan.path("days").get(0).path("date").asText());
    // O mesmo bloco de novo é pulado (sem duplicar).
    JsonNode again =
        alice
            .api()
            .create(
                "/api/ai/study-plans/" + planId + "/tasks?tz=UTC",
                Map.of("items", four.subList(1, 3)));
    assertThat(again.path("created").asInt()).isEqualTo(1);
    assertThat(again.path("skipped").asInt()).isEqualTo(1);
    assertThat(tasksOf(alice)).isEqualTo(3);
    assertThat(items(again.path("plan")).get(0).path("taskId").asText()).isNotEmpty();
    // Criar tarefas não usa IA.
    assertThat(unitsUsed(alice.id())).isEqualTo(2);

    // Edição: só dois blocos, um deles novo; o que tinha tarefa continua ligado.
    LocalDate start = LocalDate.parse(plan.path("startDate").asText());
    List<Map<String, Object>> edited = new ArrayList<>();
    Map<String, Object> keep = new LinkedHashMap<>();
    keep.put("id", first.path("id").asText());
    keep.put("day", start.toString());
    keep.put("kind", "STUDY");
    keep.put("topic", "Romantismo (poesia)");
    keep.put("minutes", 45);
    edited.add(keep);
    edited.add(
        Map.of(
            "day",
            start.plusDays(1).toString(),
            "kind",
            "REVIEW",
            "topic",
            "Realismo",
            "minutes",
            20));
    JsonNode updated =
        alice
            .api()
            .read(
                alice
                    .api()
                    .put("/api/ai/study-plans/" + planId + "/items", Map.of("items", edited))
                    .andExpect(status().isOk()));
    List<JsonNode> now = items(updated);
    assertThat(now).hasSize(2);
    assertThat(now.get(0).path("topic").asText()).isEqualTo("Romantismo (poesia)");
    assertThat(now.get(0).path("minutes").asInt()).isEqualTo(45);
    assertThat(now.get(0).path("taskId").asText()).isNotEmpty();
    assertThat(now.get(1).path("taskId").isNull() || now.get(1).path("taskId").isMissingNode())
        .isTrue();
    // Dia fora do plano = 400.
    alice
        .api()
        .put(
            "/api/ai/study-plans/" + planId + "/items",
            Map.of(
                "items",
                List.of(
                    Map.of(
                        "day",
                        start.minusDays(3).toString(),
                        "kind",
                        "STUDY",
                        "topic",
                        "x",
                        "minutes",
                        30))))
        .andExpect(status().isBadRequest());
    assertThat(alice.api().fetch("/api/ai/study-plans")).hasSize(1);
  }

  @Test
  void noAvailableDayIsRefusedBeforeCharging() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    User alice = newUser();
    String subject = subject(alice, "Matemática");
    LocalDate today = LocalDate.now(ZoneOffset.UTC);
    // Prova amanhã, sem o dia da semana de hoje: nenhum dia disponível.
    int other = today.getDayOfWeek().getValue() % 7 + 1;
    alice
        .api()
        .post(
            "/api/ai/study-plans?tz=UTC",
            request(subject, today.plusDays(1), 1, List.of(other), List.of("Funções"), "SIMPLE"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("STUDY_PLAN_NO_TIME"));
    assertThat(fake.calls()).isZero();
    assertThat(unitsUsed(alice.id())).isZero();
  }

  @Test
  void anotherUsersPlanAndSubjectAreNotFoundAndDataIsExportedAndDeleted() throws Exception {
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    User alice = newUser();
    String subject = subject(alice, "Química");
    JsonNode plan =
        alice
            .api()
            .create(
                "/api/ai/study-plans?tz=UTC",
                request(
                    subject,
                    LocalDate.now(ZoneOffset.UTC).plusDays(4),
                    1,
                    ALL_DAYS,
                    List.of("Soluções"),
                    "SIMPLE"));
    String planId = plan.path("id").asText();
    String itemId = items(plan).get(0).path("id").asText();

    User bob = newUser();
    bob.api().get("/api/ai/study-plans/" + planId).andExpect(status().isNotFound());
    bob.api()
        .put("/api/ai/study-plans/" + planId + "/items", Map.of("items", List.of()))
        .andExpect(status().isNotFound());
    bob.api()
        .post(
            "/api/ai/study-plans/" + planId + "/tasks",
            Map.of("items", List.of(Map.of("itemId", itemId, "title", "x"))))
        .andExpect(status().isNotFound());
    bob.api().delete("/api/ai/study-plans/" + planId).andExpect(status().isNotFound());
    bob.api()
        .get("/api/ai/study-plans/topics?subjectId=" + subject)
        .andExpect(status().isNotFound());
    bob.api()
        .post(
            "/api/ai/study-plans",
            request(
                subject,
                LocalDate.now(ZoneOffset.UTC).plusDays(4),
                1,
                ALL_DAYS,
                List.of("Soluções"),
                "SIMPLE"))
        .andExpect(status().isNotFound());
    assertThat(bob.api().fetch("/api/ai/study-plans")).isEmpty();
    assertThat(unitsUsed(bob.id())).isZero();
    // Item de outro plano não serve para criar tarefa.
    JsonNode bobPlan =
        bob.api()
            .create(
                "/api/ai/study-plans?tz=UTC",
                request(
                    bob.api().subject(bob.api().semester("B"), "Bio"),
                    LocalDate.now(ZoneOffset.UTC).plusDays(4),
                    1,
                    ALL_DAYS,
                    List.of("Células"),
                    "SIMPLE"));
    bob.api()
        .post(
            "/api/ai/study-plans/" + bobPlan.path("id").asText() + "/tasks",
            Map.of("items", List.of(Map.of("itemId", itemId, "title", "x"))))
        .andExpect(status().isNotFound());

    // Exportação (LGPD): planos, blocos e desempenho por tópico.
    JsonNode export = alice.api().fetch("/api/me/export");
    assertThat(export.path("studyPlans").size()).isEqualTo(1);
    assertThat(export.path("studyPlanItems").size()).isEqualTo(items(plan).size());
    assertThat(export.has("quizTopicPerformance")).isTrue();

    // Exclusão da conta apaga os planos e os blocos.
    String email = alice.session().body().path("user").path("email").asText();
    alice
        .api()
        .delete("/api/me", Map.of("email", email, "currentPassword", "material-password"))
        .andExpect(status().isNoContent());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM study_plans WHERE id = ?::uuid", Integer.class, planId))
        .isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM study_plan_items WHERE plan_id = ?::uuid",
                Integer.class,
                planId))
        .isZero();
  }
}
