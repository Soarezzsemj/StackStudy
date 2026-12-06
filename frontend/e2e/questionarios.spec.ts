import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

// Fase 27: Questionários como área própria, com a API simulada (nenhuma chamada real à IA).

test.describe('Questionários (Fase 27)', () => {
  test('cria à mão, responde, vê o resultado e refaz só os erros', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    await page.goto('/quizzes');
    await expect(page.getByRole('heading', { name: 'Questionários', level: 1 })).toBeVisible();
    await expect(page.getByText('Nenhum questionário ainda')).toBeVisible();
    await page.getByRole('link', { name: 'Criar o primeiro questionário' }).click();

    // Escrever à mão: título e duas questões (a 1ª tem a alternativa A certa).
    const main = page.locator('main');
    await main.getByLabel('Título', { exact: true }).fill('Revisão e2e');
    await main.getByRole('button', { name: 'Adicionar questão' }).click();
    const statements = main.getByLabel('Enunciado');
    await statements.nth(0).fill('Qual é a capital do Brasil?');
    await statements.nth(1).fill('Quanto é 2 + 2?');
    const answers = [
      ['Brasília', 'Rio', 'São Paulo', 'Salvador'],
      ['4', '3', '5', '6'],
    ];
    for (const [q, texts] of answers.entries()) {
      for (const [i, text] of texts.entries()) {
        const letter = 'ABCD'[i]!;
        await main.getByLabel(`Alternativa ${letter}`, { exact: true }).nth(q).fill(text);
      }
      await main.getByLabel('Alternativa A é a correta').nth(q).check();
    }
    await main.getByRole('button', { name: 'Salvar questionário' }).click();
    await expect(page.getByRole('heading', { name: 'Revisão e2e', level: 1 })).toBeVisible();

    // Lista com o cartão.
    await page.goto('/quizzes');
    await expect(page.getByText('2 questões')).toBeVisible();
    await page.getByRole('link', { name: 'Começar: Revisão e2e' }).click();

    // Questão 1: errada de propósito; retorno com a resposta certa.
    await expect(page.getByText('1 / 2')).toBeVisible();
    await page.getByRole('radio', { name: /Rio/ }).check();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Errado')).toBeVisible();
    await expect(page.getByText('Resposta correta: Brasília')).toBeVisible();
    await page.getByRole('button', { name: 'Próxima' }).click();

    // Questão 2: certa pelo teclado (A escolhe, Enter confirma).
    await expect(page.getByText('2 / 2')).toBeVisible();
    await page.keyboard.press('a');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Certo!')).toBeVisible();
    await page.getByRole('button', { name: 'Ver resultado' }).click();

    // Resultado e refazer só os erros.
    await expect(page.getByText('50%')).toBeVisible();
    await expect(page.getByText('1 de 2 corretas')).toBeVisible();
    await expect(page.getByText('ERROU', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Refazer só os erros/ }).click();
    await expect(page.getByText('1 / 1')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Qual é a capital do Brasil?' })).toBeVisible();

    consoleCollector.assertNoErrors();
  });

  test('endereços antigos do banco de questões redirecionam', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    await page.goto('/flashcards/quiz');
    await expect(page).toHaveURL(/\/quizzes$/);
    await expect(page.getByRole('heading', { name: 'Questionários', level: 1 })).toBeVisible();
    consoleCollector.assertNoErrors();
  });
});
