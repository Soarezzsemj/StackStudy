import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { routes } from '@/app/router';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { disableBrowserNotices, enableBrowserNotices, isBrowserNoticeOn } from './browserNotices';
import { notifyReadyIfAway } from './queries';

// Toast, atualização sem websocket (nenhuma consulta com a aba oculta), sync de prazos, aviso de
// item pronto e avisos do navegador desligados por padrão.

const newNotice = {
  id: 'n9',
  type: 'DUE_SOON',
  titleKey: 'notifications.dueSoon.title',
  bodyKey: 'notifications.dueSoon.body',
  params: { title: 'Lista 3', dueAt: new Date(Date.now() + 5 * 3_600_000).toISOString() },
  link: '/stack',
  createdAt: new Date().toISOString(),
};

/** Espera a primeira leitura da contagem (o sino já nasce com 0 antes da resposta). */
async function firstCountLoaded(counts: () => number) {
  await waitFor(() => expect(counts()).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 60));
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
}

afterEach(() => {
  cleanup();
  setVisibility('visible');
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.pushState({}, '', '/');
});

describe('avisos novos com a pessoa no app', () => {
  it('mostra um toast discreto (aria-live polite) quando a contagem sobe', async () => {
    useAuthStore.getState().setSession('token', testUser);
    let count = 0;
    let reads = 0;
    mockApi({
      'GET /api/notifications/unread-count': () => {
        reads++;
        return jsonResponse(200, { count });
      },
      'GET /api/notifications': () =>
        jsonResponse(200, { items: [newNotice], page: 0, size: 1, hasNext: false, unreadCount: 1 }),
    });
    const { queryClient } = renderWithProviders(routes, { initialEntries: ['/quizzes'] });
    await firstCountLoaded(() => reads);
    const region = document.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();

    count = 1;
    await act(async () => {
      await (queryClient as QueryClient).invalidateQueries({ queryKey: ['notifications'] });
    });
    expect(await screen.findByText('Prazo em breve')).toBeInTheDocument();
    expect(region).toContainElement(screen.getByText('Prazo em breve'));
    expect(screen.getByText(/Lista 3 vence em 5 h/)).toBeInTheDocument();
  });

  it('o toast abre o destino e marca como lido', async () => {
    useAuthStore.getState().setSession('token', testUser);
    let count = 0;
    const read = vi.fn(() => new Response(null, { status: 204 }));
    let reads = 0;
    mockApi({
      'GET /api/notifications/unread-count': () => {
        reads++;
        return jsonResponse(200, { count });
      },
      'GET /api/notifications': () =>
        jsonResponse(200, { items: [newNotice], page: 0, size: 1, hasNext: false, unreadCount: 1 }),
      'POST /api/notifications/n9/read': read,
    });
    const { queryClient, router } = renderWithProviders(routes, { initialEntries: ['/quizzes'] });
    await firstCountLoaded(() => reads);
    count = 1;
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
    await userEvent.setup().click(await screen.findByRole('button', { name: /Prazo em breve/ }));
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(router.state.location.pathname).toBe('/stack');
  });
});

describe('sem websocket e sem consulta em segundo plano', () => {
  it('com a aba oculta nenhuma consulta de avisos é feita', async () => {
    setVisibility('hidden');
    useAuthStore.getState().setSession('token', testUser);
    const fetchMock = mockApi();
    renderWithProviders(routes, { initialEntries: ['/quizzes'] });
    await screen.findByRole('heading', { level: 1 });
    await new Promise((r) => setTimeout(r, 150));
    const noticeCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/notifications'),
    );
    expect(noticeCalls).toHaveLength(0);
  });

  it('ao abrir o app pede o sync de prazos (uma vez) e a contagem', async () => {
    useAuthStore.getState().setSession('token', testUser);
    const sync = vi.fn(() => jsonResponse(200, { changed: 0 }));
    const fetchMock = mockApi({ 'POST /api/notifications/sync': sync });
    renderWithProviders(routes, { initialEntries: ['/quizzes'] });
    await screen.findByRole('button', { name: /Notificações/ });
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    const counts = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/notifications/unread-count'),
    );
    expect(counts.length).toBeGreaterThanOrEqual(1);
  });
});

describe('geração por IA terminada', () => {
  function client() {
    return new QueryClient();
  }

  it('fora da tela da IA cria o aviso do item salvo', async () => {
    const ready = vi.fn(() => jsonResponse(200, { changed: 1 }));
    mockApi({ 'POST /api/notifications/ready': ready });
    window.history.pushState({}, '', '/quizzes');
    notifyReadyIfAway(client(), 'QUIZ_READY', 'z1', 8);
    await waitFor(() => expect(ready).toHaveBeenCalledTimes(1));
    const init = (ready.mock.calls[0] as unknown as [RequestInit])[0];
    expect(JSON.parse(String(init.body))).toEqual({ type: 'QUIZ_READY', targetId: 'z1', count: 8 });
  });

  it('esperando na própria tela não cria aviso', async () => {
    const ready = vi.fn(() => jsonResponse(200, { changed: 1 }));
    mockApi({ 'POST /api/notifications/ready': ready });
    window.history.pushState({}, '', '/flashcards/ia');
    notifyReadyIfAway(client(), 'CARDS_READY', 'd1', 5);
    await new Promise((r) => setTimeout(r, 100));
    expect(ready).not.toHaveBeenCalled();
  });

  it('com a aba oculta, mesmo na tela da IA, cria o aviso', async () => {
    const ready = vi.fn(() => jsonResponse(200, { changed: 1 }));
    mockApi({ 'POST /api/notifications/ready': ready });
    window.history.pushState({}, '', '/flashcards/ia');
    setVisibility('hidden');
    notifyReadyIfAway(client(), 'CARDS_READY', 'd1', 5);
    await waitFor(() => expect(ready).toHaveBeenCalledTimes(1));
  });
});

describe('avisos do navegador', () => {
  it('começam desligados e a permissão só é pedida ao ligar', async () => {
    const request = vi.fn(() => Promise.resolve('granted' as NotificationPermission));
    class FakeNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = request;
    }
    vi.stubGlobal('Notification', FakeNotification);
    expect(isBrowserNoticeOn()).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(await enableBrowserNotices()).toBe('granted');
    expect(request).toHaveBeenCalledTimes(1);
    expect(isBrowserNoticeOn()).toBe(true);
    disableBrowserNotices();
    expect(isBrowserNoticeOn()).toBe(false);
  });

  it('permissão negada deixa a opção desligada', async () => {
    class FakeNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = () => Promise.resolve('denied' as NotificationPermission);
    }
    vi.stubGlobal('Notification', FakeNotification);
    expect(await enableBrowserNotices()).toBe('denied');
    expect(isBrowserNoticeOn()).toBe(false);
  });
});
