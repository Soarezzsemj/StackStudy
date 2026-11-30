import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorState, Icon, TextAreaField } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { cn } from '@/lib/cn';
import type { CardDraft, GenerateResult, QuestionDraft } from '@/lib/api/material';
import { cardIsValid, questionIsValid, selectedItems, type Selectable } from './studyAiLogic';

const LETTERS = ['A', 'B', 'C', 'D'];

/**
 * Passo 3: revisar e salvar. Abas Flashcards e Questões; cada item mostra a fonte, pode ser
 * editado ou desmarcado. Texto da IA sempre como texto simples (nunca HTML).
 */
export function ReviewStep({
  result,
  cards,
  onCards,
  questions,
  onQuestions,
  sourceLine,
  hasDeck,
  busy,
  saved,
  notice,
  error,
  onAddCards,
  onSaveQuestions,
  onStartQuiz,
}: {
  result: GenerateResult | null;
  cards: Selectable<CardDraft>[];
  onCards: (c: Selectable<CardDraft>[]) => void;
  questions: Selectable<QuestionDraft>[];
  onQuestions: (q: Selectable<QuestionDraft>[]) => void;
  sourceLine: (n: number) => string;
  hasDeck: boolean;
  busy: boolean;
  saved: boolean;
  notice: string | null;
  error: unknown;
  onAddCards: () => void;
  onSaveQuestions: () => void;
  onStartQuiz: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'cards' | 'questions'>('cards');
  const chosenCards = selectedItems(cards);
  const chosenQuestions = selectedItems(questions);
  const cardsOk = chosenCards.every(cardIsValid);
  const questionsOk = chosenQuestions.every(questionIsValid);
  const activeTab = result && result.flashcards.length === 0 ? 'questions' : tab;

  return (
    <Card
      title={t('studyAi.step3.title')}
      actions={
        result ? (
          <div className="segmented" role="group" aria-label={t('studyAi.step3.tabs')}>
            <button
              type="button"
              className="segmented-item"
              aria-pressed={activeTab === 'cards'}
              onClick={() => setTab('cards')}
            >
              {t('studyAi.step3.tabCards', { count: cards.length })}
            </button>
            <button
              type="button"
              className="segmented-item"
              aria-pressed={activeTab === 'questions'}
              onClick={() => setTab('questions')}
            >
              {t('studyAi.step3.tabQuestions', { count: questions.length })}
            </button>
          </div>
        ) : undefined
      }
    >
      {!result ? (
        <p className="text-sm text-text-secondary">{t('studyAi.step3.empty')}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {result.discardedFlashcards + result.discardedQuestions > 0 && (
            <p className="text-sm text-text-secondary">
              {t('studyAi.step3.discarded', {
                count: result.discardedFlashcards + result.discardedQuestions,
              })}
            </p>
          )}

          {activeTab === 'cards' ? (
            cards.length === 0 ? (
              <p className="text-sm text-text-secondary">{t('studyAi.step3.noCards')}</p>
            ) : (
              <ul
                className="m-0 flex list-none flex-col gap-3 p-0"
                aria-label={t('studyAi.step3.cardsList')}
              >
                {cards.map((s, i) => (
                  <CardItem
                    key={i}
                    entry={s}
                    source={sourceLine(s.item.source)}
                    onChange={(next) => onCards(cards.map((c, j) => (j === i ? next : c)))}
                  />
                ))}
              </ul>
            )
          ) : questions.length === 0 ? (
            <p className="text-sm text-text-secondary">{t('studyAi.step3.noQuestions')}</p>
          ) : (
            <ul
              className="m-0 flex list-none flex-col gap-3 p-0"
              aria-label={t('studyAi.step3.questionsList')}
            >
              {questions.map((s, i) => (
                <QuestionItem
                  key={i}
                  entry={s}
                  source={sourceLine(s.item.source)}
                  onChange={(next) => onQuestions(questions.map((q, j) => (j === i ? next : q)))}
                />
              ))}
            </ul>
          )}

          {(!cardsOk || !questionsOk) && (
            <p role="alert" className="text-sm text-danger">
              {t('studyAi.step3.invalid')}
            </p>
          )}

          <div className="flex flex-wrap gap-3 border-t border-border pt-4">
            <Button
              onClick={onAddCards}
              disabled={busy || chosenCards.length === 0 || !hasDeck || !cardsOk}
            >
              {t('studyAi.step3.addCards', { count: chosenCards.length })}
            </Button>
            <Button
              variant="secondary"
              onClick={onSaveQuestions}
              disabled={busy || saved || chosenQuestions.length === 0 || !questionsOk}
            >
              {saved ? t('studyAi.step3.savedButton') : t('studyAi.step3.saveQuestions')}
            </Button>
            <Button
              variant="secondary"
              onClick={onStartQuiz}
              disabled={busy || chosenQuestions.length === 0 || !questionsOk}
            >
              {t('studyAi.step3.startQuiz')}
            </Button>
          </div>
          {!hasDeck && chosenCards.length > 0 && (
            <p className="text-xs text-text-secondary">{t('studyAi.step3.needDeck')}</p>
          )}
          {notice && (
            <p role="status" className="text-sm text-action">
              {notice}
            </p>
          )}
          {error ? <ErrorState message={errorMessage(t, error)} /> : null}
        </div>
      )}

      <p className="mt-6 flex items-start gap-2 rounded-inner border border-warning/40 bg-warning/10 p-3 text-sm">
        <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-warning" />
        <span>{t('studyAi.step3.warning')}</span>
      </p>
    </Card>
  );
}

function IncludeBox({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  const { t } = useTranslation();
  return (
    <label className="-m-3 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        className="h-5 w-5 accent-[var(--action)]"
        checked={checked}
        onChange={onChange}
        aria-label={t('studyAi.step3.include')}
      />
    </label>
  );
}

function CardItem({
  entry,
  source,
  onChange,
}: {
  entry: Selectable<CardDraft>;
  source: string;
  onChange: (next: Selectable<CardDraft>) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const { item } = entry;
  return (
    <li
      className={cn(
        'card-inner flex gap-4 border border-border p-4',
        !entry.selected && 'opacity-60',
      )}
    >
      <IncludeBox
        checked={entry.selected}
        onChange={() => onChange({ ...entry, selected: !entry.selected })}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {editing ? (
          <>
            <TextAreaField
              label={t('studyAi.step3.front')}
              value={item.front}
              rows={2}
              onChange={(e) => onChange({ ...entry, item: { ...item, front: e.target.value } })}
            />
            <TextAreaField
              label={t('studyAi.step3.back')}
              value={item.back}
              rows={3}
              onChange={(e) => onChange({ ...entry, item: { ...item, back: e.target.value } })}
            />
          </>
        ) : (
          <>
            <p className="label text-text-muted">{t('studyAi.step3.front')}</p>
            <p className="whitespace-pre-wrap break-words">{item.front}</p>
            <p className="label text-text-muted">{t('studyAi.step3.back')}</p>
            <p className="whitespace-pre-wrap break-words">{item.back}</p>
          </>
        )}
        <ItemFooter
          topic={item.topic}
          source={source}
          editing={editing}
          onEdit={() => setEditing(!editing)}
        />
      </div>
    </li>
  );
}

function QuestionItem({
  entry,
  source,
  onChange,
}: {
  entry: Selectable<QuestionDraft>;
  source: string;
  onChange: (next: Selectable<QuestionDraft>) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const group = useId();
  const { item } = entry;
  const set = (patch: Partial<QuestionDraft>) =>
    onChange({ ...entry, item: { ...item, ...patch } });

  return (
    <li
      className={cn(
        'card-inner flex gap-4 border border-border p-4',
        !entry.selected && 'opacity-60',
      )}
    >
      <IncludeBox
        checked={entry.selected}
        onChange={() => onChange({ ...entry, selected: !entry.selected })}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {editing ? (
          <>
            <TextAreaField
              label={t('studyAi.step3.statement')}
              value={item.statement}
              rows={2}
              onChange={(e) => set({ statement: e.target.value })}
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="field-label mb-1">{t('studyAi.step3.options')}</legend>
              {item.options.map((option, i) => (
                <div key={i} className="flex items-end gap-2">
                  <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="radio"
                      name={group}
                      className="h-5 w-5 accent-[var(--action)]"
                      checked={item.correctIndex === i}
                      onChange={() => set({ correctIndex: i })}
                      aria-label={t('studyAi.step3.markCorrect', { letter: LETTERS[i] })}
                    />
                  </label>
                  <div className="min-w-0 flex-1">
                    <TextAreaField
                      label={t('studyAi.step3.option', { letter: LETTERS[i] })}
                      value={option}
                      rows={1}
                      onChange={(e) =>
                        set({
                          options: item.options.map((o, j) => (j === i ? e.target.value : o)),
                        })
                      }
                    />
                  </div>
                </div>
              ))}
            </fieldset>
            <TextAreaField
              label={t('studyAi.step3.explanation')}
              value={item.explanation}
              rows={2}
              onChange={(e) => set({ explanation: e.target.value })}
            />
          </>
        ) : (
          <>
            <p className="whitespace-pre-wrap break-words font-medium">{item.statement}</p>
            <ol className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
              {item.options.map((option, i) => (
                <li
                  key={i}
                  className={cn(
                    'flex gap-2',
                    i === item.correctIndex ? 'text-action' : 'text-text-secondary',
                  )}
                >
                  <span className="font-semibold">{LETTERS[i]}.</span>
                  <span className="whitespace-pre-wrap break-words">{option}</span>
                  {i === item.correctIndex && (
                    <span className="sr-only">{t('studyAi.step3.correct')}</span>
                  )}
                  {i === item.correctIndex && <Icon name="check" size={16} aria-hidden="true" />}
                </li>
              ))}
            </ol>
            <p className="text-sm text-text-secondary">
              <span className="font-semibold text-text">{t('studyAi.step3.explanation')}: </span>
              <span className="whitespace-pre-wrap">{item.explanation}</span>
            </p>
          </>
        )}
        <ItemFooter
          topic={item.topic}
          source={source}
          difficulty={t(`studyAi.difficulty.${item.difficulty}`)}
          editing={editing}
          onEdit={() => setEditing(!editing)}
        />
      </div>
    </li>
  );
}

function ItemFooter({
  topic,
  source,
  difficulty,
  editing,
  onEdit,
}: {
  topic: string;
  source: string;
  difficulty?: string;
  editing: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Chip tone="neutral" className="normal-case tracking-normal">
        {source}
      </Chip>
      <Chip tone="space" className="normal-case tracking-normal">
        {topic}
      </Chip>
      {difficulty && (
        <Chip tone="neutral" className="normal-case tracking-normal">
          {difficulty}
        </Chip>
      )}
      <Button variant="ghost" onClick={onEdit}>
        <Icon name={editing ? 'check' : 'edit'} size={16} />
        {editing ? t('studyAi.step3.done') : t('studyAi.step3.edit')}
      </Button>
    </div>
  );
}
