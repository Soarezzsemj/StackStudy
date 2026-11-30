package com.stackstudy.noteai;

import com.stackstudy.ai.AiPrompts;
import com.stackstudy.material.MaterialText;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Divide o texto de uma nota em seções pelos títulos Markdown ({@code #} a {@code ######}, fora de
 * blocos de código). A parte antes do primeiro título leva o título da nota. Cada seção recebe um
 * número (1, 2, …) que vai para a IA como marcador {@code [SECTION n]} e volta como "fonte" do
 * item. Puro: só existe na memória durante a requisição e nunca vai para log.
 */
public final class NoteSections {

  /** Tamanho do trecho mostrado como fonte. */
  static final int EXCERPT = 140;

  private static final Pattern HEADING = Pattern.compile("^ {0,3}(#{1,6})\\s+(.+?)\\s*#*\\s*$");
  private static final Pattern FENCE = Pattern.compile("^ {0,3}(```|~~~)");

  /** Uma seção: número, título e o texto (sem a linha do título). */
  public record Section(int number, String heading, String text) {
    /** Trecho curto do começo do texto, para mostrar a fonte. */
    public String excerpt() {
      String flat = text.replaceAll("\\s+", " ").strip();
      if (flat.length() <= EXCERPT) {
        return flat;
      }
      int cut = flat.lastIndexOf(' ', EXCERPT);
      return (cut > EXCERPT / 2 ? flat.substring(0, cut) : flat.substring(0, EXCERPT)) + "…";
    }

    @Override
    public String toString() {
      return "Section[" + number + "]";
    }
  }

  private NoteSections() {}

  /** Seções com texto (títulos sem corpo também contam: o título é conteúdo). */
  public static List<Section> split(String noteTitle, String body) {
    String clean = AiPrompts.clean(body == null ? "" : body);
    List<Section> out = new ArrayList<>();
    String heading = headingOf(noteTitle);
    StringBuilder text = new StringBuilder();
    boolean inFence = false;
    boolean started = false;
    for (String line : clean.split("\n", -1)) {
      if (FENCE.matcher(line).find()) {
        inFence = !inFence;
      }
      Matcher m = inFence ? null : HEADING.matcher(line);
      if (m != null && m.matches()) {
        add(out, heading, text, started);
        heading = headingOf(m.group(2));
        text.setLength(0);
        started = true;
        continue;
      }
      text.append(line).append('\n');
    }
    add(out, heading, text, started);
    return out;
  }

  private static void add(List<Section> out, String heading, StringBuilder text, boolean titled) {
    String body = text.toString().strip();
    if (body.isEmpty() && !titled) {
      return;
    }
    out.add(new Section(out.size() + 1, heading, body));
  }

  private static String headingOf(String raw) {
    String h = MaterialText.tidy(raw == null ? "" : raw).replace('\n', ' ');
    return h.length() > 120 ? h.substring(0, 120).strip() : h;
  }

  /** Texto para a IA: cada seção com o seu marcador e o título. */
  public static String prompt(List<Section> sections) {
    StringBuilder sb = new StringBuilder();
    for (Section s : sections) {
      sb.append("[SECTION ").append(s.number()).append("] ").append(s.heading()).append('\n');
      if (!s.text().isEmpty()) {
        sb.append(s.text()).append('\n');
      }
      sb.append('\n');
    }
    return sb.toString().strip();
  }

  /**
   * Tópicos para flashcards e questões: os títulos das seções (normalizados, sem repetir, até o
   * máximo); sem nenhum, o título da nota.
   */
  public static List<String> topics(String noteTitle, List<Section> sections) {
    List<String> raw = new ArrayList<>();
    for (Section s : sections) {
      raw.add(s.heading());
    }
    List<String> topics = MaterialText.normalizeTopics(raw);
    if (topics.isEmpty()) {
      topics = MaterialText.normalizeTopics(List.of(noteTitle == null ? "" : noteTitle));
    }
    return topics;
  }
}
