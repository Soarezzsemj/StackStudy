import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

const RAW_I18N_KEY_RE = /\b(?:nav|pages|auth|common|stack|deepwork|flashcards|grades|schedule|notebooks|rooms|roadmaps|profile)\.[a-zA-Z0-9_.-]+\b/;

test.describe('Idioma (i18n)', () => {
  test('troca pt-BR para en sem deixar chaves cruas visíveis', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/profile');
    await expect(page.locator('main')).toBeVisible();

    // Verifica que não há chave crua em pt-BR
    const bodyPt = await page.locator('main').innerText();
    expect(bodyPt).not.toMatch(RAW_I18N_KEY_RE);

    // Muda idioma para inglês na seção de preferências
    const prefsTab = page.getByRole('button', { name: /preferências/i }).first();
    if (await prefsTab.isVisible().catch(() => false)) {
      await prefsTab.click();
    }

    const langSelect = page.locator('select').filter({ has: page.locator('option[value="en"]') }).first();
    await expect(langSelect).toBeVisible();
    await langSelect.selectOption('en');

    // Confere mudança para inglês e ausência de chaves cruas
    await expect(page.locator('main')).toContainText(/profile|preferences|language/i);
    const bodyEn = await page.locator('main').innerText();
    expect(bodyEn).not.toMatch(RAW_I18N_KEY_RE);

    consoleCollector.assertNoErrors();
  });
});
