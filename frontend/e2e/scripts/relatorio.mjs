import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const resultsPath = resolve(process.cwd(), 'test-results/results.json');
if (!existsSync(resultsPath)) {
  console.error(`Arquivo de resultados não encontrado em ${resultsPath}. Rode os testes primeiro.`);
  process.exit(1);
}

const report = JSON.parse(readFileSync(resultsPath, 'utf-8'));
const today = new Date().toISOString().slice(0, 10);
const outPath = resolve(process.cwd(), `../docs/agents/relatorios/qa/${today}.md`);

const totals = {
  passed: 0,
  failed: 0,
  skipped: 0,
  flaky: 0,
};

const failures = [];
const touchWarnings = [];
const a11yWarnings = [];

function inferSeverity(title, message) {
  const txt = `${title} ${message}`.toLowerCase();
  if (
    txt.includes('critical') ||
    txt.includes('pageerror') ||
    txt.includes('http 5') ||
    txt.includes('autentica')
  ) {
    return 'crítica';
  }
  if (txt.includes('serious') || txt.includes('rolagem horizontal') || txt.includes('http 4')) {
    return 'média';
  }
  return 'baixa';
}

function walkSuites(suite, parentTitles = []) {
  const titles = suite.title ? [...parentTitles, suite.title] : parentTitles;

  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const project = test.projectName ?? 'default';
      const lastResult = test.results?.[test.results.length - 1];
      const status = test.status ?? lastResult?.status;

      if (status === 'expected' || lastResult?.status === 'passed') totals.passed++;
      else if (status === 'skipped' || lastResult?.status === 'skipped') totals.skipped++;
      else if (status === 'flaky') totals.flaky++;
      else {
        totals.failed++;
        const msg = (lastResult?.error?.message ?? 'Falha sem mensagem')
          .replace(/\u001b\[[0-9;]*m/g, '')
          .split('\n')
          .slice(0, 6)
          .join(' ');
        const shot = (lastResult?.attachments ?? []).find((a) =>
          a.contentType?.startsWith('image/'),
        );
        failures.push({
          suite: titles.join(' › '),
          spec: spec.title,
          viewport: project,
          message: msg,
          screenshot: shot?.path ?? '—',
          severity: inferSeverity(`${spec.title} ${titles.join(' ')}`, msg),
        });
      }

      for (const ann of lastResult?.annotations ?? []) {
        if (ann.type === 'touch-target-warning' && ann.description) {
          try {
            touchWarnings.push(JSON.parse(ann.description));
          } catch {
            // Ignora anotação malformada
          }
        }
        if (ann.type === 'a11y-warning' && ann.description) {
          try {
            a11yWarnings.push(JSON.parse(ann.description));
          } catch {
            // Ignora anotação malformada
          }
        }
      }
    }
  }

  for (const child of suite.suites ?? []) {
    walkSuites(child, titles);
  }
}

for (const suite of report.suites ?? []) {
  walkSuites(suite);
}

const lines = [
  `# Relatório de QA E2E — ${today}`,
  '',
  'Ambiente: **Fase A (API simulada via `page.route` em localhost)**.',
  '',
  '## 1. Totais',
  `- Passaram: **${totals.passed}**`,
  `- Falharam: **${totals.failed}**`,
  `- Ignorados / \`fixme\`: **${totals.skipped}**`,
  `- Flaky: **${totals.flaky}**`,
  '',
  '## 2. Falhas encontradas',
];

if (failures.length === 0) {
  lines.push('Nenhuma falha nesta execução.');
} else {
  for (const f of failures) {
    lines.push(
      `- **[${f.severity.toUpperCase()}]** \`${f.viewport}\` — ${f.suite} › ${f.spec}`,
      `  - Mensagem: ${f.message}`,
      `  - Screenshot: \`${f.screenshot}\``,
    );
  }
}

lines.push('', '## 3. Avisos de alvo de toque (< 44x44 px em mobile)');
if (touchWarnings.length === 0) {
  lines.push('Nenhum alvo de toque menor que 44x44 px detectado nas telas mobile.');
} else {
  const grouped = new Map();
  for (const w of touchWarnings) {
    const key = `${w.route} (${w.viewport})`;
    grouped.set(key, w);
  }
  for (const [key, w] of grouped.entries()) {
    const sampleTxt = (w.sample ?? [])
      .map((s) => `\`${s.tag}\` "${s.text}" (${s.width}x${s.height})`)
      .join(', ');
    lines.push(`- **${key}**: ${w.count} elemento(s) — ex.: ${sampleTxt}`);
  }
}

lines.push('', '## 4. Avisos de acessibilidade (moderate / minor)');
if (a11yWarnings.length === 0) {
  lines.push('Nenhuma violação moderate ou minor registrada pelo axe-core.');
} else {
  const groupedA11y = new Map();
  for (const w of a11yWarnings) {
    const key = `${w.route} | ${w.id} (${w.impact})`;
    if (!groupedA11y.has(key)) groupedA11y.set(key, w);
  }
  for (const w of groupedA11y.values()) {
    lines.push(
      `- \`${w.route}\` [${w.viewport}] — **${w.id}** (${w.impact}): ${w.help} (${w.nodes} nó(s))`,
    );
  }
}

lines.push(
  '',
  '## 5. data-testid sugeridos (só onde role/label não bastam)',
  '- deepwork-subject-select: o rótulo "Matéria" também existe na barra lateral, então getByLabel("Matéria") é ambíguo.',
  '- stack-add-task-button: a tela de tarefas só abre o diálogo "Nova tarefa" pelo atalho N ou pelo Ctrl K; os botões "+ Tarefa" das colunas abrem a criação rápida.',
  '- schedule-add-class-form: painel "Adicionar aula" (os dias têm aria-label por extenso, "terça", e texto visível curto, "Ter").',
  '',
  '## 6. O que ficou sem cobertura (Fase A)',
  '- Persistência real no Postgres, migrations Flyway, cookies HttpOnly reais e rate limiting (requer Fase B com backend local).',
  '- Fases futuras marcadas como test.fixme: Questionários standalone (Fase 27), Sino de notificações (Fase 29) e Timer global persistente (Fase 30).',
  '- Upload binário real e extração PDF/PPTX/DOCX no servidor (a IA é sempre simulada).',
  '- Fidelidade da API simulada: os formatos de resposta seguem os tipos de frontend/src/lib/api; se o backend mudar um DTO, o mock precisa mudar junto.',
  '',
  '## 7. Ações priorizadas para o Implementador (máx. 5)',
);
const actions = [];
if (failures.length > 0)
  actions.push('Corrigir as falhas da seção 2, da mais grave para a menos grave.');
if (touchWarnings.length > 0)
  actions.push(
    'Garantir área mínima de toque (>= 44x44 px) nos controles listados na seção 3 em viewports mobile.',
  );
if (a11yWarnings.length > 0)
  actions.push('Corrigir os avisos moderate/minor do axe-core listados na seção 4.');
actions.push(
  'Preparar um Postgres descartável (Docker) para liberar a Fase B contra o backend real.',
);
actions.slice(0, 5).forEach((text, i) => lines.push(i + 1 + '. ' + text));
lines.push('');

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, lines.join('\n'), 'utf-8');
console.log(`Relatório gerado em ${outPath}`);
