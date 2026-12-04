import { useMemo, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Icon, LoadingState, PageTitle } from '@/components/ui';
import { SUBJECT_COLORS, type Semester, type Subject, type Task } from '@/lib/api/stack';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useStackStore } from '@/stores/stackStore';
import { visibleColumns } from './board';
import { hasActiveFilters } from './filters';
import { groupTasksByDue } from './grouping';
import { findCachedTask, useCurrentSubjects, useTasks, type BoardFilters } from './queries';
import { SemesterFormDialog, SemestersDialog } from './SemesterDialogs';
import { SubjectDialog } from './SubjectDialog';
import { SubjectPanel } from './SubjectPanel';
import { TaskDialog } from './TaskDialog';
import { TaskBoard } from './TaskBoard';
import { TaskList } from './TaskList';
import { QuickAdd, SubjectFilterTag, TaskFilterBar, ViewToggle } from './TaskToolbar';
import { useSetSubjectFilter, useSubjectFilterSync } from './subjectFilter';
import { useStackShortcuts } from './useStackShortcuts';
import { useStackView, type StackView } from './viewMode';

/**
 * The Stack: semestre atual, matérias e tarefas em quadro (padrão, Fase 15) ou em lista por
 * prazo. O filtro por matéria vem da URL (`?materia=`) e vale nas duas visões.
 */
export function StackPage() {
  const { t } = useTranslation();
  const [view, setView] = useStackView();
  const subject = useSubjectFilterSync();
  const setSubject = useSetSubjectFilter();
  const storeFilters = useStackStore((s) => s.filters);
  const boardStatus = useStackStore((s) => s.boardStatus);
  const resetFilters = useStackStore((s) => s.resetFilters);
  const openDialog = useStackStore((s) => s.openDialog);
  const { semesters, subjects, current, list: currentSubjects } = useCurrentSubjects();
  // A matéria vem da URL (o store guarda só a cópia da sessão).
  const filters = useMemo(() => ({ ...storeFilters, subject }), [storeFilters, subject]);

  // A busca só vai para a API depois de uma pausa na digitação.
  const q = useDebouncedValue(filters.q, 250);
  const queryFilters = useMemo(() => ({ ...filters, q }), [filters, q]);
  const boardFilters = useMemo<BoardFilters>(
    () => ({ subject, type: filters.type, q }),
    [subject, filters.type, q],
  );
  const tasksQuery = useTasks(queryFilters, view === 'list');

  const tasks = useMemo(
    () => tasksQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [tasksQuery.data],
  );
  const groups = useMemo(() => groupTasksByDue(tasks, new Date()), [tasks]);
  const visible = useMemo(() => groups.flatMap((g) => g.tasks), [groups]);
  const subjectsById = useMemo(
    () => new Map((subjects.data ?? []).map((s) => [s.id, s] as const)),
    [subjects.data],
  );
  useStackShortcuts(visible, view === 'list');

  /** Clique no cartão: abre o detalhe e, ao mesmo tempo, filtra pela matéria da tarefa. */
  function openTask(task: Task) {
    openDialog({ kind: 'task', taskId: task.id, task });
    if (task.subjectId && task.subjectId !== subject) setSubject(task.subjectId);
  }

  function clearFilters() {
    resetFilters();
    setSubject('all');
  }
  const filtersActive = hasActiveFilters(filters) || (view === 'board' && boardStatus !== 'all');

  const semesterList = semesters.data ?? [];
  const noSemester = semesters.isSuccess && semesterList.length === 0;
  // Rótulo do topo (mockup): "2026.2 · 5 matérias · 22 tarefas abertas", com os dados reais.
  const openTasks = currentSubjects.reduce((sum, s) => sum + s.pendingTasks, 0);
  const eyebrow = current
    ? [
        current.name,
        t('stack.eyebrowSubjects', { count: currentSubjects.length }),
        t('stack.eyebrowTasks', { count: openTasks }),
      ].join(' · ')
    : t('pages.stack.eyebrow');

  return (
    <>
      <PageTitle
        title={t('pages.stack.title')}
        eyebrow={eyebrow}
        actions={
          <>
            <Button variant="secondary" onClick={() => openDialog({ kind: 'semesters' })}>
              {t('stack.semester.manage')}
            </Button>
            <Button onClick={() => openDialog({ kind: 'task' })} aria-keyshortcuts="N">
              <Icon name="plus" size={18} />
              {t('stack.tasks.new')}
            </Button>
          </>
        }
      />

      {semesters.isError && (
        <ErrorState
          className="mb-6"
          message={t('errors.generic')}
          onRetry={() => void semesters.refetch()}
        />
      )}
      {noSemester && (
        <EmptyState
          className="mb-6"
          title={t('stack.semester.emptyTitle')}
          body={t('stack.semester.emptyBody')}
          action={
            <Button onClick={() => openDialog({ kind: 'semesterForm' })}>
              <Icon name="plus" size={18} />
              {t('stack.semester.new')}
            </Button>
          }
        />
      )}

      <StackLayout
        view={view}
        panel={
          <SubjectPanel
            semesters={semesterList}
            current={current}
            subjects={currentSubjects}
            loading={semesters.isPending || subjects.isPending}
            error={subjects.error}
            onRetry={() => void subjects.refetch()}
          />
        }
      >
        <h2 id="stack-tasks-title" className="sr-only">
          {t('stack.tasks.list')}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <ViewToggle view={view} onChange={setView} />
          <SubjectFilterTag
            subject={subject}
            subjectsById={subjectsById}
            onClear={() => setSubject('all')}
          />
        </div>
        <TaskFilterBar view={view} />

        {view === 'board' ? (
          <>
            {filtersActive && (
              <Button variant="ghost" className="self-start" onClick={clearFilters}>
                {t('stack.tasks.clearFilters')}
              </Button>
            )}
            <TaskBoard
              filters={boardFilters}
              columns={visibleColumns(boardStatus)}
              subjectsById={subjectsById}
              onOpenTask={openTask}
              onFilterSubject={setSubject}
            />
          </>
        ) : (
          <>
            <QuickAdd />

            {tasksQuery.isPending ? (
              <LoadingState />
            ) : tasksQuery.isError ? (
              <ErrorState
                message={t('stack.tasks.loadError')}
                onRetry={() => void tasksQuery.refetch()}
              />
            ) : tasks.length === 0 ? (
              filtersActive ? (
                <EmptyState
                  title={t('stack.tasks.emptyFiltered')}
                  action={
                    <Button variant="secondary" onClick={clearFilters}>
                      {t('stack.tasks.clearFilters')}
                    </Button>
                  }
                />
              ) : (
                <EmptyState title={t('stack.tasks.emptyTitle')} body={t('stack.tasks.emptyBody')} />
              )
            ) : (
              <>
                <TaskList groups={groups} subjectsById={subjectsById} />
                {tasksQuery.hasNextPage && (
                  <Button
                    variant="secondary"
                    className="self-center"
                    disabled={tasksQuery.isFetchingNextPage}
                    onClick={() => void tasksQuery.fetchNextPage()}
                  >
                    {t('stack.tasks.loadMore')}
                  </Button>
                )}
              </>
            )}

            <p className="text-xs text-text-muted">
              <span className="sr-only">{t('stack.shortcuts.label')}: </span>
              {t('stack.shortcuts.hint')}
            </p>
          </>
        )}
      </StackLayout>

      <StackDialogs
        tasks={tasks}
        semesters={semesterList}
        current={current}
        allSubjects={subjects.data ?? []}
        currentSubjects={currentSubjects}
      />
    </>
  );
}

/**
 * Lista: matérias à esquerda (como antes). Quadro: as colunas precisam de largura, então o painel
 * de matérias vai para baixo e só volta para a esquerda em telas bem largas (no DOM, as tarefas
 * vêm primeiro, na mesma ordem da leitura em telas menores).
 */
function StackLayout({
  view,
  panel,
  children,
}: {
  view: StackView;
  panel: ReactNode;
  children: ReactNode;
}) {
  const tasks = (
    <section
      aria-labelledby="stack-tasks-title"
      className={cn(
        'flex min-w-0 flex-col gap-5',
        view === 'board' && '2xl:col-start-2 2xl:row-start-1',
      )}
    >
      {children}
    </section>
  );
  if (view === 'list') {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[272px_minmax(0,1fr)]">
        {panel}
        {tasks}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 2xl:grid-cols-[272px_minmax(0,1fr)]">
      {tasks}
      <div className="min-w-0 2xl:col-start-1 2xl:row-start-1">{panel}</div>
    </div>
  );
}

interface StackDialogsProps {
  tasks: Task[];
  semesters: Semester[];
  current: Semester | undefined;
  allSubjects: Subject[];
  currentSubjects: Subject[];
}

/** Abre o diálogo pedido no store (pela tela, pelos atalhos ou pela paleta Ctrl K). */
function StackDialogs({
  tasks,
  semesters,
  current,
  allSubjects,
  currentSubjects,
}: StackDialogsProps) {
  const dialog = useStackStore((s) => s.dialog);
  const close = useStackStore((s) => s.closeDialog);
  const subjectFilter = useStackStore((s) => s.filters.subject);
  const qc = useQueryClient();
  if (!dialog) return null;

  switch (dialog.kind) {
    case 'task': {
      // Lista, quadro ou a cópia guardada no clique (o filtro pode estar recarregando).
      const task = dialog.taskId
        ? (tasks.find((x) => x.id === dialog.taskId) ??
          findCachedTask(qc, dialog.taskId) ??
          dialog.task)
        : undefined;
      if (dialog.taskId && !task) return null;
      // Matérias do semestre atual + a da tarefa, se for de outro semestre.
      const own = task?.subjectId ? allSubjects.find((s) => s.id === task.subjectId) : undefined;
      const options =
        own && !currentSubjects.some((s) => s.id === own.id)
          ? [...currentSubjects, own]
          : currentSubjects;
      const defaultSubjectId =
        subjectFilter !== 'all' && subjectFilter !== 'none' ? subjectFilter : undefined;
      return (
        <TaskDialog
          key={dialog.taskId ?? 'new'}
          task={task}
          subjects={options}
          defaultSubjectId={defaultSubjectId}
          defaultTitle={dialog.title}
          defaultStatus={dialog.status}
          onClose={close}
        />
      );
    }
    case 'subject': {
      const subject = dialog.subjectId
        ? allSubjects.find((s) => s.id === dialog.subjectId)
        : undefined;
      if (dialog.subjectId && !subject) return null;
      const options = semesters.filter((s) => !s.archived || s.id === subject?.semesterId);
      return (
        <SubjectDialog
          key={dialog.subjectId ?? 'new'}
          subject={subject}
          semesters={options}
          defaultSemesterId={current?.id}
          defaultColor={SUBJECT_COLORS[currentSubjects.length % SUBJECT_COLORS.length]!}
          onClose={close}
        />
      );
    }
    case 'semesters':
      return <SemestersDialog semesters={semesters} onClose={close} />;
    case 'semesterForm': {
      const semester = dialog.semesterId
        ? semesters.find((s) => s.id === dialog.semesterId)
        : undefined;
      return (
        <SemesterFormDialog key={dialog.semesterId ?? 'new'} semester={semester} onClose={close} />
      );
    }
  }
}
