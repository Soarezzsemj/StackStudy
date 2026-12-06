import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('Flashcards e IA simulada', () => {
  test('cria deck manual, adiciona cartão e estuda um cartão', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const stamp = Date.now();
    const deckName = `e2e-deck-${stamp}`;

    await page.goto('/flashcards');
    await expect(page.locator('main')).toBeVisible();

    // Criar deck
    await page.getByRole('button', { name: /^novo deck/i }).click();
    const deckDialog = page.getByRole('dialog');
    await expect(deckDialog).toBeVisible();
    await deckDialog.getByLabel(/nome/i).first().fill(deckName);
    await deckDialog.getByRole('button', { name: /^salvar|^criar/i }).click();
    await expect(deckDialog).toBeHidden();
    await expect(page.getByText(deckName).first()).toBeVisible();

    // Criar carta no deck novo (botão "Nova carta em <deck>")
    await page.getByRole('button', { name: `Nova carta em ${deckName}` }).click();
    const cardDialog = page.getByRole('dialog');
    await expect(cardDialog).toBeVisible();
    await cardDialog.getByLabel('Frente').fill(`e2e-frente-${stamp}`);
    await cardDialog.getByLabel('Verso').fill(`e2e-verso-${stamp}`);
    await cardDialog.getByRole('button', { name: /^salvar$/i }).click();
    await expect(cardDialog).toBeHidden();

    // Abre a página do deck
    await page
      .getByRole('link', { name: `Ver cartas de ${deckName}`, exact: false })
      .first()
      .click();
    await expect(page).toHaveURL(/\/flashcards\/decks\//);

    // Estudar uma carta na revisão (fila simulada)
    await page.goto('/flashcards/review');
    await page.getByRole('button', { name: /mostrar resposta/i }).click();
    await page.getByRole('button', { name: /bom/i }).first().click();

    consoleCollector.assertNoErrors();
  });

  test('geração por IA: sucesso, AI_BUSY e AI_UNAVAILABLE', async ({ page }) => {
    const consoleCollector = collectConsole(page, {
      allowedResponses: [{ method: 'POST', pathname: '/api/ai/material/analyze', status: 503 }],
    });
    const mock = await setupMockApi(page, { authenticated: true, aiMode: 'success' });

    await page.goto('/flashcards/ia');
    await expect(page.locator('main')).toBeVisible();

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'e2e-material.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    });

    // Caso 1: AI_BUSY
    mock.setAiMode('AI_BUSY');
    await page.getByRole('button', { name: /^ler material/i }).click();
    await expect(page.getByText(/A IA está cheia agora/).first()).toBeVisible();

    // Caso 2: AI_UNAVAILABLE
    mock.setAiMode('AI_UNAVAILABLE');
    await page.getByRole('button', { name: /^ler material/i }).click();
    await expect(page.getByText(/A IA está indisponível agora/).first()).toBeVisible();

    // Caso 3: Sucesso
    mock.setAiMode('success');
    await page.getByRole('button', { name: /^ler material/i }).click();
    await expect(page.getByText(/Árvores AVL/i).first()).toBeVisible();
    await page.getByRole('button', { name: /gerar/i }).first().click();
    await expect(page.getByText(/balanceamento de uma árvore AVL/i).first()).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
