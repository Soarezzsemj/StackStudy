package com.stackstudy.note;

import java.io.InputStream;
import java.util.UUID;

/**
 * Ponto de extensão para anexos e imagens das notas (DESLIGADO: {@code NOTE_ATTACHMENTS_ENABLED =
 * false}). Nada implementa esta interface ainda: o disco do Render free é apagado a cada deploy,
 * então anexos precisam de um armazenamento de objetos (S3, R2, Supabase Storage...). Ver o
 * DEPLOY.md ("Cadernos: anexos").
 *
 * <p>Quem implementar: um bean com esta interface, a flag ligada, uma tabela própria de anexos (com
 * {@code user_id}, entrando na exportação LGPD e apagada em cascata) e as rotas de envio com limite
 * de tamanho e tipo verificado pelo conteúdo (como o {@code ProfilePhotoProcessor}).
 */
public interface NoteAttachmentStorage {

  /** Guarda o arquivo e devolve a chave do objeto no armazenamento. */
  String put(UUID userId, UUID noteId, String contentType, long size, InputStream content);

  /** Lê o arquivo (só do próprio usuário: quem chama confere o dono antes). */
  InputStream get(String key);

  /** Apaga o arquivo (ao apagar a nota, o anexo ou a conta). */
  void delete(String key);
}
