package com.stackstudy.note;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Recusa subir com {@code NOTE_ATTACHMENTS_ENABLED=true} sem um {@link NoteAttachmentStorage}:
 * ligar a flag sem armazenamento perderia arquivos (o disco do Render free some a cada deploy).
 * Igual à foto de perfil.
 */
@Component
class NoteAttachmentsGuard {

  NoteAttachmentsGuard(NoteProperties properties, ObjectProvider<NoteAttachmentStorage> storage) {
    check(properties.attachmentsEnabled(), storage.getIfAvailable() != null);
  }

  static void check(boolean enabled, boolean hasStorage) {
    if (enabled && !hasStorage) {
      throw new IllegalStateException(
          "NOTE_ATTACHMENTS_ENABLED=true needs a NoteAttachmentStorage bean (see DEPLOY.md)");
    }
  }
}
