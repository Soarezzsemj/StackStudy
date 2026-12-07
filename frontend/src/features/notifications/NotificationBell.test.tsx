import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import type { AppNotification } from '@/lib/api/notifications';
import { publishLocalNotice, useLocalNoticeStore } from './localNotices';

// Sino de avisos (Fase 29): contador, painel, filtros, abrir, limpar/desfazer e avisos locais.

const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const quizNotice: AppNotification = {
  id: 'n1',
  type: 'QUIZ_READY',
  titleKey: 'notifications.quizReady.title',
  bodyKey: 'notifications.quizReady.body',
  params: { name: 'Biologia', count: 8 },
  link: '/quizzes/z1',
  createdAt: ago(2 * 60_000),
};
const cardsNotice: AppNotification = {
  id: 'n2',
  type: 'CARDS_READY',
  titleKey: 'notifications.cardsReady.title',
  bodyKey: 'notifications.cardsReady.body',
  params: { name: 'Anatomia', count: 12 },
  link: '/flashcards/decks/d1',
  createdAt: ago(3 * 3_600_000),
  readAt: ago(3_000_000),
};

function setup(
  options: {
    items?: AppNotification[];
    count?: number;
    handlers?: Parameters<typeof mockApi>[0];
  } = {},
) {
  const items = options.items ?? [quizNotice, cardsNotice];
  const unread = items.filter((i) => !i.readAt).length;
  useAuthStore.getState().setSession('token', testUser);
  const fetchMock = mockApi({
    'GET /api/notifications/unread-count': () =>
      jsonResponse(200, { count: options.count ?? unread }),
    'GET /api/notifications': (_init, url) => {
      const onlyUnread = url?.includes('unread=true');
      return jsonResponse(200, {
        items: onlyUnread ? items.filter((i) => !i.readAt) : items,
        page: 0,
        size: 20,
        hasNext: false,
        unreadCount: unread,
      });
    },
    'GET /api/quizzes': () => jsonResponse(200, []),
    'GET /api/quizzes/stats': () => jsonResponse(200, { answeredThisMonth: 0, toReview: 0 }),
    ...options.handlers,
  });
  renderWithProviders(routes, { initialEntries: ['/quizzes'] });
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  useLocalNoticeStore.getState().clear();
  vi.unstubAllGlobals();
});

async function openPanel(user: ReturnType<typeof userEvent.setup>, label: RegExp) {
  await user.click(await screen.findByRole('button', { name: label }));
  return screen.findByRole('dialog', { name: 'Notificações' });
}

describe('sino de avisos', () => {
  it('mostra o contador e o rótulo acessível com as não lidas', async () => {
    setup();
    const bell = await screen.findByRole('button', { name: 'Notificações, 1 não lidas' });
    expect(bell).toHaveAttribute('aria-expanded', 'false');
    expect(within(bell).getByText('1')).toBeInTheDocument();
  });

  it('acima de 99 mostra 99+', async () => {
    setup({ count: 150 });
    const bell = await screen.findByRole('button', { name: 'Notificações, 150 não lidas' });
    expect(within(bell).getByText('99+')).toBeInTheDocument();
  });

  it('o painel lista os avisos com texto, tempo e ação, e filtra por não lidas', async () => {
    const { user } = setup();
    const panel = await openPanel(user, /Notificações, 1/);
    expect(await within(panel).findByText('Questionário pronto')).toBeInTheDocument();
    expect(within(panel).getByText('Biologia: 8 questões.')).toBeInTheDocument();
    expect(within(panel).getByText(/Abrir questionário/)).toBeInTheDocument();
    expect(within(panel).getByText('Flashcards prontos')).toBeInTheDocument();
    expect(within(panel).getByText(/há 2 min/)).toBeInTheDocument();
    expect(within(panel).getByText('Os avisos ficam por 30 dias')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Não lidas (1)' }));
    await waitFor(() => expect(within(panel).queryByText('Flashcards prontos')).toBeNull());
    expect(within(panel).getByText('Questionário pronto')).toBeInTheDocument();
  });

  it('clicar abre o destino e marca como lido', async () => {
    const read = vi.fn(() => new Response(null, { status: 204 }));
    const { user } = setup({ handlers: { 'POST /api/notifications/n1/read': read } });
    const panel = await openPanel(user, /Notificações, 1/);
    await user.click(await within(panel).findByRole('button', { name: /Questionário pronto/ }));
    await waitFor(() => expect(read).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notificações' })).toBeNull());
  });

  it('Esc fecha o painel e devolve o foco ao sino', async () => {
    const { user } = setup();
    await openPanel(user, /Notificações, 1/);
    await user.keyboard('{Escape}');
    const bell = await screen.findByRole('button', { name: /Notificações, 1/ });
    await waitFor(() => expect(bell).toHaveFocus());
    expect(bell).toHaveAttribute('aria-expanded', 'false');
  });

  it('limpar todas esvazia e o desfazer restaura', async () => {
    let cleared = false;
    const clear = vi.fn(() => {
      cleared = true;
      return jsonResponse(200, { changed: 2 });
    });
    const undo = vi.fn(() => {
      cleared = false;
      return jsonResponse(200, { changed: 2 });
    });
    const { user } = setup({
      handlers: {
        'POST /api/notifications/clear': clear,
        'POST /api/notifications/undo-clear': undo,
        'GET /api/notifications': () =>
          jsonResponse(200, {
            items: cleared ? [] : [quizNotice, cardsNotice],
            page: 0,
            size: 20,
            hasNext: false,
            unreadCount: cleared ? 0 : 1,
          }),
      },
    });
    const panel = await openPanel(user, /Notificações, 1/);
    await within(panel).findByText('Questionário pronto');
    await user.click(within(panel).getByRole('button', { name: 'Limpar todas' }));
    expect(await within(panel).findByText('Nenhum aviso por aqui')).toBeInTheDocument();
    expect(within(panel).getByText(/Você pode desfazer por 30 segundos/)).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Desfazer' }));
    expect(await within(panel).findByText('Questionário pronto')).toBeInTheDocument();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('estado vazio com texto claro e link para as preferências', async () => {
    const { user } = setup({ items: [] });
    const panel = await openPanel(user, /Notificações, 0/);
    expect(await within(panel).findByText('Nenhum aviso por aqui')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Preferências de avisos' })).toHaveAttribute(
      'href',
      '/profile#avisos',
    );
  });

  it('marcar tudo como lido chama o servidor', async () => {
    const readAll = vi.fn(() => jsonResponse(200, { changed: 1 }));
    const { user } = setup({ handlers: { 'POST /api/notifications/read-all': readAll } });
    const panel = await openPanel(user, /Notificações, 1/);
    await user.click(await within(panel).findByRole('button', { name: 'Marcar tudo como lido' }));
    await waitFor(() => expect(readAll).toHaveBeenCalled());
  });

  it('avisos de fase do timer ficam só na memória e aparecem agrupados', async () => {
    const { user, fetchMock } = setup({ items: [], count: 0 });
    await screen.findByRole('button', { name: /Notificações, 0/ });
    act(() => {
      publishLocalNotice('FOCUS');
      publishLocalNotice('SHORT_BREAK');
      publishLocalNotice('FOCUS');
    });
    const panel = await openPanel(user, /Notificações, 1/);
    expect(await within(panel).findByText('3 mudanças de fase no Deep Work')).toBeInTheDocument();
    // Nada foi enviado ao servidor por causa deles.
    const writes = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(writes.filter(([url]) => String(url).includes('/notifications/ready'))).toHaveLength(0);
    // Um só aviso de fase: texto da fase.
    await user.click(within(panel).getByRole('button', { name: 'Limpar todas' }));
    act(() => publishLocalNotice('LONG_BREAK'));
    expect(await within(panel).findByText('Pausa longa: você merece.')).toBeInTheDocument();
  });
});
