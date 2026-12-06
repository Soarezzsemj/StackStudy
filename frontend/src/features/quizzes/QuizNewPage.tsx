import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  PageTitle,
  SelectField,
  TextAreaField,
  TextField,
} from '@/components/ui';
import { useAiEnabled, useAiUsage } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import { useSubjects } from '@/features/stack/queries';
import type { Difficulty } from '@/lib/api/material';
import { useCreateQuiz } from './queries';
import {
  draftProblems,
  emptyDraft,
  moveItem,
  type DraftProblem,
  type DraftQuestion,
  type QuizPreset,
} from './quizzesLogic';

const MAX_QUESTIONS = 50;
const COUNTS = [5, 10, 20] as const;
const DIFFICULTIES: Difficulty[] = ['BASIC', 'MEDIUM', 'HARD'];

type Origin = 'AI' | 'MANUAL';

/** Criar questionário (Fase 27): com IA, a partir do material, ou escrito à mão. */
export function QuizNewPage() {
  const { t } = useTranslation();
  const [origin, setOrigin] = useState<Origin>('MANUAL');
  return (
    <>
      <PageTitle
        eyebrow={t('quizzes.eyebrow')}
        title={t('quizzes.create.title')}
        actions={
          <Link to="/quizzes" className={buttonClass('secondary')}>
            {t('quizzes.create.cancel')}
          </Link>
        }
      />
      <div
        role="group"
        aria-label={t('quizzes.create.originLabel')}
        className="flex flex-wrap gap-2"
      >
        {(['AI', 'MANUAL'] as const).map((o) => (
          <button
            key={o}
            type="button"
            className="segmented-item"
            aria-pressed={origin === o}
            onClick={() => setOrigin(o)}
          >
            {t(`quizzes.create.origin.${o}`)}
          </button>
        ))}
      </div>
      {origin === 'AI' ? <AiOrigin /> : <ManualOrigin />}
    </>
  );
}

function SubjectSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const subjects = useSubjects();
  return (
    <SelectField
      label={t('quizzes.create.subject')}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{t('quizzes.create.noSubject')}</option>
      {(subjects.data ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </SelectField>
  );
}

/** Com IA: a escolha vai para a tela de Estudo com IA, que lê o material e gera as questões. */
function AiOrigin() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const aiEnabled = useAiEnabled();
  const usage = useAiUsage();
  const [subjectId, setSubjectId] = useState('');
  const [count, setCount] = useState<number>(10);
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');

  if (!aiEnabled) {
    return <EmptyState title={t('studyAi.unavailableTitle')} body={t('studyAi.unavailableBody')} />;
  }
  const u = usage.data;
  function go() {
    const preset: QuizPreset = { subjectId: subjectId || undefined, count, difficulty };
    navigate('/flashcards/ia', { state: { quizPreset: preset } });
  }
  return (
    <Card title={t('quizzes.create.ai.title')} className="max-w-3xl">
      <div className="flex flex-col gap-5">
        <p className="text-sm text-text-secondary">{t('quizzes.create.ai.body')}</p>
        <SubjectSelect value={subjectId} onChange={setSubjectId} />
        <fieldset className="flex flex-col gap-2">
          <legend className="field-label">{t('quizzes.create.ai.count')}</legend>
          <div className="flex flex-wrap gap-2">
            {COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                className="segmented-item"
                aria-pressed={count === n}
                onClick={() => setCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
        <SelectField
          label={t('quizzes.create.ai.difficulty')}
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as Difficulty)}
        >
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {t(`studyAi.difficulty.${d}`)}
            </option>
          ))}
        </SelectField>
        <p role="note" className="rounded-inner border border-border p-3 text-sm">
          {u
            ? t('quizzes.create.ai.cost', { cost: 1, remaining: u.remaining, limit: u.limit })
            : t('quizzes.create.ai.costNoUsage', { cost: 1 })}
        </p>
        <div>
          <Button onClick={go} disabled={u ? !u.available || u.remaining < 1 : false}>
            <Icon name="sparkle" size={18} />
            {t('quizzes.create.ai.continue')}
          </Button>
        </div>
      </div>
    </Card>
  );
}

let draftSeq = 0;
const newDraft = () => emptyDraft(`d${++draftSeq}`);

/** À mão: título, matéria e questões com 4 alternativas; não usa a cota de IA. */
function ManualOrigin() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateQuiz();
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>(() => [newDraft()]);
  const [submitted, setSubmitted] = useState(false);

  const titleMissing = title.trim() === '';
  const invalid = titleMissing || questions.some((q) => draftProblems(q).length > 0);

  function update(key: string, patch: Partial<DraftQuestion>) {
    setQuestions((list) => list.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  }

  function save() {
    setSubmitted(true);
    if (invalid) return;
    create.mutate(
      {
        title: title.trim(),
        subjectId: subjectId || undefined,
        questions: questions.map((q) => ({
          statement: q.statement.trim(),
          options: q.options.map((o) => o.trim()),
          correctIndex: q.correctIndex,
          explanation: q.explanation.trim() || undefined,
          topic: q.topic.trim() || undefined,
        })),
      },
      { onSuccess: (quiz) => navigate(`/quizzes/${quiz.id}`) },
    );
  }

  return (
    <form
      className="flex max-w-3xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      noValidate
    >
      <Card title={t('quizzes.create.manual.title')}>
        <div className="flex flex-col gap-4">
          <TextField
            label={t('quizzes.create.manual.name')}
            value={title}
            maxLength={160}
            onChange={(e) => setTitle(e.target.value)}
            error={submitted && titleMissing ? t('quizzes.create.errors.title') : undefined}
          />
          <SubjectSelect value={subjectId} onChange={setSubjectId} />
        </div>
      </Card>

      <ol className="m-0 flex list-none flex-col gap-6 p-0">
        {questions.map((q, i) => (
          <li key={q.key}>
            <QuestionEditor
              q={q}
              number={i + 1}
              total={questions.length}
              showErrors={submitted}
              onChange={(patch) => update(q.key, patch)}
              onMove={(delta) => setQuestions((list) => moveItem(list, i, delta))}
              onRemove={() => setQuestions((list) => list.filter((x) => x.key !== q.key))}
            />
          </li>
        ))}
      </ol>

      {create.error ? <ErrorState message={errorMessage(t, create.error)} /> : null}
      {submitted && invalid && (
        <p role="alert" className="text-sm text-danger">
          {t('quizzes.create.errors.fix')}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          onClick={() => setQuestions((list) => [...list, newDraft()])}
          disabled={questions.length >= MAX_QUESTIONS}
        >
          <Icon name="plus" size={18} />
          {t('quizzes.create.manual.addQuestion')}
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {t('quizzes.create.manual.save')}
        </Button>
      </div>
    </form>
  );
}

function QuestionEditor({
  q,
  number,
  total,
  showErrors,
  onChange,
  onMove,
  onRemove,
}: {
  q: DraftQuestion;
  number: number;
  total: number;
  showErrors: boolean;
  onChange: (patch: Partial<DraftQuestion>) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  const problems: DraftProblem[] = showErrors ? draftProblems(q) : [];
  return (
    <Card
      as="div"
      title={t('quizzes.create.manual.questionN', { number })}
      actions={
        <>
          <Button
            variant="ghost"
            iconOnly
            aria-label={t('quizzes.create.manual.moveUp', { number })}
            disabled={number === 1}
            onClick={() => onMove(-1)}
          >
            <Icon name="arrowRight" size={16} className="-rotate-90" />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            aria-label={t('quizzes.create.manual.moveDown', { number })}
            disabled={number === total}
            onClick={() => onMove(1)}
          >
            <Icon name="arrowRight" size={16} className="rotate-90" />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            aria-label={t('quizzes.create.manual.remove', { number })}
            disabled={total === 1}
            onClick={onRemove}
          >
            <Icon name="trash" size={16} />
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextAreaField
          label={t('quizzes.create.manual.statement')}
          value={q.statement}
          maxLength={1000}
          rows={3}
          onChange={(e) => onChange({ statement: e.target.value })}
          error={problems.includes('statement') ? t('quizzes.create.errors.statement') : undefined}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="field-label">{t('quizzes.create.manual.options')}</legend>
          {q.options.map((text, i) => (
            <div key={i} className="flex items-center gap-3">
              <input
                type="radio"
                name={`${name}-correct`}
                aria-label={t('quizzes.create.manual.markCorrect', {
                  letter: String.fromCharCode(65 + i),
                })}
                className="h-5 w-5 shrink-0 accent-[var(--action)]"
                checked={q.correctIndex === i}
                onChange={() => onChange({ correctIndex: i })}
              />
              <input
                className="input min-w-0 flex-1"
                aria-label={t('quizzes.create.manual.optionN', {
                  letter: String.fromCharCode(65 + i),
                })}
                value={text}
                maxLength={500}
                onChange={(e) =>
                  onChange({ options: q.options.map((o, j) => (j === i ? e.target.value : o)) })
                }
              />
            </div>
          ))}
          {problems.includes('options') && (
            <p className="text-sm text-danger">{t('quizzes.create.errors.options')}</p>
          )}
          {problems.includes('correct') && (
            <p className="text-sm text-danger">{t('quizzes.create.errors.correct')}</p>
          )}
        </fieldset>
        <TextAreaField
          label={t('quizzes.create.manual.explanation')}
          hint={t('quizzes.create.manual.optional')}
          value={q.explanation}
          maxLength={1500}
          rows={2}
          onChange={(e) => onChange({ explanation: e.target.value })}
        />
        <TextField
          label={t('quizzes.create.manual.topic')}
          hint={t('quizzes.create.manual.optional')}
          value={q.topic}
          maxLength={80}
          onChange={(e) => onChange({ topic: e.target.value })}
        />
      </div>
    </Card>
  );
}
