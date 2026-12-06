import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { answeredItem, attemptOf, openItem } from './testData';

// Resultado (Fase 27): nota, comparação, tempo, tema, revisão e as ações de refazer.

const blank = { ...openItem(3, ''), correctOptionId: 'Q3-c', explanation: 'Explicação 3' };
const finished = attemptOf({
  id: 'a1',
  items: [answeredItem(openItem(1), 'Q1-c'), answeredItem(openItem(2, 'Leis'), 'Q2-x'), blank],
  finishedAt: '2026-12-01T12:05:00Z',
  scorePercent: 33,
  previousScorePercent: 17,
  elapsedSeconds: 125,
  byTopic: [
    { topic: 'Ética', answered: 1, correct: 1 },
    { topic: 'Leis', answered: 1, correct: 0 },
  ],
});

function setup(
  handlers: Parameters<typeof mockApi>[0] = {},
  path = '/quizzes/z1/result?attempt=a1',
) {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/quizzes/attempts/a1': () => jsonResponse(200, finished),
    'GET /api/flashcards/decks': () =>
      jsonResponse(200, [
        {
          id: 'd1',
          name: 'Erros',
          totalCards: 0,
          newCards: 0,
          dueCards: 0,
          newToday: 0,
          dueToday: 0,
        },
      ]),
    ...handlers,
  });
  renderWithProviders(routes, { initialEntries: [path] });
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Questionários: resultado', () => {
  it('nota, acertos, tempo, comparação e revisão com ACERTOU/ERROU/EM BRANCO', async () => {
    setup();
    expect(await screen.findByText('33%')).toBeTruthy();
    expect(screen.getByText('1 de 3 corretas')).toBeTruthy();
    expect(screen.getByText('2:05')).toBeTruthy();
    expect(screen.getByText('16 pontos acima da anterior (17%)')).toBeTruthy();

    // Desempenho por tema (há temas).
    expect(screen.getByText('Desempenho por tema')).toBeTruthy();
    const review = screen
      .getByRole('heading', { name: 'Revisão questão a questão' })
      .closest('section')!;
    const items = within(review).getAllByRole('listitem');
    expect(within(items[0]!).getByText('ACERTOU')).toBeTruthy();
    expect(within(items[1]!).getByText('ERROU')).toBeTruthy();
    expect(within(items[1]!).getByText('Q2 errada')).toBeTruthy();
    expect(within(items[1]!).getByText('Q2 certa')).toBeTruthy();
    expect(within(items[2]!).getByText('EM BRANCO')).toBeTruthy();
    expect(within(items[2]!).getByText('Sem resposta')).toBeTruthy();
    expect(within(items[2]!).getByText(/Explicação 3/)).toBeTruthy();
  });

  it('esconde o desempenho por tema quando as questões não têm tema', async () => {
    setup({
      'GET /api/quizzes/attempts/a1': () =>
        jsonResponse(200, { ...finished, byTopic: [], previousScorePercent: undefined }),
    });
    await screen.findByText('33%');
    expect(screen.queryByText('Desempenho por tema')).toBeNull();
    expect(screen.queryByText(/acima da anterior|abaixo da anterior/)).toBeNull();
  });

  it('"Refazer só os erros" começa uma tentativa só com os erros', async () => {
    const retry = attemptOf({ id: 'a2', retryOf: 'a1', items: [openItem(2)] });
    const { fetchMock, user } = setup({
      'POST /api/quizzes/attempts/a1/retry': () => jsonResponse(201, retry),
      'GET /api/quizzes/attempts/a2': () => jsonResponse(200, retry),
    });
    await user.click(await screen.findByRole('button', { name: 'Refazer só os erros (1)' }));
    expect(await screen.findByText('1 / 1')).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/attempts/a1/retry')),
    ).toHaveLength(1);
  });

  it('"Refazer" começa uma tentativa nova do questionário', async () => {
    const again = attemptOf({ id: 'a3', items: [openItem(1), openItem(2)] });
    const { user } = setup({
      'POST /api/quizzes/z1/attempts': () => jsonResponse(201, again),
      'GET /api/quizzes/attempts/a3': () => jsonResponse(200, again),
    });
    await user.click(await screen.findByRole('button', { name: 'Refazer' }));
    expect(await screen.findByText('1 / 2')).toBeTruthy();
  });

  it('cria flashcards dos erros no deck escolhido', async () => {
    const { fetchMock, user } = setup({
      'POST /api/quizzes/attempts/a1/flashcards': () =>
        jsonResponse(201, { deckId: 'd1', created: 1 }),
    });
    await screen.findByText('Criar flashcards dos erros');
    await user.click(await screen.findByRole('button', { name: 'Criar flashcards' }));
    expect(await screen.findByText('1 carta criada.')).toBeTruthy();
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/attempts/a1/flashcards'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({ deckId: 'd1' });
  });

  it('sem ?attempt usa a última tentativa terminada do questionário', async () => {
    setup(
      {
        'GET /api/quizzes/z1/attempts': () =>
          jsonResponse(200, [
            { id: 'a9', total: 3, answered: 1, correct: 0, createdAt: '2026-12-03T10:00:00Z' },
            { ...finished, id: 'a1', items: undefined },
          ]),
      },
      '/quizzes/z1/result',
    );
    expect(await screen.findByText('33%')).toBeTruthy();
  });
});
