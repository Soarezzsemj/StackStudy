package com.stackstudy.material;

import java.util.Locale;

/** Tipos aceitos e de onde vem a "fonte" de cada trecho (página ou slide). */
public enum MaterialKind {
  PDF("pdf", SourceKind.PAGE),
  PPTX("pptx", SourceKind.SLIDE),
  DOCX("docx", SourceKind.PAGE);

  /** Página (PDF, DOCX) ou slide (PPTX). */
  public enum SourceKind {
    PAGE,
    SLIDE
  }

  private final String extension;
  private final SourceKind sourceKind;

  MaterialKind(String extension, SourceKind sourceKind) {
    this.extension = extension;
    this.sourceKind = sourceKind;
  }

  public String extension() {
    return extension;
  }

  public SourceKind sourceKind() {
    return sourceKind;
  }

  /** Extensão do nome do arquivo (minúsculas, sem ponto); vazio se não houver. */
  static String extensionOf(String fileName) {
    if (fileName == null) {
      return "";
    }
    int dot = fileName.lastIndexOf('.');
    return dot < 0 ? "" : fileName.substring(dot + 1).strip().toLowerCase(Locale.ROOT);
  }
}
