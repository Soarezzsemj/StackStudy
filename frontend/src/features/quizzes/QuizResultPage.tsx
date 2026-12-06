import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  SelectField,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { useDecks } from '@/features/flashcards/queries';
import { topicsByAccuracy } from '@/features/quiz/quizLogic';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import {
  useFlashcardsFromErrors,
  useQuizAttemptsOf,
  useQuizzesAttempt,
  useRetryWrong,
  useStartAttempt,
} from './queries';
import { SourceChip } from './QuizParts';
import { deltaFromPrevious, formatDuration, reviewVerdict, wrongCount } from './quizzesLogic';

/**
 * Resultado (Fase 27): nota, comparação com a tentativa anterior, tempo, desempenho por tema (só
 * se houver tema) e revisão questão a questão. `?attempt=` escolhe a tentativa; sem ele, usa a
 * última terminada do questionário.
 */
export function QuizResultPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const wanted = params.get('attempt') ?? undefined;
  const history = useQuizAttemptsOf(wanted ? undefined : id);

  const latest = history.data?.find((a) => a.finishedAt);
  const attemptId = wanted ?? latest?.id;
  // Sem tentativa terminada, o lugar é responder.
  useEffect(() => {
    if (!wanted && history.data && !latest) navigate(`/quizzes/${id}/play`, { replace: true });
  }, [wanted, history.data, latest, id, navigate]);

  if (!attemptId) {
    return (
      <Shell>
        {history.isError ? (
          <ErrorState message={errorMessage(t, history.error)} />
        ) : (
          <LoadingState />
        )}
      </Shell>
    );
  }
  return <Result quizId={id} attemptId={attemptId} />;
}

function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle eyebrow={t('quizzes.eyebrow')} title={t('quizzes.result.title')} />
      {children}
    </>
  );
}

function Result({ quizId, attemptId }: { quizId: string; attemptId: string }) {
  const { t } = useTranslation();
  const attempt = useQuizzesAttempt(attemptId);
  if (attempt.isPending) {
    return (
      <Shell>
        <LoadingState />
      </Shell>
    );
  }
  if (attempt.isError) {
    return (
      <Shell>
        <ErrorState
          message={errorMessage(t, attempt.error)}
          onRetry={() => void attempt.refetch()}
        />
      </Shell>
    );
  }
  const data = attempt.data;
  if (!data.finishedAt) {
    return (
      <Shell>
        <EmptyState
          title={t('quizzes.result.notFinished')}
          action={
            <Link
              to={`/quizzes/${quizId}/play?attempt=${data.id}`}
              className={buttonClass('primary')}
            >
              {t('quizzes.card.continue')}
            </Link>
          }
        />
      </Shell>
    );
  }
  return <FinishedResult quizId={quizId} attempt={data} />;
}

function FinishedResult({ quizId, attempt }: { quizId: string; attempt: QuizAttempt }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const start = useStartAttempt();
  const retryWrong = useRetryWrong();
  const wrong = wrongCount(attempt);
  const delta = deltaFromPrevious(attempt);
  const topics = topicsByAccuracy(attempt.byTopic);

  function goPlay(id: string) {
    navigate(`/quizzes/${quizId}/play?attempt=${id}`);
  }

  return (
    <>
      <PageTitle
        eyebrow={t('quizzes.eyebrow')}
        title={attempt.quizTitle ?? t('quizzes.untitled')}
        description={t('quizzes.result.title')}
        actions={
          <Link to="/quizzes" className={buttonClass('secondary')}>
            {t('quizzes.result.back')}
          </Link>
        }
      />

      <Card variant="hero">
        <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <p className="label text-text-muted">{t('quizzes.result.score')}</p>
            <p className="tabular text-5xl font-[650] leading-none">{attempt.scorePercent ?? 0}%</p>
          </div>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3">
            <div>
              <dt className="label text-text-muted">{t('quizzes.result.correctLabel')}</dt>
              <dd className="tabular m-0 text-lg font-semibold">
                {t('quizzes.result.correct', { correct: attempt.correct, total: attempt.total })}
              </dd>
            </div>
            <div>
              <dt className="label text-text-muted">{t('quizzes.result.timeLabel')}</dt>
              <dd className="tabular m-0 text-lg font-semibold">
                {formatDuration(attempt.elapsedSeconds)}
              </dd>
            </div>
            {delta !== null && (
              <div>
                <dt className="label text-text-muted">{t('quizzes.result.previousLabel')}</dt>
                <dd className="tabular m-0 text-lg font-semibold">
                  {delta === 0
                    ? t('quizzes.result.same', { percent: attempt.previousScorePercent })
                    : t(delta > 0 ? 'quizzes.result.better' : 'quizzes.result.worse', {
                        points: Math.abs(delta),
                        percent: attempt.previousScorePercent,
                      })}
                </dd>
              </div>
            )}
          </dl>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            onClick={() => start.mutate(quizId, { onSuccess: (a) => goPlay(a.id) })}
            disabled={start.isPending}
          >
            {t('quizzes.result.redo')}
          </Button>
          {wrong > 0 && (
            <Button
              variant="secondary"
              onClick={() => retryWrong.mutate(attempt.id, { onSuccess: (a) => goPlay(a.id) })}
              disabled={retryWrong.isPending}
            >
              {t('quizzes.result.redoWrong', { count: wrong })}
            </Button>
          )}
        </div>
        {start.error ? <ErrorState message={errorMessage(t, start.error)} /> : null}
        {retryWrong.error ? <ErrorState message={errorMessage(t, retryWrong.error)} /> : null}
      </Card>

      {wrong > 0 && <FlashcardsFromWrong attemptId={attempt.id} count={wrong} />}

      {topics.length > 0 && (
        <Card title={t('quizzes.result.byTopic')}>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {topics.map((topic) => (
              <li key={topic.topic} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words font-medium">{topic.topic}</span>
                  <span className="tabular text-text-secondary">
                    {t('quizzes.result.topicRow', {
                      correct: topic.correct,
                      answered: topic.answered,
                    })}
                  </span>
                </div>
                <ProgressBar
                  value={topic.percent}
                  label={t('quizzes.result.topicLabel', {
                    topic: topic.topic,
                    percent: topic.percent,
                  })}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={t('quizzes.result.review')}>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {attempt.items.map((item, i) => (
            <ReviewItem key={item.id} item={item} number={i + 1} />
          ))}
        </ol>
      </Card>
    </>
  );
}

function ReviewItem({ item, number }: { item: QuizItem; number: number }) {
  const { t } = useTranslation();
  const verdict = reviewVerdict(item);
  const text = (id?: string) => item.options.find((o) => o.id === id)?.text;
  return (
    <li className="flex flex-col gap-2 rounded-inner border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular text-sm text-text-secondary">
          {t('quizzes.result.questionNumber', { number })}
        </span>
        <Chip tone={verdict === 'RIGHT' ? 'action' : verdict === 'WRONG' ? 'danger' : 'warning'}>
          {t(`quizzes.result.verdict.${verdict}`)}
        </Chip>
        {item.flagged && (
          <Chip tone="neutral">
            <Icon name="flag" size={12} aria-hidden /> {t('quizzes.play.state.flagged')}
          </Chip>
        )}
      </div>
      <p className="whitespace-pre-wrap break-words font-medium">{item.statement}</p>
      <dl className="m-0 flex flex-col gap-1 text-sm">
        <div className="flex flex-wrap gap-1">
          <dt className="text-text-muted">{t('quizzes.result.yourAnswer')}:</dt>
          <dd className="m-0 min-w-0 break-words">
            {text(item.chosenOptionId) ?? t('quizzes.result.noAnswer')}
          </dd>
        </div>
        {verdict !== 'RIGHT' && (
          <div className="flex flex-wrap gap-1">
            <dt className="text-text-muted">{t('quizzes.result.rightAnswer')}:</dt>
            <dd className="m-0 min-w-0 break-words">{text(item.correctOptionId)}</dd>
          </div>
        )}
      </dl>
      {item.explanation && (
        <p className="whitespace-pre-wrap text-sm text-text-secondary">
          <span className="font-semibold text-text">{t('quizzes.play.explanation')}: </span>
          {item.explanation}
        </p>
      )}
      {item.source && <SourceChip source={item.source} />}
    </li>
  );
}

/** "Criar flashcards dos erros": uma carta por questão errada, no deck escolhido (sem IA). */
function FlashcardsFromWrong({ attemptId, count }: { attemptId: string; count: number }) {
  const { t } = useTranslation();
  const decks = useDecks();
  const create = useFlashcardsFromErrors();
  const [deckId, setDeckId] = useState('');
  const list = decks.data ?? [];
  const chosen = deckId || list[0]?.id || '';
  return (
    <Card title={t('quizzes.result.flashcards.title')}>
      <p className="mb-3 text-sm text-text-secondary">
        {t('quizzes.result.flashcards.hint', { count })}
      </p>
      {list.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('quizzes.result.flashcards.noDeck')}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[14rem] flex-1">
            <SelectField
              label={t('quizzes.result.flashcards.deck')}
              value={chosen}
              onChange={(e) => setDeckId(e.target.value)}
            >
              {list.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </SelectField>
          </div>
          <Button
            onClick={() => create.mutate({ attemptId, deckId: chosen })}
            disabled={!chosen || create.isPending}
          >
            {t('quizzes.result.flashcards.create')}
          </Button>
        </div>
      )}
      {create.isSuccess && (
        <p role="status" className="mt-3 text-sm text-action">
          {t('quizzes.result.flashcards.created', { count: create.data.created })}
        </p>
      )}
      {create.error ? <ErrorState message={errorMessage(t, create.error)} /> : null}
    </Card>
  );
}
