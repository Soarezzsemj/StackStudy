import { describe, expect, it } from 'vitest';
import type { AppNotification } from '@/lib/api/notifications';
import type { LocalNotice } from './localNotices';
import { badgeLabel, buildFeed, groupPhaseNotices, relativeTime, safeLink } from './noticeLogic';

const server = (id: string, createdAt: string, readAt?: string): AppNotification => ({
  id,
  type: 'QUIZ_READY',
  titleKey: 'notifications.quizReady.title',
  bodyKey: 'notifications.quizReady.body',
  params: { name: 'Prova', count: 3 },
  link: `/quizzes/${id}`,
  createdAt,
  readAt,
});

const phase = (id: string, at: number, read = false): LocalNotice => ({
  id,
  at,
  kind: 'PHASE',
  phase: 'FOCUS',
  read,
});

describe('badgeLabel', () => {
  it('mostra o número e 99+ acima de 99', () => {
    expect(badgeLabel(0)).toBe('0');
    expect(badgeLabel(7)).toBe('7');
    expect(badgeLabel(99)).toBe('99');
    expect(badgeLabel(100)).toBe('99+');
    expect(badgeLabel(-3)).toBe('0');
  });
});

describe('relativeTime', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  it('agora, minutos, horas e dias no idioma', () => {
    expect(relativeTime(now - 10_000, now, 'pt-BR')).toBe('agora');
    expect(relativeTime(now - 2 * 60_000, now, 'pt-BR')).toMatch(/2 min/);
    expect(relativeTime(now - 3 * 3_600_000, now, 'pt-BR')).toMatch(/3 h/);
    expect(relativeTime(now - 3 * 86_400_000, now, 'pt-BR')).toMatch(/3 d/);
    expect(relativeTime(now + 5 * 3_600_000, now, 'en')).toMatch(/in 5 hr/);
  });
});

describe('avisos de fase do timer', () => {
  it('agrupa fases seguidas em um aviso só', () => {
    expect(groupPhaseNotices([])).toEqual([]);
    const group = groupPhaseNotices([phase('a', 1000), phase('b', 3000), phase('c', 2000)]);
    expect(group).toHaveLength(1);
    expect(group[0]).toMatchObject({ count: 3, at: 3000, unread: true });
  });

  it('lido quando todos foram lidos', () => {
    const group = groupPhaseNotices([phase('a', 1, true), phase('b', 2, true)]);
    expect(group[0]?.unread).toBe(false);
  });
});

describe('buildFeed', () => {
  const items = [
    server('n1', '2026-12-06T10:00:00Z'),
    server('n2', '2026-12-06T11:00:00Z', '2026-12-06T11:30:00Z'),
  ];

  it('mais novos primeiro, juntando servidor e local', () => {
    const feed = buildFeed(items, [phase('p', Date.parse('2026-12-06T10:30:00Z'))], false);
    expect(feed.map((f) => f.id)).toEqual(['n2', 'phase-group-p', 'n1']);
  });

  it('o filtro de não lidas esconde o que já foi lido', () => {
    const feed = buildFeed(items, [phase('p', 1, true)], true);
    expect(feed.map((f) => f.id)).toEqual(['n1']);
  });
});

describe('safeLink', () => {
  it('só aceita caminho interno', () => {
    expect(safeLink('/quizzes/1')).toBe('/quizzes/1');
    expect(safeLink('//evil.example')).toBe('/');
    expect(safeLink('https://evil.example')).toBe('/');
  });
});
