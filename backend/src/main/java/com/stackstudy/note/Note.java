package com.stackstudy.note;

import com.stackstudy.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.util.UUID;

/**
 * Nota de um caderno: título e texto Markdown, guardados no banco. A "pasta" é a matéria
 * (opcional). O vetor de busca ({@code search}) não é mapeado: o service grava por SQL a cada
 * escrita.
 */
@Entity
@Table(name = "notes")
public class Note extends BaseEntity {

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Column(name = "subject_id")
  private UUID subjectId;

  @Column(nullable = false, length = 200)
  private String title;

  @Column(name = "title_key", nullable = false, columnDefinition = "text")
  private String titleKey;

  @Column(name = "body_md", nullable = false, columnDefinition = "text")
  private String bodyMd = "";

  /** Bloqueio otimista: o Hibernate soma 1 a cada UPDATE e recusa se outra escrita passou antes. */
  @Version
  @Column(nullable = false)
  private long version;

  protected Note() {}

  public Note(UUID userId) {
    this.userId = userId;
  }

  public void update(UUID subjectId, String title, String bodyMd) {
    this.subjectId = subjectId;
    this.title = title;
    this.titleKey = NoteText.key(title);
    this.bodyMd = bodyMd;
  }

  public UUID getUserId() {
    return userId;
  }

  public UUID getSubjectId() {
    return subjectId;
  }

  public String getTitle() {
    return title;
  }

  public String getTitleKey() {
    return titleKey;
  }

  public String getBodyMd() {
    return bodyMd;
  }

  public long getVersion() {
    return version;
  }
}
