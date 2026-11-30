package com.stackstudy.material;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiSchema;
import com.stackstudy.ai.AiTask;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Etapa A: tópicos do material (lista curta e normalizada). É aqui que a geração é cobrada (1
 * unidade do tipo QUIZ); a etapa B usa o ticket sem cobrar de novo.
 */
public record MaterialTopicsTask(MaterialKind material) implements AiTask<List<String>> {

  @Override
  public AiKind kind() {
    return AiKind.QUIZ;
  }

  @Override
  public String instructions() {
    return "List the main topics a student should study in this material, as a short list of"
        + " 3 to "
        + MaterialText.MAX_TOPICS
        + " topics. Each topic is a normalized name with 1 to 6 words (at most "
        + MaterialText.MAX_TOPIC
        + " characters), without numbering, page numbers or punctuation at the end, in the same"
        + " language as the material. Merge synonyms and near duplicates. The material is split"
        + " by markers like ["
        + material.sourceKind().name()
        + " 3]; ignore the markers themselves.";
  }

  @Override
  public AiSchema schema() {
    return AiSchema.object(
        Map.of("topics", AiSchema.array(AiSchema.string(1, 120), 1, MaterialText.MAX_TOPICS + 8)));
  }

  @Override
  public List<String> read(JsonNode valid) {
    List<String> raw = new ArrayList<>();
    valid.path("topics").forEach(t -> raw.add(t.asText()));
    return MaterialText.normalizeTopics(raw);
  }

  @Override
  public boolean acceptable(List<String> topics) {
    return !topics.isEmpty();
  }
}
