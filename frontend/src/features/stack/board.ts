import type { InfiniteData } from '@tanstack/react-query';
import { TASK_STATUSES, type Page, type Task, type TaskStatus } from '@/lib/api/stack';
import type { StatusFilter } from './filters';

// Lógica pura do quadro (Fase 15): colunas, prazo legível, movimentos e o cache otimista.

/** Colunas do quadro, na ordem da tela (iguais aos status da tarefa). */
export const BOARD_COLUMNS: readonly TaskStatus[] = TASK_STATUSES;

/** Página das colunas abertas (máximo da API) e da coluna "Feita" (as 20 mais recentes). */
export const BOARD_PAGE_SIZE = 200;
export const DONE_PAGE_SIZE = 20;

export function boardPageSize(status: TaskStatus): number {
  return status === 'DONE' ? DONE_PAGE_SIZE : BOARD_PAGE_SIZE;
}

/** Quais colunas aparecem com o filtro de status do quadro. */
export function visibleColumns(filter: StatusFilter): TaskStatus[] {
  if (filter === 'all') return [...BOARD_COLUMNS];
  if (filter === 'open') return ['TODO', 'DOING'];
  return [filter];
}

export type DueKind = 'overdue' | 'today' | 'tomorrow' | 'later';

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Situação do prazo no fuso local. Feita nunca aparece como atrasada. */
export function dueKind(task: Pick<Task, 'dueAt' | 'status'>, now: Date): DueKind | null {
  if (!task.dueAt) return null;
  const due = new Date(task.dueAt);
  if (due < now && task.status !== 'DONE') return 'overdue';
  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const afterTomorrow = new Date(today);
  afterTomorrow.setDate(afterTomorrow.getDate() + 2);
  if (due >= today && due < tomorrow) return 'today';
  if (due >= tomorrow && due < afterTomorrow) return 'tomorrow';
  return 'later';
}

/** Ids das tarefas por coluna, na ordem da tela. */
export type BoardColumns = Partial<Record<TaskStatus, string[]>>;

export interface MoveTarget {
  status: TaskStatus;
  /** Tarefa que fica logo depois (null = fim da coluna). */
  beforeTaskId: string | null;
}

/** Soltar no mesmo lugar? (mesma coluna e mesma vizinha de baixo) */
export function isSamePlace(columns: BoardColumns, id: string, target: MoveTarget): boolean {
  const ids = columns[target.status] ?? [];
  const index = ids.indexOf(id);
  if (index < 0) return false;
  if (target.beforeTaskId === id) return true;
  const next = ids[index + 1] ?? null;
  return next === target.beforeTaskId;
}

export type KeyboardMove = 'up' | 'down' | 'top' | 'left' | 'right' | TaskStatus;

/**
 * Destino de um movimento por teclado ou pelo menu "Mover para". Trocar de coluna põe a tarefa
 * no topo da outra (o lugar que sempre aparece, até na "Feita" paginada). Null = não dá para mover.
 */
export function keyboardTarget(
  columns: BoardColumns,
  order: readonly TaskStatus[],
  id: string,
  move: KeyboardMove,
): MoveTarget | null {
  const from = order.find((s) => (columns[s] ?? []).includes(id));
  if (!from) return null;
  const ids = columns[from] ?? [];
  const index = ids.indexOf(id);

  if (move === 'up') {
    if (index <= 0) return null;
    return { status: from, beforeTaskId: ids[index - 1] ?? null };
  }
  if (move === 'top') {
    if (index <= 0) return null;
    return { status: from, beforeTaskId: ids[0] ?? null };
  }
  if (move === 'down') {
    if (index >= ids.length - 1) return null;
    // Depois da vizinha de baixo = antes da que vem depois dela.
    return { status: from, beforeTaskId: ids[index + 2] ?? null };
  }
  let to: TaskStatus | undefined;
  if (move === 'left' || move === 'right') {
    const at = order.indexOf(from) + (move === 'left' ? -1 : 1);
    to = order[at];
  } else {
    to = move;
  }
  if (!to || to === from) return null;
  return { status: to, beforeTaskId: (columns[to] ?? [])[0] ?? null };
}

/** Posição (1…n) e total da tarefa na coluna depois do movimento, para o anúncio. */
export function placeAfterMove(
  columns: BoardColumns,
  id: string,
  target: MoveTarget,
): { position: number; total: number } {
  const ids = (columns[target.status] ?? []).filter((x) => x !== id);
  const at = target.beforeTaskId ? ids.indexOf(target.beforeTaskId) : -1;
  return { position: at < 0 ? ids.length + 1 : at + 1, total: ids.length + 1 };
}

type Pages = InfiniteData<Page<Task>>;

/** Tira a tarefa de uma coluna em cache (e desconta do total). */
export function removeFromPages(data: Pages, id: string): Pages {
  if (!data.pages.some((p) => p.items.some((t) => t.id === id))) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      items: p.items.filter((t) => t.id !== id),
      totalElements: Math.max(0, p.totalElements - 1),
    })),
  };
}

/** Põe a tarefa numa coluna em cache, antes de `beforeTaskId` (ou no fim do que já carregou). */
export function insertIntoPages(data: Pages, task: Task, beforeTaskId: string | null): Pages {
  const pages = data.pages.map((p) => ({
    ...p,
    items: p.items.filter((t) => t.id !== task.id),
    totalElements: p.totalElements + 1,
  }));
  let placed = false;
  if (beforeTaskId) {
    for (const p of pages) {
      const at = p.items.findIndex((t) => t.id === beforeTaskId);
      if (at >= 0) {
        p.items.splice(at, 0, task);
        placed = true;
        break;
      }
    }
  }
  if (!placed) {
    const last = pages[pages.length - 1];
    if (last) last.items.push(task);
  }
  return { ...data, pages };
}

/** Como a tarefa fica no cache logo depois de mover (o servidor confirma em seguida). */
export function movedTask(task: Task, status: TaskStatus, now: Date): Task {
  if (status === 'DONE') {
    return { ...task, status, completedAt: task.completedAt ?? now.toISOString() };
  }
  return { ...task, status, completedAt: undefined };
}

/**
 * Onde soltar, pela altura do ponteiro: antes do primeiro cartão cujo meio fica abaixo dele.
 * `cards` = [id, topo, altura] na ordem da coluna, sem o cartão arrastado.
 */
export function dropBefore(cards: [string, number, number][], pointerY: number): string | null {
  for (const [id, top, height] of cards) {
    if (pointerY < top + height / 2) return id;
  }
  return null;
}
