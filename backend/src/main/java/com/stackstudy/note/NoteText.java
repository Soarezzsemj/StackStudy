package com.stackstudy.note;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Regras puras do texto das notas (sem Spring nem banco): normalização para links e busca, extração
 * de {@code #tags} e {@code [[links]]}, trecho destacado e nomes de arquivo seguros.
 */
public final class NoteText {

  /** Tamanho máximo de uma tag. */
  public static final int TAG_MAX = 50;

  /** Tamanho máximo do nome do arquivo exportado (sem a extensão). */
  static final int FILE_NAME_MAX = 80;

  private static final Pattern MARKS = Pattern.compile("\\p{M}+");
  private static final Pattern SPACES = Pattern.compile("\\s+");
  // Blocos de código (```) e código em linha (`...`) não têm tags nem links.
  private static final Pattern CODE = Pattern.compile("```[\\s\\S]*?(```|$)|`[^`\\n]*`");
  // #tag: não pode vir colada em letra/número (evita "C#", URLs com âncora e "##").
  private static final Pattern TAG =
      Pattern.compile("(?<![\\p{L}\\p{N}_/#&])#([\\p{L}\\p{N}][\\p{L}\\p{N}_\\-/]{0,49})");
  // [[Título]], [[Título|apelido]] ou [[Título#seção]].
  private static final Pattern LINK =
      Pattern.compile("\\[\\[([^\\[\\]\\n|#]{1,200})(?:[|#][^\\]\\n]*)?]]");
  private static final Pattern RESERVED =
      Pattern.compile("(?i)^(con|prn|aux|nul|com\\d|lpt\\d)(\\..*)?$");

  private NoteText() {}

  /**
   * Chave de comparação: sem acentos, minúsculas e espaços simples ("Cálculo II" = "calculo ii").
   */
  public static String key(String text) {
    String noMarks = MARKS.matcher(Normalizer.normalize(text, Normalizer.Form.NFD)).replaceAll("");
    return SPACES.matcher(noMarks.toLowerCase(Locale.ROOT)).replaceAll(" ").strip();
  }

  /**
   * Igual a {@link #key} letra a letra, mas com o mesmo tamanho do original (para achar o trecho no
   * texto original a partir da posição no normalizado).
   */
  static String foldAligned(String text) {
    StringBuilder out = new StringBuilder(text.length());
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (c < 128) {
        out.append(Character.toLowerCase(c));
        continue;
      }
      String base =
          MARKS
              .matcher(Normalizer.normalize(String.valueOf(c), Normalizer.Form.NFD))
              .replaceAll("");
      out.append(
          base.length() == 1 ? Character.toLowerCase(base.charAt(0)) : Character.toLowerCase(c));
    }
    return out.toString();
  }

  private static String withoutCode(String body) {
    return CODE.matcher(body).replaceAll(" ");
  }

  /** {@code #tags} do texto, em minúsculas, sem repetir, na ordem em que aparecem. */
  public static List<String> tags(String body) {
    Set<String> out = new LinkedHashSet<>();
    Matcher m = TAG.matcher(withoutCode(body));
    while (m.find()) {
      String tag = m.group(1).toLowerCase(Locale.ROOT);
      // Só número (#1, #2026) é numeração, não tag (como no Obsidian).
      if (!tag.chars().allMatch(Character::isDigit)) {
        out.add(tag);
      }
    }
    return new ArrayList<>(out);
  }

  /** Links {@code [[Título]]}: chave normalizada → título como foi escrito (o primeiro). */
  public static Map<String, String> links(String body) {
    Map<String, String> out = new LinkedHashMap<>();
    Matcher m = LINK.matcher(withoutCode(body));
    while (m.find()) {
      String title = m.group(1).strip();
      String k = key(title);
      if (!k.isEmpty()) {
        out.putIfAbsent(k, title);
      }
    }
    return out;
  }

  /** Trecho do corpo com as posições a destacar (relativas ao trecho). */
  public record Snippet(String text, List<int[]> highlights) {}

  /**
   * Janela de até {@code size} caracteres em volta da primeira palavra da busca encontrada (sem
   * diferenciar acentos). Sem nenhuma, o começo do texto.
   */
  public static Snippet snippet(String body, String query, int size) {
    String flat = SPACES.matcher(body).replaceAll(" ").strip();
    if (flat.isEmpty()) {
      return new Snippet("", List.of());
    }
    String folded = foldAligned(flat);
    List<String> words =
        SPACES.splitAsStream(key(query)).filter(w -> w.length() >= 2).distinct().toList();
    int first = -1;
    for (String w : words) {
      int at = folded.indexOf(w);
      if (at >= 0 && (first < 0 || at < first)) {
        first = at;
      }
    }
    int start = first < 0 ? 0 : Math.max(0, first - size / 3);
    int end = Math.min(flat.length(), start + size);
    String window = flat.substring(start, end);
    String foldedWindow = folded.substring(start, end);
    List<int[]> highlights = new ArrayList<>();
    for (String w : words) {
      int from = 0;
      int at;
      while ((at = foldedWindow.indexOf(w, from)) >= 0) {
        highlights.add(new int[] {at, w.length()});
        from = at + w.length();
      }
    }
    highlights.sort((a, b) -> Integer.compare(a[0], b[0]));
    return new Snippet(window, merge(highlights));
  }

  private static List<int[]> merge(List<int[]> sorted) {
    List<int[]> out = new ArrayList<>();
    for (int[] h : sorted) {
      int[] last = out.isEmpty() ? null : out.get(out.size() - 1);
      if (last != null && h[0] <= last[0] + last[1]) {
        last[1] = Math.max(last[1], h[0] + h[1] - last[0]);
      } else {
        out.add(new int[] {h[0], h[1]});
      }
    }
    return out;
  }

  /**
   * Nome de arquivo seguro para o .zip e o .md: sem separadores de caminho, {@code ..}, caracteres
   * de controle ou reservados do Windows; sem ponto ou espaço nas pontas; até 80 caracteres.
   */
  public static String safeFileName(String title, String fallback) {
    String s = Normalizer.normalize(title == null ? "" : title, Normalizer.Form.NFC);
    // Controle, formatação invisível (ex.: inversão de direção do texto) e reservados.
    s = s.replaceAll("[\\p{Cntrl}\\p{Cf}\\x80-\\x9F\\\\/:*?\"<>|]", " ");
    s = SPACES.matcher(s).replaceAll(" ").strip();
    s = s.replaceAll("^[.\\s]+", "").replaceAll("[.\\s]+$", "");
    if (s.codePointCount(0, s.length()) > FILE_NAME_MAX) {
      s = s.substring(0, s.offsetByCodePoints(0, FILE_NAME_MAX)).strip();
      s = s.replaceAll("[.\\s]+$", "");
    }
    if (s.isEmpty()) {
      s = fallback;
    }
    if (RESERVED.matcher(s).matches()) {
      s = "_" + s;
    }
    return s;
  }

  /** Texto para YAML entre aspas (front matter do .md exportado). */
  static String yamlString(String value) {
    String clean = value == null ? "" : value.replaceAll("[\\r\\n\\t]+", " ");
    return '"' + clean.replace("\\", "\\\\").replace("\"", "\\\"") + '"';
  }
}
