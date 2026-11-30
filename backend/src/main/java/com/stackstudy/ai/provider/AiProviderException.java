package com.stackstudy.ai.provider;

/**
 * Falha do provedor com motivo fixo. A mensagem nunca leva texto da resposta, do pedido nem a
 * chave: só o motivo e, quando houver, o status HTTP.
 */
public class AiProviderException extends RuntimeException {

  public enum Reason {
    /** 429 ou 5xx, erro de rede: "a IA está cheia agora". */
    BUSY,
    /** Passou do tempo limite. */
    TIMEOUT,
    /** Outro 4xx (chave ou modelo errado, pedido recusado). */
    REJECTED,
    /** Bloqueado pelo filtro de segurança do provedor ou sem resposta. */
    BLOCKED,
    /** Sem chave ou não implementado. */
    UNAVAILABLE
  }

  private final Reason reason;
  private final int httpStatus;

  public AiProviderException(Reason reason, int httpStatus) {
    super("AI provider failed: " + reason + (httpStatus > 0 ? " (HTTP " + httpStatus + ")" : ""));
    this.reason = reason;
    this.httpStatus = httpStatus;
  }

  public AiProviderException(Reason reason) {
    this(reason, 0);
  }

  public Reason reason() {
    return reason;
  }

  public int httpStatus() {
    return httpStatus;
  }

  /** Sem pilha: o motivo basta e a causa original poderia carregar texto do provedor. */
  @Override
  public synchronized Throwable fillInStackTrace() {
    return this;
  }
}
