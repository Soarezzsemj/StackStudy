package com.stackstudy.plan;

import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Diz o plano de cada usuário. Hoje devolve sempre {@link Plan#FREE}; a Fase 22 lê a assinatura
 * aqui (um lugar só), e a IA passa a rotear por plano sem mudar mais nada.
 */
@Service
public class PlanService {

  public Plan planOf(UUID userId) {
    return Plan.FREE;
  }
}
