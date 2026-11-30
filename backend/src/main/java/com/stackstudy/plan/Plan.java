package com.stackstudy.plan;

/** Plano do usuário. Até a Fase 22 (assinaturas) todo mundo é {@link #FREE}. */
public enum Plan {
  FREE,
  STUDENT,
  PRO;

  /** Plano pago: só pode usar modelos de nível pago (o provedor não treina com o material). */
  public boolean paying() {
    return this != FREE;
  }
}
