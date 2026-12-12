import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import i18n from '@/i18n';
import type { StudySession } from '@/lib/api/deepwork';
import type { Semester, Subject } from '@/lib/api/stack';
import { useLocalNoticeStore } from '@/features/notifications/localNotices';
import { useAuthStore } from '@/stores/authStore';
import { useDeepWorkStore } from '@/stores/deepWorkStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { usePhaseToastStore } from './phaseToast';
import { claimPhaseEnd } from './tabSignals';

const semester: Semester = {
  id: 's1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2026-12-15',
  archived: false,
  current: true,
};
const subject: Subject = {
  id: 'sub1',
  semesterId: 's1',
  name: 'Anatomia',
  credits: 4,
  color: '#bd6cf7',
  status: 'IN_PROGRESS',
  pendingTasks: 0,
};

function session(minutesAgo: number, partial: Partial<StudySession> = {}): StudySession {
  const now = Date.now();
  return {
    id: 'sess1',
    subjectId: 'sub1',
    mode: 'POMODORO',
    source: 'TIMER',
    plannedMinutes: 25,
    startedAt: new Date(now - minutesAgo * 60_000).toISOString(),
    pausedSeconds: 0,
    effectiveSeconds: minutesAgo * 60,
    active: true,
    serverTime: new Date(now).toISOString(),
    ...partial,
  };
}

function setup(overrides: Parameters<typeof mockApi>[0] = {}, path = '/') {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, [subject]),
    'GET /api/deepwork/settings': () =>
      jsonResponse(200, {
        focusMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        longBreakEvery: 4,
        weeklyGoalMinutes: 600,
        soundEnabled: false,
        notificationsEnabled: false,
      }),
    ...overrides,
  });
  renderWithProviders(routes, { initialEntries: [path] });
  return fetchMock;
}

function posts(fetchMock: ReturnType<typeof mockApi>, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => init?.method === 'POST' && String(url).split('?')[0] === path,
  );
}

afterEach(async () => {
  cleanup();
  useLocalNoticeStore.getState().clear();
  usePhaseToastStore.getState().dismiss();
  await i18n.changeLanguage('pt-BR');
});

describe('DeepWorkChip', () => {
  it('does not show without a session', async () => {
    setup({ 'GET /api/deepwork/sessions/active': () => new Response(null, { status: 204 }) });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: /Timer de foco/ })).not.toBeInTheDocument();
  });

  it('shows focus on another screen with an accessible label and no seconds', async () => {
    setup({ 'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(6)) });
    const chip = await screen.findByRole('button', {
      name: /Timer de foco, Foco, 1[89] minutos restantes/,
    });
    expect(chip).toHaveTextContent(/^Foco\s*1[89]:\d\d$/);
    expect(document.title).toMatch(/^FOCO 1[89]:\d\d · StackStudy$/);
  });

  it('shows paused state in gray text', async () => {
    setup({
      'GET /api/deepwork/sessions/active': () =>
        jsonResponse(200, session(10, { pausedAt: new Date().toISOString() })),
    });
    const chip = await screen.findByRole('button', { name: /Timer de foco, Pausado/ });
    expect(chip).toHaveTextContent(/Pausado\s*15:00/);
  });

  it('shows a break from the browser state', async () => {
    useDeepWorkStore.getState().focusCompleted({
      kind: 'shortBreak',
      startedAt: Date.now(),
      durationSeconds: 300,
    });
    setup({ 'GET /api/deepwork/sessions/active': () => new Response(null, { status: 204 }) });
    const chip = await screen.findByRole('button', { name: /Timer de foco, Pausa curta/ });
    expect(chip).toHaveTextContent(/Pausa curta\s*0[45]:\d\d/);
  });

  it('opens the panel by keyboard, Esc closes and returns the focus to the chip', async () => {
    setup({ 'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(5)) });
    const chip = await screen.findByRole('button', { name: /Timer de foco/ });
    chip.focus();
    await userEvent.keyboard('{Enter}');
    const panel = await screen.findByRole('dialog', { name: 'Timer de foco' });
    expect(panel).toHaveTextContent('DEEP WORK');
    expect(panel).toHaveTextContent('Anatomia');
    expect(panel).toHaveTextContent('Ciclo 1 de 4');
    expect(screen.getByRole('link', { name: 'Abrir Deep Work' })).toHaveAttribute(
      'href',
      '/deep-work',
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Timer de foco' })).not.toBeInTheDocument(),
    );
    expect(chip).toHaveFocus();
  });

  it('pauses from the panel', async () => {
    const fetchMock = setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(5)),
      'POST /api/deepwork/sessions/sess1/pause': () =>
        jsonResponse(200, session(5, { pausedAt: new Date().toISOString() })),
    });
    await userEvent.click(await screen.findByRole('button', { name: /Timer de foco/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pausar' }));
    await waitFor(() =>
      expect(posts(fetchMock, '/api/deepwork/sessions/sess1/pause')).toHaveLength(1),
    );
    expect(
      await screen.findByRole('button', { name: /Timer de foco, Pausado/ }),
    ).toBeInTheDocument();
  });

  it('ending saves the session and shows the summary', async () => {
    const fetchMock = setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(12)),
      'POST /api/deepwork/sessions/sess1/complete': () =>
        jsonResponse(200, session(12, { active: false, effectiveSeconds: 720 })),
    });
    await userEvent.click(await screen.findByRole('button', { name: /Timer de foco/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Encerrar sessão' }));
    await waitFor(() =>
      expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(1),
    );
    expect(await screen.findByText('Sessão salva')).toBeInTheDocument();
    expect(screen.getByText('12 minutos de foco registrados no Deep Work.')).toBeInTheDocument();
  });

  it('save failure keeps the session and allows trying again', async () => {
    let attempts = 0;
    const fetchMock = setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(12)),
      'POST /api/deepwork/sessions/sess1/complete': () => {
        attempts += 1;
        if (attempts === 1)
          return jsonResponse(503, { code: 'INTERNAL', message: 'x', details: [] });
        return jsonResponse(200, session(12, { active: false, effectiveSeconds: 720 }));
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: /Timer de foco/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Encerrar sessão' }));
    expect(await screen.findByText(/O tempo não se perdeu/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Sessão salva')).toBeInTheDocument();
    expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(2);
  });

  it('a focus that expired 2 min ago resumes in the middle of the break, announced ONCE', async () => {
    const fetchMock = setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(27)),
      'POST /api/deepwork/sessions/sess1/complete': () =>
        jsonResponse(200, session(27, { active: false, effectiveSeconds: 1500 })),
    });
    await waitFor(() =>
      expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(1),
    );
    await waitFor(() => expect(useLocalNoticeStore.getState().notices).toHaveLength(1));
    expect(useLocalNoticeStore.getState().notices[0]!.phase).toBe('SHORT_BREAK');
    expect(await screen.findByText('Foco concluído')).toBeInTheDocument();
    // Passa tempo: nenhum aviso duplicado nem nova conclusão.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1300));
    });
    expect(useLocalNoticeStore.getState().notices).toHaveLength(1);
    expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(1);
  });

  it('a second tab that lost the race does not announce again', async () => {
    // Outra aba já anunciou este fim de fase.
    claimPhaseEnd('focus-end:sess1');
    const fetchMock = setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(27)),
      'POST /api/deepwork/sessions/sess1/complete': () =>
        jsonResponse(200, session(27, { active: false, effectiveSeconds: 1500 })),
    });
    await waitFor(() =>
      expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(1),
    );
    await waitFor(() => expect(useDeepWorkStore.getState().breakState?.kind).toBe('shortBreak'));
    expect(useLocalNoticeStore.getState().notices).toHaveLength(0);
  });

  it('refetches the active session when another tab changes it', async () => {
    let calls = 0;
    setup({
      'GET /api/deepwork/sessions/active': () => {
        calls += 1;
        return jsonResponse(200, session(5));
      },
    });
    await screen.findByRole('button', { name: /Timer de foco/ });
    const before = calls;
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'stackstudy.deepwork.sync' }));
    });
    await waitFor(() => expect(calls).toBeGreaterThan(before));
  });

  it('focus AND break expired while closed: no break, one notice back to focus', async () => {
    const fetchMock = setup({
      // Foco acabou há 15 min; a pausa de 5 min já passou inteira.
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(40)),
      'POST /api/deepwork/sessions/sess1/complete': () =>
        jsonResponse(200, session(40, { active: false, effectiveSeconds: 1500 })),
    });
    await waitFor(() =>
      expect(posts(fetchMock, '/api/deepwork/sessions/sess1/complete')).toHaveLength(1),
    );
    await waitFor(() => expect(useDeepWorkStore.getState().completedFocus).toBe(1));
    expect(useDeepWorkStore.getState().breakState).toBeNull();
    expect(useLocalNoticeStore.getState().notices).toHaveLength(1);
    expect(useLocalNoticeStore.getState().notices[0]!.phase).toBe('FOCUS');
    expect(await screen.findByText('Pausa encerrada')).toBeInTheDocument();
  });

  it('the break counts from the planned end of the focus, not from now', async () => {
    setup({
      'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(27)),
      'POST /api/deepwork/sessions/sess1/complete': () =>
        jsonResponse(200, session(27, { active: false, effectiveSeconds: 1500 })),
    });
    await waitFor(() => expect(useDeepWorkStore.getState().breakState?.kind).toBe('shortBreak'));
    const pause = useDeepWorkStore.getState().breakState!;
    // Começou há ~2 min (fim planejado), não agora.
    expect(Date.now() - pause.startedAt).toBeGreaterThan(110_000);
    expect(Date.now() - pause.startedAt).toBeLessThan(130_000);
  });

  it('keeps the focus on another panel control across clock ticks', async () => {
    setup({ 'GET /api/deepwork/sessions/active': () => jsonResponse(200, session(5)) });
    await userEvent.click(await screen.findByRole('button', { name: /Timer de foco/ }));
    const skip = await screen.findByRole('button', { name: 'Pular fase' });
    skip.focus();
    expect(skip).toHaveFocus();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2300));
    });
    expect(skip).toHaveFocus();
  });
});
