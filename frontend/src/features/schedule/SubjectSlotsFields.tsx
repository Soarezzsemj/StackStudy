import { useTranslation } from 'react-i18next';
import { Button, Icon, TextField } from '@/components/ui';
import type { SlotGroupInput, SlotView } from '@/lib/api/schedule';
import { draftConflicts, ROOM_MAX, timeError } from './scheduleLogic';
import { WeekdayToggles } from './WeekdayToggles';

interface SubjectSlotsFieldsProps {
  /** null = ainda carregando os horários da matéria (a seção fica desligada). */
  groups: SlotGroupInput[] | null;
  onChange: (groups: SlotGroupInput[]) => void;
  /** Mostrar erros (depois de tentar salvar). */
  showErrors: boolean;
  /** Aulas do semestre, para o aviso de conflito (as da própria matéria já vêm de fora). */
  otherSlots: SlotView[];
  loadFailed: boolean;
}

const EMPTY: SlotGroupInput = { weekdays: [], startTime: '08:00', endTime: '10:00', room: '' };

/**
 * Seção opcional "Dias e horários" do cadastro da matéria (The Stack): grupos de dias com o mesmo
 * horário e sala. Salva junto com a matéria; a mesma validação da tela Horários.
 */
export function SubjectSlotsFields({
  groups,
  onChange,
  showErrors,
  otherSlots,
  loadFailed,
}: SubjectSlotsFieldsProps) {
  const { t } = useTranslation();

  function patch(index: number, change: Partial<SlotGroupInput>) {
    if (!groups) return;
    onChange(groups.map((g, i) => (i === index ? { ...g, ...change } : g)));
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="field-label mb-1 block">{t('schedule.subjectSection.title')}</legend>
      <p className="text-sm text-text-muted">{t('schedule.subjectSection.hint')}</p>
      {loadFailed ? (
        <p className="text-sm text-warning">{t('schedule.subjectSection.loadError')}</p>
      ) : groups === null ? null : (
        <>
          {groups.map((g, i) => {
            const problem = timeError(g.startTime, g.endTime);
            const conflicts = draftConflicts(g, otherSlots);
            const n = i + 1;
            return (
              <div
                key={i}
                role="group"
                aria-label={t('schedule.subjectSection.group', { n })}
                className="card-inner flex flex-col gap-3 p-3"
              >
                <WeekdayToggles
                  value={g.weekdays}
                  onChange={(weekdays) => patch(i, { weekdays })}
                  error={
                    showErrors && g.weekdays.length === 0
                      ? t('schedule.form.errors.days')
                      : undefined
                  }
                />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <TextField
                    type="time"
                    label={t('schedule.form.start')}
                    value={g.startTime}
                    min="06:00"
                    max="23:59"
                    error={
                      showErrors && problem === 'window'
                        ? t('schedule.form.errors.window')
                        : undefined
                    }
                    onChange={(e) => patch(i, { startTime: e.target.value })}
                  />
                  <TextField
                    type="time"
                    label={t('schedule.form.end')}
                    value={g.endTime}
                    min="06:00"
                    max="23:59"
                    error={
                      showErrors && problem && problem !== 'window'
                        ? t(`schedule.form.errors.${problem}`)
                        : undefined
                    }
                    onChange={(e) => patch(i, { endTime: e.target.value })}
                  />
                  <div className="col-span-2 sm:col-span-1">
                    <TextField
                      label={t('schedule.form.room')}
                      placeholder={t('schedule.form.roomPlaceholder')}
                      value={g.room ?? ''}
                      maxLength={ROOM_MAX}
                      onChange={(e) => patch(i, { room: e.target.value })}
                    />
                  </div>
                </div>
                {conflicts[0] && (
                  <p role="status" className="text-sm text-danger">
                    {t('schedule.form.conflict', {
                      subject: conflicts[0].subjectName,
                      day: t(`schedule.weekday.long.${conflicts[0].weekday}`),
                      start: conflicts[0].startTime,
                      end: conflicts[0].endTime,
                    })}
                  </p>
                )}
                <Button
                  variant="ghost"
                  className="self-start"
                  onClick={() => onChange(groups.filter((_, j) => j !== i))}
                >
                  <Icon name="trash" size={16} />
                  {t('schedule.subjectSection.removeGroup', { n })}
                </Button>
              </div>
            );
          })}
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => onChange([...groups, { ...EMPTY, weekdays: [] }])}
          >
            <Icon name="plus" size={16} />
            {t('schedule.subjectSection.addGroup')}
          </Button>
        </>
      )}
    </fieldset>
  );
}
