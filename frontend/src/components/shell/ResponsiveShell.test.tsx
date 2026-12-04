import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { routes } from '@/app/router';
import type { Semester, Subject } from '@/lib/api/stack';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { emptyOverview, jsonResponse, mockApi, renderWithProviders, testUser } from '@/test/utils';

// Fase 26: barra lateral em tela baixa (1366x768) e gaveta do celular com muitas matérias. O jsdom
// não calcula layout: aqui fica a estrutura que garante o comportamento (a medida real está em
// docs/qa-responsividade.md, pelo scripts/qa-responsive.mjs).

const semester: Semester = {
  id: 's1',
  name: '2026.2',
  startDate: '2026-08-01',
  endDate: '2026-12-15',
  archived: false,
  current: true,
};

// 12 matérias de áreas diferentes.
const NAMES = [
  'Anatomia',
  'História da Arte',
  'Microeconomia',
  'Psicologia',
  'Química Orgânica',
  'Teoria Literária',
  'Estatística',
  'Direito Civil',
  'Sociologia',
  'Farmacologia',
  'Cálculo I',
  'Inglês',
];
const subjects: Subject[] = NAMES.map((name, i) => ({
  id: `sub${i}`,
  semesterId: 's1',
  name,
  credits: 4,
  color: '#6aa7ff',
  status: 'IN_PROGRESS',
  pendingTasks: 0,
}));

function setup() {
  useAuthStore.getState().setSession('token', testUser);
  mockApi({
    'GET /api/semesters': () => jsonResponse(200, [semester]),
    'GET /api/subjects': () => jsonResponse(200, subjects),
    'GET /api/grades/overview': () =>
      jsonResponse(200, { ...emptyOverview, semesterId: 's1', subjects: [] }),
  });
  renderWithProviders(routes, { initialEntries: ['/flashcards'] });
  return userEvent.setup();
}

afterEach(() => {
  cleanup();
  useAuthStore.getState().clear();
  useUiStore.getState().setMobileNavOpen(false);
  vi.unstubAllGlobals();
});

describe('Barra lateral rolável', () => {
  it('the whole sidebar scrolls and the subjects never shrink to zero', async () => {
    setup();
    const region = await screen.findByRole('region', { name: 'Matérias · 2026.2' });
    const scroller = region.closest('[data-sidebar-scroll]');
    expect(scroller).toHaveClass('overflow-y-auto', 'h-full');
    // Antes era `min-h-0 flex-1`: encolhia até 0 px em 1366x768.
    expect(region).not.toHaveClass('min-h-0');
    expect(region).toHaveClass('shrink-0', 'min-h-[9rem]');
    // Quadradinhos tocáveis (4,5rem = 72px de altura mínima) e o rodapé depois deles no DOM.
    const tiles = within(region).getAllByRole('button');
    expect(tiles).toHaveLength(8);
    for (const tile of tiles) expect(tile).toHaveClass('min-h-[4.5rem]');
    const legal = within(scroller as HTMLElement).getByRole('navigation', {
      name: 'Documentos legais',
    });
    expect(region.compareDocumentPosition(legal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Links legais com 44px de altura para o toque.
    for (const link of within(legal).getAllByRole('link')) expect(link).toHaveClass('link-target');
  });

  it('mobile drawer: focus goes in, Tab is trapped, subjects are tappable and Esc returns focus', async () => {
    const user = setup();
    await screen.findByRole('region', { name: 'Matérias · 2026.2' });
    const opener = screen.getByRole('button', { name: 'Abrir menu' });
    await user.click(opener);

    const drawer = screen.getByRole('dialog', { name: 'Navegação principal' });
    const close = within(drawer).getByRole('button', { name: 'Fechar menu' });
    expect(close).toHaveFocus();
    // A gaveta rola por inteiro (mesma barra lateral).
    expect(drawer.querySelector('[data-sidebar-scroll]')).toHaveClass('overflow-y-auto');
    const region = within(drawer).getByRole('region', { name: 'Matérias · 2026.2' });
    expect(within(region).getAllByRole('button')[0]).toHaveClass('min-h-[4.5rem]');

    // Shift+Tab no primeiro vai para o último item da gaveta (sem sair dela).
    await user.tab({ shift: true });
    expect(drawer).toContainElement(document.activeElement as HTMLElement);
    await user.tab();
    expect(close).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Navegação principal' })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
