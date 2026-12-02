package com.stackstudy.ai.provider;

import java.util.regex.Pattern;

/**
 * Falha do provedor com motivo fixo. A mensagem nunca leva texto da resposta, do pedido nem a
 * chave: só o motivo, o status HTTP e o código curto do provedor (ex.: {@code NOT_FOUND}), aceito
 * só quando é um identificador em maiúsculas ({@link #safeCode}).
 */
public class AiProviderException extends RuntimeException {

  public enum Reason {
    /** 429 ou 5xx, erro de rede: "a IA está cheia agora". */
    BUSY,
    /** Passou do tempo limite (também "cheia"). */
    TIMEOUT,
    /** Outro 4xx (chave ou modelo errado, API desligada, pedido recusado): "indisponível". */
    REJECTED,
    /** Bloqueado pelo filtro de segurança do provedor ou sem resposta. */
    BLOCKED,
    /** Sem chave ou não implementado: "indisponível". */
    UNAVAILABLE
  }

  /** Código aceito: identificador em maiúsculas, opcionalmente "STATUS:MOTIVO". Nada de texto. */
  private static final Pattern CODE =
      Pattern.compile("[A-Z][A-Z0-9_]{0,63}(:[A-Z][A-Z0-9_]{0,63})?");

  private final Reason reason;
  private final int httpStatus;
  private final String providerCode;

  public AiProviderException(Reason reason, int httpStatus, String providerCode) {
    super(message(reason, httpStatus, safeCode(providerCode)));
    this.reason = reason;
    this.httpStatus = httpStatus;
    this.providerCode = safeCode(providerCode);
  }

  public AiProviderException(Reason reason, int httpStatus) {
    this(reason, httpStatus, null);
  }

  public AiProviderException(Reason reason) {
    this(reason, 0);
  }

  /** O próprio código, se for um identificador curto em maiúsculas; qualquer outra coisa = null. */
  public static String safeCode(String code) {
    return code != null && CODE.matcher(code).matches() ? code : null;
  }

  private static String message(Reason reason, int httpStatus, String code) {
    return "AI provider failed: "
        + reason
        + (httpStatus > 0 ? " (HTTP " + httpStatus + ")" : "")
        + (code != null ? " " + code : "");
  }

  public Reason reason() {
    return reason;
  }

  public int httpStatus() {
    return httpStatus;
  }

  /** Código curto do provedor (ex.: NOT_FOUND, PERMISSION_DENIED:SERVICE_DISABLED) ou null. */
  public String providerCode() {
    return providerCode;
  }

  /** Sem pilha: o motivo basta e a causa original poderia carregar texto do provedor. */
  @Override
  public synchronized Throwable fillInStackTrace() {
    return this;
  }
}
