import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button, ProgressBar } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useUiStore } from '@/stores/uiStore';
import { findTourTarget, placeBalloon, type BalloonPlacement, type Rect } from './tourPosition';
import { isNavStep, type TourStep } from './tourSteps';

interface TourBalloonProps {
  step: TourStep;
  number: number;
  total: number;
  isPhone: boolean;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** O elemento do passo não existe na tela. */
  onMissing: () => void;
}

/** Quadros de animação esperados pelo elemento (a gaveta do celular leva um para montar). */
const MAX_TRIES = 10;
const FOCUSABLE = 'button:not([disabled]), a[href]';

const sameRect = (a: Rect | null, b: Rect) =>
  !!a && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

/**
 * Um passo do tour: escurece a tela, contorna o elemento real e mostra o balão (painel no pé da
 * tela no celular). Nada é clicável por trás; nada é clicado sozinho.
 */
export function TourBalloon(props: TourBalloonProps) {
  const { step, number, total, isPhone } = props;
  const { t } = useTranslation();
  const titleId = useId();
  const textId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [placement, setPlacement] = useState<BalloonPlacement | null>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  const callbacks = useRef(props);
  callbacks.current = props;

  // Celular: o item do menu só aparece com a gaveta aberta.
  const drawer = isPhone && isNavStep(step);
  useEffect(() => {
    useUiStore.getState().setMobileNavOpen(drawer);
  }, [drawer]);
  useEffect(() => () => useUiStore.getState().setMobileNavOpen(false), []);

  useEffect(() => {
    setTarget(null);
    let tries = 0;
    let frame = 0;
    const look = () => {
      const found = findTourTarget(step.target);
      if (found) setTarget(found);
      else if (++tries < MAX_TRIES) frame = requestAnimationFrame(look);
      else callbacks.current.onMissing();
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // Painel do celular: reserva o espaço dele para o destaque não ficar escondido atrás.
  useLayoutEffect(() => {
    setSheetHeight(isPhone ? (panelRef.current?.offsetHeight ?? 0) : 0);
  }, [isPhone, step]);
  useLayoutEffect(() => {
    if (!isPhone) return;
    document.body.dataset.tourSheet = '';
    document.body.style.setProperty('--tour-sheet-height', `${sheetHeight}px`);
    return () => {
      delete document.body.dataset.tourSheet;
      document.body.style.removeProperty('--tour-sheet-height');
    };
  }, [isPhone, sheetHeight]);

  // Rola até o elemento e acompanha rolagem, redimensionamento e conteúdo que chega depois.
  useEffect(() => {
    if (!target) return;
    target.scrollIntoView?.({ block: isPhone || !isNavStep(step) ? 'start' : 'nearest' });
    let current = target;
    let frame = 0;
    const update = () => {
      if (!current.isConnected) current = findTourTarget(step.target) ?? current;
      const box = current.getBoundingClientRect();
      const next = { top: box.top, left: box.left, width: box.width, height: box.height };
      setRect((prev) => (sameRect(prev, next) ? prev : next));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(target);
    const main = document.getElementById('main');
    const content = new MutationObserver(schedule);
    if (main) content.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      resize?.disconnect();
      content.disconnect();
    };
  }, [target, step, isPhone, sheetHeight]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (isPhone || !rect || !panel) {
      setPlacement(null);
      return;
    }
    setPlacement(
      placeBalloon(
        rect,
        { width: panel.offsetWidth, height: panel.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [rect, isPhone, step]);

  // Diálogo modal: foco preso, Esc sai, setas navegam, atalhos do app ficam parados.
  useEffect(() => {
    const focusInside = () => {
      if (!panelRef.current?.contains(document.activeElement)) {
        nextRef.current?.focus({ preventScroll: true });
      }
    };
    focusInside();
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        callbacks.current.onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        callbacks.current.onNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        callbacks.current.onBack();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
      } else if (e.key === 'Tab') {
        const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
        if (items.length === 0) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    // A gaveta do celular puxa o foco para ela ao abrir: devolve para o balão.
    const onFocus = () => queueMicrotask(focusInside);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
    };
  }, []);

  const base = `tour.steps.${step.key}`;
  const title = t(`${base}.title`);
  const label = t('tour.stepLabel', { n: number, total });

  return createPortal(
    <div className="print-hidden fixed inset-0 z-50">
      {/* Sem destaque ainda, o fundo inteiro fica escuro. */}
      {rect ? (
        <div
          aria-hidden="true"
          data-testid="tour-spotlight"
          className="tour-spotlight fixed"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      ) : (
        <div aria-hidden="true" className="tour-scrim fixed inset-0" />
      )}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        className={cn(
          'card fixed flex flex-col shadow-dialog',
          isPhone
            ? 'inset-x-0 bottom-0 max-h-[60dvh] rounded-b-none'
            : 'max-h-[calc(100dvh-1.5rem)] w-[min(25rem,calc(100vw-1.5rem))]',
        )}
        style={
          isPhone
            ? undefined
            : placement
              ? { top: placement.top, left: placement.left }
              : { right: 12, bottom: 12 }
        }
      >
        {placement?.side === 'right' && (
          <span
            aria-hidden="true"
            className="absolute -left-[7px] h-3.5 w-3.5 rotate-45 border-b border-l border-border bg-surface"
            style={{ top: placement.arrowTop }}
          />
        )}
        <header className="flex shrink-0 flex-col gap-2 px-5 pt-3">
          <div className="flex items-center justify-between gap-3">
            <p className="label tabular text-text-muted">
              {label} · {t(`tour.kind.${step.kind}`)}
            </p>
            <Button variant="ghost" className="-mr-3 shrink-0 underline" onClick={props.onSkip}>
              {t('tour.skip')}
            </Button>
          </div>
          <ProgressBar value={number} max={total} label={t('tour.progress')} />
        </header>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5 py-3">
          <h2 id={titleId} className="card-title">
            {title}
          </h2>
          <div id={textId} className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed">
              {t(`${base}.${step.aiText ? 'bodyAi' : 'body'}`)}
            </p>
            {step.items.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {step.items.map((item) => (
                  <li key={item} className="flex gap-2 text-sm text-text-secondary">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-action"
                    />
                    <span>
                      <strong className="text-text">{t(`${base}.items.${item}.k`)}</strong> ·{' '}
                      {t(`${base}.items.${item}.v`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="card-inner flex gap-3 px-3 py-2 text-xs text-text-secondary">
              <span className="label text-action">{t('tour.tip')}</span>
              {t(`${base}.tip`)}
            </p>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
          {!isPhone && <span className="text-xs text-text-muted">{t('tour.keys')}</span>}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={props.onBack}>
              {t('tour.back')}
            </Button>
            <Button ref={nextRef} onClick={props.onNext}>
              {number === total ? t('tour.finish') : t('tour.next')}
            </Button>
          </div>
        </footer>
        <p className="sr-only" aria-live="polite">
          {label}: {title}
        </p>
      </div>
    </div>,
    document.body,
  );
}
