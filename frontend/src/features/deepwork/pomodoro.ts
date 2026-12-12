import type { DeepWorkSettings } from '@/lib/api/deepwork';

export type BreakKind = 'shortBreak' | 'longBreak';

/** Pausa em andamento (só no navegador; não vira sessão no servidor). */
export interface BreakState {
  kind: BreakKind;
  /** Início em ms (relógio local). */
  startedAt: number;
  durationSeconds: number;
}

export const DEFAULT_SETTINGS: DeepWorkSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  weeklyGoalMinutes: 600,
  soundEnabled: true,
  notificationsEnabled: false,
};

/**
 * Pausa depois de concluir um foco. `completedFocus` já inclui o que acabou de terminar: a cada
 * `longBreakEvery` focos vem a pausa longa.
 */
export function nextBreak(
  completedFocus: number,
  settings: DeepWorkSettings,
  now: number,
): BreakState {
  const every = Math.max(1, settings.longBreakEvery);
  const long = completedFocus > 0 && completedFocus % every === 0;
  return {
    kind: long ? 'longBreak' : 'shortBreak',
    startedAt: now,
    durationSeconds: (long ? settings.longBreakMinutes : settings.shortBreakMinutes) * 60,
  };
}

/**
 * Pausa depois de um foco que terminou em `endedAt` (ms). Conta a partir do fim PLANEJADO do foco,
 * não de "agora": se o app ficou fechado, a pausa já pode ter passado (inteira ou em parte).
 * Devolve a pausa em andamento ou `null` se já venceu (o Deep Work não inicia um novo foco
 * sozinho: a pessoa só recebe o aviso "pronto para o próximo foco").
 */
export function catchUpBreak(
  completedFocus: number,
  settings: DeepWorkSettings,
  endedAt: number,
  now: number,
): BreakState | null {
  const pause = nextBreak(completedFocus, settings, Math.min(endedAt, now));
  return breakRemaining(pause, now) > 0 ? pause : null;
}

/** Segundos restantes da pausa (nunca negativo). */
export function breakRemaining(state: BreakState, now: number): number {
  return Math.max(0, Math.ceil(state.durationSeconds - (now - state.startedAt) / 1000));
}

/** Posição no ciclo atual (0..every-1) para os indicadores de progresso. */
export function cyclePosition(completedFocus: number, every: number): number {
  return completedFocus % Math.max(1, every);
}
