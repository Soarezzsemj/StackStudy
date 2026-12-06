import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { collectConsole } from './helpers/console';
import { setupMockApi } from './helpers/mockApi';

const APP_ROUTES = [
  '/',
  '/stack',
  '/schedule',
  '/deep-work',
  '/flashcards',
  '/quizzes',
  '/notebooks',
  '/grades',
  '/roadmaps',
  '/rooms',
  '/plano',
  '/profile',
];

const PUBLIC_ROUTES = ['/login', '/termos', '/privacidade', '/planos'];

function routeSlug(route: string): string {
  return route === '/' ? 'cockpit' : route.replace(/^\//, '').replace(/\//g, '_');
}

test.describe('Responsividade', () => {
  test('rotas do app sem rolagem horizontal, alvos de toque e screenshots', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const consoleCollector = collectConsole(page);
    await setupMockApi(page, { authenticated: true });

    const viewport = page.viewportSize() ?? { width: 1366, height: 768 };
    const vpLabel = `${viewport.width}x${viewport.height}`;
    const shotsDir = join('qa-reports', 'screenshots', vpLabel);
    mkdirSync(shotsDir, { recursive: true });

    for (const route of APP_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');

      // 1) Sem rolagem horizontal da página
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Rolagem horizontal detectada em ${route} (${vpLabel}): scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
      ).toBeLessThanOrEqual(overflow.clientWidth);

      // 2) Em mobile, listar elementos interativos visíveis com área < 44x44px como aviso
      if (viewport.width < 768) {
        const smallTargets = await page.evaluate(() => {
          const selectors = 'a[href], button, input, select, textarea, [role="button"]';
          const items = Array.from(document.querySelectorAll<HTMLElement>(selectors));
          const issues: Array<{ tag: string; text: string; width: number; height: number }> = [];
          for (const el of items) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            // Ignora o link "pular" (só aparece com foco) e campos nativos escondidos (rádio/checkbox sr-only)
            if (el.getAttribute('href') === '#main') continue;
            if (rect.width <= 1 && rect.height <= 1) continue;
            const style = window.getComputedStyle(el);
            if (style.visibility === 'hidden' || style.display === 'none') continue;
            if (rect.width < 44 || rect.height < 44) {
              const label =
                el.getAttribute('aria-label') ||
                el.innerText?.trim().slice(0, 40) ||
                el.getAttribute('name') ||
                el.tagName.toLowerCase();
              issues.push({
                tag: el.tagName.toLowerCase(),
                text: label,
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              });
            }
          }
          return issues;
        });

        if (smallTargets.length > 0) {
          testInfo.annotations.push({
            type: 'touch-target-warning',
            description: JSON.stringify({
              route,
              viewport: vpLabel,
              count: smallTargets.length,
              sample: smallTargets.slice(0, 8),
            }),
          });
        }
      }

      // 3) Screenshot por rota e viewport (em pasta ignorada pelo git)
      await page.screenshot({
        path: join(shotsDir, `${routeSlug(route)}.png`),
        fullPage: false,
      });
    }

    // 4) Sidebar em 1366x768: matérias visíveis sem colapsar nem sobrepor
    await page.goto('/stack');
    await expect(page.locator('main')).toBeVisible();
    if (viewport.width >= 1366) {
      const subjectItem = page
        .locator('aside')
        .getByText('Algoritmos e Estruturas de Dados')
        .first();
      await expect(subjectItem).toBeVisible();
      const box = await subjectItem.boundingBox();
      expect(box && box.height > 0).toBeTruthy();
    } else if (viewport.width < 1024) {
      await page.getByRole('button', { name: /abrir menu/i }).click();
      const drawer = page.getByRole('dialog');
      await expect(drawer).toBeVisible();
      await drawer.getByRole('button', { name: /fechar menu/i }).click();
      await expect(drawer).toBeHidden();
    }

    // 5) Diálogo com rodapé visível sem rolar a página inteira
    // Diálogo "Nova tarefa" pelo atalho N (a tela é a última visitada, o Cockpit/qualquer rota)
    await page.goto('/stack');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('heading', { name: /a fazer/i }).first()).toBeVisible();
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('n');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const saveBtn = dialog.getByRole('button', { name: /salvar|criar/i }).first();
    await expect(saveBtn).toBeVisible();
    const saveBox = await saveBtn.boundingBox();
    expect(saveBox).not.toBeNull();
    if (saveBox) {
      expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(viewport.height + 2);
    }
    await page.keyboard.press('Escape');

    consoleCollector.assertNoErrors();
  });

  test('rotas públicas sem rolagem horizontal e screenshots', async ({ page }) => {
    const consoleCollector = collectConsole(page, { allowAnonymousRefresh401: true });
    await setupMockApi(page, { authenticated: false });

    const viewport = page.viewportSize() ?? { width: 1366, height: 768 };
    const vpLabel = `${viewport.width}x${viewport.height}`;
    const shotsDir = join('qa-reports', 'screenshots', vpLabel);
    mkdirSync(shotsDir, { recursive: true });

    for (const route of PUBLIC_ROUTES) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
      await page.waitForTimeout(150);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Rolagem horizontal detectada em ${route} (${vpLabel})`,
      ).toBeLessThanOrEqual(overflow.clientWidth);

      await page.screenshot({
        path: join(shotsDir, `${routeSlug(route)}.png`),
        fullPage: false,
      });
    }

    consoleCollector.assertNoErrors();
  });
});
