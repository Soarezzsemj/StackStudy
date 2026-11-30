import type { BillingInterval, PlanCard, Subscription } from '@/lib/api/billing';

// Planos e assinatura (Fase 22): lógica pura das telas. Nenhuma conta de cobrança acontece aqui
// (preço e plano vêm do servidor); só formatação e o que mostrar.

/** "R$ 19,90" (centavos → moeda do catálogo). */
export function formatMoney(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

/** 5 MB, 500 MB, 5 GB (base 1024, como a configuração do servidor). */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  const rounded = value >= 10 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1);
  return `${rounded} ${units[i]}`;
}

/** Preço do plano na periodicidade escolhida. */
export function priceOf(card: PlanCard, interval: BillingInterval): number {
  return interval === 'YEAR' ? card.yearlyCents : card.monthlyCents;
}

/** Economia do anual frente a 12 meses (%, para baixo); 0 se não houver. */
export function yearlySavings(card: PlanCard): number {
  const twelve = card.monthlyCents * 12;
  if (twelve <= 0 || card.yearlyCents <= 0 || card.yearlyCents >= twelve) return 0;
  return Math.floor(((twelve - card.yearlyCents) / twelve) * 100);
}

/** Maior economia entre os planos pagos (rótulo do botão "Anual"). */
export function bestSavings(cards: PlanCard[]): number {
  return cards.reduce((best, c) => Math.max(best, yearlySavings(c)), 0);
}

export interface Feature {
  key: string;
  values?: Record<string, string | number>;
}

/** Linhas do cartão do plano (chaves de tradução em `billing.feature`). */
export function featuresOf(card: PlanCard): Feature[] {
  const out: Feature[] = [
    { key: 'ai', values: { count: card.aiGenerations } },
    {
      key: 'files',
      values: { size: formatBytes(card.maxFileBytes), pages: card.maxPages },
    },
    { key: 'storage', values: { size: formatBytes(card.storageBytes) } },
    card.historyDays > 0
      ? { key: 'history', values: { count: card.historyDays } }
      : { key: 'historyFull' },
    { key: `studyPlan.${card.studyPlan}` },
    { key: `model.${card.aiModel}` },
  ];
  if (card.earlyAccess) out.push({ key: 'earlyAccess' });
  return out;
}

/** Percentual de uso para as barras (0–100). */
export function usagePercent(used: number, limit: number): number {
  if (limit <= 0) return used > 0 ? 100 : 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** Algo que a tela precisa explicar antes de cancelar (dados ficariam só leitura no Grátis). */
export function hasReadOnlyOnFree(sub: Subscription): boolean {
  return sub.onFree.notes || sub.onFree.studyPlans > 0;
}

/**
 * Assinatura "mudou" depois de uma ação (o webhook chegou): compara o que a tela mostra. Usado
 * para parar o "processando".
 */
export function signature(sub: Subscription | undefined): string {
  if (!sub) return '';
  return [
    sub.plan,
    sub.state,
    sub.interval ?? '',
    sub.cancelAtPeriodEnd,
    sub.pendingPlan ?? '',
    sub.pendingInterval ?? '',
  ].join('|');
}

/** "28/12/2026" no idioma da tela. */
export function formatDate(iso: string | undefined, locale: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short' }).format(new Date(iso));
}

const RANK = { FREE: 0, STUDENT: 1, PRO: 2 } as const;

/**
 * Mesma regra do servidor, só para avisar antes: upgrade na mesma periodicidade vale já (cobrança
 * proporcional); o resto vale na renovação.
 */
export function isImmediate(
  current: { plan: keyof typeof RANK; interval?: BillingInterval },
  target: { plan: keyof typeof RANK; interval: BillingInterval },
): boolean {
  return RANK[target.plan] > RANK[current.plan] && target.interval === current.interval;
}
