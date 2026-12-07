import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { card } from './testData';

// Criar (Fase 27): escrever à mão (sem IA) e o caminho com IA (aviso de custo e atalho).

const subject = {
  id: 's1',
  semesterId: 'se1',
  name: 'Biologia',
  credits: 4,
  color: '#6aa7ff',
  status: 'ACTIVE',
  pendingTasks: 0,
};

function setup(handlers: Parameters<typeof mockApi>[0] = {}, ai = false) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: ai });
  const fetchMock = mockApi({
    'GET /api/subjects': () => jsonResponse(200, [subject]),
    ...handlers,
  });
  renderWithProviders(routes, { initialEntries: ['/quizzes/new'] });
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Questionários: criar', () => {
  it('escreve à mão, valida e salva sem usar a IA', async () => {
    const { fetchMock, user } = setup({
      'POST /api/quizzes': () => jsonResponse(201, card({ id: 'z9', title: 'Meu quiz' })),
      'GET /api/quizzes/z9': () => jsonResponse(200, card({ id: 'z9', title: 'Meu quiz' })),
      'GET /api/quizzes/z9/attempts': () => jsonResponse(200, []),
    });
    expect(await screen.findByRole('heading', { name: 'Escrever à mão' })).toBeTruthy();

    // Tentar salvar vazio mostra o que falta e não envia nada.
    await user.click(screen.getByRole('button', { name: 'Salvar questionário' }));
    expect(await screen.findByText('Dê um título ao questionário.')).toBeTruthy();
    expect(screen.getByText('Escreva o enunciado.')).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([u, i]) => i?.method === 'POST' && !String(u).includes('/notifications/'),
      ),
    ).toBe(false);

    await user.type(screen.getByLabelText('Título'), 'Meu quiz');
    await user.selectOptions(screen.getByLabelText('Matéria'), 's1');
    await user.type(screen.getByLabelText('Enunciado'), 'Quanto é 1 + 1?');
    for (const [letter, text] of [
      ['A', '1'],
      ['B', '2'],
      ['C', '3'],
      ['D', '4'],
    ] as const) {
      await user.type(screen.getByLabelText(`Alternativa ${letter}`), text);
    }
    await user.click(screen.getByLabelText('Alternativa B é a correta'));
    await user.type(screen.getByLabelText(/Explicação/), 'Soma simples.');

    // Segunda questão, depois reordena e remove.
    await user.click(screen.getByRole('button', { name: 'Adicionar questão' }));
    expect(screen.getByRole('heading', { name: 'Questão 2' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remover a questão 2' }));
    expect(screen.queryByRole('heading', { name: 'Questão 2' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Salvar questionário' }));
    expect(await screen.findByRole('heading', { name: 'Meu quiz', level: 1 })).toBeTruthy();
    const call = fetchMock.mock.calls.find(
      ([u, i]) => String(u).split('?')[0] === '/api/quizzes' && i?.method === 'POST',
    );
    expect(JSON.parse(String(call![1]!.body))).toEqual({
      title: 'Meu quiz',
      subjectId: 's1',
      questions: [
        {
          statement: 'Quanto é 1 + 1?',
          options: ['1', '2', '3', '4'],
          correctIndex: 1,
          explanation: 'Soma simples.',
        },
      ],
    });
    // Nada de IA: nenhuma chamada a /api/ai.
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/ai/'))).toBe(false);
  });

  it('recusa alternativas repetidas e exige marcar a correta', async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText('Título'), 'T');
    await user.type(screen.getByLabelText('Enunciado'), 'Pergunta');
    await user.type(screen.getByLabelText('Alternativa A'), 'Igual');
    await user.type(screen.getByLabelText('Alternativa B'), 'igual');
    await user.type(screen.getByLabelText('Alternativa C'), 'C');
    await user.type(screen.getByLabelText('Alternativa D'), 'D');
    await user.click(screen.getByRole('button', { name: 'Salvar questionário' }));
    expect(await screen.findByText('Preencha as 4 alternativas, todas diferentes.')).toBeTruthy();
    expect(screen.getByText('Marque a alternativa correta.')).toBeTruthy();
  });

  it('com IA mostra o custo e o que resta, e leva ao envio do material com a escolha', async () => {
    const { user } = setup(
      {
        'GET /api/ai/usage': () =>
          jsonResponse(200, {
            enabled: true,
            available: true,
            plan: 'FREE',
            used: 4,
            limit: 10,
            remaining: 6,
            periodStart: '2026-12-01',
            renewsAt: '2027-01-01T03:00:00Z',
            timeZone: 'America/Sao_Paulo',
            costs: { FLASHCARDS: 1, QUIZ: 1, NOTE_SUMMARY: 1, STUDY_PLAN: 3 },
            consent: { accepted: true },
          }),
        'GET /api/ai/consent': () => jsonResponse(404, { code: 'NOT_FOUND' }),
        'GET /api/ai/material/config': () => jsonResponse(404, { code: 'NOT_FOUND' }),
      },
      true,
    );
    await user.click(await screen.findByRole('button', { name: 'Do meu material, com IA' }));
    expect(
      await screen.findByText(
        'Gerar usa 1 geração do seu limite mensal. Restam 6 de 10. Se falhar, nada é descontado.',
      ),
    ).toBeTruthy();
    const count = screen.getByRole('group', { name: 'Quantidade de questões' });
    await user.click(within(count).getByRole('button', { name: '20' }));
    expect(within(count).getByRole('button', { name: '20' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Continuar para o material' }));
    // Segue para a tela de Estudo com IA (que lê a escolha pelo state da navegação).
    expect(await screen.findByRole('heading', { name: 'Do material ao estudo' })).toBeTruthy();
  });

  it('com a IA desligada, a opção de IA explica e não oferece o botão', async () => {
    const { user } = setup({}, false);
    await user.click(await screen.findByRole('button', { name: 'Do meu material, com IA' }));
    expect(screen.queryByRole('button', { name: 'Continuar para o material' })).toBeNull();
  });
});
