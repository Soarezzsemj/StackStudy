package com.stackstudy.note;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Configuração dos cadernos ({@code stackstudy.notes.*}).
 *
 * @param maxTitle tamanho máximo do título (a coluna aceita até 200)
 * @param maxBody tamanho máximo do texto, em caracteres
 * @param maxNotesPerUser quantas notas cada usuário pode ter
 * @param maxTags quantas #tags diferentes por nota
 * @param writes escritas (criar, salvar, apagar) por usuário: o autosave cabe com folga
 * @param attachmentsEnabled {@code NOTE_ATTACHMENTS_ENABLED}: anexos e imagens (não implementado;
 *     ver {@link NoteAttachmentStorage})
 * @param aiEnabled {@code NOTES_AI_ENABLED}: IA na nota (Fase 20; padrão true, segue o {@code
 *     AI_ENABLED}); false desliga só a IA dos cadernos e a tela mostra "em breve"
 */
@Validated
@ConfigurationProperties(prefix = "stackstudy.notes")
public record NoteProperties(
    @Min(1) @Max(200) int maxTitle,
    @Min(1) int maxBody,
    @Min(1) int maxNotesPerUser,
    @Min(1) int maxTags,
    @Valid @NotNull Limit writes,
    boolean attachmentsEnabled,
    boolean aiEnabled) {

  /** {@code limit} pedidos a cada {@code window}. */
  public record Limit(@Min(1) int limit, @NotNull Duration window) {}
}
