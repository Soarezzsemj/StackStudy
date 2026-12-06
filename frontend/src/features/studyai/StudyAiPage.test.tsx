import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { AiConsent, AiUsage } from '@/lib/api/ai';
import type { Deck } from '@/lib/api/flashcards';
import type { AnalyzeResult, GenerateResult, MaterialConfig } from '@/lib/api/material';
import type { QuizAttempt } from '@/lib/api/quiz';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Estudo com IA (Fase 19): enviar, escolher tópicos, gerar, revisar e salvar.

const usage: AiUsage = {
  enabled: true,
  available: true,
  plan: 'FREE',
  used: 3,
  limit: 10,
  remaining: 7,
  periodStart: '2026-11-01',
  renewsAt: '2026-12-01T03:00:00Z',
  timeZone: 'America/Sao_Paulo',
  costs: { FLASHCARDS: 1, QUIZ: 1, NOTE_SUMMARY: 1, STUDY_PLAN: 3 },
  consent: { version: '0.1', accepted: true, acceptedVersion: '0.1' },
};

const consent = (accepted: boolean): AiConsent => ({
  version: '0.1',
  text: '# Uso de IA\n\nTexto.',
  draft: false,
  status: { version: '0.1', accepted },
});

const config: MaterialConfig = {
  maxBytes: 5 * 1024 * 1024,
  maxPages: 20,
  types: ['pdf', 'pptx', 'docx'],
  retention: 'none',
  cost: 1,
  maxFlashcards: 30,
  maxQuestions: 20,
};

const deck: Deck = {
  id: 'd1',
  name: 'Biologia',
  totalCards: 0,
  newCards: 0,
  dueCards: 0,
  newToday: 0,
  dueToday: 0,
};

const analysis: AnalyzeResult = {
  ticket: 'ticket-1',
  fileName: 'aula.pdf',
  kind: 'PDF',
  sourceKind: 'PAGE',
  pageCount: 3,
  topics: ['Fotossíntese', 'Respiração celular', 'Revisão'],
  expiresInSeconds: 1800,
  usage: { used: 4, limit: 10, remaining: 6, renewsAt: '2026-12-01T03:00:00Z' },
};

const generated: GenerateResult = {
  kind: 'PDF',
  sourceKind: 'PAGE',
  fileName: 'aula.pdf',
  flashcards: [
    {
      front: 'O que é fotossíntese?',
      back: 'Produção de energia pela luz.',
      topic: 'Fotossíntese',
      source: 2,
    },
    { front: 'Onde ocorre?', back: 'Nos cloroplastos.', topic: 'Fotossíntese', source: 3 },
  ],
  questions: [
    {
      statement: 'Qual organela faz a respiração celular?',
      options: ['Mitocôndria', 'Ribossomo', 'Núcleo', 'Lisossomo'],
      correctIndex: 0,
      explanation: 'A mitocôndria produz ATP.',
      topic: 'Respiração celular',
      source: 1,
      difficulty: 'MEDIUM',
    },
  ],
  discardedFlashcards: 1,
  discardedQuestions: 0,
  usage: { used: 4, limit: 10, remaining: 6, renewsAt: '2026-12-01T03:00:00Z' },
};

const attempt: QuizAttempt = {
  id: 'att-1',
  createdAt: '2026-11-30T12:00:00Z',
  quizId: 'z1',
  elapsedSeconds: 0,
  total: 1,
  answered: 0,
  correct: 0,
  items: [
    {
      id: 'it-1',
      position: 1,
      questionId: 'q-1',
      statement: 'Qual organela faz a respiração celular?',
      topic: 'Respiração celular',
      difficulty: 'MEDIUM',
      options: [
        { id: 'o-3', text: 'Núcleo' },
        { id: 'o-1', text: 'Mitocôndria' },
        { id: 'o-2', text: 'Ribossomo' },
        { id: 'o-4', text: 'Lisossomo' },
      ],
      answered: false,
      reported: false,
      flagged: false,
    },
  ],
  byTopic: [],
};

function setup(handlers: Parameters<typeof mockApi>[0] = {}, accepted = true) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: true });
  const fetchMock = mockApi({
    'GET /api/ai/usage': () => jsonResponse(200, usage),
    'GET /api/ai/consent': () => jsonResponse(200, consent(accepted)),
    'GET /api/ai/material/config': () => jsonResponse(200, config),
    'GET /api/flashcards/decks': () => jsonResponse(200, [deck]),
    'POST /api/ai/material/analyze': () => jsonResponse(200, analysis),
    'POST /api/ai/material/generate': () => jsonResponse(200, generated),
    'POST /api/ai/material/cards': () => jsonResponse(201, { deckId: 'd1', created: 1 }),
    'POST /api/ai/quiz/questions': () =>
      jsonResponse(201, [{ id: 'q-1', correctOptionId: 'o-1', quizId: 'z1' }]),
    'POST /api/quizzes/z1/attempts': () => jsonResponse(201, attempt),
    'GET /api/quizzes/attempts/att-1': () => jsonResponse(200, attempt),
    ...handlers,
  });
  renderWithProviders(routes, { initialEntries: ['/flashcards/ia'] });
  return { fetchMock, user: userEvent.setup() };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).split('?')[0] === path && (init?.method ?? 'GET') === method,
  );
}

const pdf = () => new File(['%PDF-1.7 conteudo'], 'aula.pdf', { type: 'application/pdf' });

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Estudo com IA', () => {
  it('fluxo completo: enviar, escolher tópicos, gerar, revisar e adicionar ao deck', async () => {
    const { fetchMock, user } = setup();
    await screen.findByRole('heading', { name: 'Do material ao estudo' });
    // Medidor do mês e aviso de direitos autorais.
    expect(await screen.findByText('3 de 10 gerações')).toBeTruthy();
    expect(screen.getByText(/Use só material que você pode usar para estudar/)).toBeTruthy();

    await user.upload(screen.getByLabelText('Arquivo do material'), pdf());
    expect(screen.getByText('pronto para ler')).toBeTruthy();
    // Custo antes de usar.
    expect(screen.getByText(/Ler e gerar contam como uma geração \(usa 1 de 10\)/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Ler material/ }));

    expect(await screen.findByText('lido · 3 páginas')).toBeTruthy();
    const analyze = calls(fetchMock, 'POST', '/api/ai/material/analyze')[0]!;
    // O arquivo vai cru, com o nome no cabeçalho.
    expect(analyze[1]!.body).toBeInstanceOf(File);
    expect((analyze[1]!.headers as Record<string, string>)['X-File-Name']).toBe('aula.pdf');
    expect((analyze[1]!.headers as Record<string, string>)['Content-Type']).toBe(
      'application/octet-stream',
    );

    // Desmarca o tópico que não cai na prova e escolhe o deck.
    await user.click(screen.getByRole('checkbox', { name: 'Revisão' }));
    await user.selectOptions(screen.getByLabelText('Matéria e deck'), 'd1');
    await user.click(screen.getByRole('button', { name: 'Básico' }));
    const generate = screen.getByRole('button', { name: 'Gerar com IA (usa 1 de 10)' });
    await user.click(generate);

    const review = await screen.findByRole('list', { name: 'Flashcards gerados' });
    const sent = new URL(
      String(calls(fetchMock, 'POST', '/api/ai/material/generate')[0]![0]),
      'http://x',
    );
    expect(sent.searchParams.get('ticket')).toBe('ticket-1');
    expect(sent.searchParams.getAll('topics')).toEqual(['Fotossíntese', 'Respiração celular']);
    expect(sent.searchParams.get('difficulty')).toBe('BASIC');
    expect(sent.searchParams.get('flashcards')).toBe('10');
    expect(sent.searchParams.get('questions')).toBe('5');

    // Cada item mostra a fonte; aviso fixo de que a IA pode errar; descartados informados.
    expect(within(review).getByText('O que é fotossíntese?')).toBeTruthy();
    expect(within(review).getByText('Fonte: aula.pdf · pág. 2')).toBeTruthy();
    expect(screen.getByText(/A IA pode errar. Revise antes de estudar/)).toBeTruthy();
    expect(screen.getByText(/1 item foi descartado/)).toBeTruthy();

    // Edita uma carta e desmarca a outra.
    await user.click(within(review).getAllByRole('button', { name: 'Editar' })[0]!);
    const front = within(review).getByLabelText('Frente');
    await user.clear(front);
    await user.type(front, 'Defina fotossíntese');
    await user.click(within(review).getAllByRole('checkbox', { name: 'Incluir este item' })[1]!);

    await user.click(screen.getByRole('button', { name: 'Adicionar 1 carta ao deck' }));
    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/ai/material/cards')).toHaveLength(1));
    const body = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/material/cards')[0]![1]!.body),
    );
    expect(body.deckId).toBe('d1');
    expect(body.cards).toEqual([
      {
        front: 'Defina fotossíntese',
        back: 'Produção de energia pela luz.\n\nFonte: aula.pdf · pág. 2',
        topic: 'Fotossíntese',
      },
    ]);
    expect(await screen.findByText('1 carta adicionada ao deck.')).toBeTruthy();
  });

  it('salva as questões e abre o questionário', async () => {
    const { fetchMock, user } = setup();
    await user.upload(await screen.findByLabelText('Arquivo do material'), pdf());
    await user.click(screen.getByRole('button', { name: /Ler material/ }));
    await user.click(await screen.findByRole('button', { name: /Gerar com IA/ }));
    await user.click(await screen.findByRole('button', { name: 'Questões (1)' }));
    const list = screen.getByRole('list', { name: 'Questões geradas' });
    expect(within(list).getByText('Qual organela faz a respiração celular?')).toBeTruthy();
    expect(within(list).getByText('Fonte: aula.pdf · pág. 1')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Fazer questionário' }));
    expect(await screen.findByText('1 / 1')).toBeTruthy();
    const saved = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/quiz/questions')[0]![1]!.body),
    );
    expect(saved.materialName).toBe('aula.pdf');
    expect(saved.questions[0]).toMatchObject({
      correctIndex: 0,
      sourceKind: 'PAGE',
      sourceNumber: 1,
      topic: 'Respiração celular',
    });
    // O questionário salvo (z1) é o que começa: uma tentativa nova, pela área de Questionários.
    expect(calls(fetchMock, 'POST', '/api/quizzes/z1/attempts')).toHaveLength(1);
  });

  it('erro da IA aparece sem perder o material lido', async () => {
    const { user } = setup({
      'POST /api/ai/material/generate': () =>
        jsonResponse(502, { code: 'AI_TOO_FEW_ITEMS', message: 'x', details: [] }),
    });
    await user.upload(await screen.findByLabelText('Arquivo do material'), pdf());
    await user.click(screen.getByRole('button', { name: /Ler material/ }));
    await user.click(await screen.findByRole('button', { name: /Gerar com IA/ }));
    expect(await screen.findByText(/A IA devolveu poucos itens válidos/)).toBeTruthy();
    expect(screen.getByText('lido · 3 páginas')).toBeTruthy();
  });

  it('ticket vencido pede para ler de novo', async () => {
    const { fetchMock, user } = setup({
      'POST /api/ai/material/generate': () =>
        jsonResponse(409, { code: 'MATERIAL_TICKET_INVALID', message: 'x', details: [] }),
    });
    await user.upload(await screen.findByLabelText('Arquivo do material'), pdf());
    await user.click(screen.getByRole('button', { name: /Ler material/ }));
    await user.click(await screen.findByRole('button', { name: /Gerar com IA/ }));
    await user.click(await screen.findByRole('button', { name: 'Ler o material de novo' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'POST', '/api/ai/material/analyze')).toHaveLength(2),
    );
  });

  it('arquivo acima do limite do plano é recusado antes de enviar', async () => {
    const { fetchMock, user } = setup();
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'grande.pdf', {
      type: 'application/pdf',
    });
    await user.upload(await screen.findByLabelText('Arquivo do material'), big);
    expect((await screen.findByRole('alert')).textContent).toContain('limite do seu plano');
    expect(screen.queryByRole('button', { name: /Ler material/ })).toBeNull();
    expect(calls(fetchMock, 'POST', '/api/ai/material/analyze')).toHaveLength(0);
  });

  it('sem consentimento, mostra o texto para aceitar antes de enviar', async () => {
    setup({}, false);
    expect(await screen.findByRole('heading', { name: 'Antes de começar' })).toBeTruthy();
    expect(screen.queryByLabelText('Arquivo do material')).toBeNull();
  });

  it('a tela de Flashcards leva à criação com IA só com a IA ligada', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: true });
    mockApi({
      'GET /api/flashcards/decks': () => jsonResponse(200, []),
      'GET /api/flashcards/stats': () =>
        jsonResponse(200, {
          today: '2026-11-30',
          timeZone: 'UTC',
          newCards: 0,
          learningCards: 0,
          matureCards: 0,
          reviews30d: 0,
          correct30d: 0,
          accuracyPct: 0,
          reviewsByDay: [],
          forecast: [],
        }),
      'GET /api/ai/usage': () => jsonResponse(200, usage),
    });
    renderWithProviders(routes, { initialEntries: ['/flashcards'] });
    const link = await screen.findByRole('link', { name: 'Criar com IA' });
    expect(link.getAttribute('href')).toBe('/flashcards/ia');
  });
});
