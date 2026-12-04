import { create } from 'zustand';

export type TourNotice = 'skipped' | 'completed';

/*
 * Estado do tour guiado na tela (Fase 28). O estado que vale entre aparelhos fica no servidor
 * (`user.onboardingTourStatus`); aqui só o que está aberto agora.
 */
interface TourState {
  /** Tour na tela (o Cockpit mostra todos os blocos enquanto isso). */
  active: boolean;
  /** "Refazer tour" pedido: abre assim que o Cockpit estiver na tela. */
  requested: boolean;
  /** Aviso breve depois de pular ou concluir. */
  notice: TourNotice | null;
  /** Usuário que já encerrou o tour nesta sessão: não reabre sozinho. */
  handledFor: string | null;
  request: () => void;
  open: () => void;
  finish: (userId: string, notice: TourNotice) => void;
  dismissNotice: () => void;
  /** Fecha sem registrar nada (saiu do Cockpit). */
  close: () => void;
  /** Sai da conta: esquece tudo. */
  reset: () => void;
}

const IDLE = { active: false, requested: false, notice: null, handledFor: null };

export const useTourStore = create<TourState>((set) => ({
  ...IDLE,
  request: () => set({ requested: true, notice: null }),
  open: () => set({ active: true, requested: false, notice: null }),
  finish: (userId, notice) => set({ active: false, notice, handledFor: userId }),
  dismissNotice: () => set({ notice: null }),
  close: () => set({ active: false, notice: null }),
  reset: () => set(IDLE),
}));
