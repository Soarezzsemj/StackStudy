import { create } from 'zustand';

/** Toast e anúncio de fim de fase do timer (só memória). */
interface PhaseToastState {
  toast: { id: number; title: string; body: string } | null;
  show: (title: string, body: string) => void;
  dismiss: () => void;
}

let seq = 0;

export const usePhaseToastStore = create<PhaseToastState>((set) => ({
  toast: null,
  show: (title, body) => set({ toast: { id: ++seq, title, body } }),
  dismiss: () => set({ toast: null }),
}));
