package com.stackstudy.auth.identity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Forma de entrar vinculada a uma conta (Fase 21): o provedor e o {@code sub} dele. O e-mail é o do
 * momento do vínculo (só para mostrar). Nenhum token do provedor é guardado.
 */
@Entity
@Table(name = "auth_identities")
public class AuthIdentity {

  public enum Provider {
    GOOGLE
  }

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "user_id", nullable = false, updatable = false)
  private UUID userId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20, updatable = false)
  private Provider provider;

  @Column(nullable = false, length = 255, updatable = false)
  private String subject;

  @Column(nullable = false, length = 254, updatable = false)
  private String email;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected AuthIdentity() {}

  public AuthIdentity(
      UUID userId, Provider provider, String subject, String email, Instant createdAt) {
    this.userId = userId;
    this.provider = provider;
    this.subject = subject;
    this.email = email;
    this.createdAt = createdAt;
  }

  public UUID getId() {
    return id;
  }

  public UUID getUserId() {
    return userId;
  }

  public Provider getProvider() {
    return provider;
  }

  public String getSubject() {
    return subject;
  }

  public String getEmail() {
    return email;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  /** Nunca imprime o sub nem o e-mail. */
  @Override
  public String toString() {
    return "AuthIdentity[" + provider + "]";
  }
}
