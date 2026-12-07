package com.stackstudy.notification.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.stackstudy.notification.NotificationType;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Formatos da API de avisos. O texto é montado na tela pelas chaves e pelos parâmetros. */
public final class NotificationDtos {

  private NotificationDtos() {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record NotificationView(
      UUID id,
      NotificationType type,
      String titleKey,
      String bodyKey,
      Map<String, Object> params,
      String link,
      Instant readAt,
      Instant createdAt) {}

  public record NotificationPage(
      List<NotificationView> items, int page, int size, boolean hasNext, long unreadCount) {}

  public record UnreadCount(long count) {}

  public record Changed(int changed) {}

  /** Fim de uma geração por IA fora da tela: o item já está salvo (deck ou questionário). */
  public record ReadyRequest(
      @NotNull NotificationType type,
      @NotNull UUID targetId,
      @NotNull @Min(1) @Max(500) Integer count) {}

  public record Preferences(
      boolean cardsReady, boolean quizReady, boolean dueSoon, boolean goalReached) {}
}
