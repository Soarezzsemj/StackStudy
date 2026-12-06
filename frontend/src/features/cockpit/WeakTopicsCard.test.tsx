import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { WeakTopicsResult } from '@/lib/api/quiz';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { WeakTopicsCard } from './WeakTopicsCard';

// Cartão "Tópicos fracos" do Cockpit (Fase 20).

const data: WeakTopicsResult = {
  minAnswers: 8,
  hasAnswers: true,
  items: [
    {
      subjectId: 's1',
      subjectName: 'Química',
      subjectColor: '#6aa7ff',
      topic: 'Ligações químicas',
      answers: 8,
      correct: 2,
      accuracyPercent: 25,
      questionCount: 4,
      tag: 'ligacoes-quimicas',
      cardCount: 3,
      deckId: 'd1',
    },
    {
      topic: 'Genética',
      answers: 10,
      correct: 6,
      accuracyPercent: 60,
      questionCount: 5,
      tag: 'genetica',
      cardCount: 0,
    },
  ],
};

function setup(ai: boolean, handlers: Parameters<typeof mockApi>[0] = {}) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: ai });
  const fetchMock = mockApi(handlers);
  const utils = renderWithProviders(
    [
      { path: '/', element: <WeakTopicsCard /> },
      { path: '/quizzes/:id/play', element: <p>tela do questionário</p> },
    ],
    { initialEntries: ['/'] },
  );
  return { ...utils, fetchMock };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('WeakTopicsCard', () => {
  it('mostra os tópicos com matéria, acerto e respostas, e as ações', async () => {
    setup(true, { 'GET /api/ai/quiz/weak-topics': () => jsonResponse(200, data) });
    expect(await screen.findByText('Ligações químicas')).toBeInTheDocument();
    expect(screen.getByText('Química')).toBeInTheDocument();
    expect(screen.getByText('25% de acerto · 8 respostas')).toBeInTheDocument();
    expect(screen.getByText('Sem matéria')).toBeInTheDocument();
    // "Estudar este tópico" só quando há cartas; abre o deck buscando a tag.
    const study = screen.getAllByRole('link', { name: 'Estudar este tópico' });
    expect(study).toHaveLength(1);
    expect(study[0]).toHaveAttribute('href', '/flashcards/decks/d1?q=ligacoes-quimicas');
    expect(screen.getAllByRole('button', { name: 'Refazer questões deste tópico' })).toHaveLength(
      2,
    );
  });

  it('refazer as questões do tópico abre o questionário (sem IA)', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup(true, {
      'GET /api/ai/quiz/weak-topics': () => jsonResponse(200, data),
      'POST /api/ai/quiz/topics/retry': () =>
        jsonResponse(201, {
          id: 'a1',
          quizId: 'z1',
          elapsedSeconds: 0,
          createdAt: '2026-11-30T10:00:00Z',
          total: 4,
          answered: 0,
          correct: 0,
          items: [],
          byTopic: [],
        }),
    });
    const buttons = await screen.findAllByRole('button', { name: 'Refazer questões deste tópico' });
    await user.click(buttons[0]!);
    expect(await screen.findByText('tela do questionário')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/topics/retry'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({
      topic: 'Ligações químicas',
      subjectId: 's1',
    });
  });

  it('sem dados: estado vazio explica quando aparece', async () => {
    setup(true, {
      'GET /api/ai/quiz/weak-topics': () =>
        jsonResponse(200, { minAnswers: 8, hasAnswers: false, items: [] }),
    });
    expect(
      await screen.findByText(
        'Aparece depois de alguns questionários: cada tópico precisa de pelo menos 8 respostas.',
      ),
    ).toBeInTheDocument();
  });

  it('sem IA para o usuário o cartão não aparece nem consulta', async () => {
    const { fetchMock, container } = setup(false);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('weak-topics'))).toBe(false);
  });
});
