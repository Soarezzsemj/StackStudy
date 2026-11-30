import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { AiConsent, AiUsage } from '@/lib/api/ai';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// IA (Fase 18): cartão no Perfil, resumo na barra lateral e consentimento.

const usage = (over: Partial<AiUsage> = {}): AiUsage => ({
  enabled: true,
  available: true,
  plan: 'FREE',
  used: 7,
  limit: 10,
  remaining: 3,
  periodStart: '2026-11-01',
  renewsAt: '2026-12-01T03:00:00Z',
  timeZone: 'America/Sao_Paulo',
  costs: { FLASHCARDS: 1, QUIZ: 1, NOTE_SUMMARY: 1, STUDY_PLAN: 3 },
  consent: { version: '0.1', accepted: false },
  ...over,
});

const consent: AiConsent = {
  version: '0.1',
  text: '# Uso de IA\n\n[TEXTO JURÍDICO PENDENTE: rascunho]\n\n## Seção\n\n- item',
  draft: true,
  status: { version: '0.1', accepted: false },
};

function setup(aiEnabled: boolean, handlers: Parameters<typeof mockApi>[0] = {}) {
  useAuthStore.getState().setSession('token', { ...testUser, aiEnabled });
  const fetchMock = mockApi({
    'GET /api/me/preferences': () => jsonResponse(200, { locale: 'pt-BR' }),
    'GET /api/me/sessions': () => jsonResponse(200, []),
    'GET /api/ai/usage': () => jsonResponse(200, usage()),
    'GET /api/ai/consent': () => jsonResponse(200, consent),
    ...handlers,
  });
  const rendered = renderWithProviders(routes, { initialEntries: ['/profile'] });
  return { fetchMock, user: userEvent.setup(), ...rendered };
}

function aiCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/ai/'));
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.unstubAllGlobals();
});

describe('Uso de IA', () => {
  it('com a IA desligada para a conta, nada aparece e nenhuma rota de IA é chamada', async () => {
    const { fetchMock } = setup(false);
    await screen.findByRole('region', { name: 'Privacidade e dados' });
    expect(screen.queryByRole('region', { name: 'Uso de IA' })).toBeNull();
    expect(screen.queryByText(/IA: \d+ de \d+/)).toBeNull();
    expect(aiCalls(fetchMock)).toHaveLength(0);
  });

  it('mostra usadas, limite, renovação no fuso da cota e o resumo da barra lateral', async () => {
    const { fetchMock } = setup(true);
    const card = await screen.findByRole('region', { name: 'Uso de IA' });
    await within(card).findByText('7');
    expect(within(card).getByText(/de 10 gerações usadas neste mês/)).toBeTruthy();
    expect(within(card).getByRole('progressbar', { name: /7 de 10/ })).toBeTruthy();
    expect(within(card).getByText(/Renova em 1 de dez/)).toBeTruthy();
    expect(within(card).getByText('Plano grátis')).toBeTruthy();
    // Barra lateral: leva ao cartão do Perfil.
    const link = screen.getAllByRole('link', { name: 'IA: 7 de 10 neste mês' })[0]!;
    expect(link.getAttribute('href')).toBe('/profile#ia');
    // O fuso vai junto (a renovação é no fuso do usuário).
    expect(String(aiCalls(fetchMock)[0]![0])).toContain('tz=');
  });

  it('aviso quando a IA está pausada ou cheia', async () => {
    setup(true, {
      'GET /api/ai/usage': () =>
        jsonResponse(200, usage({ available: false, unavailableReason: 'PAUSED' })),
    });
    expect(await screen.findByText(/A IA está pausada no momento/)).toBeTruthy();
  });

  it('aceitar o consentimento: texto, aviso de terceiros, caixa obrigatória e versão enviada', async () => {
    let accepted = false;
    const { user, fetchMock } = setup(true, {
      'GET /api/ai/usage': () =>
        jsonResponse(
          200,
          usage({
            consent: accepted
              ? {
                  version: '0.1',
                  accepted: true,
                  acceptedVersion: '0.1',
                  acceptedAt: '2026-11-20T12:00:00Z',
                }
              : { version: '0.1', accepted: false },
          }),
        ),
      'POST /api/ai/consent': () => {
        accepted = true;
        return jsonResponse(200, { version: '0.1', accepted: true });
      },
    });
    const card = await screen.findByRole('region', { name: 'Uso de IA' });
    await user.click(await within(card).findByRole('button', { name: 'Ler e aceitar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Consentimento de IA' });
    expect(
      within(dialog).getByText(
        'Seu material é processado por um serviço de IA de terceiros. Não envie dados sensíveis.',
      ),
    ).toBeTruthy();
    expect(await within(dialog).findByText('Rascunho: texto jurídico pendente')).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Uso de IA' })).toBeTruthy();

    const submit = within(dialog).getByRole('button', { name: 'Aceitar' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(dialog).getByRole('checkbox', { name: /Li e aceito/ }));
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const post = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/api/ai/consent') && init?.method === 'POST',
    )!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ version: '0.1' });
    expect(await within(card).findByText(/Aceito em/)).toBeTruthy();
  });

  it('revogar pede confirmação e chama DELETE', async () => {
    const { user, fetchMock } = setup(true, {
      'GET /api/ai/usage': () =>
        jsonResponse(
          200,
          usage({
            consent: {
              version: '0.1',
              accepted: true,
              acceptedVersion: '0.1',
              acceptedAt: '2026-11-20T12:00:00Z',
            },
          }),
        ),
      'DELETE /api/ai/consent': () => new Response(null, { status: 204 }),
    });
    const card = await screen.findByRole('region', { name: 'Uso de IA' });
    await user.click(await within(card).findByRole('button', { name: 'Revogar consentimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revogar o consentimento de IA?' });
    await user.click(within(dialog).getByRole('button', { name: 'Revogar consentimento' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => String(url).endsWith('/api/ai/consent') && init?.method === 'DELETE',
        ),
      ).toBe(true),
    );
  });
});
