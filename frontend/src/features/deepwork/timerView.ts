import type { ActiveSession, DeepWorkSettings } from '@/lib/api/deepwork';
import { displaySeconds, elapsedSeconds } from './clock';
import { breakRemaining, cyclePosition, type BreakState } from './pomodoro';

// Visão do timer para o chip e o painel (Fase 30). Não guarda nada: deriva do que o Deep Work já
// tem (sessão do servidor + pausa no navegador) e calcula tudo a partir de timestamps.

export type TimerPhase = 'focus' | 'paused' | 'shortBreak' | 'longBreak';

export interface TimerView {
  phase: TimerPhase;
  /** Contagem regressiva (Pomodoro e pausas) ou progressiva (Flow). */
  seconds: number;
  /** Duração da fase, para a barra (0 = sem total, como no Flow). */
  totalSeconds: number;
  /** 0 a 1 (0 sem total). */
  progress: number;
  /** Posição no ciclo, 1 a `cycleTotal`. */
  cycle: number;
  cycleTotal: number;
  flow: boolean;
  subjectId?: string;
  /** Instante local (ms) em que a fase acaba; null se pausada ou sem fim (Flow). */
  endsAt: number | null;
  /** O foco passou do fim e ainda não foi concluído (ex.: falha ao salvar). */
  overdue: boolean;
}

export function timerView(
  active: ActiveSession | null | undefined,
  breakState: BreakState | null,
  completedFocus: number,
  settings: Pick<DeepWorkSettings, 'longBreakEvery'>,
  now: number,
): TimerView | null {
  const every = Math.max(1, settings.longBreakEvery);
  const position = cyclePosition(completedFocus, every);

  if (active) {
    const flow = active.mode !== 'POMODORO' || !active.plannedMinutes;
    const total = flow ? 0 : active.plannedMinutes! * 60;
    const seconds = displaySeconds(active, now);
    const paused = !!active.pausedAt;
    const endsAt =
      flow || paused
        ? null
        : Date.parse(active.startedAt) + (active.pausedSeconds + total) * 1000 - active.offsetMs;
    return {
      phase: paused ? 'paused' : 'focus',
      seconds,
      totalSeconds: total,
      progress: total ? Math.min(1, elapsedSeconds(active, now) / total) : 0,
      cycle: position + 1,
      cycleTotal: every,
      flow,
      subjectId: active.subjectId,
      endsAt,
      overdue: !flow && !paused && seconds <= 0,
    };
  }

  if (breakState) {
    const seconds = breakRemaining(breakState, now);
    const total = breakState.durationSeconds;
    return {
      phase: breakState.kind,
      seconds,
      totalSeconds: total,
      progress: total ? Math.min(1, Math.max(0, 1 - seconds / total)) : 0,
      // Durante a pausa, o ciclo mostrado é o do foco que acabou de terminar.
      cycle: position === 0 ? every : position,
      cycleTotal: every,
      flow: false,
      endsAt: breakState.startedAt + breakState.durationSeconds * 1000,
      overdue: false,
    };
  }
  return null;
}

/** Texto de leitor de tela do chip: sem segundos (não se anuncia cada tick). */
export function chipLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  view: TimerView,
): string {
  const phase = t(`deepWork.phase.${view.phase}`);
  const minutes = view.flow ? Math.floor(view.seconds / 60) : Math.ceil(view.seconds / 60);
  return t(view.flow ? 'timer.chipElapsed' : 'timer.chipRemaining', { phase, count: minutes });
}
