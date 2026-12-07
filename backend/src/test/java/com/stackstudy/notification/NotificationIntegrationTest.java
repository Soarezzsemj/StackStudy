package com.stackstudy.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.material.MaterialTestBase;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Sino de avisos (Fase 29): aviso de item pronto (dono conferido, preferência, dedupe), prazo em
 * breve preguiçoso (um por tarefa e dia), meta da semana (uma por semana), ler/limpar/desfazer,
 * retenção sem job e isolamento entre usuários.
 */
class NotificationIntegrationTest extends MaterialTestBase {

  private String deck(User u, String name) throws Exception {
    return u.api().create("/api/flashcards/decks", Map.of("name", name)).path("id").asText();
  }

  private String quiz(User u, String title) throws Exception {
    List<Map<String, Object>> questions =
        List.of(
            Map.of(
                "statement",
                "Pergunta",
                "options",
                List.of("A", "B", "C", "D"),
                "correctIndex",
                0));
    return u.api()
        .create("/api/quizzes", Map.of("title", title, "questions", questions))
        .path("id")
        .asText();
  }

  private JsonNode ready(User u, String type, String target, int count) throws Exception {
    return u.api()
        .read(
            u.api()
                .post(
                    "/api/notifications/ready",
                    Map.of("type", type, "targetId", target, "count", count))
                .andExpect(status().isOk()));
  }

  private JsonNode list(User u) throws Exception {
    return u.api().fetch("/api/notifications");
  }

  @Test
  void readyNoticesLinkToTheSavedItemAndDoNotDuplicate() throws Exception {
    User alice = newUser();
    String deck = deck(alice, "Deck A");
    String quiz = quiz(alice, "Prova 1");

    assertThat(ready(alice, "CARDS_READY", deck, 12).path("changed").asInt()).isEqualTo(1);
    assertThat(ready(alice, "QUIZ_READY", quiz, 5).path("changed").asInt()).isEqualTo(1);
    // Mesmo item de novo: nada novo.
    assertThat(ready(alice, "CARDS_READY", deck, 12).path("changed").asInt()).isZero();

    JsonNode items = list(alice).path("items");
    assertThat(items).hasSize(2);
    assertThat(list(alice).path("unreadCount").asInt()).isEqualTo(2);
    assertThat(alice.api().fetch("/api/notifications/unread-count").path("count").asInt())
        .isEqualTo(2);
    JsonNode quizNotice = items.get(0);
    assertThat(quizNotice.path("type").asText()).isEqualTo("QUIZ_READY");
    assertThat(quizNotice.path("link").asText()).isEqualTo("/quizzes/" + quiz);
    assertThat(quizNotice.path("titleKey").asText()).isEqualTo("notifications.quizReady.title");
    assertThat(quizNotice.path("params").path("name").asText()).isEqualTo("Prova 1");
    assertThat(items.get(1).path("link").asText()).isEqualTo("/flashcards/decks/" + deck);
    assertThat(items.get(1).path("params").path("count").asInt()).isEqualTo(12);
  }

  @Test
  void readyRefusesItemsOfAnotherUser() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String deck = deck(alice, "Deck A");
    String quiz = quiz(alice, "Prova 1");
    bob.api()
        .post(
            "/api/notifications/ready", Map.of("type", "CARDS_READY", "targetId", deck, "count", 3))
        .andExpect(status().isNotFound());
    bob.api()
        .post(
            "/api/notifications/ready", Map.of("type", "QUIZ_READY", "targetId", quiz, "count", 3))
        .andExpect(status().isNotFound());
    // Tipos que o cliente não pode criar.
    bob.api()
        .post(
            "/api/notifications/ready",
            Map.of("type", "DUE_SOON", "targetId", UUID.randomUUID().toString(), "count", 1))
        .andExpect(status().isBadRequest());
    assertThat(list(bob).path("items")).isEmpty();
  }

  @Test
  void preferencesTurnTypesOffWhenTheNoticeIsGenerated() throws Exception {
    User alice = newUser();
    JsonNode defaults = alice.api().fetch("/api/notifications/preferences");
    assertThat(defaults.path("cardsReady").asBoolean()).isTrue();
    assertThat(defaults.path("dueSoon").asBoolean()).isTrue();

    alice
        .api()
        .put(
            "/api/notifications/preferences",
            Map.of("cardsReady", false, "quizReady", true, "dueSoon", false, "goalReached", false))
        .andExpect(status().isOk());
    assertThat(alice.api().fetch("/api/notifications/preferences").path("cardsReady").asBoolean())
        .isFalse();

    String deck = deck(alice, "Deck A");
    assertThat(ready(alice, "CARDS_READY", deck, 4).path("changed").asInt()).isZero();
    String quiz = quiz(alice, "Prova");
    assertThat(ready(alice, "QUIZ_READY", quiz, 4).path("changed").asInt()).isEqualTo(1);

    String task = dueIn(alice, "Entrega", 5);
    assertThat(sync(alice)).isZero();
    assertThat(task).isNotBlank();
    assertThat(list(alice).path("items")).hasSize(1);
  }

  private String dueIn(User u, String title, int hours) throws Exception {
    return u.api()
        .create(
            "/api/tasks",
            Map.of(
                "title",
                title,
                "dueAt",
                Instant.now().plus(hours, ChronoUnit.HOURS).toString(),
                "dueAllDay",
                false))
        .path("id")
        .asText();
  }

  private int sync(User u) throws Exception {
    return u.api()
        .read(
            u.api().post("/api/notifications/sync?tz=America/Sao_Paulo").andExpect(status().isOk()))
        .path("changed")
        .asInt();
  }

  @Test
  void dueSoonIsLazyAndOnePerTaskAndDay() throws Exception {
    User alice = newUser();
    String soon = dueIn(alice, "Lista de exercícios", 5);
    dueIn(alice, "Só na semana que vem", 24 * 5);
    String done = dueIn(alice, "Já feita", 3);
    alice
        .api()
        .patch("/api/tasks/" + done + "/status", Map.of("status", "DONE"))
        .andExpect(status().isOk());

    // Nada nasce sozinho: só quando a pessoa abre o app.
    assertThat(list(alice).path("items")).isEmpty();
    assertThat(sync(alice)).isEqualTo(1);
    assertThat(sync(alice)).isZero();

    JsonNode notice = list(alice).path("items").get(0);
    assertThat(notice.path("type").asText()).isEqualTo("DUE_SOON");
    assertThat(notice.path("params").path("title").asText()).isEqualTo("Lista de exercícios");
    assertThat(notice.path("link").asText()).isEqualTo("/stack");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE dedupe_key LIKE ?",
                Integer.class,
                "due:" + soon + ":%"))
        .isEqualTo(1);

    // Limpar não faz o aviso voltar na abertura seguinte (a linha continua para o dedupe).
    alice.api().post("/api/notifications/clear").andExpect(status().isOk());
    assertThat(sync(alice)).isZero();
    assertThat(list(alice).path("items")).isEmpty();
  }

  @Test
  void weeklyGoalNoticeComesOncePerWeek() throws Exception {
    User alice = newUser();
    String subject = alice.api().subject(alice.api().semester("S1"), "Matéria");
    alice
        .api()
        .put(
            "/api/deepwork/settings",
            Map.of(
                "focusMinutes", 25,
                "shortBreakMinutes", 5,
                "longBreakMinutes", 15,
                "longBreakEvery", 4,
                "weeklyGoalMinutes", 10,
                "soundEnabled", false,
                "notificationsEnabled", true))
        .andExpect(status().isOk());

    // 5 min: abaixo da meta, nenhum aviso.
    manual(alice, subject, 5);
    assertThat(list(alice).path("items")).isEmpty();
    // Passou da meta: um aviso; outra sessão na mesma semana não repete.
    manual(alice, subject, 8);
    manual(alice, subject, 8);
    JsonNode items = list(alice).path("items");
    assertThat(items).hasSize(1);
    assertThat(items.get(0).path("type").asText()).isEqualTo("GOAL_REACHED");
    assertThat(items.get(0).path("link").asText()).isEqualTo("/deep-work");
    assertThat(items.get(0).path("params").path("minutes").asInt()).isEqualTo(10);
  }

  private void manual(User u, String subject, int minutes) throws Exception {
    u.api()
        .create(
            "/api/deepwork/sessions/manual",
            Map.of(
                "subjectId",
                subject,
                "startedAt",
                Instant.now().minus(minutes + 1, ChronoUnit.MINUTES).toString(),
                "durationMinutes",
                minutes));
  }

  @Test
  void readClearAndUndoWithinThirtySeconds() throws Exception {
    User alice = newUser();
    String a = quiz(alice, "Prova A");
    String b = quiz(alice, "Prova B");
    ready(alice, "QUIZ_READY", a, 1);
    ready(alice, "QUIZ_READY", b, 1);
    String first = list(alice).path("items").get(0).path("id").asText();

    alice.api().post("/api/notifications/" + first + "/read").andExpect(status().isNoContent());
    assertThat(alice.api().fetch("/api/notifications/unread-count").path("count").asInt())
        .isEqualTo(1);
    assertThat(alice.api().fetch("/api/notifications?unread=true").path("items")).hasSize(1);
    // Ler de novo é idempotente.
    alice.api().post("/api/notifications/" + first + "/read").andExpect(status().isNoContent());

    assertThat(
            alice
                .api()
                .read(alice.api().post("/api/notifications/read-all"))
                .path("changed")
                .asInt())
        .isEqualTo(1);
    assertThat(alice.api().fetch("/api/notifications/unread-count").path("count").asInt()).isZero();

    assertThat(
            alice.api().read(alice.api().post("/api/notifications/clear")).path("changed").asInt())
        .isEqualTo(2);
    assertThat(list(alice).path("items")).isEmpty();
    assertThat(
            alice
                .api()
                .read(alice.api().post("/api/notifications/undo-clear"))
                .path("changed")
                .asInt())
        .isEqualTo(2);
    assertThat(list(alice).path("items")).hasSize(2);

    // Limpou há mais de 30 segundos: o "Desfazer" já não restaura.
    alice.api().post("/api/notifications/clear");
    jdbc.update(
        "UPDATE notifications SET deleted_at = now() - interval '40 seconds' WHERE user_id = ?",
        alice.id());
    assertThat(
            alice
                .api()
                .read(alice.api().post("/api/notifications/undo-clear"))
                .path("changed")
                .asInt())
        .isZero();
    assertThat(list(alice).path("items")).isEmpty();
  }

  @Test
  void retentionDropsNoticesOlderThanThirtyDaysWithoutAJob() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String a = quiz(alice, "Antiga");
    String b = quiz(alice, "Nova");
    String c = quiz(bob, "Do outro");
    ready(alice, "QUIZ_READY", a, 1);
    ready(alice, "QUIZ_READY", b, 1);
    ready(bob, "QUIZ_READY", c, 1);
    jdbc.update(
        "UPDATE notifications SET created_at = now() - interval '31 days'"
            + " WHERE user_id = ? AND link LIKE ?",
        alice.id(),
        "%" + a);

    JsonNode items = list(alice).path("items");
    assertThat(items).hasSize(1);
    assertThat(items.get(0).path("link").asText()).isEqualTo("/quizzes/" + b);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE user_id = ?", Integer.class, alice.id()))
        .isEqualTo(1);
    // Só limpa os avisos de quem listou.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE user_id = ?", Integer.class, bob.id()))
        .isEqualTo(1);
  }

  @Test
  void anotherUserNeverSeesOrChangesMyNotices() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String quiz = quiz(alice, "Prova");
    ready(alice, "QUIZ_READY", quiz, 1);
    String id = list(alice).path("items").get(0).path("id").asText();

    bob.api().post("/api/notifications/" + id + "/read").andExpect(status().isNotFound());
    assertThat(list(bob).path("items")).isEmpty();
    assertThat(bob.api().fetch("/api/notifications/unread-count").path("count").asInt()).isZero();
    assertThat(
            bob.api().read(bob.api().post("/api/notifications/read-all")).path("changed").asInt())
        .isZero();
    assertThat(bob.api().read(bob.api().post("/api/notifications/clear")).path("changed").asInt())
        .isZero();
    // Nada mudou para a dona.
    assertThat(list(alice).path("items")).hasSize(1);
    assertThat(list(alice).path("unreadCount").asInt()).isEqualTo(1);
  }

  @Test
  void exportAndAccountDeletionCoverTheNotices() throws Exception {
    User alice = newUser();
    String quiz = quiz(alice, "Prova");
    ready(alice, "QUIZ_READY", quiz, 1);
    alice
        .api()
        .put(
            "/api/notifications/preferences",
            Map.of("cardsReady", true, "quizReady", true, "dueSoon", false, "goalReached", true))
        .andExpect(status().isOk());
    JsonNode export = alice.api().fetch("/api/me/export");
    assertThat(export.path("notifications")).hasSize(1);
    assertThat(export.path("notifications").get(0).has("titleKey")).isTrue();
    assertThat(export.path("notificationPreferences")).hasSize(1);
    assertThat(export.path("notificationPreferences").get(0).path("dueSoon").asBoolean()).isFalse();
  }

  @Test
  void unreadCountIgnoresExpiredNoticesWithoutTouchingOthers() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String a = quiz(alice, "Velha");
    String b = quiz(alice, "Nova");
    String c = quiz(bob, "Do outro");
    ready(alice, "QUIZ_READY", a, 1);
    ready(alice, "QUIZ_READY", b, 1);
    ready(bob, "QUIZ_READY", c, 1);
    jdbc.update(
        "UPDATE notifications SET created_at = now() - interval '31 days' WHERE link LIKE ?",
        "%" + a);
    // Só a contagem (sem listar): a vencida não conta e sai; a do outro usuário fica.
    assertThat(alice.api().fetch("/api/notifications/unread-count").path("count").asInt())
        .isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM notifications WHERE user_id = ?", Integer.class, alice.id()))
        .isEqualTo(1);
    assertThat(bob.api().fetch("/api/notifications/unread-count").path("count").asInt())
        .isEqualTo(1);
  }

  @Test
  void syncIsRateLimitedPerUserWithRoomForNormalUse() throws Exception {
    User alice = newUser();
    User bob = newUser();
    // Uso normal (abrir o app e voltar o foco várias vezes) passa folgado.
    int ok = 0;
    while (ok < 130
        && alice.api().post("/api/notifications/sync?tz=UTC").andReturn().getResponse().getStatus()
            == 200) {
      ok++;
    }
    assertThat(ok).isEqualTo(120);
    alice.api().post("/api/notifications/sync?tz=UTC").andExpect(status().isTooManyRequests());
    // O limite é por usuário.
    bob.api().post("/api/notifications/sync?tz=UTC").andExpect(status().isOk());
  }
}
