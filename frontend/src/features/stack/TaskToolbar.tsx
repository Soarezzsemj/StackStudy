import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Icon, SelectField } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { TASK_STATUSES, TASK_TYPES, type Subject, type TaskStatus } from '@/lib/api/stack';
import { useStackStore } from '@/stores/stackStore';
import { toDue } from './due';
import type { StatusFilter, TaskFilters } from './filters';
import { useSaveTask } from './queries';
import type { StackView } from './viewMode';

/** Alternância Quadro | Lista (botões com aria-pressed, como as outras abas do app). */
export function ViewToggle({
  view,
  onChange,
}: {
  view: StackView;
  onChange: (view: StackView) => void;
}) {
  const { t } = useTranslation();
  const options: { value: StackView; icon: 'stack' | 'list' }[] = [
    { value: 'board', icon: 'stack' },
    { value: 'list', icon: 'list' },
  ];
  return (
    <div role="group" aria-label={t('stack.view.label')} className="segmented self-start">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={view === o.value}
          onClick={() => onChange(o.value)}
          className="segmented-item inline-flex items-center gap-2"
        >
          <Icon name={o.icon} size={16} />
          {t(`stack.view.${o.value}`)}
        </button>
      ))}
    </div>
  );
}

/** Etiqueta "Filtrando: <matéria> ✕" do filtro por matéria (some no filtro geral). */
export function SubjectFilterTag({
  subject,
  subjectsById,
  onClear,
}: {
  subject: string;
  subjectsById: Map<string, Subject>;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  if (subject === 'all') return null;
  const found = subjectsById.get(subject);
  const name = subject === 'none' ? t('stack.subjects.none') : (found?.name ?? '…');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-action/40 bg-action/10 py-0 pl-4 pr-0 text-sm font-semibold text-action">
        {found && (
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: found.color }}
          />
        )}
        <span>{t('stack.subjectFilter.active', { name })}</span>
        <button
          type="button"
          onClick={onClear}
          aria-label={t('stack.subjectFilter.clear', { name })}
          title={t('stack.subjectFilter.clear', { name })}
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-action/15"
        >
          <Icon name="close" size={16} />
        </button>
      </span>
    </div>
  );
}

/** Busca e filtros de tipo e status (a matéria filtra pelo painel lateral e pelo cartão). */
export function TaskFilterBar({ view = 'list' }: { view?: StackView }) {
  const { t } = useTranslation();
  const filters = useStackStore((s) => s.filters);
  const setFilters = useStackStore((s) => s.setFilters);
  const boardStatus = useStackStore((s) => s.boardStatus);
  const setBoardStatus = useStackStore((s) => s.setBoardStatus);
  const searchId = useId();
  // No quadro, o status escolhe as colunas (padrão: todas); na lista, filtra as linhas.
  const status = view === 'board' ? boardStatus : filters.status;
  const setStatus = (value: StatusFilter) =>
    view === 'board' ? setBoardStatus(value) : setFilters({ status: value });

  return (
    <div role="search" aria-label={t('stack.filters.label')} className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          {t('stack.filters.search')}
        </label>
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          id={searchId}
          type="search"
          className="input pl-11"
          placeholder={t('stack.filters.searchPlaceholder')}
          value={filters.q}
          maxLength={100}
          onChange={(e) => setFilters({ q: e.target.value })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t('stack.filters.type')}
          value={filters.type}
          onChange={(e) => setFilters({ type: e.target.value as TaskFilters['type'] })}
        >
          <option value="all">{t('stack.filters.allTypes')}</option>
          {TASK_TYPES.map((v) => (
            <option key={v} value={v}>
              {t(`stack.tasks.type.${v}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t('stack.filters.status')}
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
        >
          {view === 'board' ? (
            <>
              <option value="all">{t('stack.filters.allColumns')}</option>
              <option value="open">{t('stack.filters.open')}</option>
            </>
          ) : (
            <>
              <option value="open">{t('stack.filters.open')}</option>
              <option value="all">{t('stack.filters.all')}</option>
            </>
          )}
          {TASK_STATUSES.map((v) => (
            <option key={v} value={v}>
              {t(`stack.tasks.status.${v}`)}
            </option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}

interface QuickAddProps {
  /** Coluna do quadro em que a tarefa nasce (sem ela: A fazer). */
  status?: TaskStatus;
  /** Rótulo do campo (no quadro, diz a coluna). */
  label?: string;
  /** Foca o campo ao aparecer ("+ tarefa" numa coluna). */
  focusOnMount?: boolean;
  /** Esc no formulário fecha a criação rápida da coluna. */
  onCancel?: () => void;
}

/** Criação rápida: título (+ data opcional) e Enter. Usa a matéria do filtro ativo. */
export function QuickAdd({ status, label, focusOnMount = false, onCancel }: QuickAddProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);
  const subjectFilter = useStackStore((s) => s.filters.subject);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const save = useSaveTask();
  const inputId = useId();
  const dateId = useId();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    const due = toDue(date, '');
    const subjectId = subjectFilter === 'all' || subjectFilter === 'none' ? null : subjectFilter;
    save.mutate(
      {
        input: {
          title: value,
          subjectId,
          dueAt: due.dueAt,
          dueAllDay: due.dueAllDay,
          ...(status ? { status } : {}),
        },
      },
      {
        onSuccess: () => {
          setTitle('');
          setDate('');
        },
      },
    );
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      onCancel();
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={onSubmit} className="card-inner flex flex-wrap items-center gap-2 p-2">
        <label htmlFor={inputId} className="sr-only">
          {label ?? t('stack.tasks.quickAdd')}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          className="input min-w-[12rem] flex-1 border-transparent bg-transparent"
          placeholder={t('stack.tasks.quickAddPlaceholder')}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          // Esc fecha a criação rápida da coluna (no quadro).
          onKeyDown={onKeyDown}
        />
        <label htmlFor={dateId} className="sr-only">
          {t('stack.tasks.quickAddDue')}
        </label>
        <input
          id={dateId}
          type="date"
          className="input w-auto"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Button type="submit" disabled={!title.trim() || save.isPending}>
          <Icon name="plus" size={18} />
          {t('stack.tasks.add')}
        </Button>
      </form>
      {save.error && <ErrorState message={errorMessage(t, save.error)} />}
    </div>
  );
}
