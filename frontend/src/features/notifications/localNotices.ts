import { create } from 'zustand';

/**
 * Avisos LOCAIS (Fase 29 + ponto de integração da Fase 30): vivem só na memória da aba, aparecem no
 * sino e somem ao recarregar. Nunca vão para o banco. O timer do Deep Work chama
 * `publishLocalNotice` a cada mudança de fase; o sino agrupa fases seguidas num aviso só.
 */
export type PomodoroPhase = 'FOCUS' | 'SHORT_BREAK' | 'LONG_BREAK';

export interface LocalNotice {
  id: string;
  /** Instante (ms) da publicação. */
  at: number;
  kind: 'PHASE';
  phase: PomodoroPhase;
  read: boolean;
}

const MAX_LOCAL = 100;

interface LocalNoticeState {
  notices: LocalNotice[];
  publish: (phase: PomodoroPhase, at?: number) => void;
  markAllRead: () => void;
  clear: () => void;
}

let seq = 0;

export const useLocalNoticeStore = create<LocalNoticeState>((set) => ({
  notices: [],
  publish: (phase, at = Date.now()) =>
    set((s) => ({
      notices: [
        ...s.notices,
        { id: `local-${++seq}`, at, kind: 'PHASE' as const, phase, read: false },
      ].slice(-MAX_LOCAL),
    })),
  markAllRead: () => set((s) => ({ notices: s.notices.map((n) => ({ ...n, read: true })) })),
  clear: () => set({ notices: [] }),
}));

/**
 * Ponto de integração para o timer (Fase 30): `publishLocalNotice('FOCUS')` ao voltar ao foco,
 * `'SHORT_BREAK'`/`'LONG_BREAK'` ao começar uma pausa. Nada é gravado no servidor.
 */
export function publishLocalNotice(phase: PomodoroPhase, at?: number): void {
  useLocalNoticeStore.getState().publish(phase, at);
}
