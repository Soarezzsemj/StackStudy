package com.stackstudy.account;

import com.stackstudy.common.security.CurrentUser;
import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "Exportar meus dados" (LGPD, portabilidade): todas as tabelas do usuário em JSON, numa transação
 * só leitura. Consultas com escopo no usuário (direto ou pelo semestre); uma por tabela, sem N+1.
 *
 * <p>Fica de fora só o que é segredo de autenticação: hash da senha e hashes dos refresh tokens.
 * Tabela nova com dado do usuário: acrescente em {@link #QUERIES} (o teste de exportação confere
 * que nenhuma tabela com {@code user_id} ficou esquecida).
 */
@Service
public class DataExportService {

  /** Versão do formato do arquivo. */
  static final int FORMAT_VERSION = 1;

  /** Seção do JSON → consulta (sempre filtrada por {@code ?} = id do usuário). */
  static final Map<String, String> QUERIES = new LinkedHashMap<>();

  static {
    QUERIES.put(
        "profile",
        "SELECT id, name, email, locale, time_zone, course, institution, current_period, bio,"
            + " avatar_color, role, last_seen_at, nickname, study_area, focus_rhythm,"
            + " deadline_reminders, rooms_visible, terms_version, privacy_version, consent_at,"
            + " age_confirmed, age_confirmed_min, email_verified_at, password_hash IS NOT NULL AS"
            + " has_password, onboarding_tour_status, created_at, updated_at FROM users WHERE id = ?");
    QUERIES.put(
        "sessions",
        "SELECT id, user_agent, created_at, last_used_at, expires_at, revoked_at"
            + " FROM auth_sessions WHERE user_id = ? ORDER BY created_at");
    QUERIES.put("semesters", "SELECT * FROM semesters WHERE user_id = ? ORDER BY start_date");
    QUERIES.put(
        "subjects",
        "SELECT s.* FROM subjects s JOIN semesters se ON se.id = s.semester_id"
            + " WHERE se.user_id = ? ORDER BY s.created_at");
    QUERIES.put("tasks", "SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at");
    // Cadernos (Fase 17): notas com o texto, tags e links extraídos (sem o vetor de busca).
    QUERIES.put(
        "notes",
        "SELECT id, subject_id, title, body_md, version, created_at, updated_at"
            + " FROM notes WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "noteTags",
        "SELECT t.* FROM note_tags t JOIN notes n ON n.id = t.note_id"
            + " WHERE n.user_id = ? ORDER BY t.note_id, t.tag");
    QUERIES.put(
        "noteLinks",
        "SELECT l.* FROM note_links l JOIN notes n ON n.id = l.from_note_id"
            + " WHERE n.user_id = ? ORDER BY l.from_note_id, l.to_title");
    // Horários (Fase 16).
    QUERIES.put(
        "classSlots", "SELECT * FROM class_slots WHERE user_id = ? ORDER BY weekday, start_time");
    QUERIES.put(
        "studySessions", "SELECT * FROM study_sessions WHERE user_id = ? ORDER BY started_at");
    QUERIES.put(
        "assessments",
        "SELECT a.* FROM assessments a JOIN subjects s ON s.id = a.subject_id"
            + " JOIN semesters se ON se.id = s.semester_id WHERE se.user_id = ?"
            + " ORDER BY a.subject_id, a.position");
    QUERIES.put(
        "absences",
        "SELECT a.* FROM absences a JOIN subjects s ON s.id = a.subject_id"
            + " JOIN semesters se ON se.id = s.semester_id WHERE se.user_id = ? ORDER BY a.date");
    QUERIES.put("decks", "SELECT * FROM decks WHERE user_id = ? ORDER BY created_at");
    QUERIES.put("cards", "SELECT * FROM cards WHERE user_id = ? ORDER BY created_at");
    QUERIES.put("cardReviews", "SELECT * FROM card_reviews WHERE user_id = ? ORDER BY reviewed_at");
    QUERIES.put("deepWorkSettings", "SELECT * FROM deep_work_settings WHERE user_id = ?");
    QUERIES.put("gradeSettings", "SELECT * FROM grade_settings WHERE user_id = ?");
    QUERIES.put("flashcardSettings", "SELECT * FROM flashcard_settings WHERE user_id = ?");
    // Roadmaps (Fase 9): quais segue, progresso por tópico e sugestões enviadas.
    QUERIES.put(
        "roadmapsFollowed", "SELECT * FROM user_roadmaps WHERE user_id = ? ORDER BY started_at");
    QUERIES.put(
        "roadmapProgress",
        "SELECT * FROM user_node_progress WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "roadmapSuggestions",
        "SELECT * FROM roadmap_suggestions WHERE user_id = ? ORDER BY created_at");
    // Salas de estudo (Fase 10): salas criadas, onde é membro (apelido e privacidade), denúncias
    // feitas e bloqueios. As sessões da sala já saem em studySessions (source ROOM).
    QUERIES.put(
        "studyRoomsOwned",
        "SELECT id, name, visibility, max_members, weekly_goal_hours, default_mode, created_at"
            + " FROM study_rooms WHERE owner_id = ? ORDER BY created_at");
    QUERIES.put(
        "studyRoomMemberships",
        "SELECT * FROM study_room_members WHERE user_id = ? ORDER BY joined_at");
    QUERIES.put(
        "roomReportsSent",
        "SELECT id, room_name, reported_nickname, reason, detail, created_at FROM room_reports"
            + " WHERE reporter_id = ? ORDER BY created_at");
    QUERIES.put(
        "userBlocks", "SELECT blocked_id, created_at FROM user_blocks WHERE blocker_id = ?");
    // Fase 21: formas de entrar vinculadas (provedor, sub e e-mail do vínculo; nenhum token).
    // Fase 23: histórico dos aceites dos Termos e da Política.
    QUERIES.put(
        "legalAcceptances",
        "SELECT terms_version, privacy_version, age_confirmed_min, source, accepted_at"
            + " FROM legal_acceptances WHERE user_id = ? ORDER BY accepted_at");
    // Fase 22: assinatura (cópia do que o Stripe disse; nenhum dado de cartão) e eventos aplicados.
    QUERIES.put(
        "subscription",
        "SELECT stripe_customer_id, stripe_subscription_id, plan, interval, status,"
            + " current_period_end, cancel_at_period_end, grace_until, pending_plan,"
            + " pending_interval, created_at, updated_at FROM subscriptions WHERE user_id = ?");
    QUERIES.put(
        "billingEvents",
        "SELECT event_id, type, processed_at FROM billing_events WHERE user_id = ?"
            + " ORDER BY processed_at");
    QUERIES.put(
        "authIdentities",
        "SELECT id, provider, subject, email, created_at FROM auth_identities WHERE user_id = ?"
            + " ORDER BY created_at");
    // Cadastro (Fase 11): links de verificação de e-mail (sem o hash do token).
    QUERIES.put(
        "emailVerifications",
        "SELECT id, expires_at, used_at, created_at FROM email_verification_tokens"
            + " WHERE user_id = ? ORDER BY created_at");
    // IA (Fase 18): aceites (com revogações), histórico de uso e contagem por mês. Só metadados:
    // o material, o prompt e a resposta nunca são guardados.
    QUERIES.put(
        "aiConsents",
        "SELECT version, accepted_at, revoked_at FROM ai_consent WHERE user_id = ?"
            + " ORDER BY accepted_at");
    QUERIES.put(
        "aiUsage",
        "SELECT kind, units, tokens_in, tokens_out, plan, provider, model, status, period_start,"
            + " error_code, duration_ms, created_at, completed_at FROM ai_usage WHERE user_id = ?"
            + " ORDER BY created_at");
    QUERIES.put(
        "aiUsageMonthly",
        "SELECT period_start, units_used FROM ai_usage_monthly WHERE user_id = ?"
            + " ORDER BY period_start");
    // IA no material (Fase 19): tickets da geração em duas etapas (sem conteúdo do material, que
    // nunca é guardado), banco de questões, alternativas, tentativas e respostas.
    QUERIES.put(
        "aiMaterialTickets",
        "SELECT id, page_count, created_at, expires_at, used_at FROM ai_material_tickets"
            + " WHERE user_id = ? ORDER BY created_at");
    // Sino de avisos (Fase 29): avisos (sem o texto pronto) e preferências.
    QUERIES.put(
        "notifications",
        "SELECT id, type, title_key, body_key, params, link, read_at, created_at, deleted_at,"
            + " dedupe_key FROM notifications WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "notificationPreferences", "SELECT * FROM notification_preferences WHERE user_id = ?");
    QUERIES.put("quizzes", "SELECT * FROM quizzes WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "quizQuestions", "SELECT * FROM quiz_questions WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "quizOptions",
        "SELECT o.* FROM quiz_options o JOIN quiz_questions q ON q.id = o.question_id"
            + " WHERE q.user_id = ? ORDER BY o.question_id, o.position");
    QUERIES.put(
        "quizAttempts", "SELECT * FROM quiz_attempts WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "quizAnswers",
        "SELECT i.* FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " WHERE a.user_id = ? ORDER BY i.attempt_id, i.position");
    // Fase 20: desempenho por tópico (calculado das respostas, como no Cockpit) e planos de estudo.
    QUERIES.put(
        "quizTopicPerformance",
        "SELECT q.subject_id, min(i.topic) AS topic, count(*) AS answers,"
            + " count(*) FILTER (WHERE i.correct) AS correct"
            + " FROM quiz_attempt_items i JOIN quiz_attempts a ON a.id = i.attempt_id"
            + " JOIN quiz_questions q ON q.id = i.question_id"
            + " WHERE a.user_id = ? AND i.chosen_option_id IS NOT NULL"
            + " GROUP BY q.subject_id, lower(i.topic) ORDER BY min(i.topic)");
    QUERIES.put("studyPlans", "SELECT * FROM study_plans WHERE user_id = ? ORDER BY created_at");
    QUERIES.put(
        "studyPlanItems",
        "SELECT i.* FROM study_plan_items i JOIN study_plans p ON p.id = i.plan_id"
            + " WHERE p.user_id = ? ORDER BY i.plan_id, i.day, i.position");
    // Métricas de operação (Fase 8): dias com atividade e, para admins, acessos ao painel.
    QUERIES.put(
        "activityDays", "SELECT day FROM user_activity_daily WHERE user_id = ? ORDER BY day");
    QUERIES.put(
        "adminAccessLog",
        "SELECT endpoint, allowed, accessed_at FROM admin_access_log WHERE user_id = ?"
            + " ORDER BY accessed_at");
  }

  private final JdbcTemplate jdbc;
  private final CurrentUser currentUser;
  private final Clock clock;

  public DataExportService(JdbcTemplate jdbc, CurrentUser currentUser, Clock clock) {
    this.jdbc = jdbc;
    this.currentUser = currentUser;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Map<String, Object> export() {
    UUID userId = currentUser.id();
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("format", "stackstudy-export");
    out.put("version", FORMAT_VERSION);
    out.put("exportedAt", clock.instant());
    for (Map.Entry<String, String> q : QUERIES.entrySet()) {
      List<Map<String, Object>> rows = new ArrayList<>();
      for (Map<String, Object> row : jdbc.queryForList(q.getValue(), userId)) {
        rows.add(clean(row));
      }
      out.put(q.getKey(), "profile".equals(q.getKey()) && !rows.isEmpty() ? rows.get(0) : rows);
    }
    return out;
  }

  /** Coluna snake_case → camelCase e tipos do JDBC → tipos que o Jackson serializa bem. */
  private static Map<String, Object> clean(Map<String, Object> row) {
    Map<String, Object> out = new LinkedHashMap<>();
    row.forEach(
        (column, value) -> {
          // Defesa extra: segredo de autenticação nunca sai, mesmo se alguém usar SELECT *.
          if (column.endsWith("password_hash") || column.endsWith("token_hash")) {
            return;
          }
          out.put(camel(column), convert(value));
        });
    return out;
  }

  private static Object convert(Object value) {
    if (value instanceof Timestamp ts) {
      return ts.toInstant();
    }
    if (value instanceof java.sql.Date d) {
      return d.toLocalDate();
    }
    if (value instanceof Array array) {
      try {
        return Arrays.asList((Object[]) array.getArray());
      } catch (SQLException ex) {
        throw new IllegalStateException("Could not read array column", ex);
      }
    }
    return value;
  }

  static String camel(String column) {
    StringBuilder sb = new StringBuilder(column.length());
    boolean upper = false;
    for (char c : column.toCharArray()) {
      if (c == '_') {
        upper = true;
      } else {
        sb.append(upper ? Character.toUpperCase(c) : c);
        upper = false;
      }
    }
    return sb.toString();
  }
}
