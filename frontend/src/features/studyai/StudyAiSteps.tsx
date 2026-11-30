import { useId, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Chip,
  ErrorState,
  Icon,
  ProgressBar,
  SelectField,
  TextField,
} from '@/components/ui';
import { AiThirdPartyNotice } from '@/features/ai/AiConsent';
import { formatRenewal, usageLevel } from '@/features/ai/aiLogic';
import { errorMessage } from '@/features/auth/errorMessage';
import { useSubjects } from '@/features/stack/queries';
import { cn } from '@/lib/cn';
import type { AiUsage } from '@/lib/api/ai';
import type { Deck } from '@/lib/api/flashcards';
import { DIFFICULTIES, type AnalyzeResult, type MaterialConfig } from '@/lib/api/material';
import { useFlashcardStore } from '@/stores/flashcardStore';
import {
  acceptAttribute,
  canGenerate,
  clampCount,
  formatBytes,
  validateFile,
  type GenerateChoice,
} from './studyAiLogic';

/** "Uso deste mês": 7 de 10 gerações e a renovação (Fase 18). */
export function UsageMeter({ usage }: { usage: AiUsage }) {
  const { t, i18n } = useTranslation();
  return (
    <section
      aria-label={t('studyAi.usage.title')}
      className="card flex min-w-[260px] flex-col gap-2 px-5 py-4"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-sm font-semibold">{t('studyAi.usage.title')}</h2>
        <span
          className={cn(
            'tabular text-sm',
            usageLevel(usage) === 'ok' ? 'text-text-secondary' : 'text-warning',
          )}
        >
          {t('studyAi.usage.value', { used: usage.used, limit: usage.limit })}
        </span>
      </div>
      <ProgressBar
        value={usage.used}
        max={Math.max(1, usage.limit)}
        label={t('ai.usage.progress', { used: usage.used, limit: usage.limit })}
        color={usageLevel(usage) === 'ok' ? undefined : 'var(--warning)'}
      />
      <p className="text-xs text-text-secondary">
        {t('studyAi.usage.renews', {
          date: formatRenewal(usage.renewsAt, i18n.language, usage.timeZone),
        })}
      </p>
      {!usage.available && (
        <p role="status" className="text-xs text-warning">
          {t(`ai.unavailable.${usage.unavailableReason ?? 'BUSY'}`)}
        </p>
      )}
    </section>
  );
}

/** Passo 1: escolher o arquivo (ou arrastar), conferir o limite e ler (etapa A). */
export function UploadStep({
  config,
  usage,
  file,
  analysis,
  reading,
  error,
  onFile,
  onRead,
}: {
  config: MaterialConfig;
  usage?: AiUsage;
  file: File | null;
  analysis: AnalyzeResult | null;
  reading: boolean;
  error: unknown;
  onFile: (file: File | null) => void;
  onRead: () => void;
}) {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const hintId = useId();

  function pick(next: File | undefined) {
    if (!next) return;
    const issue = validateFile(next, config);
    if (issue) {
      setProblem(
        t(`studyAi.step1.fileError.${issue}`, {
          size: formatBytes(config.maxBytes, i18n.language),
        }),
      );
      return;
    }
    setProblem(null);
    onFile(next);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  }

  const status = reading
    ? t('studyAi.step1.reading')
    : analysis
      ? t(`studyAi.step1.done.${analysis.sourceKind}`, { count: analysis.pageCount })
      : t('studyAi.step1.ready');
  const limit = usage?.limit ?? 0;

  return (
    <Card title={t('studyAi.step1.title')}>
      <div className="flex flex-col gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-3 rounded-inner border border-dashed p-6 text-center',
            dragging ? 'border-action bg-action/5' : 'border-border-control',
          )}
        >
          <Icon name="upload" size={28} className="text-action" />
          <p className="font-semibold">{t('studyAi.step1.drop')}</p>
          <p id={hintId} className="text-sm text-text-secondary">
            {t('studyAi.step1.limits', {
              size: formatBytes(config.maxBytes, i18n.language),
              pages: config.maxPages,
            })}
          </p>
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={acceptAttribute(config.types)}
            aria-label={t('studyAi.step1.inputLabel')}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            variant="secondary"
            aria-describedby={hintId}
            onClick={() => inputRef.current?.click()}
            disabled={reading}
          >
            {t('studyAi.step1.choose')}
          </Button>
        </div>

        {problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}

        {file && (
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Chip tone="neutral">{file.name.split('.').pop()?.toUpperCase()}</Chip>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium" title={file.name}>
                {file.name}
              </p>
              <p className="text-xs text-text-secondary">{formatBytes(file.size, i18n.language)}</p>
            </div>
            <span
              role="status"
              className={cn('text-sm', analysis ? 'text-action' : 'text-text-secondary')}
            >
              {status}
            </span>
          </div>
        )}

        {analysis?.truncatedAfter && (
          <p className="text-sm text-warning">
            {t(`studyAi.step1.truncated.${analysis.sourceKind}`, {
              page: analysis.truncatedAfter,
            })}
          </p>
        )}

        {error ? <ErrorState message={errorMessage(t, error)} /> : null}

        <p className="text-sm text-text-secondary">{t('studyAi.copyright')}</p>
        <AiThirdPartyNotice />

        {file && !analysis && (
          <div className="flex flex-col gap-2">
            <Button onClick={onRead} disabled={reading}>
              <Icon name="sparkle" size={18} />
              {reading ? t('studyAi.step1.readingButton') : t('studyAi.step1.read')}
            </Button>
            <p className="text-xs text-text-secondary">
              {t('studyAi.step1.costHint', { cost: config.cost, limit })}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Passo 2: deck, tipos e quantidades, dificuldade e tópicos; gerar (etapa B). */
export function OptionsStep({
  config,
  cost,
  usage,
  analysis,
  decks,
  deckId,
  onDeck,
  choice,
  onChoice,
  topics,
  onTopics,
  generating,
  error,
  ticketExpired,
  onGenerate,
  onReadAgain,
}: {
  config: MaterialConfig;
  cost: number;
  usage?: AiUsage;
  analysis: AnalyzeResult | null;
  decks: Deck[];
  deckId: string;
  onDeck: (id: string) => void;
  choice: GenerateChoice;
  onChoice: (c: GenerateChoice) => void;
  topics: string[];
  onTopics: (t: string[]) => void;
  generating: boolean;
  error: unknown;
  ticketExpired: boolean;
  onGenerate: () => void;
  onReadAgain: () => void;
}) {
  const { t } = useTranslation();
  const subjects = useSubjects();
  const openDialog = useFlashcardStore((s) => s.openDialog);
  const difficultyLabel = useId();
  const topicsLabel = useId();
  const ready = !!analysis?.ticket;
  const allowed = canGenerate(choice, topics, config);

  function subjectName(id?: string) {
    return subjects.data?.find((s) => s.id === id)?.name;
  }

  return (
    <Card title={t('studyAi.step2.title')}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <SelectField
              label={t('studyAi.step2.deck')}
              value={deckId}
              onChange={(e) => onDeck(e.target.value)}
              hint={t('studyAi.step2.deckHint')}
            >
              <option value="">{t('studyAi.step2.noDeck')}</option>
              {decks.map((d) => {
                const subject = subjectName(d.subjectId);
                return (
                  <option key={d.id} value={d.id}>
                    {subject ? `${subject} · ${d.name}` : d.name}
                  </option>
                );
              })}
            </SelectField>
          </div>
          <Button variant="secondary" onClick={() => openDialog({ kind: 'deck' })}>
            <Icon name="plus" size={18} />
            {t('studyAi.step2.createDeck')}
          </Button>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="field-label mb-2">{t('studyAi.step2.generate')}</legend>
          <TypeRow
            label={t('studyAi.step2.flashcards')}
            pressed={choice.flashcards}
            count={choice.flashcardCount}
            max={config.maxFlashcards}
            onToggle={() => onChoice({ ...choice, flashcards: !choice.flashcards })}
            onCount={(n) => onChoice({ ...choice, flashcardCount: n })}
          />
          <TypeRow
            label={t('studyAi.step2.questions')}
            pressed={choice.questions}
            count={choice.questionCount}
            max={config.maxQuestions}
            onToggle={() => onChoice({ ...choice, questions: !choice.questions })}
            onCount={(n) => onChoice({ ...choice, questionCount: n })}
          />
        </fieldset>

        <div className="flex flex-col gap-2">
          <span id={difficultyLabel} className="field-label">
            {t('studyAi.step2.difficulty')}
          </span>
          <div className="segmented self-start" role="group" aria-labelledby={difficultyLabel}>
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                className="segmented-item"
                aria-pressed={choice.difficulty === d}
                onClick={() => onChoice({ ...choice, difficulty: d })}
              >
                {t(`studyAi.difficulty.${d}`)}
              </button>
            ))}
          </div>
        </div>

        <fieldset className="flex flex-col gap-2" aria-describedby={topicsLabel}>
          <legend className="field-label">{t('studyAi.step2.topics')}</legend>
          {analysis ? (
            <>
              <p id={topicsLabel} className="text-sm text-text-secondary">
                {t('studyAi.step2.topicsHint')}
              </p>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {analysis.topics.map((topic) => {
                  const checked = topics.includes(topic);
                  return (
                    <li key={topic}>
                      <label
                        className={cn(
                          'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border px-4 text-sm',
                          checked
                            ? 'border-action/50 bg-action/10 text-text'
                            : 'border-border text-text-secondary',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--action)]"
                          checked={checked}
                          onChange={() =>
                            onTopics(
                              checked
                                ? topics.filter((x) => x !== topic)
                                : analysis.topics.filter((x) => x === topic || topics.includes(x)),
                            )
                          }
                        />
                        {topic}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p id={topicsLabel} className="text-sm text-text-secondary">
              {t('studyAi.step2.waiting')}
            </p>
          )}
        </fieldset>

        {ticketExpired ? (
          <div className="flex flex-col gap-3">
            <ErrorState message={t('errors.MATERIAL_TICKET_INVALID')} />
            <Button variant="secondary" onClick={onReadAgain}>
              {t('studyAi.step2.readAgain')}
            </Button>
          </div>
        ) : error ? (
          <ErrorState message={errorMessage(t, error)} />
        ) : null}

        <div className="flex flex-col gap-2">
          <Button
            className="btn-lg w-full"
            onClick={onGenerate}
            disabled={!ready || !allowed || generating}
          >
            <Icon name="sparkle" size={18} />
            {generating
              ? t('studyAi.step2.generating')
              : t('studyAi.step2.button', { cost, limit: usage?.limit ?? 0 })}
          </Button>
          <p className="text-xs text-text-secondary">
            {ready ? t('studyAi.step2.includedHint') : t('studyAi.step2.needRead')}
          </p>
        </div>
      </div>
    </Card>
  );
}

function TypeRow({
  label,
  pressed,
  count,
  max,
  onToggle,
  onCount,
}: {
  label: string;
  pressed: boolean;
  count: number;
  max: number;
  onToggle: () => void;
  onCount: (n: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <button
        type="button"
        aria-pressed={pressed}
        onClick={onToggle}
        className={cn(
          'inline-flex min-h-11 items-center gap-2 rounded-pill border px-4 text-sm font-semibold',
          pressed
            ? 'border-action bg-action text-action-ink'
            : 'border-border-control text-text-secondary',
        )}
      >
        {pressed && <Icon name="check" size={16} />}
        {label}
      </button>
      <div className="w-28">
        <TextField
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          label={t('studyAi.step2.count', { what: label })}
          value={String(count)}
          disabled={!pressed}
          onChange={(e) => onCount(clampCount(e.target.value, max))}
        />
      </div>
    </div>
  );
}
