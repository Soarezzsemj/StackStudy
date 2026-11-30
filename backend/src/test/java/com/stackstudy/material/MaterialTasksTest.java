package com.stackstudy.material;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.material.MaterialGenerationTask.Generation;
import com.stackstudy.material.dto.MaterialDtos.QuestionDraft;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Regras puras: tópicos, tags, nome do arquivo e a validação item a item da etapa B. */
class MaterialTasksTest {

  final ObjectMapper json = new ObjectMapper();

  @Test
  void topicsAreNormalizedAndDeduplicated() {
    List<String> topics =
        MaterialText.normalizeTopics(
            List.of(
                "1. Revolução Francesa.",
                "revolucao  francesa",
                "- Fotossíntese",
                "   ",
                "<b>Contratos</b>",
                "a) Ética profissional:"));
    assertThat(topics)
        .containsExactly(
            "Revolução Francesa", "Fotossíntese", "bContratos/b", "Ética profissional");
    assertThat(MaterialText.normalizeTopic("x".repeat(100))).hasSize(MaterialText.MAX_TOPIC);
    assertThat(
            MaterialText.normalizeTopics(
                List.of("a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n")))
        .hasSize(MaterialText.MAX_TOPICS);
  }

  @Test
  void tagsAndFileNamesAreSafe() {
    assertThat(MaterialText.tagOf("Revolução Francesa")).isEqualTo("revolucao-francesa");
    assertThat(MaterialText.tagOf("  !!! ")).isEmpty();
    assertThat(MaterialText.tagOf("palavra ".repeat(20))).hasSizeLessThanOrEqualTo(40);
    assertThat(MaterialText.fileName("..%2F..%2Fetc%2FAula%2001.pdf")).isEqualTo("Aula 01.pdf");
    assertThat(MaterialText.fileName("C:\\Users\\x\\slides<script>.pptx"))
        .isEqualTo("slidesscript.pptx");
    assertThat(MaterialText.fileName(null)).isEmpty();
  }

  private MaterialGenerationTask task(int cards, int questions) {
    return new MaterialGenerationTask(
        MaterialKind.PDF,
        5,
        List.of("Fotossíntese", "Respiração"),
        cards,
        questions,
        Difficulty.MEDIUM);
  }

  private Generation read(MaterialGenerationTask task, String body) throws Exception {
    JsonNode node = json.readTree(body);
    assertThat(task.schema().validate(node)).isEmpty();
    return task.read(node);
  }

  @Test
  void invalidItemsAreDiscardedAndCounted() throws Exception {
    String body =
        """
        {"flashcards": [
          {"front": "O que é?", "back": "É isso.", "topic": "fotossintese", "source": 2},
          {"front": "Fora", "back": "Tópico não escolhido", "topic": "Genética", "source": 1},
          {"front": "Sem fonte", "back": "x", "topic": "Respiração"},
          {"front": "Fonte fora", "back": "x", "topic": "Respiração", "source": 9},
          {"front": "o que é?", "back": "Repetida", "topic": "Respiração", "source": 1}
        ],
        "questions": [
          {"statement": "Qual?", "options": ["A", "B", "C", "D"], "correctIndex": 2,
           "explanation": "Porque C.", "topic": "Respiração", "source": 3, "difficulty": "hard"},
          {"statement": "Repetidas", "options": ["A", "a", "C", "D"], "correctIndex": 0,
           "explanation": "x", "topic": "Respiração", "source": 1, "difficulty": "BASIC"},
          {"statement": "Três", "options": ["A", "B", "C"], "correctIndex": 0,
           "explanation": "x", "topic": "Respiração", "source": 1, "difficulty": "BASIC"},
          {"statement": "Índice", "options": ["A", "B", "C", "D"], "correctIndex": 4,
           "explanation": "x", "topic": "Respiração", "source": 1, "difficulty": "BASIC"},
          {"statement": "Nível estranho", "options": ["A", "B", "C", "D"], "correctIndex": 1,
           "explanation": "x", "topic": "Fotossíntese", "source": 1, "difficulty": "???"}
        ]}
        """;
    Generation g = read(task(5, 5), body);
    assertThat(g.cards()).hasSize(1);
    // O tópico volta exatamente como foi escolhido (não como a IA escreveu).
    assertThat(g.cards().get(0).topic()).isEqualTo("Fotossíntese");
    assertThat(g.cards().get(0).source()).isEqualTo(2);
    assertThat(g.discardedCards()).isEqualTo(4);

    assertThat(g.questions()).hasSize(2);
    QuestionDraft first = g.questions().get(0);
    assertThat(first.correctIndex()).isEqualTo(2);
    assertThat(first.difficulty()).isEqualTo(Difficulty.HARD);
    // Dificuldade desconhecida = a pedida.
    assertThat(g.questions().get(1).difficulty()).isEqualTo(Difficulty.MEDIUM);
    assertThat(g.discardedQuestions()).isEqualTo(3);
  }

  @Test
  void tooFewValidItemsIsNotAcceptable() throws Exception {
    MaterialGenerationTask task = task(10, 0);
    String oneCard =
        """
        {"flashcards": [{"front": "A?", "back": "B.", "topic": "Respiração", "source": 1}],
         "questions": []}
        """;
    assertThat(task.acceptable(read(task, oneCard))).isFalse();
    // 3 de 10 (30%) já basta.
    StringBuilder three = new StringBuilder("{\"flashcards\": [");
    for (int i = 0; i < 3; i++) {
      three
          .append(i == 0 ? "" : ",")
          .append("{\"front\": \"P")
          .append(i)
          .append("?\", \"back\": \"R.\", \"topic\": \"Respiração\", \"source\": 1}");
    }
    three.append("], \"questions\": []}");
    assertThat(task.acceptable(read(task, three.toString()))).isTrue();
    // Tipo não pedido nunca reprova.
    assertThat(MaterialGenerationTask.enough(0, 0)).isTrue();
    assertThat(MaterialGenerationTask.enough(0, 1)).isFalse();
  }

  @Test
  void extraItemsAreIgnoredAndWholeResponseShapeStillChecked() throws Exception {
    MaterialGenerationTask task = task(1, 0);
    String body =
        """
        {"flashcards": [
          {"front": "A?", "back": "B.", "topic": "Respiração", "source": 1},
          {"front": "C?", "back": "D.", "topic": "Respiração", "source": 1}
        ], "questions": []}
        """;
    assertThat(read(task, body).cards()).hasSize(1);
    // Sem as listas: a resposta inteira é inválida (nova tentativa).
    assertThat(task.schema().validate(json.readTree("{\"flashcards\": []}"))).isNotEmpty();
  }

  @Test
  void instructionsCarryTheParametersAndNeverTheMaterial() {
    String instructions = task(3, 2).instructions();
    assertThat(instructions)
        .contains("\"topics\":[\"Fotossíntese\",\"Respiração\"]")
        .contains("\"flashcards\":3")
        .contains("\"questions\":2")
        .contains("[PAGE n]");
  }
}
