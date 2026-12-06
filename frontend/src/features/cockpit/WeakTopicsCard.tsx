import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Button, buttonClass, Card, ErrorState, ProgressBar, Skeleton } from '@/components/ui';
import { useAiEnabled } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import { useRetryTopic, useWeakTopics } from '@/features/quiz/queries';

/**
 * "Tópicos fracos" (Fase 20): os tópicos com menor acerto nos questionários, só com amostra mínima.
 * Separado do Radar de risco (que é das notas). Sem IA para o usuário, o cartão não aparece.
 */
export function WeakTopicsCard() {
  const aiEnabled = useAiEnabled();
  if (!aiEnabled) return null;
  return <WeakTopicsContent />;
}

function WeakTopicsContent() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const weak = useWeakTopics();
  const retry = useRetryTopic();

  return (
    <Card title={t('cockpit.weak.title')} aria-label={t('cockpit.weak.title')}>
      {weak.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label={t('common.loading')}>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : weak.isError ? (
        <ErrorState message={errorMessage(t, weak.error)} onRetry={() => void weak.refetch()} />
      ) : weak.data.items.length === 0 ? (
        <p className="text-sm text-text-secondary">
          {weak.data.hasAnswers
            ? t('cockpit.weak.emptyWithAnswers', { count: weak.data.minAnswers })
            : t('cockpit.weak.empty', { count: weak.data.minAnswers })}
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs text-text-muted">
            {t('cockpit.weak.hint', { count: weak.data.minAnswers })}
          </p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {weak.data.items.map((w) => (
              <li
                key={`${w.subjectId ?? 'none'}:${w.topic}`}
                className="card-inner flex flex-col gap-2 px-4 py-3"
              >
                <p className="font-semibold">{w.topic}</p>
                <p className="flex items-center gap-2 text-xs text-text-secondary">
                  {w.subjectName && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: w.subjectColor ?? 'var(--text-muted)' }}
                    />
                  )}
                  {w.subjectName ?? t('cockpit.weak.noSubject')}
                </p>
                <p className="tabular text-sm">
                  {t('cockpit.weak.stats', {
                    percent: w.accuracyPercent,
                    count: w.answers,
                  })}
                </p>
                <ProgressBar
                  value={w.accuracyPercent}
                  label={t('cockpit.weak.progress', { topic: w.topic, percent: w.accuracyPercent })}
                  color="var(--warning)"
                />
                <div className="flex flex-wrap gap-2">
                  {w.cardCount > 0 && w.deckId && (
                    <Link
                      to={`/flashcards/decks/${w.deckId}?q=${encodeURIComponent(w.tag)}`}
                      className={buttonClass('secondary')}
                    >
                      {t('cockpit.weak.study')}
                    </Link>
                  )}
                  <Button
                    variant="ghost"
                    disabled={w.questionCount === 0 || retry.isPending}
                    onClick={() =>
                      retry.mutate(
                        { topic: w.topic, subjectId: w.subjectId },
                        {
                          onSuccess: (attempt) =>
                            navigate(`/quizzes/${attempt.quizId ?? ''}/play?attempt=${attempt.id}`),
                        },
                      )
                    }
                  >
                    {t('cockpit.weak.retry')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {retry.error !== null && (
            <ErrorState className="mt-3" message={errorMessage(t, retry.error)} />
          )}
        </>
      )}
    </Card>
  );
}
