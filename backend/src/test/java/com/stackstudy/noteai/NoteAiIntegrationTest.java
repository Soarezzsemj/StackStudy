package com.stackstudy.noteai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.provider.AiProviderException.Reason;
import com.stackstudy.material.MaterialTestBase;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * IA nos cadernos (Fase 20) com o FakeProvider: cada ação usa 1 unidade; o resumo nunca altera a
 * nota; limite do plano (trecho); versão velha; nota de outro usuário; sem consentimento; falha
 * devolvida; itens salvos pelo banco de questões da Fase 19 com a seção como fonte; nada em log.
 */
@ExtendWith(OutputCaptureExtension.class)
class NoteAiIntegrationTest extends MaterialTestBase {

  private static final String BODY =
      "Introdução sobre o tema da aula.\n\n"
          + "## Fotossíntese\nAs plantas produzem glicose com luz.\n\n"
          + "## Respiração celular\nA glicose vira energia (ATP) na mitocôndria.\n";

  private User alice;
  private String noteId;

  @BeforeEach
  void setUp() throws Exception {
    alice = newUser();
    noteId = note(alice, "Biologia celular", BODY);
  }

  private String note(User user, String title, String body) throws Exception {
    return user.api()
        .create("/api/notes", Map.of("title", title, "bodyMd", body))
        .path("id")
        .asText();
  }

  private static Map<String, Object> req(long version) {
    Map<String, Object> r = new LinkedHashMap<>();
    r.put("version", version);
    return r;
  }

  private JsonNode noteNow(User user, String id) throws Exception {
    return user.api().fetch("/api/notes/" + id);
  }

  @Test
  void eachActionUsesOneUnitAndTheSummaryNeverChangesTheNote(CapturedOutput output)
      throws Exception {
    int mark = output.getAll().length();
    JsonNode before = noteNow(alice, noteId);
    long version = before.path("version").asLong();

    JsonNode summary =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post("/api/ai/notes/" + noteId + "/summary?tz=UTC", req(version))
                    .andExpect(status().isOk()));
    assertThat(unitsUsed(alice.id())).isEqualTo(1);
    assertThat(summary.path("points").size()).isEqualTo(2);
    assertThat(summary.path("points").get(0).path("sources").get(0).asInt()).isEqualTo(1);
    // Fonte: as seções da nota (a primeira leva o título da nota).
    assertThat(summary.path("sections").size()).isEqualTo(3);
    assertThat(summary.path("sections").get(0).path("heading").asText())
        .isEqualTo("Biologia celular");
    assertThat(summary.path("sections").get(1).path("heading").asText()).isEqualTo("Fotossíntese");
    assertThat(summary.path("fromSelection").asBoolean()).isFalse();
    assertThat(summary.path("usage").path("used").asInt()).isEqualTo(1);

    // A nota continua igual: mesma versão, mesmo texto (a IA só propõe).
    JsonNode after = noteNow(alice, noteId);
    assertThat(after.path("version").asLong()).isEqualTo(version);
    assertThat(after.path("bodyMd").asText()).isEqualTo(BODY);
    assertThat(after.path("updatedAt").asText()).isEqualTo(before.path("updatedAt").asText());

    Map<String, Object> cards = req(version);
    cards.put("count", 4);
    JsonNode flash =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post("/api/ai/notes/" + noteId + "/flashcards?tz=UTC", cards)
                    .andExpect(status().isOk()));
    assertThat(unitsUsed(alice.id())).isEqualTo(2);
    assertThat(flash.path("flashcards").size()).isEqualTo(4);
    assertThat(flash.path("questions").size()).isZero();
    assertThat(flash.path("sourceKind").asText()).isEqualTo("SECTION");
    assertThat(flash.path("fileName").asText()).isEqualTo("Biologia celular");
    // Tópicos = títulos das seções.
    assertThat(flash.path("topics").toString()).contains("Fotossíntese", "Respiração celular");

    Map<String, Object> quiz = req(version);
    quiz.put("count", 3);
    JsonNode questions =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post("/api/ai/notes/" + noteId + "/quiz?tz=UTC", quiz)
                    .andExpect(status().isOk()));
    assertThat(unitsUsed(alice.id())).isEqualTo(3);
    assertThat(questions.path("questions").size()).isEqualTo(3);
    assertThat(questions.path("usage").path("remaining").asInt()).isEqualTo(2);

    // O tipo de cada cobrança é o da ação.
    assertThat(
            jdbc.queryForList(
                "SELECT kind FROM ai_usage WHERE user_id = ? AND status = 'SUCCEEDED'"
                    + " ORDER BY created_at",
                String.class,
                alice.id()))
        .containsExactly("NOTE_SUMMARY", "FLASHCARDS", "QUIZ");
    assertThat(noteNow(alice, noteId).path("version").asLong()).isEqualTo(version);

    // As questões da nota entram no banco da Fase 19 com a seção como fonte.
    JsonNode q = questions.path("questions").get(0);
    Map<String, Object> input = new LinkedHashMap<>();
    input.put("statement", q.path("statement").asText());
    input.put("options", json.convertValue(q.path("options"), List.class));
    input.put("correctIndex", q.path("correctIndex").asInt());
    input.put("explanation", q.path("explanation").asText());
    input.put("topic", q.path("topic").asText());
    input.put("sourceKind", "SECTION");
    input.put("sourceNumber", q.path("source").asInt());
    input.put("difficulty", q.path("difficulty").asText());
    JsonNode saved =
        alice
            .api()
            .create(
                "/api/ai/quiz/questions",
                Map.of("materialName", "Biologia celular", "questions", List.of(input)));
    assertThat(saved.get(0).path("source").path("kind").asText()).isEqualTo("SECTION");

    // Nada do texto da nota vai para o log.
    assertThat(output.getAll().substring(mark)).doesNotContain("glicose", "mitocôndria");
  }

  @Test
  void aNoteLongerThanThePlanLimitAsksForASelection() throws Exception {
    String big = "## Parte\n" + "Texto longo da nota. ".repeat(150);
    String id = note(alice, "Nota grande", big);
    long version = noteNow(alice, id).path("version").asLong();

    alice
        .api()
        .post("/api/ai/notes/" + id + "/summary", req(version))
        .andExpect(status().isPayloadTooLarge())
        .andExpect(jsonPath("$.code").value("AI_NOTE_TOO_LONG"));
    assertThat(unitsUsed(alice.id())).isZero();
    assertThat(fake.calls()).isZero();

    // Um trecho menor que o limite passa (e usa só o trecho).
    Map<String, Object> part = req(version);
    part.put("selectionStart", 0);
    part.put("selectionEnd", 500);
    JsonNode summary =
        alice
            .api()
            .read(
                alice
                    .api()
                    .post("/api/ai/notes/" + id + "/summary", part)
                    .andExpect(status().isOk()));
    assertThat(summary.path("fromSelection").asBoolean()).isTrue();
    assertThat(fake.lastRequest().input().length()).isLessThan(800);
    assertThat(unitsUsed(alice.id())).isEqualTo(1);

    // Seleção inválida = 400, sem cobrar.
    Map<String, Object> bad = req(version);
    bad.put("selectionStart", 10);
    bad.put("selectionEnd", 5);
    alice.api().post("/api/ai/notes/" + id + "/summary", bad).andExpect(status().isBadRequest());
    assertThat(unitsUsed(alice.id())).isEqualTo(1);

    assertThat(alice.api().fetch("/api/ai/notes/config").path("maxChars").asInt()).isEqualTo(2000);
  }

  @Test
  void staleVersionOtherUsersNoteAndFailuresAreNotCharged() throws Exception {
    long version = noteNow(alice, noteId).path("version").asLong();
    alice
        .api()
        .post("/api/ai/notes/" + noteId + "/summary", req(version + 5))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("NOTE_VERSION_CONFLICT"));

    User bob = newUser();
    bob.api()
        .post("/api/ai/notes/" + noteId + "/summary", req(version))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/notes/" + noteId + "/flashcards", req(version))
        .andExpect(status().isNotFound());
    bob.api()
        .post("/api/ai/notes/" + noteId + "/quiz", req(version))
        .andExpect(status().isNotFound());

    // Provedor fora do esquema duas vezes: nada cobrado.
    fake.thenReply("{\"nada\":1}").thenReply("não é json");
    alice
        .api()
        .post("/api/ai/notes/" + noteId + "/summary", req(version))
        .andExpect(status().isBadGateway());
    fake.thenFail(Reason.BUSY);
    alice
        .api()
        .post("/api/ai/notes/" + noteId + "/quiz", req(version))
        .andExpect(status().isServiceUnavailable());
    assertThat(unitsUsed(alice.id())).isZero();
    assertThat(unitsUsed(bob.id())).isZero();
  }

  @Test
  void withoutConsentNothingIsSentNorCharged() throws Exception {
    alice.api().delete("/api/ai/consent").andExpect(status().isNoContent());
    long version = noteNow(alice, noteId).path("version").asLong();
    alice
        .api()
        .post("/api/ai/notes/" + noteId + "/summary", req(version))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AI_CONSENT_REQUIRED"));
    assertThat(fake.calls()).isZero();
    assertThat(unitsUsed(alice.id())).isZero();
  }
}
