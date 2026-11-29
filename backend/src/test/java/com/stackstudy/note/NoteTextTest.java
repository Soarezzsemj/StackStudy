package com.stackstudy.note;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Regras puras do texto das notas. */
class NoteTextTest {

  @Test
  void keyIgnoresCaseAccentsAndSpaces() {
    assertThat(NoteText.key("  Integração   Dupla ")).isEqualTo("integracao dupla");
    assertThat(NoteText.key("ÁRVORE")).isEqualTo(NoteText.key("arvore"));
    assertThat(NoteText.foldAligned("Ação É")).isEqualTo("acao e").hasSize("Ação É".length());
  }

  @Test
  void extractsTagsOutsideCode() {
    String body =
        """
        # Título (não é tag)
        Revisar #prova-p2 e #Revisão, mas não C# nem #123 nem a#b.
        `#emcodigo` e
        ```
        #embloco
        ```
        de novo #prova-p2 e #anatomia/ossos
        """;
    assertThat(NoteText.tags(body)).containsExactly("prova-p2", "revisão", "anatomia/ossos");
  }

  @Test
  void extractsWikiLinksWithAliasesAndSections() {
    var links =
        NoteText.links(
            "Veja [[Coordenadas Polares]], [[coordenadas polares|aqui]], [[Lista 4#ex 2]]"
                + " e `[[não]]` e [[ ]].");
    assertThat(links).containsOnlyKeys("coordenadas polares", "lista 4");
    assertThat(links.get("coordenadas polares")).isEqualTo("Coordenadas Polares");
  }

  @Test
  void snippetFindsTheWordIgnoringAccentsAndMarksIt() {
    String body = "x ".repeat(200) + "A integração por partes resolve. " + "y ".repeat(200);
    NoteText.Snippet s = NoteText.snippet(body, "integracao", 160);
    assertThat(s.text()).contains("integração").hasSizeLessThanOrEqualTo(160);
    int[] h = s.highlights().get(0);
    assertThat(s.text().substring(h[0], h[0] + h[1])).isEqualTo("integração");
  }

  @Test
  void safeFileNamesHaveNoPathsOrDangerousCharacters() {
    assertThat(NoteText.safeFileName("../../etc/passwd", "nota")).isEqualTo("etc passwd");
    assertThat(NoteText.safeFileName("..\\..\\windows", "nota")).isEqualTo("windows");
    assertThat(NoteText.safeFileName("a:b*c?d\"e<f>g|h", "nota")).isEqualTo("a b c d e f g h");
    assertThat(NoteText.safeFileName("CON", "nota")).isEqualTo("_CON");
    assertThat(NoteText.safeFileName("nul.txt", "nota")).isEqualTo("_nul.txt");
    assertThat(NoteText.safeFileName("...", "nota")).isEqualTo("nota");
    assertThat(NoteText.safeFileName("abc‮dcb.exe", "nota")).doesNotContain("‮");
    assertThat(NoteText.safeFileName("linha\nnova\u0000", "nota")).isEqualTo("linha nova");
    assertThat(NoteText.safeFileName("x".repeat(300), "nota")).hasSize(NoteText.FILE_NAME_MAX);
    assertThat(NoteText.safeFileName("Integrais duplas e Fubini", "nota"))
        .isEqualTo("Integrais duplas e Fubini");
  }

  @Test
  void duplicateNamesInAFolderGetANumber() {
    Set<String> used = new HashSet<>();
    assertThat(NoteExportService.unique(used, "Resumo")).isEqualTo("Resumo");
    assertThat(NoteExportService.unique(used, "resumo")).isEqualTo("resumo (2)");
    assertThat(NoteExportService.unique(used, "Resumo")).isEqualTo("Resumo (3)");
  }

  @Test
  void attachmentsCannotBeTurnedOnWithoutStorage() {
    NoteAttachmentsGuard.check(false, false);
    NoteAttachmentsGuard.check(true, true);
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> NoteAttachmentsGuard.check(true, false))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("NOTE_ATTACHMENTS_ENABLED");
  }

  @Test
  void frontMatterEscapesQuotes() {
    String md =
        NoteExportService.document(
            "Ele disse \"oi\"", "Direito", List.of("a", "b"), null, null, "corpo");
    assertThat(md)
        .startsWith(
            "---\ntitle: \"Ele disse \\\"oi\\\"\"\nsubject: \"Direito\"\ntags: [\"a\", \"b\"]")
        .endsWith("---\n\ncorpo\n");
  }
}
