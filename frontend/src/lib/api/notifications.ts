import { api } from './client';

// Sino de avisos (Fase 29). O texto vem das chaves de tradução + parâmetros, nunca pronto.

export type NotificationType = 'CARDS_READY' | 'QUIZ_READY' | 'DUE_SOON' | 'GOAL_REACHED';

export interface AppNotification {
  id: string;
  type: NotificationType;
  titleKey: string;
  bodyKey: string;
  params: Record<string, string | number | boolean | null>;
  /** Caminho interno do destino. */
  link: string;
  readAt?: string;
  createdAt: string;
}

export interface NotificationPage {
  items: AppNotification[];
  page: number;
  size: number;
  hasNext: boolean;
  unreadCount: number;
}

export interface NotificationPreferences {
  cardsReady: boolean;
  quizReady: boolean;
  dueSoon: boolean;
  goalReached: boolean;
}

export interface Changed {
  changed: number;
}

export const notificationsApi = {
  list: (unread: boolean, page = 0, size = 20) =>
    api.get<NotificationPage>(`/notifications?unread=${unread}&page=${page}&size=${size}`),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  read: (id: string) => api.post<void>(`/notifications/${id}/read`),
  readAll: () => api.post<Changed>('/notifications/read-all'),
  clear: () => api.post<Changed>('/notifications/clear'),
  undoClear: () => api.post<Changed>('/notifications/undo-clear'),
  /** Prazos em menos de 24 h (gerados na abertura do app, sem job). */
  sync: (tz: string) => api.post<Changed>(`/notifications/sync?tz=${encodeURIComponent(tz)}`),
  /** Geração por IA terminou com a pessoa fora da tela; o item já está salvo. */
  ready: (type: 'CARDS_READY' | 'QUIZ_READY', targetId: string, count: number) =>
    api.post<Changed>('/notifications/ready', { type, targetId, count }),
  preferences: () => api.get<NotificationPreferences>('/notifications/preferences'),
  savePreferences: (p: NotificationPreferences) =>
    api.put<NotificationPreferences>('/notifications/preferences', p),
};
