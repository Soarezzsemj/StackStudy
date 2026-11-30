import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import { LEGAL_DOCUMENTS } from '@/content/legal/documents';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Novo aceite dos Termos e da Política (Fase 23): quem aceitou a versão anterior vê o que mudou e
// só usa o app depois de aceitar a vigente.

function calls(fetchMock: ReturnType<typeof mockApi>, path: string) {
  return fetchMock.mock.calls.filter(([url]) => String(url).split('?')[0] === path);
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.restoreAllMocks();
});

describe('novo aceite dos documentos legais', () => {
  it('bloqueia o app até aceitar; envia as versões publicadas e libera', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, legalUpdateRequired: true });
    let attempts = 0;
    const fetchMock = mockApi({
      'POST /api/me/legal/accept': () => {
        attempts += 1;
        return attempts === 1
          ? jsonResponse(409, { code: 'LEGAL_VERSION_OUTDATED', message: 'x' })
          : jsonResponse(200, { ...testUser, legalUpdateRequired: false });
      },
    });
    renderWithProviders(routes, { initialEntries: ['/'] });

    expect(
      await screen.findByRole('heading', {
        name: 'Atualizamos os Termos e a Política de Privacidade',
      }),
    ).toBeInTheDocument();
    // O app (Cockpit, menu) não aparece antes do aceite.
    expect(
      screen.queryByRole('navigation', { name: 'Navegação principal' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Inteligência artificial: o que é enviado/)).toBeInTheDocument();
    const termsLink = screen.getByRole('link', { name: /Termos de Uso \(versão/ });
    expect(termsLink).toHaveAttribute('href', '/termos#registro-de-mudancas');
    expect(termsLink).toHaveAttribute('target', '_blank');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(
      screen.getByText('Aceite os Termos de Uso e a Política de Privacidade para continuar.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Confirme que você tem a idade mínima para usar o StackStudy.'),
    ).toBeInTheDocument();
    expect(calls(fetchMock, '/api/me/legal/accept')).toHaveLength(0);

    await user.click(screen.getByLabelText(/Li e aceito os/));
    await user.click(screen.getByLabelText('Tenho 18 anos ou mais'));
    await user.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    // Tela velha (o servidor tem outra versão): pede para recarregar.
    expect(await screen.findByRole('alert')).toHaveTextContent(/Recarregue a página/);

    await user.click(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    await waitFor(() =>
      expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeInTheDocument(),
    );
    const body = JSON.parse(String(calls(fetchMock, '/api/me/legal/accept')[1]![1]!.body));
    expect(body).toEqual({
      termsVersion: LEGAL_DOCUMENTS.terms.version,
      privacyVersion: LEGAL_DOCUMENTS.privacy.version,
      acceptTerms: true,
      confirmAge: true,
    });
    expect(useAuthStore.getState().user?.legalUpdateRequired).toBe(false);
  });

  it('com o aceite em dia, o app abre direto', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, legalUpdateRequired: false });
    mockApi({});
    renderWithProviders(routes, { initialEntries: ['/'] });
    expect(
      await screen.findByRole('navigation', { name: 'Navegação principal' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Atualizamos os Termos e a Política de Privacidade' }),
    ).not.toBeInTheDocument();
  });

  it('"Sair sem aceitar" encerra a sessão', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, legalUpdateRequired: true });
    const fetchMock = mockApi({
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    const { router } = renderWithProviders(routes, { initialEntries: ['/'] });
    await userEvent.click(await screen.findByRole('button', { name: 'Sair sem aceitar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls(fetchMock, '/api/auth/logout')).toHaveLength(1);
    expect(useAuthStore.getState().status).toBe('anonymous');
  });
});

describe('novo aceite: direitos do titular', () => {
  it('dá para baixar os dados sem aceitar', async () => {
    useAuthStore.getState().setSession('token', { ...testUser, legalUpdateRequired: true });
    const fetchMock = mockApi({ 'GET /api/me/export': () => jsonResponse(200, { format: 'x' }) });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderWithProviders(routes, { initialEntries: ['/'] });
    expect(await screen.findByText(/stackstudy\.app@gmail\.com/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Baixar meus dados' }));
    await waitFor(() => expect(calls(fetchMock, '/api/me/export')).toHaveLength(1));
  });
});
