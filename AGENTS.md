# AGENTS.md — regras para qualquer agente de IA neste repositório

## Projeto
StackStudy: cockpit do estudante (todos 18+). Front React+Vite+TS (Vercel), API Java 21 Spring Boot (Render), Postgres/Flyway (Neon), JWT + refresh em cookie HttpOnly, Stripe, Gemini.

## Regras inegociáveis
1. NUNCA faça commit, push, merge, rebase nem crie branch. Deixe as mudanças no working tree; o humano revisa o `git diff` e commita.
2. NUNCA escreva, imprima ou copie segredos reais (chaves, tokens, senhas, .env). Use placeholders.
3. NUNCA digite credenciais em produção nem crie contas em produção. Testes só em localhost/teste.
4. NUNCA altere migrations Flyway já aplicadas; crie uma nova.
5. Não mexa em Stripe/billing, autenticação ou textos legais sem a tarefa pedir explicitamente.
6. Não use `--force`, não apague arquivos fora do escopo, não rode comandos destrutivos.
7. Mudança de comportamento exige teste. Rode os testes e o build antes de dizer que terminou.
8. Textos de interface em português do Brasil. Usuários são todos 18+.

## Fluxo
- Antes de começar: leia `docs/agents/QUADRO.md`. Pegue UMA tarefa, marque `EM ANDAMENTO (agente)`.
- Ao terminar: marque `PRONTO PARA REVISÃO`, liste arquivos alterados e como testar.
- Em dúvida de escopo, pare e escreva a dúvida no QUADRO em vez de supor.
- Dois agentes nunca editam os mesmos arquivos ao mesmo tempo (veja a coluna "arquivos" no QUADRO).

## Papéis
- Maestro (Claude Code dedicado): coordena. Lê o QUADRO, delega com `maestri ask`, consolida resultados e fala com o humano. NÃO edita código, NÃO roda build e NÃO aprova o próprio trabalho. Só edita `docs/agents/QUADRO.md`.
- Implementador (Claude Code): implementa (fases, correções, migrations).
- Codex: revisa o diff do Claude Code e escreve testes. Não implementa features.
- Antigravity CLI: tarefas somente leitura (auditoria, relatórios, pesquisa). Só escreve em `docs/agents/relatorios/`.
- QA (Antigravity ou Codex): PRIORIDADE. Escreve e roda a suíte Playwright. Só escreve em frontend/e2e/, frontend/playwright.config.ts, scripts de teste, .gitignore, .github/workflows/e2e.yml e docs/agents/relatorios/qa/. Nunca altera código do app, nunca testa em produção, nunca grava senha em arquivo.