import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { AiConsent } from '@/lib/api/ai';
import type { NoteAiConfig, NoteItems, NoteSummary } from '@/lib/api/noteAi';
import type { Note } from '@/lib/api/notes';
import { useAuthStore } from '@/stores/authStore';
import { emptyPage, jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// IA no caderno (Fase 20): resumo proposto (inserir, substituir, descartar), flashcards e
// questionário da nota, limite do plano e consentimento.

const BODY = 'Introdução.\n\n## Fotossíntese\nAs plantas produzem glicose.';

const note: Note = {
  id: 'n1',
  title: 'Biologia',
  bodyMd: BODY,
  tags: [],
  links: [],
  version: 4,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
};

const config: NoteAiConfig = {
  maxChars: 2000,
  summaryCost: 1,
  flashcardsCost: 1,
  quizCost: 1,
  maxFlashcards: 30,
  maxQuestions: 20,
};

const consent = (accepted: boolean): AiConsent => ({
  version: '0.1',
  text: '# Uso de IA\n\nTexto.',
  draft: false,
  status: { version: '0.1', accepted },
});

const usage = { used: 1, limit: 10, remaining: 9, renewsAt: '2026-12-01T03:00:00Z' };

const summary: NoteSummary = {
  noteId: 'n1',
  noteVersion: 4,
  fromSelection: false,
  points: [
    { text: 'Plantas fazem fotossíntese.', sources: [2] },
    { text: 'A glicose vem da luz.', sources: [1, 2] },
  ],
  sections: [
    { number: 1, heading: 'Biologia', excerpt: 'Introdução.' },
    { number: 2, heading: 'Fotossíntese', excerpt: 'As plantas produzem glicose.' },
  ],
  discarded: 0,
  usage,
};

const items: NoteItems = {
  noteId: 'n1',
  sourceKind: 'SECTION',
  fileName: 'Biologia',
  topics: ['Biologia', 'Fotossíntese'],
  flashcards: [
    {
      front: 'O que é fotossíntese?',
      back: 'Produção de glicose.',
      topic: 'Fotossíntese',
      source: 2,
    },
  ],
  questions: [],
  discardedFlashcards: 0,
  discardedQuestions: 0,
  sections: summary.sections,
  usage,
};

function setup(
  {
    ai = true,
    accepted = true,
    body = BODY,
  }: { ai?: boolean; accepted?: boolean; body?: string } = {},
  overrides: Parameters<typeof mockApi>[0] = {},
) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled: ai });
  const fetchMock = mockApi({
    'GET /api/notes': () => jsonResponse(200, emptyPage),
    'GET /api/notes/n1': () => jsonResponse(200, { ...note, bodyMd: body }),
    'GET /api/notes/config': () =>
      jsonResponse(200, {
        maxTitle: 200,
        maxBody: 200000,
        maxNotesPerUser: 2000,
        maxTags: 30,
        attachmentsEnabled: false,
        aiEnabled: true,
      }),
    'GET /api/ai/consent': () => jsonResponse(200, consent(accepted)),
    'GET /api/ai/usage': () => jsonResponse(404, { code: 'NOT_FOUND' }),
    'GET /api/ai/notes/config': () => jsonResponse(200, config),
    'POST /api/ai/notes/n1/summary': () => jsonResponse(200, summary),
    'PUT /api/notes/n1': (init) => {
      const b = JSON.parse(String(init?.body));
      return jsonResponse(200, { ...note, ...b, version: b.version + 1 });
    },
    ...overrides,
  });
  const utils = renderWithProviders(routes, { initialEntries: ['/notebooks/n1'] });
  return { ...utils, fetchMock };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).split('?')[0] === path,
  );
}

const panel = () => screen.getByRole('region', { name: 'IA nesta nota' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('IA no caderno', () => {
  it('resumo vira proposta: só entra na nota com "Inserir"; a fonte aparece', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup();
    await user.click(await screen.findByRole('button', { name: /Resumir em tópicos/ }));

    expect(await screen.findByText('Plantas fazem fotossíntese.')).toBeInTheDocument();
    expect(screen.getByText('A IA pode errar. Confira antes de usar.')).toBeInTheDocument();
    expect(screen.getByText('Fonte: Biologia · Fotossíntese')).toBeInTheDocument();
    // O pedido leva a versão salva e nenhuma seleção; a nota não mudou.
    const req = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/notes/n1/summary')[0]![1]!.body),
    );
    expect(req).toEqual({ version: 4 });
    const textarea = screen.getByLabelText('Texto da nota (Markdown)') as HTMLTextAreaElement;
    expect(textarea.value).toBe(BODY);
    expect(calls(fetchMock, 'PUT', '/api/notes/n1')).toHaveLength(0);

    await user.click(within(panel()).getByRole('button', { name: 'Inserir na nota' }));
    expect(textarea.value).toBe(
      `${BODY}\n\n## Resumo\n\n- Plantas fazem fotossíntese.\n- A glicose vem da luz.\n`,
    );
    expect(screen.getByText('Resumo inserido na nota.')).toBeInTheDocument();
  });

  it('descartar não mexe na nota; substituir pede confirmação', async () => {
    const user = userEvent.setup();
    setup();
    const textarea = (await screen.findByLabelText(
      'Texto da nota (Markdown)',
    )) as HTMLTextAreaElement;
    await user.click(await screen.findByRole('button', { name: /Resumir em tópicos/ }));
    await user.click(await screen.findByRole('button', { name: 'Descartar' }));
    expect(screen.queryByText('Plantas fazem fotossíntese.')).not.toBeInTheDocument();
    expect(textarea.value).toBe(BODY);
    expect(screen.getByText('Resumo descartado. A nota não mudou.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Resumir em tópicos/ }));
    await user.click(await screen.findByRole('button', { name: 'Substituir a nota' }));
    // Primeiro clique só pede confirmação.
    expect(textarea.value).toBe(BODY);
    await user.click(screen.getByRole('button', { name: 'Confirmar substituição' }));
    expect(textarea.value).toBe(
      '## Resumo\n\n- Plantas fazem fotossíntese.\n- A glicose vem da luz.\n',
    );
  });

  it('trecho selecionado vai pelas posições e é substituído só ele', async () => {
    const user = userEvent.setup();
    const { fetchMock } = setup(
      {},
      {
        'POST /api/ai/notes/n1/summary': () =>
          jsonResponse(200, { ...summary, fromSelection: true, points: [summary.points[0]!] }),
      },
    );
    const textarea = (await screen.findByLabelText(
      'Texto da nota (Markdown)',
    )) as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(13, BODY.length);
    textarea.dispatchEvent(new Event('select', { bubbles: true }));
    expect(await screen.findByText(/Usando o trecho selecionado/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Resumir em tópicos/ }));
    await user.click(await screen.findByRole('button', { name: 'Substituir o trecho' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar substituição' }));
    const req = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/ai/notes/n1/summary')[0]![1]!.body),
    );
    expect(req).toEqual({ version: 4, selectionStart: 13, selectionEnd: BODY.length });
    expect(textarea.value).toBe('Introdução.\n\n## Resumo\n\n- Plantas fazem fotossíntese.\n');
  });

  it('nota maior que o limite pede para selecionar um trecho (botões desligados)', async () => {
    setup({ body: 'x'.repeat(2500) });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O texto tem 2500 caracteres e o seu plano envia até 2000',
    );
    expect(screen.getByRole('button', { name: /Resumir em tópicos/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Gerar flashcards desta nota/ })).toBeDisabled();
  });

  it('sem consentimento mostra o aceite no lugar das ações', async () => {
    setup({ accepted: false });
    expect(
      await screen.findByText('Para usar a IA nesta nota, leia e aceite o uso de IA de terceiros.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resumir em tópicos/ })).not.toBeInTheDocument();
  });

  it('IA desligada para a conta: só o aviso, nenhuma chamada de IA', async () => {
    const { fetchMock } = setup({ ai: false });
    expect(await screen.findByTestId('ai-disabled')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/ai/'))).toBe(false);
  });

  it('flashcards da nota abrem a revisão da Fase 19 com a seção como fonte', async () => {
    const user = userEvent.setup();
    setup(
      {},
      {
        'POST /api/ai/notes/n1/flashcards': () => jsonResponse(200, items),
        'GET /api/flashcards/decks': () => jsonResponse(200, []),
        'GET /api/ai/material/config': () =>
          jsonResponse(200, {
            maxBytes: 1000,
            maxPages: 5,
            types: ['pdf'],
            retention: 'none',
            cost: 1,
            maxFlashcards: 30,
            maxQuestions: 20,
          }),
      },
    );
    await user.click(await screen.findByRole('button', { name: /Gerar flashcards desta nota/ }));
    expect(await screen.findByText('Da sua nota')).toBeInTheDocument();
    expect(screen.getByText('O que é fotossíntese?')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Fonte: Biologia · seção 2')).toBeInTheDocument());
  });
});
