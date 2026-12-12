# QUADRO — tarefas dos agentes (StackStudy)

## Como usar
Você (humano) diz ao Maestro: "rode a tarefa N". O Maestro marca a tarefa como EM ANDAMENTO, copia INTEIRO o bloco de prompt da seção da tarefa e o passa ao agente certo. Ninguém faz commit; você revisa e commita.

## REGRA DE PRIORIDADE: QA vem primeiro
- A **tarefa 1 (QA com Playwright) é a prioridade número 1** e roda antes de todas as outras.
- Depois, **toda tarefa de implementação só termina quando o QA roda a suíte e ela passa**. O ciclo de cada tarefa é: Implementador faz, Revisor confere o `git diff`, QA roda `npx playwright test` (e os testes novos da tarefa), e só então o Maestro marca PRONTO PARA REVISÃO HUMANA.
- Falha do QA bloqueia a tarefa. O Maestro devolve UMA vez ao Implementador com o relatório do QA; o que sobrar vai para "Dúvidas para o humano".
- O QA não corrige código do app: ele reporta (rota, tela, passos, screenshot, severidade).

## Fluxo de aprovação (definido pelo humano em 2026-12-06)
1. Implementador faz a tarefa. 2. Codex revisa o git diff. 3. Codex roda a suíte LOCAL (Playwright com API simulada + Vitest): tem que estar verde. 4. Maestro entrega o resumo ao humano. 5. SÓ o humano lê o diff, aprova, commita e dá push (o deploy vai para produção). 6. Depois do deploy: rodada manual de QA em produção (conta de QA da nota do canvas, não destrutiva). 7. Codex entrega a nota PASSOU / NÃO PASSOU; se falhar, o Maestro abre tarefa de correção e o ciclo volta ao teste local.

Legenda de status: A FAZER | EM ANDAMENTO (agente) | PRONTO PARA REVISÃO | REVISADO | BLOQUEADO (motivo)

## Fila (nesta ordem; uma de cada vez)

| # | Tarefa | Agente | Status | Depende de | Notas |
|---|---|---|---|---|---|
| 1 | **QA com Playwright: suíte completa (PRIORIDADE)** | Implementador (com Codex rodando a suíte) | REVISADO (commitada) | base pronta | Fase A completa: 110 passaram, 0 falharam, 31 ignorados (fixme das Fases 27/29/30) nos 5 viewports; relatório em `docs/agents/relatorios/qa/2026-12-06.md`. Fase B (backend local) segue pendente, só quando o humano pedir. Codex: rodar `npx playwright test` e `npm test` e revisar o diff |
| 2 | Corrigir CI do front (npm audit) | Implementador | REVISADO (commitada) | — | Inclui as 11 vulnerabilidades (3 críticas); QA valida depois |
| 3 | Retry do Gemini em 503/429 e log do status HTTP | Implementador | REVISADO (commitada) | — | QA valida com a API simulada |
| 4 | Fase 27: Questionários como área própria | Implementador | REVISADO (commitada) | 1, 2 | QA escreve o teste do fluxo de questionários |
| 5 | Fase 29: Sino de avisos | Implementador | REVISADO (commitada) | 4 | V25; `mvn verify` 535/0 falhas, Vitest, lint, typecheck, build, Playwright 155 ok/21 skip (Fase 30), db-restore-drill ok. Codex: rodar `mvn verify`, `npm test`, `npx playwright test` e revisar o diff |
| 5.1 | Correção do logout (P1 da tarefa 5) | Implementador | REVISADO (commitada 48f5fd7) | 5 | Fechada pela 5.2 |
| 5.2 | Fechar P2 do logout pendente | Implementador | REVISADO (commitada com a 5.1) | 5.1 | 2 P2 aceitos pelo humano em 2026-12-12 (corrida entre abas e handoff Google) |
| 6 | Fase 30: Timer de foco persistente | Implementador | REVISADO (PASSOU; P3 residual, aguarda commit do humano) | 5.1 | QA valida o chip entre telas |

Já concluídas: Fases 24, 25, 26, 28, textos legais e a base do Playwright (config, Chromium, smoke passando). Mockup: https://claude.ai/artifact/RmKhNu1hdeAnjN7WwE5hUU

## Decisões tomadas
(agentes registram aqui o que decidiram e por quê)

- **Humano, 2026-12-09: `/api/quizzes` funciona SEM IA (confirmado).** O aluno pode escrever as questões à mão; `/api/ai/quiz/**` continua 404 com a IA desligada. Nada a mudar no código.
- **Humano, 2026-12-09: correção do logout (P1) aprovada** como tarefa 5.1, antes da tarefa 6.
- **Entrega da tarefa 6 (Implementador, 2026-12-12): Fase 30, timer de foco persistente, PRONTO PARA REVISÃO.** Backend e migrations intocados. Mapa em `docs/timer-mapa.md`.
  - **Arquivos novos (frontend/src/features/deepwork):** `timerView.ts`, `useTimerClock.ts`, `DeepWorkChip.tsx` (chip, painel, toast), `tabSignals.ts`, `tabSync.ts`, `phaseAnnounce.ts`, `phaseToast.ts`, `useAlert.ts`, testes `timerView.test.ts` e `DeepWorkChip.test.tsx`. **Alterados:** `DeepWorkEngine.tsx`, `useFocusFlow.ts`, `queries.ts`, `DeepWorkPage.test.tsx` (título da aba agora "FOCO mm:ss · StackStudy"), `components/shell/Topbar.tsx`, `i18n/locales/{pt-BR,en}.json` (bloco `timer`), `CLAUDE.md` (linha 30 da tabela, seção "Timer de foco", e a linha da Fase 18: todo 5xx do Gemini vira AI_BUSY, como `reasonOf` faz), `docs/timer-mapa.md`.
  - **Escolha principal:** sem provedor/estado novo. O Deep Work já tinha a verdade (sessão no servidor + pausa em `deepWorkStore`, persistida no localStorage), então o chip só deriva dela; duplicar criaria duas verdades. Fim de fase: uma aba só anuncia (chave `stackstudy.deepwork.announced` no localStorage); sincronia por evento `storage`.
  - **Pontos em aberto usados:** chip no cabeçalho à esquerda da busca; som desligado por padrão (usa a opção que já existia no Deep Work); aviso do navegador só se ligado em Perfil › Avisos (ou na opção do Deep Work); relógio por timestamps; durações = as configuradas (25/5/15). **Para decidir:** caixa flutuante arrastável (alternativa); o chip aparece também na tela do Deep Work (sem relógio grande duplicado, pois é só chip).
  - **Como testar:** iniciar foco no Deep Work, ir ao Cockpit/Cadernos: chip com tempo e título da aba; recarregar: continua; abrir 2 abas e pausar numa: a outra reflete; deixar o foco vencer: um aviso no sino, um toast, pausa começa; "Encerrar sessão" salva e mostra o resumo; derrubar a rede e encerrar: aviso e "Tentar de novo".
  - **Riscos:** a corrida entre abas usa leitura+escrita no localStorage (janela mínima; no pior caso um aviso a mais). Aba oculta em navegador que congela timers só conclui ao voltar (o servidor limita o tempo efetivo ao planejado). Sem teste e2e novo no Playwright.
  - **Devolução única aplicada (2026-12-12):** P2-1 catch-up: `catchUpBreak` conta a pausa do fim planejado do foco; pausa vencida = sem pausa e um aviso "pronto para o próximo foco" (política do Deep Work: não inicia novo foco sozinho; o chip some e o aviso explica). P2-2: `close` estável (`useCallback`) e foco só na abertura (ref para `onClose`). P3-b: chave do fim de fase guardada como hash curto. P3-a: mantida a janela não atômica do `claimPhaseEnd`, documentada no código (no pior caso um aviso a mais). Testes novos falham sem as correções (4 falhas). Arquivos: `pomodoro.ts`, `useFocusFlow.ts`, `DeepWorkChip.tsx`, `tabSignals.ts` e testes.
  - **Commit sugerido:** `feat(deepwork): Fase 30 - Timer de foco persistente com chip e painel no cabeçalho`
- **Entrega da tarefa 5.2 (Implementador, 2026-12-09): 2 P2 da liquidação do logout pendente fechados, PRONTO PARA REVISÃO.** Complementa a entrega 5.1 abaixo; backend intocado.
  - **Arquivos alterados:** `frontend/src/lib/api/auth.ts` (`settlePendingLogout` com promise compartilhada e resultado `none|revoked|failed`; bootstrap, login, cadastro e verificação de e-mail passam por ela), `lib/api/logoutPending.ts` (valor `google` = desvio pelo Google), `features/auth/GoogleButton.tsx`, `features/auth/performLogout.ts` (`retryRevokeSession` usa a mesma promise), `features/auth/LoginPage.tsx` (o aviso do logout aparece junto com os avisos do Google/expirou, não no lugar deles), `test/setup.ts` (zera `logoutUnconfirmed`, `localStorage` e o singleton entre testes), testes `performLogout.test.tsx` e `GoogleAuth.test.tsx`, `docs/logout-mapa.md`.
  - **P2-a (concorrência):** uma única promise (`settleInFlight`) enquanto a revogação antiga está pendente; bootstrap, login, cadastro, verificação de e-mail, botão do Google e "Tentar de novo" esperam a mesma e nunca disparam outro `POST /logout`. Login/cadastro/Google só começam depois que ela termina. O bootstrap só chama `clear()` se o status ainda for `unknown`, para não derrubar um login que andou junto.
  - **P2-b (marca só some quando vale):** revogação antiga deu certo → marca e aviso somem na hora. Falhou → marca e aviso FICAM; só o `setSession` de uma autenticação nova com sucesso (login ok, cadastro que cria sessão, e-mail verificado, Google que volta autenticado) apaga a marca, sem chamar o servidor (nunca derruba a sessão nova). Login com credencial errada, cadastro `VERIFICATION_SENT` e Google cancelado/erro mantêm marca e aviso, e o bootstrap segue sem restaurar a sessão.
  - **Google (decisão):** a volta autenticada recarrega a página, e o bootstrap veria a marca e revogaria a sessão NOVA. Por isso, se a revogação antiga falhar ao sair para o Google, grava-se `stackstudy.logoutPending = google`. No bootstrap, marca `google` + URL `/?login=google` (destino de sucesso do servidor) = sessão nova: apaga a marca sem revogar e segue o refresh. Qualquer outra volta (`/login?google=cancelled|error|…`) ou `?login=google` sem a marca `google` segue o caminho normal (revoga a antiga, não restaura).
  - **Testes novos (10):** bootstrap + login concorrentes (um só logout, ordem logout → login, sessão nova fica); login + botão do Google concorrentes (um só logout, o Google só sai depois); credencial errada após falha (marca e aviso ficam, bootstrap não restaura); cadastro `VERIFICATION_SENT`; revogação que deu certo apaga a marca mesmo com login falho; login ok limpa a marca sem novo `POST /logout` (recarregar depois restaura e não revoga); Google com falha deixa a marca de desvio; Google cancelado não restaura; Google autenticado limpa sem revogar; `?login=google` sem a marca de desvio não pula a revogação. Conferido que falham sem a correção: sem o singleton (7 falhas) e com a marca apagada na falha (4 falhas).
  - **Resultado local:** lint e typecheck limpos; Vitest 605/605 (61 arquivos); build ok; Playwright 155 ok / 21 skip / 0 falhas.
  - **Risco residual:** (1) se a revogação falhar de novo e a pessoa nunca mais autenticar nem tentar, a marca fica e o bootstrap tenta revogar a cada abertura (sem restaurar a sessão; "Tentar de novo" no login faz o mesmo). (2) Quem entra com sucesso depois de uma falha de revogação deixa a sessão antiga viva no servidor até expirar (14 dias), inalcançável sem o cookie antigo; só o backend poderia resolver. (3) `?login=google` pode ser digitado à mão com a marca `google`: o bootstrap então tenta o refresh com o cookie que existir (o da própria pessoa); sem efeito além de restaurar a sessão que o navegador já tinha. (4) O login/cadastro espera até 10 s pela revogação quando a rede está fora.
  - **Commit sugerido:** `fix(auth): liquidação do logout pendente com promise única e marca mantida até a nova sessão valer`
- **Entrega da tarefa 5.1 (Implementador, 2026-12-09; devolução única do P2 já aplicada): logout corrigido, PRONTO PARA REVISÃO.** Mapa em `docs/logout-mapa.md`.
  - **Arquivos alterados:** `frontend/src/features/auth/performLogout.ts` (novo: `performLogout`, `useLogout`, `retryRevokeSession`), `performLogout.test.tsx` (novo, 12 testes), `frontend/src/lib/api/logoutPending.ts` (novo), `features/auth/GoogleButton.tsx` e `GoogleAuth.test.tsx` (correção do P2), `lib/api/client.ts` (geração de sessão: `invalidateSession`), `lib/api/auth.ts` (`logout` virou `revokeSession` com tempo limite de 10 s; bootstrap respeita a pendência), `lib/api/client.test.ts`, `stores/authStore.ts` (`logoutUnconfirmed`), `components/shell/Sidebar.tsx`, `components/shell/CommandPalette.tsx`, `features/auth/LegalUpdatePage.tsx` (terceiro caminho de logout, também sem tratamento de erro), `features/auth/LoginPage.tsx` (aviso e "Tentar encerrar de novo"), `i18n/locales/{pt-BR,en}.json`, `docs/logout-mapa.md`. Backend intocado.
  - **Como testar:** `cd frontend && npm run lint && npm run typecheck && NODE_OPTIONS=--no-experimental-webstorage npm test && npm run build && npx playwright test`. Manual (dev, API no ar): entre, abra as ferramentas do navegador, ponha a rede em "Offline", clique em Sair (barra lateral e Ctrl K): vai ao login com o aviso amarelo; volte a rede e clique "Tentar encerrar de novo": o aviso some. Recarregar com o aviso ativo não restaura a sessão.
  - **Resultado local:** lint limpo; typecheck limpo; Vitest 595/595 (61 arquivos); build ok; Playwright 155 ok / 21 skip / 0 falhas (mesma linha de base). `format:check` só reclama de arquivos que já eram assim (`playwright-report/`, `test-results/`, `tsconfig.node.json`); os arquivos tocados estão formatados. Os testes novos de refresh em andamento e de 401 em voo falham se `invalidateSession()` for removido, e os do P2 (5 testes) falham se `settlePendingLogout()` for removido do login, do cadastro e do botão do Google (conferido nos dois casos).
  - **Escolha do passo 4 (falha na revogação):** a sessão local sai sempre (não finge sucesso e não prende a pessoa na tela). Grava uma marca booleana `stackstudy.logoutPending` no `localStorage` (nenhum segredo) e `logoutUnconfirmed` no store. O login mostra um alerta ("Não foi possível confirmar o encerramento da sessão no servidor…") com "Tentar encerrar de novo". Com a marca, o bootstrap NÃO chama o refresh: tenta a revogação de novo; se der certo apaga a marca e fica deslogado; se falhar fica deslogado e mostra o aviso. Sem mudança no backend.
  - **Correção do P2 (devolução):** a marca não pode sobreviver a um login novo, porque depois dele o cookie de refresh é o da conta NOVA e repetir a revogação a derrubaria. Por isso `authApi.settlePendingLogout()` roda ANTES de abrir outra sessão (`login`, `register` e o clique no botão do Google, que volta com a sessão nova num cookie): com a marca ativa faz UMA tentativa de `revokeSession()` com o cookie ainda antigo e, deu certo ou não, apaga a marca e o aviso e segue. Nunca repete depois. `setSession` continua apagando a marca como rede de segurança. Mesma conta ou outra conta seguem o mesmo caminho (o cliente não precisa distinguir). `verifyEmail` não precisou: a página recarregada passa pelo bootstrap, que revoga a sessão antiga antes. Testes: outra conta (ordem logout → login, sessão nova intacta, bootstrap seguinte não revoga), mesma conta, revogação falhando de novo (entra mesmo assim, sem repetir), cadastro e botão do Google.
  - **Desvio consciente da ordem pedida:** limpar o store ANTES de pedir a revogação (e não depois), porque a revogação só usa o cookie e, com a tela ainda autenticada durante um pedido lento, consultas novas (sino, cockpit) sairiam com o token. O cache (`queryClient.clear()`) é limpo depois, no fim.
  - **Riscos:** (1) risco residual: se a revogação falhar uma segunda vez no momento do login (rede ainda fora), a sessão antiga fica viva no servidor até expirar (14 dias) e não é mais alcançável sem o cookie antigo, que o login novo substitui. Só um aumento de segurança no servidor (ex.: revogar por outro caminho) resolveria, o que exigiria backend. (1b) O login espera até 10 s a mais nesse caso (tentativa de revogação). (2) Sem rede, o `POST /logout` espera até 10 s antes de o aviso aparecer (a tela já foi ao login). (3) Quem bloqueia o `localStorage` perde a marca, mas ainda vê o aviso naquela sessão da aba. (4) Não adicionei e2e novo de falha de rede (o mock do Playwright já cobre o logout feliz); a falha está coberta no Vitest com o app inteiro.
  - **Commit sugerido:** `fix(auth): logout único que cancela consultas, ignora refresh em andamento e avisa quando o servidor não confirma` (a revogação pendente é tentada uma vez antes de qualquer novo login)
- **QA manual em produção das tarefas 1 a 5:** aguardando a conta de QA (a senha fica só no canvas do humano, nunca em arquivo). Só começa quando o Revisor + QA a tiver.

## Dúvidas para o humano
(agentes escrevem aqui em vez de supor)

- **Tarefa 5.2, reconferência final do Revisor + QA (2026-12-09): NÃO PASSOU, 2 P2 restantes (fim do ciclo; sem nova devolução).** Verde: lint, typecheck, Vitest 605/605 (10 novos), build; Playwright 155 ok (do Implementador, não repetido); backend vazio; P2-a e P2-b da 5.1 resolvidos na mesma aba (um só POST /logout, marca mantida até autenticação nova com sucesso, cadastro VERIFICATION_SENT não apaga). **P2-1 (`auth.ts:63,80-99`, `logoutPending.ts:1-10`)**: a promise compartilhada é local ao módulo, não coordena abas; duas abas compartilham cookie e localStorage e podem enviar 2 POST /logout, e um Set-Cookie de remoção atrasado pode apagar o cookie da sessão nova. Corrigir pede Web Locks / BroadcastChannel. **P2-2 (`logoutPending.ts:16-27`, `auth.ts:174-189`)**: o handoff do Google confia só na marca 'google' do localStorage e em `?login=google` (forjável): depois de um Google falho/cancelado, abrir `/?login=google` faz o bootstrap apagar a marca e restaurar a sessão antiga sem aviso. Corrigir pede prova não forjável (state/nonce validado no servidor), ou seja, backend; ou voltar a manter a proteção (marca 'google' não restaura). **Residual declarado:** falha de revogação + login ok = sessão antiga viva até 14 dias. **Decisão sua:** (1) aceitar tudo (corrida entre abas é rara; o bypass exige a própria pessoa forjar a URL no próprio navegador, sem ganho de acesso além da sessão que ela já tinha); (2) tarefa 5.3 só frontend: marca 'google' deixa de restaurar sessão (mais simples, remove o P2-2) e Web Locks para o P2-1; (3) tarefa de backend para state/nonce. Recomendo (1) ou (2); o P2-2 é um bypass do aviso, não de segurança, porque quem forja é o dono da sessão.

- **Tarefa 5.1, reconferência final do Revisor + QA (2026-12-09): NÃO PASSOU, 2 P2 em aberto (sem segunda devolução, regra).** Verde: lint, typecheck, Vitest 595/595, build, Playwright 155 ok/21 skip/0 falhas; backend intocado; ordem logout antigo → login correta; marca guarda só '1'; prazo de 10 s não trava o login. **P2-a** (`auth.ts:68-76,148-159`, `GoogleButton.tsx:27-32`): `settlePendingLogout()` não compartilha promise em andamento nem sincroniza com o bootstrap; logouts concorrentes (bootstrap + login/Google) podem chegar fora de ordem e um Set-Cookie de remoção tardio pode apagar o cookie da sessão nova; falta teste concorrente. **P2-b** (`auth.ts:68-98`, `GoogleButton.tsx:31`): a marca e o aviso são apagados antes de saber se a nova autenticação deu certo; se o login falhar, o cadastro só devolver VERIFICATION_SENT ou o Google for cancelado, o cookie antigo continua e a marca já sumiu, então o bootstrap pode restaurar a sessão antiga sem aviso. **Residual:** se a liquidação falhar e o login novo der certo, a sessão antiga vale até 14 dias; outra aba pode manter o access token antigo em memória até ele expirar. **Decisão sua:** (1) tarefa curta 5.2 (promise compartilhada + só apagar a marca depois do sucesso da autenticação + testes concorrente e de falha); ou (2) aceitar como está, já bem melhor que antes do 5.1.

- **Tarefa 5, reconferência FINAL do Codex (2026-12-06): sino corrigido, 1 achado P1 em aberto no logout.** Verde: `mvn verify` 537/537, spotless, drill V1–V25, lint/typecheck/build, Vitest 578/578, Playwright 155 ok/21 skip/0 falhas (2 rodadas). Confirmados: `/sync` 120/min, contador com retenção do dono, exportação e cascata das duas tabelas, 401 e "Sua sessão expirou" intactos. **P1 (a mudança do logout feita para corrigir o flake):** (a) `Sidebar` e `CommandPalette` silenciam erro do `POST /auth/logout`; com falha de rede o cookie de refresh e a sessão do servidor ficam vivos, a UI vai ao login sem avisar e, ao recarregar, o bootstrap restaura a sessão; (b) um `refreshSession()` em voo chama `setSession()` depois do `clear()` do logout e pode reautenticar o store; (c) `cancelQueries()` só está no Sidebar, não no logout do Ctrl K; (d) faltam testes de falha de rede e de refresh em voo no logout. Sem segunda devolução (regra). **Decisão sua:** (1) abrir tarefa pequena de correção do logout (serializar/invalidar refresh no logout, centralizar o cancelamento nos dois caminhos, avisar quando a revogação não for confirmada, testes); ou (2) aceitar e commitar o sino sem a mudança de logout. Recomendo (1) antes do commit: logout é fluxo de segurança. O Codex não comparou com o comportamento anterior ao logout; parte do risco (a, b) pode já existir.

- **Tarefa 5, revisão do Codex (2026-12-06): NÃO PASSOU.** Verde: `mvn verify` 535/535, spotless, drill V1–V25, lint/typecheck/build, Vitest 578/578, Playwright 154 ok/21 skip/1 falha (login desktop-1366: `401 GET /api/cockpit` durante o logout; isolado passou 2/2 = provável corrida/flake). IDOR, dedupe (UNIQUE + ON CONFLICT), link e título montados no servidor, aba oculta, a11y e 360 px ok. Achados: (P2) `POST /api/notifications/sync` sem rate limit (o `/ready` tem); (P2) retenção de 30 dias só roda em `list()`, não em `unreadCount()`: avisos antigos continuam no contador sem abrir o painel; (P3) teste de exportação/exclusão só cobre `notifications`, falta `notification_preferences` com dados e a exclusão de conta semeando as duas tabelas. Devolvido UMA vez ao Implementador (inclui a falha intermitente do Playwright).

- **Tarefa 4, reconferência do Codex (2026-12-06): tudo verde, 1 pendência.** `mvn verify` 526/526 (inclui QuizBackfillMigrationTest, QuizzesIntegrationTest, QuizzesAiDisabledIntegrationTest), spotless ok, `db-restore-drill.sh` PASSOU (V24 aplicada, restauração idêntica), typecheck ok, Vitest 552/552. V24: `quiz_backfill` some no fim; ids, respostas e tentativas preservados. Codex marcou NÃO PASSOU só por: **(P2) o rate limit `QuizService.throttle` não cobre `answerFor`, `retryWrongFor` e `flashcardsFromErrorsFor`** (gravam estado) nem tem teste por endpoint. Sem segunda devolução (regra). Impacto baixo (responder só vale uma vez por questão; cartas passam pelo `FlashcardService`). Opções: aceitar assim, ou abrir uma tarefa pequena de correção. Recomendo aceitar e anotar; cuidado: 60/min em `answer` poderia atrapalhar quem responde rápido.

- **Tarefa 4, revisão do Codex (2026-12-06): NÃO PASSOU.** Rodou com Docker: frontend lint/typecheck/build ok, Vitest 552/552, Playwright 120 ok/26 skip/0 falhas, spotless ok, QuizzesIntegrationTest 5/5 (IDOR, exportação, fluxo manual), V24 aplica em banco novo (24 migrations). Achados: (P2) `V24` usa `quiz_backfill ... ON COMMIT DROP` e o `scripts/db-restore-drill.sh` (psql em autocommit) quebra: "relation quiz_backfill does not exist"; (P2) backfill sobre dados legados sem teste de upgrade (ids, respostas, tentativas); (P2) `AccountIntegrationTest.deleteAccountRemovesEverythingAndEndsTheSession` (linha ~469) insere `quiz_questions` sem `quiz_id` (agora NOT NULL) e bloqueia o `verify` (522 testes, 1 erro); (P3) `POST /api/quizzes` sem rate limit e aceita `<tag>` como texto (renderização escapa). Devolvido UMA vez ao Implementador.
- **Decisão sua (produto)**: `/api/quizzes` exige login mas NÃO exige IA (para o questionário manual funcionar com a IA desligada), enquanto `/api/ai/quiz/**` continua 404 com IA desligada. Confirma esse comportamento? Falta também teste explícito da rota manual com IA desligada.

- **Tarefa 3, revisão do Codex (2026-12-06): NÃO PASSOU.** 248 unitários ok, spotless ok; `mvn verify` completo NÃO rodou (daemon do Docker indisponível; 45 testes Testcontainers com erro só por isso). Achados: (1) média, 5xx fora 503 → `AI_BUSY` em vez de `AI_UNAVAILABLE`: **mantido de propósito**, é o comportamento já documentado no CLAUDE.md ("cheia só quando esperar resolve: 429, 5xx, rede, 408") e o prompt da tarefa dizia "como já é hoje"; (2) média, 408 classificado TIMEOUT mas não repete: devolvido ao Implementador; (3) média, estouro do orçamento total quando o sleep passa do fim (`remainingMs<=0` usa o `request.timeout` inteiro): devolvido ao Implementador. Devolução única feita; **reconferência do Codex: PASSOU** (GeminiProviderTest 20/20, unitários 251/251, spotless ok, 408 e orçamento corrigidos). Achado baixo de documentação, sem devolver: o CLAUDE.md diz que 5xx viram `AI_BUSY` mas o resumo novo diz `AI_UNAVAILABLE` para "o resto"; o código mantém `AI_BUSY` em todo 5xx (decidido). Vale uma linha de ajuste no CLAUDE.md. **Pendência sua**: rodar `./mvnw verify` com Docker ligado (ou deixar o CI fazer) antes do push.

- **Tarefa 2, revisão do Codex (2026-12-06): PASSOU.** Audit 0 vulnerabilidades (prod, nível high); lint/typecheck/build ok; Vitest 526/526; Playwright 110 ok/0 falhas/31 ignorados; redirects e idioma ok. Sobram só vulns de devDependencies (vitest/tinypool, minimatch; Decisão 68). Aviso baixo, pré-existente a conferir: build avisa chunk > 500 kB e LegalPage com import estático e dinâmico ao mesmo tempo.

- **Tarefa 1, revisão do Codex (2026-12-06, corrigida)**: Playwright 110 ok / 0 falhas / 31 ignorados; Vitest 526/526; guardas de produção, `.auth`, `.env.e2e`, versões e senha ok. Único achado (baixa): `.env.e2e.example` tinha `E2E_BASE_URL` preenchida (critério: sem valores). QUADRO.md não é achado (dentro de docs/agents). Devolvido UMA vez ao Implementador; corrigido. Reconferência do Codex: PASSOU (desktop-1366: 26 ok/0 falhas/3 ignorados; Vitest 526/526; sem diff em frontend/src ou backend).

- **Decisão do humano (2026-12-06)**: o QA agora é o Codex; a cota do Antigravity não conta mais. O Implementador termina o que falta da tarefa 1 (`frontend/.env.e2e.example`, relatório datado em `docs/agents/relatorios/qa/` e o resto incompleto); o Codex roda a suíte e o Vitest e revisa o diff. Tarefas 2 e 3 esperam a 1 (regra de prioridade).
- Estado parcial (não revisado): specs, helpers, `relatorio.mjs`, `e2e.yml`, `mapa.md` e scripts no `package.json` existem. O último `results.json` só tinha `setup` e `smoke` (2 passaram).
- `frontend/e2e/.auth/user.json`: conferido em 2026-12-06, NÃO está no git (`git ls-files` vazio) e está ignorado por `frontend/.gitignore` (`e2e/.auth/`). Nada a corrigir; só confirmar de novo no fim.
- Incluído na tarefa 1: fixar versões exatas (sem `^`) de `@types/node`, `@playwright/test` e `@axe-core/playwright` no `package.json`. Observação: `npm ls` mostrou só `@types/node@22.10.2` instalado; pode faltar `npm install` no `frontend`.
- `AGENTS.md` cita Antigravity/QA/Radar; vale a nota EQUIPE STACKSTUDY (Codex = Revisor + QA). Atualizar o AGENTS.md fica para o humano decidir.

---

# TAREFA 1: QA com Playwright, suíte completa (PRIORIDADE NÚMERO 1)

Agente: Implementador (o Codex roda a suíte e o Vitest e revisa). Pode escrever em `frontend/e2e/`, `frontend/playwright.config.ts`, `frontend/package.json` (só scripts e devDependencies de teste), `.gitignore`, `.github/workflows/e2e.yml` e `docs/agents/relatorios/qa/`. NÃO altera código do app.

```
Leia primeiro o CLAUDE.md, o AGENTS.md e o DEPLOY.md. TAREFA PRIORITÁRIA: montar a suíte de QA ponta a ponta do StackStudy com Playwright, para a gente pegar quebras de fluxo, responsividade, acessibilidade e erros de console ANTES do usuário. A base já existe: `frontend/playwright.config.ts` (testDir './e2e'), Chromium instalado e `e2e/smoke.spec.ts` passando. O Vitest já ignora a pasta e2e.

REGRAS DE SEGURANÇA (inegociáveis)
- NÃO faça commits, nem git add, nem git push.
- Os testes rodam SÓ contra localhost/127.0.0.1. Crie uma trava no config (ou em um setup): se a baseURL não for localhost/127.0.0.1, o teste aborta. Hosts de produção (stack-study.vercel.app e stackstudy.onrender.com) são sempre bloqueados, sem exceção. Staging só com variável explícita E2E_ALLOW_STAGING=true e host que contenha "staging".
- Usuário e senha de teste vêm de variáveis de ambiente (E2E_USER, E2E_PASSWORD) lidas de `frontend/.env.e2e`, que deve estar no .gitignore. NUNCA escreva senha em arquivo versionado, em relatório, em screenshot ou em log. Crie `.env.e2e.example` só com os nomes das variáveis, sem valores reais.
- NÃO chame a IA real (Gemini). Intercepte os endpoints de IA com `page.route` e simule sucesso, AI_BUSY e AI_UNAVAILABLE.
- Cada teste cria seus próprios dados com nome único (prefixo "e2e-" mais timestamp) e limpa o que criou. Nunca apague nem altere dados que não sejam dele. Nada de ação destrutiva de conta (excluir conta, trocar senha, pagamento/Stripe).
- Você NÃO corrige o app. Quando achar bug, reporte (ver relatório). Se faltar seletor estável, liste "data-testid sugeridos" no relatório em vez de editar o código do app.

PASSO 0: INVESTIGUE E DOCUMENTE (curto, em `docs/agents/relatorios/qa/mapa.md`)
- Lista de rotas do app e quais exigem login; como funciona o login e o refresh (cookie HttpOnly); como o dev server fala com a API (proxy /api? variável de ambiente?); se existe backend local viável (mvn + Postgres) ou se os testes de UI devem rodar com a API simulada por `page.route`; como criar o usuário de teste localmente.
- Se não houver backend local viável, rode a suíte com API simulada e deixe claro no mapa o que isso deixa de cobrir.

DECISÃO SOBRE O AMBIENTE (já confirmada pelo QA e pelo humano)
- O backend local NÃO está no ar (nada escuta na porta 8080), e por isso `POST /api/auth/refresh` volta 500 pelo proxy do Vite. Isso é ambiente, não bug do app.
- FASE A (fazer agora): toda a suíte roda com a API simulada por `page.route('**/api/**')`. Simule o estado "sem sessão" respondendo 401 em `/api/auth/refresh` e mocks coerentes para as telas. Cobre navegação, responsividade, acessibilidade, console, estados vazio/erro e fluxos de interface.
- FASE B (só quando o humano pedir): rodar contra o backend local real em localhost:8080 (login real, kanban com dados reais). NUNCA aponte o backend local para o banco de produção (Neon de produção). Só com um Postgres descartável (por exemplo Docker) ou uma branch de teste separada, e variáveis fora do repositório. Se isso não estiver pronto, registre como pendência e não improvise.
- Erros de console: o 401 de `POST /api/auth/refresh` SEM sessão é esperado e fica liberado, só esse caso exato. Qualquer outro status maior ou igual a 400 (incluindo 500) continua falhando o teste. Registre URL, método e status das respostas com erro, sem cookies, tokens nem corpo (o helper já faz isso).

ESCOPO

1) Infra
- Projetos de viewport no config: 360x740, 390x844, 768x1024, 1024x768 e 1366x768 (Chromium). Um projeto "setup" faz o login uma vez e salva o estado em `e2e/.auth/` (no .gitignore); os demais reusam.
- `webServer` para subir o dev server sozinho, com `reuseExistingServer: true`.
- Scripts no package.json: `e2e` (tudo), `e2e:desktop` (só 1366), `e2e:mobile` (360 e 390), `e2e:ui`, `e2e:report`.
- Reporter: html + list; screenshot, vídeo e trace só em falha.
- Helper `collectConsole(page)` que registra erros de console, falhas de requisição e respostas 5xx, e faz o teste falhar se houver.

2) Fluxos (specs separados, nomes claros)
- auth: login válido, senha errada (mensagem de erro), logout, sessão persiste ao recarregar, rota protegida sem login redireciona.
- navegação: todos os itens do menu abrem sem erro; atalho Ctrl K; gaveta no mobile abre, navega e fecha.
- The Stack (kanban): criar matéria, criar tarefa, mover entre colunas, editar, concluir.
- Horários: abrir, criar um bloco, ver na grade.
- Deep Work: iniciar uma sessão, pausar, encerrar (com a API simulada), conferir que a sessão é registrada.
- Flashcards: criar deck manual com cartões, estudar um cartão. Geração por IA com API simulada (sucesso, AI_BUSY, AI_UNAVAILABLE) e a mensagem certa em cada caso.
- Cadernos, Grade Predictor, Roadmaps, Salas de estudo, Perfil: cada um abre, mostra o estado vazio ou lista sem erro, e a ação principal funciona.
- idioma: trocar pt-BR e en e conferir que textos mudam e nada fica sem tradução (procure por chaves cruas do i18n, como "foo.bar").
- Termos: usuário novo vê o aceite dos Termos antes de usar (se der para simular).
- Questionários, Sino e Timer: deixe `test.fixme` com descrição para entrarem quando as Fases 27, 29 e 30 existirem.

3) Responsividade (spec que roda em todos os viewports sobre todas as rotas)
- Falha se `document.documentElement.scrollWidth > clientWidth` (rolagem horizontal da página).
- Em mobile, lista elementos interativos visíveis com área menor que 44x44 px (reportar como aviso agrupado por tela, não como falha, para não travar tudo no início).
- Sidebar: em 1366x768 a lista de matérias não pode colapsar nem sobrepor outros itens; no mobile a gaveta abre e fecha.
- Diálogos: rodapé fixo visível sem rolar a página inteira.
- Screenshot de cada rota e viewport anexado ao relatório (pasta ignorada pelo git).

4) Acessibilidade
- `@axe-core/playwright` em cada rota: falha em violações critical e serious; moderate e minor viram aviso no relatório.
- Teclado: foco visível, Esc fecha diálogos e devolve o foco, foco preso dentro dos modais, Tab chega aos controles principais.

5) Relatório
- Um script (`e2e/scripts/relatorio.mjs` ou similar) que lê o resultado do Playwright e escreve `docs/agents/relatorios/qa/AAAA-MM-DD.md` com: totais, falhas (rota, viewport, passos, mensagem, caminho do screenshot, severidade crítica/média/baixa), avisos de alvo de toque e acessibilidade, "data-testid sugeridos" e o que ficou sem cobertura.
- No final do relatório: no máximo 5 ações priorizadas para o Implementador.

6) CI (pronto e DESLIGADO)
- Crie `.github/workflows/e2e.yml` só com gatilho `workflow_dispatch` (manual), que instala, sobe o app e roda a suíte desktop com API simulada. NÃO ligue gatilho de pull request ainda; isso fica para quando a suíte estiver estável.

EXTRA (decisão do humano): fixe versões exatas, sem `^`, de `@types/node`, `@playwright/test` e `@axe-core/playwright` no package.json (e atualize o lockfile). Confirme com `git ls-files` que `frontend/e2e/.auth/` não está versionado.

CRITÉRIOS DE ACEITE
- `npx playwright test` passa de dentro de `frontend` com o app local, sem tocar em produção; a trava de baseURL aborta se apontarem para produção (teste isso).
- Senha de teste não aparece em nenhum arquivo versionado, relatório ou log (confira com busca).
- Cobertura de todas as rotas principais nos 5 viewports; primeiros relatórios gerados.
- Os bugs encontrados estão no relatório com passos para reproduzir; nenhum código do app foi alterado.
- `npm test` (Vitest) continua verde e não pega a pasta e2e.

AO FINAL: relatório curto com o que a suíte cobre, o que não cobre, os bugs encontrados por severidade, os comandos para rodar e uma mensagem de commit sugerida em português, sem commitar.
```

---

# TAREFA 2: Corrigir o CI do front

```
Leia primeiro o CLAUDE.md e o DEPLOY.md. TAREFA: corrigir o CI do frontend, que falhou no passo `npm audit` depois da Fase 28.

REGRAS
- NÃO faça commits, nem git add, nem git push. Eu reviso o git diff e commito manualmente.
- Não use credenciais reais nem peça tokens. Não desligue o audit nem baixe o nível do limite para "passar".

CAUSAS CONHECIDAS
- `react-router` na faixa >=6.0.0 <7.18.0 tem vulnerabilidade de severidade alta (corrigida na 7.18.0; o npm sugeriu 7.18.7).
- `i18next` abaixo de 26.3.4 tem vulnerabilidade moderada.

PASSOS
1. Rode `npm audit` e registre a saída resumida. Confirme as causas acima antes de mudar qualquer coisa.
2. Atualize `react-router` (e `react-router-dom`, se o projeto ainda usar) para a versão corrigida, lendo o guia de migração da versão 6 para a 7. Ajuste imports, future flags e usos de API que mudaram. Atualize `i18next` (e `react-i18next`, se for necessário para compatibilidade) para 26.3.4 ou superior.
3. Rode `npm audit --audit-level=high` (o limite do CI) e garanta que passa. Se sobrar vulnerabilidade moderada de dependência transitiva sem correção, liste no relatório em vez de forçar.
4. Rode lint, typecheck, Vitest e build. Teste manualmente no dev server: login, navegação entre as telas principais, troca de idioma pt-BR/en e o redirecionamento das rotas antigas.
5. Não faça nenhuma mudança de comportamento fora do necessário para a atualização.

AO FINAL: relatório curto com versões antes e depois, mudanças de código necessárias pela migração, resultado do `npm audit` e dos testes, e uma mensagem de commit sugerida em português, sem commitar.
```

---

# TAREFA 3: Retry do Gemini (503/429) e log do status HTTP

```
Leia primeiro o CLAUDE.md e o DEPLOY.md. TAREFA: tornar a chamada ao Gemini resistente a sobrecarga do Google (HTTP 503) e a limite de taxa (429), e registrar o status HTTP nos logs.

CONTEXTO
Hoje, quando o Google responde 503 (serviço sobrecarregado), o app devolve AI_BUSY imediatamente, sem nova tentativa (attempts=0). Em geral basta tentar de novo segundos depois.

REGRAS
- NÃO faça commits, nem git add, nem git push.
- NUNCA registre chaves de API, o conteúdo do material do usuário nem os prompts nos logs.
- Não invente cota: mantenha as regras de limite mensal existentes.

ESCOPO
1. Nova tentativa automática SÓ para 503 e 429 (e erros de rede/timeout), com espera crescente (por exemplo 1 s, 2 s, 4 s) mais um pequeno aleatório (jitter), no máximo 3 tentativas e respeitando um tempo total máximo para a requisição do usuário não ficar pendurada. Se a resposta trouxer `Retry-After`, respeite, dentro do tempo total máximo.
2. NÃO repita 400, 401, 403 nem 404: são erros de configuração ou de requisição e devem falhar na hora, com log claro.
3. Depois de esgotar as tentativas, devolva AI_BUSY (para 503/429) ou AI_UNAVAILABLE (outros erros), como já é hoje, e NÃO desconte nada do limite mensal do usuário.
4. Log estruturado por chamada: operação, modelo, plano da chave (grátis ou paga, sem mostrar a chave), status HTTP de cada tentativa, número da tentativa e tempo gasto. Nível WARN para tentativa que falhou, ERROR só quando esgotar.
5. Valores (tentativas, esperas, tempo total) configuráveis por propriedades com padrões seguros.
6. Testes com servidor simulado: sucesso na 2ª tentativa após 503; 429 com Retry-After; esgota e devolve AI_BUSY sem descontar limite; 400 não repete; nenhum segredo no log.

AO FINAL: relatório curto com os arquivos alterados, propriedades novas (com padrões) e uma mensagem de commit sugerida em português, sem commitar.
```

---

# TAREFA 4: Fase 27, Questionários como área própria

Referência visual: board "Questionários (rascunho)" do mockup. Se não conseguir abrir o link, peça uma captura ao humano.

```
Leia primeiro o CLAUDE.md e o DEPLOY.md. Vamos implementar a Fase 27 do StackStudy: QUESTIONÁRIOS COMO ÁREA PRÓPRIA. Hoje o banco de questões gerado pela IA vive dentro de outra tela (Flashcards / Estudo com IA; confirme onde). Vamos mover essa parte para uma aba própria no menu, "Questionários", sem perder nenhum dado existente.

REGRAS GERAIS
- NÃO faça commits, nem git add, nem git push. Eu reviso o git diff e commito manualmente.
- Não crie contas em serviços externos, não use credenciais reais e não peça tokens ou chaves. Tudo que depender de um provedor externo entra como código pronto e DESLIGADO por variável de ambiente (padrão false).
- Nunca edite migrations já aplicadas; crie nova migration Flyway se precisar.
- Plano grátis (Render Free): sem job em background e nada que mantenha o banco acordado.
- Backend: camadas, DTOs, Bean Validation, testes unitários + Testcontainers, `mvn verify` e `spotless:check` passando. Frontend: TanStack Query, i18n pt-BR/en, estados de loading/vazio/erro, acessibilidade (rótulos, foco visível, alvos de toque de pelo menos 44 px), Vitest.
- Todo dado é do usuário autenticado: isolamento por dono em toda consulta, com testes de acesso indevido (IDOR). Dado novo entra no "Exportar meus dados" e é apagado na exclusão de conta.
- O produto é para TODOS os estudantes, não só engenharia: nada de texto ou exemplo que pressuponha um curso.
- Reaproveite o que já existe (serviço de IA, limites mensais, mensagens AI_BUSY/AI_UNAVAILABLE, modelos de dados). NÃO duplique lógica: mova e reuse.

PASSO 0: INVESTIGUE ANTES DE MEXER
- Mapeie onde o banco de questões vive hoje: rotas, componentes, endpoints, tabelas, DTOs, textos i18n, como a geração por IA conta no limite mensal, o que entra no "Exportar meus dados" e na exclusão de conta.
- Escreva o mapa em `docs/questionarios-mapa.md` (curto) e o que você pretende mover. Só depois de escrever, siga.
- Se o app NÃO guardar tentativas (respostas e notas de cada vez que a pessoa responde), crie uma nova migration para isso (tentativa e resposta por questão, com dono). Se já guardar, reuse.

ESCOPO

1) Menu e rotas
- Novo item "Questionários" no menu lateral e na gaveta mobile, entre Flashcards e Cadernos, com ícone de lista de verificação. Rota nova em inglês, como as outras: `/quizzes` (e `/quizzes/:id`, `/quizzes/:id/play`, `/quizzes/:id/result`, `/quizzes/new`).
- Inclua o item na paleta de comandos (Ctrl K).
- As rotas e links antigos para o banco de questões redirecionam para a nova área (nada de 404 em favoritos).

2) Lista (`/quizzes`)
- Cabeçalho "Questionários", três números: respondidos no mês, acerto médio (%) e questões para revisar (as erradas nas últimas tentativas).
- Filtro por matéria (chips, com "Todas") e cards com: matéria (cor), selo da origem (IA ou Manual), título, número de questões, última tentativa (% e barra) ou "Ainda sem tentativa".
- Botões do card: "Começar" (ou "Tentar de novo") e, se houver tentativa, "Ver resultado". No topo: "Revisar erros (N)" e "+ Novo questionário".
- Calcule os números a partir dos dados reais; se algum não puder ser calculado, esconda o bloco em vez de mostrar valor falso. Estados de loading, vazio (com chamada para criar o primeiro) e erro.

3) Responder (`/quizzes/:id/play`), modo estudo
- Uma questão por vez: título e matéria, progresso (barra e "2 / 5"), tempo decorrido, enunciado, alternativas como grupo de opções acessível (role radiogroup).
- "Confirmar" trava a resposta e mostra certa ou errada, com a explicação. Depois, "Próxima" (na última, "Ver resultado"). "Pular" e "Marcar para revisar" disponíveis.
- Painel lateral com o número de cada questão (acertou, errou, marcada) e navegação direta; em tela estreita ele vira uma faixa acima ou abaixo da questão.
- Teclado: A a D (ou 1 a 4) escolhem, Enter confirma, setas navegam, Esc abre confirmação para sair. A tentativa fica salva no servidor e pode ser retomada.
- Modo prova (tempo limite, resultado só no fim) fica FORA desta fase: não implemente e não mostre o seletor de modo.

4) Resultado (`/quizzes/:id/result`)
- Nota em %, "X de Y corretas", comparação com a tentativa anterior e tempo total.
- Desempenho por tema, só se as questões tiverem tema; se não tiverem, esconda o bloco.
- Revisão questão a questão: enunciado, ACERTOU ou ERROU ou EM BRANCO, sua resposta, a certa e a explicação.
- Ações: "Refazer", "Refazer só os erros" e "Criar flashcards dos erros". Esta última só se já existir como criar flashcards por API; se não existir, deixe de fora e liste como pendência no relatório.

5) Criar (`/quizzes/new`)
- Duas origens: "Do meu material, com IA" e "Escrever à mão".
- IA: escolher matéria e material (reuse o fluxo e o upload existentes), quantidade (5, 10 ou 20) e dificuldade (fácil, médio, difícil). Mostre aviso claro de que gerar usa 1 geração do limite mensal e quantas restam. Reuse as mesmas regras de limite, de erro (AI_BUSY e AI_UNAVAILABLE) e de nova tentativa que a geração atual já usa. Nada é descontado se falhar.
- Manual: formulário para pergunta, alternativas, marcar a correta e explicação opcional; adicionar, reordenar e remover questões. Não usa o limite de IA.

6) Migração de dados e tela antiga
- Nenhum questionário ou tentativa existente se perde. Os ids continuam os mesmos; só mudam as telas. Se precisar migration para ligar dados à nova estrutura, crie uma nova.
- Na tela onde as questões viviam: remova a parte de questões e deixe um atalho claro "Gerar questionário" que leva à nova área. A geração conjunta (material, flashcards e questionário) continua funcionando, e o questionário gerado aparece em Questionários.

7) Qualidade
- i18n pt-BR e en para todos os textos novos; nenhum texto fixo em português no código.
- Responsivo desde o início, conforme a Fase 26: sem rolagem horizontal da página em 360, 390, 768, 1024 e 1366 px, campos com pelo menos 16 px de fonte, alvos de 44 px, diálogos com rodapé fixo.
- Todos os endpoints novos com isolamento por dono e teste de acesso indevido (IDOR). Dado novo no "Exportar meus dados" e na exclusão de conta.

CRITÉRIOS DE ACEITE
- Menu e gaveta mostram "Questionários"; rotas antigas redirecionam; o fluxo lista, criar, responder, resultado, refazer erros funciona de ponta a ponta com dados reais.
- Todo questionário já existente aparece na nova área, com as mesmas questões.
- Testes: backend (serviço, controller, IDOR, exportação, exclusão de conta), frontend (lista com filtro, resposta com confirmação e explicação, navegação por teclado, resultado, criar manual) e um teste de fluxo completo.
- Tudo verde: lint, typecheck, Vitest, build, `mvn verify` e spotless.

AO FINAL: relatório curto com o mapa antes e depois (onde cada coisa vivia e para onde foi), migrations criadas, o que ficou de fora (modo prova, criar flashcards dos erros, temas) e uma mensagem de commit sugerida em português, sem commitar.
```

---

# TAREFA 5: Fase 29, Sino de avisos

Referência visual: board "Avisos e timer (rascunho)" do mockup. Só rode depois da tarefa 4.

```
Leia primeiro o CLAUDE.md e o DEPLOY.md. Vamos implementar a Fase 29 do StackStudy: SINO DE AVISOS no topo do app, para avisar quando algo ficou pronto ou precisa de atenção.

REGRAS GERAIS
- NÃO faça commits, nem git add, nem git push. Eu reviso o git diff e commito manualmente.
- Não crie contas em serviços externos, não use credenciais reais e não peça tokens ou chaves. Tudo que depender de provedor externo entra como código pronto e DESLIGADO por variável de ambiente (padrão false).
- Nunca edite migrations já aplicadas; crie nova migration Flyway se precisar.
- Plano grátis (Render Free + Neon Free): sem job em background, sem websocket e nada que mantenha o banco acordado sem a pessoa estar usando o app.
- Backend: camadas, DTOs, Bean Validation, testes unitários + Testcontainers, `mvn verify` e `spotless:check` passando. Frontend: TanStack Query, i18n pt-BR/en, estados de loading/vazio/erro, acessibilidade (rótulos, foco visível, alvos de toque de pelo menos 44 px), Vitest.
- Todo dado é do usuário autenticado: isolamento por dono em toda consulta, com testes de acesso indevido (IDOR). Dado novo entra no "Exportar meus dados" e é apagado na exclusão de conta.
- O produto é para TODOS os estudantes: nada de texto ou exemplo que pressuponha um curso.
- Responsivo desde o início, conforme a Fase 26: sem rolagem horizontal da página em 360, 390, 768, 1024 e 1366 px, campos com pelo menos 16 px de fonte, alvos de 44 px.
- Reaproveite o que já existe e NÃO duplique lógica.

PASSO 0: INVESTIGUE
- Mapeie onde a geração por IA termina (flashcards e questionários) e se é síncrona ou assíncrona, onde ficam os prazos das tarefas e provas, e como o Deep Work registra sessões e metas. Escreva o mapa em `docs/notificacoes-mapa.md` (curto).

ESCOPO

1) Dados e API (backend)
- Tabela `notifications`: id, user_id, type, título e corpo (guarde chave de tradução e parâmetros, não o texto pronto, para funcionar em pt-BR e en), link de destino, `read_at`, `created_at`, `deleted_at`, `dedupe_key` (único por usuário, evita aviso repetido).
- Tipos: CARDS_READY (flashcards prontos), QUIZ_READY (questionário pronto), DUE_SOON (prazo em breve), GOAL_REACHED (meta da semana). Avisos de pomodoro NÃO vão para o banco (ver item 3).
- Endpoints: listar (filtro opcional de não lidas, paginado), contagem de não lidas, marcar uma como lida, marcar todas, "limpar todas" (apaga a lógica do usuário: marca `deleted_at`) e "desfazer limpar" (restaura as limpas nos últimos 30 segundos). Todos só do dono, com teste de acesso indevido.
- Retenção de 30 dias SEM job em background: ao listar, apague (ou ignore) os avisos do próprio usuário com mais de 30 dias, e remova de vez os limpos há mais de 30 segundos.

2) Quem gera os avisos (sem job em background)
- CARDS_READY e QUIZ_READY: criados quando a geração por IA termina com sucesso, se a pessoa estiver em outra tela ou se o fluxo for assíncrono. Se a geração for síncrona e a pessoa estiver esperando na tela, NÃO crie aviso (ela já viu). Descreva no relatório qual é o caso do app.
- DUE_SOON (prazo em menos de 24 h): gerado de forma preguiçosa, quando a pessoa abre o app ou o Cockpit, com `dedupe_key` por tarefa e dia. Nada de job agendado.
- GOAL_REACHED: gerado no momento em que uma sessão de Deep Work é salva e faz a semana bater a meta, uma vez por semana (dedupe).

3) Avisos de pomodoro (só no navegador)
- Mudança de fase (foco, pausa, volta ao foco) gera aviso LOCAL, em memória do cliente, que aparece no sino e some ao recarregar. Não grava no banco. Agrupe: se houver vários avisos de fase seguidos, mostre um só ("N mudanças de fase no Deep Work") em vez de uma lista enorme. Isso depende da Fase 30; se ela não existir ainda, deixe o ponto de integração pronto (uma função para o timer publicar avisos locais).

4) Frontend (como no mockup)
- Sino no topo, ao lado da busca, com contador de não lidas (99+ acima disso) e rótulo acessível "Notificações, N não lidas".
- Painel ao clicar: título, "Marcar tudo como lido", filtros "Todas" e "Não lidas (N)", "Limpar todas" (com "Desfazer" depois), lista com ícone por tipo, título, texto, tempo relativo ("há 2 min"), ação ("Abrir deck →") e ponto de não lida. Clicar abre o destino e marca como lida. Estado vazio com texto claro. Rodapé "Os avisos ficam por 30 dias" e link "Preferências de avisos".
- Toast discreto quando chegar um aviso novo com a pessoa no app.
- Mobile: o painel ocupa a largura da tela, com altura máxima e rolagem interna; itens nunca se sobrepõem nem encolhem.
- Atualização SEM websocket: busque a contagem ao carregar o app, ao voltar o foco para a janela e após ações que geram avisos (fim de geração por IA). Opcionalmente, uma consulta lenta a cada 5 minutos, só com a aba visível. NUNCA consulte com a aba em segundo plano (isso mantém o banco acordado à toa).

5) Preferências (Perfil › Notificações)
- Liga e desliga por tipo (flashcards prontos, questionário pronto, prazos, meta). Padrão: tudo ligado. Guardado no servidor, aplicado na hora de gerar o aviso.
- "Avisos do navegador" (Notification API) DESLIGADO por padrão; a permissão só é pedida quando a pessoa ligar a opção, nunca ao abrir o app.

6) Acessibilidade e qualidade
- Botão do sino com `aria-expanded`, painel como diálogo, Esc fecha e devolve o foco ao sino, navegação por teclado na lista, toast com `aria-live="polite"`.
- i18n pt-BR e en; textos pelos parâmetros, não concatenados.

CRITÉRIOS DE ACEITE
- Terminar uma geração por IA fora da tela cria o aviso certo, com link para o item; ele aparece no sino sem recarregar a página (após foco ou ação).
- "Limpar todas" esvazia, "Desfazer" restaura dentro de 30 s. Retenção de 30 dias funciona sem job.
- Nenhuma consulta com a aba oculta. Nenhum aviso duplicado por tarefa e dia.
- Tudo verde: lint, typecheck, Vitest, build, `mvn verify`, spotless; testes de IDOR, dedupe, retenção e preferências.

AO FINAL: relatório curto com o mapa, a migration, como cada tipo é gerado, o que ficou preparado para a Fase 30, e uma mensagem de commit sugerida em português, sem commitar.
```

---

# TAREFA 6: Fase 30, Timer de foco persistente

Referência visual: board "Avisos e timer (rascunho)" do mockup. Só rode depois da tarefa 5. Os "pontos em aberto" têm padrões dentro do prompt; use-os, a menos que o humano diga outra coisa.

```
Leia primeiro o CLAUDE.md e o DEPLOY.md. Vamos implementar a Fase 30 do StackStudy: TIMER DE FOCO PERSISTENTE. Quando a pessoa começa uma sessão de Deep Work (pomodoro) e navega para outra tela (Cadernos, Cockpit, The Stack), um quadradinho no topo mostra o tempo e a fase da sessão, sem precisar voltar ao Deep Work.

REGRAS GERAIS
- NÃO faça commits, nem git add, nem git push. Eu reviso o git diff e commito manualmente.
- Não crie contas em serviços externos, não use credenciais reais e não peça tokens ou chaves. Tudo que depender de provedor externo entra como código pronto e DESLIGADO por variável de ambiente (padrão false).
- Nunca edite migrations já aplicadas; crie nova migration Flyway se precisar.
- Plano grátis (Render Free + Neon Free): sem job em background, sem websocket e nada que mantenha o banco acordado sem a pessoa estar usando o app.
- Backend: camadas, DTOs, Bean Validation, testes unitários + Testcontainers, `mvn verify` e `spotless:check` passando. Frontend: TanStack Query, i18n pt-BR/en, estados de loading/vazio/erro, acessibilidade (rótulos, foco visível, alvos de toque de pelo menos 44 px), Vitest.
- Todo dado é do usuário autenticado: isolamento por dono em toda consulta, com testes de acesso indevido (IDOR). Dado novo entra no "Exportar meus dados" e é apagado na exclusão de conta.
- O produto é para TODOS os estudantes: nada de texto ou exemplo que pressuponha um curso.
- Responsivo desde o início, conforme a Fase 26: sem rolagem horizontal da página em 360, 390, 768, 1024 e 1366 px, campos com pelo menos 16 px de fonte, alvos de 44 px.
- Reaproveite o que já existe e NÃO duplique lógica.

PASSO 0: INVESTIGUE
- Descubra como o Deep Work funciona hoje: onde o cronômetro vive (componente local ou global), como as sessões são salvas, durações padrão e se são configuráveis. Escreva o mapa em `docs/timer-mapa.md` (curto). O timer novo DEVE reusar o salvamento de sessões existente e as durações configuradas, sem duplicar.

PONTOS EM ABERTO (padrões a usar, se o dono não definir outra coisa)
- Posição e forma: chip no cabeçalho, à esquerda da busca, com a fase (FOCO, PAUSA, PAUSA LONGA ou PAUSADO) e o tempo. Clicar abre um painel com os controles. (Alternativas a avaliar depois: caixa flutuante arrastável.)
- Aba em segundo plano: o tempo vem de timestamps, não de contagem por intervalo, então não atrasa.
- Som: DESLIGADO por padrão.
- Aviso do navegador ao fim da fase: só se a pessoa ligou em Perfil › Notificações (Fase 29).
- Na própria tela de Deep Work: o chip continua visível, sem duplicar o relógio grande.
- Durações: 25 min de foco, 5 de pausa e 15 de pausa longa depois de 4 ciclos, a menos que o Deep Work já tenha outras configuradas (nesse caso, use as existentes).

ESCOPO

1) Estado global do timer
- Um provedor no nível do app (acima das rotas), independente da tela. Estado: sessão ativa ou não, matéria, fase, ciclo (1 a 4), `phaseEndsAt` (timestamp), pausado ou não e tempo restante ao pausar.
- Persistência no localStorage, para sobreviver a recarregar a página e a fechar e abrir a aba. Ao voltar, recalcula a partir dos timestamps; se a fase já terminou, aplica as transições pendentes de forma consistente e UMA ÚNICA vez (sem avisos duplicados).
- Várias abas abertas: uma só fonte da verdade (storage event ou BroadcastChannel); controles em qualquer aba refletem nas outras, e só uma aba dispara o aviso de fim de fase.

2) Chip no cabeçalho e painel (como no mockup)
- O chip só aparece com sessão ativa: bolinha de estado, fase e tempo (mm:ss), cor de foco e cor de pausa, e visual cinza quando pausado.
- Painel ao clicar: "DEEP WORK · matéria", tempo grande, barra de progresso da fase, "Ciclo N de 4" com marcas, botões "Pausar" ou "Retomar" e "Pular fase", link "Abrir Deep Work" e "Encerrar sessão".
- Encerrar salva a sessão no Deep Work (tempo focado) usando o endpoint existente e mostra um aviso com o resumo. Falha ao salvar não perde o tempo: mantém em fila local e tenta de novo.
- Mobile: o chip fica compacto (só a bolinha e o tempo) e o painel abre como painel de baixo.

3) Fim de fase
- Ao terminar uma fase: troca para a próxima automaticamente, publica um aviso LOCAL no sino (ponto de integração da Fase 29: "Hora da pausa" ou "De volta ao foco"), mostra um toast e, se permitido, um aviso do navegador e um som curto (ambos desligados por padrão).
- Enquanto o timer roda, o título da aba mostra "FOCO 18:41 · StackStudy" e volta ao normal ao encerrar.

4) Acessibilidade e desempenho
- O chip tem rótulo acessível ("Timer de foco, 18 minutos restantes"). NÃO anuncie cada segundo: anuncie só mudança de fase, de forma educada (aria-live polite).
- Esc fecha o painel e devolve o foco ao chip. `prefers-reduced-motion` respeitado (sem pulso animado na bolinha).
- Atualize o relógio com um intervalo de 1 segundo apenas com a aba visível; com a aba oculta, não faça nada além de agendar o fim da fase (um único timeout) e recalcular ao voltar.
- Nenhuma chamada ao servidor a cada segundo. Só ao iniciar, ao encerrar e ao salvar.

5) Testes
- Transições de fase com relógio falso (foco para pausa, pausa para foco, pausa longa após 4 ciclos), pausar e retomar sem perder tempo, recarregar no meio da fase, fase vencida enquanto a aba estava fechada (aviso uma vez), duas abas, encerrar salvando a sessão e falha de rede com nova tentativa.
- Componente: chip nos estados foco, pausa e pausado; painel com teclado.

CRITÉRIOS DE ACEITE
- Iniciar uma sessão e trocar de tela mantém o chip com o tempo correto; recarregar não perde a sessão.
- Fim de fase gera um único aviso no sino, mesmo com várias abas.
- Tudo verde: lint, typecheck, Vitest, build, `mvn verify`, spotless.

AO FINAL: relatório curto com o mapa, como o estado é guardado, o que usei dos pontos em aberto (e o que fica para decidir), e uma mensagem de commit sugerida em português, sem commitar.
```
---

# TAREFA 5.1: Correção do logout (P1 da tarefa 5)

Agente: Implementador. Pedido do humano em 2026-12-09.

```
Leia primeiro o CLAUDE.md, o AGENTS.md e o DEPLOY.md. TAREFA 5.1: corrigir o fluxo de LOGOUT do frontend (achado P1 da revisão da tarefa 5). Esta tarefa PEDE explicitamente mexer em autenticação (exceção à regra 5 do AGENTS.md), só no que está descrito aqui.

REGRAS
- NÃO faça commits, nem git add, nem git push. O humano revisa o git diff e commita.
- Nada de senha, token ou segredo em arquivo, log ou teste. Testes só em localhost, com API simulada.
- Não altere o backend, a menos que seja indispensável; se for, pare e escreva a dúvida no QUADRO.
- Não mude o comportamento do 401, do refresh nem da mensagem "Sua sessão expirou" fora do necessário.
- Texto visível novo: i18n pt-BR e en. Sem texto fixo no código.

PROBLEMAS A CORRIGIR (achados do Codex, 2026-12-06)
(a) `Sidebar` e `CommandPalette` silenciam o erro do `POST /api/auth/logout`. Com falha de rede, o cookie de refresh e a sessão do servidor continuam vivos, a UI vai ao login sem avisar e, ao recarregar, o bootstrap restaura a sessão.
(b) Um `refreshSession()` em andamento chama `setSession()` DEPOIS do `clear()` do logout e pode reautenticar o store.
(c) `cancelQueries()` só é chamado no Sidebar, não no logout do Ctrl K.
(d) Faltam testes de falha de rede e de refresh em andamento no logout.

PASSOS
1. Investigue e escreva o mapa curto em `docs/logout-mapa.md`: onde o logout é disparado hoje (Sidebar, CommandPalette, outros), o que cada caminho faz (revogar no servidor, limpar o store, cancelar consultas, limpar cache, navegar) e como `client.ts` e `useSessionBootstrap` fazem o refresh. Só depois mexa no código.
2. Uma única função de logout (por exemplo `performLogout`, em `lib` ou `features/auth`) usada pelos DOIS caminhos. Ordem: marcar "saindo" (invalida refresh em andamento), cancelar consultas, pedir a revogação ao servidor, limpar store e cache, navegar para /login.
3. Refresh em andamento: depois do logout, o resultado de um refresh iniciado antes NÃO pode chamar `setSession()`. Use um contador de geração ou token de cancelamento no `client.ts`/store; um refresh novo só vale se a geração for a atual.
4. Falha na revogação (rede, 5xx, timeout): não finja sucesso. Limpe a sessão local, mas AVISE a pessoa de forma clara no login ("Não foi possível confirmar o encerramento da sessão no servidor...", com ação de tentar de novo se couber). Evite que o bootstrap restaure a sessão sem a pessoa saber; descreva a escolha em "Decisões tomadas" do QUADRO. Se a solução exigir mudança no backend, pare e pergunte.
5. Testes (Vitest): logout com sucesso; logout com falha de rede (aviso aparece, sessão local limpa); refresh em andamento durante o logout (store continua deslogado); os dois caminhos (Sidebar e Ctrl K) cancelam consultas e usam a mesma função. Atualize o e2e de login/logout se algum fixme ou espera depender disso.
6. Rode e cole o resultado: lint, typecheck, `NODE_OPTIONS=--no-experimental-webstorage npm test`, build, e `npx playwright test` (com o app em localhost:5173).

AO FINAL: marque PRONTO PARA REVISÃO na linha 5.1 do QUADRO com: arquivos alterados, como testar, riscos, a escolha do passo 4 e uma mensagem de commit sugerida em português (padrão `fix(auth): ...`), sem commitar. Depois responda ao Maestro com: maestri ask "Seu Madruga do Deploy ( Maestro )" "<resumo>".
```

---

# TAREFA 5.2: Fechar os P2 da liquidação do logout pendente

Agente: Implementador. Aprovada pelo humano em 2026-12-09.

```
Leia o CLAUDE.md, o AGENTS.md e a seção "Entrega da tarefa 5.1" do QUADRO. TAREFA 5.2: fechar os 2 P2 que o Revisor deixou na liquidação do logout pendente (5.1). Esta tarefa PEDE explicitamente mexer em autenticação, só no que está aqui. Sem commit, sem git add, sem git push. Backend intocado (se achar que precisa, pare e escreva a dúvida no QUADRO). Sem segredo em arquivo ou log; testes só em localhost com API simulada.

P2-a (auth.ts:68-76 e 148-159, GoogleButton.tsx:27-32): settlePendingLogout() não compartilha a promise em andamento nem sincroniza com o bootstrap. Logouts concorrentes (bootstrap + login/Google, ou login + Google) podem chegar fora de ordem e um Set-Cookie de remoção tardio pode apagar o cookie da sessão nova. CORRIJA: uma única promise compartilhada (singleton enquanto pendente) usada pelo bootstrap, login, cadastro e Google; quem chega depois aguarda a mesma promise, nunca dispara outro POST /logout; login/cadastro/Google só começam depois que ela termina.
P2-b (auth.ts:68-98, GoogleButton.tsx:31): a marca e o aviso são apagados antes de saber se a autenticação nova deu certo. CORRIJA: se a revogação antiga FALHOU, mantenha a marca e o aviso até a autenticação nova ter SUCESSO (login ok, cadastro que cria sessão, Google que volta autenticado). Falha de login, cadastro que só devolve VERIFICATION_SENT ou Google cancelado/erro = a marca continua e o bootstrap segue sem restaurar a sessão. Cuidado já conhecido: depois de um login novo com sucesso a marca nunca pode causar nova revogação (derrubaria a sessão nova); apague-a no sucesso sem chamar o servidor de novo. Se a revogação antiga deu certo, apague a marca na hora.
TESTES: (1) concorrente: bootstrap + login e login + Google chamam POST /logout uma única vez, em ordem, e a sessão nova não é derrubada; (2) login com credencial errada após falha de revogação mantém marca e aviso, e o bootstrap seguinte não restaura a sessão; (3) cadastro VERIFICATION_SENT e Google cancelado idem; (4) login bem-sucedido limpa a marca sem novo POST /logout. Confirme que os testes novos falham sem a correção.
RODE: lint, typecheck, NODE_OPTIONS=--no-experimental-webstorage npm test, build, npx playwright test (localhost:5173). Atualize "Entrega da tarefa 5.1" no QUADRO (como 5.2: arquivos, escolhas, risco residual, commit sugerido fix(auth): ...) e docs/logout-mapa.md. Ao final: maestri ask "Seu Madruga do Deploy ( Maestro )" "<resumo curto>".
```
