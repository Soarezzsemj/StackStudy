import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

test.describe('The Stack (Kanban)', () => {
  test('cria matéria, cria tarefa, move entre colunas, edita e conclui', async ({ page }) => {
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });
    const stamp = Date.now();
    const subjectName = `e2e-mat-${stamp}`;
    const taskTitle = `e2e-tar-${stamp}`;
    const editedTitle = `${taskTitle}-editada`;

    await page.goto('/stack');
    await expect(page.locator('main')).toBeVisible();

    // Criar matéria
    await page.getByRole('button', { name: /nova matéria/i }).click();
    const subjectDialog = page.getByRole('dialog');
    await expect(subjectDialog).toBeVisible();
    await subjectDialog.locator('input').first().fill(subjectName);
    await subjectDialog.getByRole('button', { name: /salvar|criar/i }).click();
    await expect(subjectDialog).toBeHidden();
    await expect(page.locator('main').getByText(subjectName).first()).toBeVisible();

    // Criar tarefa pelo atalho N (abre o diálogo "Nova tarefa")
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('n');
    const taskDialog = page.getByRole('dialog', { name: /nova tarefa/i });
    await expect(taskDialog).toBeVisible();
    await taskDialog.getByLabel('Título').fill(taskTitle);
    await taskDialog.getByRole('button', { name: /^salvar|^criar|^adicionar/i }).click();
    await expect(taskDialog).toBeHidden();
    const card = page.getByRole('button', { name: new RegExp(`^Editar "?${taskTitle}`) }).first();
    await expect(page.locator('main').getByText(taskTitle).first()).toBeVisible();

    // Editar tarefa clicando no cartão
    await page.locator('main').getByText(taskTitle).first().click();
    const editDialog = page.getByRole('dialog', { name: /editar tarefa/i });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('Título').fill(editedTitle);
    await editDialog.getByRole('button', { name: /^salvar/i }).click();
    await expect(editDialog).toBeHidden();
    await expect(page.locator('main').getByText(editedTitle).first()).toBeVisible();
    void card;

    // Mover entre colunas pelo menu "Mover para": Em andamento, depois Feita
    const columns = page.getByRole('heading', { level: 3 });
    await expect(columns.first()).toBeVisible();
    await page.getByRole('button', { name: `Mover "${editedTitle}"` }).click();
    await page.getByRole('menuitem', { name: /mover para em andamento/i }).click();
    await page.getByRole('button', { name: `Mover "${editedTitle}"` }).click();
    await page.getByRole('menuitem', { name: /mover para feita/i }).click();
    await expect(page.locator('main').getByText(editedTitle).first()).toBeVisible();

    consoleCollector.assertNoErrors();
  });
});
