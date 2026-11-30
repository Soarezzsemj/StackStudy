package com.stackstudy.billing;

import com.stackstudy.billing.BillingProperties.StudyPlanLevel;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.plan.Plan;
import com.stackstudy.plan.PlanService;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Direitos do plano que não são da IA (Fase 22): espaço dos cadernos e nível do plano de estudo. Ao
 * cair para um plano menor nada é apagado: o que passa do limite fica SOMENTE LEITURA (ver,
 * exportar e apagar continuam), e voltar a um plano maior devolve tudo.
 *
 * <p>Espaço = texto das notas (título + corpo, em bytes); anexos ainda não existem (Fase 17) e
 * entram nesta conta quando existirem. Só vale com a cobrança ligada.
 */
@Component
public class Entitlements {

  private final BillingProperties billing;
  private final PlanService plans;
  private final JdbcTemplate jdbc;

  public Entitlements(BillingProperties billing, PlanService plans, JdbcTemplate jdbc) {
    this.billing = billing;
    this.plans = plans;
    this.jdbc = jdbc;
  }

  public long storageLimit(Plan plan) {
    return billing.plans().of(plan).storage().toBytes();
  }

  public long storageUsed(UUID userId) {
    Long used =
        jdbc.queryForObject(
            "SELECT coalesce(sum(octet_length(title) + octet_length(body_md)), 0) FROM notes"
                + " WHERE user_id = ?",
            Long.class,
            userId);
    return used == null ? 0 : used;
  }

  /** Cadernos acima do espaço do plano atual (só leitura). */
  public boolean notesReadOnly(UUID userId) {
    return billing.enabled() && storageUsed(userId) > storageLimit(plans.planOf(userId));
  }

  /**
   * Criar ou salvar nota: recusa se o espaço já passou do limite (só leitura) ou se passaria com
   * esta escrita ({@code deltaBytes}). Apagar nunca é bloqueado.
   */
  public void requireNotesWritable(UUID userId, long deltaBytes) {
    if (!billing.enabled()) {
      return;
    }
    long limit = storageLimit(plans.planOf(userId));
    long used = storageUsed(userId);
    if (used > limit || (deltaBytes > 0 && used + deltaBytes > limit)) {
      throw new ApiException(
          ErrorCode.PLAN_LIMIT_READ_ONLY,
          "Notebook space is over your plan limit: read-only until you upgrade or free space");
    }
  }

  public StudyPlanLevel studyPlanLevel(Plan plan) {
    return billing.plans().of(plan).studyPlan();
  }
}
