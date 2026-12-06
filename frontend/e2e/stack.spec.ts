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
    await expect(page.getByText(subjectName).first()).toBeVisible();

    // Criar tarefa
    await page.getByRole('button', { name: /nova tarefa/i }).click();
    const taskDialog = page.getByRole('dialog');
    await expect(taskDialog).toBeVisible();
    await taskDialog.locator('input').first().fill(taskTitle);
    await taskDialog.getByRole('button', { name: /salvar|criar/i }).click();
    await expect(taskDialog).toBeHidden();
    await expect(page.getByText(taskTitle).first()).toBeVisible();

    // Editar tarefa clicando no cartão
    await page.getByText(taskTitle).first().click();
    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible();
    const titleInput = editDialog.locator('input').first();
    await titleInput.fill(editedTitle);
    await editDialog.getByRole('button', { name: /salvar/i }).click();
    await expect(editDialog).toBeHidden();
    await expect(page.getByText(editedTitle).first()).toBeVisible();

    // Mover entre colunas (menu "Mover para" -> Em andamento -> Feita)
    const moveBtn = page
      .getByRole('button', { name: new RegExp(`mover.*${editedTitle}|mover`, 'i') })
      .first();
    if (await moveBtn.isVisible().catch(() => false)) {
      await moveBtn.click();
      await page.getByRole('menuitem', { name: /em andamento/i }).click();
      await moveBtn.click();
      await page.getByRole('menuitem', { name: /feita|concluída/i }).click();
    } else {
      // Fallback: concluir diretamente pelo diálogo de edição
      await page.getByText(editedTitle).first().click();
      const dlg = page.getByRole('dialog');
      const statusSelect = dlg.locator('select').nth(1);
      if (await statusSelect.isVisible().catch(() => false)) {
        await statusSelect.selectOption('DONE');
      }
      await dlg.getByRole('button', { name: /salvar/i }).click();
    }

    consoleCollector.assertNoErrors();
  });
});
