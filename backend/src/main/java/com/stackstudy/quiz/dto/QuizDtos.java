package com.stackstudy.quiz.dto;

import com.stackstudy.material.Difficulty;
import com.stackstudy.material.MaterialKind.SourceKind;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** DTOs do banco de questões e do questionário (Fase 19). */
public final class QuizDtos {

  private QuizDtos() {}

  // ---------------------------------------------------------------------------
  // Banco de questões
  // ---------------------------------------------------------------------------

  /** "Salvar questões": as revisadas pelo estudante (até 50 por vez). */
  public record SaveQuestionsRequest(
      UUID subjectId,
      @Size(max = 160) String materialName,
      @Size(max = 160) String title,
      @NotEmpty @Size(max = 50) List<@Valid @NotNull QuestionInput> questions) {}

  public record QuestionInput(
      @NotBlank @Size(max = 1000) String statement,
      @NotNull @Size(min = 4, max = 4) List<@NotBlank @Size(max = 500) String> options,
      @NotNull @Min(0) @Max(3) Integer correctIndex,
      @NotBlank @Size(max = 1500) String explanation,
      @NotBlank @Size(max = 80) String topic,
      @NotNull SourceKind sourceKind,
      @NotNull @Min(1) @Max(100000) Integer sourceNumber,
      @NotNull Difficulty difficulty) {}

  public record OptionView(UUID id, String text) {}

  /** Questão salva (com a correta; é do próprio usuário, fora de um questionário). */
  public record QuestionView(
      UUID id,
      UUID subjectId,
      String statement,
      List<OptionView> options,
      UUID correctOptionId,
      String explanation,
      String topic,
      Difficulty difficulty,
      SourceView source,
      Instant createdAt,
      UUID quizId) {}

  /** Fonte da questão; {@code null} na questão escrita à mão. */
  public record SourceView(SourceKind kind, Integer number, String materialName) {}

  // ---------------------------------------------------------------------------
  // Tentativas
  // ---------------------------------------------------------------------------

  /** Novo questionário com questões do banco (1 a 50; repetidas contam uma vez). */
  public record CreateAttemptRequest(@NotEmpty @Size(max = 50) List<@NotNull UUID> questionIds) {}

  public record AnswerRequest(
      @NotNull UUID itemId, @NotNull UUID optionId, @Min(0) @Max(86400) Integer elapsedSeconds) {}

  public record FlashcardsFromErrorsRequest(@NotNull UUID deckId) {}

  public record FlashcardsFromErrorsResponse(UUID deckId, int created) {}

  /**
   * Uma questão da tentativa. As alternativas vêm na ordem sorteada pelo servidor. Antes da
   * resposta: sem gabarito, explicação nem fonte; depois: tudo.
   */
  public record ItemView(
      UUID id,
      int position,
      UUID questionId,
      String statement,
      String topic,
      Difficulty difficulty,
      List<OptionView> options,
      boolean answered,
      UUID chosenOptionId,
      Boolean correct,
      UUID correctOptionId,
      String explanation,
      SourceView source,
      boolean reported,
      boolean flagged) {}

  public record TopicScore(String topic, int answered, int correct) {}

  /** Tentativa completa: progresso, itens e (ao terminar) nota e acertos por tópico. */
  public record AttemptView(
      UUID id,
      UUID retryOf,
      Instant createdAt,
      Instant finishedAt,
      int total,
      int answered,
      int correct,
      Integer scorePercent,
      List<ItemView> items,
      List<TopicScore> byTopic,
      UUID quizId,
      String quizTitle,
      int elapsedSeconds,
      Integer previousScorePercent) {}

  // ---------------------------------------------------------------------------
  // Questionários (Fase 27)
  // ---------------------------------------------------------------------------

  /** Questão escrita à mão: tema e explicação opcionais. */
  public record ManualQuestionInput(
      @NotBlank @Size(max = 1000) String statement,
      @NotNull @Size(min = 4, max = 4) List<@NotBlank @Size(max = 500) String> options,
      @NotNull @Min(0) @Max(3) Integer correctIndex,
      @Size(max = 1500) String explanation,
      @Size(max = 80) String topic) {}

  public record CreateQuizRequest(
      @NotBlank @Size(max = 160) String title,
      UUID subjectId,
      @NotEmpty @Size(max = 50) List<@Valid @NotNull ManualQuestionInput> questions) {}

  public record SetFlagRequest(@NotNull UUID itemId, boolean flagged) {}

  public record FinishRequest(@Min(0) @Max(86400) Integer elapsedSeconds) {}

  /** Última tentativa terminada do questionário. */
  public record LastAttempt(
      UUID id, Instant finishedAt, int total, int correct, int scorePercent) {}

  /** Cartão da lista; {@code title} nulo = sem título (a tela traduz). */
  public record QuizCard(
      UUID id,
      String title,
      UUID subjectId,
      String subjectName,
      String subjectColor,
      String origin,
      int questionCount,
      Instant createdAt,
      LastAttempt lastAttempt,
      UUID inProgressAttemptId) {}

  /** Números do topo da lista; {@code accuracyPercent} nulo = sem respostas no mês. */
  public record QuizStats(int answeredThisMonth, Integer accuracyPercent, int toReview) {}

  /** Linha do histórico. */
  public record AttemptSummary(
      UUID id,
      UUID retryOf,
      Instant createdAt,
      Instant finishedAt,
      int total,
      int answered,
      int correct,
      Integer scorePercent) {}

  /** Desempenho por tópico (todas as respostas do usuário). */
  public record TopicStat(String topic, int answers, int correct, int accuracyPercent) {}

  // ---------------------------------------------------------------------------
  // Tópicos fracos (Fase 20)
  // ---------------------------------------------------------------------------

  /**
   * Um tópico fraco: matéria (pode faltar), acerto, respostas, quantas questões existem para
   * refazer e as cartas com a tag do tópico ({@code deckId} = o deck com mais delas; null =
   * nenhuma).
   */
  public record WeakTopic(
      UUID subjectId,
      String subjectName,
      String subjectColor,
      String topic,
      int answers,
      int correct,
      int accuracyPercent,
      int questionCount,
      String tag,
      int cardCount,
      UUID deckId) {}

  /** {@code hasAnswers}: já respondeu alguma questão (decide a mensagem do estado vazio). */
  public record WeakTopicsResponse(int minAnswers, boolean hasAnswers, List<WeakTopic> items) {}

  /** "Refazer questões deste tópico": mesmas questões do banco, sem IA e sem cota. */
  public record TopicRetryRequest(@NotBlank @Size(max = 80) String topic, UUID subjectId) {}

  /** Tópico das questões de uma matéria (sugestão para o plano de estudo). */
  public record SubjectTopic(String topic, int answers, Integer accuracyPercent, boolean weak) {}
}
