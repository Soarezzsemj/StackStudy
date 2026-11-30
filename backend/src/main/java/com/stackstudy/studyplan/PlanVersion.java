package com.stackstudy.studyplan;

import com.stackstudy.plan.Plan;

/**
 * Versão do plano de estudo. SIMPLE (plano Estudante): tópicos distribuídos até a prova, com
 * revisão final. FULL (plano Pro): também revisões espaçadas, prioridade dos tópicos fracos e
 * blocos de tempo no dia. Enquanto os planos pagos não existem, os convidados usam as duas.
 */
public enum PlanVersion {
  SIMPLE,
  FULL;

  /** O plano (ou o convite) libera esta versão? */
  public boolean allowedFor(Plan plan, boolean invited) {
    if (invited) {
      return true;
    }
    return switch (this) {
      case SIMPLE -> plan == Plan.STUDENT || plan == Plan.PRO;
      case FULL -> plan == Plan.PRO;
    };
  }
}
