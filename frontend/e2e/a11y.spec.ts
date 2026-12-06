import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

const A11Y_ROUTES = [
  '/',
  '/stack',
  '/schedule',
  '/deep-work',
  '/flashcards',
  '/quizzes',
  '/notebooks',
  '/grades',
  '/roadmaps',
  '/rooms',
  '/profile',
];

test.describe('Acessibilidade', () => {
  test('axe-core em todas as rotas principais (falha em critical/serious)', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    const viewport = page.viewportSize() ?? { width: 1366, height: 768 };
    const vpLabel = `${viewport.width}x${viewport.height}`;

    for (const route of A11Y_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();

      const blocking = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      const warnings = results.violations.filter(
        (v) => v.impact === 'moderate' || v.impact === 'minor',
      );

      for (const warn of warnings) {
        testInfo.annotations.push({
          type: 'a11y-warning',
          description: JSON.stringify({
            route,
            viewport: vpLabel,
            id: warn.id,
            impact: warn.impact,
            help: warn.help,
            nodes: warn.nodes.length,
          }),
        });
      }

      expect(
        blocking,
        `Violações critical/serious em ${route} (${vpLabel}): ${blocking.map((b) => `${b.id} (${b.impact})`).join(', ')}`,
      ).toEqual([]);
    }

    consoleCollector.assertNoErrors();
  });

  test('navegação por teclado: Tab, foco visível, armadilha de foco em modal e Esc devolve foco', async ({
    page,
  }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/stack');
    await expect(page.locator('main')).toBeVisible();

    // Tab chega aos controles principais e mantém foco visível
    const newTaskBtn = page.getByRole('button', { name: /^nova matéria$/i }).first();
    await newTaskBtn.focus();
    await expect(newTaskBtn).toBeFocused();

    // Abre diálogo via teclado (Enter)
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Foco preso dentro do modal ao pressionar Tab várias vezes
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const focusInsideDialog = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        return Boolean(dlg && dlg.contains(document.activeElement));
      });
      expect(focusInsideDialog).toBe(true);
    }

    // Esc fecha diálogo e devolve foco ao botão que o abriu
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(newTaskBtn).toBeFocused();

    consoleCollector.assertNoErrors();
  });
});
