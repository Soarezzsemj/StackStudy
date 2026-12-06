import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Aceite de Termos', () => {
  test('usuário com legalUpdateRequired vê aceite dos Termos antes de usar o app', async ({
    page,
  }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true, legalUpdateRequired: true });

    await page.goto('/');
    await expect(page.locator('#legal-acceptTerms')).toBeVisible();
    await expect(page.locator('#legal-confirmAge')).toBeVisible();

    await page.locator('#legal-acceptTerms').check();
    await page.locator('#legal-confirmAge').check();
    await page.locator('button[type="submit"]').click();

    await expect(page.locator('main')).toBeVisible();
    consoleCollector.assertNoErrors();
  });
});
