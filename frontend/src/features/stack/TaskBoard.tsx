import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button, Chip, ErrorState, Icon, LoadingState } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { Subject, Task, TaskStatus } from '@/lib/api/stack';
import { cn } from '@/lib/cn';
import { placeMenu, type MenuPlacement } from '@/lib/popover';
import { useStackStore } from '@/stores/stackStore';
import {
  BOARD_COLUMNS,
  dropBefore,
  dueKind,
  isSamePlace,
  keyboardTarget,
  placeAfterMove,
  type BoardColumns,
  type KeyboardMove,
  type MoveTarget,
} from './board';
import { formatDue } from './due';
import { useBoardColumn, useMoveTask, type BoardFilters } from './queries';
import { QuickAdd } from './TaskToolbar';
import { useStackShortcuts } from './useStackShortcuts';

interface TaskBoardProps {
  filters: BoardFilters;
  /** Colunas visíveis (filtro de status do quadro), na ordem da tela. */
  columns: TaskStatus[];
  subjectsById: Map<string, Subject>;
  /** Clique no cartão: abre o detalhe e filtra pela matéria da tarefa. */
  onOpenTask: (task: Task) => void;
  /** Clique no nome da matéria no cartão: só filtra. */
  onFilterSubject: (subjectId: string) => void;
}

/** Botão do título do cartão (é ele que recebe o foco). */
function cardButton(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-board-task="${CSS.escape(id)}"]`);
}

/**
 * Quadro da The Stack (Fase 15): três colunas ligadas ao status. Arrastar e soltar entre colunas e
 * dentro delas; pelo teclado, setas escolhem o cartão, Shift + seta move e M abre "Mover para".
 * Cada movimento é anunciado (aria-live) e o foco fica no cartão movido.
 */
export function TaskBoard({
  filters,
  columns,
  subjectsById,
  onOpenTask,
  onFilterSubject,
}: TaskBoardProps) {
  const { t } = useTranslation();
  const hintId = useId();
  const boardRef = useRef<HTMLDivElement>(null);
  const todo = useBoardColumn('TODO', filters, columns.includes('TODO'));
  const doing = useBoardColumn('DOING', filters, columns.includes('DOING'));
  const done = useBoardColumn('DONE', filters, columns.includes('DONE'));
  const queries = { TODO: todo, DOING: doing, DONE: done };
  const moveTask = useMoveTask();
  const [announcement, setAnnouncement] = useState('');
  const [moveError, setMoveError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<MoveTarget | null>(null);
  // Cartão que deve receber o foco quando aparecer nesta coluna (movido ou devolvido). O cache
  // otimista chega um instante depois do clique, então espera o cartão estar no lugar certo.
  const focusAfter = useRef<{ id: string; status: TaskStatus } | null>(null);

  const itemsOf = (status: TaskStatus) => queries[status].data?.pages.flatMap((p) => p.items) ?? [];
  const todoItems = useMemo(() => todo.data?.pages.flatMap((p) => p.items) ?? [], [todo.data]);
  const doingItems = useMemo(() => doing.data?.pages.flatMap((p) => p.items) ?? [], [doing.data]);
  const doneItems = useMemo(() => done.data?.pages.flatMap((p) => p.items) ?? [], [done.data]);
  const tasksByColumn: Record<TaskStatus, Task[]> = {
    TODO: todoItems,
    DOING: doingItems,
    DONE: doneItems,
  };
  const ids: BoardColumns = {};
  for (const s of columns) ids[s] = tasksByColumn[s].map((x) => x.id);
  // Ordem visível para os atalhos globais (N, E, Espaço, setas sem cartão focado).
  const flat = useMemo(
    () =>
      columns.flatMap((s) => (s === 'TODO' ? todoItems : s === 'DOING' ? doingItems : doneItems)),
    [columns, todoItems, doingItems, doneItems],
  );
  useStackShortcuts(flat);

  useEffect(() => {
    const pending = focusAfter.current;
    if (!pending) return;
    if (!columns.includes(pending.status)) {
      // A coluna de destino está escondida pelo filtro: o foco fica no quadro.
      focusAfter.current = null;
      boardRef.current?.focus();
      return;
    }
    const el = cardButton(pending.id);
    const inPlace = el?.closest<HTMLElement>('[data-board-column]')?.dataset.boardColumn;
    if (el && inPlace === pending.status) {
      focusAfter.current = null;
      el.focus();
    }
  });

  function columnName(status: TaskStatus) {
    return t(`stack.tasks.status.${status}`);
  }

  function move(task: Task, target: MoveTarget) {
    if (isSamePlace(ids, task.id, target)) return;
    const place = placeAfterMove(ids, task.id, target);
    setMoveError(null);
    focusAfter.current = { id: task.id, status: target.status };
    setAnnouncement(
      t('stack.board.announce', {
        title: task.title,
        column: columnName(target.status),
        position: place.position,
        total: place.total,
      }),
    );
    moveTask.mutate(
      { task, target },
      {
        onError: (err) => {
          focusAfter.current = { id: task.id, status: task.status };
          setAnnouncement('');
          setMoveError(
            `${t('stack.board.moveError', { title: task.title })} ${errorMessage(t, err)}`,
          );
        },
      },
    );
  }

  function moveByKey(task: Task, how: KeyboardMove) {
    const target = keyboardTarget(ids, columns, task.id, how);
    if (target) move(task, target);
  }

  /** Setas sem Shift: cartão de cima/baixo na coluna, ou o da mesma altura na coluna ao lado. */
  function focusNeighbor(task: Task, key: string) {
    const from = columns.find((s) => (ids[s] ?? []).includes(task.id));
    if (!from) return;
    const list = ids[from] ?? [];
    const index = list.indexOf(task.id);
    let next: string | undefined;
    if (key === 'ArrowUp') next = list[index - 1];
    else if (key === 'ArrowDown') next = list[index + 1];
    else {
      const step = key === 'ArrowLeft' ? -1 : 1;
      for (let c = columns.indexOf(from) + step; c >= 0 && c < columns.length; c += step) {
        const other = ids[columns[c]!] ?? [];
        if (other.length > 0) {
          next = other[Math.min(index, other.length - 1)];
          break;
        }
      }
    }
    if (next) cardButton(next)?.focus();
  }

  function onDragOver(e: DragEvent<HTMLElement>, status: TaskStatus) {
    if (!dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const cards = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-board-card]'))
      .filter((el) => el.dataset.boardCard !== dragId)
      .map((el): [string, number, number] => {
        const rect = el.getBoundingClientRect();
        return [el.dataset.boardCard ?? '', rect.top, rect.height];
      });
    const beforeTaskId = dropBefore(cards, e.clientY);
    if (drop?.status !== status || drop.beforeTaskId !== beforeTaskId) {
      setDrop({ status, beforeTaskId });
    }
  }

  function onDrop(e: DragEvent<HTMLElement>, status: TaskStatus) {
    e.preventDefault();
    const id = dragId ?? e.dataTransfer.getData('text/plain');
    const task = BOARD_COLUMNS.flatMap(itemsOf).find((x) => x.id === id);
    const target = drop?.status === status ? drop : { status, beforeTaskId: null };
    setDragId(null);
    setDrop(null);
    if (task) move(task, target);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p id={hintId} className="sr-only">
        {t('stack.board.instructions')}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      {moveError && <ErrorState message={moveError} />}
      <div
        ref={boardRef}
        tabIndex={-1}
        role="region"
        aria-label={t('stack.board.title')}
        // O quadro rola por dentro (com encaixe por coluna); a página não. `relative` prende os
        // textos de leitor de tela das colunas escondidas dentro do recorte (Fase 26).
        data-board-scroller=""
        className="relative flex min-w-0 max-w-full snap-x snap-mandatory scroll-px-1 gap-4 overflow-x-auto overscroll-x-contain pb-2 lg:snap-none"
      >
        {columns.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            query={queries[status]}
            tasks={tasksByColumn[status]}
            columns={columns}
            ids={ids}
            hintId={hintId}
            subjectsById={subjectsById}
            dragId={dragId}
            drop={drop?.status === status ? drop : null}
            onOpenTask={onOpenTask}
            onFilterSubject={onFilterSubject}
            onMove={moveByKey}
            onFocusNeighbor={focusNeighbor}
            onDragStart={(id) => setDragId(id)}
            onDragEnd={() => {
              setDragId(null);
              setDrop(null);
            }}
            onDragOver={(e) => onDragOver(e, status)}
            onDrop={(e) => onDrop(e, status)}
          />
        ))}
      </div>
      <p className="text-xs text-text-muted">
        <span className="sr-only">{t('stack.shortcuts.label')}: </span>
        {t('stack.board.hint')}
      </p>
    </div>
  );
}

type ColumnQuery = ReturnType<typeof useBoardColumn>;

interface BoardColumnProps {
  status: TaskStatus;
  query: ColumnQuery;
  tasks: Task[];
  columns: TaskStatus[];
  ids: BoardColumns;
  hintId: string;
  subjectsById: Map<string, Subject>;
  dragId: string | null;
  drop: MoveTarget | null;
  onOpenTask: (task: Task) => void;
  onFilterSubject: (subjectId: string) => void;
  onMove: (task: Task, how: KeyboardMove) => void;
  onFocusNeighbor: (task: Task, key: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
}

function BoardColumn({
  status,
  query,
  tasks,
  columns,
  ids,
  hintId,
  subjectsById,
  dragId,
  drop,
  onOpenTask,
  onFilterSubject,
  onMove,
  onFocusNeighbor,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: BoardColumnProps) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const headingId = `board-column-${status}`;
  const name = t(`stack.tasks.status.${status}`);
  const count = query.data?.pages[0]?.totalElements ?? tasks.length;
  const dropAtEnd = drop !== null && drop.beforeTaskId === null;

  return (
    <section
      aria-labelledby={headingId}
      data-board-column={status}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        // Abaixo do lg sempre aparece um pedaço da coluna seguinte (pista de que o quadro rola).
        'relative flex w-[85%] shrink-0 snap-start flex-col gap-3 rounded-card border border-border bg-surface p-3 transition-colors sm:w-[44%] lg:w-auto lg:min-w-[13rem] lg:flex-1',
        drop && 'border-action/50',
      )}
    >
      <div className="flex items-center justify-between gap-2 pl-1">
        <h3
          id={headingId}
          className={cn(
            'label flex items-center gap-2',
            status === 'DONE' ? 'text-text-muted' : 'text-text-secondary',
          )}
        >
          {name}
          <span aria-hidden="true" className="tabular rounded-pill bg-surface-raised px-2 py-0.5">
            {count}
          </span>
          <span className="sr-only">{t('stack.board.count', { count })}</span>
        </h3>
        <Button
          ref={addButton}
          variant="ghost"
          aria-expanded={adding}
          aria-label={t('stack.board.addTo', { column: name })}
          onClick={() => setAdding((v) => !v)}
          className="px-3"
        >
          <Icon name="plus" size={18} />
          <span aria-hidden="true">{t('stack.board.addShort')}</span>
        </Button>
      </div>

      {adding && (
        <QuickAdd
          status={status}
          label={t('stack.board.quickAddIn', { column: name })}
          focusOnMount
          onCancel={() => {
            setAdding(false);
            addButton.current?.focus();
          }}
        />
      )}

      {query.isPending ? (
        <LoadingState />
      ) : query.isError && tasks.length === 0 ? (
        <ErrorState message={t('stack.board.loadError')} onRetry={() => void query.refetch()} />
      ) : (
        <ul
          className={cn(
            'm-0 flex min-h-24 list-none flex-col gap-2 rounded-inner p-0',
            dropAtEnd && 'pb-2 shadow-[inset_0_-3px_0_0_var(--action)]',
          )}
        >
          {tasks.length === 0 && (
            <li className="rounded-inner border border-dashed border-border px-4 py-6 text-center text-sm text-text-muted">
              {t(`stack.board.empty.${status}`)}
            </li>
          )}
          {tasks.map((task) => (
            <BoardCard
              key={task.id}
              task={task}
              status={status}
              columns={columns}
              ids={ids}
              hintId={hintId}
              subject={task.subjectId ? subjectsById.get(task.subjectId) : undefined}
              dragging={dragId === task.id}
              dropBefore={drop?.beforeTaskId === task.id}
              onOpen={onOpenTask}
              onFilterSubject={onFilterSubject}
              onMove={onMove}
              onFocusNeighbor={onFocusNeighbor}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ))}
        </ul>
      )}

      {query.hasNextPage && (
        <Button
          variant="secondary"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('stack.board.showMore')}
        </Button>
      )}
    </section>
  );
}

interface BoardCardProps {
  task: Task;
  status: TaskStatus;
  columns: TaskStatus[];
  ids: BoardColumns;
  hintId: string;
  subject: Subject | undefined;
  dragging: boolean;
  dropBefore: boolean;
  onOpen: (task: Task) => void;
  onFilterSubject: (subjectId: string) => void;
  onMove: (task: Task, how: KeyboardMove) => void;
  onFocusNeighbor: (task: Task, key: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
}

const ARROW_MOVES: Record<string, KeyboardMove> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

function BoardCard({
  task,
  status,
  columns,
  ids,
  hintId,
  subject,
  dragging,
  dropBefore,
  onOpen,
  onFilterSubject,
  onMove,
  onFocusNeighbor,
  onDragStart,
  onDragEnd,
}: BoardCardProps) {
  const { t, i18n } = useTranslation();
  const selected = useStackStore((s) => s.selectedTaskId === task.id);
  const select = useStackStore((s) => s.select);
  const [menuOpen, setMenuOpen] = useState(false);
  const done = status === 'DONE';
  const due = dueKind(task, new Date());

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = ARROW_MOVES[e.key];
    if (arrow) {
      e.preventDefault();
      if (e.shiftKey) onMove(task, arrow);
      else onFocusNeighbor(task, e.key);
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      setMenuOpen(true);
    }
  }

  return (
    <li
      data-board-card={task.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
        onDragStart(task.id);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'card-inner relative flex cursor-grab flex-col gap-2 p-2 transition-[opacity,border-color] active:cursor-grabbing',
        selected && 'border-action/60',
        dragging && 'opacity-50',
        dropBefore && 'shadow-[0_-3px_0_0_var(--action)]',
      )}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          data-task-row=""
          data-task-id={task.id}
          data-board-task={task.id}
          aria-describedby={hintId}
          aria-current={selected ? 'true' : undefined}
          onFocus={() => select(task.id)}
          onClick={() => onOpen(task)}
          onKeyDown={onKeyDown}
          className="min-h-11 min-w-0 flex-1 rounded-small px-2 py-1.5 text-left"
        >
          <span
            className={cn(
              'block break-words font-semibold',
              done ? 'text-text-muted line-through' : 'text-text',
            )}
          >
            {task.title}
          </span>
        </button>
        <MoveMenu
          task={task}
          status={status}
          columns={columns}
          ids={ids}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onMove={onMove}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-1 text-sm text-text-secondary">
        {subject && (
          <button
            type="button"
            onClick={() => onFilterSubject(subject.id)}
            aria-label={t('stack.board.filterBySubject', { name: subject.name })}
            title={t('stack.board.filterBySubject', { name: subject.name })}
            className="-ml-2 inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-pill px-2 hover:bg-surface-raised"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: subject.color }}
            />
            <span className="truncate">{subject.name}</span>
          </button>
        )}
        <span>{t(`stack.tasks.type.${task.type}`)}</span>
        {task.priority !== 'MEDIUM' && (
          <Chip
            tone={task.priority === 'HIGH' ? 'danger' : 'neutral'}
            title={t('stack.tasks.priorityLabel', {
              value: t(`stack.tasks.priority.${task.priority}`),
            })}
          >
            {t(`stack.tasks.priority.${task.priority}`)}
          </Chip>
        )}
        {task.dueAt && due && (
          <DueText dueAt={task.dueAt} allDay={task.dueAllDay} kind={due} locale={i18n.language} />
        )}
      </div>
    </li>
  );
}

function DueText({
  dueAt,
  allDay,
  kind,
  locale,
}: {
  dueAt: string;
  allDay: boolean;
  kind: NonNullable<ReturnType<typeof dueKind>>;
  locale: string;
}) {
  const { t } = useTranslation();
  const time = allDay
    ? ''
    : new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
        new Date(dueAt),
      );
  let text: string;
  if (kind === 'overdue') {
    text = t('stack.board.due.overdue', { date: formatDue(dueAt, allDay, locale) });
  } else if (kind === 'today' || kind === 'tomorrow') {
    text = time ? t(`stack.board.due.${kind}At`, { time }) : t(`stack.board.due.${kind}`);
  } else {
    text = formatDue(dueAt, allDay, locale);
  }
  return (
    <span
      className={cn(
        'tabular',
        kind === 'overdue' && 'font-semibold text-danger',
        kind === 'today' && 'font-semibold text-warning',
      )}
    >
      {kind === 'overdue' && <Icon name="alert" size={14} className="mr-1 inline align-[-2px]" />}
      {text}
    </span>
  );
}

interface MoveMenuProps {
  task: Task;
  status: TaskStatus;
  columns: TaskStatus[];
  ids: BoardColumns;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMove: (task: Task, how: KeyboardMove) => void;
}

/**
 * Menu "Mover para" (alternativa ao arrastar no teclado, no leitor de tela e no celular). Vai num
 * portal com posição fixa (Fase 26): a coluna rola e cortaria o menu; perto do fim da tela ele abre
 * para cima. Rolar ou redimensionar reposiciona.
 */
function MoveMenu({ task, status, columns, ids, open, onOpenChange, onMove }: MoveMenuProps) {
  const { t } = useTranslation();
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const [position, setPosition] = useState<MenuPlacement | null>(null);

  const options: { key: KeyboardMove; label: string }[] = [
    ...columns
      .filter((c) => c !== status)
      .map((c) => ({
        key: c as KeyboardMove,
        label: t('stack.board.moveToColumn', { column: t(`stack.tasks.status.${c}`) }),
      })),
    { key: 'top' as const, label: t('stack.board.moveTop') },
    { key: 'up' as const, label: t('stack.board.moveUp') },
    { key: 'down' as const, label: t('stack.board.moveDown') },
  ].filter((o) => keyboardTarget(ids, columns, task.id, o.key) !== null);

  // Mede antes de pintar: o menu aparece já no lugar certo (sem piscar embaixo e pular para cima).
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    function place() {
      const anchor = button.current?.getBoundingClientRect();
      const list = menu.current;
      if (!anchor || !list) return;
      setPosition(
        placeMenu(
          anchor,
          { width: list.offsetWidth, height: list.scrollHeight },
          { width: window.innerWidth, height: window.innerHeight },
        ),
      );
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  // Foco no primeiro item só depois de posicionado (escondido, o foco não entra).
  const placed = position !== null;
  useEffect(() => {
    if (!open || !placed || menu.current?.contains(document.activeElement)) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open, placed]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) {
        onOpenChange(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onOpenChange]);

  function close() {
    onOpenChange(false);
    button.current?.focus();
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      // O menu fica no fim do <body>: o Tab sairia da página. Fecha e volta ao botão do cartão,
      // de onde o próximo Tab segue a ordem normal.
      e.preventDefault();
      close();
    }
  }

  return (
    <div className="shrink-0">
      <Button
        ref={button}
        variant="ghost"
        iconOnly
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('stack.board.move', { title: task.title })}
        title={t('stack.board.moveTo')}
        onClick={() => onOpenChange(!open)}
      >
        <Icon name="menu" size={18} />
      </Button>
      {open &&
        createPortal(
          <ul
            ref={menu}
            id={menuId}
            role="menu"
            aria-label={t('stack.board.moveTo')}
            data-placement={position?.placement ?? 'bottom'}
            onKeyDown={onMenuKeyDown}
            style={{
              top: position?.top,
              bottom: position?.bottom,
              left: position?.left,
              maxHeight: position?.maxHeight,
              visibility: position ? undefined : 'hidden',
            }}
            className="card fixed z-50 m-0 flex w-56 list-none flex-col gap-1 overflow-y-auto p-1 shadow-dialog"
          >
            {options.map((o) => (
              <li key={o.key} role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    onOpenChange(false);
                    onMove(task, o.key);
                  }}
                  className="flex min-h-11 w-full items-center rounded-small px-3 text-left text-sm text-text hover:bg-surface-raised focus-visible:bg-surface-raised"
                >
                  {o.label}
                </button>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
