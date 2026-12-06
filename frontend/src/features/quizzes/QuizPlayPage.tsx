import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  Chip,
  Dialog,
  ErrorState,
  Icon,
  LoadingState,
  PageTitle,
  ProgressBar,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import {
  useAnswer,
  useFinishAttempt,
  useFlagItem,
  useQuizCard,
  useQuizzesAttempt,
  useReportQuestion,
  useStartAttempt,
} from './queries';
import { ReportButton, SourceChip } from './QuizParts';
import {
  blankCount,
  firstOpenIndex,
  formatDuration,
  itemState,
  nextIndex,
  optionIndexFromKey,
  skipIndex,
} from './quizzesLogic';

/**
 * Responder (modo estudo): uma questão por vez, "Confirmar" trava a resposta e mostra o retorno.
 * A tentativa fica no servidor: sair e voltar retoma de onde parou. `?attempt=` escolhe a
 * tentativa; sem ele, retoma a em andamento ou começa uma nova.
 */
export function QuizPlayPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const attemptId = params.get('attempt') ?? undefined;
  const card = useQuizCard(attemptId ? undefined : id);
  const start = useStartAttempt();
  const startedRef = useRef(false);

  // Sem `?attempt=`: retoma a tentativa em andamento ou começa uma (uma vez só).
  useEffect(() => {
    if (attemptId || !card.data || startedRef.current) return;
    startedRef.current = true;
    if (card.data.inProgressAttemptId) {
      setParams({ attempt: card.data.inProgressAttemptId }, { replace: true });
      return;
    }
    start.mutate(id, {
      onSuccess: (attempt) => setParams({ attempt: attempt.id }, { replace: true }),
    });
  }, [attemptId, card.data, id, setParams, start]);

  if (!attemptId) {
    const error = card.error ?? start.error;
    return <PlayShell>{error ? <PlayError error={error} /> : <LoadingState />}</PlayShell>;
  }
  return <Player key={attemptId} quizId={id} attemptId={attemptId} />;
}

function PlayShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle eyebrow={t('quizzes.eyebrow')} title={t('quizzes.play.title')} />
      {children}
    </>
  );
}

function PlayError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return <ErrorState message={errorMessage(t, error)} onRetry={onRetry} />;
}

function Player({ quizId, attemptId }: { quizId: string; attemptId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const attempt = useQuizzesAttempt(attemptId);
  const [index, setIndex] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const finish = useFinishAttempt(attemptId);

  // Tempo decorrido: o que o servidor já guardou + o tempo desta visita.
  const baseRef = useRef<number | null>(null);
  const openedAt = useRef(Date.now());
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const data = attempt.data;
  if (data && baseRef.current === null) baseRef.current = data.elapsedSeconds;
  // Onde começa e se já estava terminada: lidos uma vez, para a tela não pular a questão que
  // acabou de ser respondida (o retorno fica até "Próxima").
  const startRef = useRef<{ index: number; finished: boolean } | null>(null);
  if (data && startRef.current === null) {
    startRef.current = { index: firstOpenIndex(data), finished: !!data.finishedAt };
  }
  const elapsed = (baseRef.current ?? 0) + Math.floor((Date.now() - openedAt.current) / 1000);
  const resultPath = `/quizzes/${quizId}/result?attempt=${attemptId}`;

  // Tentativa já terminada: o lugar dela é o resultado.
  const alreadyFinished = startRef.current?.finished === true;
  useEffect(() => {
    if (alreadyFinished) navigate(resultPath, { replace: true });
  }, [alreadyFinished, navigate, resultPath]);

  if (attempt.isPending) {
    return (
      <PlayShell>
        <LoadingState />
      </PlayShell>
    );
  }
  if (attempt.isError || !data) {
    return (
      <PlayShell>
        <PlayError error={attempt.error} onRetry={() => void attempt.refetch()} />
      </PlayShell>
    );
  }
  const current = index ?? startRef.current?.index ?? 0;
  const item = data.items[current];
  if (!item) return null;

  function goResultOrFinish() {
    if (data?.finishedAt) {
      navigate(resultPath);
      return;
    }
    finish.mutate(elapsed, { onSuccess: () => navigate(resultPath) });
  }

  return (
    <>
      <PageTitle
        eyebrow={t('quizzes.eyebrow')}
        title={data.quizTitle ?? t('quizzes.untitled')}
        actions={
          <>
            <span
              className="tabular inline-flex items-center gap-1 text-sm text-text-secondary"
              aria-label={t('quizzes.play.elapsedLabel', { time: formatDuration(elapsed) })}
            >
              <Icon name="clock" size={16} aria-hidden />
              {formatDuration(elapsed)}
            </span>
            <Button variant="secondary" onClick={() => setFinishing(true)}>
              {t('quizzes.play.finish')}
            </Button>
            <Button variant="ghost" onClick={() => setLeaving(true)}>
              {t('quizzes.play.leave')}
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <QuestionPanel
          key={item.id}
          attempt={data}
          item={item}
          current={current}
          elapsed={elapsed}
          dialogOpen={leaving || finishing}
          onGo={setIndex}
          onResult={goResultOrFinish}
          onEscape={() => setLeaving(true)}
        />
        <Navigator attempt={data} current={current} onGo={setIndex} />
      </div>
      {leaving && (
        <Dialog
          title={t('quizzes.play.leaveTitle')}
          onClose={() => setLeaving(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setLeaving(false)}>
                {t('quizzes.play.keepGoing')}
              </Button>
              <Button onClick={() => navigate('/quizzes')}>{t('quizzes.play.leaveConfirm')}</Button>
            </>
          }
        >
          <p>{t('quizzes.play.leaveBody')}</p>
        </Dialog>
      )}
      {finishing && (
        <Dialog
          title={t('quizzes.play.finishTitle')}
          onClose={() => setFinishing(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setFinishing(false)}>
                {t('quizzes.play.keepGoing')}
              </Button>
              <Button onClick={goResultOrFinish} disabled={finish.isPending}>
                {t('quizzes.play.finishConfirm')}
              </Button>
            </>
          }
        >
          <p>
            {blankCount(data) > 0
              ? t('quizzes.play.finishBlank', { count: blankCount(data) })
              : t('quizzes.play.finishAll')}
          </p>
          {finish.error ? <PlayError error={finish.error} /> : null}
        </Dialog>
      )}
    </>
  );
}

function isTypingTarget(target: HTMLElement | null): boolean {
  const tag = target?.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return tag === 'INPUT' && target?.getAttribute('type') !== 'radio';
}

function QuestionPanel({
  attempt,
  item,
  current,
  elapsed,
  dialogOpen,
  onGo,
  onResult,
  onEscape,
}: {
  attempt: QuizAttempt;
  item: QuizItem;
  current: number;
  elapsed: number;
  dialogOpen: boolean;
  onGo: (index: number) => void;
  onResult: () => void;
  onEscape: () => void;
}) {
  const { t } = useTranslation();
  const answer = useAnswer(attempt.id);
  const flag = useFlagItem(attempt.id);
  const report = useReportQuestion(attempt.id);
  const [choice, setChoice] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const group = useId();
  const total = attempt.items.length;
  const next = nextIndex(attempt, current);

  // Foco no enunciado a cada questão (o leitor de tela anuncia a pergunta).
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  useEffect(() => {
    if (item.answered) feedbackRef.current?.focus();
  }, [item.answered]);

  const confirm = useCallback(() => {
    if (!choice || item.answered || answer.isPending) return;
    answer.mutate({ itemId: item.id, optionId: choice, elapsedSeconds: elapsed });
  }, [answer, choice, elapsed, item.answered, item.id]);

  const goNext = useCallback(() => {
    if (next === null) onResult();
    else onGo(next);
  }, [next, onGo, onResult]);

  // Teclado: A–D / 1–4 escolhem, Enter confirma (ou avança), setas navegam, Esc pede para sair.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (isTypingTarget(target)) return;
      const tag = target?.tagName;
      if (e.key === 'Escape') {
        e.preventDefault();
        onEscape();
        return;
      }
      if (e.key === 'Enter') {
        // Enter num botão ou link já faz o que ele faz.
        if (tag === 'BUTTON' || tag === 'A') return;
        e.preventDefault();
        if (item.answered) goNext();
        else confirm();
        return;
      }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && tag !== 'INPUT') {
        e.preventDefault();
        const to = current + (e.key === 'ArrowRight' ? 1 : -1);
        if (to >= 0 && to < total) onGo(to);
        return;
      }
      const option = optionIndexFromKey(e.key);
      if (option >= 0 && !item.answered) {
        const chosen = item.options[option];
        if (chosen) {
          e.preventDefault();
          setChoice(chosen.id);
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm, current, dialogOpen, goNext, item.answered, item.options, onEscape, onGo, total]);

  const picked = item.answered ? item.chosenOptionId : (choice ?? undefined);

  return (
    <Card variant="hero" className="min-w-0">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-sm text-text-secondary">
            <span className="tabular">
              {t('quizzes.play.progress', { current: current + 1, total })}
            </span>
            {item.topic && (
              <Chip tone="space" className="normal-case tracking-normal">
                {item.topic}
              </Chip>
            )}
          </div>
          <ProgressBar
            value={attempt.answered}
            max={total}
            label={t('quizzes.play.progressLabel', { answered: attempt.answered, total })}
          />
        </div>

        <h2
          ref={titleRef}
          tabIndex={-1}
          id={`${group}-title`}
          className="card-title whitespace-pre-wrap break-words outline-none"
        >
          {item.statement}
        </h2>

        <div role="radiogroup" aria-labelledby={`${group}-title`} className="flex flex-col gap-2">
          {item.options.map((option, i) => {
            const chosen = picked === option.id;
            const isRight = item.answered && item.correctOptionId === option.id;
            const isWrong = item.answered && chosen && !isRight;
            return (
              <label
                key={option.id}
                className={
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-inner border px-4 py-3 ' +
                  (isRight
                    ? 'border-action bg-action/10'
                    : isWrong
                      ? 'border-danger bg-danger/10'
                      : chosen
                        ? 'border-text-secondary bg-surface-raised'
                        : 'border-border')
                }
              >
                <input
                  type="radio"
                  name={group}
                  value={option.id}
                  className="h-5 w-5 shrink-0 accent-[var(--action)]"
                  checked={chosen}
                  disabled={item.answered || answer.isPending}
                  onChange={() => setChoice(option.id)}
                />
                <span className="font-semibold text-text-secondary" aria-hidden>
                  {String.fromCharCode(65 + i)}.
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  {option.text}
                </span>
                {isRight && <Icon name="check" size={18} className="text-action" aria-hidden />}
                {isWrong && <Icon name="close" size={18} className="text-danger" aria-hidden />}
              </label>
            );
          })}
        </div>
        <p className="text-xs text-text-muted">{t('quizzes.play.keys')}</p>

        {answer.error ? <PlayError error={answer.error} /> : null}
        {flag.error ? <PlayError error={flag.error} /> : null}

        {!item.answered ? (
          <div className="flex flex-wrap gap-3">
            <Button onClick={confirm} disabled={!choice || answer.isPending}>
              {t('quizzes.play.confirm')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => onGo(skipIndex(attempt, current))}
              disabled={blankCount(attempt) <= 1}
            >
              {t('quizzes.play.skip')}
            </Button>
            <Button
              variant="ghost"
              aria-pressed={item.flagged}
              disabled={flag.isPending}
              onClick={() => flag.mutate({ itemId: item.id, flagged: !item.flagged })}
            >
              <Icon name="flag" size={16} />
              {item.flagged ? t('quizzes.play.unflag') : t('quizzes.play.flag')}
            </Button>
          </div>
        ) : (
          <div
            ref={feedbackRef}
            tabIndex={-1}
            role="status"
            className="flex flex-col gap-3 rounded-inner border border-border p-4 outline-none"
          >
            <p
              className={
                'flex items-center gap-2 text-lg font-semibold ' +
                (item.correct ? 'text-action' : 'text-danger')
              }
            >
              <Icon name={item.correct ? 'check' : 'close'} size={20} aria-hidden />
              {item.correct ? t('quizzes.play.right') : t('quizzes.play.wrong')}
            </p>
            {!item.correct && (
              <p className="text-sm">
                {t('quizzes.play.correctAnswer', {
                  text: item.options.find((o) => o.id === item.correctOptionId)?.text ?? '',
                })}
              </p>
            )}
            {item.explanation && (
              <p className="whitespace-pre-wrap text-sm text-text-secondary">
                <span className="font-semibold text-text">{t('quizzes.play.explanation')}: </span>
                {item.explanation}
              </p>
            )}
            {item.source && <SourceChip source={item.source} />}
            <div className="flex flex-wrap gap-3">
              <Button onClick={goNext}>
                {next === null ? t('quizzes.play.seeResult') : t('quizzes.play.next')}
              </Button>
              <ReportButton
                reported={item.reported || report.isSuccess}
                pending={report.isPending}
                onReport={() => report.mutate(item.questionId)}
              />
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Painel com o número de cada questão (acertou, errou, marcada); vira faixa em tela estreita. */
function Navigator({
  attempt,
  current,
  onGo,
}: {
  attempt: QuizAttempt;
  current: number;
  onGo: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Card as="div" className="h-fit min-w-0">
      <nav aria-label={t('quizzes.play.navLabel')}>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {attempt.items.map((it, i) => {
            const state = itemState(it);
            const label = [
              t('quizzes.play.navItem', { number: i + 1 }),
              t(`quizzes.play.state.${state}`),
              it.flagged ? t('quizzes.play.state.flagged') : null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <li key={it.id}>
                <button
                  type="button"
                  aria-label={label}
                  aria-current={i === current ? 'step' : undefined}
                  onClick={() => onGo(i)}
                  className={
                    'tabular relative inline-flex h-11 w-11 items-center justify-center rounded-full border text-sm font-semibold ' +
                    (state === 'correct'
                      ? 'border-action bg-action/10 text-action'
                      : state === 'wrong'
                        ? 'border-danger bg-danger/10 text-danger'
                        : 'border-border text-text-secondary') +
                    (i === current ? ' ring-2 ring-action' : '')
                  }
                >
                  {i + 1}
                  {it.flagged && (
                    <Icon
                      name="flag"
                      size={12}
                      className="absolute -right-0.5 -top-0.5 text-warning"
                      aria-hidden
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </Card>
  );
}
