import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { QuizAttempt } from '@/lib/api/quiz';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { answeredItem, attemptOf, card, openItem } from './testData';

// Responder (Fase 27): uma questão por vez, confirmar trava, retorno com explicação, teclado.

const item1 = openItem(1);
const item2 = openItem(2, 'Leis');
const fresh = attemptOf({ items: [item1, item2] });
const afterFirst = attemptOf({ items: [answeredItem(item1, 'Q1-x'), item2] });
const done = attemptOf({
  items: [answeredItem(item1, 'Q1-x'), answeredItem(item2, 'Q2-c')],
  finishedAt: '2026-12-01T12:05:00Z',
  scorePercent: 50,
});

function setup(handlers: Parameters<typeof mockApi>[0] = {}, path = '/quizzes/z1/play?attempt=a1') {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/quizzes/attempts/a1': () => jsonResponse(200, fresh),
    ...handlers,
  });
  renderWithProviders(routes, { initialEntries: [path] });
  return { fetchMock, user: userEvent.setup() };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).split('?')[0] === path && (init?.method ?? 'GET') === method,
  );
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Questionários: responder', () => {
  it('uma questão por vez, confirmar mostra certo/errado com a explicação', async () => {
    let answers = 0;
    const { fetchMock, user } = setup({
      'POST /api/quizzes/attempts/a1/answers': () =>
        jsonResponse(200, ++answers === 1 ? afterFirst : done),
      'POST /api/quizzes/attempts/a1/finish': () => jsonResponse(200, done),
    });
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Enunciado 1' })).toBeTruthy();
    expect(screen.queryByText('Enunciado 2')).toBeNull();
    const group = screen.getByRole('radiogroup', { name: 'Enunciado 1' });
    expect(within(group).getAllByRole('radio')).toHaveLength(4);

    // Sem escolher, não confirma; escolhida a errada, trava e explica.
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await user.click(within(group).getByLabelText(/Q1 errada/));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Errado')).toBeTruthy();
    expect(screen.getByText('Resposta correta: Q1 certa')).toBeTruthy();
    expect(screen.getByText(/Explicação 1/)).toBeTruthy();
    const sent = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/quizzes/attempts/a1/answers')[0]![1]!.body),
    );
    expect(sent).toMatchObject({ itemId: 'it-1', optionId: 'Q1-x' });
    expect(typeof sent.elapsedSeconds).toBe('number');
    // Depois de confirmar, as alternativas ficam travadas.
    for (const r of within(screen.getByRole('radiogroup')).getAllByRole('radio')) {
      expect((r as HTMLInputElement).disabled).toBe(true);
    }

    await user.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(await screen.findByText('2 / 2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Enunciado 2' })).toBeTruthy();
  });

  it('teclado: letras e números escolhem, Enter confirma e avança, Esc pede para sair', async () => {
    const { fetchMock, user } = setup({
      'POST /api/quizzes/attempts/a1/answers': () => jsonResponse(200, afterFirst),
    });
    await screen.findByText('1 / 2');
    await user.keyboard('b');
    expect((screen.getByLabelText(/Q1 errada/) as HTMLInputElement).checked).toBe(true);
    await user.keyboard('1');
    expect((screen.getByLabelText(/Q1 certa/) as HTMLInputElement).checked).toBe(true);
    await user.keyboard('2');
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Errado')).toBeTruthy();
    expect(calls(fetchMock, 'POST', '/api/quizzes/attempts/a1/answers')).toHaveLength(1);
    // Enter de novo = próxima questão.
    await user.keyboard('{Enter}');
    expect(await screen.findByText('2 / 2')).toBeTruthy();
    // Setas navegam entre as questões.
    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    // Esc abre a confirmação para sair; o progresso fica salvo.
    await user.keyboard('{Escape}');
    const dialog = await screen.findByRole('dialog', { name: 'Sair do questionário?' });
    expect(within(dialog).getByText(/progresso fica salvo/)).toBeTruthy();
  });

  it('painel de questões navega direto e marcar para revisar fica guardado', async () => {
    const flagged: QuizAttempt = attemptOf({ items: [item1, { ...item2, flagged: true }] });
    const { fetchMock, user } = setup({
      'PUT /api/quizzes/attempts/a1/flag': () => jsonResponse(200, flagged),
    });
    await screen.findByText('1 / 2');
    const nav = screen.getByRole('navigation', { name: 'Questões' });
    await user.click(within(nav).getByRole('button', { name: /Questão 2/ }));
    expect(await screen.findByText('2 / 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Marcar para revisar' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'PUT', '/api/quizzes/attempts/a1/flag')).toHaveLength(1),
    );
    expect(
      JSON.parse(String(calls(fetchMock, 'PUT', '/api/quizzes/attempts/a1/flag')[0]![1]!.body)),
    ).toEqual({ itemId: 'it-2', flagged: true });
    expect(
      await within(nav).findByRole('button', { name: /Questão 2, sem resposta, marcada/ }),
    ).toBeTruthy();
  });

  it('finalizar com questões em branco pede confirmação e vai ao resultado', async () => {
    const { user } = setup({
      'POST /api/quizzes/attempts/a1/finish': () => jsonResponse(200, done),
    });
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: 'Finalizar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Finalizar o questionário?' });
    expect(within(dialog).getByText('2 questões ficarão em branco.')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Ver resultado' }));
    expect(await screen.findByText('Revisão questão a questão')).toBeTruthy();
  });

  it('sem ?attempt retoma a tentativa em andamento (sem criar outra)', async () => {
    const { fetchMock } = setup(
      {
        'GET /api/quizzes/z1': () => jsonResponse(200, card({ inProgressAttemptId: 'a1' })),
        'POST /api/quizzes/z1/attempts': () => jsonResponse(201, fresh),
      },
      '/quizzes/z1/play',
    );
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    expect(calls(fetchMock, 'POST', '/api/quizzes/z1/attempts')).toHaveLength(0);
  });

  it('sem ?attempt e sem tentativa em andamento começa uma nova (uma vez só)', async () => {
    const { fetchMock } = setup(
      {
        'GET /api/quizzes/z1': () => jsonResponse(200, card()),
        'POST /api/quizzes/z1/attempts': () => jsonResponse(201, fresh),
      },
      '/quizzes/z1/play',
    );
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    expect(calls(fetchMock, 'POST', '/api/quizzes/z1/attempts')).toHaveLength(1);
  });
});
