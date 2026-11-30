package com.stackstudy.noteai;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiPrompts;
import com.stackstudy.ai.AiSchema;
import com.stackstudy.ai.AiSchema.ItemsSchema;
import com.stackstudy.ai.AiTask;
import com.stackstudy.material.MaterialText;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * "Resumir em tópicos": pontos curtos com as seções de origem. O resultado é só uma PROPOSTA (o
 * estudante decide se insere na nota); nada aqui altera a nota. Pontos inválidos (texto vazio, sem
 * fonte válida, repetidos) são descartados; nenhum válido = resposta inválida (nova tentativa e,
 * persistindo, erro sem cobrar).
 */
public record NoteSummaryTask(int sectionCount) implements AiTask<NoteSummaryTask.Summary> {

  static final int MAX_POINTS = 12;
  static final int MAX_POINT = 300;
  static final int MAX_SOURCES = 5;

  /** Um ponto do resumo e as seções de onde veio (números, em ordem). */
  public record Point(String text, List<Integer> sources) {
    @Override
    public String toString() {
      return "Point[sources=" + sources + "]";
    }
  }

  public record Summary(List<Point> points, int discarded) {}

  public NoteSummaryTask {
    if (sectionCount < 1) {
      throw new IllegalArgumentException("sectionCount must be positive");
    }
  }

  @Override
  public AiKind kind() {
    return AiKind.NOTE_SUMMARY;
  }

  @Override
  public String instructions() {
    return "Summarize the student's note as a list of 3 to "
        + MAX_POINTS
        + " short key points (\"points\"), in the order they appear. Each point has a \"text\""
        + " (one clear sentence, at most "
        + MAX_POINT
        + " characters, without bullets or numbering) and \"sources\": the numbers n of the"
        + " [SECTION n] markers it comes from (1 to "
        + MAX_SOURCES
        + " numbers). Write in the same language as the note. Use only what is in the note;"
        + " do not add facts, opinions or advice.";
  }

  private AiSchema pointSchema() {
    Map<String, AiSchema> point = new LinkedHashMap<>();
    point.put("text", AiSchema.string(1, MAX_POINT));
    point.put("sources", AiSchema.array(AiSchema.integer(1, sectionCount), 1, MAX_SOURCES));
    return AiSchema.object(point);
  }

  @Override
  public AiSchema schema() {
    return AiSchema.object(Map.of("points", AiSchema.items(pointSchema(), MAX_POINTS)));
  }

  @Override
  public Summary read(JsonNode valid) {
    ItemsSchema items = (ItemsSchema) AiSchema.items(pointSchema(), MAX_POINTS);
    List<Point> out = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    int discarded = 0;
    JsonNode nodes = valid.path("points");
    for (int i = 0; i < nodes.size() && i < items.readLimit(); i++) {
      JsonNode p = nodes.get(i);
      if (!items.validItem(p)) {
        discarded++;
        continue;
      }
      String text = MaterialText.tidy(AiPrompts.clean(p.path("text").asText())).replace('\n', ' ');
      text = text.replaceFirst("^[-*•·]+\\s*", "").strip();
      if (text.isEmpty() || !seen.add(MaterialText.key(text)) || out.size() >= MAX_POINTS) {
        discarded++;
        continue;
      }
      TreeSet<Integer> sources = new TreeSet<>();
      p.path("sources").forEach(s -> sources.add(s.asInt()));
      out.add(new Point(text, List.copyOf(sources)));
    }
    return new Summary(out, discarded);
  }

  @Override
  public boolean acceptable(Summary value) {
    return !value.points().isEmpty();
  }
}
