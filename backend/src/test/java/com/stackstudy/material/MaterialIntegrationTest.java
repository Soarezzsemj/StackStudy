package com.stackstudy.material;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.provider.FakeProvider;
import com.stackstudy.plan.Plan;
import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.web.servlet.ResultActions;

/**
 * IA no material ponta a ponta com o {@link FakeProvider}: duas etapas = 1 geração, ticket de uso
 * único preso ao arquivo, devolução quando a etapa B falha, limites do plano antes de ler, tipo e
 * proteções, cartas pelo serviço de flashcards, isolamento e logs sem o material.
 */
@ExtendWith(OutputCaptureExtension.class)
class MaterialIntegrationTest extends MaterialTestBase {

  static final String SECRET = "SEGREDO-DO-MATERIAL-42";
  static final byte[] PDF =
      MaterialFixtures.pdf(List.of("Page one " + SECRET, "Page two", "Page three"));

  private JsonNode analyze(User user, byte[] file) throws Exception {
    return body(
        upload(user, "/api/ai/material/analyze?tz=UTC", "aula.pdf", file)
            .andExpect(status().isOk()));
  }

  private ResultActions generate(
      User user, byte[] file, String ticket, int cards, int questions, String... topics)
      throws Exception {
    StringBuilder path =
        new StringBuilder("/api/ai/material/generate?tz=UTC&ticket=")
            .append(ticket)
            .append("&flashcards=")
            .append(cards)
            .append("&questions=")
            .append(questions)
            .append("&difficulty=BASIC");
    for (String t : topics) {
      path.append("&topics=").append(t);
    }
    return upload(user, path.toString(), "aula.pdf", file);
  }

  @Test
  void twoStepsCostOneGenerationAndKeepTheSource(CapturedOutput output) throws Exception {
    User alice = newUser();
    JsonNode analyzed = analyze(alice, PDF);
    assertThat(analyzed.path("kind").asText()).isEqualTo("PDF");
    assertThat(analyzed.path("sourceKind").asText()).isEqualTo("PAGE");
    assertThat(analyzed.path("pageCount").asInt()).isEqualTo(3);
    assertThat(analyzed.path("fileName").asText()).isEqualTo("aula.pdf");
    assertThat(json.convertValue(analyzed.path("topics"), List.class))
        .isEqualTo(FakeProvider.TOPICS);
    assertThat(analyzed.path("usage").path("used").asInt()).isEqualTo(1);
    assertThat(unitsUsed(alice.id())).isEqualTo(1);
    // O material chegou ao provedor com o marcador de página.
    assertThat(fake.lastRequest().input()).contains("[PAGE 1]").contains(SECRET);

    JsonNode generated =
        body(
            generate(
                    alice,
                    PDF,
                    analyzed.path("ticket").asText(),
                    4,
                    3,
                    FakeProvider.TOPICS.get(0),
                    FakeProvider.TOPICS.get(1))
                .andExpect(status().isOk()));
    assertThat(generated.path("flashcards")).hasSize(4);
    assertThat(generated.path("questions")).hasSize(3);
    assertThat(generated.path("discardedFlashcards").asInt()).isZero();
    for (JsonNode q : generated.path("questions")) {
      assertThat(q.path("options")).hasSize(4);
      assertThat(q.path("source").asInt()).isBetween(1, 3);
      assertThat(q.path("difficulty").asText()).isEqualTo("BASIC");
      assertThat(q.path("topic").asText()).isIn(FakeProvider.TOPICS.subList(0, 2));
    }
    // A etapa B não cobra de novo.
    assertThat(generated.path("usage").path("used").asInt()).isEqualTo(1);
    assertThat(unitsUsed(alice.id())).isEqualTo(1);
    assertThat(fake.calls()).isEqualTo(2);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_usage WHERE user_id = ? AND status = 'SUCCEEDED'",
                Integer.class,
                alice.id()))
        .isEqualTo(1);

    // Nada do material em log; nada guardado além de hash e números.
    assertThat(output.getAll()).doesNotContain(SECRET).doesNotContain("Page one");
    assertThat(
            jdbc.queryForList("SELECT * FROM ai_material_tickets WHERE user_id = ?", alice.id())
                .toString())
        .doesNotContain(SECRET);
  }

  @Test
  void ticketIsSingleUseBoundToTheFileAndToTheUser() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String ticket = analyze(alice, PDF).path("ticket").asText();
    String topic = FakeProvider.TOPICS.get(0);

    // Outro arquivo com o mesmo ticket: recusado (o ticket continua valendo).
    byte[] other = MaterialFixtures.pdf(List.of("Different"));
    generate(alice, other, ticket, 2, 0, topic)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("MATERIAL_TICKET_INVALID"));
    // Ticket de outra pessoa: recusado igual.
    generate(bob, PDF, ticket, 2, 0, topic)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("MATERIAL_TICKET_INVALID"));

    generate(alice, PDF, ticket, 2, 0, topic).andExpect(status().isOk());
    // Segunda vez: já usado.
    generate(alice, PDF, ticket, 2, 0, topic)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("MATERIAL_TICKET_INVALID"));
    assertThat(unitsUsed(alice.id())).isEqualTo(1);
    assertThat(unitsUsed(bob.id())).isZero();

    // "Novo questionário" = nova leitura: consome 1.
    analyze(alice, PDF);
    assertThat(unitsUsed(alice.id())).isEqualTo(2);
  }

  @Test
  void failingSecondStepRefundsTheGeneration() throws Exception {
    User alice = newUser();
    String ticket = analyze(alice, PDF).path("ticket").asText();
    assertThat(unitsUsed(alice.id())).isEqualTo(1);

    fake.thenReply("isto nao e json").thenReply("{\"flashcards\": 3}");
    generate(alice, PDF, ticket, 2, 2, FakeProvider.TOPICS.get(0))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_INVALID_OUTPUT"));
    assertThat(unitsUsed(alice.id())).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM ai_usage WHERE user_id = ?", String.class, alice.id()))
        .isEqualTo("REFUNDED");
  }

  @Test
  void tooFewValidItemsIsAFriendlyErrorWithoutCharge() throws Exception {
    User alice = newUser();
    String ticket = analyze(alice, PDF).path("ticket").asText();
    String topic = FakeProvider.TOPICS.get(0);
    // 1 válida de 10 pedidas (as outras com tópico que não foi escolhido), duas vezes.
    String reply =
        "{\"flashcards\": [{\"front\": \"A?\", \"back\": \"B.\", \"topic\": \""
            + topic
            + "\", \"source\": 1}"
            + ", {\"front\": \"C?\", \"back\": \"D.\", \"topic\": \"Outro\", \"source\": 1}],"
            + " \"questions\": []}";
    fake.thenReply(reply).thenReply(reply);
    generate(alice, PDF, ticket, 10, 0, topic)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_TOO_FEW_ITEMS"));
    assertThat(unitsUsed(alice.id())).isZero();
  }

  @Test
  void planLimitsAreCheckedBeforeCallingTheAi() throws Exception {
    User alice = newUser();
    // Acima de 100 KB (limite FREE nos testes): recusado pelo tamanho antes de qualquer leitura.
    byte[] big = new byte[150 * 1024];
    System.arraycopy("%PDF-1.7".getBytes(), 0, big, 0, 8);
    upload(alice, "/api/ai/material/analyze", "grande.pdf", big)
        .andExpect(status().isPayloadTooLarge())
        .andExpect(jsonPath("$.code").value("MATERIAL_TOO_LARGE"));

    byte[] sixPages =
        MaterialFixtures.pdf(IntStream.rangeClosed(1, 6).mapToObj(i -> "Page " + i).toList());
    upload(alice, "/api/ai/material/analyze", "seis.pdf", sixPages)
        .andExpect(status().isPayloadTooLarge())
        .andExpect(jsonPath("$.code").value("MATERIAL_TOO_MANY_PAGES"))
        .andExpect(jsonPath("$.details[0].message").value("max 5 pages"));
    assertThat(fake.calls()).isZero();
    assertThat(unitsUsed(alice.id())).isZero();

    // O plano Estudante aceita os dois.
    when(plans.planOf(any())).thenReturn(Plan.STUDENT);
    assertThat(analyze(alice, sixPages).path("pageCount").asInt()).isEqualTo(6);
    JsonNode config = alice.api().fetch("/api/ai/material/config");
    assertThat(config.path("maxPages").asInt()).isEqualTo(50);
    assertThat(config.path("retention").asText()).isEqualTo("none");
    assertThat(config.path("cost").asInt()).isEqualTo(1);
  }

  @Test
  void fakeTypeProtectedFilesAndZipBombsAreRefusedWithoutCharge() throws Exception {
    User alice = newUser();
    upload(alice, "/api/ai/material/analyze", "falso.pdf", "texto qualquer".getBytes())
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("MATERIAL_UNSUPPORTED_TYPE"));
    upload(alice, "/api/ai/material/analyze", "senha.pdf", MaterialFixtures.encryptedPdf())
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MATERIAL_ENCRYPTED"));
    upload(alice, "/api/ai/material/analyze", "senha.docx", MaterialFixtures.encryptedDocx())
        .andExpect(jsonPath("$.code").value("MATERIAL_ENCRYPTED"));
    byte[] bomb = MaterialFixtures.zipBomb(30L * 1024 * 1024);
    upload(alice, "/api/ai/material/analyze", "bomba.pptx", bomb)
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MATERIAL_UNREADABLE"));
    upload(alice, "/api/ai/material/analyze", "macro.pptx", MaterialFixtures.pptxWithMacro())
        .andExpect(jsonPath("$.code").value("MATERIAL_UNSUPPORTED_TYPE"));
    assertThat(fake.calls()).isZero();
    assertThat(unitsUsed(alice.id())).isZero();
  }

  @Test
  void slidesAndDocumentsWork() throws Exception {
    User alice = newUser();
    JsonNode slides =
        body(
            upload(
                    alice,
                    "/api/ai/material/analyze",
                    "slides.pptx",
                    MaterialFixtures.pptx(List.of("Intro", "Main idea")))
                .andExpect(status().isOk()));
    assertThat(slides.path("kind").asText()).isEqualTo("PPTX");
    assertThat(slides.path("sourceKind").asText()).isEqualTo("SLIDE");
    assertThat(fake.lastRequest().input()).contains("[SLIDE 2]\nMain idea");

    JsonNode doc =
        body(
            upload(
                    alice,
                    "/api/ai/material/analyze",
                    "texto.docx",
                    MaterialFixtures.docx(List.of("One", "Two")))
                .andExpect(status().isOk()));
    assertThat(doc.path("kind").asText()).isEqualTo("DOCX");
    assertThat(doc.path("pageCount").asInt()).isEqualTo(2);
  }

  @Test
  void consentAndQuotaAreCheckedBeforeReadingTheFile() throws Exception {
    User alice = newUser();
    alice.api().delete("/api/ai/consent").andExpect(status().isNoContent());
    upload(alice, "/api/ai/material/analyze", "aula.pdf", PDF)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AI_CONSENT_REQUIRED"));

    User bob = newUser();
    LocalDate period = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
    jdbc.update(
        "INSERT INTO ai_usage_monthly (user_id, period_start, units_used) VALUES (?, ?, 5)",
        bob.id(),
        Date.valueOf(period));
    upload(bob, "/api/ai/material/analyze?tz=UTC", "aula.pdf", PDF)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_QUOTA_EXCEEDED"));
    assertThat(fake.calls()).isZero();
  }

  @Test
  void reviewedCardsGoToTheDeckThroughTheFlashcardsService() throws Exception {
    User alice = newUser();
    User bob = newUser();
    String deckId =
        alice.api().create("/api/flashcards/decks", Map.of("name", "Biologia")).path("id").asText();
    Map<String, Object> request =
        Map.of(
            "deckId",
            deckId,
            "cards",
            List.of(
                Map.of("front", "O que é?", "back", "É isso.", "topic", "Fotossíntese"),
                Map.of("front", "Por quê?", "back", "Porque sim.", "topic", "Revisão geral")));
    JsonNode created = alice.api().create("/api/ai/material/cards", request);
    assertThat(created.path("created").asInt()).isEqualTo(2);
    JsonNode cards = alice.api().fetch("/api/flashcards/cards?deckId={id}", deckId);
    assertThat(cards.path("items")).hasSize(2);
    // O tópico vira a tag da carta.
    assertThat(cards.path("items").findValues("tags").toString())
        .contains("fotossintese")
        .contains("revisao-geral");

    // Deck de outra pessoa: 404 (e nada é criado).
    bob.api().post("/api/ai/material/cards", request).andExpect(status().isNotFound());
    assertThat(alice.api().fetch("/api/flashcards/cards?deckId={id}", deckId).path("items"))
        .hasSize(2);
    // Cartas não gastam IA.
    assertThat(unitsUsed(alice.id())).isZero();
  }

  @Test
  void invalidParametersAreRefusedBeforeUsingTheTicket() throws Exception {
    User alice = newUser();
    String ticket = analyze(alice, PDF).path("ticket").asText();
    generate(alice, PDF, ticket, 0, 0, FakeProvider.TOPICS.get(0))
        .andExpect(status().isBadRequest());
    generate(alice, PDF, ticket, 31, 0, FakeProvider.TOPICS.get(0))
        .andExpect(status().isBadRequest());
    upload(alice, "/api/ai/material/generate?flashcards=2&topics=x", "aula.pdf", PDF)
        .andExpect(status().isBadRequest());
    generate(alice, PDF, UUID.randomUUID().toString(), 2, 0, "x").andExpect(status().isConflict());
    // O ticket certo continua valendo.
    generate(alice, PDF, ticket, 2, 0, FakeProvider.TOPICS.get(0)).andExpect(status().isOk());
  }
}
