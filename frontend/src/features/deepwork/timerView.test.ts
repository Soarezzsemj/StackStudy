import { beforeEach, describe, expect, it } from 'vitest';
import type { ActiveSession } from '@/lib/api/deepwork';
import { catchUpBreak, nextBreak, DEFAULT_SETTINGS } from './pomodoro';
import { broadcastSessionChange, claimPhaseEnd, SYNC_KEY } from './tabSignals';
import { chipLabel, timerView } from './timerView';

const T0 = Date.parse('2026-12-12T10:00:00Z');
const settings = { longBreakEvery: 4 };

function session(over: Partial<ActiveSession> = {}): ActiveSession {
  return {
    id: 's1',
    subjectId: 'sub1',
    mode: 'POMODORO',
    source: 'TIMER',
    plannedMinutes: 25,
    startedAt: new Date(T0).toISOString(),
    pausedSeconds: 0,
    effectiveSeconds: 0,
    active: true,
    serverTime: new Date(T0).toISOString(),
    offsetMs: 0,
    ...over,
  };
}

describe('timerView', () => {
  it('focus counts down from timestamps and tells when it ends', () => {
    const v = timerView(session(), null, 0, settings, T0 + 6 * 60_000)!;
    expect(v.phase).toBe('focus');
    expect(v.seconds).toBe(19 * 60);
    expect(v.endsAt).toBe(T0 + 25 * 60_000);
    expect(v.cycle).toBe(1);
    expect(v.overdue).toBe(false);
    expect(v.progress).toBeCloseTo(6 / 25);
  });

  it('pause without losing time: remaining stays frozen while paused', () => {
    const pausedAt = new Date(T0 + 10 * 60_000).toISOString();
    const a = timerView(session({ pausedAt }), null, 0, settings, T0 + 11 * 60_000)!;
    const b = timerView(session({ pausedAt }), null, 0, settings, T0 + 40 * 60_000)!;
    expect(a.phase).toBe('paused');
    expect(a.seconds).toBe(15 * 60);
    expect(b.seconds).toBe(15 * 60);
    expect(a.endsAt).toBeNull();
    expect(b.overdue).toBe(false);
    // Retomou depois de 30 min de pausa: o fim anda junto com as pausas.
    const resumed = timerView(
      session({ pausedSeconds: 1800 }),
      null,
      0,
      settings,
      T0 + 40 * 60_000,
    )!;
    expect(resumed.seconds).toBe(15 * 60);
    expect(resumed.endsAt).toBe(T0 + 55 * 60_000);
  });

  it('flag a focus past its end (phase expired while the tab was closed)', () => {
    const v = timerView(session(), null, 0, settings, T0 + 30 * 60_000)!;
    expect(v.overdue).toBe(true);
    expect(v.seconds).toBe(0);
  });

  it('flow mode has no end and counts up', () => {
    const v = timerView(
      session({ mode: 'FLOW', plannedMinutes: undefined }),
      null,
      0,
      settings,
      T0 + 90_000,
    )!;
    expect(v.flow).toBe(true);
    expect(v.seconds).toBe(90);
    expect(v.endsAt).toBeNull();
    expect(v.overdue).toBe(false);
  });

  it('break phases: short after 1st focus, long after the 4th, back to idle when none', () => {
    const short = nextBreak(1, DEFAULT_SETTINGS, T0);
    const long = nextBreak(4, DEFAULT_SETTINGS, T0);
    const vs = timerView(null, short, 1, settings, T0 + 60_000)!;
    const vl = timerView(null, long, 4, settings, T0 + 60_000)!;
    expect(vs.phase).toBe('shortBreak');
    expect(vs.seconds).toBe(4 * 60);
    expect(vs.cycle).toBe(1);
    expect(vl.phase).toBe('longBreak');
    expect(vl.seconds).toBe(14 * 60);
    expect(vl.cycle).toBe(4);
    expect(timerView(null, null, 0, settings, T0)).toBeNull();
  });

  it('chipLabel has no seconds', () => {
    const t = (key: string, o?: Record<string, unknown>) => `${key}:${o?.count}`;
    const v = timerView(session(), null, 0, settings, T0 + 6 * 60_000)!;
    expect(chipLabel(t, v)).toBe('timer.chipRemaining:19');
  });
});

describe('tab signals', () => {
  beforeEach(() => localStorage.clear());

  it('only the first tab claims a phase end', () => {
    expect(claimPhaseEnd('focus-end:s1')).toBe(true);
    expect(claimPhaseEnd('focus-end:s1')).toBe(false);
    expect(claimPhaseEnd('break-end:123')).toBe(true);
  });

  it('broadcast writes the sync key', () => {
    broadcastSessionChange();
    expect(localStorage.getItem(SYNC_KEY)).not.toBeNull();
  });
});

describe('catchUpBreak', () => {
  const end = T0;
  it('focus expired in the middle of the break: break from the planned end', () => {
    const b = catchUpBreak(1, DEFAULT_SETTINGS, end, end + 2 * 60_000)!;
    expect(b.kind).toBe('shortBreak');
    expect(b.startedAt).toBe(end);
  });
  it('focus expired for longer than the break: no break left', () => {
    expect(catchUpBreak(1, DEFAULT_SETTINGS, end, end + 6 * 60_000)).toBeNull();
  });
  it('long break after the 4th focus, also skipped when over', () => {
    expect(catchUpBreak(4, DEFAULT_SETTINGS, end, end + 10 * 60_000)!.kind).toBe('longBreak');
    expect(catchUpBreak(4, DEFAULT_SETTINGS, end, end + 16 * 60_000)).toBeNull();
  });
  it('on time: full break starting now', () => {
    expect(catchUpBreak(1, DEFAULT_SETTINGS, end + 5000, end)!.startedAt).toBe(end);
  });
});
