import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { formatClock } from '@/lib/time';
import { useDeepWorkStore } from '@/stores/deepWorkStore';
import { DEFAULT_SETTINGS } from './pomodoro';
import { usePhaseAnnouncer } from './phaseAnnounce';
import { useActiveSession, useDeepWorkSettings } from './queries';
import { useTabSync } from './tabSync';
import { timerView } from './timerView';
import { useCompleteFocus } from './useFocusFlow';
import { useTimerClock } from './useTimerClock';

/** Tentar de novo a conclusão automática depois de uma falha (a sessão segue ativa no servidor). */
const RETRY_COMPLETE_MS = 15_000;

/**
 * Motor do Deep Work, montado no AppShell (vale em qualquer tela): conclui o Pomodoro quando o
 * tempo acaba (também ao reabrir o app, e repete se a conclusão falhar), encerra a pausa, anuncia o
 * fim de cada fase UMA vez (mesmo com várias abas), sincroniza as abas e mostra o tempo no título
 * da aba. Não desenha nada.
 */
export function DeepWorkEngine() {
  const { t } = useTranslation();
  const { data: activeData } = useActiveSession();
  const { data: settings = DEFAULT_SETTINGS } = useDeepWorkSettings();
  // Sessão de sala: quem cuida é a própria sala (RoomEngine).
  const active = activeData?.roomId ? null : activeData;
  const breakState = useDeepWorkStore((s) => s.breakState);
  const completedFocus = useDeepWorkStore((s) => s.completedFocus);
  const setBreak = useDeepWorkStore((s) => s.setBreak);
  const announce = usePhaseAnnouncer();
  const { finish } = useCompleteFocus();
  const completing = useRef<string | null>(null);
  const baseTitle = useRef(document.title);
  useTabSync();

  // O instante do fim da fase (calculado de timestamps) agenda o único timeout da aba oculta.
  const endsAt = useMemo(
    () => timerView(active, breakState, completedFocus, settings, Date.now())?.endsAt ?? null,
    [active, breakState, completedFocus, settings],
  );
  const now = useTimerClock(!!active || !!breakState, endsAt);
  const view = timerView(active, breakState, completedFocus, settings, now);

  // Fim do Pomodoro (também ao reabrir o app depois do fim): conclui uma vez só.
  const overdue = !!active && !!view?.overdue;
  useEffect(() => {
    if (!active || !overdue || completing.current === active.id) return;
    const id = active.id;
    completing.current = id;
    finish(active, undefined, {
      automatic: true,
      // Falhou (rede): o tempo não se perde, a sessão segue ativa. Tenta de novo mais tarde.
      onError: () =>
        window.setTimeout(() => {
          if (completing.current === id) completing.current = null;
        }, RETRY_COMPLETE_MS),
    });
  }, [active, overdue, finish]);

  // Fim da pausa: anuncia uma vez e volta ao ocioso.
  const breakOver = !!breakState && !!view && view.seconds <= 0;
  useEffect(() => {
    if (!breakState || !breakOver) return;
    announce(
      `break-end:${breakState.startedAt}`,
      'FOCUS',
      t('deepWork.alerts.breakDoneTitle'),
      t('deepWork.alerts.breakDoneBody'),
    );
    setBreak(null);
  }, [breakState, breakOver, setBreak, announce, t]);

  // Título da aba: "FOCO 18:41 · StackStudy".
  const titleText = view
    ? `${t(`deepWork.phase.${view.phase}`).toLocaleUpperCase()} ${formatClock(view.seconds)} · StackStudy`
    : null;
  useEffect(() => {
    document.title = titleText ?? baseTitle.current;
  }, [titleText]);

  useEffect(() => {
    const original = baseTitle.current;
    return () => {
      document.title = original;
    };
  }, []);

  return null;
}
