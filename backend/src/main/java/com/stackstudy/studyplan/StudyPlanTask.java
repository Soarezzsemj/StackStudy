package com.stackstudy.studyplan;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiSchema;
import com.stackstudy.ai.AiSchema.ItemsSchema;
import com.stackstudy.ai.AiTask;
import com.stackstudy.material.MaterialText;
import com.stackstudy.studyplan.StudyPlanScheduler.TopicWeight;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Plano de estudo: a IA só ordena os tópicos e dá um peso relativo (1–10) a cada um. Nenhuma data
 * vem da IA: o {@link StudyPlanScheduler} monta os dias. Tópico que não está na lista é descartado
 * (a IA não inventa tópico); tópico da lista que faltou entra no fim com peso médio. Menos da
 * metade reconhecida = resposta inválida (nova tentativa e, persistindo, erro sem cobrar).
 *
 * <p>Os tópicos (texto do estudante) vão só no material, entre os marcadores de dado.
 */
public record StudyPlanTask(PlanVersion version, List<String> topics, List<Boolean> weak, int cost)
    implements AiTask<StudyPlanTask.Ordering> {

  static final int DEFAULT_WEIGHT = 5;
  static final String WEAK_MARK = " [weak]";

  /** Tópicos na ordem de estudo e quantos a IA devolveu da lista. */
  public record Ordering(List<TopicWeight> topics, int recognized) {}

  public StudyPlanTask {
    topics = List.copyOf(topics);
    weak = List.copyOf(weak);
    if (topics.isEmpty() || topics.size() != weak.size()) {
      throw new IllegalArgumentException("topics and weak must have the same non-zero size");
    }
    if (cost < 1) {
      throw new IllegalArgumentException("cost must be positive");
    }
  }

  @Override
  public AiKind kind() {
    return AiKind.STUDY_PLAN;
  }

  @Override
  public Integer units() {
    return cost;
  }

  @Override
  public String instructions() {
    String base =
        "The material is a numbered list of topics a student must study for one exam. Return"
            + " \"order\": every topic exactly once, in the best order to study them (basics and"
            + " prerequisites first), each with its \"topic\" (copied exactly as written in the"
            + " list, without the number) and a \"weight\" from 1 to 10 for how much study time it"
            + " needs compared to the others. Do not add, merge or rename topics. Do not return"
            + " dates, days or schedules.";
    if (version == PlanVersion.FULL) {
      base +=
          " Topics marked"
              + WEAK_MARK
              + " are where the student scores worst: give them a higher weight and study them"
              + " earlier, unless they depend on another topic.";
    }
    return base;
  }

  /** Lista numerada enviada como material. */
  public String material() {
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < topics.size(); i++) {
      sb.append(i + 1).append(". ").append(topics.get(i));
      if (version == PlanVersion.FULL && weak.get(i)) {
        sb.append(WEAK_MARK);
      }
      sb.append('\n');
    }
    return sb.toString().strip();
  }

  private AiSchema itemSchema() {
    Map<String, AiSchema> item = new LinkedHashMap<>();
    item.put("topic", AiSchema.string(1, 160));
    item.put("weight", AiSchema.integer(1, 10));
    return AiSchema.object(item);
  }

  @Override
  public AiSchema schema() {
    return AiSchema.object(Map.of("order", AiSchema.items(itemSchema(), topics.size())));
  }

  @Override
  public Ordering read(JsonNode valid) {
    Map<String, Integer> index = new LinkedHashMap<>();
    for (int i = 0; i < topics.size(); i++) {
      index.putIfAbsent(MaterialText.key(topics.get(i)), i);
    }
    ItemsSchema items = (ItemsSchema) AiSchema.items(itemSchema(), topics.size());
    List<TopicWeight> out = new ArrayList<>();
    boolean[] used = new boolean[topics.size()];
    JsonNode nodes = valid.path("order");
    for (int i = 0; i < nodes.size() && i < items.readLimit(); i++) {
      JsonNode node = nodes.get(i);
      if (!items.validItem(node)) {
        continue;
      }
      String raw = node.path("topic").asText().replace(WEAK_MARK, "");
      Integer at = index.get(MaterialText.key(MaterialText.normalizeTopic(raw)));
      if (at == null) {
        at = index.get(MaterialText.key(raw));
      }
      if (at == null || used[at]) {
        continue;
      }
      used[at] = true;
      out.add(new TopicWeight(topics.get(at), node.path("weight").asInt(), weak.get(at)));
    }
    int recognized = out.size();
    for (int i = 0; i < topics.size(); i++) {
      if (!used[i]) {
        out.add(new TopicWeight(topics.get(i), DEFAULT_WEIGHT, weak.get(i)));
      }
    }
    return new Ordering(out, recognized);
  }

  @Override
  public boolean acceptable(Ordering value) {
    return value.recognized() * 2 >= topics.size();
  }

  @Override
  public String toString() {
    return "StudyPlanTask[version=" + version + ", topics=" + topics.size() + "]";
  }
}
