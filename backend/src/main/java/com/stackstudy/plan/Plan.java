package com.stackstudy.plan;

/** Plano do usuário (Fase 22: vem da assinatura; sem cobrança ligada, todos {@link #FREE}). */
public enum Plan {
  FREE,
  STUDENT,
  PRO;

  /** Plano pago: só pode usar modelos de nível pago (o provedor não treina com o material). */
  public boolean paying() {
    return this != FREE;
  }
}
