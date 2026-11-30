package com.stackstudy.ai;

import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Quem enxerga a IA e se ela está pausada.
 *
 * <ul>
 *   <li>{@code AI_ENABLED=false}: ninguém (rotas de IA = 404).
 *   <li>Ligada: só os e-mails de {@code AI_ALLOWED_EMAILS}; lista vazia = ninguém, a menos que
 *       {@code AI_OPEN_TO_ALL=true}.
 *   <li>Pausa (kill switch): {@code AI_KILL_SWITCH=true} ou a linha {@code ai_settings} (lida a
 *       cada chamada, então vale na hora, sem deploy nem reinício).
 * </ul>
 */
@Component
public class AiAccess {

  private final AiProperties properties;
  private final JdbcTemplate jdbc;

  public AiAccess(AiProperties properties, JdbcTemplate jdbc) {
    this.properties = properties;
    this.jdbc = jdbc;
  }

  /** A IA aparece para este e-mail? (Sem tocar no banco: usado também no {@code /api/me}.) */
  public boolean visibleTo(String email) {
    if (!properties.enabled()) {
      return false;
    }
    if (properties.openToAll()) {
      return true;
    }
    return email != null && properties.allowedEmails().contains(email.toLowerCase(Locale.ROOT));
  }

  /**
   * Está na lista de convidados ({@code AI_ALLOWED_EMAILS})? Enquanto os planos pagos não existem,
   * o convite libera para teste as funções de plano pago (Fase 20: plano de estudo).
   */
  public boolean invited(String email) {
    return properties.enabled()
        && email != null
        && properties.allowedEmails().contains(email.toLowerCase(Locale.ROOT));
  }

  /** Pausada agora? A variável vale desde o boot; a tabela, a cada chamada (1 consulta). */
  public boolean paused() {
    if (properties.killSwitch()) {
      return true;
    }
    Boolean row =
        jdbc.query(
            "SELECT kill_switch FROM ai_settings WHERE id = 1",
            rs -> rs.next() ? rs.getBoolean(1) : Boolean.FALSE);
    return Boolean.TRUE.equals(row);
  }
}
