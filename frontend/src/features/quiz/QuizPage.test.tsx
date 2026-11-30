import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { Deck } from '@/lib/api/flashcards';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Questionário (Fase 19): uma questão por vez, retorno na hora, resultado por tópico.

const options = (prefix: string) => [
  { id: `${prefix}-c`, text: `${prefix} certa` },
  { id: `${prefix}-x`, text: `${prefix} errada` },
  { id: `${prefix}-y`, text: `${prefix} outra` },
  { id: `${prefix}-z`, text: `${prefix} mais uma` },
];

const baseItem = (n: number, topic: string): QuizItem => ({
  id: `it-${n}`,
  position: n,
  questionId: `q-${n}`,
  statement: `Enunciado ${n}`,
  topic,
  difficulty: 'MEDIUM',
  options: options(`Q${n}`),
  answered: false,
  reported: false,
});

const answered = (item: QuizItem, chosen: string): QuizItem => ({
  ...item,
  answered: true,
  chosenOptionId: chosen,
  correct: chosen.endsWith('-c'),
  correctOptionId: `Q${item.position}-c`,
  explanation: `Explicação ${item.position}`,
  source: { kind: 'SLIDE', number: item.position + 4, materialName: 'slides.pptx' },
});

const item1 = baseItem(1, 'Ética');
const item2 = baseItem(2, 'Leis');

const fresh: QuizAttempt = {
  id: 'a1',
  createdAt: '2026-11-30T12:00:00Z',
  total: 2,
  answered: 0,
  correct: 0,
  items: [item1, item2],
  byTopic: [],
};
const afterFirst: QuizAttempt = {
  ...fresh,
  answered: 1,
  items: [answered(item1, 'Q1-x'), item2],
  byTopic: [{ topic: 'Ética', answered: 1, correct: 0 }],
};
const done: QuizAttempt = {
  ...fresh,
  answered: 2,
  correct: 1,
  finishedAt: '2026-11-30T12:05:00Z',
  scorePercent: 50,
  items: [answered(item1, 'Q1-x'), answered(item2, 'Q2-c')],
  byTopic: [
    { topic: 'Ética', answered: 1, correct: 0 },
    { topic: 'Leis', answered: 1, correct: 1 },
  ],
};
const retry: QuizAttempt = {
  ...fresh,
  id: 'a2',
  retryOf: 'a1',
  total: 1,
  items: [{ ...item1, id: 'it-9' }],
};

const deck: Deck = {
  id: 'd1',
  name: 'Revisão',
  totalCards: 0,
  newCards: 0,
  dueCards: 0,
  newToday: 0,
  dueToday: 0,
};

function setup(handlers: Parameters<typeof mockApi>[0], path = '/flashcards/quiz/a1') {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: true });
  const fetchMock = mockApi({
    'GET /api/ai/usage': () => jsonResponse(404, { code: 'NOT_FOUND' }),
    'GET /api/ai/material/config': () =>
      jsonResponse(200, {
        maxBytes: 1,
        maxPages: 1,
        types: ['pdf'],
        retention: 'none',
        cost: 1,
        maxFlashcards: 30,
        maxQuestions: 20,
      }),
    'GET /api/flashcards/decks': () => jsonResponse(200, [deck]),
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

describe('Questionário', () => {
  it('uma questão por vez, com retorno imediato, até o resultado por tópico', async () => {
    let answers = 0;
    const { fetchMock, user } = setup({
      'GET /api/ai/quiz/attempts/a1': () => jsonResponse(200, fresh),
      'POST /api/ai/quiz/attempts/a1/answers': () =>
        jsonResponse(200, ++answers === 1 ? afterFirst : done),
      'POST /api/ai/quiz/questions/q-1/report': () => new Response(null, { status: 204 }),
    });

    expect(await screen.findByText('Questão 1 de 2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Enunciado 1' })).toBeTruthy();
    // Só a questão atual aparece.
    expect(screen.queryByText('Enunciado 2')).toBeNull();
    const confirm = screen.getByRole('button', { name: 'Responder' });
    expect(confirm).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('radio', { name: /Q1 errada/ }));
    await user.click(confirm);

    // Correção pelo id da alternativa (não pela posição).
    const sent = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/quiz/attempts/a1/answers')[0]![1]!.body),
    );
    expect(sent).toEqual({ itemId: 'it-1', optionId: 'Q1-x' });

    const feedback = await screen.findByRole('status', { name: '' });
    expect(within(feedback).getByText('Errado')).toBeTruthy();
    expect(within(feedback).getByText('Resposta correta: Q1 certa')).toBeTruthy();
    expect(within(feedback).getByText('Explicação 1')).toBeTruthy();
    expect(within(feedback).getByText('Fonte: slides.pptx · slide 5')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: '1 de 2 questões respondidas' })).toBeTruthy();

    // "Questão com erro".
    await user.click(within(feedback).getByRole('button', { name: 'Marcar questão com erro' }));
    expect(await screen.findByText('Questão marcada com erro. Obrigado!')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Próxima questão' }));
    expect(await screen.findByText('Questão 2 de 2')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /Q2 certa/ }));
    await user.click(screen.getByRole('button', { name: 'Responder' }));
    expect(await screen.findByText('Certo!')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ver resultado' }));

    // Resultado: nota, acertos por tópico e a questão errada.
    expect(await screen.findByText('50%')).toBeTruthy();
    expect(screen.getByText('1 de 2 acertos')).toBeTruthy();
    const topics = screen.getByRole('region', { name: 'Acertos por tópico' });
    expect(within(topics).getByRole('progressbar', { name: 'Ética: 0% de acerto' })).toBeTruthy();
    expect(within(topics).getByRole('progressbar', { name: 'Leis: 100% de acerto' })).toBeTruthy();
    const wrong = screen.getByRole('region', { name: 'Questões que você errou' });
    expect(within(wrong).getByText('Enunciado 1')).toBeTruthy();
    expect(within(wrong).getByText('Sua resposta: Q1 errada')).toBeTruthy();
    expect(screen.getByText(/não usam IA/)).toBeTruthy();
  });

  it('refazer os erros e criar flashcards dos erros sem IA', async () => {
    const { fetchMock, user } = setup({
      'GET /api/ai/quiz/attempts/a1': () => jsonResponse(200, done),
      'POST /api/ai/quiz/attempts/a1/flashcards': () =>
        jsonResponse(201, { deckId: 'd1', created: 1 }),
      'POST /api/ai/quiz/attempts/a1/retry': () => jsonResponse(201, retry),
      'GET /api/ai/quiz/attempts/a2': () => jsonResponse(200, retry),
    });
    await screen.findByText('50%');

    const cards = screen.getByRole('region', { name: 'Criar flashcards dos meus erros' });
    await within(cards).findByRole('option', { name: 'Revisão' });
    await user.selectOptions(within(cards).getByLabelText('Deck'), 'd1');
    await user.click(within(cards).getByRole('button', { name: 'Criar cartas' }));
    expect(await screen.findByText('1 carta criada no deck.')).toBeTruthy();
    const body = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/quiz/attempts/a1/flashcards')[0]![1]!.body),
    );
    expect(body).toEqual({ deckId: 'd1' });

    await user.click(screen.getByRole('button', { name: 'Refazer só as que errei' }));
    expect(await screen.findByText('Questão 1 de 1')).toBeTruthy();
    expect(calls(fetchMock, 'POST', '/api/ai/quiz/attempts/a1/retry')).toHaveLength(1);
    // Nenhuma geração nova.
    expect(calls(fetchMock, 'POST', '/api/ai/material/analyze')).toHaveLength(0);
    expect(calls(fetchMock, 'POST', '/api/ai/material/generate')).toHaveLength(0);
  });

  it('histórico com data e nota; revisar não chama a IA', async () => {
    setup(
      {
        'GET /api/ai/quiz/attempts': () =>
          jsonResponse(200, {
            items: [
              { ...done, items: undefined, byTopic: undefined },
              { ...afterFirst, id: 'a3', items: undefined, byTopic: undefined },
            ],
            page: 0,
            size: 20,
            totalElements: 2,
            totalPages: 1,
            hasNext: false,
          }),
      },
      '/flashcards/quiz',
    );
    expect(await screen.findByText('50%')).toBeTruthy();
    expect(screen.getByText('Em andamento: 1 de 2')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Abrir questionário de/ })).toHaveLength(2);
  });

  it('sem IA na conta, a tela avisa e não chama nada', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: false });
    const fetchMock = mockApi({});
    renderWithProviders(routes, { initialEntries: ['/flashcards/quiz/a1'] });
    expect(await screen.findByText('IA indisponível')).toBeTruthy();
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/ai/'))).toHaveLength(0),
    );
  });
});
