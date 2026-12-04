import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import i18n from '@/i18n';
import type { Semester, Subject, Task, TaskStatus } from '@/lib/api/stack';
import { useAuthStore } from '@/stores/authStore';
import { useStackStore } from '@/stores/stackStore';
import { emptyPage, jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { STACK_VIEW_KEY } from './viewMode';

// Quadro da The Stack (Fase 15): colunas, filtro por matéria pela URL e mover pelo teclado.

const semester: Semester = {
  id: 's1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2026-12-15',
  archived: false,
  current: true,
};

const anatomy: Subject = {
  id: 'sub1',
  semesterId: 's1',
  name: 'Anatomia',
  credits: 6,
  color: '#bd6cf7',
  status: 'IN_PROGRESS',
  pendingTasks: 2,
};

const history: Subject = { ...anatomy, id: 'sub2', name: 'História', color: '#6aa7ff' };

function makeTask(partial: Partial<Task> & { id: string; title: string }): Task {
  return {
    type: 'OTHER',
    priority: 'MEDIUM',
    status: 'TODO',
    dueAllDay: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

const allTasks: Task[] = [
  makeTask({ id: 't1', title: 'Prova prática', subjectId: 'sub1', type: 'EXAM', dueAt: yesterday }),
  makeTask({ id: 't2', title: 'Fichamento', subjectId: 'sub2', priority: 'HIGH' }),
  makeTask({ id: 't3', title: 'Seminário', subjectId: 'sub1', status: 'DOING' }),
  makeTask({
    id: 't4',
    title: 'Resumo antigo',
    subjectId: 'sub2',
    status: 'DONE',
    completedAt: '2026-11-01T10:00:00Z',
  }),
];

function query(url: string) {
  return new URLSearchParams(url.split('?')[1] ?? '');
}

/** Responde `GET /api/tasks` filtrando a lista fixa como o backend faria (status e matéria). */
function tasksHandler(source: Task[] = allTasks, { doneHasNext = false } = {}) {
  return (_init?: RequestInit, url = '') => {
    const q = query(url);
    const status = q.get('status');
    const subjectId = q.get('subjectId');
    const items = source.filter(
      (t) =>
        (!status || status.split(',').includes(t.status)) &&
        (!subjectId || t.subjectId === subjectId),
    );
    return jsonResponse(200, {
      ...emptyPage,
      items,
      totalElements: items.length + (status === 'DONE' && doneHasNext ? 20 : 0),
      totalPages: 1,
      hasNext: status === 'DONE' && doneHasNext,
    });
  };
}

function setup(
  overrides: Parameters<typeof mockApi>[0] = {},
  { initialEntries = ['/stack'] }: { initialEntries?: string[] } = {},
) {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, [anatomy, history]),
    'GET /api/tasks': tasksHandler(),
    ...overrides,
  });
  const utils = renderWithProviders(routes, { initialEntries });
  return { ...utils, fetchMock };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).split('?')[0] === path,
  );
}

function taskRequests(fetchMock: ReturnType<typeof mockApi>) {
  return calls(fetchMock, 'GET', '/api/tasks').map(([url]) => query(String(url)));
}

function column(status: TaskStatus) {
  const name = { TODO: /^A fazer/, DOING: /^Em andamento/, DONE: /^Feita/ }[status];
  return screen.getByRole('heading', { level: 3, name }).closest('section')!;
}

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('pt-BR');
});

describe('The Stack: quadro', () => {
  it('opens as a board with three columns, counts and the general filter', async () => {
    const { fetchMock } = setup();
    expect(await screen.findByText('Prova prática')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quadro/ })).toHaveAttribute('aria-pressed', 'true');

    expect(within(column('TODO')).getByText('Prova prática')).toBeInTheDocument();
    expect(within(column('TODO')).getByText('Fichamento')).toBeInTheDocument();
    expect(within(column('DOING')).getByText('Seminário')).toBeInTheDocument();
    expect(within(column('DONE')).getByText('Resumo antigo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: /A fazer.*2 tarefas/ })).toBeVisible();

    // Primeira abertura da sessão: geral (sem matéria), uma consulta por coluna, ordem do quadro.
    const requests = taskRequests(fetchMock);
    expect(requests.every((q) => !q.has('subjectId') && q.get('sort') === 'BOARD')).toBe(true);
    expect(requests.map((q) => q.get('status')).sort()).toEqual(['DOING', 'DONE', 'TODO']);
    expect(requests.find((q) => q.get('status') === 'DONE')!.get('size')).toBe('20');
    expect(screen.queryByText(/^Filtrando:/)).not.toBeInTheDocument();

    // Prazo legível e atrasada em destaque; prioridade alta visível.
    expect(within(column('TODO')).getByText(/^Atrasada ·/)).toBeInTheDocument();
    expect(within(column('TODO')).getByText('Alta')).toBeInTheDocument();
  });

  it('clicking a task opens it and filters by its subject; clearing goes back to all', async () => {
    const { fetchMock, router } = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Prova prática' }));

    expect(await screen.findByRole('dialog', { name: 'Editar tarefa' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?materia=sub1');
    expect(screen.getByText('Filtrando: Anatomia')).toBeInTheDocument();
    await waitFor(() =>
      expect(taskRequests(fetchMock).some((q) => q.get('subjectId') === 'sub1')).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText('Fichamento')).not.toBeInTheDocument());

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('button', { name: 'Limpar o filtro de matéria (Anatomia) e ver todas' }),
    );
    expect(router.state.location.search).toBe('');
    expect(screen.queryByText(/^Filtrando:/)).not.toBeInTheDocument();
    expect(await screen.findByText('Fichamento')).toBeInTheDocument();
  });

  it('subject chip filters without opening; the URL works as a link and Back undoes it', async () => {
    const { router } = setup();
    const chips = await screen.findAllByRole('button', { name: 'Filtrar por História' });
    await userEvent.click(chips[0]!);
    expect(router.state.location.search).toBe('?materia=sub2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Filtrando: História')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Prova prática')).not.toBeInTheDocument());

    await act(() => router.navigate(-1));
    await waitFor(() => expect(screen.queryByText(/^Filtrando:/)).not.toBeInTheDocument());
    expect(await screen.findByText('Prova prática')).toBeInTheDocument();
    expect(useStackStore.getState().filters.subject).toBe('all');
  });

  it('a link with ?materia= opens already filtered', async () => {
    const { fetchMock } = setup({}, { initialEntries: ['/stack?materia=sub2'] });
    expect(await screen.findByText('Filtrando: História')).toBeInTheDocument();
    await screen.findByText('Fichamento');
    expect(taskRequests(fetchMock).every((q) => q.get('subjectId') === 'sub2')).toBe(true);
  });

  it('the filter lasts for the session: back on the screen, it is restored', async () => {
    // Veio de outra tela pelo menu (PUSH para /stack, sem ?materia=).
    useStackStore.getState().setFilters({ subject: 'sub1' });
    const { router } = setup({}, { initialEntries: ['/'] });
    await act(() => router.navigate('/stack'));
    expect(await screen.findByText('Filtrando: Anatomia')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?materia=sub1');
  });

  it('"Mover para" by keyboard moves, announces and keeps the focus on the card', async () => {
    const { fetchMock } = setup({
      'PATCH /api/tasks/t2/move': () =>
        jsonResponse(200, { ...allTasks[1], status: 'DOING', position: 0 }),
    });
    const card = await screen.findByRole('button', { name: 'Fichamento' });
    card.focus();
    await userEvent.keyboard('m');

    const menu = await screen.findByRole('menu', { name: 'Mover para' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual([
      'Mover para Em andamento',
      'Mover para Feita',
      'Para o topo da coluna',
      'Subir uma posição',
    ]);
    expect(within(menu).getByRole('menuitem', { name: 'Mover para Em andamento' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(calls(fetchMock, 'PATCH', '/api/tasks/t2/move')).toHaveLength(1));
    const [, init] = calls(fetchMock, 'PATCH', '/api/tasks/t2/move')[0]!;
    // Para outra coluna, no topo (antes do primeiro cartão de lá).
    expect(JSON.parse(String(init!.body))).toEqual({ status: 'DOING', beforeTaskId: 't3' });

    expect(within(column('DOING')).getByText('Fichamento')).toBeInTheDocument();
    expect(
      screen.getByText('"Fichamento" movida para Em andamento, posição 1 de 2.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-board-task', 't2'));
  });

  it('Shift + arrows move the card; plain arrows only move the focus', async () => {
    const { fetchMock } = setup({
      'PATCH /api/tasks/t1/move': () => jsonResponse(200, { ...allTasks[0], position: 2048 }),
    });
    const card = await screen.findByRole('button', { name: 'Prova prática' });
    card.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveAttribute('data-board-task', 't2');
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAttribute('data-board-task', 't3');
    expect(calls(fetchMock, 'PATCH', '/api/tasks/t1/move')).toHaveLength(0);

    screen.getByRole('button', { name: 'Prova prática' }).focus();
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await waitFor(() => expect(calls(fetchMock, 'PATCH', '/api/tasks/t1/move')).toHaveLength(1));
    const [, init] = calls(fetchMock, 'PATCH', '/api/tasks/t1/move')[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({ status: 'TODO', beforeTaskId: null });
    const titles = within(column('TODO'))
      .getAllByRole('button', { name: /^(Prova prática|Fichamento)$/ })
      .map((b) => b.textContent);
    expect(titles).toEqual(['Fichamento', 'Prova prática']);
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-board-task', 't1'));
  });

  it('a failed move goes back and shows a clear error', async () => {
    setup({
      'PATCH /api/tasks/t2/move': () =>
        jsonResponse(409, { code: 'TASK_NOT_IN_COLUMN', message: 'x', details: [] }),
    });
    const card = await screen.findByRole('button', { name: 'Fichamento' });
    card.focus();
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');

    expect(
      await screen.findByText(/Não foi possível mover "Fichamento"; ela voltou para onde estava/),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(column('TODO')).getByText('Fichamento')).toBeInTheDocument());
    expect(within(column('DOING')).queryByText('Fichamento')).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-board-task', 't2'));
  });

  it('"Feita" shows the latest 20 with "Ver mais"; empty columns explain themselves', async () => {
    const { fetchMock } = setup({
      'GET /api/tasks': tasksHandler(
        allTasks.filter((t) => t.status === 'DONE'),
        { doneHasNext: true },
      ),
    });
    expect(await within(await waitForColumn('DONE')).findByText('Resumo antigo')).toBeVisible();
    expect(within(column('TODO')).getByText('Nada a fazer por aqui.')).toBeInTheDocument();
    expect(within(column('DOING')).getByText('Nada em andamento.')).toBeInTheDocument();

    await userEvent.click(within(column('DONE')).getByRole('button', { name: 'Ver mais' }));
    await waitFor(() =>
      expect(
        taskRequests(fetchMock).some((q) => q.get('status') === 'DONE' && q.get('page') === '1'),
      ).toBe(true),
    );
  });

  it('"+ Tarefa" in a column quick-adds into that column', async () => {
    const { fetchMock } = setup({
      'POST /api/tasks': (init) =>
        jsonResponse(201, makeTask({ id: 'n', ...JSON.parse(String(init?.body)) })),
    });
    await screen.findByText('Seminário');
    await userEvent.click(screen.getByRole('button', { name: 'Nova tarefa em Em andamento' }));
    const input = screen.getByRole('textbox', {
      name: 'Adicionar tarefa rápida em Em andamento',
    });
    expect(input).toHaveFocus();
    await userEvent.type(input, 'Ler artigo{Enter}');

    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/tasks')).toHaveLength(1));
    const [, init] = calls(fetchMock, 'POST', '/api/tasks')[0]!;
    expect(JSON.parse(String(init!.body))).toMatchObject({ title: 'Ler artigo', status: 'DOING' });
  });

  it('switches to the list and remembers the choice', async () => {
    setup();
    await screen.findByText('Prova prática');
    await userEvent.click(screen.getByRole('button', { name: /Lista/ }));

    expect(await screen.findByRole('heading', { name: /Atrasadas/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lista/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('region', { name: 'Quadro de tarefas' })).not.toBeInTheDocument();
    expect(localStorage.getItem(STACK_VIEW_KEY)).toBe('list');
  });

  it('the subject filter also applies to the list and to the sidebar', async () => {
    localStorage.setItem(STACK_VIEW_KEY, 'list');
    const { router, fetchMock } = setup();
    const panel = await screen.findByRole('region', { name: 'Matérias' });
    await userEvent.click(await within(panel).findByRole('button', { name: /^História/ }));
    expect(router.state.location.search).toBe('?materia=sub2');
    expect(screen.getByText('Filtrando: História')).toBeInTheDocument();
    await waitFor(() =>
      expect(taskRequests(fetchMock).some((q) => q.get('subjectId') === 'sub2')).toBe(true),
    );
  });

  it('renders in English', async () => {
    await i18n.changeLanguage('en');
    setup();
    expect(await screen.findByRole('heading', { level: 3, name: /^To do/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Board/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'New task in In progress' })).toBeInTheDocument();
  });
});

async function waitForColumn(status: TaskStatus) {
  await waitFor(() => column(status));
  return column(status);
}

// Fase 26: responsividade do quadro (o layout real é medido pelo scripts/qa-responsive.mjs).
describe('The Stack: quadro em telas estreitas', () => {
  it('the board scrolls inside its own container and never widens the page', async () => {
    setup();
    await screen.findByText('Prova prática');
    const board = screen.getByRole('region', { name: 'Quadro de tarefas' });
    // Rola por dentro, com encaixe; `relative` prende os textos de leitor de tela das colunas.
    for (const c of ['overflow-x-auto', 'min-w-0', 'max-w-full', 'relative', 'snap-x']) {
      expect(board).toHaveClass(c);
    }
    // As colunas também contêm o que é absoluto, e mostram um pedaço da seguinte.
    for (const status of ['TODO', 'DOING', 'DONE'] as const) {
      expect(column(status)).toHaveClass('relative', 'snap-start', 'shrink-0', 'w-[85%]');
    }
    // A grade da página nunca cresce pelo conteúdo (trilha mínima 0).
    expect(board.closest('.grid')).toHaveClass('grid-cols-[minmax(0,1fr)]');
  });

  it('"Mover para" goes to a portal and opens upward when the card is at the bottom', async () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.getAttribute('role') === 'menu' ? 200 : 0;
      },
    });
    try {
      setup();
      const button = await screen.findByRole('button', { name: 'Mover "Fichamento"' });
      // Cartão no fim da tela: só 20 px abaixo do botão.
      const bottom = window.innerHeight - 20;
      button.getBoundingClientRect = () =>
        ({ top: bottom - 44, bottom, left: 200, right: 244, width: 44, height: 44 }) as DOMRect;
      await userEvent.click(button);

      const menu = await screen.findByRole('menu', { name: 'Mover para' });
      expect(menu.parentElement).toBe(document.body);
      expect(column('TODO')).not.toContainElement(menu);
      expect(menu).toHaveAttribute('data-placement', 'top');
      expect(menu.style.bottom).toBe(`${window.innerHeight - (bottom - 44) + 4}px`);
      await waitFor(() => expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus());
      expect(within(menu).getByRole('menuitem', { name: 'Mover para Feita' })).toBeVisible();

      // Tab não sai para o fim da página: fecha e volta ao botão do cartão.
      await userEvent.tab();
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(button).toHaveFocus();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
    }
  });

  it('with room below, the menu opens downward', async () => {
    setup();
    const button = await screen.findByRole('button', { name: 'Mover "Fichamento"' });
    button.getBoundingClientRect = () =>
      ({ top: 100, bottom: 144, left: 200, right: 244, width: 44, height: 44 }) as DOMRect;
    await userEvent.click(button);
    const menu = await screen.findByRole('menu', { name: 'Mover para' });
    expect(menu).toHaveAttribute('data-placement', 'bottom');
    expect(menu.style.top).toBe('148px');
    await userEvent.keyboard('{Escape}');
    expect(button).toHaveFocus();
  });
});
