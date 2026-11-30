package com.stackstudy.material;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiPrompts;
import com.stackstudy.ai.AiSchema;
import com.stackstudy.ai.AiSchema.ItemsSchema;
import com.stackstudy.ai.AiTask;
import com.stackstudy.material.MaterialKind.SourceKind;
import com.stackstudy.material.dto.MaterialDtos.CardDraft;
import com.stackstudy.material.dto.MaterialDtos.QuestionDraft;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Etapa B: flashcards e/ou questões dos tópicos escolhidos. Esquema fixo; cada item é conferido um
 * a um e o inválido é descartado (contado na resposta):
 *
 * <ul>
 *   <li>flashcard: frente, verso, tópico da lista escolhida e fonte (página/slide existente);
 *   <li>questão: 4 alternativas distintas, exatamente uma correta (índice 0–3), explicação, tópico
 *       da lista, fonte existente e dificuldade (desconhecida = a pedida).
 * </ul>
 *
 * Sobrou pouco ({@link #MIN_RATIO} do pedido, por tipo): resposta inválida, nova tentativa e, se
 * persistir, erro sem cobrar.
 */
public record MaterialGenerationTask(
    SourceKind sourceKind,
    int pageCount,
    List<String> topics,
    int flashcards,
    int questions,
    Difficulty difficulty,
    AiKind kind)
    implements AiTask<MaterialGenerationTask.Generation> {

  public static final int MAX_FLASHCARDS = 30;
  public static final int MAX_QUESTIONS = 20;
  static final double MIN_RATIO = 0.3;
  static final int MAX_FRONT = 300;
  static final int MAX_BACK = 1000;
  static final int MAX_STATEMENT = 1000;
  static final int MAX_OPTION = 500;
  static final int MAX_EXPLANATION = 1500;

  private static final ObjectMapper JSON = new ObjectMapper();

  /** Itens válidos e quantos foram descartados. */
  public record Generation(
      List<CardDraft> cards,
      List<QuestionDraft> questions,
      int discardedCards,
      int discardedQuestions) {}

  public MaterialGenerationTask {
    topics = List.copyOf(topics);
    if (topics.isEmpty() || topics.size() > MaterialText.MAX_TOPICS) {
      throw new IllegalArgumentException("topics must have 1 to " + MaterialText.MAX_TOPICS);
    }
    if (flashcards < 0 || flashcards > MAX_FLASHCARDS) {
      throw new IllegalArgumentException("flashcards must be 0 to " + MAX_FLASHCARDS);
    }
    if (questions < 0 || questions > MAX_QUESTIONS) {
      throw new IllegalArgumentException("questions must be 0 to " + MAX_QUESTIONS);
    }
    if (flashcards + questions == 0) {
      throw new IllegalArgumentException("ask for flashcards or questions");
    }
    if (pageCount < 1) {
      throw new IllegalArgumentException("pageCount must be positive");
    }
    if (sourceKind == null || kind == null) {
      throw new IllegalArgumentException("sourceKind and kind are required");
    }
  }

  /** Material enviado (Fase 19): cobrado como QUIZ, fonte = página ou slide. */
  public MaterialGenerationTask(
      MaterialKind material,
      int pageCount,
      List<String> topics,
      int flashcards,
      int questions,
      Difficulty difficulty) {
    this(material.sourceKind(), pageCount, topics, flashcards, questions, difficulty, AiKind.QUIZ);
  }

  @Override
  public String instructions() {
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("topics", topics);
    params.put("flashcards", flashcards);
    params.put("questions", questions);
    params.put("difficulty", difficulty.name());
    params.put("sourceKind", sourceKind.name());
    params.put("pageCount", pageCount);
    String json;
    try {
      json = JSON.writeValueAsString(params);
    } catch (JsonProcessingException ex) {
      throw new IllegalStateException(ex);
    }
    String unit = sourceKind.name();
    return "Create study items from the material, only about the chosen topics (listed in the"
        + " parameters below; use the topic name exactly as written there).\n"
        + "- \"flashcards\": exactly the requested number (or fewer if the material does not"
        + " support it). Each has a \"front\" (a short question or prompt, at most "
        + MAX_FRONT
        + " characters), a \"back\" (a correct, self-contained answer, at most "
        + MAX_BACK
        + " characters), the \"topic\" and the \"source\".\n"
        + "- \"questions\": multiple choice, exactly the requested number (or fewer). Each has a"
        + " \"statement\", exactly 4 distinct \"options\" with exactly one correct, the"
        + " \"correctIndex\" (0 to 3) of the correct option, an \"explanation\" of why it is"
        + " correct, the \"topic\", the \"source\" and the \"difficulty\" (BASIC, MEDIUM or"
        + " HARD). Wrong options must be plausible but clearly wrong according to the material.\n"
        + "- Requested difficulty: "
        + difficulty.name()
        + " ("
        + difficulty.hint()
        + ").\n"
        + "- \"source\" is the number n of the ["
        + unit
        + " n] marker of the part of the material the item comes from.\n"
        + "- Write in the same language as the material. Use only facts from the material."
        + " Avoid duplicates.\n"
        + "Parameters (JSON): "
        + json;
  }

  @Override
  public AiSchema schema() {
    Map<String, AiSchema> out = new LinkedHashMap<>();
    out.put("flashcards", AiSchema.items(cardSchema(), flashcards));
    out.put("questions", AiSchema.items(questionSchema(), questions));
    return AiSchema.object(out);
  }

  private AiSchema cardSchema() {
    Map<String, AiSchema> card = new LinkedHashMap<>();
    card.put("front", AiSchema.string(1, MAX_FRONT));
    card.put("back", AiSchema.string(1, MAX_BACK));
    card.put("topic", AiSchema.string(1, 120));
    card.put("source", AiSchema.integer(1, pageCount));
    return AiSchema.object(card);
  }

  private AiSchema questionSchema() {
    Map<String, AiSchema> q = new LinkedHashMap<>();
    q.put("statement", AiSchema.string(1, MAX_STATEMENT));
    q.put("options", AiSchema.array(AiSchema.string(1, MAX_OPTION), 4, 4));
    q.put("correctIndex", AiSchema.integer(0, 3));
    q.put("explanation", AiSchema.string(1, MAX_EXPLANATION));
    q.put("topic", AiSchema.string(1, 120));
    q.put("source", AiSchema.integer(1, pageCount));
    q.put("difficulty", AiSchema.string(1, 20));
    return AiSchema.object(q);
  }

  @Override
  public Generation read(JsonNode valid) {
    Map<String, String> chosen = new HashMap<>();
    for (String t : topics) {
      chosen.put(MaterialText.key(MaterialText.normalizeTopic(t)), t);
    }

    ItemsSchema cardItems = (ItemsSchema) AiSchema.items(cardSchema(), flashcards);
    List<CardDraft> cards = new ArrayList<>();
    int badCards = 0;
    Set<String> seenFronts = new HashSet<>();
    JsonNode cardNodes = valid.path("flashcards");
    for (int i = 0; i < cardNodes.size() && i < cardItems.readLimit(); i++) {
      JsonNode c = cardNodes.get(i);
      String topic = cardItems.validItem(c) ? chosen.get(topicKey(c)) : null;
      if (topic == null) {
        badCards++;
        continue;
      }
      String front = text(c, "front");
      String back = text(c, "back");
      if (front.isEmpty() || back.isEmpty() || !seenFronts.add(MaterialText.key(front))) {
        badCards++;
        continue;
      }
      if (cards.size() < flashcards) {
        cards.add(new CardDraft(front, back, topic, c.path("source").asInt()));
      }
    }

    ItemsSchema questionItems = (ItemsSchema) AiSchema.items(questionSchema(), questions);
    List<QuestionDraft> out = new ArrayList<>();
    int badQuestions = 0;
    Set<String> seenStatements = new HashSet<>();
    JsonNode questionNodes = valid.path("questions");
    for (int i = 0; i < questionNodes.size() && i < questionItems.readLimit(); i++) {
      JsonNode q = questionNodes.get(i);
      String topic = questionItems.validItem(q) ? chosen.get(topicKey(q)) : null;
      QuestionDraft draft = topic == null ? null : question(q, topic);
      if (draft == null || !seenStatements.add(MaterialText.key(draft.statement()))) {
        badQuestions++;
        continue;
      }
      if (out.size() < questions) {
        out.add(draft);
      }
    }
    return new Generation(cards, out, badCards, badQuestions);
  }

  /** Questão conferida: alternativas distintas e não vazias; null = descartar. */
  private QuestionDraft question(JsonNode q, String topic) {
    String statement = text(q, "statement");
    String explanation = text(q, "explanation");
    List<String> options = new ArrayList<>();
    Set<String> keys = new HashSet<>();
    for (JsonNode o : q.path("options")) {
      String option = AiPrompts.clean(o.asText()).strip();
      if (option.isEmpty() || !keys.add(MaterialText.key(option))) {
        return null;
      }
      options.add(option);
    }
    if (statement.isEmpty() || explanation.isEmpty() || options.size() != 4) {
      return null;
    }
    Difficulty level = Difficulty.parse(q.path("difficulty").asText());
    return new QuestionDraft(
        statement,
        options,
        q.path("correctIndex").asInt(),
        explanation,
        topic,
        q.path("source").asInt(),
        level == null ? difficulty : level);
  }

  @Override
  public boolean acceptable(Generation g) {
    return enough(g.cards().size(), flashcards) && enough(g.questions().size(), questions);
  }

  /** Mínimo por tipo: 30% do pedido (pelo menos 1); tipo não pedido sempre passa. */
  static boolean enough(int got, int asked) {
    return asked == 0 || got >= Math.max(1, (int) Math.ceil(asked * MIN_RATIO));
  }

  private static String topicKey(JsonNode item) {
    return MaterialText.key(MaterialText.normalizeTopic(item.path("topic").asText()));
  }

  private static String text(JsonNode node, String field) {
    return AiPrompts.clean(node.path(field).asText()).strip();
  }
}
