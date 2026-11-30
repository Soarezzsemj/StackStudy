package com.stackstudy.material;

import java.util.List;

/**
 * Texto extraído, página a página (ou slide a slide). Só existe na memória durante a requisição:
 * nunca é gravado nem vai para log.
 *
 * @param kind tipo detectado pelo conteúdo
 * @param pageCount páginas (ou slides) do arquivo
 * @param pages trechos com texto, na ordem, com o número de origem
 * @param truncatedAfter última página incluída quando o texto passou do limite do plano; null =
 *     material inteiro
 */
public record ExtractedMaterial(
    MaterialKind kind, int pageCount, List<Page> pages, Integer truncatedAfter) {

  /** Texto de uma página/slide e o número dela (1, 2, …). */
  public record Page(int number, String text) {
    @Override
    public String toString() {
      return "Page[" + number + "]";
    }
  }

  public ExtractedMaterial {
    pages = List.copyOf(pages);
  }

  /** Marcador antes de cada trecho; a IA devolve o número como "fonte" do item. */
  static String marker(MaterialKind kind, int number) {
    return "[" + kind.sourceKind().name() + " " + number + "]";
  }

  /** Texto para a IA: cada trecho com o seu marcador ({@code [PAGE 3]} ou {@code [SLIDE 3]}). */
  public String prompt() {
    StringBuilder sb = new StringBuilder();
    for (Page page : pages) {
      sb.append(marker(kind, page.number())).append('\n').append(page.text()).append("\n\n");
    }
    return sb.toString().strip();
  }

  /**
   * Junta as páginas até {@code maxChars} (contando os marcadores). Passou: para na página anterior
   * e marca {@code truncatedAfter}; a primeira página sozinha grande demais é cortada.
   */
  static ExtractedMaterial fit(MaterialKind kind, int pageCount, List<Page> all, int maxChars) {
    List<Page> kept = new java.util.ArrayList<>();
    int used = 0;
    Integer truncated = null;
    for (Page page : all) {
      if (page.text().isBlank()) {
        continue;
      }
      int cost = marker(kind, page.number()).length() + 3 + page.text().length();
      if (used + cost > maxChars) {
        if (kept.isEmpty()) {
          int room = Math.max(0, maxChars - marker(kind, page.number()).length() - 3);
          kept.add(new Page(page.number(), page.text().substring(0, room).strip()));
          truncated = page.number();
        } else {
          truncated = kept.get(kept.size() - 1).number();
        }
        break;
      }
      kept.add(page);
      used += cost;
    }
    return new ExtractedMaterial(kind, pageCount, kept, truncated);
  }

  @Override
  public String toString() {
    return "ExtractedMaterial[kind=" + kind + ", pages=" + pageCount + "]";
  }
}
