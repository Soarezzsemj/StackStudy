package com.stackstudy.quiz;

import com.stackstudy.ai.AiService;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.web.PageResponse;
import com.stackstudy.flashcard.FlashcardService;
import com.stackstudy.flashcard.dto.FlashcardRequests;
import com.stackstudy.material.MaterialService;
import com.stackstudy.material.MaterialText;
import com.stackstudy.quiz.QuizRepository.AttemptCounts;
import com.stackstudy.quiz.QuizRepository.AttemptRow;
import com.stackstudy.quiz.QuizRepository.CardsOfTag;
import com.stackstudy.quiz.QuizRepository.ItemRow;
import com.stackstudy.quiz.QuizRepository.NewItem;
import com.stackstudy.quiz.QuizRepository.NewOption;
import com.stackstudy.quiz.QuizRepository.OptionRow;
import com.stackstudy.quiz.QuizRepository.QuestionRow;
import com.stackstudy.quiz.QuizRepository.WeakRow;
import com.stackstudy.quiz.dto.QuizDtos.AnswerRequest;
import com.stackstudy.quiz.dto.QuizDtos.AttemptSummary;
import com.stackstudy.quiz.dto.QuizDtos.AttemptView;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsResponse;
import com.stackstudy.quiz.dto.QuizDtos.ItemView;
import com.stackstudy.quiz.dto.QuizDtos.OptionView;
import com.stackstudy.quiz.dto.QuizDtos.QuestionInput;
import com.stackstudy.quiz.dto.QuizDtos.QuestionView;
import com.stackstudy.quiz.dto.QuizDtos.SaveQuestionsRequest;
import com.stackstudy.quiz.dto.QuizDtos.SourceView;
import com.stackstudy.quiz.dto.QuizDtos.SubjectTopic;
import com.stackstudy.quiz.dto.QuizDtos.TopicRetryRequest;
import com.stackstudy.quiz.dto.QuizDtos.TopicScore;
import com.stackstudy.quiz.dto.QuizDtos.TopicStat;
import com.stackstudy.quiz.dto.QuizDtos.WeakTopic;
import com.stackstudy.quiz.dto.QuizDtos.WeakTopicsResponse;
import com.stackstudy.subject.SubjectRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Banco de questões e questionário (Fase 19). Nada aqui chama a IA nem gasta cota: as questões
 * chegam já geradas e revisadas. Regras:
 *
 * <ul>
 *   <li>Questão = 4 alternativas distintas e exatamente uma correta.
 *   <li>Tentativa: uma questão por vez; a ordem das alternativas é sorteada pelo servidor e a
 *       correção usa o id da alternativa (nunca a posição na tela).
 *   <li>Resposta uma vez só; o gabarito, a explicação e a fonte só aparecem depois dela.
 *   <li>"Refazer só as que errei" e "Criar flashcards dos meus erros" reaproveitam as mesmas
 *       questões, sem IA e sem cota.
 * </ul>
 *
 * Isolamento: tudo pelo usuário logado; questão, tentativa ou item de outro usuário = 404.
 */
@Service
public class QuizService {

  static final int MAX_QUESTIONS_PER_USER = 5000;
  static final int MAX_ITEMS = 50;

  private final QuizRepository repo;
  private final AiService ai;
  private final SubjectRepository subjects;
  private final FlashcardService flashcards;
  private final QuizProperties properties;
  private final Clock clock;
  // Ordem das alternativas: sorteio imprevisível (quem responde não adivinha a posição).
  private final Random random = new SecureRandom();

  public QuizService(
      QuizRepository repo,
      AiService ai,
      SubjectRepository subjects,
      FlashcardService flashcards,
      QuizProperties properties,
      Clock clock) {
    this.repo = repo;
    this.ai = ai;
    this.subjects = subjects;
    this.flashcards = flashcards;
    this.properties = properties;
    this.clock = clock;
  }

  // ---------------------------------------------------------------------------
  // Banco de questões
  // ---------------------------------------------------------------------------

  @Transactional
  public List<QuestionView> saveQuestions(SaveQuestionsRequest request) {
    UUID userId = ai.requireVisible();
    if (request.subjectId() != null && !subjects.existsOwned(request.subjectId(), userId)) {
      throw ApiException.notFound("Subject");
    }
    if (repo.countQuestions(userId) + request.questions().size() > MAX_QUESTIONS_PER_USER) {
      throw new ApiException(ErrorCode.QUIZ_LIMIT_REACHED, "Question bank limit reached");
    }
    String materialName =
        request.materialName() == null ? null : MaterialText.fileName(request.materialName());
    Instant now = clock.instant();
    List<QuestionView> out = new ArrayList<>();
    for (int i = 0; i < request.questions().size(); i++) {
      QuestionInput in = request.questions().get(i);
      String topic = MaterialText.normalizeTopic(in.topic());
      List<String> options = in.options().stream().map(o -> MaterialText.tidy(o)).toList();
      if (topic.isEmpty()) {
        throw ApiException.invalidField("questions[" + i + "].topic", "must not be blank");
      }
      Set<String> keys = new HashSet<>();
      for (String o : options) {
        if (o.isEmpty() || !keys.add(MaterialText.key(o))) {
          throw ApiException.invalidField(
              "questions[" + i + "].options", "must be 4 distinct options");
        }
      }
      QuestionRow q =
          new QuestionRow(
              UUID.randomUUID(),
              request.subjectId(),
              MaterialText.tidy(in.statement()),
              MaterialText.tidy(in.explanation()),
              topic,
              in.difficulty(),
              in.sourceKind(),
              in.sourceNumber(),
              materialName == null || materialName.isEmpty() ? null : materialName,
              null,
              now);
      List<NewOption> rows = new ArrayList<>();
      for (int p = 0; p < 4; p++) {
        rows.add(new NewOption(UUID.randomUUID(), p, options.get(p), p == in.correctIndex()));
      }
      repo.insertQuestion(userId, q, rows);
      out.add(view(q, rows));
    }
    return out;
  }

  /** "Questão com erro": guarda só a marca (o admin vê a contagem, nunca o conteúdo). */
  @Transactional
  public void report(UUID questionId) {
    UUID userId = ai.requireVisible();
    if (repo.markReported(questionId, userId, clock.instant()) == 0) {
      throw ApiException.notFound("Question");
    }
  }

  // ---------------------------------------------------------------------------
  // Tentativas
  // ---------------------------------------------------------------------------

  @Transactional
  public AttemptView createAttempt(List<UUID> questionIds) {
    UUID userId = ai.requireVisible();
    Set<UUID> ids = new LinkedHashSet<>(questionIds);
    if (ids.isEmpty() || ids.size() > MAX_ITEMS) {
      throw ApiException.invalidField("questionIds", "must have 1 to " + MAX_ITEMS + " questions");
    }
    Map<UUID, QuestionRow> found = new LinkedHashMap<>();
    repo.findQuestions(userId, ids).forEach(q -> found.put(q.id(), q));
    if (found.size() != ids.size()) {
      // Alguma é de outro usuário (ou não existe): não revela qual.
      throw ApiException.notFound("Question");
    }
    List<QuestionRow> ordered = ids.stream().map(found::get).toList();
    return startAttempt(userId, null, ordered);
  }

  /** "Refazer só as que errei": as mesmas questões erradas, sem IA e sem cota. */
  @Transactional
  public AttemptView retryWrong(UUID attemptId) {
    UUID userId = ai.requireVisible();
    AttemptRow attempt = findAttempt(attemptId, userId);
    List<QuestionRow> wrong =
        repo.findItems(attempt.id()).stream()
            .filter(i -> Boolean.FALSE.equals(i.correct()))
            .map(ItemRow::question)
            .toList();
    if (wrong.isEmpty()) {
      throw new ApiException(ErrorCode.QUIZ_NOTHING_TO_RETRY, "No wrong answers to retry");
    }
    return startAttempt(userId, attempt.id(), wrong);
  }

  private AttemptView startAttempt(UUID userId, UUID retryOf, List<QuestionRow> questions) {
    Map<UUID, List<OptionRow>> options =
        repo.findOptions(questions.stream().map(QuestionRow::id).toList());
    List<NewItem> items = new ArrayList<>();
    for (int i = 0; i < questions.size(); i++) {
      QuestionRow q = questions.get(i);
      List<UUID> order =
          new ArrayList<>(
              options.getOrDefault(q.id(), List.of()).stream().map(OptionRow::id).toList());
      Collections.shuffle(order, random);
      items.add(
          new NewItem(UUID.randomUUID(), q.id(), i + 1, order.toArray(new UUID[0]), q.topic()));
    }
    UUID id = UUID.randomUUID();
    repo.insertAttempt(id, userId, retryOf, items, clock.instant());
    return load(findAttempt(id, userId));
  }

  @Transactional(readOnly = true)
  public AttemptView getAttempt(UUID attemptId) {
    UUID userId = ai.requireVisible();
    return load(findAttempt(attemptId, userId));
  }

  /**
   * Responde uma questão: a alternativa precisa ser da questão do item (senão 400). Já respondida =
   * 409. Devolve a tentativa com o gabarito, a explicação e a fonte do item.
   */
  @Transactional
  public AttemptView answer(UUID attemptId, AnswerRequest request) {
    UUID userId = ai.requireVisible();
    AttemptRow attempt = findAttempt(attemptId, userId);
    List<ItemRow> items = repo.findItems(attempt.id());
    ItemRow item =
        items.stream()
            .filter(i -> i.id().equals(request.itemId()))
            .findFirst()
            .orElseThrow(() -> ApiException.notFound("Item"));
    if (item.chosenOptionId() != null) {
      throw new ApiException(ErrorCode.QUIZ_ALREADY_ANSWERED, "Question already answered");
    }
    List<OptionRow> options =
        repo.findOptions(List.of(item.question().id()))
            .getOrDefault(item.question().id(), List.of());
    OptionRow chosen =
        options.stream()
            .filter(o -> o.id().equals(request.optionId()))
            .findFirst()
            .orElseThrow(() -> ApiException.invalidField("optionId", "not an option of this item"));
    Instant now = clock.instant();
    if (!repo.answer(item.id(), attempt.id(), chosen.id(), chosen.correct(), now)) {
      throw new ApiException(ErrorCode.QUIZ_ALREADY_ANSWERED, "Question already answered");
    }
    repo.finishIfDone(attempt.id(), now);
    return load(findAttempt(attempt.id(), userId));
  }

  @Transactional(readOnly = true)
  public PageResponse<AttemptSummary> listAttempts(int page, int size) {
    UUID userId = ai.requireVisible();
    long total = repo.countAttempts(userId);
    List<AttemptSummary> items =
        repo.listAttempts(userId, size, page * size).stream().map(QuizService::summary).toList();
    int pages = (int) ((total + size - 1) / size);
    return new PageResponse<>(items, page, size, total, pages, (long) (page + 1) * size < total);
  }

  /**
   * "Criar flashcards dos meus erros": uma carta por questão errada (frente = enunciado, verso = a
   * alternativa correta e a explicação), pelo serviço de flashcards, sem IA e sem cota.
   */
  @Transactional
  public FlashcardsFromErrorsResponse flashcardsFromErrors(UUID attemptId, UUID deckId) {
    UUID userId = ai.requireVisible();
    AttemptRow attempt = findAttempt(attemptId, userId);
    List<ItemRow> wrong =
        repo.findItems(attempt.id()).stream()
            .filter(i -> Boolean.FALSE.equals(i.correct()))
            .toList();
    if (wrong.isEmpty()) {
      throw new ApiException(ErrorCode.QUIZ_NOTHING_TO_RETRY, "No wrong answers");
    }
    Map<UUID, List<OptionRow>> options =
        repo.findOptions(wrong.stream().map(i -> i.question().id()).toList());
    for (ItemRow item : wrong) {
      QuestionRow q = item.question();
      String correct =
          options.getOrDefault(q.id(), List.of()).stream()
              .filter(OptionRow::correct)
              .map(OptionRow::text)
              .findFirst()
              .orElse("");
      String back = correct.isEmpty() ? q.explanation() : correct + "\n\n" + q.explanation();
      flashcards.createCard(
          new FlashcardRequests.CardInput(
              deckId, q.statement(), back, MaterialService.tagsOf(q.topic())));
    }
    return new FlashcardsFromErrorsResponse(deckId, wrong.size());
  }

  /** Acerto por tópico em todas as respostas (base dos "Tópicos fracos" da Fase 20). */
  @Transactional(readOnly = true)
  public List<TopicStat> topicStats() {
    UUID userId = ai.requireVisible();
    return repo.topicStats(userId).stream()
        .map(
            t ->
                new TopicStat(
                    t.topic(), t.answers(), t.correct(), percent(t.correct(), t.answers())))
        .toList();
  }

  // ---------------------------------------------------------------------------
  // Tópicos fracos (Fase 20)
  // ---------------------------------------------------------------------------

  /**
   * Cartão "Tópicos fracos" do Cockpit: até {@code weakLimit} tópicos com menor acerto, só com
   * amostra mínima ({@code weakMinAnswers}) e algum erro. 3 consultas, qualquer volume.
   */
  @Transactional(readOnly = true)
  public WeakTopicsResponse weakTopics() {
    UUID userId = ai.requireVisible();
    List<WeakRow> rows =
        repo.weakTopics(userId, properties.weakMinAnswers(), properties.weakLimit());
    Map<String, String> tagOf = new LinkedHashMap<>();
    rows.forEach(r -> tagOf.put(r.topic(), MaterialText.tagOf(r.topic())));
    Map<String, CardsOfTag> cards = new LinkedHashMap<>();
    repo.cardsOfTags(
            userId, tagOf.values().stream().filter(t -> !t.isEmpty()).collect(Collectors.toSet()))
        .forEach(c -> cards.put(c.tag(), c));
    List<WeakTopic> items =
        rows.stream()
            .map(
                r -> {
                  String tag = tagOf.get(r.topic());
                  CardsOfTag c = tag.isEmpty() ? null : cards.get(tag);
                  return new WeakTopic(
                      r.subjectId(),
                      r.subjectName(),
                      r.subjectColor(),
                      r.topic(),
                      r.answers(),
                      r.correct(),
                      percent(r.correct(), r.answers()),
                      r.questionCount(),
                      tag,
                      c == null ? 0 : c.total(),
                      c == null ? null : c.deckId());
                })
            .toList();
    boolean hasAnswers = !items.isEmpty() || repo.hasAnswers(userId);
    return new WeakTopicsResponse(properties.weakMinAnswers(), hasAnswers, items);
  }

  /**
   * "Refazer questões deste tópico": nova tentativa com questões do banco desse tópico e matéria
   * (as erradas primeiro), sem IA e sem cota. Sem nenhuma questão = 404 (como tópico inexistente).
   */
  @Transactional
  public AttemptView retryTopic(TopicRetryRequest request) {
    UUID userId = ai.requireVisible();
    String topic = MaterialText.normalizeTopic(request.topic());
    List<QuestionRow> questions =
        topic.isEmpty()
            ? List.of()
            : repo.questionsOfTopic(userId, request.subjectId(), topic, properties.topicRetryMax());
    if (questions.isEmpty()) {
      throw ApiException.notFound("Topic");
    }
    return startAttempt(userId, null, questions);
  }

  /**
   * Tópicos das questões de uma matéria do usuário, com acerto e se é fraco (abaixo de {@code
   * weakBelowPercent} com amostra mínima). Matéria de outro usuário = 404.
   */
  @Transactional(readOnly = true)
  public List<SubjectTopic> topicsOfSubject(UUID userId, UUID subjectId, int limit) {
    if (!subjects.existsOwned(subjectId, userId)) {
      throw ApiException.notFound("Subject");
    }
    return repo.topicsOfSubject(userId, subjectId, limit).stream()
        .map(
            r -> {
              Integer accuracy = r.answers() == 0 ? null : percent(r.correct(), r.answers());
              boolean weak =
                  accuracy != null
                      && r.answers() >= properties.weakMinAnswers()
                      && accuracy < properties.weakBelowPercent();
              return new SubjectTopic(r.topic(), r.answers(), accuracy, weak);
            })
        .toList();
  }

  // ---------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------

  private AttemptRow findAttempt(UUID id, UUID userId) {
    return repo.findAttempt(id, userId).orElseThrow(() -> ApiException.notFound("Attempt"));
  }

  /** Tentativa completa em 3 consultas (tentativa, itens com questões, alternativas). */
  private AttemptView load(AttemptRow attempt) {
    List<ItemRow> items = repo.findItems(attempt.id());
    Map<UUID, List<OptionRow>> options =
        repo.findOptions(items.stream().map(i -> i.question().id()).distinct().toList());
    List<ItemView> views = new ArrayList<>();
    Map<String, int[]> byTopic = new LinkedHashMap<>();
    int answered = 0;
    int correct = 0;
    for (ItemRow item : items) {
      views.add(itemView(item, options.getOrDefault(item.question().id(), List.of())));
      if (item.chosenOptionId() != null) {
        answered++;
        int[] score = byTopic.computeIfAbsent(item.topic(), k -> new int[2]);
        score[0]++;
        if (Boolean.TRUE.equals(item.correct())) {
          correct++;
          score[1]++;
        }
      }
    }
    List<TopicScore> topics = new ArrayList<>();
    byTopic.forEach((topic, s) -> topics.add(new TopicScore(topic, s[0], s[1])));
    return new AttemptView(
        attempt.id(),
        attempt.retryOf(),
        attempt.createdAt(),
        attempt.finishedAt(),
        attempt.total(),
        answered,
        correct,
        attempt.finishedAt() == null ? null : percent(correct, attempt.total()),
        views,
        topics);
  }

  /** Item na ordem sorteada; gabarito, explicação e fonte só depois da resposta. */
  static ItemView itemView(ItemRow item, List<OptionRow> options) {
    Map<UUID, OptionRow> byId = new LinkedHashMap<>();
    options.forEach(o -> byId.put(o.id(), o));
    List<OptionView> shown = new ArrayList<>();
    for (UUID id : item.optionOrder()) {
      OptionRow o = byId.get(id);
      if (o != null) {
        shown.add(new OptionView(o.id(), o.text()));
      }
    }
    QuestionRow q = item.question();
    boolean answered = item.chosenOptionId() != null;
    UUID correctId =
        answered
            ? options.stream()
                .filter(OptionRow::correct)
                .map(OptionRow::id)
                .findFirst()
                .orElse(null)
            : null;
    return new ItemView(
        item.id(),
        item.position(),
        q.id(),
        q.statement(),
        item.topic(),
        q.difficulty(),
        shown,
        answered,
        item.chosenOptionId(),
        item.correct(),
        correctId,
        answered ? q.explanation() : null,
        answered ? new SourceView(q.sourceKind(), q.sourceNumber(), q.materialName()) : null,
        q.reportedAt() != null);
  }

  private static QuestionView view(QuestionRow q, List<NewOption> options) {
    return new QuestionView(
        q.id(),
        q.subjectId(),
        q.statement(),
        options.stream().map(o -> new OptionView(o.id(), o.text())).toList(),
        options.stream().filter(NewOption::correct).map(NewOption::id).findFirst().orElse(null),
        q.explanation(),
        q.topic(),
        q.difficulty(),
        new SourceView(q.sourceKind(), q.sourceNumber(), q.materialName()),
        q.createdAt());
  }

  private static AttemptSummary summary(AttemptCounts c) {
    AttemptRow a = c.attempt();
    return new AttemptSummary(
        a.id(),
        a.retryOf(),
        a.createdAt(),
        a.finishedAt(),
        a.total(),
        c.answered(),
        c.correct(),
        a.finishedAt() == null ? null : percent(c.correct(), a.total()));
  }

  /** Percentual inteiro, meio para cima. */
  static int percent(int part, int total) {
    return total <= 0 ? 0 : (int) Math.round(part * 100.0 / total);
  }
}
