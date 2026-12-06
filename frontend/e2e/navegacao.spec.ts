import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

const MENU_ROUTES = [
  { path: '/', label: /cockpit/i },
  { path: '/stack', label: /the stack/i },
  { path: '/schedule', label: /horários/i },
  { path: '/deep-work', label: /deep work/i },
  { path: '/flashcards', label: /flashcards/i },
  { path: '/quizzes', label: /questionários/i },
  { path: '/notebooks', label: /cadernos/i },
  { path: '/grades', label: /grade predictor|notas/i },
  { path: '/roadmaps', label: /roadmaps/i },
  { path: '/rooms', label: /salas/i },
];

test.describe('Navegação', () => {
  test('todos os itens do menu abrem sem erro e Ctrl+K funciona', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();

    const viewport = page.viewportSize();
    const isDrawerViewport = Boolean(viewport && viewport.width < 1024);

    for (const item of MENU_ROUTES) {
      if (isDrawerViewport) {
        await page.getByRole('button', { name: /abrir menu/i }).click();
        const drawer = page.getByRole('dialog');
        await expect(drawer).toBeVisible();
        await drawer.locator(`a[href="${item.path}"]`).first().click();
        await expect(drawer).toBeHidden();
      } else {
        await page.locator(`aside a[href="${item.path}"]`).first().click();
      }
      await expect(page).toHaveURL(new RegExp(`${item.path === '/' ? '/$' : item.path}`));
      await expect(page.locator('main')).toBeVisible();
    }

    // Atalho Ctrl+K abre paleta de comandos e Esc fecha
    await page.keyboard.press('Control+k');
    const palette = page.locator('[cmdk-dialog], [role="dialog"]').last();
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    consoleCollector.assertNoErrors();
  });
});
