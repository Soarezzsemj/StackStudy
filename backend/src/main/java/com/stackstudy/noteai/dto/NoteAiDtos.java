package com.stackstudy.noteai.dto;

import com.stackstudy.ai.dto.AiDtos.UsageAfter;
import com.stackstudy.material.Difficulty;
import com.stackstudy.material.MaterialKind.SourceKind;
import com.stackstudy.material.dto.MaterialDtos.CardDraft;
import com.stackstudy.material.dto.MaterialDtos.QuestionDraft;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

/**
 * DTOs da IA nos cadernos (Fase 20). O pedido nunca leva o texto: o servidor lê a nota do banco (do
 * dono) e, se houver, recorta o trecho selecionado pelas posições.
 */
public final class NoteAiDtos {

  private NoteAiDtos() {}

  /** Limites do plano e custos, para a tela avisar antes de enviar. */
  public record NoteAiConfig(
      int maxChars,
      int summaryCost,
      int flashcardsCost,
      int quizCost,
      int maxFlashcards,
      int maxQuestions) {}

  /**
   * Qual texto usar: a nota inteira ou o trecho [{@code selectionStart}, {@code selectionEnd}) do
   * texto salvo na versão {@code version} (versão diferente = 409, a tela salva antes).
   */
  public record NoteAiRequest(
      @NotNull @Min(0) Long version,
      @Min(0) Integer selectionStart,
      @Min(0) Integer selectionEnd,
      @Min(1) @Max(30) Integer count,
      Difficulty difficulty) {}

  /** Seção da nota usada como fonte: número, título e um trecho curto. */
  public record SectionRef(int number, String heading, String excerpt) {}

  public record SummaryPoint(String text, List<Integer> sources) {}

  /**
   * Resumo PROPOSTO (nada foi gravado na nota): pontos com as seções de origem. {@code
   * noteVersion}: a versão lida (se a nota mudar depois, a tela ainda pode inserir o trecho).
   */
  public record SummaryResponse(
      UUID noteId,
      long noteVersion,
      boolean fromSelection,
      List<SummaryPoint> points,
      List<SectionRef> sections,
      int discarded,
      UsageAfter usage) {}

  /**
   * Flashcards ou questões propostos a partir da nota, no mesmo formato da Fase 19 (a tela reusa a
   * revisão, o salvamento e o questionário). Fonte = seção ({@code SECTION}); {@code fileName} = o
   * título da nota.
   */
  public record NoteItemsResponse(
      UUID noteId,
      UUID subjectId,
      SourceKind sourceKind,
      String fileName,
      List<String> topics,
      List<CardDraft> flashcards,
      List<QuestionDraft> questions,
      int discardedFlashcards,
      int discardedQuestions,
      List<SectionRef> sections,
      UsageAfter usage) {}
}
