import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  buttonClass,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  PageTitle,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { useQuizAttemptsOf, useQuizCard, useQuizzesAttempt } from './queries';

/** Detalhe de um questionário: resumo, começar/continuar e o histórico de tentativas. */
export function QuizDetailPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const card = useQuizCard(id);
  const attempts = useQuizAttemptsOf(id);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

  if (card.isPending) return <LoadingState />;
  if (card.isError) {
    return (
      <>
        <PageTitle eyebrow={t('quizzes.eyebrow')} title={t('quizzes.title')} />
        <ErrorState message={errorMessage(t, card.error)} onRetry={() => void card.refetch()} />
      </>
    );
  }
  const quiz = card.data;
  const title = quiz.title ?? t('quizzes.untitled');
  const startLabel = quiz.inProgressAttemptId
    ? t('quizzes.card.continue')
    : quiz.lastAttempt
      ? t('quizzes.card.retry')
      : t('quizzes.card.start');
  return (
    <>
      <PageTitle
        eyebrow={t('quizzes.eyebrow')}
        title={title}
        description={t('quizzes.card.questions', { count: quiz.questionCount })}
        actions={
          <>
            <Link to="/quizzes" className={buttonClass('secondary')}>
              {t('quizzes.result.back')}
            </Link>
            <Link to={`/quizzes/${quiz.id}/play`} className={buttonClass('primary')}>
              {startLabel}
            </Link>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="neutral" dotColor={quiz.subjectColor} className="normal-case tracking-normal">
          {quiz.subjectName ?? t('quizzes.noSubject')}
        </Chip>
        <Chip tone={quiz.origin === 'AI' ? 'space' : 'neutral'}>
          {t(`quizzes.origin.${quiz.origin}`)}
        </Chip>
      </div>
      <Card title={t('quizzes.detail.history')}>
        {attempts.isPending ? (
          <LoadingState />
        ) : attempts.isError ? (
          <ErrorState message={errorMessage(t, attempts.error)} />
        ) : attempts.data.length === 0 ? (
          <EmptyState title={t('quizzes.card.noAttempt')} />
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {attempts.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{date.format(new Date(a.createdAt))}</p>
                  <p className="text-sm text-text-secondary">
                    {a.finishedAt
                      ? t('quizzes.result.correct', { correct: a.correct, total: a.total })
                      : t('quizzes.detail.inProgress', { answered: a.answered, total: a.total })}
                  </p>
                </div>
                {a.retryOf && <Chip tone="space">{t('quizzes.detail.retryOnly')}</Chip>}
                {a.scorePercent !== undefined && (
                  <span className="tabular text-xl font-semibold">{a.scorePercent}%</span>
                )}
                <Link
                  to={
                    a.finishedAt
                      ? `/quizzes/${quiz.id}/result?attempt=${a.id}`
                      : `/quizzes/${quiz.id}/play?attempt=${a.id}`
                  }
                  className={buttonClass('secondary')}
                  aria-label={t('quizzes.detail.openLabel', {
                    date: date.format(new Date(a.createdAt)),
                  })}
                >
                  {a.finishedAt ? t('quizzes.card.result') : t('quizzes.card.continue')}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/**
 * Endereço antigo `/flashcards/quiz/:attemptId`: descobre o questionário da tentativa e vai para o
 * resultado (se terminada) ou para responder.
 */
export function LegacyQuizAttemptRedirect() {
  const { attemptId = '' } = useParams();
  const attempt = useQuizzesAttempt(attemptId);
  if (attempt.isPending) return <LoadingState />;
  const data = attempt.data;
  if (attempt.isError || !data?.quizId) return <Navigate to="/quizzes" replace />;
  return (
    <Navigate
      to={
        data.finishedAt
          ? `/quizzes/${data.quizId}/result?attempt=${data.id}`
          : `/quizzes/${data.quizId}/play?attempt=${data.id}`
      }
      replace
    />
  );
}
