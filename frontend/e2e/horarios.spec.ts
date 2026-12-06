import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Horários', () => {
  test('abre a grade e cria um bloco de aula', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const stamp = Date.now();
    const roomName = `e2e-sala-${stamp}`;

    await page.goto('/schedule');
    await expect(page.locator('main')).toBeVisible();

    // Abre formulário ou painel de adicionar aula
    const addBtn = page.getByRole('button', { name: /adicionar aula|nova aula/i }).first();
    if (await addBtn.isVisible().catch(() => false)) {
      await addBtn.click();
    }

    // Seleciona dia da semana (ex: Terça) se houver toggle
    const tuesdayToggle = page.getByRole('button', { name: /^ter/i }).first();
    if (await tuesdayToggle.isVisible().catch(() => false)) {
      await tuesdayToggle.click();
    }

    const roomInput = page.locator('input[placeholder*="sala" i], input[name="room"]').first();
    if (await roomInput.isVisible().catch(() => false)) {
      await roomInput.fill(roomName);
    }

    const saveBtn = page.getByRole('button', { name: /salvar|adicionar/i }).last();
    await saveBtn.click();

    await expect(page.getByText(roomName).first()).toBeVisible();
    consoleCollector.assertNoErrors();
  });
});
