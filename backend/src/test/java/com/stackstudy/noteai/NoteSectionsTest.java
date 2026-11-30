package com.stackstudy.noteai;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.noteai.NoteSections.Section;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Seções da nota (fonte dos itens) e leitura do resumo proposto. */
class NoteSectionsTest {

  @Test
  void splitsByHeadingsOutsideCodeAndKeepsThePreambleUnderTheTitle() {
    String body =
        "Texto inicial.\n\n# Parte 1\nconteúdo 1\n```\n# não é título\n```\n## Parte 2 ##\nfim";
    List<Section> s = NoteSections.split("Minha nota", body);
    assertThat(s).extracting(Section::heading).containsExactly("Minha nota", "Parte 1", "Parte 2");
    assertThat(s).extracting(Section::number).containsExactly(1, 2, 3);
    assertThat(s.get(1).text()).contains("# não é título");
    assertThat(NoteSections.prompt(s))
        .startsWith("[SECTION 1] Minha nota\nTexto inicial.")
        .contains("[SECTION 3] Parte 2\nfim");
    assertThat(NoteSections.topics("Minha nota", s))
        .containsExactly("Minha nota", "Parte 1", "Parte 2");
  }

  @Test
  void emptyPreambleIsSkippedAndLongTextGetsAShortExcerpt() {
    List<Section> s = NoteSections.split("T", "# Só título\n" + "palavra ".repeat(60));
    assertThat(s).hasSize(1);
    assertThat(s.get(0).excerpt()).endsWith("…").hasSizeLessThanOrEqualTo(NoteSections.EXCERPT + 1);
    assertThat(NoteSections.split("T", "   \n")).isEmpty();
  }

  @Test
  void summaryDropsInvalidAndRepeatedPoints() throws Exception {
    NoteSummaryTask task = new NoteSummaryTask(2);
    NoteSummaryTask.Summary summary =
        task.read(
            new ObjectMapper()
                .readTree(
                    "{\"points\":[{\"text\":\"- Primeiro ponto\",\"sources\":[2,1,2]},"
                        + "{\"text\":\"primeiro PONTO\",\"sources\":[1]},"
                        + "{\"text\":\"Fonte inexistente\",\"sources\":[9]},"
                        + "{\"text\":\"\",\"sources\":[1]}]}"));
    assertThat(summary.points()).hasSize(1);
    assertThat(summary.points().get(0).text()).isEqualTo("Primeiro ponto");
    assertThat(summary.points().get(0).sources()).containsExactly(1, 2);
    assertThat(summary.discarded()).isEqualTo(3);
    assertThat(task.acceptable(summary)).isTrue();
    assertThat(task.acceptable(new NoteSummaryTask.Summary(List.of(), 0))).isFalse();
  }
}
