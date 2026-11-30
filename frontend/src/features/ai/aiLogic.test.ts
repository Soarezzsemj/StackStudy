import { describe, expect, it } from 'vitest';
import { formatRenewal, usageLevel, usagePercent } from './aiLogic';

describe('aiLogic', () => {
  it('percentual e faixa da cota', () => {
    expect(usagePercent({ used: 7, limit: 10 })).toBe(70);
    expect(usagePercent({ used: 12, limit: 10 })).toBe(100);
    expect(usagePercent({ used: 0, limit: 0 })).toBe(100);
    expect(usageLevel({ used: 7, limit: 10 })).toBe('ok');
    expect(usageLevel({ used: 8, limit: 10 })).toBe('low');
    expect(usageLevel({ used: 10, limit: 10 })).toBe('out');
  });

  it('data da renovação no fuso da cota (não no do navegador)', () => {
    // 1/2 03:00 UTC = 1/2 00:00 em São Paulo; em Los Angeles ainda é 31/1.
    const renews = '2026-02-01T03:00:00Z';
    expect(formatRenewal(renews, 'en', 'America/Sao_Paulo')).toBe('Feb 1');
    expect(formatRenewal(renews, 'en', 'America/Los_Angeles')).toBe('Jan 31');
    // Fuso inválido não quebra a tela.
    expect(formatRenewal(renews, 'en', 'Nowhere/Invalid')).toMatch(/Jan|Feb/);
  });
});
