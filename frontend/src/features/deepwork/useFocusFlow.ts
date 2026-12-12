import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { ActiveSession, CompleteInput } from '@/lib/api/deepwork';
import { useDeepWorkStore } from '@/stores/deepWorkStore';
import { DEFAULT_SETTINGS, catchUpBreak } from './pomodoro';
import { usePhaseAnnouncer } from './phaseAnnounce';
import { useDeepWorkSettings, useSessionActions } from './queries';

export { useAlert } from './useAlert';

/**
 * Conclui a sessão de foco. No Pomodoro, conta o ciclo e já começa a pausa (curta ou longa) no
 * navegador. Usado pelo botão "Concluir", pelo "Pular fase" do chip e pelo fim automático do timer
 * (que anuncia o fim da fase uma vez só, mesmo com várias abas).
 */
export function useCompleteFocus() {
  const { t } = useTranslation();
  const { complete } = useSessionActions();
  const { data: settings = DEFAULT_SETTINGS } = useDeepWorkSettings();
  const announce = usePhaseAnnouncer();
  const { mutate } = complete;

  const finish = useCallback(
    (
      session: ActiveSession,
      input?: CompleteInput,
      options?: { automatic?: boolean; onError?: () => void },
    ) => {
      mutate(
        { id: session.id, input },
        {
          onError: options?.onError,
          onSuccess: () => {
            if (session.mode !== 'POMODORO') return;
            const store = useDeepWorkStore.getState();
            const now = Date.now();
            // Fim automático: a pausa conta do fim planejado do foco (timestamps), então ao reabrir
            // o app depois de um tempo as fases vencidas ficam para trás, uma vez só.
            const plannedEnd = options?.automatic
              ? Date.parse(session.startedAt) +
                (session.pausedSeconds + (session.plannedMinutes ?? 0) * 60) * 1000 -
                session.offsetMs
              : now;
            const completed = store.completedFocus + 1;
            const pause = catchUpBreak(completed, settings, plannedEnd, now);
            store.focusCompleted(pause);
            if (!options?.automatic) return;
            if (pause) {
              announce(
                `focus-end:${session.id}`,
                pause.kind === 'longBreak' ? 'LONG_BREAK' : 'SHORT_BREAK',
                t('deepWork.alerts.focusDoneTitle'),
                t(`deepWork.alerts.focusDoneBody.${pause.kind}`, {
                  minutes: Math.round(pause.durationSeconds / 60),
                }),
              );
            } else {
              // A pausa também já passou: só resta avisar que dá para começar o próximo foco.
              announce(
                `focus-end:${session.id}`,
                'FOCUS',
                t('deepWork.alerts.breakDoneTitle'),
                t('deepWork.alerts.breakDoneBody'),
              );
            }
          },
        },
      );
    },
    [mutate, settings, announce, t],
  );

  return { finish, isPending: complete.isPending, error: complete.error };
}
