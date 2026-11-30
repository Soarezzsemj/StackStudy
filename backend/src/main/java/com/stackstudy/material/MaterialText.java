package com.stackstudy.material;

import com.stackstudy.ai.AiPrompts;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Regras puras de texto do material: tópicos, nome do arquivo, tag e limpeza. Testadas. */
public final class MaterialText {

  public static final int MAX_TOPIC = 60;
  public static final int MAX_TOPICS = 12;
  public static final int MAX_FILE_NAME = 160;

  private static final Pattern SPACES = Pattern.compile("[ \\t\\u00A0]+");
  private static final Pattern BLANK_LINES = Pattern.compile("\\n{3,}");
  private static final Pattern LEADING_MARK =
      Pattern.compile("^(?:[-*•·]+\\s*|\\d{1,3}[.)]\\s+|[a-zA-Z][.)]\\s+)");
  private static final Pattern MARKS = Pattern.compile("\\p{M}+");
  private static final Pattern NOT_TAG = Pattern.compile("[^\\p{L}\\p{N}-]+");

  private MaterialText() {}

  /**
   * Limpa o texto de uma página: sem controle, espaços seguidos viram um, no máximo 1 linha vazia.
   */
  public static String tidy(String text) {
    String clean = AiPrompts.clean(text);
    StringBuilder out = new StringBuilder(clean.length());
    for (String line : clean.split("\n", -1)) {
      out.append(SPACES.matcher(line).replaceAll(" ").strip()).append('\n');
    }
    return BLANK_LINES.matcher(out.toString()).replaceAll("\n\n").strip();
  }

  /**
   * Tópico normalizado: sem marcador de lista/numeração, espaços simples, sem pontuação no fim, até
   * {@link #MAX_TOPIC} caracteres (cortado numa palavra). Vazio = descartar.
   */
  public static String normalizeTopic(String raw) {
    if (raw == null) {
      return "";
    }
    String t = SPACES.matcher(AiPrompts.clean(raw).replace('\n', ' ')).replaceAll(" ").strip();
    t = LEADING_MARK.matcher(t).replaceFirst("").strip();
    t = t.replace("<", "").replace(">", "");
    while (!t.isEmpty() && ".,;:!?-–—".indexOf(t.charAt(t.length() - 1)) >= 0) {
      t = t.substring(0, t.length() - 1).strip();
    }
    if (t.length() > MAX_TOPIC) {
      int cut = t.lastIndexOf(' ', MAX_TOPIC);
      t = (cut > MAX_TOPIC / 2 ? t.substring(0, cut) : t.substring(0, MAX_TOPIC)).strip();
    }
    return t;
  }

  /** Chave de comparação: sem acentos, minúsculas, espaços simples. */
  public static String key(String text) {
    String folded = MARKS.matcher(Normalizer.normalize(text, Normalizer.Form.NFD)).replaceAll("");
    return SPACES.matcher(folded.toLowerCase(Locale.ROOT)).replaceAll(" ").strip();
  }

  /** Lista de tópicos normalizada: sem vazios nem repetidos (pela {@link #key}), até o máximo. */
  public static List<String> normalizeTopics(List<String> raw) {
    Map<String, String> byKey = new LinkedHashMap<>();
    for (String r : raw) {
      String topic = normalizeTopic(r);
      if (!topic.isEmpty()) {
        byKey.putIfAbsent(key(topic), topic);
      }
      if (byKey.size() == MAX_TOPICS) {
        break;
      }
    }
    return new ArrayList<>(byKey.values());
  }

  /** Tag de flashcard a partir do tópico (sem espaços, até 40); vazio se não sobrar nada. */
  public static String tagOf(String topic) {
    String t = key(normalizeTopic(topic)).replace(' ', '-');
    t = NOT_TAG.matcher(t).replaceAll("");
    t = t.replaceAll("-{2,}", "-").replaceAll("^-|-$", "");
    return t.length() > 40 ? t.substring(0, 40).replaceAll("-$", "") : t;
  }

  /**
   * Nome do arquivo vindo do cabeçalho {@code X-File-Name} (codificado como URL): sem pasta, sem
   * controle, até {@link #MAX_FILE_NAME}. Usado só para exibir a fonte; nunca para abrir arquivo.
   */
  public static String fileName(String header) {
    if (header == null || header.isBlank()) {
      return "";
    }
    String name;
    try {
      name = URLDecoder.decode(header, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException ex) {
      name = header;
    }
    name = name.replace('\\', '/');
    name = name.substring(name.lastIndexOf('/') + 1);
    name = AiPrompts.clean(name).replace("\n", " ").replace("\t", " ");
    name = name.replace("<", "").replace(">", "").strip();
    return name.length() > MAX_FILE_NAME ? name.substring(0, MAX_FILE_NAME).strip() : name;
  }
}
