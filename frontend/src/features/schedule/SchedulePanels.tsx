import { forwardRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorState, LoadingState, SelectField, TextField } from '@/components/ui';
import { errorMessage, fieldErrors } from '@/features/auth/errorMessage';
import type { ScheduleToday, SlotView, Weekday } from '@/lib/api/schedule';
import type { Subject } from '@/lib/api/stack';
import { cn } from '@/lib/cn';
import { useAddSlots, useDeleteSlot, useUpdateSlot } from './queries';
import {
  draftConflicts,
  formatDuration,
  MAX_PER_SUBJECT,
  minutesUntil,
  ROOM_MAX,
  timeError,
  weeklySummary,
} from './scheduleLogic';
import { WeekdayToggles } from './WeekdayToggles';

// ---------------------------------------------------------------------------
// Hoje
// ---------------------------------------------------------------------------

/** Painel "Hoje": aula em andamento (AGORA) e as demais do dia. */
export function TodayPanel({
  today,
  loading,
  error,
  onRetry,
  now,
}: {
  today: ScheduleToday | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  now: number;
}) {
  const { t } = useTranslation();
  const count = today?.today.length ?? 0;
  const title = today
    ? t('schedule.today.title', { day: t(`schedule.weekday.long.${today.weekday}`) })
    : t('schedule.today.label');

  return (
    <Card
      as="section"
      aria-label={t('schedule.today.label')}
      title={title}
      actions={
        today && (
          <span className="text-sm text-text-muted">{t('schedule.today.count', { count })}</span>
        )
      }
    >
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={t('schedule.today.loadError')} onRetry={onRetry} />
      ) : !today || count === 0 ? (
        <div className="flex flex-col gap-1 text-sm text-text-secondary">
          <p>{t('schedule.today.none')}</p>
          {today?.next && today.nextDate && (
            <p>
              {t('schedule.today.nextOn', {
                subject: today.next.subjectName,
                day: t(`schedule.weekday.long.${today.next.weekday}`),
                time: today.next.startTime,
              })}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {today.current && (
            <div
              className="rounded-inner border-l-[3px] border-warning bg-warning/10 px-4 py-3"
              data-testid="current-class"
            >
              <p className="label text-warning">{t('schedule.today.now')}</p>
              <p className="text-lg font-semibold text-text">{today.current.subjectName}</p>
              <p className="text-sm text-text-secondary">
                {[
                  today.current.room && t('schedule.today.room', { room: today.current.room }),
                  t('schedule.today.endsAt', {
                    time: today.current.endTime,
                    left: formatDuration(
                      today.currentEndsAt ? minutesUntil(today.currentEndsAt, now) : 0,
                    ),
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {today.today
              .filter((s) => s.id !== today.current?.id)
              .map((s) => {
                const past = !today.remaining.some((r) => r.id === s.id);
                return (
                  <li
                    key={s.id}
                    className={cn(
                      'flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-0',
                      past && 'text-text-muted',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.subjectColor }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {s.subjectName}
                      {s.room && <span className="ml-2 text-text-muted">{s.room}</span>}
                    </span>
                    <span className="tabular text-sm">
                      {s.startTime} – {s.endTime}
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Adicionar / editar aula
// ---------------------------------------------------------------------------

interface SlotFormProps {
  subjects: Subject[];
  /** Todas as aulas do semestre (conflitos e limite por matéria). */
  slots: SlotView[];
  /** Aula em edição (clique no bloco); sem ela, o painel adiciona. */
  editing: SlotView | null;
  /** Matéria escolhida pelo atalho de "Sem horário ainda". */
  initialSubjectId?: string;
  semesterEnd?: string;
  locale: string;
  onDone: () => void;
}

function formatDate(date: string, locale: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' }).format(
    new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1),
  );
}

/**
 * Painel "Adicionar aula" (ou "Editar aula", vindo do bloco da grade). O aviso de conflito
 * aparece antes de salvar e não impede: as duas aulas ficam lado a lado na grade.
 */
export const SlotForm = forwardRef<HTMLHeadingElement, SlotFormProps>(function SlotForm(
  { subjects, slots, editing, initialSubjectId, semesterEnd, locale, onDone },
  headingRef,
) {
  const { t } = useTranslation();
  const [subjectId, setSubjectId] = useState(
    editing?.subjectId ?? initialSubjectId ?? subjects[0]?.id ?? '',
  );
  const [weekdays, setWeekdays] = useState<Weekday[]>(editing ? [editing.weekday] : []);
  const [startTime, setStartTime] = useState(editing?.startTime ?? '08:00');
  const [endTime, setEndTime] = useState(editing?.endTime ?? '10:00');
  const [room, setRoom] = useState(editing?.room ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const add = useAddSlots();
  const update = useUpdateSlot();
  const remove = useDeleteSlot();
  const pending = add.isPending || update.isPending || remove.isPending;
  const serverError = add.error ?? update.error ?? remove.error;
  const serverFields = fieldErrors(serverError);

  const draft = { weekdays, startTime, endTime };
  const timeProblem = timeError(startTime, endTime);
  const daysProblem = weekdays.length === 0;
  const subjectCount = slots.filter(
    (s) => s.subjectId === subjectId && s.id !== editing?.id,
  ).length;
  const overLimit = subjectCount + weekdays.length > MAX_PER_SUBJECT;
  const conflicts = draftConflicts(draft, slots, (s) => s.id === editing?.id);
  const summary = weeklySummary(draft);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setSaved(false);
    if (!subjectId || timeProblem || daysProblem || overLimit) return;
    const done = {
      onSuccess: () => {
        setSaved(true);
        setSubmitted(false);
        if (!editing) setWeekdays([]);
        onDone();
      },
    };
    const cleanRoom = room.trim() || null;
    if (editing) {
      update.mutate(
        {
          subjectId: editing.subjectId,
          slotId: editing.id,
          input: { weekday: weekdays[0] ?? editing.weekday, startTime, endTime, room: cleanRoom },
        },
        done,
      );
    } else {
      add.mutate({ subjectId, input: { weekdays, startTime, endTime, room: cleanRoom } }, done);
    }
  }

  function onDelete() {
    if (!editing) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    remove.mutate({ subjectId: editing.subjectId, slotId: editing.id }, { onSuccess: onDone });
  }

  const timeMessage =
    timeProblem && submitted ? t(`schedule.form.errors.${timeProblem}`) : undefined;

  return (
    <Card as="section" aria-labelledby="slot-form-title">
      <h2 id="slot-form-title" ref={headingRef} tabIndex={-1} className="card-title mb-4">
        {editing ? t('schedule.form.editTitle') : t('schedule.form.title')}
      </h2>
      {subjects.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('schedule.form.noSubjects')}</p>
      ) : (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <SelectField
            label={t('schedule.form.subject')}
            value={subjectId}
            disabled={!!editing}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>
          <WeekdayToggles
            value={weekdays}
            onChange={setWeekdays}
            single={!!editing}
            error={submitted && daysProblem ? t('schedule.form.errors.days') : undefined}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <TextField
              type="time"
              label={t('schedule.form.start')}
              value={startTime}
              min="06:00"
              max="23:59"
              error={serverFields.startTime ?? (timeProblem === 'window' ? timeMessage : undefined)}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <TextField
              type="time"
              label={t('schedule.form.end')}
              value={endTime}
              min="06:00"
              max="23:59"
              error={serverFields.endTime ?? (timeProblem !== 'window' ? timeMessage : undefined)}
              onChange={(e) => setEndTime(e.target.value)}
            />
            <div className="col-span-2 sm:col-span-1">
              <TextField
                label={t('schedule.form.room')}
                placeholder={t('schedule.form.roomPlaceholder')}
                value={room}
                maxLength={ROOM_MAX}
                error={serverFields.room}
                onChange={(e) => setRoom(e.target.value)}
              />
            </div>
          </div>

          <p className="text-sm text-text-secondary" aria-live="polite">
            {t('schedule.form.summary', {
              count: summary.count,
              hours: formatDuration(summary.minutes),
            })}
            {semesterEnd &&
              ` ${t('schedule.form.repeatsUntil', { date: formatDate(semesterEnd, locale) })}`}
          </p>

          {overLimit && (
            <p className="text-sm text-danger" role="alert">
              {t('schedule.form.errors.limit', { max: MAX_PER_SUBJECT })}
            </p>
          )}

          {conflicts.length > 0 && (
            <div
              role="status"
              className="rounded-inner border-l-[3px] border-danger bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              {t('schedule.form.conflict', {
                subject: conflicts[0]!.subjectName,
                day: t(`schedule.weekday.long.${conflicts[0]!.weekday}`),
                start: conflicts[0]!.startTime,
                end: conflicts[0]!.endTime,
              })}
              {conflicts.length > 1 &&
                ` ${t('schedule.form.moreConflicts', { count: conflicts.length - 1 })}`}
            </div>
          )}

          {serverError && <ErrorState message={errorMessage(t, serverError)} />}
          {saved && (
            <p role="status" className="text-sm text-action">
              {t('schedule.form.saved')}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="flex-1" disabled={pending}>
              {t('schedule.form.save')}
            </Button>
            {editing && (
              <>
                <Button variant="secondary" onClick={onDone} disabled={pending}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant={confirmDelete ? 'danger' : 'ghost'}
                  onClick={onDelete}
                  disabled={pending}
                >
                  {confirmDelete ? t('common.confirmDelete') : t('common.delete')}
                </Button>
              </>
            )}
          </div>
        </form>
      )}
    </Card>
  );
});

// ---------------------------------------------------------------------------
// Sem horário ainda
// ---------------------------------------------------------------------------

export function UnscheduledCard({
  subjects,
  onPick,
}: {
  subjects: { id: string; name: string; color: string }[];
  onPick: (subjectId: string) => void;
}) {
  const { t } = useTranslation();
  if (subjects.length === 0) return null;
  return (
    <Card
      as="section"
      aria-label={t('schedule.unscheduled.title')}
      title={t('schedule.unscheduled.title')}
    >
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {subjects.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s.id)}
              aria-label={t('schedule.unscheduled.add', { name: s.name })}
              className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-dashed border-border-control px-4 text-sm hover:border-action hover:text-action"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              {s.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-text-muted">{t('schedule.unscheduled.hint')}</p>
    </Card>
  );
}
