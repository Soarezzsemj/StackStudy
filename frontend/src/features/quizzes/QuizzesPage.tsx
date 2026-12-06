import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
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
  StatBlock,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { QuizCard } from '@/lib/api/quizzes';
import { useTimeZone } from '@/lib/useTimeZone';
import { useQuizStats, useQuizzes, useReviewErrors } from './queries';

/** Lista de questionários (Fase 27): números do mês, filtro por matéria e um cartão por questionário. */
export function QuizzesPage() {
  const { t } = useTranslation();
  const tz = useTimeZone();
  const navigate = useNavigate();
  const quizzes = useQuizzes();
  const stats = useQuizStats(tz);
  const review = useReviewErrors();
  const [subjectId, setSubjectId] = useState<string | null>(null);

  const all = quizzes.data ?? [];
  // Chips: só as matérias que têm questionário.
  const subjects = new Map<string, { name: string; color?: string }>();
  for (const q of all) {
    if (q.subjectId && q.subjectName) {
      subjects.set(q.subjectId, { name: q.subjectName, color: q.subjectColor });
    }
  }
  const shown = subjectId ? all.filter((q) => q.subjectId === subjectId) : all;
  const toReview = stats.data?.toReview ?? 0;

  function reviewErrors() {
    review.mutate(undefined, {
      onSuccess: (attempt) =>
        navigate(`/quizzes/${attempt.quizId ?? ''}/play?attempt=${attempt.id}`),
    });
  }

  return (
    <>
      <PageTitle
        eyebrow={t('quizzes.eyebrow')}
        title={t('quizzes.title')}
        description={t('quizzes.description')}
        actions={
          <>
            {toReview > 0 && (
              <Button variant="secondary" onClick={reviewErrors} disabled={review.isPending}>
                <Icon name="flag" size={18} />
                {t('quizzes.reviewErrors', { count: toReview })}
              </Button>
            )}
            <Link to="/quizzes/new" className={buttonClass('primary')}>
              <Icon name="plus" size={18} />
              {t('quizzes.new')}
            </Link>
          </>
        }
      />

      {review.error ? <ErrorState message={errorMessage(t, review.error)} /> : null}

      {stats.data && (
        <Card as="section" aria-label={t('quizzes.statsLabel')}>
          <dl className="m-0 grid gap-6 sm:grid-cols-3">
            <StatBlock label={t('quizzes.stats.answered')} value={stats.data.answeredThisMonth} />
            {stats.data.accuracyPercent !== undefined && (
              <StatBlock
                label={t('quizzes.stats.accuracy')}
                value={stats.data.accuracyPercent}
                unit="%"
              />
            )}
            <StatBlock label={t('quizzes.stats.toReview')} value={stats.data.toReview} />
          </dl>
        </Card>
      )}

      {quizzes.isPending ? (
        <LoadingState />
      ) : quizzes.isError ? (
        <ErrorState
          message={errorMessage(t, quizzes.error)}
          onRetry={() => void quizzes.refetch()}
        />
      ) : all.length === 0 ? (
        <EmptyState
          title={t('quizzes.empty.title')}
          body={t('quizzes.empty.body')}
          action={
            <Link to="/quizzes/new" className={buttonClass('primary')}>
              {t('quizzes.empty.cta')}
            </Link>
          }
        />
      ) : (
        <>
          {subjects.size > 0 && (
            <div
              role="group"
              aria-label={t('quizzes.filter.label')}
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                className="segmented-item"
                aria-pressed={subjectId === null}
                onClick={() => setSubjectId(null)}
              >
                {t('quizzes.filter.all')}
              </button>
              {[...subjects.entries()].map(([id, s]) => (
                <button
                  key={id}
                  type="button"
                  className="segmented-item"
                  aria-pressed={subjectId === id}
                  onClick={() => setSubjectId(id)}
                >
                  {s.color && (
                    <span
                      aria-hidden
                      className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: s.color }}
                    />
                  )}
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((q) => (
              <li key={q.id} className="min-w-0">
                <QuizCardView quiz={q} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function QuizCardView({ quiz }: { quiz: QuizCard }) {
  const { t } = useTranslation();
  const title = quiz.title ?? t('quizzes.untitled');
  const last = quiz.lastAttempt;
  const startLabel = quiz.inProgressAttemptId
    ? t('quizzes.card.continue')
    : last
      ? t('quizzes.card.retry')
      : t('quizzes.card.start');
  return (
    <Card as="article" className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {quiz.subjectName ? (
          <Chip tone="neutral" dotColor={quiz.subjectColor} className="normal-case tracking-normal">
            {quiz.subjectName}
          </Chip>
        ) : (
          <Chip tone="neutral" className="normal-case tracking-normal">
            {t('quizzes.noSubject')}
          </Chip>
        )}
        <Chip tone={quiz.origin === 'AI' ? 'space' : 'neutral'}>
          {t(`quizzes.origin.${quiz.origin}`)}
        </Chip>
      </div>
      <div className="min-w-0">
        <h3 className="card-title break-words">
          <Link to={`/quizzes/${quiz.id}`} className="hover:underline">
            {title}
          </Link>
        </h3>
        <p className="text-sm text-text-secondary">
          {t('quizzes.card.questions', { count: quiz.questionCount })}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        {last ? (
          <>
            <p className="text-sm text-text-secondary">
              {t('quizzes.card.last')}{' '}
              <span className="tabular font-semibold text-text">{last.scorePercent}%</span>
            </p>
            <ProgressBar
              value={last.scorePercent}
              label={t('quizzes.card.lastLabel', { percent: last.scorePercent })}
            />
          </>
        ) : (
          <p className="text-sm text-text-secondary">{t('quizzes.card.noAttempt')}</p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <Link
          to={`/quizzes/${quiz.id}/play`}
          className={buttonClass('primary')}
          aria-label={`${startLabel}: ${title}`}
        >
          {startLabel}
        </Link>
        {last && (
          <Link
            to={`/quizzes/${quiz.id}/result?attempt=${last.id}`}
            className={buttonClass('secondary')}
            aria-label={`${t('quizzes.card.result')}: ${title}`}
          >
            {t('quizzes.card.result')}
          </Link>
        )}
      </div>
    </Card>
  );
}
