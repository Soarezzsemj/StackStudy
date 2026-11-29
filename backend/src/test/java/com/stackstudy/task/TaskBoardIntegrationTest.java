package com.stackstudy.task;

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
import java.util.Random;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

/** Quadro da The Stack (Fase 15): mover entre colunas, reordenar e isolamento por dono. */
class TaskBoardIntegrationTest extends IntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  Api alice;
  Api bob;

  @BeforeEach
  void setUp() throws Exception {
    AuthTestClient auth = new AuthTestClient(mvc, json);
    alice = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "alice-password"));
    bob = new Api(mvc, json, auth.register(AuthTestClient.uniqueEmail(), "bob-password"));
  }

  private String task(Api api, String title, String dueAt) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("title", title);
    if (dueAt != null) {
      body.put("dueAt", dueAt);
    }
    return api.create("/api/tasks", body).path("id").asText();
  }

  private JsonNode move(Api api, String id, String status, String beforeId) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("status", status);
    body.put("beforeTaskId", beforeId);
    return api.read(api.patch("/api/tasks/" + id + "/move", body).andExpect(status().isOk()));
  }

  /** Títulos da coluna na ordem do quadro. */
  private List<String> column(String status) throws Exception {
    JsonNode page = alice.fetch("/api/tasks?status=" + status + "&sort=BOARD&size=200");
    List<String> out = new ArrayList<>();
    page.path("items").forEach(t -> out.add(t.path("title").asText()));
    return out;
  }

  private List<Integer> positions(String status) throws Exception {
    JsonNode page = alice.fetch("/api/tasks?status=" + status + "&sort=BOARD&size=200");
    List<Integer> out = new ArrayList<>();
    // Sem posição o campo nem vem no JSON (non_null).
    page.path("items")
        .forEach(t -> out.add(t.hasNonNull("position") ? t.path("position").asInt() : null));
    return out;
  }

  @Test
  void withoutManualPositionColumnsAreOrderedByDue() throws Exception {
    task(alice, "sem prazo", null);
    task(alice, "depois", "2026-12-10T10:00:00Z");
    task(alice, "antes", "2026-12-01T10:00:00Z");
    assertThat(column("TODO")).containsExactly("antes", "depois", "sem prazo");
    assertThat(positions("TODO")).containsOnlyNulls();
  }

  @Test
  void movesBetweenColumnsAndReorders() throws Exception {
    String a = task(alice, "A", "2026-12-01T10:00:00Z");
    String b = task(alice, "B", "2026-12-02T10:00:00Z");
    String c = task(alice, "C", "2026-12-03T10:00:00Z");

    // Para outra coluna, no fim.
    JsonNode moved = move(alice, a, "DOING", null);
    assertThat(moved.path("status").asText()).isEqualTo("DOING");
    assertThat(moved.path("completedAt").isMissingNode()).isTrue();
    assertThat(column("DOING")).containsExactly("A");

    // Para outra coluna, antes de uma tarefa.
    move(alice, b, "DOING", a);
    assertThat(column("DOING")).containsExactly("B", "A");
    assertThat(column("TODO")).containsExactly("C");

    // Dentro da mesma coluna.
    move(alice, b, "DOING", null);
    assertThat(column("DOING")).containsExactly("A", "B");

    // Antes de uma tarefa ainda sem posição: a coluna ganha posições e D entra no topo.
    String d = task(alice, "D", "2026-12-04T10:00:00Z");
    move(alice, d, "TODO", c);
    assertThat(column("TODO")).containsExactly("D", "C");
  }

  @Test
  void completedAtIsSetWhenEnteringDoneAndClearedWhenLeaving() throws Exception {
    String a = task(alice, "Lista 1", null);

    JsonNode done = move(alice, a, "DONE", null);
    assertThat(done.path("status").asText()).isEqualTo("DONE");
    assertThat(done.path("completedAt").isTextual()).isTrue();
    // Referência lida do banco (ele arredonda para microssegundos; a resposta traz nanos).
    String completedAt = alice.fetch("/api/tasks/" + a).path("completedAt").asText();

    // Reordenar dentro de "Feita" mantém a data de conclusão.
    String b = task(alice, "Lista 2", null);
    move(alice, b, "DONE", null);
    JsonNode reordered = move(alice, b, "DONE", a);
    assertThat(alice.fetch("/api/tasks/" + a).path("completedAt").asText()).isEqualTo(completedAt);
    assertThat(reordered.path("completedAt").isTextual()).isTrue();

    JsonNode reopened = move(alice, a, "DOING", null);
    assertThat(reopened.path("status").asText()).isEqualTo("DOING");
    assertThat(reopened.path("completedAt").isMissingNode()).isTrue();
  }

  @Test
  void doneColumnShowsMostRecentFirstAndListCompletionGoesToTheTop() throws Exception {
    String a = task(alice, "primeira", null);
    String b = task(alice, "segunda", null);
    alice.patch("/api/tasks/" + a + "/status", Map.of("status", "DONE")).andExpect(status().isOk());
    Thread.sleep(5);
    alice.patch("/api/tasks/" + b + "/status", Map.of("status", "DONE")).andExpect(status().isOk());
    // Sem posição manual: conclusão mais recente primeiro.
    assertThat(column("DONE")).containsExactly("segunda", "primeira");

    // Com ordem manual em "Feita", concluir pela lista ainda põe no topo.
    move(alice, b, "DONE", null);
    assertThat(column("DONE")).containsExactly("primeira", "segunda");
    String c = task(alice, "terceira", null);
    alice.patch("/api/tasks/" + c + "/status", Map.of("status", "DONE")).andExpect(status().isOk());
    assertThat(column("DONE")).containsExactly("terceira", "primeira", "segunda");

    // Sair de "Feita" pela lista zera a posição (a coluna nova ordena por prazo).
    JsonNode reopened =
        alice.read(
            alice
                .patch("/api/tasks/" + c + "/status", Map.of("status", "TODO"))
                .andExpect(status().isOk()));
    assertThat(reopened.path("position").isMissingNode()).isTrue();
  }

  @Test
  void positionsStayCoherentAfterManyMoves() throws Exception {
    // Modelo em memória do quadro; cada movimento aleatório é repetido no modelo e conferido.
    Map<String, List<String>> model = new HashMap<>();
    model.put("TODO", new ArrayList<>());
    model.put("DOING", new ArrayList<>());
    model.put("DONE", new ArrayList<>());
    Map<String, String> ids = new HashMap<>();
    for (int i = 0; i < 6; i++) {
      String title = "T" + i;
      ids.put(title, task(alice, title, "2026-12-%02dT10:00:00Z".formatted(i + 1)));
      model.get("TODO").add(title);
    }
    String[] statuses = {"TODO", "DOING", "DONE"};
    Random random = new Random(42);
    for (int step = 0; step < 40; step++) {
      String title = "T" + random.nextInt(6);
      String target = statuses[random.nextInt(3)];
      model.values().forEach(list -> list.remove(title));
      List<String> dest = model.get(target);
      int index = random.nextInt(dest.size() + 1);
      String before = index < dest.size() ? dest.get(index) : null;
      dest.add(index, title);
      move(alice, ids.get(title), target, before == null ? null : ids.get(before));
    }
    for (String s : statuses) {
      assertThat(column(s)).as("coluna %s", s).containsExactlyElementsOf(model.get(s));
      List<Integer> pos = positions(s);
      assertThat(pos).doesNotContainNull();
      assertThat(pos).isSorted().doesNotHaveDuplicates();
    }
  }

  @Test
  void reindexesWhenTheGapRunsOut() throws Exception {
    String first = task(alice, "primeira", null);
    String last = task(alice, "última", null);
    move(alice, first, "TODO", null);
    move(alice, last, "TODO", null);
    List<String> expected = new ArrayList<>(List.of("primeira", "última"));
    // Sempre logo antes da última: o espaço acaba depois de ~10 e a coluna é reindexada.
    for (int i = 0; i < 15; i++) {
      String id = task(alice, "n" + i, null);
      move(alice, id, "TODO", last);
      expected.add(expected.size() - 1, "n" + i);
    }
    assertThat(column("TODO")).containsExactlyElementsOf(expected);
    assertThat(positions("TODO")).doesNotContainNull().isSorted().doesNotHaveDuplicates();
  }

  @Test
  void validation() throws Exception {
    String a = task(alice, "A", null);
    String b = task(alice, "B", null);
    alice
        .patch("/api/tasks/" + a + "/move", Map.of())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    alice
        .patch("/api/tasks/" + a + "/move", Map.of("status", "LATER"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST"));
    alice
        .patch("/api/tasks/" + a + "/move", Map.of("status", "TODO", "beforeTaskId", a))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details[0].field").value("beforeTaskId"));
    // B está em "A fazer", não em "Feita".
    alice
        .patch("/api/tasks/" + a + "/move", Map.of("status", "DONE", "beforeTaskId", b))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("TASK_NOT_IN_COLUMN"));
    alice
        .patch(
            "/api/tasks/" + a + "/move",
            Map.of("status", "TODO", "beforeTaskId", "00000000-0000-0000-0000-000000000000"))
        .andExpect(status().isNotFound());
    alice.get("/api/tasks?sort=RANDOM").andExpect(status().isBadRequest());
    // Nada mudou com os pedidos recusados.
    assertThat(alice.fetch("/api/tasks/" + a).path("status").asText()).isEqualTo("TODO");
  }

  @Test
  void otherUserCannotMoveOrUseTasksAsReference() throws Exception {
    String alicesTask = task(alice, "da Alice", null);
    String bobsTask = task(bob, "do Bob", null);

    // Mover a tarefa de outra pessoa: 404, como se não existisse.
    bob.patch("/api/tasks/" + alicesTask + "/move", Map.of("status", "DONE"))
        .andExpect(status().isNotFound());
    // Usar a tarefa de outra pessoa como vizinha: também 404.
    bob.patch(
            "/api/tasks/" + bobsTask + "/move",
            Map.of("status", "TODO", "beforeTaskId", alicesTask))
        .andExpect(status().isNotFound());

    JsonNode mine = alice.fetch("/api/tasks/" + alicesTask);
    assertThat(mine.path("status").asText()).isEqualTo("TODO");
    assertThat(mine.path("completedAt").isMissingNode()).isTrue();
    assertThat(mine.path("position").isMissingNode()).isTrue();

    // A reindexação de uma coluna nunca toca nas tarefas de outro usuário.
    move(bob, bobsTask, "TODO", null);
    assertThat(alice.fetch("/api/tasks/" + alicesTask).path("position").isMissingNode()).isTrue();
    assertThat(bob.fetch("/api/tasks?sort=BOARD").path("totalElements").asLong()).isEqualTo(1);
  }
}
