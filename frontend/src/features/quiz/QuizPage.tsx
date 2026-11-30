import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import {
  Button,
  buttonClass,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageTitle,
  ProgressBar,
} from '@/components/ui';
import { useAiEnabled } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import { ReportButton, SourceChip } from './QuizParts';
import { QuizResult } from './QuizResult';
import { currentItem, isFinished, optionText } from './quizLogic';
import { useAnswerQuestion, useQuizAttempt, useQuizAttempts, useReportQuestion } from './queries';

/** Questionários (Fase 19): histórico em /flashcards/quiz e a tentativa em /flashcards/quiz/:id. */
export function QuizPage() {
  const { attemptId } = useParams();
  const { t } = useTranslation();
  const aiEnabled = useAiEnabled();
  if (!aiEnabled) {
    return (
      <>
        <PageTitle eyebrow={t('quiz.eyebrow')} title={t('quiz.title')} />
        <EmptyState title={t('studyAi.unavailableTitle')} body={t('studyAi.unavailableBody')} />
      </>
    );
  }
  return attemptId ? <AttemptView id={attemptId} key={attemptId} /> : <History />;
}

function History() {
  const { t, i18n } = useTranslation();
  const attempts = useQuizAttempts();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <PageTitle
        eyebrow={t('quiz.eyebrow')}
        title={t('quiz.historyTitle')}
        actions={
          <Link to="/flashcards/ia" className={buttonClass('primary')}>
            <Icon name="sparkle" size={18} />
            {t('studyAi.open')}
          </Link>
        }
      />
      {attempts.isPending ? (
        <LoadingState />
      ) : attempts.isError ? (
        <ErrorState
          message={errorMessage(t, attempts.error)}
          onRetry={() => void attempts.refetch()}
        />
      ) : attempts.data.items.length === 0 ? (
        <EmptyState title={t('quiz.history.empty')} body={t('quiz.history.emptyBody')} />
      ) : (
        <Card>
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {attempts.data.items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{date.format(new Date(a.createdAt))}</p>
                  <p className="text-sm text-text-secondary">
                    {a.finishedAt
                      ? t('quiz.result.score', { correct: a.correct, total: a.total })
                      : t('quiz.history.inProgress', { answered: a.answered, total: a.total })}
                  </p>
                </div>
                {a.retryOf && <Chip tone="space">{t('quiz.history.retry')}</Chip>}
                {a.scorePercent !== undefined && (
                  <span className="tabular text-xl font-semibold">{a.scorePercent}%</span>
                )}
                <Link
                  to={`/flashcards/quiz/${a.id}`}
                  className={buttonClass('secondary')}
                  aria-label={t('quiz.history.openLabel', {
                    date: date.format(new Date(a.createdAt)),
                  })}
                >
                  {a.finishedAt ? t('quiz.history.review') : t('quiz.history.continue')}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function AttemptView({ id }: { id: string }) {
  const { t } = useTranslation();
  const attempt = useQuizAttempt(id);
  // Questão com o retorno na tela (fica até "Próxima").
  const [feedbackId, setFeedbackId] = useState<string | null>(null);

  if (attempt.isPending) return <LoadingState />;
  if (attempt.isError) {
    return (
      <>
        <PageTitle eyebrow={t('quiz.eyebrow')} title={t('quiz.title')} />
        <ErrorState
          message={errorMessage(t, attempt.error)}
          onRetry={() => void attempt.refetch()}
        />
      </>
    );
  }
  const data = attempt.data;
  const feedbackItem = feedbackId ? data.items.find((i) => i.id === feedbackId) : undefined;
  const item = feedbackItem ?? currentItem(data);

  return (
    <>
      <PageTitle
        eyebrow={t('quiz.eyebrow')}
        title={t('quiz.title')}
        actions={
          <Link to="/flashcards/quiz" className={buttonClass('secondary')}>
            {t('quiz.history.title')}
          </Link>
        }
      />
      {item ? (
        <QuestionCard
          attempt={data}
          item={item}
          onAnswered={setFeedbackId}
          onNext={() => setFeedbackId(null)}
        />
      ) : (
        <QuizResult attempt={data} />
      )}
    </>
  );
}

function QuestionCard({
  attempt,
  item,
  onAnswered,
  onNext,
}: {
  attempt: QuizAttempt;
  item: QuizItem;
  onAnswered: (itemId: string) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const answer = useAnswerQuestion(attempt.id);
  const report = useReportQuestion(attempt.id);
  const [choice, setChoice] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const group = useId();
  const position = item.position;
  const last = isFinished(attempt);

  // Foco no enunciado a cada questão nova (leitor de tela anuncia a pergunta).
  useEffect(() => {
    setChoice(null);
    titleRef.current?.focus();
  }, [item.id]);

  useEffect(() => {
    if (item.answered) feedbackRef.current?.focus();
  }, [item.answered]);

  function confirm() {
    if (!choice) return;
    answer.mutate({ itemId: item.id, optionId: choice }, { onSuccess: () => onAnswered(item.id) });
  }

  return (
    <Card variant="hero" className="mx-auto max-w-3xl">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-sm text-text-secondary">
            <span className="tabular">
              {t('quiz.progress', { current: position, total: attempt.total })}
            </span>
            <Chip tone="space" className="normal-case tracking-normal">
              {item.topic}
            </Chip>
          </div>
          <ProgressBar
            value={attempt.answered}
            max={attempt.total}
            label={t('quiz.progressLabel', { answered: attempt.answered, total: attempt.total })}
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

        <form
          id={`${group}-form`}
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <fieldset aria-labelledby={`${group}-title`} className="flex flex-col gap-2">
            {item.options.map((option, i) => {
              const chosen = item.answered
                ? item.chosenOptionId === option.id
                : choice === option.id;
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
                  <span className="font-semibold text-text-secondary">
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
          </fieldset>
        </form>

        {answer.error ? <ErrorState message={errorMessage(t, answer.error)} /> : null}

        {!item.answered ? (
          <div>
            <Button type="submit" form={`${group}-form`} disabled={!choice || answer.isPending}>
              {t('quiz.confirm')}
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
              {item.correct ? t('quiz.right') : t('quiz.wrong')}
            </p>
            {!item.correct && (
              <p className="text-sm">
                {t('quiz.correctAnswer', { text: optionText(item, item.correctOptionId) })}
              </p>
            )}
            {item.explanation && (
              <p className="whitespace-pre-wrap text-sm text-text-secondary">
                <span className="font-semibold text-text">{t('quiz.explanation')}: </span>
                {item.explanation}
              </p>
            )}
            {item.source && <SourceChip source={item.source} />}
            <div className="flex flex-wrap gap-3">
              <Button onClick={onNext}>{last ? t('quiz.seeResult') : t('quiz.next')}</Button>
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
