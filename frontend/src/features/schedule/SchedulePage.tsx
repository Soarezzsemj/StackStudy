import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageTitle,
} from '@/components/ui';
import { useCurrentSubjects } from '@/features/stack/queries';
import type { SlotView } from '@/lib/api/schedule';
import { useNow } from '@/lib/useNow';
import { usePageVisible } from '@/lib/usePageVisible';
import { useTimeZone } from '@/lib/useTimeZone';
import { useScheduleToday, useScheduleWeek } from './queries';
import { gridRange, visibleDays, weekDates, zonedNow } from './scheduleLogic';
import { SlotForm, TodayPanel, UnscheduledCard } from './SchedulePanels';
import { WeekGrid, WeekList } from './WeekGrid';

type GridView = 'grid' | 'list';

/**
 * Horários (Fase 16): grade da semana do semestre atual, painel "Hoje", adicionar/editar aula e
 * matérias sem horário. "Exportar (PDF)" usa a impressão do navegador (CSS de impressão).
 */
export function SchedulePage() {
  const { t, i18n } = useTranslation();
  const tz = useTimeZone();
  const visible = usePageVisible();
  // Linha de "agora" e "termina em": redesenha a cada minuto, só com a aba visível.
  const now = useNow(visible, 60_000);
  const week = useScheduleWeek();
  const today = useScheduleToday(tz);
  const { list: subjects } = useCurrentSubjects();
  const [view, setView] = useState<GridView>('grid');
  const [editing, setEditing] = useState<SlotView | null>(null);
  const [pickedSubject, setPickedSubject] = useState<string>();
  // Muda a chave do formulário para recomeçar limpo (nova aula, outra edição, outra matéria).
  const [formKey, setFormKey] = useState(0);
  const formHeading = useRef<HTMLHeadingElement>(null);

  const slots = useMemo(() => week.data?.days.flatMap((d) => d.slots) ?? [], [week.data]);
  const local = zonedNow(tz, new Date(now));
  const days = visibleDays(slots);
  const range = gridRange(slots);
  const dates = weekDates(local);
  const semester = week.data?.semester;

  function focusForm() {
    // Depois do novo desenho do painel.
    window.setTimeout(() => {
      formHeading.current?.focus();
      formHeading.current?.scrollIntoView({ block: 'nearest' });
    }, 0);
  }
  function edit(slot: SlotView) {
    setEditing(slot);
    setFormKey((k) => k + 1);
    focusForm();
  }
  function newSlot(subjectId?: string) {
    setEditing(null);
    setPickedSubject(subjectId);
    setFormKey((k) => k + 1);
    focusForm();
  }

  return (
    <div className="schedule-page">
      <PageTitle
        title={t('schedule.title')}
        eyebrow={
          semester ? t('schedule.eyebrow', { semester: semester.name }) : t('schedule.eyebrowNone')
        }
        actions={
          semester && (
            <div className="print-hidden flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => window.print()}>
                {t('schedule.exportPdf')}
              </Button>
              <Button onClick={() => newSlot()}>
                <Icon name="plus" size={18} />
                {t('schedule.addClass')}
              </Button>
            </div>
          )
        }
      />

      {week.isPending ? (
        <LoadingState />
      ) : week.isError ? (
        <ErrorState message={t('schedule.loadError')} onRetry={() => void week.refetch()} />
      ) : !semester ? (
        <EmptyState title={t('schedule.noSemesterTitle')} body={t('schedule.noSemesterBody')} />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card
            as="section"
            aria-label={t('schedule.grid.label')}
            className="min-w-0 p-4 sm:p-6"
            actions={
              <div
                role="group"
                aria-label={t('schedule.grid.viewLabel')}
                className="segmented print-hidden"
              >
                {(['grid', 'list'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    className="segmented-item"
                  >
                    {t(`schedule.grid.view.${v}`)}
                  </button>
                ))}
              </div>
            }
            title={t('schedule.grid.title')}
          >
            {slots.length === 0 && (
              <p className="mb-4 text-sm text-text-secondary">{t('schedule.grid.empty')}</p>
            )}
            {view === 'grid' ? (
              <WeekGrid
                days={days}
                slots={slots}
                range={range}
                today={local}
                dates={dates}
                selectedId={editing?.id}
                onSelect={edit}
              />
            ) : (
              <WeekList days={days} slots={slots} today={local.weekday} onSelect={edit} />
            )}
            {week.data.conflicts.length > 0 && (
              <p className="mt-4 text-sm text-warning" role="status">
                {t('schedule.grid.conflicts', { count: week.data.conflicts.length })}
              </p>
            )}
          </Card>

          <aside className="print-hidden flex flex-col gap-6" aria-label={t('schedule.sideLabel')}>
            <TodayPanel
              today={today.data}
              loading={today.isPending}
              error={today.isError}
              onRetry={() => void today.refetch()}
              now={now}
            />
            <SlotForm
              key={formKey}
              ref={formHeading}
              subjects={subjects}
              slots={slots}
              editing={editing}
              initialSubjectId={pickedSubject}
              semesterEnd={semester.endDate}
              locale={i18n.language}
              onDone={() => {
                if (editing) {
                  setEditing(null);
                  setFormKey((k) => k + 1);
                }
              }}
            />
            <UnscheduledCard subjects={week.data.unscheduled} onPick={(id) => newSlot(id)} />
          </aside>
        </div>
      )}
    </div>
  );
}
