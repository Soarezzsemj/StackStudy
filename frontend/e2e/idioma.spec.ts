import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

const RAW_I18N_KEY_RE =
  /\b(?:nav|pages|auth|common|stack|deepwork|flashcards|grades|schedule|notebooks|rooms|roadmaps|profile)\.[a-zA-Z0-9_.-]+\b/;

test.describe('Idioma (i18n)', () => {
  test('troca pt-BR para en sem deixar chaves cruas visíveis', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    test.setTimeout(180_000);
    await page.goto('/profile');
    await expect(page.locator('main')).toBeVisible();

    // Verifica que não há chave crua em pt-BR
    const bodyPt = await page.locator('main').innerText();
    expect(bodyPt).not.toMatch(RAW_I18N_KEY_RE);

    // Troca o idioma pelo seletor da barra lateral (grupo "Idioma", botão EN)
    // Abaixo de 1024 px o seletor mora na gaveta do menu
    const width = page.viewportSize()?.width ?? 1366;
    if (width < 1024) {
      await page.getByRole('button', { name: /abrir menu/i }).click();
    }
    await page.getByRole('button', { name: /^EN/ }).click();
    if (width < 1024) {
      await page.keyboard.press('Escape');
    }
    await expect(page.locator('main')).toContainText(/profile/i, { timeout: 15_000 });
    await expect(page.locator('main')).not.toContainText('Preferências');

    // Em inglês também não pode haver chave crua, nem nas outras telas principais
    for (const route of ['/profile', '/stack', '/deep-work', '/flashcards', '/schedule']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      const bodyEn = await page.locator('main').innerText();
      expect(bodyEn, 'chave de tradução crua em ' + route).not.toMatch(RAW_I18N_KEY_RE);
    }

    consoleCollector.assertNoErrors();
  });
});
