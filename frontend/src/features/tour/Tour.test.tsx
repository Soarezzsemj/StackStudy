import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import i18n from '@/i18n';
import type { CockpitData } from '@/lib/api/cockpit';
import type { User } from '@/lib/api/types';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';
import { placeBalloon } from './tourPosition';
import { tourSteps } from './tourSteps';

const brandNew: CockpitData = {
  timeZone: 'UTC',
  today: '2026-12-04',
  focus: {
    todaySeconds: 0,
    weekSeconds: 0,
    dailyGoalSeconds: 3600,
    weeklyGoalSeconds: 36000,
    currentStreak: 0,
    longestStreak: 0,
  },
  heatmap: { from: '2026-09-14', to: '2026-12-04', days: [] },
  tasks: { overdueCount: 0, upcomingCount: 0, overdue: [], upcoming: [] },
  flashcards: { dueToday: 0, newToday: 0, reviewsToday: 0, totalCards: 0, decks: 0 },
  atRisk: [],
  onboarding: {
    hasSemester: false,
    hasSubject: false,
    hasTask: false,
    hasFocusSession: false,
    hasDeck: false,
  },
};

/** Conta que já configurou tudo: o bloco "Primeiros passos" não existe na tela. */
const setUp: CockpitData = {
  ...brandNew,
  onboarding: {
    hasSemester: true,
    hasSubject: true,
    hasTask: true,
    hasFocusSession: true,
    hasDeck: true,
  },
};

const saved: string[] = [];

function openApp(user: Partial<User> = {}, { cockpit = brandNew, path = '/' } = {}) {
  saved.length = 0;
  mockApi({
    'GET /api/cockpit': () => jsonResponse(200, cockpit),
    'PUT /api/me/onboarding-tour': (init) => {
      const { status } = JSON.parse(String(init?.body)) as { status: string };
      saved.push(status);
      return jsonResponse(200, { status });
    },
  });
  useAuthStore.setState({
    status: 'authenticated',
    accessToken: 'token',
    user: { ...testUser, onboardingTourStatus: 'PENDING', ...user },
  });
  return renderWithProviders(routes, { initialEntries: [path] });
}

const welcome = () => screen.findByRole('dialog', { name: 'Bem-vindo ao StackStudy' });

async function start(user: ReturnType<typeof userEvent.setup>) {
  const button = within(await welcome()).getByRole('button', { name: 'Começar o tour' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
}

const step = (name: string) => screen.findByRole('dialog', { name });

describe('tour guiado', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('não aparece antes do aceite dos Termos', async () => {
    openApp({ legalUpdateRequired: true });
    expect(
      await screen.findByRole('heading', { name: /Atualizamos os Termos/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('não aparece para quem já concluiu', async () => {
    openApp({ onboardingTourStatus: 'COMPLETED' });
    expect(await screen.findByRole('heading', { name: 'Primeiros passos' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Fora do tour, a conta nova continua só com o checklist.
    expect(screen.queryByRole('heading', { name: 'Últimas semanas' })).not.toBeInTheDocument();
  });

  it('"Agora não" grava SKIPPED e avisa onde refazer', async () => {
    const user = userEvent.setup();
    openApp();
    await user.click(within(await welcome()).getByRole('button', { name: 'Agora não' }));
    expect(await screen.findByText(/depois em Perfil › Ajuda/)).toBeInTheDocument();
    await waitFor(() => expect(saved).toEqual(['SKIPPED']));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useAuthStore.getState().user?.onboardingTourStatus).toBe('SKIPPED');

    // "Refazer tour" do aviso reabre.
    await user.click(screen.getByRole('button', { name: 'Refazer tour' }));
    expect(await welcome()).toBeInTheDocument();
  });

  it('percorre os 23 passos com as setas e "Concluir" grava COMPLETED', async () => {
    const user = userEvent.setup();
    openApp();
    await start(user);
    const first = await step('Cockpit');
    expect(first).toHaveAttribute('aria-modal', 'true');
    expect(within(first).getByText(/Passo 1 de 23 · O que é/)).toBeInTheDocument();
    expect(await screen.findByTestId('tour-spotlight')).toBeInTheDocument();

    for (const name of [
      'Bloco: Resumo do dia',
      'Bloco: Prazos',
      'Bloco: Primeiros passos',
      'Bloco: Últimas semanas',
      'The Stack',
      'The Stack: como usar',
    ]) {
      await user.keyboard('{ArrowRight}');
      expect(await step(name)).toBeInTheDocument();
    }
    await user.keyboard('{ArrowLeft}');
    expect(await step('The Stack')).toBeInTheDocument();
    for (let i = 6; i < 23; i++) await user.keyboard('{ArrowRight}');
    expect(await step('Salas de estudo: como usar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Terminar' }));

    const end = await step('Pronto, é só começar');
    await user.click(within(end).getByRole('button', { name: 'Concluir' }));
    expect(await screen.findByText(/Tour concluído/)).toBeInTheDocument();
    await waitFor(() => expect(saved).toEqual(['COMPLETED']));
  });

  it('o botão "Pular tour" grava SKIPPED', async () => {
    const user = userEvent.setup();
    openApp();
    await start(user);
    await user.click(within(await step('Cockpit')).getByRole('button', { name: 'Pular tour' }));
    await waitFor(() => expect(saved).toEqual(['SKIPPED']));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('prende o foco, ignora Ctrl K e sai com Esc como "Pular"', async () => {
    const user = userEvent.setup();
    openApp();
    await start(user);
    const dialog = await step('Cockpit');
    const next = within(dialog).getByRole('button', { name: 'Próximo' });
    await waitFor(() => expect(next).toHaveFocus());
    await user.tab();
    expect(within(dialog).getByRole('button', { name: 'Pular tour' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(next).toHaveFocus();
    await user.keyboard('{Control>}k{/Control}');
    expect(useUiStore.getState().paletteOpen).toBe(false);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(saved).toEqual(['SKIPPED']));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(document.getElementById('main')).toHaveFocus());
  });

  it('pula o passo cujo elemento não existe na tela', async () => {
    const user = userEvent.setup();
    openApp({}, { cockpit: setUp });
    await start(user);
    const first = await step('Cockpit');
    expect(within(first).getByText(/Passo 1 de 22 ·/)).toBeInTheDocument();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    await step('Bloco: Prazos');
    await user.keyboard('{ArrowRight}');
    expect(await step('Bloco: Últimas semanas')).toBeInTheDocument();
  });

  it('pula o elemento que sumiu depois de o tour começar', async () => {
    const user = userEvent.setup();
    openApp();
    await start(user);
    await step('Cockpit');
    document.querySelector('[data-tour="cockpit-today"]')?.removeAttribute('data-tour');
    await user.keyboard('{ArrowRight}');
    expect(await step('Bloco: Prazos')).toBeInTheDocument();
    expect(screen.getByText(/Passo 2 de 22 ·/)).toBeInTheDocument();
  });

  it('"Refazer tour" no Perfil reabre no Cockpit sem desfazer o COMPLETED', async () => {
    const user = userEvent.setup();
    const { router } = openApp({ onboardingTourStatus: 'COMPLETED' }, { path: '/profile' });
    await user.click(await screen.findByRole('button', { name: 'Refazer tour' }));
    expect(await welcome()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(useAuthStore.getState().user?.onboardingTourStatus).toBe('COMPLETED');
  });

  it('no celular, o passo de menu abre a gaveta e o balão vira painel', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 767.98px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const user = userEvent.setup();
    openApp();
    await start(user);
    const first = await step('Cockpit');
    expect(first.className).toContain('bottom-0');
    await waitFor(() => expect(useUiStore.getState().mobileNavOpen).toBe(true));
    await user.keyboard('{ArrowRight}');
    await step('Bloco: Resumo do dia');
    expect(useUiStore.getState().mobileNavOpen).toBe(false);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.body.dataset.tourSheet).toBeUndefined());
  });
});

describe('passos do tour', () => {
  it('só fala de IA com a IA ligada, sempre com 3 ou 4 itens por tela', () => {
    for (const aiEnabled of [false, true]) {
      const steps = tourSteps({ aiEnabled });
      expect(steps).toHaveLength(23);
      for (const s of steps.filter((x) => x.items.length > 0)) {
        expect(s.items.length).toBeGreaterThanOrEqual(3);
        expect(s.items.length).toBeLessThanOrEqual(4);
        expect(s.items.includes('ai')).toBe(aiEnabled && /flashcards|notebooks/.test(s.key));
      }
    }
  });

  it('tem todos os textos nos dois idiomas', () => {
    for (const lng of ['pt-BR', 'en']) {
      for (const aiEnabled of [false, true]) {
        for (const s of tourSteps({ aiEnabled })) {
          const base = `tour.steps.${s.key}`;
          const keys = [`${base}.title`, `${base}.tip`, `${base}.${s.aiText ? 'bodyAi' : 'body'}`];
          for (const item of s.items) keys.push(`${base}.items.${item}.k`);
          for (const key of keys) expect(i18n.exists(key, { lng }), `${lng} ${key}`).toBe(true);
        }
      }
    }
  });

  it('coloca o balão ao lado, abaixo, acima ou por cima, sem sair da janela', () => {
    const balloon = { width: 400, height: 300 };
    const viewport = { width: 1366, height: 768 };
    const at = (top: number, left: number, width: number, height: number) =>
      placeBalloon({ top, left, width, height }, balloon, viewport);
    expect(at(100, 16, 216, 44).side).toBe('right');
    expect(at(80, 300, 1000, 120).side).toBe('bottom');
    expect(at(500, 300, 1000, 200).side).toBe('top');
    expect(at(40, 300, 1000, 700).side).toBe('overlay');
    expect(at(760, 16, 216, 44).top + balloon.height).toBeLessThanOrEqual(viewport.height);
  });
});
