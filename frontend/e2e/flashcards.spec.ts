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
    await page.getByRole('button', { name: /novo deck/i }).click();
    const deckDialog = page.getByRole('dialog');
    await expect(deckDialog).toBeVisible();
    await deckDialog.locator('input').first().fill(deckName);
    await deckDialog.getByRole('button', { name: /salvar|criar/i }).click();
    await expect(deckDialog).toBeHidden();
    await expect(page.getByText(deckName).first()).toBeVisible();

    // Abrir deck e criar cartão
    await page.getByText(deckName).first().click();
    await expect(page).toHaveURL(/\/flashcards\/decks\//);

    await page.getByRole('button', { name: /nova carta|novo cartão/i }).click();
    const cardDialog = page.getByRole('dialog');
    await expect(cardDialog).toBeVisible();
    const textareas = cardDialog.locator('textarea, input[type="text"]');
    await textareas.nth(0).fill(`e2e-frente-${stamp}`);
    await textareas.nth(1).fill(`e2e-verso-${stamp}`);
    await cardDialog.getByRole('button', { name: /salvar|criar/i }).click();
    await expect(cardDialog).toBeHidden();

    // Estudar cartão na revisão
    await page.goto('/flashcards/review');
    await expect(page.locator('main')).toBeVisible();
    const showBtn = page.getByRole('button', { name: /mostrar resposta|virar/i }).first();
    await showBtn.click();
    await page.getByRole('button', { name: /bom|fácil|difícil|de novo/i }).first().click();

    consoleCollector.assertNoErrors();
  });

  test('geração por IA: sucesso, AI_BUSY e AI_UNAVAILABLE', async ({ page }) => {
    const consoleCollector = collectConsole(page, {
      allowedResponses: [
        { method: 'POST', pathname: '/api/ai/material/analyze', status: 503 },
      ],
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
    await page.getByRole('button', { name: /ler material|analisar/i }).click();
    await expect(page.locator('[role="alert"], main')).toContainText(/cheia|ocupada|tente novamente/i);

    // Caso 2: AI_UNAVAILABLE
    mock.setAiMode('AI_UNAVAILABLE');
    await page.getByRole('button', { name: /ler material|analisar/i }).click();
    await expect(page.locator('[role="alert"], main')).toContainText(/indisponível/i);

    // Caso 3: Sucesso
    mock.setAiMode('success');
    await page.getByRole('button', { name: /ler material|analisar/i }).click();
    await expect(page.getByText(/Árvores AVL/i).first()).toBeVisible();
    await page.getByRole('button', { name: /gerar/i }).first().click();
    await expect(
      page.getByText(/balanceamento de uma árvore AVL/i).first(),
    ).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
