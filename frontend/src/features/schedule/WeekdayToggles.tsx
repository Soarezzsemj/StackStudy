import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { WEEKDAYS, type Weekday } from '@/lib/api/schedule';
import { cn } from '@/lib/cn';

interface WeekdayTogglesProps {
  value: Weekday[];
  onChange: (days: Weekday[]) => void;
  /** Edição de uma aula só: escolher um dia troca o outro. */
  single?: boolean;
  error?: string;
}

/** Dias da semana como botões alternáveis (aria-pressed), de segunda a domingo. */
export function WeekdayToggles({ value, onChange, single = false, error }: WeekdayTogglesProps) {
  const { t } = useTranslation();
  const labelId = useId();
  const errorId = useId();

  function toggle(day: Weekday) {
    if (single) onChange([day]);
    else if (value.includes(day)) onChange(value.filter((d) => d !== day));
    else onChange([...value, day].sort((a, b) => a - b));
  }

  return (
    <div>
      <p id={labelId} className="field-label mb-2">
        {t('schedule.form.days')}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className="flex flex-wrap gap-2"
      >
        {WEEKDAYS.map((day) => {
          const on = value.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              aria-label={t(`schedule.weekday.long.${day}`)}
              onClick={() => toggle(day)}
              className={cn(
                'h-11 min-w-11 rounded-pill border px-3 text-sm font-semibold transition-colors',
                on
                  ? 'border-action bg-action text-action-ink'
                  : 'border-border-control text-text-secondary hover:text-text',
              )}
            >
              <span aria-hidden="true">{t(`schedule.weekday.short.${day}`)}</span>
            </button>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
