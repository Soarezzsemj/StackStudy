package com.stackstudy.material;

import java.util.Locale;

/** Dificuldade pedida à IA e guardada em cada questão (Básico, Médio, Difícil). */
public enum Difficulty {
  BASIC("recall of definitions and key facts"),
  MEDIUM("understanding and applying the concepts"),
  HARD("analysis, comparison and multi-step reasoning");

  private final String hint;

  Difficulty(String hint) {
    this.hint = hint;
  }

  String hint() {
    return hint;
  }

  /** Lê o que veio da IA; desconhecido = null. */
  static Difficulty parse(String value) {
    if (value == null) {
      return null;
    }
    try {
      return valueOf(value.strip().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException ex) {
      return null;
    }
  }
}
