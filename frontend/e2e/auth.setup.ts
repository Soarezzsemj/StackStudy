import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { test as setup, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { getE2eCredentials } from './helpers/env';
import { setupMockApi } from './helpers/mockApi';

const AUTH_FILE = 'e2e/.auth/user.json';

setup('autenticar sessão inicial para reutilização', async ({ page }) => {
  const consoleCollector = collectConsole(page, { allowAnonymousRefresh401: true });
  await setupMockApi(page, { authenticated: false });

  const { email, password } = getE2eCredentials();
  await page.goto('/login');

  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('body')).toBeVisible();

  mkdirSync(dirname(AUTH_FILE), { recursive: true });
  await page.context().storageState({ path: AUTH_FILE });

  consoleCollector.assertNoErrors();
});
