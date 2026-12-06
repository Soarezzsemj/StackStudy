import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { getE2eCredentials } from './helpers/env';
import { setupMockApi } from './helpers/mockApi';

test.describe('Autenticação', () => {
  test('rota protegida sem login redireciona para /login', async ({ page }) => {
    const consoleCollector = collectConsole(page, { allowAnonymousRefresh401: true });
    await setupMockApi(page, { authenticated: false });

    await page.goto('/stack');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('input[name="email"]')).toBeVisible();

    consoleCollector.assertNoErrors();
  });

  test('login válido, persistência ao recarregar e logout', async ({ page }) => {
    const consoleCollector = collectConsole(page, { allowAnonymousRefresh401: true });
    await setupMockApi(page, { authenticated: false });
    const { email, password } = getE2eCredentials();

    await page.goto('/login');
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('main')).toBeVisible();

    // Sessão persiste ao recarregar (mock mantém isAuthenticated = true no POST /api/auth/refresh)
    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('main')).toBeVisible();

    // Logout: no mobile abre a gaveta antes de clicar em Sair
    const viewport = page.viewportSize();
    if (viewport && viewport.width < 1024) {
      await page.getByRole('button', { name: /abrir menu/i }).click();
    }
    await page.getByRole('button', { name: /sair/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    consoleCollector.assertNoErrors();
  });

  test('senha errada exibe mensagem de erro sem quebrar a página', async ({ page }) => {
    const consoleCollector = collectConsole(page, {
      allowAnonymousRefresh401: true,
      allowedResponses: [{ method: 'POST', pathname: '/api/auth/login', status: 401 }],
    });
    await setupMockApi(page, { authenticated: false });
    const { email } = getE2eCredentials();

    await page.goto('/login');
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill('senha-incorreta-e2e');
    await page.locator('button[type="submit"]').click();

    await expect(page.locator('[role="alert"]')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    consoleCollector.assertNoErrors();
  });
});
