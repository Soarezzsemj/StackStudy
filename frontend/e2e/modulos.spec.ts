import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Módulos principais', () => {
  test('Cadernos abre lista e cria/edita nota', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const stamp = Date.now();
    const noteTitle = `e2e-nota-${stamp}`;

    await page.goto('/notebooks');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main').getByText('Resumo de Grafos').first()).toBeVisible();

    // Nova nota: abre o editor; título e texto aceitam digitação
    await page.getByRole('button', { name: /^nota$/i }).click();
    const titleInput = page.getByLabel('Título da nota');
    await expect(titleInput).toBeVisible();
    await titleInput.fill(noteTitle);
    await page.getByLabel('Texto da nota (Markdown)').fill(`# ${noteTitle}

Corpo e2e #e2e`);
    await expect(titleInput).toHaveValue(noteTitle);

    consoleCollector.assertNoErrors();
  });

  test('Grade Predictor abre visão geral sem erros', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/grades');
    await expect(page.locator('main')).toBeVisible();
    await expect(
      page
        .locator('main')
        .getByText(/Algoritmos e Estruturas de Dados/i)
        .first(),
    ).toBeVisible();

    consoleCollector.assertNoErrors();
  });

  test('Roadmaps lista trilhas e abre detalhe', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/roadmaps');
    await expect(page.locator('main')).toBeVisible();
    await expect(
      page
        .locator('main')
        .getByText(/Ciência da Computação/i)
        .first(),
    ).toBeVisible();

    await page
      .getByRole('link', { name: /Ciência da Computação/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/roadmaps\/ciencia-da-computacao/);

    consoleCollector.assertNoErrors();
  });

  test('Salas de estudo lista salas e abre criação de sala', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/rooms');
    await expect(page.locator('main')).toBeVisible();
    await expect(
      page
        .locator('main')
        .getByText(/Foco Noturno/i)
        .first(),
    ).toBeVisible();

    const createBtn = page.getByRole('button', { name: /^criar sala/i }).first();
    await createBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    consoleCollector.assertNoErrors();
  });

  test('Perfil abre e exibe abas sem erro', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/profile');
    await expect(page.locator('main')).toBeVisible();
    await expect(
      page
        .locator('main')
        .getByText(/Estudante E2E/i)
        .first(),
    ).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
