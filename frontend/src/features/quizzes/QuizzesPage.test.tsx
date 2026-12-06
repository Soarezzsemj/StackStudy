import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { attemptOf, card, openItem } from './testData';

// Lista de Questionários (Fase 27): números do mês, filtro por matéria, cartões e estados.

const quizzes = [
  card({
    id: 'z1',
    title: 'Biologia celular',
    lastAttempt: {
      id: 'a9',
      finishedAt: '2026-12-02T10:00:00Z',
      total: 5,
      correct: 4,
      scorePercent: 80,
    },
  }),
  card({
    id: 'z2',
    title: 'Direito civil',
    subjectId: 's2',
    subjectName: 'Direito',
    origin: 'MANUAL',
    questionCount: 3,
  }),
];

function setup(handlers: Parameters<typeof mockApi>[0] = {}) {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/quizzes': () => jsonResponse(200, quizzes),
    'GET /api/quizzes/stats': () =>
      jsonResponse(200, { answeredThisMonth: 12, accuracyPercent: 75, toReview: 2 }),
    ...handlers,
  });
  renderWithProviders(routes, { initialEntries: ['/quizzes'] });
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Questionários: lista', () => {
  it('mostra os números, os cartões e filtra por matéria', async () => {
    const { user } = setup();
    expect(await screen.findByRole('heading', { name: 'Questionários', level: 1 })).toBeTruthy();
    const stats = await screen.findByRole('region', { name: 'Resumo do mês' });
    expect(within(stats).getByText('12')).toBeTruthy();
    expect(within(stats).getByText('75')).toBeTruthy();
    expect(within(stats).getByText('Questões para revisar')).toBeTruthy();

    expect(await screen.findByText('Biologia celular')).toBeTruthy();
    expect(screen.getByText('Direito civil')).toBeTruthy();
    // Origem, contagem e última tentativa (ou "Ainda sem tentativa").
    expect(screen.getByText('IA')).toBeTruthy();
    expect(screen.getByText('Manual')).toBeTruthy();
    expect(screen.getByText('5 questões')).toBeTruthy();
    expect(screen.getByText('80%')).toBeTruthy();
    expect(screen.getByText('Ainda sem tentativa')).toBeTruthy();
    // Botões por estado: "Tentar de novo" + "Ver resultado" / "Começar".
    expect(screen.getByRole('link', { name: 'Tentar de novo: Biologia celular' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver resultado: Biologia celular' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Começar: Direito civil' })).toBeTruthy();

    const filter = screen.getByRole('group', { name: 'Filtrar por matéria' });
    await user.click(within(filter).getByRole('button', { name: 'Direito' }));
    expect(screen.queryByText('Biologia celular')).toBeNull();
    expect(screen.getByText('Direito civil')).toBeTruthy();
    await user.click(within(filter).getByRole('button', { name: 'Todas' }));
    expect(screen.getByText('Biologia celular')).toBeTruthy();
  });

  it('esconde o acerto médio quando não dá para calcular', async () => {
    setup({
      'GET /api/quizzes/stats': () => jsonResponse(200, { answeredThisMonth: 0, toReview: 0 }),
    });
    const stats = await screen.findByRole('region', { name: 'Resumo do mês' });
    expect(within(stats).queryByText('Acerto médio')).toBeNull();
    expect(within(stats).getByText('Respondidas no mês')).toBeTruthy();
    // Sem erros para revisar, o botão do topo some.
    expect(screen.queryByRole('button', { name: /Revisar erros/ })).toBeNull();
  });

  it('estado vazio chama para criar o primeiro', async () => {
    setup({ 'GET /api/quizzes': () => jsonResponse(200, []) });
    expect(await screen.findByText('Nenhum questionário ainda')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Criar o primeiro questionário' })).toBeTruthy();
  });

  it('erro ao carregar mostra a mensagem e o botão de tentar de novo', async () => {
    setup({ 'GET /api/quizzes': () => jsonResponse(500, { code: 'INTERNAL', message: 'x' }) });
    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
  });

  it('"Revisar erros" abre uma tentativa nova com as questões erradas', async () => {
    const review = attemptOf({ id: 'r1', items: [openItem(1)] });
    const { user } = setup({
      'POST /api/quizzes/review-errors': () => jsonResponse(201, review),
      'GET /api/quizzes/attempts/r1': () => jsonResponse(200, review),
    });
    await user.click(await screen.findByRole('button', { name: 'Revisar erros (2)' }));
    expect(await screen.findByText('1 / 1')).toBeTruthy();
  });
});
