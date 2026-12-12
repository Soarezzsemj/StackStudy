import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Icon, ProgressBar } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { useSubjects } from '@/features/stack/queries';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/time';
import { useDeepWorkStore } from '@/stores/deepWorkStore';
import { DEFAULT_SETTINGS } from './pomodoro';
import { usePhaseToastStore } from './phaseToast';
import { useActiveSession, useDeepWorkSettings, useSessionActions } from './queries';
import { chipLabel, timerView, type TimerPhase, type TimerView } from './timerView';
import { useCompleteFocus } from './useFocusFlow';
import { useTimerClock } from './useTimerClock';

const DOT: Record<TimerPhase, string> = {
  focus: 'bg-action',
  paused: 'bg-text-muted',
  shortBreak: 'bg-info',
  longBreak: 'bg-info',
};

/**
 * Chip do timer de foco no cabeçalho (Fase 30): só aparece com sessão ou pausa em andamento. Mostra
 * fase e tempo; o clique abre o painel com os controles. Nada aqui guarda estado do timer: tudo vem
 * do Deep Work (sessão do servidor + pausa no navegador), em qualquer tela.
 */
export function DeepWorkChip() {
  const { t } = useTranslation();
  const { data: activeData } = useActiveSession();
  const { data: settings = DEFAULT_SETTINGS } = useDeepWorkSettings();
  const active = activeData?.roomId ? null : activeData;
  const breakState = useDeepWorkStore((s) => s.breakState);
  const completedFocus = useDeepWorkStore((s) => s.completedFocus);
  const [open, setOpen] = useState(false);
  const [spoken, setSpoken] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const previous = useRef<TimerPhase | null>(null);

  const enabled = !!active || !!breakState;
  const first = timerView(active, breakState, completedFocus, settings, Date.now());
  const now = useTimerClock(enabled, first?.endsAt ?? null);
  const view = timerView(active, breakState, completedFocus, settings, now);

  // Só a MUDANÇA de fase é anunciada (educadamente); nunca cada segundo.
  const phase = view?.phase ?? null;
  useEffect(() => {
    if (phase && previous.current && previous.current !== phase) {
      setSpoken(t('timer.phaseNow', { phase: t(`deepWork.phase.${phase}`) }));
    }
    previous.current = phase;
  }, [phase, t]);

  // Estável: o painel só foca ao abrir, nunca a cada tick do relógio.
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  return (
    <>
      {view && (
        <div className="relative">
          <button
            ref={buttonRef}
            type="button"
            aria-label={chipLabel(t, view)}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((v) => !v)}
            className={cn(
              'flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill border px-3 text-sm transition-colors',
              view.phase === 'paused'
                ? 'border-border-control/60 bg-bg/60 text-text-muted hover:border-text-muted'
                : 'border-action/40 bg-action/10 text-text hover:border-action',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-2.5 w-2.5 shrink-0 rounded-full',
                DOT[view.phase],
                view.phase !== 'paused' && 'motion-safe:animate-pulse',
              )}
            />
            <span className="hidden text-xs font-semibold uppercase tracking-wide sm:inline">
              {t(`deepWork.phase.${view.phase}`)}
            </span>
            <span className="tabular font-semibold" aria-hidden="true">
              {formatClock(view.seconds)}
            </span>
          </button>
          {open && (
            <TimerPanel id={panelId} view={view} subjectId={view.subjectId} onClose={close} />
          )}
        </div>
      )}
      <span role="status" className="sr-only">
        {spoken}
      </span>
      <PhaseToastHost />
    </>
  );
}

function TimerPanel({
  id,
  view,
  subjectId,
  onClose,
}: {
  id: string;
  view: TimerView;
  subjectId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const { data: activeData } = useActiveSession();
  const active = activeData?.roomId ? null : activeData;
  const { data: subjects = [] } = useSubjects();
  const { pause, resume, complete } = useSessionActions();
  const { finish } = useCompleteFocus();
  const setBreak = useDeepWorkStore((s) => s.setBreak);
  const resetCycle = useDeepWorkStore((s) => s.resetCycle);
  const subject = subjects.find((s) => s.id === subjectId);
  const inBreak = view.phase === 'shortBreak' || view.phase === 'longBreak';
  const paused = view.phase === 'paused';
  const busy = pause.isPending || resume.isPending || complete.isPending;
  const error = pause.error ?? resume.error ?? (complete.isError ? complete.error : null);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Foco entra no painel só na abertura (montagem).
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>('button, a')?.focus();
  }, []);

  // Esc fecha e devolve o foco ao chip; clicar fora fecha.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    }
    function onPointer(e: MouseEvent) {
      const panel = panelRef.current;
      const target = e.target as Node;
      if (panel && !panel.contains(target) && !panel.parentElement?.contains(target))
        closeRef.current();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, []);

  function skipPhase() {
    if (inBreak) setBreak(null);
    else if (active) finish(active);
    onClose();
  }

  function endSession() {
    if (inBreak) {
      // Nada a salvar: o foco já foi gravado quando a pausa começou.
      resetCycle();
      onClose();
      return;
    }
    if (!active) return;
    complete.mutate(
      { id: active.id },
      {
        onSuccess: (saved) => {
          const minutes = Math.round(saved.effectiveSeconds / 60);
          usePhaseToastStore
            .getState()
            .show(
              t('timer.savedTitle'),
              minutes >= 1 ? t('timer.savedBody', { count: minutes }) : t('timer.savedShort'),
            );
          onClose();
        },
      },
    );
  }

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label={t('timer.panelLabel')}
      className={cn(
        'z-50 flex flex-col gap-4 rounded-card border border-border bg-surface p-4 shadow-dialog',
        // Celular: painel de baixo, na largura da tela; maiores: ancorado ao chip.
        'fixed inset-x-2 bottom-12 max-h-[calc(100dvh-6rem)] overflow-y-auto',
        'sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80',
      )}
    >
      <p className="label m-0 flex items-center gap-2 text-text-muted">
        <span>{t('timer.heading')}</span>
        {subject && (
          <>
            <span aria-hidden="true">·</span>
            <span className="flex min-w-0 items-center gap-1.5 normal-case">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: subject.color }}
              />
              <span className="truncate">{subject.name}</span>
            </span>
          </>
        )}
      </p>

      <div className="flex flex-col gap-1">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-text-secondary">
          {t(`deepWork.phase.${view.phase}`)}
        </p>
        <p className="tabular m-0 text-5xl font-[650] leading-none tracking-title">
          {formatClock(view.seconds)}
        </p>
      </div>

      {view.totalSeconds > 0 && (
        <ProgressBar
          value={Math.round(view.progress * 100)}
          label={t('timer.progress')}
          color={inBreak ? 'var(--info)' : undefined}
        />
      )}

      {!view.flow && (
        <div
          role="img"
          aria-label={t('timer.cycle', { current: view.cycle, total: view.cycleTotal })}
          className="flex flex-col gap-2"
        >
          <p aria-hidden="true" className="m-0 text-sm text-text-secondary">
            {t('timer.cycle', { current: view.cycle, total: view.cycleTotal })}
          </p>
          <div aria-hidden="true" className="flex items-center gap-2">
            {Array.from({ length: view.cycleTotal }, (_, i) => (
              <span
                key={i}
                className={cn(
                  'h-1.5 w-7 rounded-pill',
                  i + 1 < view.cycle || (inBreak && i + 1 === view.cycle)
                    ? 'bg-action'
                    : i + 1 === view.cycle
                      ? 'bg-info'
                      : 'bg-border',
                )}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!inBreak && active && (
          <Button
            disabled={busy}
            onClick={() => (paused ? resume.mutate(active.id) : pause.mutate(active.id))}
          >
            {paused ? t('deepWork.resume') : t('deepWork.pause')}
          </Button>
        )}
        {!view.flow && (
          <Button variant="secondary" disabled={busy} onClick={skipPhase}>
            {t('timer.skip')}
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-danger">
          {complete.isError ? t('timer.saveFailed') : errorMessage(t, error)}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <Link
          to="/deep-work"
          onClick={onClose}
          className="link-target text-sm font-semibold text-action underline underline-offset-4"
        >
          {t('timer.open')}
        </Link>
        <Button variant="ghost" disabled={busy} onClick={endSession}>
          {complete.isError ? t('timer.retry') : t('timer.end')}
        </Button>
      </div>
    </div>
  );
}

const TOAST_MS = 6000;

/** Toast do fim de fase e do resumo ao encerrar: região `aria-live` que já existe antes do texto. */
function PhaseToastHost() {
  const { t } = useTranslation();
  const toast = usePhaseToastStore((s) => s.toast);
  const dismiss = usePhaseToastStore((s) => s.dismiss);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(dismiss, TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-28 z-50 flex justify-end sm:inset-x-auto sm:bottom-24 sm:right-4"
    >
      {toast && (
        <div
          key={toast.id}
          className="pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-card border border-border bg-surface-raised p-3 shadow-dialog"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="break-words text-sm font-semibold">{toast.title}</span>
            <span className="break-words text-sm text-text-secondary">{toast.body}</span>
          </div>
          <Button
            variant="ghost"
            iconOnly
            aria-label={t('notifications.closeToast')}
            onClick={dismiss}
          >
            <Icon name="close" size={16} />
          </Button>
        </div>
      )}
    </div>
  );
}
