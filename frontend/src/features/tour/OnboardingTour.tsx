import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Icon } from '@/components/ui';
import { useCockpit } from '@/features/cockpit/queries';
import { accountApi } from '@/lib/api/account';
import { useAuthStore } from '@/stores/authStore';
import { useTourStore, type TourNotice } from '@/stores/tourStore';
import { TourBalloon } from './TourBalloon';
import { findTourTarget } from './tourPosition';
import { isNavStep, tourSteps, type TourStep } from './tourSteps';
import { useIsPhone } from './useIsPhone';

const NOTICE_MS = 12_000;

/** Tour guiado do primeiro acesso: boas-vindas, passos, fim e o aviso com "Refazer tour". */
export function OnboardingTour() {
  const active = useTourStore((s) => s.active);
  const notice = useTourStore((s) => s.notice);
  const save = useMutation({
    mutationFn: accountApi.finishOnboardingTour,
    onSuccess: ({ status }) => {
      const user = useAuthStore.getState().user;
      if (user) useAuthStore.getState().setUser({ ...user, onboardingTourStatus: status });
    },
  });

  function finish(outcome: TourNotice) {
    const user = useAuthStore.getState().user;
    if (!user) return;
    useTourStore.getState().finish(user.id, outcome);
    save.mutate(outcome === 'completed' ? 'COMPLETED' : 'SKIPPED');
  }

  if (active) return <TourRun onFinish={finish} />;
  return notice ? <TourToast notice={notice} failed={save.isError} /> : null;
}

type View = 'welcome' | 'final' | number;

function TourRun({ onFinish }: { onFinish: (outcome: TourNotice) => void }) {
  const { t } = useTranslation();
  const aiEnabled = useAuthStore((s) => s.user?.aiEnabled === true);
  const isPhone = useIsPhone();
  // O tour só começa depois que o Cockpit carregou: antes disso os blocos não existem.
  const cockpit = useCockpit();
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [view, setView] = useState<View>('welcome');
  const direction = useRef<1 | -1>(1);

  // Ao fechar, o foco volta para onde estava (ou para o conteúdo).
  const opener = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const previous = opener.current;
    return () => {
      const back =
        previous && previous !== document.body && previous.isConnected
          ? previous
          : document.getElementById('main');
      back?.focus({ preventScroll: true });
    };
  }, []);

  function start() {
    // No celular os itens do menu só existem com a gaveta aberta.
    const available = tourSteps({ aiEnabled }).filter(
      (s) => (isPhone && isNavStep(s)) || findTourTarget(s.target),
    );
    setSteps(available);
    direction.current = 1;
    setView(available.length > 0 ? 0 : 'final');
  }

  function show(index: number, list: TourStep[]) {
    setView(index < 0 ? 'welcome' : index >= list.length ? 'final' : index);
  }

  function go(from: number, delta: 1 | -1) {
    direction.current = delta;
    show(from + delta, steps);
  }

  /** O elemento sumiu: tira o passo e segue na mesma direção. */
  function drop(index: number) {
    const rest = steps.filter((_, i) => i !== index);
    setSteps(rest);
    show(direction.current === 1 ? index : index - 1, rest);
  }

  if (view === 'welcome') {
    return (
      <Dialog
        key="welcome"
        title={t('tour.welcome.title')}
        onClose={() => onFinish('skipped')}
        footer={
          <>
            <Button variant="secondary" onClick={() => onFinish('skipped')}>
              {t('tour.welcome.later')}
            </Button>
            <Button data-autofocus="" disabled={cockpit.isPending} onClick={start}>
              {t('tour.welcome.start')}
            </Button>
          </>
        }
      >
        <p className="label mb-3 text-action">{t('tour.welcome.eyebrow')}</p>
        <p className="text-sm leading-relaxed text-text-secondary">{t('tour.welcome.body')}</p>
      </Dialog>
    );
  }

  if (view === 'final') {
    return (
      <Dialog
        key="final"
        title={t('tour.final.title')}
        onClose={() => onFinish('completed')}
        footer={
          <>
            <Button variant="secondary" onClick={start}>
              {t('tour.final.again')}
            </Button>
            <Button data-autofocus="" onClick={() => onFinish('completed')}>
              {t('tour.final.done')}
            </Button>
          </>
        }
      >
        <p className="label mb-3 text-action">{t('tour.final.eyebrow')}</p>
        <p className="mb-4 text-sm leading-relaxed text-text-secondary">{t('tour.final.body')}</p>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {(['subject', 'task', 'deck'] as const).map((key, i) => (
            <li key={key} className="card-inner flex items-center gap-3 px-4 py-3 text-sm">
              <span aria-hidden="true" className="tabular text-action">
                {i + 1}
              </span>
              {t(`tour.final.suggestions.${key}`)}
            </li>
          ))}
        </ol>
      </Dialog>
    );
  }

  const step = steps[view];
  if (!step) return null;
  return (
    <TourBalloon
      step={step}
      number={view + 1}
      total={steps.length}
      isPhone={isPhone}
      onNext={() => go(view, 1)}
      onBack={() => go(view, -1)}
      onSkip={() => onFinish('skipped')}
      onMissing={() => drop(view)}
    />
  );
}

/** Aviso breve; não some enquanto o foco ou o ponteiro estiverem nele. */
function TourToast({ notice, failed }: { notice: TourNotice; failed: boolean }) {
  const { t } = useTranslation();
  const dismiss = useTourStore((s) => s.dismissNotice);
  const request = useTourStore((s) => s.request);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (held || failed) return;
    const timer = window.setTimeout(dismiss, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [held, failed, dismiss]);

  return (
    <div
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="print-hidden card fixed bottom-10 left-3 right-3 z-30 flex flex-wrap items-center gap-3 px-4 py-3 shadow-dialog sm:right-auto sm:max-w-xl lg:left-[calc(var(--sidebar-width)+1.5rem)]"
    >
      <p className="min-w-0 flex-1 basis-52 text-sm">
        {t(`tour.toast.${notice}`)}
        {failed && <span className="mt-1 block text-danger">{t('tour.toast.saveError')}</span>}
      </p>
      <Button variant="secondary" onClick={request}>
        {t('tour.toast.redo')}
      </Button>
      <Button variant="ghost" iconOnly aria-label={t('common.close')} onClick={dismiss}>
        <Icon name="close" />
      </Button>
    </div>
  );
}
