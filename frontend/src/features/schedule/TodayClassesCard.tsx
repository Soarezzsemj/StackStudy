import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui';
import type { ScheduleToday, SlotView } from '@/lib/api/schedule';

/**
 * Cartão "Aulas de hoje" do Cockpit: a aula em andamento e a próxima. Só aparece para quem tem
 * horários no semestre atual (o Cockpit manda `schedule` vazio caso contrário).
 */
export function TodayClassesCard({ today }: { today: ScheduleToday | undefined }) {
  const { t } = useTranslation();
  if (!today || today.slotsInSemester === 0) return null;
  const { current, next, nextDate } = today;

  function line(slot: SlotView) {
    return (
      <span className="flex min-w-0 items-center gap-2 font-semibold">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: slot.subjectColor }}
        />
        <span className="truncate">{slot.subjectName}</span>
        {slot.room && <span className="font-normal text-text-secondary">{slot.room}</span>}
      </span>
    );
  }

  return (
    <Card
      aria-label={t('schedule.cockpit.title')}
      title={t('schedule.cockpit.title')}
      actions={
        <Link
          to="/schedule"
          className="link-target text-sm font-semibold text-action hover:underline"
        >
          {t('schedule.cockpit.open')}
        </Link>
      }
    >
      <div className="flex flex-col gap-3">
        {current && (
          <div className="rounded-inner border-l-[3px] border-warning bg-warning/10 px-4 py-3">
            <p className="label text-warning">{t('schedule.cockpit.now')}</p>
            {line(current)}
            <p className="tabular text-sm text-text-secondary">
              {current.startTime} – {current.endTime}
            </p>
          </div>
        )}
        {next && nextDate ? (
          <div>
            <p className="label text-text-muted">{t('schedule.cockpit.next')}</p>
            {line(next)}
            <p className="tabular text-sm text-text-secondary">
              {nextDate === today.date
                ? t('schedule.cockpit.nextToday', { time: next.startTime })
                : t('schedule.cockpit.nextOn', {
                    day: t(`schedule.weekday.long.${next.weekday}`),
                    time: next.startTime,
                  })}
            </p>
          </div>
        ) : (
          !current && <p className="text-sm text-text-secondary">{t('schedule.cockpit.none')}</p>
        )}
      </div>
    </Card>
  );
}
