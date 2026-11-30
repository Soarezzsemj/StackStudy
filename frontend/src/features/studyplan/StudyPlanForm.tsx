import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorState, Icon, SelectField, TextField } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { WeekdayToggles } from '@/features/schedule/WeekdayToggles';
import type { Weekday } from '@/lib/api/schedule';
import type { Subject } from '@/lib/api/stack';
import type { PlanVersion, StudyPlanConfig } from '@/lib/api/studyPlan';
import { cn } from '@/lib/cn';
import { useSubjectTopics } from './queries';
import { addTopic, toggleTopic, type FormErrors, type PlanForm } from './studyPlanLogic';

/**
 * Formulário do plano: matéria, data da prova, horas por dia e dias da semana, tópicos (sugeridos
 * pelas questões da matéria ou digitados), versão (simples/completa, com o custo) e o que mais
 * pode entrar (horários e outras provas do semestre) só se a pessoa marcar.
 */
export function StudyPlanForm({
  config,
  subjects,
  form,
  onForm,
  errors,
  generating,
  error,
  onSubmit,
}: {
  config: StudyPlanConfig;
  subjects: Subject[];
  form: PlanForm;
  onForm: (f: PlanForm) => void;
  /** Só depois de tentar gerar. */
  errors: FormErrors;
  generating: boolean;
  error: unknown;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const [topicText, setTopicText] = useState('');
  const suggestions = useSubjectTopics(form.subjectId);
  const versionLabel = useId();
  const topicsLabel = useId();
  const set = (patch: Partial<PlanForm>) => onForm({ ...form, ...patch });
  const err = (field: keyof PlanForm) =>
    errors[field] ? t(`studyPlan.errors.${errors[field]}`, { max: config.maxTopics }) : undefined;
  const full = form.version === 'FULL';
  const cost = full ? config.fullCost : config.simpleCost;

  function addTyped() {
    set({ topics: addTopic(form.topics, topicText, config.maxTopics) });
    setTopicText('');
  }

  return (
    <Card title={t('studyPlan.form.title')}>
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <SelectField
          label={t('studyPlan.form.subject')}
          value={form.subjectId}
          onChange={(e) => set({ subjectId: e.target.value, topics: [] })}
          error={err('subjectId')}
        >
          <option value="">{t('studyPlan.form.chooseSubject')}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            type="date"
            label={t('studyPlan.form.examDate')}
            value={form.examDate}
            onChange={(e) => set({ examDate: e.target.value })}
            error={err('examDate')}
          />
          <TextField
            type="number"
            inputMode="decimal"
            min={0.25}
            max={12}
            step={0.25}
            label={t('studyPlan.form.hours')}
            value={form.hoursPerDay}
            onChange={(e) => set({ hoursPerDay: e.target.value })}
            error={err('hoursPerDay')}
          />
        </div>

        <WeekdayToggles
          value={form.weekdays as Weekday[]}
          onChange={(days) => set({ weekdays: days })}
          error={err('weekdays')}
        />

        <fieldset className="flex flex-col gap-3" aria-describedby={topicsLabel}>
          <legend className="field-label mb-1">{t('studyPlan.form.topics')}</legend>
          <p id={topicsLabel} className="text-xs text-text-secondary">
            {t('studyPlan.form.topicsHint', { max: config.maxTopics })}
          </p>
          {form.subjectId && (suggestions.data?.length ?? 0) > 0 && (
            <div
              role="group"
              aria-label={t('studyPlan.form.suggested')}
              className="flex flex-wrap gap-2"
            >
              {suggestions.data!.map((s) => {
                const on = form.topics.some((x) => x.toLowerCase() === s.topic.toLowerCase());
                return (
                  <button
                    key={s.topic}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set({ topics: toggleTopic(form.topics, s.topic, config.maxTopics) })
                    }
                    className={cn(
                      'min-h-11 rounded-pill border px-3 text-sm',
                      on
                        ? 'border-action bg-action/10 text-text'
                        : 'border-border-control text-text-secondary hover:text-text',
                    )}
                  >
                    {s.topic}
                    {s.weak && (
                      <span className="ml-2 text-xs text-warning">{t('studyPlan.form.weak')}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={t('studyPlan.form.newTopic')}
                value={topicText}
                maxLength={80}
                onChange={(e) => setTopicText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTyped();
                  }
                }}
              />
            </div>
            <Button variant="secondary" onClick={addTyped} disabled={!topicText.trim()}>
              <Icon name="plus" size={16} />
              {t('studyPlan.form.addTopic')}
            </Button>
          </div>
          {form.topics.length > 0 && (
            <ul
              className="m-0 flex list-none flex-wrap gap-2 p-0"
              aria-label={t('studyPlan.form.chosen')}
            >
              {form.topics.map((topic) => (
                <li key={topic}>
                  <button
                    type="button"
                    onClick={() => set({ topics: form.topics.filter((x) => x !== topic) })}
                    aria-label={t('studyPlan.form.removeTopic', { topic })}
                    className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-surface-raised px-3 text-sm"
                  >
                    {topic}
                    <Icon name="close" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {err('topics') && (
            <p role="alert" className="text-sm text-danger">
              {err('topics')}
            </p>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2" aria-labelledby={versionLabel}>
          <legend id={versionLabel} className="field-label mb-1">
            {t('studyPlan.form.version')}
          </legend>
          {(['SIMPLE', 'FULL'] as PlanVersion[]).map((v) => {
            const allowed = v === 'SIMPLE' ? config.simpleAllowed : config.fullAllowed;
            return (
              <label
                key={v}
                className={cn(
                  'card-inner flex min-h-11 cursor-pointer items-start gap-3 border p-3',
                  form.version === v ? 'border-action' : 'border-border',
                  !allowed && 'cursor-not-allowed opacity-70',
                )}
              >
                <input
                  type="radio"
                  name="plan-version"
                  value={v}
                  checked={form.version === v}
                  disabled={!allowed}
                  onChange={() => set({ version: v })}
                  className="mt-1 h-5 w-5 accent-[var(--action)]"
                />
                <span className="flex flex-col gap-1">
                  <span className="font-semibold">
                    {t(`studyPlan.version.${v}`)}{' '}
                    <span className="text-xs font-normal text-text-muted">
                      {t('studyPlan.cost', {
                        count: v === 'SIMPLE' ? config.simpleCost : config.fullCost,
                      })}
                    </span>
                  </span>
                  <span className="text-sm text-text-secondary">
                    {t(`studyPlan.versionHint.${v}`)}
                  </span>
                  {!allowed && (
                    <span className="text-xs text-warning">{t(`studyPlan.locked.${v}`)}</span>
                  )}
                </span>
              </label>
            );
          })}
          {err('version') && (
            <p role="alert" className="text-sm text-danger">
              {err('version')}
            </p>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="field-label mb-1">{t('studyPlan.form.extras')}</legend>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.useSemester}
              onChange={(e) => set({ useSemester: e.target.checked })}
              className="h-5 w-5 accent-[var(--action)]"
            />
            {t('studyPlan.form.useSemester')}
          </label>
          {full && (
            <>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={form.useSchedule}
                  onChange={(e) => set({ useSchedule: e.target.checked })}
                  className="h-5 w-5 accent-[var(--action)]"
                />
                {t('studyPlan.form.useSchedule')}
              </label>
              <div className="max-w-[12rem]">
                <TextField
                  type="time"
                  label={t('studyPlan.form.dayStart')}
                  value={form.dayStart}
                  onChange={(e) => set({ dayStart: e.target.value })}
                />
              </div>
            </>
          )}
          <p className="text-xs text-text-muted">{t('studyPlan.form.extrasHint')}</p>
        </fieldset>

        {error !== null && error !== undefined && <ErrorState message={errorMessage(t, error)} />}
        <Button type="submit" className="btn-lg" disabled={generating}>
          <Icon name="sparkle" size={18} />
          {generating
            ? t('studyPlan.form.generating')
            : t('studyPlan.form.generate', { count: cost })}
        </Button>
        <p className="text-xs text-text-muted">{t('studyPlan.form.datesNote')}</p>
      </form>
    </Card>
  );
}
