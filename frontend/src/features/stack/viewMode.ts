import { useCallback, useState } from 'react';

/** Visão da The Stack: quadro (padrão, Fase 15) ou lista por prazo. */
export type StackView = 'board' | 'list';

/** Só a visão escolhida fica no navegador (não é dado da conta). */
export const STACK_VIEW_KEY = 'stackstudy.stackView';

export function readStackView(): StackView {
  try {
    return localStorage.getItem(STACK_VIEW_KEY) === 'list' ? 'list' : 'board';
  } catch {
    // Armazenamento bloqueado: fica o padrão.
    return 'board';
  }
}

export function useStackView(): [StackView, (view: StackView) => void] {
  const [view, setView] = useState<StackView>(readStackView);
  const change = useCallback((next: StackView) => {
    setView(next);
    try {
      localStorage.setItem(STACK_VIEW_KEY, next);
    } catch {
      // Sem armazenamento: a troca vale só até recarregar.
    }
  }, []);
  return [view, change];
}
