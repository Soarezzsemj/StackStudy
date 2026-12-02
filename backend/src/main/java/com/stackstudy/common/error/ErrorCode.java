package com.stackstudy.common.error;

import org.springframework.http.HttpStatus;

/** Códigos de erro fixos que a API devolve no campo {@code code}. */
public enum ErrorCode {
  VALIDATION_ERROR(HttpStatus.BAD_REQUEST),
  MALFORMED_REQUEST(HttpStatus.BAD_REQUEST),
  UNAUTHORIZED(HttpStatus.UNAUTHORIZED),
  INVALID_CREDENTIALS(HttpStatus.UNAUTHORIZED),
  INVALID_REFRESH_TOKEN(HttpStatus.UNAUTHORIZED),
  FORBIDDEN(HttpStatus.FORBIDDEN),
  NOT_FOUND(HttpStatus.NOT_FOUND),
  METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED),
  EMAIL_ALREADY_REGISTERED(HttpStatus.CONFLICT),
  // Cadastro com verificação de e-mail ligada, ainda sem confirmar (só depois da senha certa).
  EMAIL_NOT_VERIFIED(HttpStatus.FORBIDDEN),
  INVALID_VERIFICATION_TOKEN(HttpStatus.BAD_REQUEST),
  UNSUPPORTED_IMAGE(HttpStatus.UNSUPPORTED_MEDIA_TYPE),
  // 400, não 401: o frontend usa 401 para renovar a sessão.
  INVALID_CURRENT_PASSWORD(HttpStatus.BAD_REQUEST),
  RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS),
  CONFLICT(HttpStatus.CONFLICT),
  SEMESTER_ARCHIVED(HttpStatus.CONFLICT),
  SESSION_ALREADY_ACTIVE(HttpStatus.CONFLICT),
  SESSION_NOT_ACTIVE(HttpStatus.CONFLICT),
  SESSION_STILL_ACTIVE(HttpStatus.CONFLICT),
  ABSENCE_ALREADY_REGISTERED(HttpStatus.CONFLICT),
  REVIEW_NOT_LATEST(HttpStatus.CONFLICT),
  // Quadro da The Stack: a tarefa de referência não está na coluna de destino (Fase 15).
  TASK_NOT_IN_COLUMN(HttpStatus.CONFLICT),
  // Horários (Fase 16): até 6 por matéria e 60 por usuário.
  SLOT_LIMIT_REACHED(HttpStatus.CONFLICT),
  // Cadernos (Fase 17): salvar com versão velha (outra aba salvou antes) e limite de notas.
  NOTE_VERSION_CONFLICT(HttpStatus.CONFLICT),
  NOTE_LIMIT_REACHED(HttpStatus.CONFLICT),
  // Etapa Premium com ROADMAPS_PREMIUM_ENABLED=true e sem direito.
  ROADMAP_STAGE_LOCKED(HttpStatus.FORBIDDEN),
  // Salas de estudo (Fase 10).
  ROOM_SESSION_ACTIVE(HttpStatus.CONFLICT),
  SESSION_IN_ROOM(HttpStatus.CONFLICT),
  ROOM_FULL(HttpStatus.CONFLICT),
  ROOM_LIMIT_REACHED(HttpStatus.CONFLICT),
  ROOM_OWNER_CANNOT_LEAVE(HttpStatus.CONFLICT),
  // Código inexistente, de sala apagada ou de quem foi removido: mesma resposta.
  INVALID_INVITE_CODE(HttpStatus.NOT_FOUND),
  // IA (Fase 18). AI_BUSY: provedor cheio (429/5xx), IA pausada ou teto global; nada é cobrado.
  AI_BUSY(HttpStatus.SERVICE_UNAVAILABLE),
  // Provedor recusou o pedido (4xx: chave, modelo, API desligada) ou está sem chave. Não é
  // "cheia": tentar de novo não resolve até a equipe corrigir. Nada é cobrado.
  AI_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE),
  AI_QUOTA_EXCEEDED(HttpStatus.TOO_MANY_REQUESTS),
  AI_CONSENT_REQUIRED(HttpStatus.FORBIDDEN),
  AI_CONSENT_OUTDATED(HttpStatus.CONFLICT),
  // Resposta fora do esquema mesmo depois de uma nova tentativa (ou bloqueada); nada é cobrado.
  AI_INVALID_OUTPUT(HttpStatus.BAD_GATEWAY),
  // Fase 19: a IA respondeu, mas sobraram poucos itens válidos (nada é cobrado).
  AI_TOO_FEW_ITEMS(HttpStatus.BAD_GATEWAY),
  // Material enviado (Fase 19): limites do plano, tipo pelo conteúdo, protegido, ilegível.
  MATERIAL_TOO_LARGE(HttpStatus.PAYLOAD_TOO_LARGE),
  MATERIAL_TOO_MANY_PAGES(HttpStatus.PAYLOAD_TOO_LARGE),
  MATERIAL_UNSUPPORTED_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE),
  MATERIAL_ENCRYPTED(HttpStatus.UNPROCESSABLE_ENTITY),
  MATERIAL_UNREADABLE(HttpStatus.UNPROCESSABLE_ENTITY),
  MATERIAL_NO_TEXT(HttpStatus.UNPROCESSABLE_ENTITY),
  MATERIAL_TIMEOUT(HttpStatus.UNPROCESSABLE_ENTITY),
  // Ticket da etapa B vencido, já usado ou de outro arquivo: refaça a leitura do material.
  MATERIAL_TICKET_INVALID(HttpStatus.CONFLICT),
  // Questionário (Fase 19).
  QUIZ_ALREADY_ANSWERED(HttpStatus.CONFLICT),
  QUIZ_NOTHING_TO_RETRY(HttpStatus.CONFLICT),
  QUIZ_LIMIT_REACHED(HttpStatus.CONFLICT),
  // Fase 20. Nota (ou trecho) maior que o limite do plano: selecione um trecho menor.
  AI_NOTE_TOO_LONG(HttpStatus.PAYLOAD_TOO_LARGE),
  // Função de um plano acima do atual (e fora da lista de convidados).
  AI_PLAN_REQUIRED(HttpStatus.FORBIDDEN),
  // Plano de estudo sem dia disponível ou sem tempo para todos os tópicos.
  STUDY_PLAN_NO_TIME(HttpStatus.UNPROCESSABLE_ENTITY),
  STUDY_PLAN_LIMIT_REACHED(HttpStatus.CONFLICT),
  // Login com Google (Fase 21). Pedido pendente (vincular/criar conta) vencido ou inexistente.
  GOOGLE_PENDING_EXPIRED(HttpStatus.GONE),
  // A conta Google já está ligada a outra conta, ou esta conta já tem outro Google.
  GOOGLE_ALREADY_LINKED(HttpStatus.CONFLICT),
  // Desvincular deixaria a conta sem nenhuma forma de entrar.
  LAST_SIGN_IN_METHOD(HttpStatus.CONFLICT),
  // Conta só com Google: defina uma senha antes (trocar e-mail, excluir conta).
  PASSWORD_NOT_SET(HttpStatus.CONFLICT),
  PASSWORD_ALREADY_SET(HttpStatus.CONFLICT),
  // Cobrança (Fase 22). Desligada, sem chaves ou Stripe fora do ar: "em breve" / tente depois.
  BILLING_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE),
  BILLING_ALREADY_SUBSCRIBED(HttpStatus.CONFLICT),
  BILLING_NO_SUBSCRIPTION(HttpStatus.CONFLICT),
  BILLING_INVALID_SIGNATURE(HttpStatus.BAD_REQUEST),
  // Cancelamento agendado: retome a assinatura antes de agendar outra troca.
  BILLING_RESUME_FIRST(HttpStatus.CONFLICT),
  // Dado acima do limite do plano atual: só leitura (e exportável) até voltar a um plano maior.
  PLAN_LIMIT_READ_ONLY(HttpStatus.CONFLICT),
  // Fase 23: os documentos legais mudaram enquanto a tela estava aberta (recarregar e ler).
  LEGAL_VERSION_OUTDATED(HttpStatus.CONFLICT),
  INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR);

  private final HttpStatus status;

  ErrorCode(HttpStatus status) {
    this.status = status;
  }

  public HttpStatus status() {
    return status;
  }
}
