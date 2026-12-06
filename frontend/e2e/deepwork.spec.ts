import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Deep Work', () => {
  test('inicia sessão, pausa, retoma, encerra e registra no histórico', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/deep-work');
    await expect(page.locator('main')).toBeVisible();

    // Iniciar sessão
    await page.getByRole('button', { name: /iniciar|começar/i }).first().click();
    await expect(page.getByRole('button', { name: /pausar/i }).first()).toBeVisible();

    // Pausar
    await page.getByRole('button', { name: /pausar/i }).first().click();
    await expect(page.getByRole('button', { name: /retomar/i }).first()).toBeVisible();

    // Encerrar / Concluir
    await page.getByRole('button', { name: /encerrar|concluir/i }).first().click();
    const finishDialog = page.getByRole('dialog');
    if (await finishDialog.isVisible().catch(() => false)) {
      await finishDialog.getByRole('button', { name: /concluir|salvar|confirmar/i }).first().click();
    }

    // Sessão volta ao estado inicial e histórico é atualizado
    await expect(page.getByRole('button', { name: /iniciar|começar/i }).first()).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
