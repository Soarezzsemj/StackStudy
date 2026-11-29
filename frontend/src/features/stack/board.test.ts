import { describe, expect, it } from 'vitest';
import type { InfiniteData } from '@tanstack/react-query';
import type { Page, Task } from '@/lib/api/stack';
import {
  dropBefore,
  dueKind,
  insertIntoPages,
  isSamePlace,
  keyboardTarget,
  movedTask,
  placeAfterMove,
  removeFromPages,
  visibleColumns,
  type BoardColumns,
} from './board';
import { stackPathFor } from './subjectFilter';

function task(id: string, partial: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    type: 'OTHER',
    priority: 'MEDIUM',
    status: 'TODO',
    dueAllDay: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

function pages(...lists: Task[][]): InfiniteData<Page<Task>> {
  const total = lists.reduce((n, l) => n + l.length, 0);
  return {
    pageParams: lists.map((_, i) => i),
    pages: lists.map((items, i) => ({
      items,
      page: i,
      size: 20,
      totalElements: total,
      totalPages: lists.length,
      hasNext: i < lists.length - 1,
    })),
  };
}

const columns: BoardColumns = { TODO: ['a', 'b', 'c'], DOING: ['d'], DONE: [] };
const order = ['TODO', 'DOING', 'DONE'] as const;

describe('board logic', () => {
  it('status filter picks the visible columns', () => {
    expect(visibleColumns('all')).toEqual(['TODO', 'DOING', 'DONE']);
    expect(visibleColumns('open')).toEqual(['TODO', 'DOING']);
    expect(visibleColumns('DONE')).toEqual(['DONE']);
  });

  it('due kind: overdue, today, tomorrow, later (local time)', () => {
    const now = new Date(2026, 10, 25, 10, 0);
    const at = (d: number, h: number) => new Date(2026, 10, d, h, 0).toISOString();
    expect(dueKind({ dueAt: at(25, 9), status: 'TODO' }, now)).toBe('overdue');
    // Feita nunca aparece como atrasada.
    expect(dueKind({ dueAt: at(25, 9), status: 'DONE' }, now)).toBe('today');
    expect(dueKind({ dueAt: at(25, 23), status: 'TODO' }, now)).toBe('today');
    expect(dueKind({ dueAt: at(26, 0), status: 'TODO' }, now)).toBe('tomorrow');
    expect(dueKind({ dueAt: at(26, 23), status: 'DOING' }, now)).toBe('tomorrow');
    expect(dueKind({ dueAt: at(27, 0), status: 'TODO' }, now)).toBe('later');
    expect(dueKind({ status: 'TODO' }, now)).toBeNull();
  });

  it('detects a drop in the same place', () => {
    expect(isSamePlace(columns, 'a', { status: 'TODO', beforeTaskId: 'b' })).toBe(true);
    expect(isSamePlace(columns, 'a', { status: 'TODO', beforeTaskId: 'a' })).toBe(true);
    expect(isSamePlace(columns, 'c', { status: 'TODO', beforeTaskId: null })).toBe(true);
    expect(isSamePlace(columns, 'a', { status: 'TODO', beforeTaskId: 'c' })).toBe(false);
    expect(isSamePlace(columns, 'a', { status: 'DOING', beforeTaskId: null })).toBe(false);
  });

  it('keyboard moves: reorder, top, columns', () => {
    expect(keyboardTarget(columns, order, 'b', 'up')).toEqual({
      status: 'TODO',
      beforeTaskId: 'a',
    });
    expect(keyboardTarget(columns, order, 'a', 'up')).toBeNull();
    expect(keyboardTarget(columns, order, 'a', 'down')).toEqual({
      status: 'TODO',
      beforeTaskId: 'c',
    });
    expect(keyboardTarget(columns, order, 'b', 'down')).toEqual({
      status: 'TODO',
      beforeTaskId: null,
    });
    expect(keyboardTarget(columns, order, 'c', 'down')).toBeNull();
    expect(keyboardTarget(columns, order, 'c', 'top')).toEqual({
      status: 'TODO',
      beforeTaskId: 'a',
    });
    // Trocar de coluna põe no topo da outra.
    expect(keyboardTarget(columns, order, 'b', 'right')).toEqual({
      status: 'DOING',
      beforeTaskId: 'd',
    });
    expect(keyboardTarget(columns, order, 'd', 'right')).toEqual({
      status: 'DONE',
      beforeTaskId: null,
    });
    expect(keyboardTarget(columns, order, 'a', 'left')).toBeNull();
    expect(keyboardTarget(columns, order, 'a', 'DONE')).toEqual({
      status: 'DONE',
      beforeTaskId: null,
    });
    expect(keyboardTarget(columns, order, 'a', 'TODO')).toBeNull();
    // Coluna escondida pelo filtro não entra.
    expect(keyboardTarget(columns, ['TODO', 'DOING'], 'd', 'right')).toBeNull();
  });

  it('position for the announcement', () => {
    expect(placeAfterMove(columns, 'd', { status: 'TODO', beforeTaskId: 'b' })).toEqual({
      position: 2,
      total: 4,
    });
    expect(placeAfterMove(columns, 'a', { status: 'TODO', beforeTaskId: null })).toEqual({
      position: 3,
      total: 3,
    });
  });

  it('optimistic cache: remove and insert keep counts', () => {
    const data = pages([task('a'), task('b')], [task('c')]);
    const without = removeFromPages(data, 'b');
    expect(without.pages.flatMap((p) => p.items.map((t) => t.id))).toEqual(['a', 'c']);
    expect(without.pages[0]!.totalElements).toBe(2);
    expect(removeFromPages(data, 'zzz')).toBe(data);

    const withBefore = insertIntoPages(without, task('x'), 'c');
    expect(withBefore.pages.flatMap((p) => p.items.map((t) => t.id))).toEqual(['a', 'x', 'c']);
    expect(withBefore.pages[0]!.totalElements).toBe(3);
    const atEnd = insertIntoPages(without, task('y'), null);
    expect(atEnd.pages.flatMap((p) => p.items.map((t) => t.id))).toEqual(['a', 'c', 'y']);
  });

  it('moved task keeps completedAt coherent', () => {
    const now = new Date('2026-11-25T10:00:00Z');
    expect(movedTask(task('a'), 'DONE', now).completedAt).toBe('2026-11-25T10:00:00.000Z');
    const done = task('b', { status: 'DONE', completedAt: '2026-11-01T00:00:00Z' });
    expect(movedTask(done, 'DONE', now).completedAt).toBe('2026-11-01T00:00:00Z');
    expect(movedTask(done, 'DOING', now).completedAt).toBeUndefined();
  });

  it('drop position by pointer height', () => {
    const cards: [string, number, number][] = [
      ['a', 0, 100],
      ['b', 110, 100],
    ];
    expect(dropBefore(cards, 10)).toBe('a');
    expect(dropBefore(cards, 60)).toBe('b');
    expect(dropBefore(cards, 200)).toBeNull();
    expect(dropBefore([], 10)).toBeNull();
  });

  it('stack path with the subject filter', () => {
    expect(stackPathFor('sub1')).toBe('/stack?materia=sub1');
    expect(stackPathFor('all', '?materia=sub1')).toBe('/stack');
    expect(stackPathFor('sub2', '?x=1&materia=sub1')).toBe('/stack?x=1&materia=sub2');
  });
});
