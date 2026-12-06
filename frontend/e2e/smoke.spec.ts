import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test('a home carrega sem erro no console', async ({ page }) => {
  const consoleCollector = collectConsole(page);
  await setupMockApi(page, { authenticated: true });

  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
  await expect(page.locator('main')).toBeVisible();

  consoleCollector.assertNoErrors();
});
