import { describe, expect, it } from 'vitest';
import type { SlotView, Weekday } from '@/lib/api/schedule';
import {
  blockBox,
  draftConflicts,
  formatDuration,
  gridRange,
  groupSlots,
  layoutDay,
  timeError,
  visibleDays,
  weekDates,
  weeklySummary,
  zonedNow,
} from './scheduleLogic';

function slot(
  id: string,
  weekday: Weekday,
  startTime: string,
  endTime: string,
  room?: string,
): SlotView {
  return {
    id,
    subjectId: `sub-${id}`,
    subjectName: id,
    subjectColor: '#6aa7ff',
    weekday,
    startTime,
    endTime,
    room,
  };
}

describe('schedule logic', () => {
  it('positions a block inside the 07h–22h grid', () => {
    const range = gridRange([]);
    expect(range).toEqual([420, 1320]);
    // 08:00–10:00 em 15 h de grade: começa em 1/15 e ocupa 2/15.
    const box = blockBox({ startTime: '08:00', endTime: '10:00' }, range);
    expect(box.top).toBeCloseTo((60 / 900) * 100);
    expect(box.height).toBeCloseTo((120 / 900) * 100);
  });

  it('grows the grid to fit early or late classes', () => {
    expect(gridRange([{ startTime: '06:30', endTime: '08:00' }])).toEqual([360, 1320]);
    expect(gridRange([{ startTime: '21:00', endTime: '23:30' }])).toEqual([420, 1440]);
  });

  it('shows Sunday only when there is a class on Sunday', () => {
    expect(visibleDays([slot('a', 1, '08:00', '09:00')])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(visibleDays([slot('a', 7, '08:00', '09:00')])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('overlapping classes go side by side', () => {
    const laid = layoutDay([
      slot('a', 2, '08:00', '10:00'),
      slot('b', 2, '09:00', '11:00'),
      slot('c', 2, '10:00', '12:00'),
      slot('d', 2, '14:00', '15:00'),
    ]);
    const byId = Object.fromEntries(laid.map((l) => [l.slot.id, l]));
    expect(byId.a).toMatchObject({ lane: 0, lanes: 2 });
    expect(byId.b).toMatchObject({ lane: 1, lanes: 2 });
    // c começa quando a termina: reaproveita a primeira faixa.
    expect(byId.c).toMatchObject({ lane: 0, lanes: 2 });
    expect(byId.d).toMatchObject({ lane: 0, lanes: 1 });
  });

  it('draft conflicts on the chosen days, ignoring what is being replaced', () => {
    const saved = [slot('circ', 2, '08:00', '10:00'), slot('calc', 3, '08:00', '10:00')];
    const draft = { weekdays: [1, 2] as Weekday[], startTime: '09:00', endTime: '11:00' };
    expect(draftConflicts(draft, saved).map((s) => s.id)).toEqual(['circ']);
    expect(draftConflicts(draft, saved, (s) => s.id === 'circ')).toEqual([]);
    // Encostar não é conflito.
    expect(draftConflicts({ ...draft, startTime: '10:00', endTime: '11:00' }, saved)).toEqual([]);
  });

  it('time rules match the server', () => {
    expect(timeError('08:00', '10:00')).toBeNull();
    expect(timeError('10:00', '09:00')).toBe('order');
    expect(timeError('10:00', '10:00')).toBe('order');
    expect(timeError('05:30', '07:00')).toBe('window');
    expect(timeError('', '10:00')).toBe('required');
  });

  it('weekly summary and durations', () => {
    expect(weeklySummary({ weekdays: [1, 3], startTime: '08:00', endTime: '10:00' })).toEqual({
      count: 2,
      minutes: 240,
    });
    expect(formatDuration(240)).toBe('4h');
    expect(formatDuration(85)).toBe('1h25');
    expect(formatDuration(40)).toBe('40 min');
  });

  it('groups a subject slots by time and room for the form', () => {
    expect(
      groupSlots([
        slot('a', 3, '08:00', '10:00', 'B-204'),
        slot('b', 1, '08:00', '10:00', 'B-204'),
        slot('c', 5, '14:00', '16:00'),
      ]),
    ).toEqual([
      { weekdays: [1, 3], startTime: '08:00', endTime: '10:00', room: 'B-204' },
      { weekdays: [5], startTime: '14:00', endTime: '16:00', room: '' },
    ]);
  });

  it('now in the user zone, with the day turning at local midnight', () => {
    // 01:30 UTC de terça = 22:30 de segunda em São Paulo.
    const at = new Date('2026-03-10T01:30:00Z');
    expect(zonedNow('America/Sao_Paulo', at)).toEqual({
      weekday: 1,
      date: '2026-03-09',
      minutes: 22 * 60 + 30,
    });
    expect(zonedNow('UTC', at)).toMatchObject({ weekday: 2, date: '2026-03-10' });
  });

  it('dates of this week from today', () => {
    const dates = weekDates({ weekday: 3, date: '2026-11-25' });
    expect(dates[1]).toBe('2026-11-23');
    expect(dates[6]).toBe('2026-11-28');
    expect(dates[7]).toBe('2026-11-29');
  });
});
