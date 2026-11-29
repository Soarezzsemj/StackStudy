import { useTranslation } from 'react-i18next';
import type { SlotView, Weekday } from '@/lib/api/schedule';
import { cn } from '@/lib/cn';
import { blockBox, fromMinutes, layoutDay, toMinutes } from './scheduleLogic';

/** Altura de uma hora na grade (px). */
const HOUR_PX = 52;

interface WeekGridProps {
  days: Weekday[];
  slots: SlotView[];
  range: [number, number];
  /** Hoje no fuso do usuário (dia e minutos), para destacar a coluna e a linha de "agora". */
  today: { weekday: Weekday; minutes: number };
  /** Data de cada dia desta semana ("YYYY-MM-DD"), para o cabeçalho. */
  dates: Record<Weekday, string>;
  selectedId?: string;
  onSelect: (slot: SlotView) => void;
}

function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

/** Rótulo completo do bloco para leitor de tela (o visual mostra nome, sala e horário). */
function useSlotLabel() {
  const { t } = useTranslation();
  return (slot: SlotView) =>
    t('schedule.grid.blockLabel', {
      subject: slot.subjectName,
      day: t(`schedule.weekday.long.${slot.weekday}`),
      start: slot.startTime,
      end: slot.endTime,
      room: slot.room ? t('schedule.grid.roomPart', { room: slot.room }) : '',
    });
}

/**
 * Grade da semana: uma coluna por dia, blocos posicionados pelo horário (aulas que se sobrepõem
 * ficam lado a lado). Cada bloco é um botão (foco visível, Enter edita).
 */
export function WeekGrid({
  days,
  slots,
  range,
  today,
  dates,
  selectedId,
  onSelect,
}: WeekGridProps) {
  const { t } = useTranslation();
  const label = useSlotLabel();
  const [start, end] = range;
  const hours = Array.from({ length: (end - start) / 60 + 1 }, (_, i) => start + i * 60);
  const height = ((end - start) / 60) * HOUR_PX;
  const showNow = days.includes(today.weekday) && today.minutes >= start && today.minutes <= end;
  const nowTop = ((today.minutes - start) / (end - start)) * 100;

  return (
    <div className="schedule-grid overflow-x-auto">
      <div className="min-w-[38rem]">
        {/* Cabeçalho dos dias */}
        <div
          className="grid border-b border-border pb-2"
          style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <span aria-hidden="true" />
          {days.map((d) => (
            <div
              key={d}
              className={cn(
                'text-center',
                d === today.weekday ? 'text-action' : 'text-text-secondary',
              )}
            >
              <p className="label">{t(`schedule.weekday.short.${d}`)}</p>
              <p className="tabular text-xs">{shortDate(dates[d])}</p>
            </div>
          ))}
        </div>

        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))`,
            height,
          }}
        >
          {/* Horas */}
          <div className="relative" aria-hidden="true">
            {hours.map((m) => (
              <span
                key={m}
                className="tabular absolute right-2 -translate-y-1/2 text-xs text-text-muted"
                style={{ top: `${((m - start) / (end - start)) * 100}%` }}
              >
                {fromMinutes(m).slice(0, 2)}h
              </span>
            ))}
          </div>

          {days.map((d) => {
            const daySlots = slots.filter((s) => s.weekday === d);
            return (
              <div
                key={d}
                data-weekday={d}
                className={cn(
                  'relative border-l border-border',
                  d === today.weekday && 'bg-action/5',
                )}
                style={{
                  backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0, var(--border) 1px, transparent 1px, transparent ${HOUR_PX}px)`,
                }}
              >
                {layoutDay(daySlots).map(({ slot, lane, lanes }) => {
                  const box = blockBox(slot, range);
                  const short = toMinutes(slot.endTime) - toMinutes(slot.startTime) < 60;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      data-slot-id={slot.id}
                      aria-label={label(slot)}
                      aria-pressed={selectedId === slot.id}
                      onClick={() => onSelect(slot)}
                      className={cn(
                        'absolute overflow-hidden rounded-small border-l-[3px] px-2 py-1 text-left text-xs transition-shadow hover:brightness-110',
                        selectedId === slot.id && 'ring-2 ring-action',
                      )}
                      style={{
                        top: `${box.top}%`,
                        height: `calc(${box.height}% - 2px)`,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                        borderLeftColor: slot.subjectColor,
                        backgroundColor: `color-mix(in srgb, ${slot.subjectColor} 18%, var(--surface-raised))`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="block truncate text-sm font-semibold text-text"
                      >
                        {slot.subjectName}
                      </span>
                      {!short && slot.room && (
                        <span aria-hidden="true" className="block truncate text-text-secondary">
                          {slot.room}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className="tabular block truncate text-text-secondary"
                      >
                        {slot.startTime} – {slot.endTime}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {showNow && (
            <div
              data-testid="now-line"
              aria-hidden="true"
              className="pointer-events-none absolute right-0 h-0.5 bg-danger print:hidden"
              style={{ top: `${nowTop}%`, left: '3rem' }}
            >
              <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-danger" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Alternativa em lista (por dia), para leitor de tela e telas pequenas. */
export function WeekList({
  days,
  slots,
  today,
  onSelect,
}: {
  days: Weekday[];
  slots: SlotView[];
  today: Weekday;
  onSelect: (slot: SlotView) => void;
}) {
  const { t } = useTranslation();
  const label = useSlotLabel();
  return (
    <div className="flex flex-col gap-5">
      {days.map((d) => {
        const daySlots = slots
          .filter((s) => s.weekday === d)
          .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
        const headingId = `schedule-day-${d}`;
        return (
          <section key={d} aria-labelledby={headingId}>
            <h3
              id={headingId}
              className={cn('label mb-2', d === today ? 'text-action' : 'text-text-secondary')}
            >
              {t(`schedule.weekday.long.${d}`)}
              {d === today && <span className="sr-only"> ({t('schedule.today.label')})</span>}
            </h3>
            {daySlots.length === 0 ? (
              <p className="text-sm text-text-muted">{t('schedule.grid.noClasses')}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {daySlots.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(s)}
                      aria-label={label(s)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-small px-2 text-left hover:bg-surface-raised"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: s.subjectColor }}
                      />
                      <span aria-hidden="true" className="min-w-0 flex-1 truncate font-semibold">
                        {s.subjectName}
                        {s.room && (
                          <span className="ml-2 font-normal text-text-secondary">{s.room}</span>
                        )}
                      </span>
                      <span aria-hidden="true" className="tabular text-sm text-text-secondary">
                        {s.startTime} – {s.endTime}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
