package com.stackstudy.studyplan;

/**
 * Versão do plano de estudo. SIMPLE: tópicos distribuídos até a prova, com revisão final. FULL:
 * também revisões espaçadas, prioridade dos tópicos fracos e blocos de tempo no dia. Qual plano
 * libera qual versão vem do catálogo ({@code stackstudy.billing.plans.*.study-plan}, Fase 22); os
 * convidados da IA usam as duas.
 */
public enum PlanVersion {
  SIMPLE,
  FULL
}
