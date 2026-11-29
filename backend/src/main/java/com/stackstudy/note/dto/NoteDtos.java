package com.stackstudy.note.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Pedidos e respostas dos cadernos (records pequenos agrupados num arquivo). */
public final class NoteDtos {

  private NoteDtos() {}

  /**
   * Criar ou salvar nota. O limite real do texto é {@code stackstudy.notes.max-body} (conferido no
   * service); o {@code @Size} aqui só barra pedidos absurdos antes.
   *
   * @param subjectId pasta (matéria do usuário); null = "sem matéria"
   * @param version obrigatória ao salvar: a versão que o editor carregou (velha = 409)
   */
  public record NoteRequest(
      @NotBlank @Size(max = 200) String title,
      @Size(max = 2_000_000) String bodyMd,
      UUID subjectId,
      Long version) {}

  /** Trecho que casa com a busca: posição e tamanho dentro de {@code snippet}. */
  public record Highlight(int start, int length) {}

  /** Item da lista (sem o texto; com busca, um trecho destacado). */
  public record NoteSummary(
      UUID id,
      UUID subjectId,
      String title,
      List<String> tags,
      long version,
      Instant createdAt,
      Instant updatedAt,
      String snippet,
      List<Highlight> highlights) {}

  /**
   * Link {@code [[...]]} da nota.
   *
   * @param key título normalizado (sem acentos, minúsculas)
   * @param noteId nota de destino; null = ainda não existe (a tela mostra tracejado)
   */
  public record LinkRef(String title, String key, UUID noteId) {}

  public record NoteResponse(
      UUID id,
      UUID subjectId,
      String title,
      String bodyMd,
      List<String> tags,
      List<LinkRef> links,
      long version,
      Instant createdAt,
      Instant updatedAt) {}

  /** Nota que aponta para esta (ou título para autocompletar). */
  public record NoteRef(UUID id, String title, UUID subjectId) {}

  public record TagCount(String tag, long count) {}

  /** Limites e flags que a tela precisa (anexos e IA desligados por padrão). */
  public record NotesConfig(
      int maxTitle,
      int maxBody,
      int maxNotesPerUser,
      int maxTags,
      boolean attachmentsEnabled,
      boolean aiEnabled) {}
}
