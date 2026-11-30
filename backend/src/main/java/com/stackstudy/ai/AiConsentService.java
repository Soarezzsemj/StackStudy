package com.stackstudy.ai;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Consentimento para o uso de IA de terceiros. Vale o aceite mais recente, se for da versão atual
 * ({@code AI_CONSENT_VERSION}) e não revogado. Revogar só bloqueia uso novo: o histórico fica. O
 * texto vem de um Markdown ({@code stackstudy.ai.consent.file}), lido uma vez no boot.
 */
@Service
public class AiConsentService {

  /**
   * Marcador do texto ainda sem redação jurídica (o boot avisa; aberto a todos em prod, recusa).
   */
  public static final String PLACEHOLDER = "[TEXTO JURÍDICO PENDENTE";

  /** Último aceite do usuário. */
  public record Latest(String version, Instant acceptedAt, Instant revokedAt) {}

  private final JdbcTemplate jdbc;
  private final AiProperties properties;
  private final Clock clock;
  private final String text;

  public AiConsentService(
      JdbcTemplate jdbc, AiProperties properties, Clock clock, ResourceLoader resources) {
    this.jdbc = jdbc;
    this.properties = properties;
    this.clock = clock;
    this.text = load(resources.getResource(properties.consent().file()));
  }

  static String load(Resource resource) {
    try (InputStream in = resource.getInputStream()) {
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException ex) {
      throw new IllegalStateException(
          "AI consent text not found: " + resource.getDescription(), ex);
    }
  }

  public String text() {
    return text;
  }

  public String version() {
    return properties.consent().version();
  }

  public boolean draft() {
    return text.contains(PLACEHOLDER);
  }

  @Transactional(readOnly = true)
  public Latest latest(UUID userId) {
    List<Latest> rows =
        jdbc.query(
            "SELECT version, accepted_at, revoked_at FROM ai_consent WHERE user_id = ?"
                // Empate no horário: o aceite em aberto vem primeiro.
                + " ORDER BY accepted_at DESC, revoked_at IS NOT NULL LIMIT 1",
            (rs, i) ->
                new Latest(
                    rs.getString("version"),
                    rs.getTimestamp("accepted_at").toInstant(),
                    rs.getTimestamp("revoked_at") == null
                        ? null
                        : rs.getTimestamp("revoked_at").toInstant()),
            userId);
    return rows.isEmpty() ? null : rows.get(0);
  }

  /** Aceite vigente: versão atual e não revogado. */
  public boolean valid(Latest latest) {
    return latest != null && latest.revokedAt() == null && version().equals(latest.version());
  }

  @Transactional(readOnly = true)
  public boolean hasValid(UUID userId) {
    return valid(latest(userId));
  }

  /**
   * Aceita a versão mostrada na tela. Versão diferente da atual = 409 (a tela estava velha).
   * Aceitar de novo a mesma versão vigente não cria outra linha.
   */
  @Transactional
  public Latest accept(UUID userId, String shownVersion) {
    if (!version().equals(shownVersion)) {
      throw new ApiException(ErrorCode.AI_CONSENT_OUTDATED, "Consent text changed, reload it");
    }
    Latest current = latest(userId);
    if (valid(current)) {
      return current;
    }
    Instant now = clock.instant();
    jdbc.update(
        "INSERT INTO ai_consent (id, user_id, version, accepted_at) VALUES (?, ?, ?, ?)",
        UUID.randomUUID(),
        userId,
        version(),
        Timestamp.from(now));
    return new Latest(version(), now, null);
  }

  /** Revoga os aceites em aberto (o histórico fica). */
  @Transactional
  public void revoke(UUID userId) {
    jdbc.update(
        "UPDATE ai_consent SET revoked_at = GREATEST(?, accepted_at)"
            + " WHERE user_id = ? AND revoked_at IS NULL",
        Timestamp.from(clock.instant()),
        userId);
  }
}
