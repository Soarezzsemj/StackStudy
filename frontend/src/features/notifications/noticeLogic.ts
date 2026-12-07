import type { IconName } from '@/components/ui/Icon';
import type { AppNotification, NotificationType } from '@/lib/api/notifications';
import type { LocalNotice, PomodoroPhase } from './localNotices';

/** Contador do sino: acima de 99 vira "99+". */
export function badgeLabel(count: number): string {
  return count > 99 ? '99+' : String(Math.max(0, count));
}

export const TYPE_ICON: Record<NotificationType, IconName> = {
  CARDS_READY: 'flashcards',
  QUIZ_READY: 'checklist',
  DUE_SOON: 'clock',
  GOAL_REACHED: 'target',
};

/** Rótulo da ação por tipo ("Abrir deck →"). */
export const TYPE_ACTION: Record<NotificationType, string> = {
  CARDS_READY: 'notifications.actions.deck',
  QUIZ_READY: 'notifications.actions.quiz',
  DUE_SOON: 'notifications.actions.task',
  GOAL_REACHED: 'notifications.actions.deepWork',
};

/** "agora", "há 2 min", "há 3 h", "há 2 dias" no idioma da interface. */
export function relativeTime(thenMs: number, nowMs: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  const seconds = Math.round((thenMs - nowMs) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  return rtf.format(Math.round(seconds / 86400), 'day');
}

/** Item do painel: aviso do servidor ou aviso local (agrupado) do timer. */
export type FeedItem =
  | { kind: 'server'; id: string; at: number; unread: boolean; notice: AppNotification }
  | {
      kind: 'phase';
      id: string;
      at: number;
      unread: boolean;
      count: number;
      /** Fase do último aviso do grupo. */
      phase: PomodoroPhase;
    };

/**
 * Agrupa avisos de fase SEGUIDOS (sem outro aviso no meio, em ordem de tempo) num só item:
 * 1 aviso = a fase; N = "N mudanças de fase". Avisos do servidor ficam como são.
 */
export function groupPhaseNotices(local: LocalNotice[]): Extract<FeedItem, { kind: 'phase' }>[] {
  if (local.length === 0) return [];
  const sorted = [...local].sort((a, b) => a.at - b.at);
  const last = sorted[sorted.length - 1] as LocalNotice;
  return [
    {
      kind: 'phase',
      id: `phase-group-${last.id}`,
      at: last.at,
      unread: sorted.some((n) => !n.read),
      count: sorted.length,
      phase: last.phase,
    },
  ];
}

/** Junta servidor e local, mais novos primeiro. `unreadOnly` esconde o que já foi lido. */
export function buildFeed(
  server: AppNotification[],
  local: LocalNotice[],
  unreadOnly: boolean,
): FeedItem[] {
  const items: FeedItem[] = [
    ...server.map(
      (n): FeedItem => ({
        kind: 'server',
        id: n.id,
        at: new Date(n.createdAt).getTime(),
        unread: !n.readAt,
        notice: n,
      }),
    ),
    ...groupPhaseNotices(local),
  ];
  return items.filter((i) => !unreadOnly || i.unread).sort((a, b) => b.at - a.at);
}

/** Link seguro: só caminho interno. */
export function safeLink(link: string): string {
  return link.startsWith('/') && !link.startsWith('//') ? link : '/';
}
