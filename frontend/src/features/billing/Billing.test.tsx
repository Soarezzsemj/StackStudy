import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { Catalog, PlanCard, Subscription } from '@/lib/api/billing';
import * as navigation from '@/lib/navigation';
import { useAuthStore } from '@/stores/authStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Planos e assinatura (Fase 22): cartões, checkout com aceite, estados de "Minha assinatura",
// cancelamento com o aviso de somente leitura e o "processando" até o webhook.

const MB = 1024 * 1024;
const card = (plan: PlanCard['plan'], m: number, y: number, ai: number): PlanCard => ({
  plan,
  monthlyCents: m,
  yearlyCents: y,
  aiGenerations: ai,
  maxFileBytes: (plan === 'FREE' ? 5 : plan === 'STUDENT' ? 20 : 50) * MB,
  maxPages: plan === 'FREE' ? 20 : plan === 'STUDENT' ? 100 : 300,
  storageBytes: (plan === 'FREE' ? 50 : plan === 'STUDENT' ? 500 : 5120) * MB,
  historyDays: plan === 'FREE' ? 30 : 0,
  studyPlan: plan === 'FREE' ? 'NONE' : plan === 'STUDENT' ? 'SIMPLE' : 'FULL',
  aiModel: plan === 'FREE' ? 'standard' : plan === 'STUDENT' ? 'better' : 'advanced',
  earlyAccess: plan === 'PRO',
});

const catalog = (billingAvailable = true): Catalog => ({
  billingAvailable,
  provisional: true,
  currency: 'BRL',
  gracePeriodDays: 7,
  plans: [card('FREE', 0, 0, 10), card('STUDENT', 1990, 16800, 60), card('PRO', 4990, 42000, 200)],
  withdrawalText: '[TEXTO JURÍDICO PENDENTE: arrependimento]',
  refundText: '[TEXTO JURÍDICO PENDENTE: reembolso]',
});

const freeSub: Subscription = {
  billingEnabled: true,
  billingAvailable: true,
  plan: 'FREE',
  state: 'FREE',
  priceCents: 0,
  currency: 'BRL',
  cancelAtPeriodEnd: false,
  usage: {
    aiUsed: 7,
    aiLimit: 10,
    aiRenewsAt: '2026-12-01T03:00:00Z',
    storageUsed: 12 * MB,
    storageLimit: 50 * MB,
  },
  readOnly: { notes: false, studyPlans: 0 },
  onFree: { notes: false, studyPlans: 0 },
};

const activeSub: Subscription = {
  ...freeSub,
  plan: 'STUDENT',
  state: 'ACTIVE',
  interval: 'MONTH',
  priceCents: 1990,
  subscribedSince: '2026-09-28T12:00:00Z',
  currentPeriodEnd: '2026-12-28T12:00:00Z',
  usage: { ...freeSub.usage, aiUsed: 38, aiLimit: 60, storageLimit: 500 * MB },
  onFree: { notes: true, studyPlans: 2 },
};

function calls(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).split('?')[0] === path && (init?.method ?? 'GET') === method,
  );
}

function open(path: string, handlers: Parameters<typeof mockApi>[0], logged = true) {
  if (logged) useAuthStore.getState().setSession('token', testUser);
  else useAuthStore.getState().clear();
  const fetchMock = mockApi({
    'GET /api/billing/plans': () => jsonResponse(200, catalog()),
    ...handlers,
  });
  return { fetchMock, ...renderWithProviders(routes, { initialEntries: [path] }) };
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  vi.restoreAllMocks();
});

describe('Planos', () => {
  it('página pública: três cartões, limites e escolha leva ao cadastro', async () => {
    open('/planos', {}, false);
    const cards = await screen.findByRole('list', { name: 'Planos disponíveis' });
    expect(
      within(cards)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(['Grátis', 'Estudante', 'Pro']);
    expect(screen.getByText('60 gerações de IA por mês')).toBeInTheDocument();
    expect(screen.getByText('Arquivos de até 50 MB e 300 páginas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assinar Pro' })).toHaveAttribute(
      'href',
      '/signup?plano=PRO',
    );
    expect(screen.getByText(/Valores e limites provisórios/)).toBeInTheDocument();
    // Anual mostra o preço do ano e a economia.
    await userEvent.click(screen.getByRole('button', { name: 'Anual · economize 29%' }));
    expect(screen.getAllByText('/ ano').length).toBeGreaterThan(0);
  });

  it('no app: aceite obrigatório e "Continuar" vai para o Stripe (preço não sai do front)', async () => {
    const go = vi.spyOn(navigation, 'goTo').mockImplementation(() => undefined);
    const { fetchMock } = open('/plano', {
      'GET /api/billing/subscription': () => jsonResponse(200, freeSub),
      'POST /api/billing/checkout': () =>
        jsonResponse(200, { url: 'https://checkout.stripe.test/x' }),
    });
    expect(await screen.findByText('7 de 10')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Assinar Pro' }));
    expect(screen.getByText('Resumo: plano Pro')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar para o pagamento' }));
    expect(
      screen.getByText('Aceite os Termos de Uso e a Política de Privacidade para continuar.'),
    ).toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/api/billing/checkout')).toHaveLength(0);
    await user.click(screen.getByLabelText(/Li e aceito os/));
    await user.click(screen.getByRole('button', { name: 'Continuar para o pagamento' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://checkout.stripe.test/x'));
    const body = JSON.parse(String(calls(fetchMock, 'POST', '/api/billing/checkout')[0]![1]!.body));
    expect(body).toEqual({ plan: 'PRO', interval: 'MONTH' });
  });

  it('cobrança desligada: cartões aparecem e o pagamento diz "em breve"', async () => {
    open('/plano', {
      'GET /api/billing/plans': () => jsonResponse(200, catalog(false)),
      'GET /api/billing/subscription': () =>
        jsonResponse(200, { ...freeSub, billingEnabled: false, billingAvailable: false }),
    });
    expect(await screen.findByText('Assinaturas em breve')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Continuar para o pagamento' }),
    ).not.toBeInTheDocument();
  });
});

describe('Minha assinatura', () => {
  it('ativa: plano, valor, próxima cobrança e uso', async () => {
    open('/plano/assinatura', {
      'GET /api/billing/subscription': () => jsonResponse(200, activeSub),
    });
    expect(await screen.findByText('Ativo')).toBeInTheDocument();
    expect(screen.getByText('Estudante')).toBeInTheDocument();
    expect(screen.getByText(/28\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText('38 de 60')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar assinatura' })).toBeInTheDocument();
  });

  it.each([
    [
      { ...activeSub, state: 'CANCELING', cancelAtPeriodEnd: true },
      /Cancelamento agendado: seu plano continua ativo até 28\/12\/2026/,
    ],
    [
      { ...activeSub, state: 'PAST_DUE', graceUntil: '2026-12-08T12:00:00Z' },
      /Pagamento pendente\. Seu plano continua até 08\/12\/2026/,
    ],
    [
      { ...freeSub },
      'Você está no plano Grátis. Assine um plano pago para ter mais IA e mais espaço.',
    ],
  ] as const)('estado mostra o aviso certo', async (sub, text) => {
    open('/plano/assinatura', { 'GET /api/billing/subscription': () => jsonResponse(200, sub) });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('cancelar explica o que fica só leitura, pede confirmação e mostra "processando"', async () => {
    let state: Subscription = activeSub;
    const { fetchMock } = open('/plano/assinatura', {
      'GET /api/billing/subscription': () => jsonResponse(200, state),
      'POST /api/billing/cancel': () => {
        return new Response(null, { status: 202 });
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancelar assinatura?' });
    expect(
      within(dialog).getByText('No plano Grátis, isto fica somente leitura:'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('2 planos de estudo')).toBeInTheDocument();
    expect(within(dialog).getByText(/Nada é apagado/)).toBeInTheDocument();
    expect(within(dialog).getByText('[TEXTO JURÍDICO PENDENTE: reembolso]')).toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/api/billing/cancel')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await screen.findByText(/Processando… a confirmação do Stripe/)).toBeInTheDocument();
    expect(calls(fetchMock, 'POST', '/api/billing/cancel')).toHaveLength(1);
    // O webhook chegou: a tela para de processar e mostra o novo estado.
    state = { ...activeSub, state: 'CANCELING', cancelAtPeriodEnd: true };
    await waitFor(() => expect(screen.queryByText(/Processando…/)).not.toBeInTheDocument(), {
      timeout: 8000,
    });
    expect(screen.getByRole('button', { name: 'Retomar assinatura' })).toBeInTheDocument();
  });

  it('volta do checkout: "processando" até o webhook mudar o plano', async () => {
    let n = 0;
    open('/plano/assinatura?checkout=success', {
      'GET /api/billing/subscription': () => {
        n += 1;
        return jsonResponse(200, n === 1 ? freeSub : activeSub);
      },
    });
    expect(await screen.findByText(/Processando seu pagamento/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Ativo')).toBeInTheDocument(), { timeout: 8000 });
    expect(screen.queryByText(/Processando seu pagamento/)).not.toBeInTheDocument();
  });

  it('trocar de plano avisa se vale já ou na renovação', async () => {
    const { fetchMock } = open('/plano/assinatura', {
      'GET /api/billing/subscription': () => jsonResponse(200, activeSub),
      'POST /api/billing/change': () => jsonResponse(200, { immediate: true }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Mudar de plano' }));
    const dialog = screen.getByRole('dialog', { name: 'Mudar de plano' });
    expect(within(dialog).getByText(/Vale na renovação, em 28\/12\/2026/)).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText(/Pro · Mensal/));
    expect(within(dialog).getByText(/Vale agora/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar troca' }));
    await waitFor(() => expect(calls(fetchMock, 'POST', '/api/billing/change')).toHaveLength(1));
    expect(
      JSON.parse(String(calls(fetchMock, 'POST', '/api/billing/change')[0]![1]!.body)),
    ).toEqual({
      plan: 'PRO',
      interval: 'MONTH',
    });
  });
});
