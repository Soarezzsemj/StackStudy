import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { routes } from '@/app/router';
import { authApi } from '@/lib/api/auth';
import { refreshSession } from '@/lib/api/client';
import { isLogoutPending, markGoogleHandoff, setLogoutPending } from '@/lib/api/logoutPending';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import {
  authBody,
  jsonResponse,
  mockApi,
  mockFetch,
  renderWithProviders,
  testUser,
} from '@/test/utils';
import { performLogout } from './performLogout';

const noContent = () => new Response(null, { status: 204 });
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(() => {
  localStorage.clear();
  setLogoutPending(false);
});

describe('performLogout', () => {
  it('com sucesso: limpa a sessão local e o cache, sem aviso', async () => {
    useAuthStore.getState().setSession('t', testUser);
    const fetchMock = mockApi({ 'POST /api/auth/logout': noContent });
    const queryClient = new QueryClient();
    queryClient.setQueryData(['segredo'], { nota: 10 });
    const cancel = vi.spyOn(queryClient, 'cancelQueries');

    await expect(performLogout(queryClient)).resolves.toBe(true);

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'anonymous',
      accessToken: null,
      user: null,
      sessionExpired: false,
      logoutUnconfirmed: false,
    });
    expect(queryClient.getQueryData(['segredo'])).toBeUndefined();
    expect(isLogoutPending()).toBe(false);
    // O pedido de saída só leva o cookie, nunca o token.
    const call = fetchMock.mock.calls.find(([u]) => String(u) === '/api/auth/logout')!;
    expect((call[1]!.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('falha de rede: sai neste aparelho, avisa e não finge sucesso', async () => {
    useAuthStore.getState().setSession('t', testUser);
    mockFetch(networkDown);

    await expect(performLogout(new QueryClient())).resolves.toBe(false);

    expect(useAuthStore.getState()).toMatchObject({
      status: 'anonymous',
      accessToken: null,
      logoutUnconfirmed: true,
    });
    expect(isLogoutPending()).toBe(true);
  });

  it('erro 5xx também conta como não confirmado', async () => {
    useAuthStore.getState().setSession('t', testUser);
    mockApi({ 'POST /api/auth/logout': () => jsonResponse(503, { code: 'X', message: 'x' }) });

    await expect(performLogout(new QueryClient())).resolves.toBe(false);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(true);
  });

  it('refresh em andamento durante o logout não reautentica', async () => {
    useAuthStore.getState().setSession('t', testUser);
    let finishRefresh!: (r: Response) => void;
    const refreshGate = new Promise<Response>((resolve) => (finishRefresh = resolve));
    mockApi({
      'POST /api/auth/refresh': () => refreshGate,
      'POST /api/auth/logout': noContent,
    });

    const refresh = refreshSession();
    await performLogout(new QueryClient());
    finishRefresh(jsonResponse(200, authBody('novo-token')));

    await expect(refresh).resolves.toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', accessToken: null });
  });

  it('refresh que falha depois do logout também não mexe no store', async () => {
    useAuthStore.getState().setSession('t', testUser);
    let finishRefresh!: (r: Response) => void;
    const refreshGate = new Promise<Response>((resolve) => (finishRefresh = resolve));
    mockApi({
      'POST /api/auth/refresh': () => refreshGate,
      'POST /api/auth/logout': noContent,
    });

    const refresh = refreshSession();
    await performLogout(new QueryClient());
    finishRefresh(jsonResponse(401, { code: 'INVALID_REFRESH_TOKEN', message: 'x' }));

    await refresh;
    // Não vira "sessão expirou": a pessoa saiu de propósito.
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });

  it('requisição com 401 em voo no logout não abre refresh novo', async () => {
    useAuthStore.getState().setSession('t', testUser);
    let answer401!: (r: Response) => void;
    const gate = new Promise<Response>((resolve) => (answer401 = resolve));
    const fetchMock = mockApi({
      'GET /api/me': () => gate,
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('novo-token')),
      'POST /api/auth/logout': noContent,
    });

    const pending = authApi.me().catch((e: unknown) => e);
    await performLogout(new QueryClient());
    answer401(jsonResponse(401, { code: 'UNAUTHORIZED', message: 'x' }));
    await pending;

    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/refresh')).toBe(false);
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it('chamadas ao mesmo tempo viram um só pedido ao servidor', async () => {
    useAuthStore.getState().setSession('t', testUser);
    const fetchMock = mockApi({ 'POST /api/auth/logout': noContent });
    const qc = new QueryClient();
    await Promise.all([performLogout(qc), performLogout(qc)]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === '/api/auth/logout')).toHaveLength(1);
  });
});

describe('bootstrap depois de um logout não confirmado', () => {
  it('não restaura a sessão; tenta encerrar de novo e, se der certo, fica deslogado', async () => {
    setLogoutPending(true);
    const fetchMock = mockApi({
      'POST /api/auth/logout': noContent,
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('nao-deveria')),
    });

    await expect(authApi.bootstrap()).resolves.toBeNull();

    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/refresh')).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'anonymous',
      logoutUnconfirmed: false,
    });
    expect(isLogoutPending()).toBe(false);
  });

  it('se o servidor segue sem responder, fica deslogado e mostra o aviso', async () => {
    setLogoutPending(true);
    const fetchMock = mockFetch(networkDown);

    await expect(authApi.bootstrap()).resolves.toBeNull();

    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/refresh')).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'anonymous',
      logoutUnconfirmed: true,
    });
    expect(isLogoutPending()).toBe(true);
  });

  it('entrar de novo apaga a pendência', async () => {
    setLogoutPending(true);
    mockApi({
      'POST /api/auth/logout': noContent,
      'POST /api/auth/login': () => jsonResponse(200, authBody('t2')),
    });
    await authApi.login({ email: 'ada@example.com', password: 'x' });
    expect(isLogoutPending()).toBe(false);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(false);
  });
});

describe('logout não confirmado e depois um login', () => {
  const other = {
    ...testUser,
    id: '00000000-0000-0000-0000-000000000002',
    email: 'bob@example.com',
  };

  async function failLogoutThenLogin(loginAs: typeof testUser, revokeOk: boolean) {
    useAuthStore.getState().setSession('antigo', testUser);
    mockFetch(networkDown);
    await performLogout(new QueryClient());
    expect(isLogoutPending()).toBe(true);

    const calls: string[] = [];
    mockApi({
      'POST /api/auth/logout': () => {
        calls.push('logout');
        return revokeOk ? noContent() : Promise.reject(new TypeError('Failed to fetch'));
      },
      'POST /api/auth/login': () => {
        calls.push('login');
        return jsonResponse(200, authBody('novo', loginAs));
      },
    });
    await authApi.login({ email: loginAs.email, password: 'x' });
    return calls;
  }

  it('outra conta: tenta revogar a sessão antiga ANTES do login e não derruba a nova', async () => {
    const calls = await failLogoutThenLogin(other, true);

    expect(calls).toEqual(['logout', 'login']);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'novo',
      logoutUnconfirmed: false,
    });
    expect(useAuthStore.getState().user?.id).toBe(other.id);
    expect(isLogoutPending()).toBe(false);

    // Um bootstrap depois não revoga a sessão nova (a marca já não existe).
    const fetchMock = mockApi({ 'POST /api/auth/logout': noContent });
    useAuthStore.setState({ status: 'unknown' });
    await authApi.bootstrap();
    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/logout')).toBe(false);
  });

  it('mesma conta: mesma ordem (revoga o antigo e depois entra)', async () => {
    const calls = await failLogoutThenLogin(testUser, true);
    expect(calls).toEqual(['logout', 'login']);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(isLogoutPending()).toBe(false);
  });

  it('a revogação falha de novo: entra mesmo assim e não repete a revogação depois', async () => {
    const calls = await failLogoutThenLogin(other, false);
    expect(calls).toEqual(['logout', 'login']);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'novo',
      logoutUnconfirmed: false,
    });
    expect(isLogoutPending()).toBe(false);
  });

  it('cadastro também revoga a sessão antiga antes de abrir a nova', async () => {
    setLogoutPending(true);
    const calls: string[] = [];
    mockApi({
      'POST /api/auth/logout': () => {
        calls.push('logout');
        return noContent();
      },
      'POST /api/auth/register': () => {
        calls.push('register');
        return jsonResponse(201, authBody('novo', other));
      },
    });
    await authApi.register({ email: other.email } as never);
    expect(calls).toEqual(['logout', 'register']);
    expect(isLogoutPending()).toBe(false);
  });
});

describe('telas', () => {
  const shellApi = {
    'GET /api/cockpit': () => jsonResponse(500, { code: 'X', message: 'x' }),
    'POST /api/auth/logout': noContent,
  };

  it('barra lateral e Ctrl K usam a mesma saída e cancelam as consultas', async () => {
    for (const path of ['sidebar', 'palette'] as const) {
      useAuthStore.getState().setSession('t', testUser);
      const fetchMock = mockApi(shellApi);
      const { router, queryClient, unmount } = renderWithProviders(routes, {
        initialEntries: ['/'],
      });
      const cancel = vi.spyOn(queryClient, 'cancelQueries');
      await screen.findAllByRole('main');

      if (path === 'sidebar') {
        await userEvent.click((await screen.findAllByRole('button', { name: 'Sair' }))[0]!);
      } else {
        act(() => useUiStore.getState().setPaletteOpen(true));
        await userEvent.click(await screen.findByText('Sair da conta'));
      }

      await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
      expect(cancel).toHaveBeenCalled();
      expect(useAuthStore.getState().status).toBe('anonymous');
      expect(fetchMock.mock.calls.filter(([u]) => String(u) === '/api/auth/logout')).toHaveLength(
        1,
      );
      unmount();
      useUiStore.getState().setPaletteOpen(false);
    }
  });

  it('falha de rede: o login mostra o aviso e "Tentar de novo" encerra a sessão', async () => {
    useAuthStore.getState().setSession('t', testUser);
    let online = false;
    const fetchMock = mockApi({
      ...shellApi,
      'POST /api/auth/logout': () => (online ? noContent() : Promise.reject(new TypeError('x'))),
    });
    const { router } = renderWithProviders(routes, { initialEntries: ['/'] });
    await screen.findAllByRole('main');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Sair' }))[0]!);

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível confirmar o encerramento da sessão no servidor',
    );
    expect(useAuthStore.getState().status).toBe('anonymous');

    online = true;
    await userEvent.click(screen.getByRole('button', { name: 'Tentar encerrar de novo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(isLogoutPending()).toBe(false);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === '/api/auth/logout')).toHaveLength(2);
  });
});

describe('liquidação concorrente e marca até a sessão nova valer (5.2)', () => {
  const other = {
    ...testUser,
    id: '00000000-0000-0000-0000-000000000002',
    email: 'bob@example.com',
  };
  const logoutCalls = (fetchMock: ReturnType<typeof mockApi>) =>
    fetchMock.mock.calls.filter(([u]) => String(u) === '/api/auth/logout').length;

  /** Deixa o app com a marca ativa (último logout não confirmado). */
  function withPendingMark() {
    setLogoutPending(true);
    useAuthStore.getState().setLogoutUnconfirmed(true);
  }

  it('bootstrap + login ao mesmo tempo: um só POST /logout, antes do login, e a sessão nova fica', async () => {
    withPendingMark();
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchMock = mockApi({
      'POST /api/auth/logout': async () => {
        order.push('logout');
        await gate;
        return noContent();
      },
      'POST /api/auth/login': () => {
        order.push('login');
        return jsonResponse(200, authBody('novo', other));
      },
      'POST /api/auth/refresh': () => {
        order.push('refresh');
        return jsonResponse(200, authBody('nao-deveria'));
      },
    });

    const boot = authApi.bootstrap();
    const login = authApi.login({ email: other.email, password: 'x' });
    await Promise.resolve();
    release();
    await Promise.all([boot, login]);

    expect(order).toEqual(['logout', 'login']);
    expect(logoutCalls(fetchMock)).toBe(1);
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', accessToken: 'novo' });
    expect(isLogoutPending()).toBe(false);
  });

  it('login com credencial errada depois de revogação que falhou: marca e aviso ficam; bootstrap não restaura', async () => {
    withPendingMark();
    const fetchMock = mockApi({
      'POST /api/auth/logout': () => Promise.reject(new TypeError('Failed to fetch')),
      'POST /api/auth/login': () =>
        jsonResponse(401, { code: 'INVALID_CREDENTIALS', message: 'x' }),
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('nao-deveria')),
    });

    await expect(
      authApi.login({ email: 'x@example.com', password: 'errada' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(isLogoutPending()).toBe(true);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(true);

    await authApi.bootstrap();
    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/refresh')).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', logoutUnconfirmed: true });
  });

  it('cadastro que só devolve VERIFICATION_SENT mantém a marca e o aviso', async () => {
    withPendingMark();
    mockApi({
      'POST /api/auth/logout': () => Promise.reject(new TypeError('Failed to fetch')),
      'POST /api/auth/register': () => jsonResponse(202, { status: 'VERIFICATION_SENT' }),
    });

    await expect(authApi.register({ email: other.email } as never)).resolves.toEqual({
      kind: 'verify',
    });
    expect(isLogoutPending()).toBe(true);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(true);
  });

  it('revogação que deu certo: a marca some na hora, mesmo que o login falhe depois', async () => {
    withPendingMark();
    mockApi({
      'POST /api/auth/logout': noContent,
      'POST /api/auth/login': () =>
        jsonResponse(401, { code: 'INVALID_CREDENTIALS', message: 'x' }),
    });
    await expect(
      authApi.login({ email: 'x@example.com', password: 'errada' }),
    ).rejects.toBeTruthy();
    expect(isLogoutPending()).toBe(false);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(false);
  });

  it('login bem-sucedido depois de revogação que falhou limpa a marca sem novo POST /logout', async () => {
    withPendingMark();
    let attempt = 0;
    const fetchMock = mockApi({
      'POST /api/auth/logout': () =>
        ++attempt === 1 ? Promise.reject(new TypeError('x')) : noContent(),
      'POST /api/auth/login': () => jsonResponse(200, authBody('novo', other)),
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('novo', other)),
    });

    await authApi.login({ email: other.email, password: 'x' });
    expect(isLogoutPending()).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      logoutUnconfirmed: false,
    });

    // Recarregar depois: bootstrap restaura pelo cookie novo e NÃO revoga.
    useAuthStore.setState({ status: 'unknown', accessToken: null, user: null });
    await authApi.bootstrap();
    expect(logoutCalls(fetchMock)).toBe(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('Google: desvio com revogação falha mantém a marca; cancelado/erro segue sem restaurar', async () => {
    withPendingMark();
    markGoogleHandoff();
    window.history.pushState({}, '', '/login?google=cancelled');
    const fetchMock = mockApi({
      'POST /api/auth/logout': () => Promise.reject(new TypeError('x')),
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('nao-deveria')),
    });

    await authApi.bootstrap();
    expect(fetchMock.mock.calls.some(([u]) => String(u) === '/api/auth/refresh')).toBe(false);
    expect(isLogoutPending()).toBe(true);
    expect(useAuthStore.getState().logoutUnconfirmed).toBe(true);
    window.history.pushState({}, '', '/');
  });

  it('Google: volta autenticada limpa a marca e restaura a sessão nova sem revogar', async () => {
    withPendingMark();
    markGoogleHandoff();
    window.history.pushState({}, '', '/?login=google');
    const fetchMock = mockApi({
      'POST /api/auth/logout': noContent,
      'POST /api/auth/refresh': () => jsonResponse(200, authBody('google-novo', other)),
    });

    await authApi.bootstrap();
    expect(logoutCalls(fetchMock)).toBe(0);
    expect(isLogoutPending()).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'google-novo',
    });
    window.history.pushState({}, '', '/');
  });

  it('?login=google sem ter passado pelo botão do Google não pula a revogação', async () => {
    withPendingMark();
    window.history.pushState({}, '', '/?login=google');
    const fetchMock = mockApi({ 'POST /api/auth/logout': noContent });
    await authApi.bootstrap();
    expect(logoutCalls(fetchMock)).toBe(1);
    expect(useAuthStore.getState().status).toBe('anonymous');
    window.history.pushState({}, '', '/');
  });
});
