package com.stackstudy.quiz;

import com.stackstudy.common.web.PageResponse;
import com.stackstudy.quiz.dto.QuizDtos.AnswerRequest;
import com.stackstudy.quiz.dto.QuizDtos.AttemptSummary;
import com.stackstudy.quiz.dto.QuizDtos.AttemptView;
import com.stackstudy.quiz.dto.QuizDtos.CreateAttemptRequest;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsRequest;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsResponse;
import com.stackstudy.quiz.dto.QuizDtos.QuestionView;
import com.stackstudy.quiz.dto.QuizDtos.SaveQuestionsRequest;
import com.stackstudy.quiz.dto.QuizDtos.TopicRetryRequest;
import com.stackstudy.quiz.dto.QuizDtos.TopicStat;
import com.stackstudy.quiz.dto.QuizDtos.WeakTopicsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Banco de questões e questionário (Fase 19). Nenhuma rota daqui chama a IA nem gasta cota. Como o
 * resto de {@code /api/ai/**}, responde 404 com a IA desligada para o usuário (os dados ficam
 * guardados e saem em "Exportar meus dados").
 */
@RestController
@RequestMapping("/api/ai/quiz")
@Tag(name = "AI quiz")
public class QuizController {

  private final QuizService quiz;

  public QuizController(QuizService quiz) {
    this.quiz = quiz;
  }

  @PostMapping("/questions")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Save reviewed questions to the question bank")
  public List<QuestionView> save(@Valid @RequestBody SaveQuestionsRequest request) {
    return quiz.saveQuestions(request);
  }

  @PostMapping("/questions/{id}/report")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Flag a question as wrong (admins see only the count)")
  public void report(@PathVariable UUID id) {
    quiz.report(id);
  }

  @PostMapping("/attempts")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Start a quiz with questions from the bank (shuffled options)")
  public AttemptView create(@Valid @RequestBody CreateAttemptRequest request) {
    return quiz.createAttempt(request.questionIds());
  }

  @GetMapping("/attempts")
  @Operation(summary = "Attempt history (newest first)")
  public PageResponse<AttemptSummary> list(
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    return quiz.listAttempts(page, size);
  }

  @GetMapping("/attempts/{id}")
  @Operation(summary = "One attempt: progress, items (answer key only after answering), result")
  public AttemptView get(@PathVariable UUID id) {
    return quiz.getAttempt(id);
  }

  @PostMapping("/attempts/{id}/answers")
  @Operation(summary = "Answer one question by option id; returns the feedback")
  public AttemptView answer(@PathVariable UUID id, @Valid @RequestBody AnswerRequest request) {
    return quiz.answer(id, request);
  }

  @PostMapping("/attempts/{id}/retry")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Retry only the wrong questions (same questions, no AI, no quota)")
  public AttemptView retry(@PathVariable UUID id) {
    return quiz.retryWrong(id);
  }

  @PostMapping("/attempts/{id}/flashcards")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Create flashcards from the wrong answers (no AI, no quota)")
  public FlashcardsFromErrorsResponse flashcards(
      @PathVariable UUID id, @Valid @RequestBody FlashcardsFromErrorsRequest request) {
    return quiz.flashcardsFromErrors(id, request.deckId());
  }

  @GetMapping("/topics")
  @Operation(summary = "Accuracy per topic across all answers")
  public List<TopicStat> topics() {
    return quiz.topicStats();
  }

  @GetMapping("/weak-topics")
  @Operation(summary = "Topics with the lowest accuracy (minimum sample; for the Cockpit card)")
  public WeakTopicsResponse weakTopics() {
    return quiz.weakTopics();
  }

  @PostMapping("/topics/retry")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Start a quiz with saved questions of one topic (no AI, no quota)")
  public AttemptView retryTopic(@Valid @RequestBody TopicRetryRequest request) {
    return quiz.retryTopic(request);
  }
}
