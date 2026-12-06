import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Deep Work', () => {
  test('inicia sessão, pausa, retoma, conclui e registra no histórico', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const note = `e2e-commit-${Date.now()}`;

    await page.goto('/deep-work');
    await expect(page.getByRole('heading', { name: /deep work/i }).first()).toBeVisible();

    // O relógio nunca pode mostrar NaN (regressão de formato de resposta)
    await expect(page.getByText(/NaN/)).toHaveCount(0);

    // Escolhe a matéria e inicia
    await page.locator('main select').first().selectOption({ index: 1 });
    await page.getByRole('button', { name: /iniciar foco/i }).click();
    await expect(page.getByRole('button', { name: /^pausar/i })).toBeVisible();

    // Pausa e retoma
    await page.getByRole('button', { name: /^pausar/i }).click();
    await expect(page.getByRole('button', { name: /^retomar/i })).toBeVisible();
    await page.getByRole('button', { name: /^retomar/i }).click();
    await expect(page.getByRole('button', { name: /^pausar/i })).toBeVisible();

    // Conclui pelo diálogo, com a commit message
    await page.getByRole('button', { name: /^concluir/i }).click();
    const dialog = page.getByRole('dialog', { name: /concluir sessão/i });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/commit message/i).fill(note);
    await dialog.getByRole('button', { name: /^concluir/i }).click();
    await expect(dialog).toBeHidden();

    // Volta ao estado inicial e a sessão aparece no histórico
    await expect(page.getByRole('button', { name: /iniciar foco/i })).toBeVisible();
    await expect(page.getByText(note).first()).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
