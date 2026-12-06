package com.stackstudy.quiz;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.quiz.dto.QuizDtos.AnswerRequest;
import com.stackstudy.quiz.dto.QuizDtos.AttemptSummary;
import com.stackstudy.quiz.dto.QuizDtos.AttemptView;
import com.stackstudy.quiz.dto.QuizDtos.CreateQuizRequest;
import com.stackstudy.quiz.dto.QuizDtos.FinishRequest;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsRequest;
import com.stackstudy.quiz.dto.QuizDtos.FlashcardsFromErrorsResponse;
import com.stackstudy.quiz.dto.QuizDtos.QuizCard;
import com.stackstudy.quiz.dto.QuizDtos.QuizStats;
import com.stackstudy.quiz.dto.QuizDtos.SetFlagRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Questionários como área própria (Fase 27). Só pede login: o questionário escrito à mão não usa
 * IA, então estas rotas não dependem de a IA estar ligada. Tudo é do usuário logado; recurso de
 * outro usuário = 404. A geração por IA continua em {@code /api/ai/**} (e grava o questionário ao
 * salvar).
 */
@RestController
@RequestMapping("/api/quizzes")
@Tag(name = "Quizzes")
public class QuizzesController {

  private final QuizService quiz;
  private final CurrentUser currentUser;

  public QuizzesController(QuizService quiz, CurrentUser currentUser) {
    this.quiz = quiz;
    this.currentUser = currentUser;
  }

  @GetMapping
  @Operation(summary = "List my quizzes (optional subject filter) with the last attempt")
  public List<QuizCard> list(@RequestParam(required = false) UUID subjectId) {
    return quiz.listQuizzes(currentUser.id(), subjectId);
  }

  @GetMapping("/stats")
  @Operation(summary = "Answered this month, average accuracy and questions to review")
  public QuizStats stats(@RequestParam(required = false) String tz) {
    return quiz.quizStats(currentUser.id(), zone(tz));
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Create a quiz by hand (no AI, no quota)")
  public QuizCard create(@Valid @RequestBody CreateQuizRequest request) {
    return quiz.createManualQuiz(currentUser.id(), request);
  }

  @GetMapping("/{id}")
  @Operation(summary = "One quiz")
  public QuizCard get(@PathVariable UUID id) {
    return quiz.getQuiz(currentUser.id(), id);
  }

  @GetMapping("/{id}/attempts")
  @Operation(summary = "Attempts of one quiz (newest first)")
  public List<AttemptSummary> attempts(@PathVariable UUID id) {
    return quiz.quizAttempts(currentUser.id(), id);
  }

  @PostMapping("/{id}/attempts")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Start an attempt with all the questions of the quiz")
  public AttemptView start(@PathVariable UUID id) {
    return quiz.startQuizAttempt(currentUser.id(), id);
  }

  @PostMapping("/review-errors")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Start an attempt with the questions last answered wrongly")
  public AttemptView reviewErrors() {
    return quiz.reviewErrors(currentUser.id());
  }

  @GetMapping("/attempts/{attemptId}")
  @Operation(summary = "One attempt (answer key only after answering or finishing)")
  public AttemptView attempt(@PathVariable UUID attemptId) {
    return quiz.getAttemptFor(currentUser.id(), attemptId);
  }

  @PostMapping("/attempts/{attemptId}/answers")
  @Operation(summary = "Answer one question by option id")
  public AttemptView answer(
      @PathVariable UUID attemptId, @Valid @RequestBody AnswerRequest request) {
    return quiz.answerFor(currentUser.id(), attemptId, request);
  }

  @PostMapping("/attempts/{attemptId}/finish")
  @Operation(summary = "Finish the attempt, leaving unanswered questions blank")
  public AttemptView finish(
      @PathVariable UUID attemptId, @Valid @RequestBody(required = false) FinishRequest request) {
    return quiz.finishAttempt(
        currentUser.id(), attemptId, request == null ? null : request.elapsedSeconds());
  }

  @PutMapping("/attempts/{attemptId}/flag")
  @Operation(summary = "Mark or unmark a question to review")
  public AttemptView flag(
      @PathVariable UUID attemptId, @Valid @RequestBody SetFlagRequest request) {
    return quiz.setFlag(currentUser.id(), attemptId, request.itemId(), request.flagged());
  }

  @PostMapping("/attempts/{attemptId}/retry")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Retry only the wrong questions (no AI, no quota)")
  public AttemptView retry(@PathVariable UUID attemptId) {
    return quiz.retryWrongFor(currentUser.id(), attemptId);
  }

  @PostMapping("/attempts/{attemptId}/flashcards")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Create flashcards from the wrong answers (no AI, no quota)")
  public FlashcardsFromErrorsResponse flashcards(
      @PathVariable UUID attemptId, @Valid @RequestBody FlashcardsFromErrorsRequest request) {
    return quiz.flashcardsFromErrorsFor(currentUser.id(), attemptId, request.deckId());
  }

  private static ZoneId zone(String tz) {
    if (tz == null || tz.isBlank()) {
      return ZoneId.of("UTC");
    }
    try {
      return ZoneId.of(tz);
    } catch (DateTimeException ex) {
      throw ApiException.invalidField("tz", "must be an IANA time zone");
    }
  }
}
