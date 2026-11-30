import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorState, Icon } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { PlanDay, PlanItemKind, StudyPlan } from '@/lib/api/studyPlan';
import { useTimeZone } from '@/lib/useTimeZone';
import { useCreatePlanTasks, useDeletePlan, useUpdatePlanItems } from './queries';
import {
  editsAreValid,
  formatMinutes,
  itemsToInput,
  itemsWithoutTask,
  removeItem,
  taskTitle,
  totalMinutes,
  updateItem,
} from './studyPlanLogic';

/**
 * Prévia por dia (datas do servidor), editável: tópico, minutos e remover bloco; "Salvar
 * alterações" grava a lista. "Criar tarefas" pede confirmação e respeita o limite por vez; bloco
 * que já virou tarefa fica marcado (sem duplicar).
 */
export function StudyPlanPreview({
  plan,
  maxTasks,
  onDeleted,
}: {
  plan: StudyPlan;
  maxTasks: number;
  onDeleted: () => void;
}) {
  const { t, i18n } = useTranslation();
  const tz = useTimeZone();
  const [days, setDays] = useState<PlanDay[]>(plan.days);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const save = useUpdatePlanItems();
  const tasks = useCreatePlanTasks();
  const remove = useDeletePlan();

  // Plano novo (ou salvo no servidor): recomeça a cópia local.
  useEffect(() => {
    setDays(plan.days);
    setDirty(false);
    setSelected(new Set());
    setConfirming(false);
  }, [plan]);

  const labels: Record<PlanItemKind, string> = {
    STUDY: t('studyPlan.kind.STUDY'),
    REVIEW: t('studyPlan.kind.REVIEW'),
    FINAL_REVIEW: t('studyPlan.kind.FINAL_REVIEW'),
  };
  const open = itemsWithoutTask(days);
  const chosen = open.filter((i) => selected.has(i.id));
  const overLimit = chosen.length > maxTasks;
  const dateFmt = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

  function edit(next: PlanDay[]) {
    setDays(next);
    setDirty(true);
    setNotice(null);
  }

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirming(false);
  }

  function createTasks() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    tasks.mutate(
      {
        id: plan.id,
        items: chosen.map((i) => ({ itemId: i.id, title: taskTitle(labels, i) })),
        tz,
      },
      {
        onSuccess: (r) => {
          setNotice(t('studyPlan.preview.tasksCreated', { count: r.created }));
          setConfirming(false);
        },
      },
    );
  }

  return (
    <Card
      title={t('studyPlan.preview.title', { title: plan.title })}
      eyebrow={t(`studyPlan.version.${plan.version}`)}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">
          {t('studyPlan.preview.summary', {
            days: days.length,
            total: formatMinutes(totalMinutes(days)),
            exam: dateFmt.format(new Date(`${plan.examDate}T00:00:00Z`)),
          })}
        </p>
        <p className="text-xs text-warning">{t('studyPlan.preview.mayBeWrong')}</p>

        <ol
          className="m-0 flex list-none flex-col gap-4 p-0"
          aria-label={t('studyPlan.preview.days')}
        >
          {days.map((d) => (
            <li key={d.date} className="flex flex-col gap-2">
              <h3 className="flex items-baseline justify-between text-sm font-semibold">
                <span>{dateFmt.format(new Date(`${d.date}T00:00:00Z`))}</span>
                <span className="tabular text-xs text-text-muted">{formatMinutes(d.minutes)}</span>
              </h3>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {d.items.map((item) => (
                  <li
                    key={item.id}
                    className="card-inner flex flex-wrap items-center gap-2 px-3 py-2"
                    data-testid="plan-item"
                  >
                    {item.taskId ? (
                      <span className="flex h-11 w-11 items-center justify-center text-action">
                        <Icon name="check" size={18} />
                        <span className="sr-only">{t('studyPlan.preview.hasTask')}</span>
                      </span>
                    ) : (
                      <label className="flex h-11 w-11 items-center justify-center">
                        <input
                          type="checkbox"
                          checked={selected.has(item.id)}
                          onChange={() => toggle(item.id)}
                          aria-label={t('studyPlan.preview.select', { topic: item.topic })}
                          className="h-5 w-5 accent-[var(--action)]"
                        />
                      </label>
                    )}
                    <Chip tone={item.kind === 'STUDY' ? 'neutral' : 'space'}>
                      {labels[item.kind]}
                    </Chip>
                    {item.weak && <Chip tone="warning">{t('studyPlan.preview.weak')}</Chip>}
                    {item.startTime && (
                      <span className="tabular text-xs text-text-muted">
                        {item.startTime.slice(0, 5)}
                      </span>
                    )}
                    <input
                      value={item.topic}
                      maxLength={80}
                      onChange={(e) => edit(updateItem(days, item.id, { topic: e.target.value }))}
                      aria-label={t('studyPlan.preview.topic')}
                      className="input min-w-[8rem] flex-1"
                    />
                    <input
                      type="number"
                      min={5}
                      max={720}
                      step={5}
                      value={item.minutes}
                      onChange={(e) =>
                        edit(updateItem(days, item.id, { minutes: Number(e.target.value) || 5 }))
                      }
                      aria-label={t('studyPlan.preview.minutes', { topic: item.topic })}
                      className="input tabular w-24"
                    />
                    <Button
                      variant="ghost"
                      iconOnly
                      onClick={() => edit(removeItem(days, item.id))}
                      aria-label={t('studyPlan.preview.remove', { topic: item.topic })}
                    >
                      <Icon name="trash" size={16} />
                    </Button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        {save.error && <ErrorState message={errorMessage(t, save.error)} />}
        {tasks.error && <ErrorState message={errorMessage(t, tasks.error)} />}
        {remove.error && <ErrorState message={errorMessage(t, remove.error)} />}
        {notice && (
          <p role="status" className="text-sm text-text-secondary">
            {notice}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={!dirty || !editsAreValid(days) || save.isPending}
            onClick={() =>
              save.mutate(
                { id: plan.id, items: itemsToInput(days) },
                { onSuccess: () => setNotice(t('studyPlan.preview.saved')) },
              )
            }
          >
            {t('studyPlan.preview.save')}
          </Button>
          <Button
            variant={confirming ? 'primary' : 'secondary'}
            disabled={chosen.length === 0 || overLimit || dirty || tasks.isPending}
            onClick={createTasks}
          >
            {confirming
              ? t('studyPlan.preview.confirmTasks', { count: chosen.length })
              : t('studyPlan.preview.createTasks', { count: chosen.length })}
          </Button>
          {confirming && (
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </Button>
          )}
          <Button
            variant={confirmDelete ? 'danger' : 'ghost'}
            className="ml-auto"
            disabled={remove.isPending}
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              remove.mutate(plan.id, { onSuccess: onDeleted });
            }}
          >
            <Icon name="trash" size={16} />
            {confirmDelete ? t('common.confirmDelete') : t('studyPlan.preview.delete')}
          </Button>
        </div>
        <p className="text-xs text-text-muted">
          {overLimit
            ? t('studyPlan.preview.overLimit', { count: maxTasks })
            : dirty
              ? t('studyPlan.preview.saveFirst')
              : t('studyPlan.preview.tasksHint', { count: maxTasks })}
        </p>
      </div>
    </Card>
  );
}
