package com.stackstudy.noteai;

import com.stackstudy.plan.Plan;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * IA nos cadernos ({@code stackstudy.ai.notes.*}, Fase 20): quanto texto da nota (ou do trecho
 * selecionado) pode ir para a IA em cada plano. Passou: a tela pede para selecionar um trecho.
 *
 * @param freeMaxChars {@code AI_NOTES_FREE_MAX_CHARS}
 * @param studentMaxChars {@code AI_NOTES_STUDENT_MAX_CHARS}
 * @param proMaxChars {@code AI_NOTES_PRO_MAX_CHARS}
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.ai.notes")
public record NoteAiProperties(
    @Min(200) int freeMaxChars, @Min(200) int studentMaxChars, @Min(200) int proMaxChars) {

  public int maxChars(Plan plan) {
    return switch (plan) {
      case FREE -> freeMaxChars;
      case STUDENT -> studentMaxChars;
      case PRO -> proMaxChars;
    };
  }
}
