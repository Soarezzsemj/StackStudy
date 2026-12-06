import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Horários', () => {
  test('abre a grade e cria um bloco de aula', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const roomName = `e2e-sala-${Date.now()}`;

    await page.goto('/schedule');
    await expect(page.getByRole('heading', { name: /horários/i }).first()).toBeVisible();

    // Painel lateral "Adicionar aula": escolhe a terça, preenche a sala e salva
    const panel = page.getByRole('complementary', { name: /hoje e edição de aulas/i });
    const target = (await panel.count()) > 0 ? panel : page.locator('main');
    await target.getByRole('button', { name: /^terça$/i }).click();
    await target.getByPlaceholder(/b-204/i).fill(roomName);
    await target.getByRole('button', { name: /salvar horário/i }).click();

    // O bloco aparece na grade (rótulo acessível inclui a sala)
    await expect(
      page.getByRole('button', { name: new RegExp(`sala ${roomName}`) }).first(),
    ).toBeVisible();
    consoleCollector.assertNoErrors();
  });
});
