package com.stackstudy.material.dto;

import com.stackstudy.ai.dto.AiDtos.UsageAfter;
import com.stackstudy.material.Difficulty;
import com.stackstudy.material.MaterialKind;
import com.stackstudy.material.MaterialKind.SourceKind;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/**
 * DTOs da IA no material (Fase 19). Nenhum carrega o arquivo nem o texto extraído: só os tópicos e
 * os itens propostos (que o estudante revisa antes de salvar).
 */
public final class MaterialDtos {

  private MaterialDtos() {}

  /** Limites do plano do usuário, para a tela recusar antes de enviar. */
  public record MaterialConfig(
      long maxBytes,
      int maxPages,
      List<String> types,
      String retention,
      int cost,
      int maxFlashcards,
      int maxQuestions) {}

  /**
   * Etapa A: tópicos detectados e o ticket para gerar (vale uma vez, com o mesmo arquivo, até
   * {@code expiresInSeconds}). {@code truncatedAfter}: o texto passou do limite e só foi lido até
   * essa página/slide.
   */
  public record AnalyzeResponse(
      UUID ticket,
      String fileName,
      MaterialKind kind,
      SourceKind sourceKind,
      int pageCount,
      Integer truncatedAfter,
      List<String> topics,
      long expiresInSeconds,
      UsageAfter usage) {}

  /** Flashcard proposto: frente, verso, tópico e a página/slide de origem. */
  public record CardDraft(String front, String back, String topic, int source) {
    @Override
    public String toString() {
      return "CardDraft[source=" + source + "]";
    }
  }

  /** Questão proposta: 4 alternativas, a correta pelo índice, explicação e origem. */
  public record QuestionDraft(
      String statement,
      List<String> options,
      int correctIndex,
      String explanation,
      String topic,
      int source,
      Difficulty difficulty) {
    @Override
    public String toString() {
      return "QuestionDraft[source=" + source + "]";
    }
  }

  /** Etapa B: itens válidos e quantos foram descartados na validação (nada foi salvo ainda). */
  public record GenerateResponse(
      MaterialKind kind,
      SourceKind sourceKind,
      String fileName,
      List<CardDraft> flashcards,
      List<QuestionDraft> questions,
      int discardedFlashcards,
      int discardedQuestions,
      UsageAfter usage) {}

  /** "Adicionar cartas ao deck": cria pelo serviço de flashcards (Fase 4). */
  public record AddCardsRequest(
      @NotNull UUID deckId, @NotEmpty @Size(max = 30) List<@Valid @NotNull CardInput> cards) {}

  public record CardInput(
      @NotBlank @Size(max = 2000) String front,
      @NotBlank @Size(max = 4000) String back,
      @Size(max = 80) String topic) {}

  public record AddCardsResponse(UUID deckId, int created) {}
}
