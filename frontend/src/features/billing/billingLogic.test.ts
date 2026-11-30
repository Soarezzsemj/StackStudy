import { describe, expect, it } from 'vitest';
import type { PlanCard } from '@/lib/api/billing';
import {
  bestSavings,
  featuresOf,
  formatBytes,
  formatMoney,
  isImmediate,
  usagePercent,
  yearlySavings,
} from './billingLogic';

const student: PlanCard = {
  plan: 'STUDENT',
  monthlyCents: 1990,
  yearlyCents: 16800,
  aiGenerations: 60,
  maxFileBytes: 20 * 1024 * 1024,
  maxPages: 100,
  storageBytes: 500 * 1024 * 1024,
  historyDays: 0,
  studyPlan: 'SIMPLE',
  aiModel: 'better',
  earlyAccess: false,
};

describe('billingLogic', () => {
  it('formata dinheiro e tamanho', () => {
    expect(formatMoney(1990, 'BRL', 'pt-BR').replace(/\s/g, ' ')).toBe('R$ 19,90');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5 GB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('economia do anual', () => {
    expect(yearlySavings(student)).toBe(29);
    expect(yearlySavings({ ...student, yearlyCents: 0 })).toBe(0);
    expect(bestSavings([student, { ...student, monthlyCents: 4990, yearlyCents: 42000 }])).toBe(29);
  });

  it('linhas do cartão vêm dos limites do servidor', () => {
    const keys = featuresOf(student).map((f) => f.key);
    expect(keys).toEqual([
      'ai',
      'files',
      'storage',
      'historyFull',
      'studyPlan.SIMPLE',
      'model.better',
    ]);
    expect(
      featuresOf({ ...student, earlyAccess: true, historyDays: 30 }).map((f) => f.key),
    ).toContain('earlyAccess');
  });

  it('upgrade na mesma periodicidade vale já; o resto na renovação', () => {
    expect(
      isImmediate({ plan: 'STUDENT', interval: 'MONTH' }, { plan: 'PRO', interval: 'MONTH' }),
    ).toBe(true);
    expect(
      isImmediate({ plan: 'PRO', interval: 'MONTH' }, { plan: 'STUDENT', interval: 'MONTH' }),
    ).toBe(false);
    expect(
      isImmediate({ plan: 'STUDENT', interval: 'MONTH' }, { plan: 'STUDENT', interval: 'YEAR' }),
    ).toBe(false);
  });

  it('percentual de uso limitado a 100', () => {
    expect(usagePercent(7, 10)).toBe(70);
    expect(usagePercent(20, 10)).toBe(100);
    expect(usagePercent(0, 0)).toBe(0);
  });
});
