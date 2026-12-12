import { useCallback } from 'react';
import { publishLocalNotice, type PomodoroPhase } from '@/features/notifications/localNotices';
import { usePhaseToastStore } from './phaseToast';
import { claimPhaseEnd } from './tabSignals';
import { useAlert } from './useAlert';

/**
 * Fim de fase, uma vez só (mesmo com várias abas): aviso local no sino, toast e, conforme as
 * preferências, som e aviso do navegador (`useAlert`). Quem perde a corrida pela chave não anuncia.
 */
export function usePhaseAnnouncer() {
  const alert = useAlert();
  return useCallback(
    (key: string, phase: PomodoroPhase, title: string, body: string) => {
      if (!claimPhaseEnd(key)) return false;
      publishLocalNotice(phase);
      usePhaseToastStore.getState().show(title, body);
      alert(title, body);
      return true;
    },
    [alert],
  );
}
