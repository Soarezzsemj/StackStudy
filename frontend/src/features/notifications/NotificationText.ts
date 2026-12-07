import type { TFunction } from 'i18next';
import type { AppNotification } from '@/lib/api/notifications';
import { relativeTime } from './noticeLogic';

/** Título e corpo do aviso, montados pelas chaves e pelos parâmetros (nunca concatenados). */
export function noticeText(
  t: TFunction,
  n: AppNotification,
  locale: string,
  nowMs: number,
): { title: string; body: string } {
  const params: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(n.params)) {
    if (typeof v === 'string' || typeof v === 'number') params[k] = v;
  }
  if (n.type === 'QUIZ_READY' && !params.name) params.name = t('quizzes.untitled');
  if (n.type === 'DUE_SOON' && typeof params.dueAt === 'string') {
    params.when = relativeTime(new Date(params.dueAt).getTime(), nowMs, locale);
  }
  if (n.type === 'GOAL_REACHED' && typeof params.minutes === 'number') {
    params.hours = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
      params.minutes / 60,
    );
  }
  return { title: t(n.titleKey, params), body: t(n.bodyKey, params) };
}
