import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { ScheduleToday, ScheduleWeek, SlotView } from '@/lib/api/schedule';
import type { Semester, Subject } from '@/lib/api/stack';
import { useAuthStore } from '@/stores/authStore';
import {
  emptySchedule,
  emptyToday,
  jsonResponse,
  mockApi,
  renderWithProviders,
  testUser,
} from '@/test/utils';

// Tela Horários (Fase 16): grade, painel Hoje, adicionar/editar aula, conflitos, sem horário.

const semester: Semester = {
  id: 's1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2026-12-20',
  archived: false,
  current: true,
};

function subject(id: string, name: string, color: string): Subject {
  return {
    id,
    semesterId: 's1',
    name,
    credits: 4,
    color,
    status: 'IN_PROGRESS',
    pendingTasks: 0,
  };
}

const anatomy = subject('sub1', 'Anatomia', '#6aa7ff');
const circuits = subject('sub2', 'Circuitos', '#ff7a90');
const stats = subject('sub3', 'Estatística', '#bd6cf7');

const circuitsTuesday: SlotView = {
  id: 'slot-c',
  subjectId: 'sub2',
  subjectName: 'Circuitos',
  subjectColor: '#ff7a90',
  weekday: 2,
  startTime: '08:00',
  endTime: '10:00',
  room: 'Lab 5',
};

function week(slots: SlotView[], unscheduled = [stats]): ScheduleWeek {
  return {
    ...emptySchedule,
    semester: { id: 's1', name: '2026.2', startDate: '2026-08-01', endDate: '2026-12-20' },
    days: emptySchedule.days.map((d) => ({
      ...d,
      slots: slots.filter((s) => s.weekday === d.weekday),
    })),
    unscheduled: unscheduled.map((s) => ({ id: s.id, name: s.name, color: s.color })),
  };
}

function setup(
  overrides: Parameters<typeof mockApi>[0] = {},
  {
    slots = [circuitsTuesday],
    today = emptyToday,
  }: { slots?: SlotView[]; today?: ScheduleToday } = {},
) {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, [anatomy, circuits, stats]),
    'GET /api/schedule': () => jsonResponse(200, week(slots)),
    'GET /api/schedule/today': () => jsonResponse(200, today),
    ...overrides,
  });
  const utils = renderWithProviders(routes, { initialEntries: ['/schedule'] });
  return { ...utils, fetchMock };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).split('?')[0] === path,
  );
}

function bodyOf(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  const [, init] = calls(fetchMock, method, path)[0]!;
  return JSON.parse(String(init!.body));
}

describe('Horários', () => {
  it('is in the menu right after The Stack', async () => {
    setup();
    const nav = (await screen.findAllByRole('navigation', { name: 'Navegação principal' }))[0]!;
    const links = within(nav)
      .getAllByRole('link')
      .map((l) => l.textContent?.trim());
    expect(links.indexOf('Horários')).toBe(links.indexOf('The Stack') + 1);
  });

  it('places each block on its day and time', async () => {
    setup();
    const block = await screen.findByRole('button', {
      name: 'Circuitos, terça, 08:00 às 10:00, sala Lab 5. Editar.',
    });
    expect(block.closest('[data-weekday]')).toHaveAttribute('data-weekday', '2');
    // Grade 07h–22h (900 min): 08:00 começa a 60 min do topo.
    expect(parseFloat(block.style.top)).toBeCloseTo((60 / 900) * 100, 3);
    expect(parseFloat(block.style.height.replace('calc(', ''))).toBeCloseTo((120 / 900) * 100, 3);
    expect(screen.getByRole('heading', { name: /Horários/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Grade de aulas · Semestre 2026.2')).toBeInTheDocument();
    // Domingo só com aula.
    const grid = screen.getByRole('region', { name: 'Grade de aulas da semana' });
    expect(within(grid).getByText('Ter')).toBeInTheDocument();
    expect(within(grid).queryByText('Dom')).not.toBeInTheDocument();
  });

  it('"Hoje" shows the class in progress and the rest of the day', async () => {
    const physics: SlotView = {
      ...circuitsTuesday,
      id: 'p',
      subjectName: 'Física',
      weekday: 3,
      startTime: '10:20',
      endTime: '12:00',
      room: 'A-110',
    };
    const algorithms: SlotView = {
      ...physics,
      id: 'a',
      subjectName: 'Algoritmos',
      startTime: '14:00',
      endTime: '16:00',
      room: 'C-101',
    };
    setup(
      {},
      {
        today: {
          ...emptyToday,
          weekday: 3,
          slotsInSemester: 3,
          today: [physics, algorithms],
          current: physics,
          currentEndsAt: new Date(Date.now() + 85 * 60_000).toISOString(),
          remaining: [algorithms],
          next: algorithms,
          nextDate: emptyToday.date,
        },
      },
    );
    const panel = await screen.findByRole('region', { name: 'Hoje' });
    expect(await within(panel).findByText('Hoje · quarta')).toBeInTheDocument();
    expect(within(panel).getByText('2 aulas')).toBeInTheDocument();
    const now = within(panel).getByTestId('current-class');
    expect(within(now).getByText('Agora')).toBeInTheDocument();
    expect(within(now).getByText('Física')).toBeInTheDocument();
    expect(within(now).getByText('Sala A-110 · termina às 12:00 (em 1h25)')).toBeInTheDocument();
    expect(within(panel).getByText('Algoritmos')).toBeInTheDocument();
  });

  it('adds a class on several toggled days', async () => {
    const { fetchMock } = setup({
      'POST /api/subjects/sub1/slots': () => jsonResponse(201, { slots: [], conflicts: [] }),
    });
    const form = await screen.findByRole('region', { name: 'Adicionar aula' });
    const monday = within(form).getByRole('button', { name: 'segunda' });
    const wednesday = within(form).getByRole('button', { name: 'quarta' });
    await userEvent.click(monday);
    await userEvent.click(wednesday);
    expect(monday).toHaveAttribute('aria-pressed', 'true');
    expect(wednesday).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(wednesday);
    expect(wednesday).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(wednesday);
    expect(within(form).getByText(/2 aulas por semana · 4h\./)).toBeInTheDocument();

    await userEvent.type(within(form).getByRole('textbox', { name: 'Sala' }), 'B-204');
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar horário' }));

    await waitFor(() =>
      expect(calls(fetchMock, 'POST', '/api/subjects/sub1/slots')).toHaveLength(1),
    );
    expect(bodyOf(fetchMock, 'POST', '/api/subjects/sub1/slots')).toEqual({
      weekdays: [1, 3],
      startTime: '08:00',
      endTime: '10:00',
      room: 'B-204',
    });
  });

  it('validates days and times before saving', async () => {
    const { fetchMock } = setup();
    const form = await screen.findByRole('region', { name: 'Adicionar aula' });
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar horário' }));
    expect(within(form).getByText('Escolha pelo menos um dia.')).toBeInTheDocument();

    await userEvent.click(within(form).getByRole('button', { name: 'sexta' }));
    const end = within(form).getByLabelText('Fim');
    await userEvent.clear(end);
    await userEvent.type(end, '07:00');
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar horário' }));
    expect(within(form).getByText('O fim precisa ser depois do início.')).toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/api/subjects/sub1/slots')).toHaveLength(0);
  });

  it('warns about a conflict but still saves', async () => {
    const { fetchMock } = setup({
      'POST /api/subjects/sub1/slots': () =>
        jsonResponse(201, { slots: [], conflicts: [{ slotId: 'n', other: circuitsTuesday }] }),
    });
    const form = await screen.findByRole('region', { name: 'Adicionar aula' });
    await userEvent.click(within(form).getByRole('button', { name: 'terça' }));
    expect(
      within(form).getByText(
        'Conflito: Circuitos já ocupa terça, 08:00 às 10:00. Se salvar, as duas aulas aparecem lado a lado.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar horário' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'POST', '/api/subjects/sub1/slots')).toHaveLength(1),
    );
  });

  it('subjects without schedule open the form for them', async () => {
    setup();
    const card = await screen.findByRole('region', { name: 'Sem horário ainda' });
    await userEvent.click(
      within(card).getByRole('button', { name: 'Adicionar horário de Estatística' }),
    );
    const form = screen.getByRole('region', { name: 'Adicionar aula' });
    expect(within(form).getByRole('combobox', { name: 'Matéria' })).toHaveValue('sub3');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Adicionar aula' })).toHaveFocus(),
    );
  });

  it('edits and deletes from the block', async () => {
    const { fetchMock } = setup({
      'PUT /api/subjects/sub2/slots/slot-c': (init) =>
        jsonResponse(200, {
          slots: [{ ...circuitsTuesday, ...JSON.parse(String(init?.body)) }],
          conflicts: [],
        }),
      'DELETE /api/subjects/sub2/slots/slot-c': () => new Response(null, { status: 204 }),
    });
    await userEvent.click(
      await screen.findByRole('button', { name: /^Circuitos, terça, 08:00 às 10:00/ }),
    );
    const form = screen.getByRole('region', { name: 'Editar aula' });
    expect(within(form).getByRole('combobox', { name: 'Matéria' })).toBeDisabled();
    expect(within(form).getByRole('textbox', { name: 'Sala' })).toHaveValue('Lab 5');
    // Edição: um dia só (escolher outro troca).
    await userEvent.click(within(form).getByRole('button', { name: 'quinta' }));
    expect(within(form).getByRole('button', { name: 'terça' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar horário' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'PUT', '/api/subjects/sub2/slots/slot-c')).toHaveLength(1),
    );
    expect(bodyOf(fetchMock, 'PUT', '/api/subjects/sub2/slots/slot-c')).toMatchObject({
      weekday: 4,
      room: 'Lab 5',
    });

    await userEvent.click(
      await screen.findByRole('button', { name: /^Circuitos, terça, 08:00 às 10:00/ }),
    );
    const again = screen.getByRole('region', { name: 'Editar aula' });
    await userEvent.click(within(again).getByRole('button', { name: 'Excluir' }));
    await userEvent.click(within(again).getByRole('button', { name: /Confirmar/ }));
    await waitFor(() =>
      expect(calls(fetchMock, 'DELETE', '/api/subjects/sub2/slots/slot-c')).toHaveLength(1),
    );
  });

  it('has a list alternative by day', async () => {
    setup();
    await screen.findByRole('button', { name: /^Circuitos, terça/ });
    await userEvent.click(screen.getByRole('button', { name: 'Lista' }));
    const tuesday = screen.getByRole('region', { name: /terça/ });
    expect(
      within(tuesday).getByRole('button', { name: /^Circuitos, terça, 08:00 às 10:00/ }),
    ).toBeInTheDocument();
    const monday = screen.getByRole('region', { name: /segunda/ });
    expect(within(monday).getByText('Sem aulas')).toBeInTheDocument();
  });

  it('exports the week through the browser print (PDF)', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Exportar (PDF)' }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});
