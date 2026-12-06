import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { QuizAttempt } from '@/lib/api/quiz';
import type { QuizCard } from '@/lib/api/quizzes';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { answeredItem, attemptOf, card, openItem } from './testData';

// Fluxo completo (Fase 27) contra um servidor falso com estado: criar à mão, lista, responder
// (um erro), resultado, "refazer só os erros", e a navegação do menu e dos endereços antigos.

function fakeServer() {
  const quizzes: QuizCard[] = [];
  const attempts = new Map<string, QuizAttempt>();
  let seq = 0;
  const handlers: Parameters<typeof mockApi>[0] = {
    'GET /api/quizzes': () => jsonResponse(200, quizzes),
    'GET /api/quizzes/stats': () => jsonResponse(200, { answeredThisMonth: 0, toReview: 0 }),
    'POST /api/quizzes': (init) => {
      const body = JSON.parse(String(init?.body));
      const created = card({
        id: 'z1',
        title: body.title,
        origin: 'MANUAL',
        questionCount: body.questions.length,
        subjectId: undefined,
        subjectName: undefined,
      });
      quizzes.push(created);
      return jsonResponse(201, created);
    },
    'GET /api/quizzes/z1': () => jsonResponse(200, quizzes[0]),
    'GET /api/quizzes/z1/attempts': () => jsonResponse(200, [...attempts.values()]),
    'POST /api/quizzes/z1/attempts': () => {
      const a = attemptOf({
        id: `a${++seq}`,
        quizTitle: quizzes[0]?.title,
        items: [openItem(1), openItem(2)],
      });
      attempts.set(a.id, a);
      return jsonResponse(201, a);
    },
    'POST /api/quizzes/attempts/a1/answers': (init) => {
      const { itemId, optionId } = JSON.parse(String(init?.body));
      const a = attempts.get('a1')!;
      const items = a.items.map((i) => (i.id === itemId ? answeredItem(i, optionId) : i));
      const answered = items.filter((i) => i.answered).length;
      const next: QuizAttempt = {
        ...a,
        items,
        answered,
        correct: items.filter((i) => i.correct).length,
        ...(answered === items.length
          ? {
              finishedAt: '2026-12-01T12:05:00Z',
              scorePercent: Math.round(
                (100 * items.filter((i) => i.correct).length) / items.length,
              ),
            }
          : {}),
      };
      attempts.set('a1', next);
      return jsonResponse(200, next);
    },
    'GET /api/quizzes/attempts/a1': () => jsonResponse(200, attempts.get('a1')),
    'POST /api/quizzes/attempts/a1/retry': () => {
      const wrong = attempts.get('a1')!.items.filter((i) => i.correct === false);
      const a = attemptOf({
        id: 'a2',
        retryOf: 'a1',
        items: wrong.map((i) => openItem(i.position)),
      });
      attempts.set('a2', a);
      return jsonResponse(201, a);
    },
    'GET /api/quizzes/attempts/a2': () => jsonResponse(200, attempts.get('a2')),
  };
  return handlers;
}

function setup(path: string, extra: Parameters<typeof mockApi>[0] = {}) {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({ ...fakeServer(), ...extra });
  renderWithProviders(routes, { initialEntries: [path] });
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Questionários: fluxo completo', () => {
  it('cria à mão, responde errando uma, vê o resultado e refaz só o erro', async () => {
    const { user } = setup('/quizzes/new');
    await user.type(await screen.findByLabelText('Título'), 'Meu primeiro');
    // Duas questões simples.
    await user.click(screen.getByRole('button', { name: 'Adicionar questão' }));
    const statements = screen.getAllByLabelText('Enunciado');
    await user.type(statements[0]!, 'Pergunta 1');
    await user.type(statements[1]!, 'Pergunta 2');
    for (const letter of ['A', 'B', 'C', 'D']) {
      const fields = screen.getAllByLabelText(`Alternativa ${letter}`);
      await user.type(fields[0]!, `x${letter}`);
      await user.type(fields[1]!, `y${letter}`);
    }
    for (const radio of screen.getAllByLabelText('Alternativa A é a correta')) {
      await user.click(radio);
    }
    await user.click(screen.getByRole('button', { name: 'Salvar questionário' }));

    // Detalhe do questionário criado → lista mostra o cartão.
    expect(await screen.findByRole('heading', { name: 'Meu primeiro', level: 1 })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Voltar aos questionários' }));
    expect(await screen.findByText('2 questões')).toBeTruthy();
    expect(screen.getByText('Manual')).toBeTruthy();

    // Responde: a 1ª errada, a 2ª certa.
    await user.click(screen.getByRole('link', { name: 'Começar: Meu primeiro' }));
    expect(await screen.findByText('1 / 2')).toBeTruthy();
    await user.click(screen.getByLabelText(/Q1 errada/));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Errado')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Próxima' }));
    await user.click(await screen.findByLabelText(/Q2 certa/));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Certo!')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ver resultado' }));

    // Resultado: 50%, 1 de 2, e refazer só o erro.
    expect(await screen.findByText('50%')).toBeTruthy();
    expect(screen.getByText('1 de 2 corretas')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Refazer só os erros (1)' }));
    expect(await screen.findByText('1 / 1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Enunciado 1' })).toBeTruthy();
  });

  it('o menu mostra Questionários entre Flashcards e Cadernos', async () => {
    setup('/quizzes');
    const nav = (await screen.findAllByRole('navigation', { name: 'Navegação principal' }))[0]!;
    const names = within(nav)
      .getAllByRole('link')
      .map((l) => l.getAttribute('aria-label') ?? l.textContent ?? '');
    const flash = names.indexOf('Flashcards');
    expect(flash).toBeGreaterThanOrEqual(0);
    expect(names[flash + 1]).toBe('Questionários');
    expect(names[flash + 2]).toBe('Cadernos');
  });

  it('o Ctrl K encontra Questionários e navega', async () => {
    const { user } = setup('/');
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'Questionários');
    await user.click(await within(dialog).findByRole('option', { name: /Questionários/ }));
    expect(await screen.findByRole('heading', { name: 'Questionários', level: 1 })).toBeTruthy();
  });

  it('endereços antigos redirecionam: /flashcards/quiz e /flashcards/quiz/:id', async () => {
    const finished = attemptOf({
      id: 'old1',
      items: [answeredItem(openItem(1), 'Q1-c')],
      finishedAt: '2026-12-01T12:05:00Z',
      scorePercent: 100,
    });
    setup('/flashcards/quiz');
    expect(await screen.findByRole('heading', { name: 'Questionários', level: 1 })).toBeTruthy();
    cleanup();
    setup('/flashcards/quiz/old1', {
      'GET /api/quizzes/attempts/old1': () => jsonResponse(200, finished),
    });
    expect(await screen.findByText('100%')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Revisão questão a questão')).toBeTruthy());
  });
});
