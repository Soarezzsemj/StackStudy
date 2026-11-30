import { describe, expect, it } from 'vitest';
import type { PlanDay, StudyPlanConfig } from '@/lib/api/studyPlan';
import {
  EMPTY_FORM,
  addTopic,
  daysBetween,
  formatMinutes,
  itemsToInput,
  itemsWithoutTask,
  removeItem,
  taskTitle,
  toCreateInput,
  toggleTopic,
  updateItem,
  validatePlanForm,
} from './studyPlanLogic';

const config: StudyPlanConfig = {
  simpleAllowed: true,
  fullAllowed: false,
  simpleCost: 2,
  fullCost: 3,
  maxDays: 120,
  maxTopics: 3,
  maxTasksPerRequest: 30,
  maxItems: 400,
};

const days: PlanDay[] = [
  {
    date: '2026-12-01',
    minutes: 90,
    items: [
      { id: 'i1', kind: 'STUDY', topic: 'Funções', minutes: 60, weak: false },
      {
        id: 'i2',
        kind: 'REVIEW',
        topic: 'Limites',
        minutes: 30,
        startTime: '19:00:00',
        weak: true,
        taskId: 't1',
      },
    ],
  },
  {
    date: '2026-12-02',
    minutes: 60,
    items: [{ id: 'i3', kind: 'FINAL_REVIEW', topic: 'Funções', minutes: 60, weak: false }],
  },
];

describe('studyPlanLogic', () => {
  it('valida o formulário antes de gastar a cota', () => {
    const errors = validatePlanForm(
      { ...EMPTY_FORM, hoursPerDay: '20', weekdays: [] },
      '2026-11-30',
      config,
    );
    expect(errors).toEqual({
      subjectId: 'subject',
      examDate: 'examDate',
      hoursPerDay: 'hours',
      weekdays: 'weekdays',
      topics: 'topics',
    });
    const ok = { ...EMPTY_FORM, subjectId: 's1', examDate: '2026-12-10', topics: ['A'] };
    expect(validatePlanForm(ok, '2026-11-30', config)).toEqual({});
    expect(validatePlanForm({ ...ok, examDate: '2026-11-30' }, '2026-11-30', config).examDate).toBe(
      'examPast',
    );
    expect(validatePlanForm({ ...ok, examDate: '2027-12-30' }, '2026-11-30', config).examDate).toBe(
      'examFar',
    );
    // Completa sem o plano Pro (nem convite) é recusada aqui também.
    expect(validatePlanForm({ ...ok, version: 'FULL' }, '2026-11-30', config).version).toBe(
      'version',
    );
    expect(daysBetween('2026-11-30', '2026-12-10')).toBe(10);
  });

  it('monta o pedido: horários e início dos blocos só na completa', () => {
    const form = {
      ...EMPTY_FORM,
      subjectId: 's1',
      examDate: '2026-12-10',
      hoursPerDay: '1,5',
      weekdays: [5, 1],
      topics: ['A'],
      useSchedule: true,
    };
    expect(toCreateInput(form)).toEqual({
      subjectId: 's1',
      examDate: '2026-12-10',
      hoursPerDay: 1.5,
      weekdays: [1, 5],
      topics: ['A'],
      version: 'SIMPLE',
      useSchedule: false,
      useSemester: false,
    });
    expect(toCreateInput({ ...form, version: 'FULL' })).toMatchObject({
      useSchedule: true,
      dayStart: '19:00',
    });
  });

  it('tópicos sem repetir e até o máximo', () => {
    expect(addTopic(['Funções'], '  funções ', 3)).toEqual(['Funções']);
    expect(addTopic(['A', 'B', 'C'], 'D', 3)).toEqual(['A', 'B', 'C']);
    expect(toggleTopic(['A', 'B'], 'a', 3)).toEqual(['B']);
    expect(toggleTopic(['B'], 'A', 3)).toEqual(['B', 'A']);
  });

  it('edita a cópia local e prepara o PUT e as tarefas', () => {
    const edited = updateItem(days, 'i1', { minutes: 2000, topic: 'Funções afins' });
    expect(edited[0]!.items[0]).toMatchObject({ minutes: 720, topic: 'Funções afins' });
    expect(edited[0]!.minutes).toBe(750);
    const removed = removeItem(days, 'i3');
    expect(removed).toHaveLength(1);
    expect(itemsToInput(days)[1]).toEqual({
      id: 'i2',
      day: '2026-12-01',
      kind: 'REVIEW',
      topic: 'Limites',
      minutes: 30,
      startTime: '19:00',
    });
    expect(itemsWithoutTask(days).map((i) => i.id)).toEqual(['i1', 'i3']);
    expect(
      taskTitle(
        { STUDY: 'Estudar', REVIEW: 'Revisar', FINAL_REVIEW: 'Revisão final' },
        days[0]!.items[0]!,
      ),
    ).toBe('Estudar: Funções');
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
  });
});
