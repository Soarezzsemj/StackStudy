import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  buttonClass,
  Card,
  ErrorState,
  Icon,
  ProgressBar,
  SelectField,
} from '@/components/ui';
import { useMaterialConfig } from '@/features/studyai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import { useDecks } from '@/features/flashcards/queries';
import { cn } from '@/lib/cn';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import { SourceChip } from './QuizParts';
import { optionText, percent, topicsByAccuracy, wrongItems } from './quizLogic';
import { useFlashcardsFromErrors, useRetryWrong } from './queries';

/**
 * Resultado: nota, acertos por tópico e as questões erradas. "Refazer só as que errei" e "Criar
 * flashcards dos meus erros" não usam IA; "Novo questionário" é uma geração nova (usa a cota).
 */
export function QuizResult({ attempt }: { attempt: QuizAttempt }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const retry = useRetryWrong();
  const config = useMaterialConfig();
  const wrong = wrongItems(attempt);
  const score = attempt.scorePercent ?? percent(attempt.correct, attempt.total);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <Card variant="hero" title={t('quiz.result.title')} aria-label={t('quiz.result.title')}>
          <div className="flex flex-col gap-4">
            <p className="flex flex-wrap items-baseline gap-3">
              <span className="figure tabular">{score}%</span>
              <span className="text-text-secondary">
                {t('quiz.result.score', { correct: attempt.correct, total: attempt.total })}
              </span>
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() =>
                  retry.mutate(attempt.id, {
                    onSuccess: (next) => navigate(`/flashcards/quiz/${next.id}`),
                  })
                }
                disabled={wrong.length === 0 || retry.isPending}
              >
                {t('quiz.result.retry')}
              </Button>
              <Link to="/flashcards/ia" className={buttonClass('secondary')}>
                <Icon name="sparkle" size={18} />
                {t('quiz.result.newQuiz')}
              </Link>
            </div>
            <p className="text-xs text-text-secondary">
              {t('quiz.result.costHint', { cost: config.data?.cost ?? 1 })}
            </p>
            {retry.error ? <ErrorState message={errorMessage(t, retry.error)} /> : null}
          </div>
        </Card>

        <Card title={t('quiz.result.wrongTitle')} aria-label={t('quiz.result.wrongTitle')}>
          {wrong.length === 0 ? (
            <p className="text-sm text-text-secondary">{t('quiz.result.none')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-4 p-0">
              {wrong.map((item) => (
                <AnswerRow key={item.id} item={item} />
              ))}
            </ul>
          )}
        </Card>

        <details className="card p-6">
          <summary className="card-title flex min-h-11 cursor-pointer items-center">
            {t('quiz.result.all')}
          </summary>
          <ul className="m-0 mt-4 flex list-none flex-col gap-4 p-0">
            {attempt.items.map((item) => (
              <AnswerRow key={item.id} item={item} />
            ))}
          </ul>
        </details>
      </div>

      <aside className="flex flex-col gap-6">
        <Card title={t('quiz.result.byTopic')} aria-label={t('quiz.result.byTopic')}>
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {topicsByAccuracy(attempt.byTopic).map((topic) => (
              <li key={topic.topic} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words font-medium">{topic.topic}</span>
                  <span className="tabular text-text-secondary">
                    {t('quiz.result.topicRow', {
                      correct: topic.correct,
                      answered: topic.answered,
                    })}
                  </span>
                </div>
                <ProgressBar
                  value={topic.percent}
                  label={t('quiz.result.topicLabel', {
                    topic: topic.topic,
                    percent: topic.percent,
                  })}
                  color={topic.percent < 60 ? 'var(--warning)' : undefined}
                />
              </li>
            ))}
          </ul>
        </Card>
        {wrong.length > 0 && <ErrorsToFlashcards attemptId={attempt.id} count={wrong.length} />}
      </aside>
    </div>
  );
}

function AnswerRow({ item }: { item: QuizItem }) {
  const { t } = useTranslation();
  return (
    <li className="card-inner flex flex-col gap-2 border border-border p-4">
      <p className="flex items-start gap-2 font-medium">
        <Icon
          name={item.correct ? 'check' : 'close'}
          size={18}
          className={cn('mt-0.5 shrink-0', item.correct ? 'text-action' : 'text-danger')}
          aria-label={item.correct ? t('quiz.right') : t('quiz.wrong')}
        />
        <span className="whitespace-pre-wrap break-words">{item.statement}</span>
      </p>
      {item.answered && (
        <p className="text-sm text-text-secondary">
          {t('quiz.yourAnswer', { text: optionText(item, item.chosenOptionId) })}
        </p>
      )}
      <p className="text-sm text-action">
        {t('quiz.correctAnswer', { text: optionText(item, item.correctOptionId) })}
      </p>
      {item.explanation && (
        <p className="whitespace-pre-wrap text-sm text-text-secondary">{item.explanation}</p>
      )}
      {item.source && <SourceChip source={item.source} />}
    </li>
  );
}

function ErrorsToFlashcards({ attemptId, count }: { attemptId: string; count: number }) {
  const { t } = useTranslation();
  const decks = useDecks();
  const create = useFlashcardsFromErrors();
  const [deckId, setDeckId] = useState('');
  return (
    <Card title={t('quiz.result.flashcards')} aria-label={t('quiz.result.flashcards')}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-secondary">{t('quiz.result.flashcardsHint', { count })}</p>
        <SelectField
          label={t('quiz.result.deck')}
          value={deckId}
          onChange={(e) => setDeckId(e.target.value)}
        >
          <option value="">{t('studyAi.step2.noDeck')}</option>
          {(decks.data ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </SelectField>
        <div>
          <Button
            variant="secondary"
            disabled={!deckId || create.isPending || create.isSuccess}
            onClick={() => create.mutate({ attemptId, deckId })}
          >
            {t('quiz.result.createCards')}
          </Button>
        </div>
        {create.isSuccess && (
          <p role="status" className="text-sm text-action">
            {t('quiz.result.created', { count: create.data.created })}
          </p>
        )}
        {create.error ? <ErrorState message={errorMessage(t, create.error)} /> : null}
      </div>
    </Card>
  );
}
