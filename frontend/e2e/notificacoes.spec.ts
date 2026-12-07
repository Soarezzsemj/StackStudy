import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

// Fase 29: sino de avisos, com a API simulada (nenhuma chamada real, nenhum websocket).

const bell = (page: Page) => page.getByRole('button', { name: /^Notificações, \d+ não lidas$/ });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Notificações' });

/** Simula "voltar o foco para a janela" (o TanStack Query escuta visibilitychange). */
async function returnToWindow(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
}

test.describe('Sino de avisos (Fase 29)', () => {
  test('contador, painel, filtros e abrir o destino marcando como lido', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    const mock = await setupMockApi(page, { authenticated: true });
    mock.notices.add({
      type: 'QUIZ_READY',
      params: { name: 'Biologia', count: 8 },
      link: '/quizzes',
      createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
    });
    mock.notices.add({
      type: 'CARDS_READY',
      params: { name: 'Anatomia', count: 12 },
      link: '/flashcards',
      createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      readAt: new Date().toISOString(),
    });

    await page.goto('/');
    await expect(bell(page)).toHaveAccessibleName('Notificações, 1 não lidas');
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'false');

    await bell(page).click();
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page).getByText('Questionário pronto')).toBeVisible();
    await expect(panel(page).getByText('Biologia: 8 questões.')).toBeVisible();
    await expect(panel(page).getByText('Flashcards prontos')).toBeVisible();
    await expect(panel(page).getByText('Os avisos ficam por 30 dias')).toBeVisible();

    await panel(page).getByRole('button', { name: 'Não lidas (1)' }).click();
    await expect(panel(page).getByText('Flashcards prontos')).toHaveCount(0);

    await panel(page)
      .getByRole('button', { name: /Questionário pronto/ })
      .click();
    await expect(page).toHaveURL(/\/quizzes$/);
    await expect(panel(page)).toHaveCount(0);
    await expect(bell(page)).toHaveAccessibleName('Notificações, 0 não lidas');
    expect(mock.notices.items.find((n) => n.type === 'QUIZ_READY')?.readAt).toBeTruthy();
    expect(consoleCollector.errors).toEqual([]);
  });

  test('aviso novo aparece sem recarregar a página, depois de voltar o foco, com toast', async ({
    page,
  }) => {
    const mock = await setupMockApi(page, { authenticated: true });
    await page.goto('/');
    await expect(bell(page)).toHaveAccessibleName('Notificações, 0 não lidas');
    await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
    // A primeira leitura da contagem precisa ter terminado (senão o foco reaproveita o pedido em voo).
    await page.waitForLoadState('networkidle');

    // A geração terminou em outra aba: o servidor criou o aviso.
    mock.notices.add({
      type: 'CARDS_READY',
      params: { name: 'Anatomia', count: 12 },
      link: '/flashcards',
    });
    await returnToWindow(page);

    await expect(bell(page)).toHaveAccessibleName('Notificações, 1 não lidas');
    await expect(
      page.locator('[aria-live="polite"]').getByText('Flashcards prontos'),
    ).toBeVisible();
    await page
      .locator('[aria-live="polite"]')
      .getByRole('button', { name: /Flashcards prontos/ })
      .click();
    await expect(page).toHaveURL(/\/flashcards$/);
  });

  test('limpar todas esvazia e desfazer restaura', async ({ page }) => {
    const mock = await setupMockApi(page, { authenticated: true });
    mock.notices.add({
      type: 'DUE_SOON',
      params: { title: 'Lista 3', dueAt: new Date(Date.now() + 5 * 3_600_000).toISOString() },
      link: '/stack',
    });
    mock.notices.add({ type: 'GOAL_REACHED', params: { minutes: 600 }, link: '/deep-work' });
    await page.goto('/');
    await bell(page).click();
    await expect(panel(page).getByText('Prazo em breve')).toBeVisible();
    await expect(panel(page).getByText('Meta da semana batida')).toBeVisible();

    await panel(page).getByRole('button', { name: 'Limpar todas' }).click();
    await expect(panel(page).getByText('Nenhum aviso por aqui')).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName('Notificações, 0 não lidas');

    await panel(page).getByRole('button', { name: 'Desfazer' }).click();
    await expect(panel(page).getByText('Prazo em breve')).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName('Notificações, 2 não lidas');
  });

  test('Esc fecha o painel e devolve o foco ao sino; setas percorrem a lista', async ({ page }) => {
    const mock = await setupMockApi(page, { authenticated: true });
    mock.notices.add({ type: 'QUIZ_READY', params: { name: 'A', count: 1 }, link: '/quizzes' });
    mock.notices.add({ type: 'CARDS_READY', params: { name: 'B', count: 2 }, link: '/flashcards' });
    await page.goto('/');
    await bell(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();

    const items = panel(page).locator('[data-notice-item]');
    await items.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(items.first()).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(bell(page)).toBeFocused();
  });

  test('painel cabe na tela, sem rolagem horizontal, e passa no axe', async ({ page }) => {
    const mock = await setupMockApi(page, { authenticated: true });
    for (let i = 0; i < 8; i++) {
      mock.notices.add({
        type: 'QUIZ_READY',
        params: { name: `Questionário com um nome bem comprido número ${i}`, count: i + 1 },
        link: '/quizzes',
      });
    }
    await page.goto('/');
    await bell(page).click();
    await expect(panel(page)).toBeVisible();

    const viewport = page.viewportSize()!;
    const box = (await panel(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // A rolagem é por dentro: o botão do sino mede 44 px.
    const bellBox = (await bell(page).boundingBox())!;
    expect(bellBox.width).toBeGreaterThanOrEqual(44);
    expect(bellBox.height).toBeGreaterThanOrEqual(44);

    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(
      results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious'),
    ).toEqual([]);
  });

  test('com a aba oculta nenhuma consulta de avisos é feita (nem a lenta, de 5 min)', async ({
    page,
  }) => {
    await page.clock.install();
    const mock = await setupMockApi(page, { authenticated: true });
    await page.goto('/');
    await expect(bell(page)).toBeVisible();

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    mock.notices.requests.length = 0;
    await page.clock.fastForward('11:00');
    await page.waitForTimeout(300);
    expect(mock.notices.requests).toEqual([]);

    // Volta a ficar visível: confere de novo.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => mock.notices.requests.length).toBeGreaterThan(0);
  });

  test('Perfil › Avisos: um interruptor por tipo, tudo ligado, avisos do navegador desligados', async ({
    page,
  }) => {
    const mock = await setupMockApi(page, { authenticated: true });
    await page.goto('/profile#avisos');
    const main = page.locator('main');
    for (const name of [
      'Flashcards prontos',
      'Questionário pronto',
      /Prazos em breve/,
      'Meta da semana batida',
    ]) {
      await expect(main.getByRole('checkbox', { name })).toBeChecked();
    }
    await expect(main.getByRole('checkbox', { name: 'Avisos do navegador' })).not.toBeChecked();

    await main.getByRole('checkbox', { name: /Prazos em breve/ }).click();
    await expect.poll(() => mock.notices.prefs.dueSoon).toBe(false);
    expect(mock.notices.prefs.cardsReady).toBe(true);
  });
});
