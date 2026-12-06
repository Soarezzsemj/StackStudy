import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { Note, NoteSummary } from '@/lib/api/notes';
import type { Semester, Subject } from '@/lib/api/stack';
import { useAuthStore } from '@/stores/authStore';
import { emptyPage, jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { AUTOSAVE_MS } from './useNoteAutosave';

// Tela Cadernos (Fase 17).

const semester: Semester = {
  id: 's1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2026-12-20',
  archived: false,
  current: true,
};
const anatomy: Subject = {
  id: 'sub1',
  semesterId: 's1',
  name: 'Anatomia',
  credits: 4,
  color: '#6aa7ff',
  status: 'IN_PROGRESS',
  pendingTasks: 0,
};

const BODY = 'Teorema e [[Coordenadas polares]] e [[Nova ideia]] #prova';

const note: Note = {
  id: 'n1',
  subjectId: 'sub1',
  title: 'Integrais duplas',
  bodyMd: BODY,
  tags: ['prova'],
  links: [
    { title: 'Coordenadas polares', key: 'coordenadas polares', noteId: 'n2' },
    { title: 'Nova ideia', key: 'nova ideia' },
  ],
  version: 3,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
};

function summary(id: string, title: string, subjectId?: string): NoteSummary {
  return {
    id,
    subjectId,
    title,
    tags: [],
    version: 0,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
    highlights: [],
  };
}

const list = {
  ...emptyPage,
  items: [summary('n1', 'Integrais duplas', 'sub1'), summary('n2', 'Coordenadas polares', 'sub1')],
  totalElements: 2,
  totalPages: 1,
};

function setup(overrides: Parameters<typeof mockApi>[0] = {}, path = '/notebooks/n1') {
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, [anatomy]),
    'GET /api/notes': () => jsonResponse(200, list),
    'GET /api/notes/n1': () => jsonResponse(200, note),
    'PUT /api/notes/n1': (init) => {
      const body = JSON.parse(String(init?.body));
      return jsonResponse(200, { ...note, ...body, version: body.version + 1 });
    },
    ...overrides,
  });
  const utils = renderWithProviders(routes, { initialEntries: [path] });
  return { ...utils, fetchMock };
}

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? 'GET') === method && String(url).split('?')[0] === path,
  );
}

function lastBody(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  const all = calls(fetchMock, method, path);
  return JSON.parse(String(all[all.length - 1]![1]!.body));
}

const SAVE_WAIT = { timeout: AUTOSAVE_MS + 2500 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Cadernos', () => {
  it('fica no menu logo depois de Questionários e mostra as notas por matéria', async () => {
    setup({}, '/notebooks');
    const nav = (await screen.findAllByRole('navigation', { name: 'Navegação principal' }))[0]!;
    const links = within(nav)
      .getAllByRole('link')
      .map((l) => l.textContent?.trim());
    // Questionários (Fase 27) fica entre Flashcards e Cadernos.
    expect(links.indexOf('Questionários')).toBe(links.indexOf('Flashcards') + 1);
    expect(links.indexOf('Cadernos')).toBe(links.indexOf('Questionários') + 1);

    const folders = await screen.findByRole('navigation', { name: 'Notas por matéria' });
    const folder = within(folders).getByRole('region', { name: /Anatomia/ });
    expect(within(folder).getByRole('link', { name: 'Integrais duplas' })).toBeInTheDocument();
    expect(screen.getByText('Escolha uma nota')).toBeInTheDocument();
  });

  it('autosave: espera a pausa e salva com a versão', async () => {
    const { fetchMock } = setup();
    const body = await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    await userEvent.type(body, ' mais');
    expect(screen.getByText('Alterações não salvas')).toBeInTheDocument();
    expect(calls(fetchMock, 'PUT', '/api/notes/n1')).toHaveLength(0);

    await waitFor(
      () => expect(calls(fetchMock, 'PUT', '/api/notes/n1')).toHaveLength(1),
      SAVE_WAIT,
    );
    expect(lastBody(fetchMock, 'PUT', '/api/notes/n1')).toMatchObject({
      title: 'Integrais duplas',
      bodyMd: `${BODY} mais`,
      subjectId: 'sub1',
      version: 3,
    });
    expect(await screen.findByText('Salvo agora')).toBeInTheDocument();

    // Próxima edição sai com a versão nova.
    await userEvent.type(body, '!');
    await waitFor(
      () => expect(calls(fetchMock, 'PUT', '/api/notes/n1')).toHaveLength(2),
      SAVE_WAIT,
    );
    expect(lastBody(fetchMock, 'PUT', '/api/notes/n1').version).toBe(4);
  });

  it('conflito (409): avisa e "Recarregar" traz a versão do servidor', async () => {
    let gets = 0;
    setup({
      'GET /api/notes/n1': () => {
        gets++;
        return jsonResponse(
          200,
          gets === 1 ? note : { ...note, bodyMd: 'texto da outra aba', version: 5 },
        );
      },
      'PUT /api/notes/n1': () =>
        jsonResponse(409, { code: 'NOTE_VERSION_CONFLICT', message: 'x', details: [] }),
    });
    const body = await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    await userEvent.type(body, ' meu');
    const alert = await screen.findByRole('alert', {}, SAVE_WAIT);
    expect(alert).toHaveTextContent('salva em outra aba');
    await userEvent.click(within(alert).getByRole('button', { name: 'Recarregar' }));
    await waitFor(() => expect(body).toHaveValue('texto da outra aba'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('conflito (409): "Manter minha versão" copia o texto e grava por cima', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    let puts = 0;
    const { fetchMock } = setup({
      'GET /api/notes/n1': () => jsonResponse(200, puts === 0 ? note : { ...note, version: 9 }),
      'PUT /api/notes/n1': (init) => {
        puts++;
        const req = JSON.parse(String(init?.body));
        return puts === 1
          ? jsonResponse(409, { code: 'NOTE_VERSION_CONFLICT', message: 'x', details: [] })
          : jsonResponse(200, { ...note, ...req, version: req.version + 1 });
      },
    });
    const body = await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    await userEvent.type(body, ' meu');
    const alert = await screen.findByRole('alert', {}, SAVE_WAIT);
    await userEvent.click(within(alert).getByRole('button', { name: 'Manter minha versão' }));

    await waitFor(() => expect(calls(fetchMock, 'PUT', '/api/notes/n1')).toHaveLength(2));
    expect(writeText).toHaveBeenCalledWith(`${BODY} meu`);
    expect(lastBody(fetchMock, 'PUT', '/api/notes/n1')).toMatchObject({
      bodyMd: `${BODY} meu`,
      version: 9,
    });
    expect(body).toHaveValue(`${BODY} meu`);
  });

  it('alterna Editar e Visualizar', async () => {
    setup();
    await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    const view = screen.getByRole('button', { name: 'Visualizar' });
    await userEvent.click(view);
    expect(view).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByRole('combobox', { name: 'Texto da nota (Markdown)' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Abrir a nota "Coordenadas polares"' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(screen.getByRole('combobox', { name: 'Texto da nota (Markdown)' })).toHaveValue(BODY);
  });

  it('[[ abre o autocompletar de títulos e Enter completa o link', async () => {
    setup({
      'GET /api/notes/titles': () =>
        jsonResponse(200, [{ id: 'n2', title: 'Coordenadas polares', subjectId: 'sub1' }]),
    });
    const body = await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    await userEvent.clear(body);
    // "[[[[" digita "[[" (o userEvent usa "[" para teclas especiais).
    await userEvent.type(body, 'Veja [[[[Coo');
    const option = await screen.findByRole('option', { name: 'Coordenadas polares' });
    expect(body).toHaveAttribute('aria-expanded', 'true');
    expect(option).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');
    expect(body).toHaveValue('Veja [[Coordenadas polares]]');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('link para título que não existe aparece tracejado e cria a nota com um clique', async () => {
    const { fetchMock, router } = setup({
      'POST /api/notes': (init) =>
        jsonResponse(201, {
          ...note,
          ...JSON.parse(String(init?.body)),
          id: 'n3',
          version: 0,
          links: [],
          tags: [],
        }),
      'GET /api/notes/n3': () =>
        jsonResponse(200, { ...note, id: 'n3', title: 'Nova ideia', bodyMd: '', links: [] }),
    });
    await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });
    await userEvent.click(screen.getByRole('button', { name: 'Visualizar' }));
    const dashed = screen.getByRole('button', { name: 'Criar a nota "Nova ideia"' });
    expect(dashed).toHaveAttribute('data-resolved', 'false');
    await userEvent.click(dashed);

    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/notes')).toHaveLength(1));
    expect(lastBody(fetchMock, 'POST', '/api/notes')).toEqual({
      title: 'Nova ideia',
      bodyMd: '',
      subjectId: 'sub1',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/notebooks/n3'));
  });

  it('exportar PDF: imprime a nota com cabeçalho, rodapé e as classes de impressão', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const { container } = setup();
    await screen.findByRole('combobox', { name: 'Texto da nota (Markdown)' });

    const article = container.querySelector('.note-print')!;
    expect(article).toHaveClass('hidden', 'print:block');
    expect(article.querySelector('.note-print-header')).toHaveTextContent(/^Anatomia · /);
    expect(article.querySelector('.note-print-title')).toHaveTextContent('Integrais duplas');
    expect(article.querySelector('.note-print-footer')).toHaveTextContent('Feito no StackStudy');
    // O editor (tela) some na impressão.
    expect(
      screen.getByRole('combobox', { name: 'Texto da nota (Markdown)' }).closest('.print\\:hidden'),
    ).not.toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    expect(print).toHaveBeenCalled();
  });

  it('painel de IA desligado mostra o aviso; ligações vêm do servidor', async () => {
    setup({
      'GET /api/notes/n1/backlinks': () =>
        jsonResponse(200, [{ id: 'n9', title: 'Revisão da P2', subjectId: 'sub1' }]),
    });
    expect(await screen.findByTestId('ai-disabled')).toHaveTextContent(
      'A IA nos cadernos não está disponível',
    );
    const links = screen.getByRole('region', { name: 'Ligações para esta nota' });
    expect(await within(links).findByRole('link', { name: 'Revisão da P2' })).toHaveAttribute(
      'href',
      '/notebooks/n9',
    );
  });

  it('busca mostra o trecho com a palavra destacada', async () => {
    const { fetchMock } = setup(
      {
        'GET /api/notes': (_init, url) => {
          const q = new URLSearchParams(String(url).split('?')[1]).get('q');
          if (!q) return jsonResponse(200, list);
          return jsonResponse(200, {
            ...list,
            items: [
              {
                ...summary('n1', 'Integrais duplas', 'sub1'),
                snippet: 'a integração por partes',
                highlights: [{ start: 2, length: 10 }],
              },
            ],
          });
        },
      },
      '/notebooks',
    );
    await userEvent.type(
      await screen.findByRole('searchbox', { name: 'Buscar nas notas' }),
      'integracao',
    );
    const results = await screen.findByRole('list', { name: 'Resultados da busca' });
    expect(
      await within(results).findByText('integração', { selector: 'mark' }),
    ).toBeInTheDocument();
    expect(
      calls(fetchMock, 'GET', '/api/notes').some(([u]) => String(u).includes('q=integracao')),
    ).toBe(true);
  });
});
