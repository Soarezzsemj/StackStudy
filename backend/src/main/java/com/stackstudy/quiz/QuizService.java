package com.stackstudy.quiz;

import com.stackstudy.ai.AiService;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.error.RateLimitedException;
import com.stackstudy.common.security.RateLimiter;
import com.stackstudy.common.web.PageResponse;
import com.stackstudy.flashcard.FlashcardService;
import com.stackstudy.flashcard.dto.FlashcardRequests;
import com.stackstudy.material.MaterialService;
import com.stackstudy.material.MaterialText;
import com.stackstudy.quiz.QuizRepository.AttemptCounts;
import com.stackstudy.quiz.QuizRepository.AttemptRow;
import com.stackstudy.quiz.QuizRepository.CardsOfTag;
import com.stackstudy.quiz.QuizRepository.ItemRow;
import com.stackstudy.quiz.QuizRepository.LastRow;
import com.stackstudy.quiz.QuizRepository.MonthRow;
import com.stackstudy.quiz.QuizRepository.NewItem;
import com.stackstudy.quiz.QuizRepository.NewOption;
import com.stackstudy.quiz.QuizRepository.OptionRow;
import com.stackstudy.quiz.QuizRepository.QuestionRow;
import com.stackstudy.quiz.QuizRepository.QuizRow;
import com.stackstudy.quiz.QuizRepository.WeakRow;
import com.stackstudy.quiz.dto.QuizDtos.AnswerRequest;
import com.stackstudy.quiz.dto.QuizDtos.AttemptSummary;
import com.stackstudy.quiz.dto.QuizDtos.AttemptView;
import com.stackstudy.quiz.dto.QuizDtos.CreateQuizRequest;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsResponse;
import com.stackstudy.quiz.dto.QuizDtos.ItemView;
import com.stackstudy.quiz.dto.QuizDtos.LastAttempt;
import com.stackstudy.quiz.dto.QuizDtos.ManualQuestionInput;
import com.stackstudy.quiz.dto.QuizDtos.OptionView;
import com.stackstudy.quiz.dto.QuizDtos.QuestionInput;
import com.stackstudy.quiz.dto.QuizDtos.QuestionView;
import com.stackstudy.quiz.dto.QuizDtos.QuizCard;
import com.stackstudy.quiz.dto.QuizDtos.QuizStats;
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
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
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
  private final RateLimiter limiter;
  private final Clock clock;
  // Ordem das alternativas: sorteio imprevisível (quem responde não adivinha a posição).
  private final Random random = new SecureRandom();

  public QuizService(
      QuizRepository repo,
      AiService ai,
      SubjectRepository subjects,
      FlashcardService flashcards,
      QuizProperties properties,
      RateLimiter limiter,
      Clock clock) {
    this.repo = repo;
    this.ai = ai;
    this.subjects = subjects;
    this.flashcards = flashcards;
    this.properties = properties;
    this.limiter = limiter;
    this.clock = clock;
  }

  // ---------------------------------------------------------------------------
  // Banco de questões
  // ---------------------------------------------------------------------------

  @Transactional
  public List<QuestionView> saveQuestions(SaveQuestionsRequest request) {
    return saveQuestionsFor(ai.requireVisible(), request);
  }

  @Transactional
  public List<QuestionView> saveQuestionsFor(UUID userId, SaveQuestionsRequest request) {
    if (request.subjectId() != null && !subjects.existsOwned(request.subjectId(), userId)) {
      throw ApiException.notFound("Subject");
    }
    if (repo.countQuestions(userId) + request.questions().size() > MAX_QUESTIONS_PER_USER) {
      throw new ApiException(ErrorCode.QUIZ_LIMIT_REACHED, "Question bank limit reached");
    }
    String materialName =
        request.materialName() == null ? null : MaterialText.fileName(request.materialName());
    Instant now = clock.instant();
    // Cada gravação vira um questionário (título: o dado, senão o nome do material).
    UUID quizId = UUID.randomUUID();
    String title = tidyTitle(request.title() != null ? request.title() : materialName);
    repo.insertQuiz(quizId, userId, request.subjectId(), title, "AI", now);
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
              now,
              quizId);
      List<NewOption> rows = new ArrayList<>();
      for (int p = 0; p < 4; p++) {
        rows.add(new NewOption(UUID.randomUUID(), p, options.get(p), p == in.correctIndex()));
      }
      repo.insertQuestion(userId, q, rows, i);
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
    return createAttemptFor(ai.requireVisible(), questionIds);
  }

  @Transactional
  public AttemptView createAttemptFor(UUID userId, List<UUID> questionIds) {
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
    return retryWrongFor(ai.requireVisible(), attemptId);
  }

  @Transactional
  public AttemptView retryWrongFor(UUID userId, UUID attemptId) {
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
    // O questionário da tentativa é o da primeira questão (misturas, como "revisar erros", também).
    repo.insertAttempt(id, userId, questions.get(0).quizId(), retryOf, items, clock.instant());
    return load(findAttempt(id, userId), userId);
  }

  @Transactional(readOnly = true)
  public AttemptView getAttempt(UUID attemptId) {
    return getAttemptFor(ai.requireVisible(), attemptId);
  }

  @Transactional(readOnly = true)
  public AttemptView getAttemptFor(UUID userId, UUID attemptId) {
    return load(findAttempt(attemptId, userId), userId);
  }

  /**
   * Responde uma questão: a alternativa precisa ser da questão do item (senão 400). Já respondida =
   * 409. Devolve a tentativa com o gabarito, a explicação e a fonte do item.
   */
  @Transactional
  public AttemptView answer(UUID attemptId, AnswerRequest request) {
    return answerFor(ai.requireVisible(), attemptId, request);
  }

  @Transactional
  public AttemptView answerFor(UUID userId, UUID attemptId, AnswerRequest request) {
    AttemptRow attempt = findAttempt(attemptId, userId);
    if (attempt.finishedAt() != null) {
      throw new ApiException(ErrorCode.QUIZ_ALREADY_ANSWERED, "Attempt already finished");
    }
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
    if (request.elapsedSeconds() != null) {
      repo.touchElapsed(attempt.id(), request.elapsedSeconds());
    }
    repo.finishIfDone(attempt.id(), now);
    return load(findAttempt(attempt.id(), userId), userId);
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
    return flashcardsFromErrorsFor(ai.requireVisible(), attemptId, deckId);
  }

  @Transactional
  public FlashcardsFromErrorsResponse flashcardsFromErrorsFor(
      UUID userId, UUID attemptId, UUID deckId) {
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
  // Questionários (Fase 27): tudo do usuário logado, sem exigir IA (o manual não usa IA)
  // ---------------------------------------------------------------------------

  /** Limite de escritas por minuto e por usuário nas rotas novas (como cadernos e IA). */
  private void throttle(UUID userId) {
    RateLimiter.Decision d =
        limiter.acquire(
            "quiz-write:" + userId, properties.writesPerMinute(), Duration.ofMinutes(1));
    if (!d.allowed()) {
      throw new RateLimitedException(d.retryAfterSeconds());
    }
  }

  /** Texto puro: recusa `<` e `>` (como Roadmaps e Salas) e tira controles. */
  static String plain(String field, String value) {
    if (value == null) {
      return null;
    }
    if (value.indexOf('<') >= 0 || value.indexOf('>') >= 0) {
      throw ApiException.invalidField(field, "must be plain text (no HTML)");
    }
    return value;
  }

  /** Questionário escrito à mão: não usa IA nem cota. */
  @Transactional
  public QuizCard createManualQuiz(UUID userId, CreateQuizRequest request) {
    throttle(userId);
    plain("title", request.title());
    for (int i = 0; i < request.questions().size(); i++) {
      ManualQuestionInput q = request.questions().get(i);
      String at = "questions[" + i + "].";
      plain(at + "statement", q.statement());
      plain(at + "explanation", q.explanation());
      plain(at + "topic", q.topic());
      for (String o : q.options()) {
        plain(at + "options", o);
      }
    }
    if (request.subjectId() != null && !subjects.existsOwned(request.subjectId(), userId)) {
      throw ApiException.notFound("Subject");
    }
    if (repo.countQuestions(userId) + request.questions().size() > MAX_QUESTIONS_PER_USER) {
      throw new ApiException(ErrorCode.QUIZ_LIMIT_REACHED, "Question bank limit reached");
    }
    String title = tidyTitle(request.title());
    if (title == null) {
      throw ApiException.invalidField("title", "must not be blank");
    }
    Instant now = clock.instant();
    UUID quizId = UUID.randomUUID();
    List<Object[]> prepared = new ArrayList<>();
    for (int i = 0; i < request.questions().size(); i++) {
      ManualQuestionInput in = request.questions().get(i);
      String statement = MaterialText.tidy(in.statement());
      List<String> options = in.options().stream().map(o -> MaterialText.tidy(o)).toList();
      Set<String> keys = new HashSet<>();
      for (String o : options) {
        if (o.isEmpty() || !keys.add(MaterialText.key(o))) {
          throw ApiException.invalidField(
              "questions[" + i + "].options", "must be 4 distinct options");
        }
      }
      if (statement.isEmpty()) {
        throw ApiException.invalidField("questions[" + i + "].statement", "must not be blank");
      }
      prepared.add(new Object[] {statement, options, in});
    }
    repo.insertQuiz(quizId, userId, request.subjectId(), title, "MANUAL", now);
    for (int i = 0; i < prepared.size(); i++) {
      Object[] row = prepared.get(i);
      @SuppressWarnings("unchecked")
      List<String> options = (List<String>) row[1];
      ManualQuestionInput in = (ManualQuestionInput) row[2];
      String topic = in.topic() == null ? "" : MaterialText.normalizeTopic(in.topic());
      QuestionRow q =
          new QuestionRow(
              UUID.randomUUID(),
              request.subjectId(),
              (String) row[0],
              in.explanation() == null ? "" : MaterialText.tidy(in.explanation()),
              topic,
              com.stackstudy.material.Difficulty.MEDIUM,
              null,
              null,
              null,
              null,
              now,
              quizId);
      List<NewOption> rows = new ArrayList<>();
      for (int p = 0; p < 4; p++) {
        rows.add(new NewOption(UUID.randomUUID(), p, options.get(p), p == in.correctIndex()));
      }
      repo.insertQuestion(userId, q, rows, i);
    }
    return getQuiz(userId, quizId);
  }

  @Transactional(readOnly = true)
  public List<QuizCard> listQuizzes(UUID userId, UUID subjectId) {
    List<QuizRow> rows = repo.listQuizzes(userId, subjectId);
    List<UUID> ids = rows.stream().map(QuizRow::id).toList();
    Map<UUID, LastRow> last = repo.lastAttempts(userId, ids);
    Map<UUID, UUID> progress = repo.inProgress(userId, ids);
    return rows.stream().map(r -> card(r, last.get(r.id()), progress.get(r.id()))).toList();
  }

  @Transactional(readOnly = true)
  public QuizCard getQuiz(UUID userId, UUID quizId) {
    QuizRow row = repo.findQuiz(quizId, userId).orElseThrow(() -> ApiException.notFound("Quiz"));
    return card(
        row,
        repo.lastAttempts(userId, List.of(quizId)).get(quizId),
        repo.inProgress(userId, List.of(quizId)).get(quizId));
  }

  @Transactional(readOnly = true)
  public List<AttemptSummary> quizAttempts(UUID userId, UUID quizId) {
    repo.findQuiz(quizId, userId).orElseThrow(() -> ApiException.notFound("Quiz"));
    return repo.attemptsOfQuiz(userId, quizId, 30).stream().map(QuizService::summary).toList();
  }

  /** Números do topo da lista: o mês é o do fuso informado; sem respostas, sem acerto médio. */
  @Transactional(readOnly = true)
  public QuizStats quizStats(UUID userId, ZoneId zone) {
    LocalDate first = LocalDate.now(clock.withZone(zone)).withDayOfMonth(1);
    MonthRow month =
        repo.answersBetween(
            userId,
            first.atStartOfDay(zone).toInstant(),
            first.plusMonths(1).atStartOfDay(zone).toInstant());
    Integer accuracy = month.answered() == 0 ? null : percent(month.correct(), month.answered());
    return new QuizStats(month.answered(), accuracy, repo.countWrongQuestions(userId));
  }

  /** Nova tentativa com todas as questões do questionário (até 50), na ordem dele. */
  @Transactional
  public AttemptView startQuizAttempt(UUID userId, UUID quizId) {
    throttle(userId);
    repo.findQuiz(quizId, userId).orElseThrow(() -> ApiException.notFound("Quiz"));
    List<QuestionRow> questions = repo.questionsOfQuiz(userId, quizId);
    if (questions.isEmpty()) {
      throw ApiException.notFound("Quiz");
    }
    return startAttempt(
        userId, null, questions.size() > MAX_ITEMS ? questions.subList(0, MAX_ITEMS) : questions);
  }

  /** "Revisar erros": as questões cuja última resposta foi errada, em uma nova tentativa. */
  @Transactional
  public AttemptView reviewErrors(UUID userId) {
    throttle(userId);
    List<QuestionRow> wrong = repo.wrongQuestions(userId, MAX_ITEMS);
    if (wrong.isEmpty()) {
      throw new ApiException(ErrorCode.QUIZ_NOTHING_TO_RETRY, "No wrong answers to review");
    }
    return startAttempt(userId, null, wrong);
  }

  /** Termina a tentativa mesmo com questões em branco; guarda o tempo. Idempotente. */
  @Transactional
  public AttemptView finishAttempt(UUID userId, UUID attemptId, Integer elapsedSeconds) {
    throttle(userId);
    AttemptRow attempt = findAttempt(attemptId, userId);
    if (elapsedSeconds != null && attempt.finishedAt() == null) {
      repo.touchElapsed(attempt.id(), elapsedSeconds);
    }
    repo.finish(attempt.id(), clock.instant());
    return load(findAttempt(attempt.id(), userId), userId);
  }

  /** "Marcar para revisar" um item de uma tentativa em andamento. */
  @Transactional
  public AttemptView setFlag(UUID userId, UUID attemptId, UUID itemId, boolean flagged) {
    throttle(userId);
    AttemptRow attempt = findAttempt(attemptId, userId);
    if (!repo.setFlag(itemId, attempt.id(), flagged)) {
      throw ApiException.notFound("Item");
    }
    return load(findAttempt(attempt.id(), userId), userId);
  }

  private static QuizCard card(QuizRow r, LastRow last, UUID inProgress) {
    return new QuizCard(
        r.id(),
        r.title(),
        r.subjectId(),
        r.subjectName(),
        r.subjectColor(),
        r.origin(),
        r.questionCount(),
        r.createdAt(),
        last == null
            ? null
            : new LastAttempt(
                last.attemptId(),
                last.finishedAt(),
                last.total(),
                last.correct(),
                percent(last.correct(), last.total())),
        inProgress);
  }

  // ---------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------

  private AttemptRow findAttempt(UUID id, UUID userId) {
    return repo.findAttempt(id, userId).orElseThrow(() -> ApiException.notFound("Attempt"));
  }

  /** Tentativa completa em 3 consultas (tentativa, itens com questões, alternativas). */
  private AttemptView load(AttemptRow attempt) {
    return load(attempt, null);
  }

  private AttemptView load(AttemptRow attempt, UUID userIdForPrevious) {
    boolean finished = attempt.finishedAt() != null;
    List<ItemRow> items = repo.findItems(attempt.id());
    Map<UUID, List<OptionRow>> options =
        repo.findOptions(items.stream().map(i -> i.question().id()).distinct().toList());
    List<ItemView> views = new ArrayList<>();
    Map<String, int[]> byTopic = new LinkedHashMap<>();
    int answered = 0;
    int correct = 0;
    for (ItemRow item : items) {
      views.add(itemView(item, options.getOrDefault(item.question().id(), List.of()), finished));
      if (item.chosenOptionId() != null) {
        answered++;
        boolean right = Boolean.TRUE.equals(item.correct());
        if (right) {
          correct++;
        }
        if (!item.topic().isEmpty()) {
          int[] score = byTopic.computeIfAbsent(item.topic(), k -> new int[2]);
          score[0]++;
          if (right) {
            score[1]++;
          }
        }
      }
    }
    List<TopicScore> topics = new ArrayList<>();
    byTopic.forEach((topic, s) -> topics.add(new TopicScore(topic, s[0], s[1])));
    String quizTitle = null;
    Integer previous = null;
    if (attempt.quizId() != null && userIdForPrevious != null) {
      quizTitle =
          repo.findQuiz(attempt.quizId(), userIdForPrevious).map(QuizRow::title).orElse(null);
      if (finished && attempt.retryOf() == null) {
        previous =
            repo.previousScore(
                    userIdForPrevious, attempt.quizId(), attempt.id(), attempt.createdAt())
                .map(sc -> percent(sc[0], sc[1]))
                .orElse(null);
      }
    }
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
        topics,
        attempt.quizId(),
        quizTitle,
        attempt.elapsedSeconds(),
        previous);
  }

  /** Item na ordem sorteada; gabarito, explicação e fonte só depois da resposta. */
  static ItemView itemView(ItemRow item, List<OptionRow> options) {
    return itemView(item, options, false);
  }

  /** {@code reveal}: tentativa terminada mostra gabarito e explicação até das em branco. */
  static ItemView itemView(ItemRow item, List<OptionRow> options, boolean reveal) {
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
    boolean show = answered || reveal;
    UUID correctId =
        show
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
        show ? q.explanation() : null,
        show ? sourceOf(q) : null,
        q.reportedAt() != null,
        item.flagged());
  }

  /** Fonte da questão; a escrita à mão não tem. */
  private static SourceView sourceOf(QuestionRow q) {
    return q.sourceKind() == null
        ? null
        : new SourceView(q.sourceKind(), q.sourceNumber(), q.materialName());
  }

  private static String tidyTitle(String raw) {
    if (raw == null) {
      return null;
    }
    String t = MaterialText.tidy(raw);
    return t.isEmpty() ? null : (t.length() > 160 ? t.substring(0, 160) : t);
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
        sourceOf(q),
        q.createdAt(),
        q.quizId());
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
