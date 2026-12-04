// Auditoria de responsividade (Fase 26). Mede o app rodando (Vite dev ou preview + backend com
// SEED_DEMO=true) em várias larguras, com toque e `isMobile` abaixo de 1024 px.
//
//   QA_BASE_URL=http://localhost:5173 node scripts/qa-responsive.mjs [saida.json]
//
// Variáveis: QA_BASE_URL (padrão http://localhost:5173), QA_EMAIL / QA_PASSWORD (padrão: usuário
// de demonstração local, fictício), QA_CHANNEL (canal do navegador: msedge, chrome; vazio = o
// Chromium do Playwright, que pede `npx playwright install chromium`), QA_CSP=1 (aplica a CSP do
// vercel.json nas páginas; use com `npm run build && npm run preview -- --port 5173`).
// Prepara dados de teste na conta (10+ matérias, 20+ tarefas, um deck de nome longo, roadmap
// seguido) e não apaga nada: rode só na conta de demonstração local.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.QA_BASE_URL ?? 'http://localhost:5173';
const EMAIL = process.env.QA_EMAIL ?? 'demo@stackstudy.local';
const PASSWORD = process.env.QA_PASSWORD ?? 'demo-password';
const CHANNEL = process.env.QA_CHANNEL ?? 'msedge';
const OUT = process.argv[2];

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const APP_ROUTES = [
  '/',
  '/stack',
  '/schedule',
  '/deep-work',
  '/flashcards',
  '/notebooks',
  '/grades',
  '/roadmaps',
  '/rooms',
  '/plano',
  '/profile',
];
const PUBLIC_ROUTES = ['/login', '/termos', '/privacidade', '/planos'];

// Matérias de várias áreas (o produto é para qualquer curso).
const SUBJECTS = [
  'Anatomia Humana',
  'História da Arte',
  'Microeconomia',
  'Psicologia do Desenvolvimento',
  'Química Orgânica',
  'Teoria Literária',
  'Estatística Aplicada',
  'Direito Civil',
  'Sociologia Urbana',
  'Farmacologia',
];
const LONG_DECK = 'Cálculo II: Integrais duplas';

async function api(request, token, method, path, data) {
  const res = await request.fetch(`${BASE}/api${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data,
  });
  if (!res.ok()) throw new Error(`${method} ${path} -> ${res.status()} ${await res.text()}`);
  return res.status() === 204 ? null : res.json().catch(() => null);
}

/** Entra pela API (o cookie de refresh fica no contexto) e devolve o access token. */
async function login(context) {
  const body = await api(context.request, null, 'POST', '/auth/login', {
    email: EMAIL,
    password: PASSWORD,
  });
  return body.accessToken;
}

async function seed(context) {
  const token = await login(context);
  const call = (m, p, d) => api(context.request, token, m, p, d);
  // O tour guiado do primeiro acesso (Fase 28) cobriria as telas medidas.
  await call('PUT', '/me/onboarding-tour', { status: 'SKIPPED' });
  const legal = await call('GET', '/me/legal');
  if (legal.required) {
    await call('POST', '/me/legal/accept', {
      termsVersion: legal.termsVersion,
      privacyVersion: legal.privacyVersion,
      acceptTerms: true,
      confirmAge: true,
    });
  }
  const semester = (await call('GET', '/semesters')).find((s) => s.current);
  const subjects = await call('GET', `/subjects?semesterId=${semester.id}`);
  for (const name of SUBJECTS) {
    if (!subjects.some((s) => s.name === name)) {
      subjects.push(await call('POST', '/subjects', { semesterId: semester.id, name }));
    }
  }
  const todo = await call('GET', '/tasks?status=TODO&size=200');
  for (let i = todo.totalElements; i < 22; i++) {
    const subject = subjects[i % subjects.length];
    await call('POST', '/tasks', {
      title: `Tarefa de teste ${i + 1}: revisar capítulo e resumir os pontos principais`,
      subjectId: subject.id,
      type: 'READING',
      status: 'TODO',
    });
  }
  const decks = await call('GET', '/flashcards/decks');
  if (!decks.some((d) => d.name === LONG_DECK)) {
    await call('POST', '/flashcards/decks', { name: LONG_DECK, subjectId: subjects[0].id });
  }
  await call('POST', '/roadmaps/ciencia-da-computacao/follow', { primary: true }).catch(() => null);
}

// ---------- Medições (rodam na página) ----------

function measurePage() {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0)
      return false;
    return !el.closest('[aria-hidden="true"], [inert]');
  };
  const name = (el) =>
    (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
  const where = (el) => {
    const region = el.closest('aside, header, main, footer, nav, [role=dialog]');
    return region ? region.tagName.toLowerCase() : '-';
  };

  const main = document.querySelector('main');
  const overflow = {
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    main: main ? main.scrollWidth - main.clientWidth : 0,
  };

  // Alvos de toque.
  const INTERACTIVE =
    'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=switch], [role=radio]';
  const small = [];
  let inlineLinks = 0;
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!isVisible(el)) continue;
    if (el.getAttribute('href') === '#main') continue; // "Pular para o conteúdo"
    let r = el.getBoundingClientRect();
    if (el.matches('input[type=checkbox], input[type=radio]')) {
      const label =
        el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`));
      if (label) r = label.getBoundingClientRect();
    }
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
      const block = el.parentElement;
      const own = (el.textContent || '').trim().length;
      if (block && (block.textContent || '').trim().length > own + 3) {
        inlineLinks++; // link no meio de uma frase: exceção da WCAG 2.5.8
        continue;
      }
    }
    if (r.width < 43.5 || r.height < 43.5) {
      small.push(`${where(el)} "${name(el)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }

  // Campos com fonte menor que 16 px.
  const smallFonts = [];
  const FIELD =
    'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=hidden]):not([type=submit]):not([type=button]), select, textarea';
  for (const el of document.querySelectorAll(FIELD)) {
    if (!isVisible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) smallFonts.push(`"${name(el) || el.getAttribute('placeholder')}" ${size}px`);
  }

  // Cortados: fora da tela sem rolagem horizontal no caminho, recortados por overflow escondido,
  // títulos com reticências e clicáveis cobertos por outro elemento.
  const cut = [];
  const scrollsX = (a) => /(auto|scroll)/.test(getComputedStyle(a).overflowX);
  for (const el of document.querySelectorAll(INTERACTIVE + ', h1, h2, h3, p, li')) {
    if (!isVisible(el)) continue;
    const r = el.getBoundingClientRect();
    let inScrollX = false;
    let inScrollY = false;
    let clipped = false;
    // Depois de um contêiner que rola num eixo, recortes acima dele nesse eixo não contam (dá
    // para chegar rolando). A rolagem horizontal do <main> não vale: é a rolagem da página.
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const st = getComputedStyle(a);
      const ar = a.getBoundingClientRect();
      const hideX = /(hidden|clip)/.test(st.overflowX);
      const hideY = /(hidden|clip)/.test(st.overflowY);
      if (!inScrollX && hideX && (r.right > ar.right + 1 || r.left < ar.left - 1)) clipped = true;
      if (!inScrollY && hideY && (r.bottom > ar.bottom + 1 || r.top < ar.top - 1)) clipped = true;
      if (a !== main && a !== document.body && scrollsX(a)) inScrollX = true;
      if (/(auto|scroll)/.test(st.overflowY)) inScrollY = true;
    }
    if (clipped) cut.push(`recortado ${where(el)} "${name(el)}"`);
    else if (!inScrollX && (r.right > vw + 1 || r.left < -1))
      cut.push(`fora da tela ${where(el)} "${name(el)}" right=${Math.round(r.right)}`);
  }
  for (const el of document.querySelectorAll('h1, h2, h3')) {
    if (!isVisible(el)) continue;
    const st = getComputedStyle(el);
    if (st.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1)
      cut.push(`reticências "${name(el)}"`);
  }
  // Cobertos: o centro visível do clicável mostra outro elemento.
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!isVisible(el) || el.getAttribute('href') === '#main') continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
    let hiddenByScroll = false;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const st = getComputedStyle(a);
      if (/(auto|scroll|hidden|clip)/.test(st.overflowY + st.overflowX)) {
        const ar = a.getBoundingClientRect();
        if (cx < ar.left || cx > ar.right || cy < ar.top || cy > ar.bottom) hiddenByScroll = true;
      }
    }
    if (hiddenByScroll) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
      cut.push(
        `coberto ${where(el)} "${name(el)}" por ${hit.tagName.toLowerCase()} "${name(hit)}"`,
      );
    }
  }

  return { overflow, small, inlineLinks, smallFonts, cut: [...new Set(cut)] };
}

/** Navega dentro da SPA (sem recarregar: evita um refresh de sessão por tela). */
async function goTo(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await settle(page);
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

const ROW = (vp) => `${vp.width}x${vp.height}`;

// ---------- Cenários ----------

async function scenarioSidebar(page, vp) {
  // Barra lateral (≥ 1024) ou gaveta (< 1024): matérias visíveis, tocáveis e nada por baixo.
  let root;
  if (vp.width < 1024) {
    const open = page.locator('header button[aria-label]').first();
    await open.click();
    await page.waitForTimeout(250);
    root = page.locator('aside[role=dialog]');
  } else {
    root = page.locator('aside.w-sidebar');
  }
  const result = await root.evaluate((aside) => {
    const tiles = [...aside.querySelectorAll('[aria-labelledby="sidebar-subjects"] li button')];
    const section = aside.querySelector('[aria-labelledby="sidebar-subjects"]');
    const scroller = [aside, ...aside.querySelectorAll('*')].find(
      (n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight,
    );
    const problems = [];
    const sectionHeight = section ? Math.round(section.getBoundingClientRect().height) : 0;
    if (sectionHeight < 100) problems.push(`seção de matérias com ${sectionHeight}px`);
    for (const tile of tiles.slice(0, 4)) {
      tile.scrollIntoView({ block: 'nearest' });
      const r = tile.getBoundingClientRect();
      if (r.height < 43.5) problems.push(`matéria com ${Math.round(r.height)}px de altura`);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(tile === hit || tile.contains(hit)))
        problems.push(`matéria coberta por "${(hit?.textContent ?? '').trim().slice(0, 30)}"`);
    }
    const legal = aside.querySelector('nav a[href="/termos"]');
    if (legal) {
      legal.scrollIntoView({ block: 'nearest' });
      const r = legal.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(legal === hit || legal.contains(hit)))
        problems.push(`"Termos" coberto por "${(hit?.textContent ?? '').trim().slice(0, 30)}"`);
    }
    return { sectionHeight, tiles: tiles.length, scrolls: Boolean(scroller), problems };
  });
  if (vp.width < 1024) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const focusBack = await page.evaluate(() =>
      document.activeElement?.closest('header') ? 'ok' : document.activeElement?.tagName,
    );
    if (focusBack !== 'ok') result.problems.push(`foco depois do Esc: ${focusBack}`);
    const stillOpen = await page.locator('aside[role=dialog]').count();
    if (stillOpen) result.problems.push('gaveta não fechou com Esc');
  }
  return result;
}

async function scenarioMoveMenu(page, keyboard) {
  // Menu "Mover para" do último cartão de "A fazer", com o cartão no fim da tela.
  const last = page.locator('[data-board-column="TODO"] [data-board-card]').last();
  if ((await last.count()) === 0) return { problems: ['sem cartões'] };
  await last.evaluate((li) => li.scrollIntoView({ block: 'end' }));
  await page.waitForTimeout(150);
  if (keyboard) {
    await last.locator('[data-board-task]').focus();
    await page.keyboard.press('m');
  } else {
    await last.locator('button[aria-haspopup=menu]').click();
  }
  await page.waitForTimeout(200);
  const problems = await page.evaluate(() => {
    const out = [];
    const items = [...document.querySelectorAll('[role=menu] [role=menuitem]')];
    if (items.length === 0) out.push('menu não abriu');
    for (const it of items) {
      const r = it.getBoundingClientRect();
      if (r.bottom > window.innerHeight + 1 || r.top < -1 || r.right > window.innerWidth + 1)
        out.push(`"${it.textContent}" fora da tela`);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(it === hit || it.contains(hit)))
        out.push(`"${it.textContent}" cortado/coberto`);
    }
    if (!document.activeElement?.matches('[role=menuitem]')) out.push('foco fora do menu');
    return out;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const back = await page.evaluate(() =>
    document.activeElement?.matches('button[aria-haspopup=menu]') ? 'ok' : 'perdido',
  );
  if (back !== 'ok') problems.push('foco não voltou ao botão do menu');
  return { problems };
}

async function scenarioDialog(page) {
  // "Nova tarefa": Salvar e Cancelar visíveis sem rolar; Esc fecha e o foco volta.
  const opener = page.locator('main button[aria-keyshortcuts="N"]').first();
  await opener.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const problems = await page.evaluate(() => {
    const out = [];
    const dialog = document.querySelector('[role=dialog][aria-modal=true]');
    if (!dialog) return ['diálogo não abriu'];
    if (!dialog.contains(document.activeElement)) out.push('foco fora do diálogo');
    const r = dialog.getBoundingClientRect();
    if (r.bottom > window.innerHeight + 1)
      out.push(`diálogo passa da tela (${Math.round(r.bottom)})`);
    const footerButtons = [...dialog.querySelectorAll('footer button')];
    if (footerButtons.length === 0) out.push('sem rodapé');
    for (const b of footerButtons) {
      const br = b.getBoundingClientRect();
      const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
      if (br.bottom > window.innerHeight || !hit || !(b === hit || b.contains(hit)))
        out.push(`"${b.textContent}" fora da área visível`);
    }
    return out;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const back = await page.evaluate(() =>
    document.activeElement?.matches('button[aria-keyshortcuts="N"]') ? 'ok' : 'perdido',
  );
  if (back !== 'ok') problems.push('foco não voltou para "Nova tarefa"');
  return { problems };
}

async function scenarioRoadmap(page) {
  return page.evaluate(() => {
    const title = document.querySelector(
      'main section[aria-label] .card-title, main .card-hero h2',
    );
    if (!title) return { problems: ['sem título'] };
    const card = title.closest('.card');
    const ratio = title.getBoundingClientRect().width / card.getBoundingClientRect().width;
    return { ratio: Math.round(ratio * 100), problems: ratio < 0.6 ? ['título espremido'] : [] };
  });
}

async function scenarioDecks(page) {
  return page.evaluate(() => {
    const out = [];
    for (const card of document.querySelectorAll('main article[aria-labelledby^="deck-"]')) {
      const r = card.getBoundingClientRect();
      const parent = card.parentElement.getBoundingClientRect();
      if (r.right > parent.right + 0.5)
        out.push(`deck passa ${Math.round(r.right - parent.right)}px`);
      const h = card.querySelector('h2');
      if (h && h.scrollWidth > h.clientWidth + 1) out.push(`título cortado "${h.textContent}"`);
      const edit = card.querySelector('header button');
      const er = edit?.getBoundingClientRect();
      if (er && (er.width < 43.5 || er.height < 43.5))
        out.push(`Editar deck ${Math.round(er.width)}x${Math.round(er.height)}`);
    }
    return { problems: out };
  });
}

// ---------- Execução ----------

async function run() {
  const browser = await chromium.launch({ channel: CHANNEL || undefined, headless: true });
  const csp = process.env.QA_CSP
    ? JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
        .headers.flatMap((h) => h.headers)
        .find((h) => h.key === 'Content-Security-Policy')
        // Local em http: upgrade-insecure-requests trocaria a API por https e nada carregaria.
        .value.replace(BASE.startsWith('http:') ? /;\s*upgrade-insecure-requests/ : /$^/, '')
    : null;
  const consoleErrors = new Set();

  const setupCtx = await browser.newContext();
  await seed(setupCtx);
  await setupCtx.close();

  const results = [];
  for (const mobile of [true, false]) {
    const vps = VIEWPORTS.filter((v) => v.width < 1024 === mobile);
    const context = await browser.newContext({
      viewport: vps[0],
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: 1,
    });
    if (csp) {
      await context.route('**/*', async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        await route.fulfill({
          response,
          headers: { ...response.headers(), 'content-security-policy': csp },
        });
      });
    }
    await login(context);
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' && /Content Security Policy|font/i.test(m.text()))
        consoleErrors.add(m.text().slice(0, 160));
    });
    await page.goto(`${BASE}/`);
    await settle(page);
    for (const vp of vps) {
      await page.setViewportSize(vp);
      for (const path of APP_ROUTES) {
        await goTo(page, path);
        results.push({ viewport: ROW(vp), route: path, ...(await page.evaluate(measurePage)) });
      }
      await goTo(page, '/');
      results.push({ viewport: ROW(vp), route: '#sidebar', ...(await scenarioSidebar(page, vp)) });
      await goTo(page, '/stack');
      results.push({
        viewport: ROW(vp),
        route: '#move-menu',
        ...(await scenarioMoveMenu(page, false)),
      });
      results.push({
        viewport: ROW(vp),
        route: '#move-menu-kbd',
        ...(await scenarioMoveMenu(page, true)),
      });
      results.push({ viewport: ROW(vp), route: '#dialog', ...(await scenarioDialog(page)) });
      await goTo(page, '/roadmaps');
      results.push({
        viewport: ROW(vp),
        route: '#roadmap-title',
        ...(await scenarioRoadmap(page)),
      });
      await goTo(page, '/flashcards');
      results.push({ viewport: ROW(vp), route: '#decks', ...(await scenarioDecks(page)) });
    }
    await context.close();
  }

  // Telas públicas, sem sessão.
  const anon = await browser.newContext();
  const page = await anon.newPage();
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    for (const path of PUBLIC_ROUTES) {
      await page.goto(`${BASE}${path}`);
      await settle(page);
      results.push({ viewport: ROW(vp), route: path, ...(await page.evaluate(measurePage)) });
    }
  }
  await anon.close();
  await browser.close();

  const report = {
    base: BASE,
    at: new Date().toISOString(),
    consoleErrors: [...consoleErrors],
    results,
  };
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));
  printSummary(report);
}

function printSummary({ results, consoleErrors }) {
  const pages = results.filter((r) => !r.route.startsWith('#'));
  const widths = [...new Set(results.map((r) => r.viewport))];
  const routes = [...new Set(pages.map((r) => r.route))];
  const cell = (r) =>
    r
      ? [
          Math.max(r.overflow.document, r.overflow.main),
          r.small.length,
          r.smallFonts.length,
          r.cut.length,
        ].join('/')
      : '-';
  console.log('rota | ' + widths.join(' | ') + '   (rolagem px / alvos<44 / fontes<16 / cortados)');
  for (const route of routes) {
    const row = widths.map((w) => cell(pages.find((r) => r.route === route && r.viewport === w)));
    console.log(`${route} | ${row.join(' | ')}`);
  }
  for (const r of results.filter((x) => x.route.startsWith('#'))) {
    if (r.problems?.length) console.log(`${r.viewport} ${r.route}: ${r.problems.join('; ')}`);
  }
  console.log('console:', consoleErrors.length ? consoleErrors : 'sem erros de CSP/fonte');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
