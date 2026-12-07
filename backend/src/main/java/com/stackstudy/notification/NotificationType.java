package com.stackstudy.notification;

/** Tipos de aviso guardados no banco. Aviso de fase do pomodoro é só do navegador (Fase 30). */
public enum NotificationType {
  CARDS_READY("notifications.cardsReady.title", "notifications.cardsReady.body"),
  QUIZ_READY("notifications.quizReady.title", "notifications.quizReady.body"),
  DUE_SOON("notifications.dueSoon.title", "notifications.dueSoon.body"),
  GOAL_REACHED("notifications.goalReached.title", "notifications.goalReached.body");

  private final String titleKey;
  private final String bodyKey;

  NotificationType(String titleKey, String bodyKey) {
    this.titleKey = titleKey;
    this.bodyKey = bodyKey;
  }

  public String titleKey() {
    return titleKey;
  }

  public String bodyKey() {
    return bodyKey;
  }
}
