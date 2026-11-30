import type { AiUsage } from '@/lib/api/ai';

/** Quanto da cota do mês já foi usado (0–100), sem passar dos limites. */
export function usagePercent(usage: Pick<AiUsage, 'used' | 'limit'>): number {
  if (usage.limit <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((usage.used / usage.limit) * 100)));
}

/** Faixa da barra: normal, quase no fim (≥ 80%) ou esgotada. */
export function usageLevel(usage: Pick<AiUsage, 'used' | 'limit'>): 'ok' | 'low' | 'out' {
  if (usage.used >= usage.limit) return 'out';
  return usagePercent(usage) >= 80 ? 'low' : 'ok';
}

/**
 * Data da renovação no fuso da cota (o mesmo do servidor), ex.: "1 de dez." ou "Dec 1". A conta
 * vira à meia-noite do dia 1º, então mostrar só a data basta.
 */
export function formatRenewal(renewsAt: string, language: string, timeZone: string): string {
  const date = new Date(renewsAt);
  try {
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone }).format(
      date,
    );
  } catch {
    // Fuso desconhecido pelo navegador: cai no local.
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(date);
  }
}

/** Data e hora de um aceite/revogação, no idioma da tela. */
export function formatMoment(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
