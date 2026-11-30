package com.stackstudy.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.stackstudy.ai.dto.AiDtos.CardDraft;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Rascunho de flashcards a partir de um texto: só gera (nada é salvo). A Fase 19 usa isto na tela
 * de envio e grava as cartas escolhidas pelos endpoints de flashcards que já existem.
 */
public record FlashcardDraftTask(int count) implements AiTask<List<CardDraft>> {

  public static final int MAX_CARDS = 30;
  static final int MAX_FRONT = 300;
  static final int MAX_BACK = 1000;

  public FlashcardDraftTask {
    if (count < 1 || count > MAX_CARDS) {
      throw new IllegalArgumentException("count must be 1 to " + MAX_CARDS);
    }
  }

  @Override
  public AiKind kind() {
    return AiKind.FLASHCARDS;
  }

  @Override
  public String instructions() {
    return "Create up to "
        + count
        + " flashcards from the material. Each card has a \"front\" (a short question or prompt,"
        + " at most "
        + MAX_FRONT
        + " characters) and a \"back\" (a correct, self-contained answer, at most "
        + MAX_BACK
        + " characters). Write in the same language as the material, avoid duplicates and"
        + " return an empty list if the material has nothing to study.";
  }

  @Override
  public AiSchema schema() {
    // Ordem fixa dos campos (frente antes do verso).
    Map<String, AiSchema> card = new LinkedHashMap<>();
    card.put("front", AiSchema.string(1, MAX_FRONT));
    card.put("back", AiSchema.string(1, MAX_BACK));
    return AiSchema.object(Map.of("cards", AiSchema.array(AiSchema.object(card), 0, count)));
  }

  @Override
  public List<CardDraft> read(JsonNode valid) {
    List<CardDraft> out = new ArrayList<>();
    for (JsonNode card : valid.path("cards")) {
      out.add(
          new CardDraft(
              AiPrompts.clean(card.path("front").asText()).strip(),
              AiPrompts.clean(card.path("back").asText()).strip()));
    }
    return out;
  }
}
