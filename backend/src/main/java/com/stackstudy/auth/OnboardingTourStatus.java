package com.stackstudy.auth;

/** Situação do tour guiado do primeiro acesso (Fase 28). */
public enum OnboardingTourStatus {
  /** Ainda não visto: o app abre o tour no Cockpit. */
  PENDING,
  COMPLETED,
  /** Recusado ou pulado; dá para refazer em Perfil › Ajuda. */
  SKIPPED
}
