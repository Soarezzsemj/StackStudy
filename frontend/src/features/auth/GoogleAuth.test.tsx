import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { SignupConfig } from '@/lib/api/auth';
import type { GooglePending, SignInMethods } from '@/lib/api/google';
import * as navigation from '@/lib/navigation';
import { authApi } from '@/lib/api/auth';
import { isGoogleHandoff, isLogoutPending, setLogoutPending } from '@/lib/api/logoutPending';
import { useAuthStore } from '@/stores/authStore';
import { authBody, jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Login e cadastro com Google (Fase 21): botão só com a flag, avisos de volta, confirmação de
// senha para vincular, cadastro com 18+ e aceite, vincular e desvincular no Perfil.

const config = (googleEnabled: boolean): SignupConfig => ({
  googleEnabled,
  emailVerificationEnabled: false,
  profilePhotoEnabled: false,
  minAge: 18,
  termsVersion: '1.0',
  privacyVersion: '1.0',
});

const linkPending: GooglePending = {
  purpose: 'LINK',
  email: 'ana@example.com',
  name: 'Ana',
  minAge: 18,
  termsVersion: '1.0',
  privacyVersion: '1.0',
};

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).split('?')[0] === path && (init?.method ?? 'GET') === method,
  );
}

function open(path: string, handlers: Parameters<typeof mockApi>[0] = {}) {
  const fetchMock = mockApi(handlers);
  const rendered = renderWithProviders(routes, { initialEntries: [path] });
  return { fetchMock, ...rendered };
}

afterEach(() => {
  localStorage.clear();
  cleanup();
  useAuthStore.getState().clear();
  vi.restoreAllMocks();
});

describe('Login com Google', () => {
  it('o botão só aparece com a flag e leva ao fluxo no servidor', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    useAuthStore.getState().clear();
    open('/login', { 'GET /api/auth/config': () => jsonResponse(200, config(true)) });
    const button = await screen.findByRole('button', { name: 'Continuar com o Google' });
    await userEvent.click(button);
    expect(go).toHaveBeenCalledWith('/api/auth/google/start');
    expect(screen.getByRole('button', { name: 'Abrindo o Google…' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('com logout não confirmado: tenta encerrar a sessão antiga antes de ir ao Google', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    useAuthStore.getState().clear();
    setLogoutPending(true);
    const { fetchMock } = open('/login', {
      'GET /api/auth/config': () => jsonResponse(200, config(true)),
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar com o Google' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/api/auth/google/start'));
    const urls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(urls).toContain('/api/auth/logout');
    expect(isLogoutPending()).toBe(false);
  });

  it('login + Google ao mesmo tempo: um só POST /logout e o Google só sai depois dele', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    useAuthStore.getState().clear();
    setLogoutPending(true);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const order: string[] = [];
    const { fetchMock } = open('/login', {
      'GET /api/auth/config': () => jsonResponse(200, config(true)),
      'POST /api/auth/logout': async () => {
        order.push('logout');
        await gate;
        return new Response(null, { status: 204 });
      },
      'POST /api/auth/login': () => {
        order.push('login');
        return jsonResponse(401, { code: 'INVALID_CREDENTIALS', message: 'x' });
      },
    });
    const button = await screen.findByRole('button', { name: 'Continuar com o Google' });
    const login = authApi.login({ email: 'a@example.com', password: 'x' }).catch(() => undefined);
    await userEvent.click(button);
    expect(go).not.toHaveBeenCalled();
    release();
    await login;
    await waitFor(() => expect(go).toHaveBeenCalledWith('/api/auth/google/start'));
    expect(order).toEqual(['logout', 'login']);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === '/api/auth/logout')).toHaveLength(1);
  });

  it('Google com revogação que falhou: vai ao Google e deixa a marca de desvio', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    useAuthStore.getState().clear();
    setLogoutPending(true);
    open('/login', {
      'GET /api/auth/config': () => jsonResponse(200, config(true)),
      'POST /api/auth/logout': () => Promise.reject(new TypeError('x')),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar com o Google' }));
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(isGoogleHandoff()).toBe(true);
    expect(isLogoutPending()).toBe(true);
  });

  it('sem a flag, nenhum botão', async () => {
    useAuthStore.getState().clear();
    open('/login', { 'GET /api/auth/config': () => jsonResponse(200, config(false)) });
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Continuar com o Google' }),
      ).not.toBeInTheDocument(),
    );
  });

  it.each([
    ['cancelled', 'Login com o Google cancelado. Nada foi alterado.'],
    ['unverified', /O Google não confirmou esse e-mail/],
    ['error', 'Não foi possível entrar com o Google. Tente de novo.'],
    ['exists', /ligada a outra conta Google/],
  ])('volta do Google com "%s" mostra o aviso', async (code, text) => {
    useAuthStore.getState().clear();
    open(`/login?google=${code}`);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('conta existente com senha: só vincula depois da senha certa', async () => {
    useAuthStore.getState().clear();
    let attempts = 0;
    const { fetchMock, router } = open('/login?google=confirm', {
      'GET /api/auth/google/pending': () => jsonResponse(200, linkPending),
      'POST /api/auth/google/pending/confirm-link': () => {
        attempts += 1;
        return attempts === 1
          ? jsonResponse(401, { code: 'INVALID_CREDENTIALS', message: 'x' })
          : jsonResponse(200, authBody('t-google'));
      },
    });
    expect(await screen.findByText(/Já existe uma conta com ana@example.com/)).toBeInTheDocument();
    // O formulário normal de login não aparece no lugar da confirmação.
    expect(screen.queryByRole('button', { name: 'Entrar' })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Senha da conta'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Ligar o Google e entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    await user.click(screen.getByRole('button', { name: 'Ligar o Google e entrar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(useAuthStore.getState().accessToken).toBe('t-google');
    const body = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/auth/google/pending/confirm-link')[1]![1]!.body),
    );
    expect(body).toEqual({ password: 'errada' });
  });

  it('pedido vencido: mostra o aviso e volta ao login', async () => {
    useAuthStore.getState().clear();
    const { router } = open('/login?google=confirm', {
      'GET /api/auth/google/pending': () =>
        jsonResponse(410, { code: 'GOOGLE_PENDING_EXPIRED', message: 'x' }),
    });
    expect(await screen.findByText(/O pedido com o Google venceu/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para o login' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });
});

describe('Cadastro pelo Google', () => {
  const signupPending: GooglePending = { ...linkPending, purpose: 'SIGNUP', name: 'Ana Souza' };

  it('exige 18+ e aceite antes de criar a conta', async () => {
    useAuthStore.getState().clear();
    const { fetchMock, router } = open('/signup/google', {
      'GET /api/auth/google/pending': () => jsonResponse(200, signupPending),
      'POST /api/auth/google/pending/complete-signup': () =>
        jsonResponse(201, authBody('t-new', { ...testUser, hasPassword: false })),
    });
    expect(
      await screen.findByText('E-mail confirmado pelo Google: ana@example.com'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Seu nome')).toHaveValue('Ana Souza');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(
      screen.getByText('Aceite os Termos de Uso e a Política de Privacidade para continuar.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Confirme que você tem a idade mínima para usar o StackStudy.'),
    ).toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/api/auth/google/pending/complete-signup')).toHaveLength(0);

    await user.click(screen.getByLabelText(/Li e aceito os/));
    await user.click(screen.getByLabelText('Tenho 18 anos ou mais'));
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    const body = JSON.parse(
      String(calls(fetchMock, 'POST', '/api/auth/google/pending/complete-signup')[0]![1]!.body),
    );
    expect(body).toEqual({
      name: 'Ana Souza',
      acceptTerms: true,
      confirmAge: true,
      locale: 'pt-BR',
    });
  });

  it('pedido de vínculo não serve para cadastro', async () => {
    useAuthStore.getState().clear();
    open('/signup/google', {
      'GET /api/auth/google/pending': () => jsonResponse(200, linkPending),
    });
    expect(await screen.findByText(/O pedido com o Google venceu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar conta' })).not.toBeInTheDocument();
  });
});

describe('Perfil › Formas de entrar', () => {
  const linked: SignInMethods = {
    hasPassword: false,
    googleAvailable: true,
    identities: [
      {
        id: 'id-1',
        provider: 'GOOGLE',
        email: 'ana@gmail.com',
        createdAt: '2026-11-20T10:00:00Z',
      },
    ],
  };

  function profile(methods: SignInMethods, handlers: Parameters<typeof mockApi>[0] = {}) {
    useAuthStore.getState().setSession('token', { ...testUser, hasPassword: methods.hasPassword });
    return open('/profile', {
      'GET /api/me/preferences': () => jsonResponse(404, { code: 'NOT_FOUND' }),
      'GET /api/me/sessions': () => jsonResponse(200, []),
      'GET /api/me/identities': () => jsonResponse(200, methods),
      ...handlers,
    });
  }

  it('Google como única forma de entrar: desvincular bloqueado e senha opcional', async () => {
    profile(linked);
    expect(await screen.findByText(/ana@gmail.com · desde/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desvincular' })).toBeDisabled();
    expect(screen.getByText(/O Google é a única forma de entrar/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Definir uma senha (opcional)' }),
    ).toBeInTheDocument();
    // Sem senha, o formulário "Trocar senha" (que pede a atual) não aparece.
    expect(screen.queryByRole('button', { name: 'Alterar senha' })).not.toBeInTheDocument();
  });

  it('com senha, desvincula depois de confirmar', async () => {
    const { fetchMock } = profile(
      { ...linked, hasPassword: true },
      { 'DELETE /api/me/identities/id-1': () => new Response(null, { status: 204 }) },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Desvincular' }));
    expect(calls(fetchMock, 'DELETE', '/api/me/identities/id-1')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Confirmar: desvincular' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'DELETE', '/api/me/identities/id-1')).toHaveLength(1),
    );
  });

  it('vincular pede um convite e vai para o Google com ele', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    profile(
      { hasPassword: true, googleAvailable: true, identities: [] },
      { 'POST /api/me/identities/google/link': () => jsonResponse(200, { ticket: 'abc.def' }) },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Vincular conta Google' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/api/auth/google/start?link=abc.def'));
  });

  it('volta do vínculo com conflito mostra o aviso', async () => {
    useAuthStore.getState().setSession('token', testUser);
    open('/profile?google=conflict', {
      'GET /api/me/preferences': () => jsonResponse(404, { code: 'NOT_FOUND' }),
      'GET /api/me/sessions': () => jsonResponse(200, []),
      'GET /api/me/identities': () =>
        jsonResponse(200, { hasPassword: true, googleAvailable: true, identities: [] }),
    });
    expect(
      await screen.findByText(/Essa conta Google já está ligada a outra conta/),
    ).toBeInTheDocument();
  });
});
