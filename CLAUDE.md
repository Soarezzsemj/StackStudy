# CLAUDE.md — StackStudy

Guia para quem (humano ou agente) trabalha neste repositório. **Mantenha este arquivo atualizado**
ao fim de cada fase: comandos, convenções, decisões.

## Regra de ouro: sem commits

**Nunca** rode `git commit`, `git push`, crie branches, tags ou PRs, e não faça stage (`git add`).
Todas as alterações ficam apenas no working tree; o dono do projeto revisa e commita manualmente.

## Produto

Cockpit para estudantes de qualquer curso (posicionamento neutro, ver Decisão 27). Módulos:
**Cockpit** (`/`), **The Stack** (`/stack`), **Deep Work** (`/deep-work`), **Flashcards**
(`/flashcards`), **Grade Predictor** (`/grades`), **Roadmaps** (`/roadmaps`), **Salas de estudo** (`/rooms`),
**Horários** (`/schedule`), **Cadernos** (`/notebooks`), **Estudo com IA** (`/flashcards/ia`) e
**Questionários** (`/quizzes`, área própria desde a Fase 27; criar à mão não precisa de IA), **sino de avisos** (barra superior, Fase 29) e **Plano de estudo** (`/flashcards/plan`, só com a IA ligada); **Planos** (`/planos`, pública; `/plano` e `/plano/assinatura` no app). Rota interna
`/_design` mostra o design system.

| Fase | Escopo | Status |
| --- | --- | --- |
| 0 | Fundação: monorepo, Docker, schema, auth, app shell, design system, CI | ✅ |
| 1 | The Stack: semestres (atual/arquivar), matérias, tarefas por prazo, filtros, atalhos | ✅ |
| 2 | Deep Work: sessões no servidor (pausa/retomada), Pomodoro/Flow, heatmap, streak, meta | ✅ |
| 3 | Grade Predictor: avaliações, nota necessária, exame final, what-if, faltas, CR/GPA | ✅ |
| 4 | Flashcards: decks, cartas Markdown, SM-2 puro, fila diária com limites, revisão, CSV | ✅ |
| 5 | Perfil e preferências: perfil, padrões das fases, e-mail/senha, sessões, exportar/excluir (LGPD) | ✅ |
| 6 | Cockpit: home agregada (1 chamada), próximo passo, radar de risco, primeiros passos, Ctrl K | ✅ |
| 7 | Polimento: rate limit, cabeçalhos, rotas públicas, a11y, code splitting, EXPLAIN, erros/offline, termos/LGPD, backup testado | ✅ |
| 8 | Admin: Status: papel ADMIN (ADMIN_EMAILS), métricas agregadas, saúde, erros, painel com Recharts | ✅ |
| 9 | Roadmaps: trilhas por curso (seed de exemplo), mapa/lista, progresso, meta, sugestões, Premium preparado (desligado) | ✅ |
| 10 | Salas de estudo: sem chat, presença em memória, Pomodoro compartilhado/tempo corrido, ranking, reações, moderação | ✅ |
| 11 | Cadastro em 3 passos: conta, perfil, rotina, aceite (LGPD), senha forte; Google, verificação e foto preparados (desligados) | ✅ |
| 13.1 | Visual alinhado ao mockup (`docs/mockup/`): tokens centrais, shell, login/cadastro em duas colunas, rótulos de topo | ✅ |
| 14 | Grade Predictor redesenhado (abas, regra, destaque, cenários, cartões pequenos) e matérias em grade na barra lateral | ✅ |
| 15 | The Stack em quadro (kanban): colunas por status, arrastar/teclado/"Mover para", posição manual, filtro por matéria na URL | ✅ |
| 17 | Cadernos: notas Markdown no banco, #tags, [[links]] e ligações, busca em português, autosave com versão, exportar .md/.zip/PDF, renderização segura | ✅ |
| 16 | Horários: grade semanal de aulas, "hoje" no fuso do usuário, conflitos sem bloquear, dias e horários no cadastro da matéria, Cockpit e Deep Work | ✅ |
| 18 | Camada de IA: provedor trocável por plano (Gemini, Fake, Claude esqueleto), cota mensal com reserva atômica, teto global, kill switch, convite, consentimento; cartão de uso e admin | ✅ |
| 19 | IA no material: PDF/PPTX/DOCX lidos no servidor (PDFBox/POI) e descartados, tópicos + geração em duas etapas (1 unidade), revisão, banco de questões, questionário com correção por id, resultado por tópico | ✅ |
| 20 | IA nos cadernos (resumo proposto, flashcards e questionário da nota), tópicos fracos no Cockpit, plano de estudo (simples/completo, datas no servidor, tarefas só com confirmação) | ✅ |
| 21 | Login e cadastro com Google: OIDC + PKCE no servidor, identidade pelo `sub` (`auth_identities`), conta com senha só vincula com a senha, cadastro com 18+ e aceite, vincular/desvincular no Perfil, senha opcional | ✅ |
| 22 | Planos (Grátis, Estudante, Pro) e assinatura com Stripe: catálogo configurável, Checkout hospedado, webhook como fonte de verdade, trocar/cancelar/retomar, carência, dados só leitura na queda, Portal do Cliente | ✅ |
| 23 | Termos e Privacidade 2026-11-30 (IA, cadernos, Google, Stripe, operadores e transferência internacional; minuta com pendências marcadas), novo aceite obrigatório, histórico de aceites, trava de build e de boot | ✅ |
| 28 | Tour guiado do primeiro acesso (depois dos Termos): estado na conta, destaque por `data-tour`, painel no celular, "Refazer tour" em Perfil › Ajuda | ✅ |
| 27 | Questionários como área própria: entidade `quizzes` (IA ou manual), lista com números do mês, responder uma por vez (retomável), resultado com revisão, refazer erros; `/api/quizzes` sem exigir IA | ✅ |
| 29 | Sino de avisos: `notifications` (CARDS_READY, QUIZ_READY, DUE_SOON, GOAL_REACHED), sem job nem websocket, contagem só com a aba visível, limpar/desfazer, retenção de 30 dias, preferências por tipo, avisos locais do timer preparados para a Fase 30 | ✅ |
| 30 | Timer de foco persistente: chip no cabeçalho (fase + mm:ss) e painel de controles em qualquer tela, fim de fase anunciado uma vez (sino, toast, som e aviso do navegador opcionais), título da aba, sincronia entre abas; sem estado novo no servidor | ✅ |
| 26 | Responsividade (QA em produção): página sem rolagem horizontal, diálogos com rodapé fixo, barra lateral/gaveta roláveis, "Mover para" em portal, campos de 16 px, alvos de 44 px, fonte sem data: URI; auditoria com Playwright | ✅ |

# Leia e siga o arquivo @AGENTS.md, path: StackStudy\AGENTS.md

## Estrutura

```
/backend    Spring Boot (Java 21, Maven Wrapper)
/frontend   React + Vite + TS
/.github    workflows de CI (build + testes dos dois lados)
docker-compose.yml   postgres 16 + backend (dev) + frontend (dev); perfil "prod" = imagem de produção
.env.example         variáveis locais; copie para .env (gitignored)
render.yaml          Blueprint do Render (só o backend; banco é o Neon)
frontend/vercel.json rewrite /api -> Render + fallback de SPA
DEPLOY.md            passo a passo do deploy (Neon + Render + Vercel) e backup
```

### Backend (`com.stackstudy`)

Pacotes por feature: `auth` (inclui `AuthSession`), `account` (perfil, preferências, conta,
exportação), `cockpit` (home agregada), `admin` (papel, métricas e painel de status), `roadmap` (catálogo, acesso Premium, progresso), `room` (salas, presença em memória, moderação), `schedule` (horários de aula), `note` (cadernos), `ai` (camada de IA, Fase 18), `material` (envio e leitura de material, Fase 19), `quiz` (banco de questões, questionário e tópicos fracos, Fases 19–20), `noteai` (IA nos cadernos, Fase 20), `studyplan` (plano de estudo, Fase 20), `plan` (plano do
usuário, lido da assinatura), `billing` (planos, Stripe, direitos, Fase 22), `subject` (inclui semestres), `task`, `session`, `flashcard`, `grade`, `common`. Em cada feature: `*Controller` → `*Service` → `*Repository`, DTOs em `dto/` (records),
entidades JPA nunca saem do service.

- `common.error`: `ApiException` + `ErrorCode` + `GlobalExceptionHandler`. Toda resposta de erro
  segue `{ "code", "message", "details": [{ "field", "message" }] }`. O frontend traduz pelo `code`.
- `common.security`: `JwtService`, `JwtAuthenticationFilter`, `CurrentUser`, `SecurityProperties`.
- `common.persistence.BaseEntity`: `id` UUID, `created_at`, `updated_at`.
- `common.web.PageResponse`: página estável `{ items, page, size, totalElements, totalPages,
  hasNext }` (nunca exponha o `Page` do Spring).
- `common.dev.DemoDataSeeder`: dados de demonstração, só perfil `dev` e só com `SEED_DEMO=true`
  (usuário `demo@stackstudy.local` / `demo-password`, fictício). Idempotente.
- Migrations em `src/main/resources/db/migration` (Flyway). `ddl-auto=validate`.

### Frontend (`frontend/src`)

```
app/            App, router, lazyPages.ts (code splitting por tela; nos testes o setup troca por
                imports diretos), NAV_ITEMS (rotas e breadcrumbs), hardening.test.tsx
pages/          RouteErrorPage (erro/chunk sumido), PublicPage + LegalPage (/termos, /privacidade;
                /terms e /privacy redirecionam via LegacyRedirect), NotFoundPage, DesignPage
content/legal/  termos.pt-BR.md e privacidade.pt-BR.md (texto jurídico, fora do Prettier),
                documents.ts (caminho e versão), legalMarkdown.ts (parser sem HTML)
components/ui/  Button, Card, Chip, ProgressBar, PageTitle, StatBlock, Heatmap, Icon, TextField,
                SelectField, TextAreaField, Dialog, Loading/Error/EmptyState, Wordmark
components/shell/ AppShell, Sidebar, Topbar, StatusBar, CommandPalette
features/<x>/   telas e hooks por módulo (auth, stack, deepwork, grades, flashcards)
features/flashcards/ FlashcardsPage (decks, busca, estatísticas), DeckPage (cartas, CSV),
                ReviewPage (revisão em foco), FlashcardDialogs (host lido do flashcardStore),
                CardList, Markdown.tsx; lógica pura e testada em markdownParse.ts,
                reviewSession.ts, csv.ts, days.ts
features/grades/ GradesPage, GradeFocusCard (abas, regra, destaque, avaliações com "e se", cenários),
                AllSubjects (cartões pequenos), SideCards (CR e faltas),
                GradeDialogs (preferências, regra, avaliações, faltas), SubjectGradeLine (linha na
                Stack), GradingRulePicker (seletor de regra, também no diálogo de matéria);
                calculator.ts = espelho do GradeCalculator (BigInt em centésimos),
                simulation.ts (+ cenários), format.ts, summary.ts (mensagem única por matéria),
                gradeView.ts (faixas de situação, número principal, grade lateral; sem calculadora)
features/deepwork/ DeepWorkPage, TimerCard, InsightsSections (stats, heatmap, histórico), dialogs;
                DeepWorkEngine (montado no AppShell: fim do pomodoro, pausas, alertas, título da aba);
                lógica pura e testada em clock.ts, pomodoro.ts, heatmapGrid.ts, format.ts
features/stack/ StackPage (Quadro | Lista), TaskBoard (colunas, cartões, menu "Mover para",
                arrastar), SubjectPanel, TaskToolbar (ViewToggle, SubjectFilterTag, filtros,
                criação rápida), TaskList, Task/Subject/Semester dialogs; subjectFilter.ts
                (`?materia=` ↔ store), viewMode.ts (visão no localStorage); lógica pura e testada
                em board.ts, due.ts, grouping.ts, filters.ts, shortcuts.ts; queries.ts (TanStack
                Query, inclusive `useBoardColumn` e `useMoveTask` otimista)
features/notebooks/ NotebooksPage (/notebooks, /notebooks/:noteId; três colunas ou abas),
                NotesSidebar, NoteEditor (Editar/Visualizar, [[ autocompletar, impressão),
                NoteSidePanel (aviso de IA desligada e ligações), NoteAiPanel (Fase 20: resumo proposto,
                flashcards/questionário da nota; desenhado pelo editor num portal na coluna da direita),
                noteAiQueries.ts, NoteMarkdown (renderizador seguro),
                NotebooksExport (.zip no Perfil), useNoteAutosave (debounce + versão + conflito);
                lógica pura e testada em noteMarkdownParse.ts, noteText.ts, folders.ts, noteAiLogic.ts
features/schedule/ SchedulePage (/schedule: grade, Hoje, adicionar/editar aula, sem horário,
                imprimir), WeekGrid (grade + alternativa em lista), SchedulePanels, WeekdayToggles,
                SubjectSlotsFields (seção do diálogo de matéria), TodayClassesCard (Cockpit);
                lógica pura e testada em scheduleLogic.ts (posição, faixas lado a lado, conflitos,
                relógio no fuso)
features/rooms/ RoomsPage (/rooms, /rooms/:id), RoomCard (modo, cronômetro), MembersGrid, RoomSide
                (ranking, reações, salas, segurança), RoomDialogs, RoomEngine (AppShell: heartbeat e
                "Ainda está estudando?"); lógica pura e testada em roomLogic.ts
features/roadmaps/ RoadmapsPage (/roadmaps → principal; /roadmaps/:slug), RoadmapMap (mapa CSS,
                roving tabindex), RoadmapList (etapas expansíveis), NodeDialog, RoadmapCards
                (resumo, tópico atual, meta, explorar, sugerir), TopicActions (tarefa, foco,
                flashcards), StageBadge; lógica pura e testada em roadmapLogic.ts
features/billing/ PlansPage (/plano no app; PublicPlansPage = /planos), PlanCards (cartões, Mensal|Anual, perguntas),
                ManageSubscriptionPage (/plano/assinatura: estados, uso, trocar, cancelar com aviso de
                somente leitura, retomar, portal, "processando" até o webhook), SidebarPlan; lógica pura
                e testada em billingLogic.ts
features/admin/ AdminStatusPage (403 antes de qualquer consulta para quem não é ADMIN),
                AdminSections, AdminCharts (Recharts, só neste chunk), ForbiddenPage, queries.ts
                (60 s, pausa com a aba escondida); lógica pura em adminLogic.ts (variação, CSV)
features/tour/   Fase 28: TourGate (no AppShell; carrega o resto sob demanda), OnboardingTour (boas-vindas,
                fim, aviso), TourBalloon (destaque, foco, teclado); lógica pura em tourSteps.ts e
                tourPosition.ts; stores/tourStore.ts
features/cockpit/ CockpitPage, NextStepCard (hero), CockpitSections (resumo, prazos, radar,
                prova, mini heatmap, primeiros passos, ações rápidas), CockpitSkeleton, WeakTopicsCard
                (Fase 20, só com `aiEnabled`); lógica
                pura e testada em nextStep.ts (próximo passo, saudação, checklist)
features/profile/ ProfilePage (Perfil, Preferências, Conta, Privacidade), *Section, queries.ts;
                lógica pura e testada em helpers.ts (formulário ↔ PATCH, User-Agent, fusos, download)
features/ai/     AiUsageCard (Perfil, `#ia`) + SidebarAiUsage, AiConsent (AiConsentPanel/Dialog e
                AiThirdPartyNotice, reaproveitados pela Fase 19), queries.ts (só com `user.aiEnabled`);
                lógica pura e testada em aiLogic.ts
features/studyai/ StudyAiPage (/flashcards/ia: passos 1–3), StudyAiSteps (UsageMeter, UploadStep,
                OptionsStep), StudyAiReview (abas, edição, fonte), StudyAiNoteOrigin (itens vindos de uma
                nota pelo `state` da navegação, Fase 20); lógica pura e testada em
                studyAiLogic.ts (+ quizLogic no mesmo teste)
features/quiz/  só o que sobrou da Fase 19/20: quizLogic.ts (testado em studyAiLogic.test.ts) e queries.ts
                (`useWeakTopics`, `useRetryTopic`); as telas de questionário vivem em features/quizzes
features/quizzes/ Fase 27: QuizzesPage (/quizzes: números, filtro por matéria, cartões), QuizNewPage (/quizzes/new:
                IA ou à mão), QuizDetailPage (/quizzes/:id + `LegacyQuizAttemptRedirect`), QuizPlayPage
                (/quizzes/:id/play), QuizResultPage (/quizzes/:id/result), QuizParts; quizzesLogic.ts (puro,
                testado), queries.ts, testData.ts (só testes); `?attempt=<id>` escolhe a tentativa
features/notifications/ Fase 29: NotificationBell (sino + painel), NotificationsHost (AppShell: sync de prazos e toast `aria-live`),
                NotificationPreferences (Perfil › Avisos), queries.ts (`useUnreadCount`, `notifyReadyIfAway`), localNotices.ts
                (avisos locais em memória; `publishLocalNotice` é o ponto de integração do timer da Fase 30), browserNotices.ts
                (Notification API, desligada), lógica pura e testada em noticeLogic.ts
features/studyplan/ StudyPlanPage (/flashcards/plan, /flashcards/plan/:planId), StudyPlanForm, StudyPlanPreview
                (prévia por dia editável, "Criar tarefas" com confirmação); lógica pura e testada em
                studyPlanLogic.ts
lib/api/        client.ts (fetch, refresh automático, retry de GET, `apiUpload` corpo cru), ai.ts,
                material.ts, quiz.ts, noteAi.ts, studyPlan.ts, auth.ts, stack.ts, deepwork.ts,
                grades.ts, flashcards.ts, account.ts (/api/me/...), admin.ts, roadmaps.ts, rooms.ts,
                types.ts,
                config.ts (VITE_API_URL, tempos), slow.ts (aviso de lentidão), wake.ts (wake-up ping)
stores/         Zustand: authStore, uiStore, networkStore, flashcardStore (diálogo aberto, também
                pelo Ctrl K), stackStore (filtros, seleção e diálogo
                do The Stack), deepWorkStore (modo, matéria, ciclo, pausa e tópico de roadmap da
                próxima sessão; persistido no localStorage), roomStore (minha sessão de sala + diferença de
                relógio do servidor)
lib/            site.ts (CONTACT_EMAIL, único lugar do e-mail de contato), keyboard.ts (guardas dos atalhos), useNow.ts (re-render do timer), useDebouncedValue.ts,
                useTimeZone.ts (fuso do perfil ou do navegador), syncUserLanguage.ts (idioma da
                conta ao entrar), initials.ts (avatar)
i18n/           react-i18next; locales/pt-BR.json (padrão) e en.json
styles/         tokens.css (design tokens) e index.css (base + componentes)
test/           setup.ts e utils.tsx (`mockApi` roteia o fetch por "MÉTODO /caminho")
```

## Comandos

```bash
# Tudo via Docker (requer .env)
docker compose up --build           # app :5173, API :8080, Swagger :8080/swagger-ui
SEED_DEMO=true docker compose up    # idem, com dados de demonstração (só perfil dev)
docker compose down                 # (-v apaga o volume do Postgres)

# Backend
cd backend
./mvnw verify                       # testes (Testcontainers) + Spotless check
./mvnw spotless:apply               # formata (google-java-format)
./mvnw spring-boot:run              # precisa de DB_*, JWT_SECRET no ambiente

# Backend sem JDK local (o que foi usado na Fase 0 no Windows):
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD:/app" -v stackstudy_maven-repo:/root/.m2 \
  -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
  -w /app maven:3.9-eclipse-temurin-21 ./mvnw -B verify

# Frontend
cd frontend
npm run dev | build | test | lint | format | format:check | typecheck
# Node ≥ 25 local (o CI usa 22): o localStorage nativo do Node esconde o do jsdom e quebra os testes.
NODE_OPTIONS=--no-experimental-webstorage npm test
# Auditoria de responsividade (Fase 26; backend com SEED_DEMO=true e o app na porta 5173)
QA_CSP=1 node scripts/qa-responsive.mjs saida.json   # ver docs/qa-responsividade.md
```

## Convenções

- Código, identificadores, API e commits em **inglês**; interface em **pt-BR** com i18n (pt-BR e en).
- **Comentários no código em português**, curtos e simples (Java, TS, CSS, SQL, YAML, Dockerfile).
  Mensagens da API e resumos do Swagger continuam em inglês.
- **Nenhum texto visível hard-coded**: tudo vem de `i18n/locales/*.json` (adicione a chave nos dois).
- API REST sob `/api`, JSON camelCase, datas ISO-8601 em UTC, IDs UUID.
- **Isolamento por usuário (obrigatório):** services obtêm o usuário só via `CurrentUser.id()`;
  repositórios expõem finders com escopo (`findByIdAndUserId`, ou join até `semesters.user_id`).
  Recurso de outro usuário responde **404** (não 403), para não vazar existência. Nunca aceite
  `userId` vindo do request. Toda feature nova precisa de um teste de "outro usuário não acessa".
- Migrations: **nunca altere uma migration já aplicada**; crie `V<n+1>__descricao.sql`.
- Java: google-java-format (Spotless), constructor injection, records para DTOs, `@Transactional`
  no service.
- TS: strict, `noUncheckedIndexedAccess`, alias `@/`, ESLint sem warnings, Prettier.
  Componentes exportam só componentes; helpers vão em arquivos `.ts` separados.
- Estado de servidor → TanStack Query; estado de UI/sessão → Zustand.
- Testes: serviços de cálculo (nota, GPA, SM-2) e ciclo de vida do timer exigem cobertura forte.

## Design system (identidade aprovada; siga à risca)

Tokens em `frontend/src/styles/tokens.css` (fonte única), mapeados no `tailwind.config.ts` via
`color-mix` (assim `bg-action/10` funciona). Não use hex solto em componentes.

| Token | Valor |
| --- | --- |
| `--bg` / `--surface` / `--surface-raised` | `#080808` / `#111111` / `#1a1a1a` |
| `--border` / `--border-control` | `#272727` / `#626262` |
| `--text` / `--text-secondary` / `--text-muted` / `--text-on-space` | `#f5f5f2` / `#a8a8a8` / `#929292` / `#c9c2da` |
| `--action` (única cor de ação) / hover / ink | `#cdfb50` / `#d9ff6e` / `#080808`, glow `0 0 22px rgba(205,251,80,.22)` |
| `--space-deep` / `--space-glow` | `#3c1c7e` / `#bd6cf7` |
| `--danger` / `--warning` | `#ff8a7a` / `#f2b861` |
| Matérias (ordem de atribuição) | azul `#6aa7ff`, âmbar `#f2b861`, roxo `#bd6cf7`, ciano `#5ad1e6`, rosa `#ff7a90`, lima `#cdfb50` |
| Heatmap 0–4 | `#1c1c1c`, `#2f3a14`, `#5a7119`, `#98bd2f`, `#cdfb50` |

- **Escala e medidas (Fase 13.1)**, todas em `tokens.css`: tipografia (`--font-sans`, `--text-xs`
  12 … `--text-page-title` 56, pesos `--weight-*`), espaçamentos `--space-1…10` (múltiplos de 4),
  raios (`--radius-card` 22, `--radius-inner` 16, `--radius-small` 10, `--radius-control` pílula),
  alturas `--control-height` 44 / `--control-height-lg` 52, `--shadow-dialog`, estados `--success`
  (= lima), `--warning`, `--danger`, `--info` (azul). Só existe tema escuro (identidade aprovada);
  um tema claro entraria redefinindo os mesmos tokens num seletor próprio.
- Classes base (`index.css`): `.eyebrow` (rótulo acima do título da tela, via `PageTitle eyebrow`),
  `.field-label` (rótulo de campo/legenda em frase normal, sem caixa alta), `.auth-title`,
  `.btn-danger`, `.btn-lg`/`.input-lg` (telas de entrada), `.segmented` + `.segmented-item`
  (abas com `aria-pressed`). Botão `variant="danger"` existe no `<Button>`.
- Telas de entrada: `features/auth/AuthLayout.tsx` (`AuthFrame`, `AuthBrand`, `AuthCorner`,
  `AuthHeading`) é a base do login, da confirmação de e-mail e do cadastro.
- Mockups em `docs/mockup/` (README com tela × rota × fase × o que falta). São referência visual;
  dados e preços são fictícios e nunca viram texto fixo.
- Fonte **Manrope** variável (self-hosted via `@fontsource-variable/manrope`), 400–800.
  `.tabular` (tabular-nums) em timers, notas e contadores.
- `.page-title`: 56px, 650, caixa alta, tracking -0.045em, line-height .98.
  `.card-title`: 20px, 650, -0.02em. `.label`: 12–13px, 650, caixa alta, .06em.
- Botões/chips em pílula (999px); `.card` raio 22px; `.card-inner` 16px; `.card-hero` com o
  brilho roxo (sessão ativa, timer, simulador, cartão de estudo). Fundo da página com glow roxo.
- Acessibilidade: contraste ≥ 4.5:1, foco visível verde-limão, alvos ≥ 44px, clicáveis sempre
  `<button>`/`<a>`, `aria-label` em ícones sem texto, ícones SVG de traço 1.8 (`<Icon>`), sem emoji.
- Wordmark `stack.study` minúsculo, 700, ponto verde-limão (`<Wordmark>`).
- Layout: sidebar 248px (drawer no mobile; itens em peso médio, ativo com fundo elevado; matérias
  sob "Matérias · <semestre>"; rodapé com nome e curso), topbar 52px com breadcrumb
  `~/stackstudy / <slug>` e busca "Buscar ou executar comando" `Ctrl K`, status bar 30px com a
  sessão ativa em **qualquer** tela.

## The Stack (Fase 1)

API (todas filtradas pelo usuário logado; recurso de outro usuário = 404):

- `GET/POST /api/semesters`, `GET/PUT /api/semesters/{id}`, `POST /api/semesters/{id}/archive`,
  `/unarchive`, `/current`. O primeiro semestre vira atual; arquivar o atual promove o mais
  recente não arquivado; arquivado não pode ser atual (`409 SEMESTER_ARCHIVED`).
- `GET /api/subjects[?semesterId=]`, `POST`, `GET/PUT/DELETE /api/subjects/{id}`. Cor só da
  paleta (sem cor = próxima da ordem); `pendingTasks` vem de uma consulta agrupada (sem N+1).
  Apagar a matéria apaga as tarefas dela (cascade).
- `GET /api/tasks` com `subjectId`, `withoutSubject`, `type` e `status` (repetidos ou separados por
  vírgula), `q` (título/descrição, sem diferenciar maiúsculas, curingas escapados), `dueFrom`,
  `dueTo`, `page`, `size` (1–200, padrão 50). Ordem: prazo crescente, sem prazo no fim.
  `POST`, `GET/PUT/DELETE /api/tasks/{id}`, `PATCH /api/tasks/{id}/status`.

Frontend (visão Lista): grupos Atrasadas / Hoje / Esta semana (até domingo) / Depois / Sem prazo (+ "Concluídas
anteriores" se mostrar feitas), calculados no fuso local. Atalhos: `Ctrl K` (Nova tarefa, Nova
matéria, Novo semestre, navegação), `N` nova, `E` editar selecionada, `Espaço` feita, setas/`j k`
para navegar. Nunca disparam dentro de campos.

## The Stack em quadro (Fase 15)

- **Visões**: `Quadro | Lista` no topo (`ViewToggle`, `aria-pressed`). A escolha fica só no
  navegador (`localStorage` `stackstudy.stackView`, padrão Quadro). A Lista é a tela da Fase 1,
  sem mudança de comportamento.
- **Posição (V14)**: `tasks.position` (existia desde a V1, nunca usada) virou `INTEGER` nulo +
  índice `(user_id, status, position)`. Null = sem ordem manual. Ordem do quadro
  (`TaskService.BOARD_ORDER`, `GET /api/tasks?sort=BOARD`): posição ASC (nulos no fim), conclusão
  DESC (só "Feita" tem), prazo ASC, criação, id. `sort=DUE` (padrão) é a ordem antiga da Lista.
- `PATCH /api/tasks/{id}/move` com `{ status, beforeTaskId }` (null = fim da coluna). As duas
  tarefas precisam ser do usuário (404); `beforeTaskId` fora da coluna de destino = 409
  `TASK_NOT_IN_COLUMN`; igual ao id = 400. Uma transação, com `SELECT … FOR UPDATE` na linha do
  usuário (duas abas não calculam a mesma posição). `completedAt` segue a regra de sempre
  (`Task.changeStatus`).
- **Sem reescrever a coluna**: posições espaçadas de 1024 (`BoardPositions`, puro); mover pega o
  meio entre as vizinhas. Sem inteiro livre (ou vizinha ainda sem posição, ou fim da coluna com
  tarefas sem posição), `reindexColumn` renumera **só aquela coluna** numa instrução
  (`row_number()` na mesma ordem do quadro) e tenta de novo.
- Status trocado **fora do quadro** (lista, diálogo, criação): posição antiga não vale; vai para
  o topo de "Feita" (se ela já tiver ordem manual) ou fica sem posição nas outras colunas.
- Nada novo para a LGPD: a coluna está em `tasks` (exportação `SELECT *`, cascade na exclusão).

Frontend: uma consulta por coluna (`useBoardColumn`; abertas de 200 em 200 com "Ver mais", Feita
de 20 em 20, `keepPreviousData` ao trocar filtro). Mover é otimista (`useMoveTask`: tira e põe no
cache, desfaz no erro com aviso `role="alert"`; no sucesso não recarrega o quadro, só a lista e as
contagens). Arrastar é HTML5 nativo (sem dependência). Teclado: setas escolhem o cartão, Shift +
seta move (trocar de coluna põe no topo), `M` abre "Mover para" (`role="menu"`), anúncio em
`aria-live` e foco no cartão movido. Celular: colunas com `scroll-snap` na horizontal e só o menu
(sem arrastar). "+ Tarefa" em cada coluna abre a criação rápida com o status dela. No quadro, o
filtro de status escolhe as colunas (`stackStore.boardStatus`, padrão todas).

**Filtro por matéria**: a URL é a fonte da verdade na tela (`?materia=<id>` ou `none`;
`useSubjectFilterSync`), o store guarda a cópia da sessão (em memória). Clicar no cartão abre o
diálogo **e** filtra pela matéria; o chip da matéria só filtra; a barra lateral e o painel também
(`useSetSubjectFilter`, nova entrada no histórico: o "voltar" desfaz). Etiqueta "Filtrando: X ✕"
limpa. Voltar para /stack pelo menu restaura o filtro da sessão (troca a URL sem histórico);
recarregar a página é sessão nova (geral). Vale nas duas visões, junto com tipo, status e busca.

## Cadernos (Fase 17)

**Dados (V16)**: `notes` (`user_id`, `subject_id` opcional com `SET NULL`, `title` ≤ 200,
`title_key` = título sem acentos/minúsculas, `body_md`, `search` tsvector + GIN, `version` para
bloqueio otimista), `note_tags (note_id, tag)` e `note_links (from_note_id, to_title,
to_note_id)`. "Pastas" = matérias + "Sem matéria", sem aninhar. Texto **no banco**, nunca em disco.

- Limites em `stackstudy.notes.*` (título 200, corpo 200 mil, 2000 notas/usuário, 30 tags/nota,
  120 escritas/min/usuário pelo `RateLimiter`; `.zip` 5 a cada 10 min). 409 `NOTE_LIMIT_REACHED`.
- API `/api/notes`: `GET ?subjectId=&withoutSubject=&tag=&q=&page=&size=` (sem o corpo; com `q`,
  trecho + `highlights`), `POST`, `GET/PUT/DELETE /{id}` (PUT exige `version`; velha = 409
  `NOTE_VERSION_CONFLICT`, também via `@Version` numa corrida), `GET /{id}/backlinks`,
  `GET /titles?q=` (autocompletar), `GET /tags`, `GET /config` (limites e flags),
  `GET /{id}/export` (.md com front matter) e `GET /export` (.zip em fluxo, pasta por matéria,
  nomes seguros por `NoteText.safeFileName`).
- Ao salvar: `#tags` e `[[Título]]` saem do texto (`NoteText`, fora de código); links resolvem
  pela `title_key` só entre notas do usuário (repetido = a mais antiga). Criar, renomear e apagar
  chamam `NoteIndex.resolve` para o título novo e o antigo.
- **Busca**: o vetor é gravado por SQL com o texto já sem acentos (`NoteText.foldAligned`; o
  `unaccent` do Postgres não é IMMUTABLE e pediria extensão), `plainto_tsquery('portuguese')`,
  título casando primeiro (`LIKE` na `title_key`), depois `ts_rank`. Trecho e destaques calculados
  em Java (mesmo tamanho do original, sem HTML).
- Títulos e textos nunca vão para log. Exportação LGPD: `notes`, `noteTags`, `noteLinks`.
- `NOTE_ATTACHMENTS_ENABLED` (padrão false): só a interface `NoteAttachmentStorage`; ligar sem
  implementação impede o boot. `NOTES_AI_ENABLED` (padrão true desde a Fase 20): a IA da nota segue o
  `AI_ENABLED`; false desliga só ela (a tela mostra o aviso).

**Renderização (segurança)**: `noteMarkdownParse.ts` → árvore → elementos React; **nunca**
`innerHTML`. Tag HTML vira texto; link só `http(s)`/`mailto` (`safeHref` tira espaços e controles
antes de olhar o esquema), com `target="_blank" rel="noopener noreferrer nofollow"`; imagem por URL
**não é carregada** (texto alternativo + aviso). `NoteMarkdown.test.tsx` cobre `<script>`,
`javascript:` (inclusive com maiúsculas e tab), `onerror`, SVG, `data:`, `vbscript:`, `file:`.

**Tela**: três colunas (≥ 1280 px) ou abas Notas/Editor/Ligações. Autosave 1,5 s após parar de
digitar, um envio por vez, com a `version`; 409 = aviso com "Recarregar" e "Manter minha versão"
(copia o texto para a área de transferência e grava por cima). `beforeunload` com alteração
pendente; trocar de nota salva na hora. Tags vivem no texto ("+ tag" acrescenta `#tag`).
`[[` abre o autocompletar (combobox + listbox); link sem nota = tracejado, clique cria. "Exportar
PDF" = impressão com `.note-print` (cabeçalho com matéria e data, rodapé, quebras de página). O
`.zip` fica em Perfil › Privacidade e dados.

## Horários (Fase 16)

**Dados (V15)**: `class_slots` (`user_id`, `subject_id` com cascade, `weekday` 1–7 com segunda = 1,
`start_time`/`end_time` `TIME`, `room` ≤ 40 sem `< >`, `CHECK`s de ordem e janela 06:00–23:59).
Hora de parede, sem fuso: a aula vale toda semana dentro do período do semestre da matéria. No JPA
as duas horas usam `@JdbcType(LocalTimeJdbcType.class)` (setObject direto): o
`hibernate.jdbc.time_zone: UTC` converteria `LocalTime` pelo fuso da JVM (22:00 viraria 01:00).

API (tudo do usuário logado; matéria ou aula de outro usuário = 404):

- `GET /api/schedule?semesterId=` (padrão: atual) → `semester`, `days` (sempre 7), `conflicts`
  (pares que se sobrepõem, uma vez), `unscheduled` (matérias do semestre sem horário).
- `GET /api/schedule/today?tz=` (IANA, validado como no Deep Work) → `today`, `current` +
  `currentEndsAt` (instante, respeita horário de verão), `remaining`, `next` + `nextDate` +
  `nextStartsAt` (procura até 7 dias, sem passar do fim do semestre), `slotsInSemester`.
- `GET/POST/PUT /api/subjects/{id}/slots` (POST: `{ weekdays, startTime, endTime, room }` → um
  registro por dia; PUT: `{ groups: [...] }` troca todos), `PUT/DELETE
  /api/subjects/{id}/slots/{slotId}` (uma aula). Escrita devolve `{ slots, conflicts }`:
  **conflito nunca bloqueia**. Limites: 6 por matéria, 60 por usuário (409 `SLOT_LIMIT_REACHED`).
- `POST/PUT /api/subjects` aceitam `slots` (mesmos grupos), gravados **na mesma transação** da
  matéria (horário inválido desfaz a matéria). Ausente = não mexe; lista vazia = apaga.
- Regras puras em `schedule.ScheduleRules` (validação, conflitos, "hoje"); testes de fuso, virada
  de dia e horário de verão (Nova York) no unitário e no `ScheduleTodayIntegrationTest` (relógio
  controlado). Exportação LGPD: `classSlots`.

Frontend: grade seg–sáb das 07h às 22h (cresce se houver aula fora; domingo só com aula), blocos
coloridos que são botões (Enter edita), aulas sobrepostas lado a lado, coluna de hoje e linha de
"agora" no fuso do usuário (redesenha a cada minuto só com a aba visível; o "hoje" do servidor
também só repete com a aba visível). Alternativa "Lista" por dia. Painel "Adicionar aula" com dias
alternáveis (`aria-pressed`), resumo "N aulas por semana · X h" e aviso de conflito calculado no
cliente antes de salvar. "Exportar (PDF)" = `window.print()` com CSS de impressão (sem menu,
painéis nem botões). Cockpit: cartão "Aulas de hoje" (vem no `GET /api/cockpit`, campo
`schedule`, só com horários). Deep Work: aviso discreto quando a matéria do foco está em aula.
Diálogo de matéria (The Stack): seção "Dias e horários" com grupos.

## IA (Fase 18)

Pacote `ai` (+ `plan`). **Só o `AiService` chama provedor**; uma geração = `AiTask<T>` (tipo,
instruções, `AiSchema`, leitura). Hoje existe `FlashcardDraftTask` (`POST /api/ai/flashcards`,
rascunho não salvo) e, na Fase 19, `MaterialTopicsTask` e `MaterialGenerationTask` (ver "IA no material").

- **Visibilidade** (`AiAccess`, sem banco): `AI_ENABLED` e `AI_ALLOWED_EMAILS` (ou
  `AI_OPEN_TO_ALL`). Fora disso **toda** rota `/api/ai/**` = 404. O `/api/me` (e login/refresh)
  levam `aiEnabled` (`AuthService.toResponse`): o frontend só chama a IA com ele true.
- **Ordem da geração**: visível (404) → limite por minuto (429) → pausa (`AI_BUSY` 503) →
  consentimento (`AI_CONSENT_REQUIRED` 403) → material (400) → rota/provedor disponível
  (`AI_UNAVAILABLE` 503) → **reserva** → provedor fora de transação → esquema (1 nova tentativa) →
  confirma ou **devolve** (`AI_INVALID_OUTPUT` 502, `AI_BUSY`, `AI_UNAVAILABLE`). Nada cobrado em
  nenhuma falha.
- **Falha do provedor → tela** (`AiService.errorCodeOf`, `GeminiProvider.reasonOf`): "cheia"
  (`AI_BUSY`) **só** quando esperar resolve: 429, 5xx, rede, 408/tempo esgotado (e, fora do
  provedor, teto global, pausa e fila do leitor de material). Outro 4xx (chave inválida, API
  desligada, modelo inexistente, pedido inválido) = `REJECTED` e provedor sem chave = `UNAVAILABLE`,
  ambos `AI_UNAVAILABLE` ("A IA está indisponível agora"); `/api/ai/usage` dá
  `unavailableReason: UNAVAILABLE` sem chave.
- **Roteamento** (`AiRouter`, `stackstudy.ai.plans.*`): plano → provedor, modelo, `paidTier`,
  cota. Boot falha com STUDENT/PRO em `paidTier=false` e com nível declarado diferente do da
  credencial (`gemini` = gratuito; `gemini-paid`/`claude` = pago; `fake` = qualquer, recusado em
  prod pelo `AiStartupGuard`).
- **Dados (V17)**: `ai_usage` (uma linha por geração: RESERVED → SUCCEEDED/REFUNDED, tokens,
  modelo, `period_start` no fuso do usuário, `global_period` UTC, `error_code` fixo; nunca
  conteúdo), `ai_usage_monthly` (contagem por usuário e mês), `ai_global_monthly` (teto),
  `ai_consent` (aceites; revogar = `revoked_at`, histórico fica), `ai_settings` (linha única,
  `kill_switch` lido a cada chamada). Exportação LGPD: `aiConsents`, `aiUsage`, `aiUsageMonthly`.
- **Reserva atômica** (`AiUsageRepository`): `INSERT … ON CONFLICT DO UPDATE … WHERE usado +
  custo <= limite`; 0 linhas = sem espaço. Usuário e depois global na mesma transação (estourou o
  global, desfaz o do usuário); ordem de travas sempre usuário → global. Reserva RESERVED há mais de
  10 min volta na próxima reserva do mesmo usuário (sem job).
- **Mês**: dia 1º 00:00 no fuso do perfil (sem ele, `?tz=` do navegador; sem nenhum, UTC)
  (`AiPeriod`, puro). O teto global é por mês UTC.
- **Prompt** (`AiPrompts`): material entre marcadores com código aleatório por chamada; regras
  dizem que é DADO e para ignorar instruções nele. Caracteres de controle saem na ida e na volta.
- **Nova tentativa do Gemini** (dentro do `GeminiProvider`, não no `AiService`): só 429, 503, 408 e
  rede/tempo esgotado; 400, 401, 403, 404 e os demais 5xx (500, 502, 504) falham na hora. Espera `initial-delay`
  dobrando (1 s, 2 s, 4 s…, teto `max-delay`) + aleatório até `jitter`; `Retry-After` (segundos)
  vale no lugar da espera e, se não couber no `total-budget`, não repete. No máximo `max-attempts`
  chamadas, e cada uma respeita o que sobra do total (nunca o excede: se a espera o consumir, esgota) (`stackstudy.ai.gemini.retry.*`; env
  `AI_GEMINI_RETRY_{MAX_ATTEMPTS,INITIAL_DELAY,MAX_DELAY,JITTER,TOTAL_BUDGET}`; padrões 3, PT1S, PT8S,
  PT0.25S, PT40S). Esgotou = o mesmo `AiProviderException` de antes (`AI_BUSY` para 429, qualquer 5xx e rede/tempo esgotado;
  `AI_UNAVAILABLE` para os outros 4xx; a nova tentativa continua só nos casos acima) e a unidade é devolvida como sempre. Logs do provedor, sem chave,
  prompt nem material: `gemini_attempt op= model= tier=free|paid attempt=n/N httpStatus= providerError=
  reason= attemptMs= retry=yes|no_* waitMs=` (WARN a cada falha), `gemini_call ... result=EXHAUSTED`
  (ERROR, só ao esgotar) e `result=OK_AFTER_RETRY` (INFO). O `ai_call` continua com um registro por
  geração. Pior caso por geração: 2 chamadas do `AiService` (esquema inválido) × `total-budget`;
  mantenha-o abaixo dos 120 s do rewrite da Vercel.
- **Logs**: só `ai_call user= kind= plan= provider= model= tokensIn= tokensOut= durationMs=
  attempts= httpStatus= providerError= result=`. `attempts` = chamadas feitas (também na falha);
  `httpStatus` e `providerError` vêm do erro do provedor (`-` sem erro): `providerError` é o
  `error.status` do Google mais o `reason` do `ErrorInfo` (ex.: `NOT_FOUND`,
  `PERMISSION_DENIED:SERVICE_DISABLED`, `INVALID_ARGUMENT:API_KEY_INVALID`), aceito só como
  identificador em maiúsculas (`AiProviderException.safeCode`); a `message` do Google nunca é lida.
  Records de pedido/resposta/chaves têm `toString` sem conteúdo; `AiProviderException` não carrega
  texto do provedor. Teste com `OutputCaptureExtension`.
- **Consentimento**: texto em `backend/src/main/resources/ai/consent.pt-BR.md` (rascunho com
  `[TEXTO JURÍDICO PENDENTE`), versão `AI_CONSENT_VERSION`. `GET/POST/DELETE /api/ai/consent`;
  versão diferente = 409 `AI_CONSENT_OUTDATED`.
- **Admin**: `GET /api/admin/status/ai` (por dia e por tipo, 30 dias UTC; contagem de convidados,
  nunca e-mails).
- Testes: `AiIntegrationTest` (Fake + relógio controlado + `PlanService` mockado),
  `AiInviteIntegrationTest`, `AiDisabledIntegrationTest`, `AiRouterTest`, `AiUnitTest`,
  `GeminiProviderTest` (servidor HTTP local; nenhuma chamada real).

Frontend: cartão "Uso de IA" no Perfil (`#ia`, só com `aiEnabled`), "IA: 7 de 10 neste mês" na barra
lateral, consentimento num diálogo (Markdown pelo `legalMarkdown`, sem HTML) com o aviso de
terceiros, e o cartão de uso de IA no Admin: Status.

## IA no material e questionário (Fase 19)

Pacotes `material` (envio, leitura, geração) e `quiz` (banco de questões, tentativas). Rotas em
`/api/ai/material/**` e `/api/ai/quiz/**`: **toda** rota passa por `AiService.requireVisible`/
`precheck` (IA desligada para o usuário = 404). Nada daqui chama provedor direto (só `AiService`).

- **Retenção**: `MaterialProperties.AI_MATERIAL_RETENTION = "none"` (fixo). O arquivo chega como
  corpo cru (`application/octet-stream`, nome em `X-File-Name` codificado como URL), vai para um
  temporário apagado no fim da requisição (`MaterialUpload`, AutoCloseable) e o texto só vive na
  memória. Só fica o que o estudante aprovou (cartas, questões). Material nunca em log.
- **Limites por plano** (`stackstudy.ai.material.*`, `MaterialProperties.Limits`): tamanho, páginas e
  caracteres enviados à IA. Recusa pelo `Content-Length` antes de ler e, sem ele, por contador
  (lê no máximo limite + 64 KB). Páginas: PDF pelo `getNumberOfPages`, PPTX pelo índice do zip
  (antes do POI), DOCX pelo `docProps/app.xml` e pelas quebras durante a leitura.
- **Leitura** (`MaterialExtractor`): tipo pelo conteúdo (`%PDF-`, zip com `ppt/presentation.xml` ou
  `word/document.xml`; OLE2 com `EncryptionInfo` = protegido); extensão presente precisa
  concordar. Recusa senha, macro (`vbaProject.bin`/`macroEnabled`), mais de `maxZipEntries`
  entradas e mais de `maxUncompressed` descompactados de verdade (anti zip bomb, antes do POI).
  Pool próprio de `maxConcurrentExtractions` threads (fila zero: cheio = `AI_BUSY`) e prazo
  (`Deadline` por página + espera com tempo limite). PDF: PDFBox com cache em arquivo; PPTX: XSLF
  (texto, grupos, tabelas e o corpo das anotações); DOCX: StAX em fluxo no `document.xml` (página =
  quebra explícita, `pageBreakBefore` ou `lastRenderedPageBreak`, aproximada). Texto em
  `ExtractedMaterial` com marcadores `[PAGE n]`/`[SLIDE n]`; passou do limite, corta na página
  (`truncatedAfter`).
- **Duas etapas, 1 unidade (tipo `QUIZ`)**: `analyze` = checagens baratas (`AiService.precheck`:
  visível, pausa, consentimento, provedor, cota com espaço) → limite de leituras/hora → upload →
  tipo → extração → `MaterialTopicsTask` pelo `AiService.generate` (**cobra**) → ticket
  (`ai_material_tickets`: hash, páginas, 30 min, uso único). `generate` = mesmo arquivo + ticket
  (claim atômico por `UPDATE … WHERE used_at IS NULL AND expires_at > now AND file_sha256 = ?`) →
  `MaterialGenerationTask` pelo `AiService.generateFollowUp` (não reserva; qualquer falha chama
  `AiQuotaService.refundConfirmed`, SUCCEEDED → REFUNDED, uma vez só). Parâmetro inválido = 400
  antes de gastar o ticket.
- **Validação item a item** (`AiSchema.items`, lista tolerante): cada item é conferido com o esquema
  e regras extras (tópico da lista escolhida, devolvido com o nome escolhido; 4 alternativas
  distintas; `correctIndex` 0–3 = exatamente uma correta; fonte entre 1 e páginas; repetidos fora).
  Inválidos são descartados e contados (`discarded*`). `AiTask.acceptable`: menos de 30% do pedido
  por tipo = nova tentativa e, persistindo, `AI_TOO_FEW_ITEMS` (502) sem cobrar.
- **Fake**: `FakeProvider.materialReply` reconhece o esquema (tópicos fixos `TOPICS`; na geração lê a
  linha `Parameters (JSON):` das instruções e monta itens válidos).
- **Cartas**: `POST /api/ai/material/cards` e `POST /api/ai/quiz/attempts/{id}/flashcards` criam pelo
  `FlashcardService.createCard` (mesma validação; deck de outro usuário = 404); o tópico vira a tag
  (`MaterialText.tagOf`). O verso das cartas geradas leva a linha "Fonte: …" (montada no frontend).
- **Questionário** (`quiz_questions`, `quiz_options` com índice único parcial da correta,
  `quiz_attempts`, `quiz_attempt_items` com `option_order UUID[]` sorteada por `SecureRandom`,
  `topic` copiado, resposta e resultado). Correção pelo **id** da alternativa (de outra questão =
  400); resposta uma vez só (`UPDATE … WHERE chosen_option_id IS NULL`, senão 409
  `QUIZ_ALREADY_ANSWERED`); gabarito, explicação e fonte só depois de responder. `retry` = mesmas
  questões erradas (`retry_of`), sem IA. `GET /api/ai/quiz/topics` = acerto por tópico (base da
  Fase 20). "Questão com erro" = `reported_at` (admin vê só a contagem em `/api/admin/status/ai`).
  Limite: 5000 questões por usuário, 50 por tentativa. JDBC (como a cota), 3 consultas por tentativa.
- **LGPD**: exportação `aiMaterialTickets`, `quizQuestions`, `quizOptions`, `quizAttempts`,
  `quizAnswers`; exclusão por cascata.
- Testes: `MaterialExtractorTest` (limites antes de ler, tipo falso, senha, macro, zip bomb,
  página/slide), `MaterialTasksTest` (descartes, poucos itens), `MaterialIntegrationTest` (duas
  etapas = 1, ticket, devolução, plano, isolamento, logs) e `QuizIntegrationTest` (uma por vez,
  embaralhado, correção por id, refazer/cartas sem cota, IDOR, exportação). Arquivos de teste
  montados em código (`MaterialFixtures`), nada de binário no repositório.

Frontend: botão "Criar com IA" na tela de Flashcards (só com `aiEnabled`) e, para todos, "Gerar questionário" (→ `/quizzes/new`).
`/flashcards/ia`: medidor do mês, passo 1 (arrastar/escolher; tipo e tamanho conferidos antes de
enviar; aviso de direitos autorais e de terceiros), passo 2 (deck, tipos com quantidade,
dificuldade, tópicos para desmarcar, botão com o custo "usa 1 de 10"), passo 3 (abas, editar,
desmarcar, fonte, "Adicionar cartas ao deck", "Salvar questões", "Fazer questionário", aviso fixo
"A IA pode errar"). O arquivo fica só na memória da aba (reenviado na etapa B). Questionário: uma
questão por vez (`form` + `fieldset` com rádios nativos; foco no enunciado e no retorno), barra de
progresso, resultado com nota, tópicos do pior para o melhor, erros, refazer, cartas dos erros e
"Novo questionário" (volta ao envio, usa 1). Textos da IA sempre como texto simples.

## IA nos cadernos, tópicos fracos e plano de estudo (Fase 20)

Tudo atrás da camada da Fase 18 (`AiService`: visível/404, limite por minuto, pausa, consentimento,
cota). Rotas em `/api/ai/notes/**`, `/api/ai/quiz/{weak-topics,topics/retry}` e
`/api/ai/study-plans/**` (todas no `AiDisabledIntegrationTest.expectAllNotFound`).

- **Custo por geração** (`AiTask.units()`, null = custo do tipo): o mesmo tipo pode ter preços
  diferentes; `AiQuotaService.reserve(..., units, route)` e `AiService.precheck(kind, units, tz)`.
  `AiAccess.invited(email)` = está em `AI_ALLOWED_EMAILS` (libera funções pagas para teste);
  `AiService.currentReady()` devolve usuário, plano e convite.
- **Nota** (`noteai`): `POST /{noteId}/summary|flashcards|quiz` com `{ version, selectionStart?,
  selectionEnd?, count?, difficulty? }`. O texto vem do banco (nota do dono = 404 para outro),
  versão diferente = 409 `NOTE_VERSION_CONFLICT`, trecho acima do plano (`stackstudy.ai.notes.*`)
  = 413 `AI_NOTE_TOO_LONG`, tudo antes de cobrar. `NoteSections` divide por títulos `#` (fora de
  código; o começo leva o título da nota) e numera `[SECTION n]`. Resumo = `NoteSummaryTask`
  (`NOTE_SUMMARY`, pontos + seções, **nunca grava na nota**). Flashcards/questões = o mesmo
  `MaterialGenerationTask` da Fase 19 com `SourceKind.SECTION` e tipo `FLASHCARDS`/`QUIZ`; tópicos =
  títulos das seções. `quiz_questions.source_kind` aceita `SECTION` (V19). `GET /config` dá limite e
  custos. `NOTES_AI_ENABLED` agora é true por padrão (false = só a nota em 404).
- **Tópicos fracos** (`QuizService.weakTopics`, 3 consultas): por (matéria, tópico), só com
  `weak-min-answers` (8) respostas e algum erro, menor acerto primeiro (empate: mais respostas,
  nome), até 5; cartas pela tag (`MaterialText.tagOf`) e o deck com mais delas. `topics/retry` =
  tentativa com as questões salvas do tópico (erradas primeiro, até 20), sem IA e sem cota; sem
  questão = 404. `hasAnswers` decide a mensagem do vazio.
- **Plano de estudo** (`studyplan`, JDBC): `StudyPlanTask` manda só a lista numerada de tópicos
  (`[weak]` na completa) e recebe `{ order: [{ topic, weight }] }`; tópico fora da lista sai,
  esquecido entra no fim (peso 5), menos da metade reconhecida = inválido. Campo a mais (ex.: data)
  invalida o item. `StudyPlanScheduler` (puro) monta tudo: dias da semana escolhidos de hoje até a
  véspera, último dia = revisão final (com 2+ dias), estudo dividido pelo peso em passos de 5 min
  (maior resto, 1 passo mínimo), completa com 20% do dia para revisões em +1/+3/+7 (+14 fraco, peso
  × 1,5) e blocos de até 50 min com 10 de pausa a partir de `dayStart` (com "horários", depois da
  última aula + 30 min). Ensaio sem IA antes de cobrar (`STUDY_PLAN_NO_TIME` 422). Versão:
  `PlanVersion.allowedFor(plan, invited)` (SIMPLE = STUDENT/PRO, FULL = PRO, convite = as duas;
  senão 403 `AI_PLAN_REQUIRED`). Custo: simples `AI_STUDY_PLAN_SIMPLE_UNITS` (2), completo
  `STUDY_PLAN` do `AI_COST_UNITS` (3). Salvar falhou depois da IA = devolve a unidade.
  `PUT /{id}/items` troca a lista (dia entre início e prova; `id` existente mantém a tarefa).
  `POST /{id}/tasks` com `{ items: [{ itemId, title }] }` (título traduzido pela tela), até
  `AI_STUDY_PLAN_MAX_TASKS` (30) por vez, prazo = fim do dia do bloco no fuso, dia inteiro; bloco com
  tarefa é pulado; tarefas entram pelo `TaskService` (flush antes de ligar por SQL).
- **LGPD**: exportação `studyPlans`, `studyPlanItems` e `quizTopicPerformance` (calculado das
  respostas); exclusão por cascata.
- Testes: `NoteAiIntegrationTest`, `NoteSectionsTest`, `WeakTopicsIntegrationTest`,
  `StudyPlanIntegrationTest`, `StudyPlanSchedulerTest`, `AiInviteIntegrationTest` (convite libera as
  duas versões no FREE).

Frontend: painel "IA nesta nota" (`NoteAiPanel`, portal na coluna da direita): escopo (nota ou
trecho selecionado, com o limite), três ações com o custo, consentimento no lugar das ações; o
resumo é uma proposta com fonte e "A IA pode errar", e só muda a nota com "Inserir na nota" (depois
do trecho ou no fim), "Substituir" (confirmação; desligado se a nota mudou desde o pedido) ou some
com "Descartar". Flashcards/questões da nota abrem `/flashcards/ia` com `state.fromNote` (revisão,
deck, salvar e questionário da Fase 19). Cockpit: `WeakTopicsCard` ao lado do Radar de risco
("Estudar este tópico" = deck com `?q=<tag>`, "Refazer questões deste tópico"). Flashcards ›
"Plano de estudo" (`/flashcards/plan`): formulário (matéria, prova, horas, dias, tópicos sugeridos
com "fraco" ou digitados, versão com custo e bloqueio, extras só marcados) e prévia por dia editável
com "Criar tarefas" em dois cliques e limite por vez.

## Questionários (Fase 27)

Área própria no menu (entre Flashcards e Cadernos, ícone `checklist`), `/quizzes`. Reaproveita o banco de
questões da Fase 19 (`quiz_questions`, `quiz_options`, `quiz_attempts`, `quiz_attempt_items`): as tentativas já
guardavam resposta e acerto por questão, com dono. Mapa antes/depois em `docs/questionarios-mapa.md`.

- **Dados (V24)**: `quizzes (user_id, subject_id SET NULL, title nulo = "sem título", origin AI|MANUAL)`;
  `quiz_questions.quiz_id` (NOT NULL, cascade) e `position`; `quiz_attempts.quiz_id` e `elapsed_seconds`;
  `quiz_attempt_items.flagged`. Fonte da questão passou a ser opcional (manual não tem). **Backfill**: cada
  gravação antiga (mesmo usuário e mesmo `created_at`) virou um questionário de origem IA; tentativa antiga liga ao
  questionário da primeira questão. Ids antigos não mudam. O backfill usa uma tabela comum descartável (`quiz_backfill`, apagada no fim), não `TEMP ... ON COMMIT DROP`, para rodar também no `scripts/db-restore-drill.sh` (psql em autocommit); `QuizBackfillMigrationTest` sobe o banco na V23, grava dados legados e confere o upgrade. Tema vazio (`''`) = sem tema: as consultas de
  tópico (acerto por tópico, tópicos fracos, tópicos da matéria) ignoram.
- **API nova** `/api/quizzes` (só login; **não** passa por `AiService.requireVisible`, então o manual funciona com a IA
  desligada): `GET ?subjectId=` (cartões com última tentativa e `inProgressAttemptId`), `GET /stats?tz=` (respondidas
  no mês, acerto médio nulo sem respostas, questões a revisar = última resposta errada), `POST` (manual: título,
  matéria opcional, 1–50 questões com 4 alternativas distintas, tema e explicação opcionais; sem IA e sem cota),
  `GET /{id}`, `GET|POST /{id}/attempts`, `POST /review-errors`, `GET /attempts/{id}`, `POST
  /attempts/{id}/answers` (aceita `elapsedSeconds`; tentativa terminada = 409), `POST /finish` (deixa em branco; o
  gabarito aparece em todas ao terminar), `PUT /flag`, `POST /retry` e `POST /flashcards` (os dois de antes, sem IA
  nem cota). Outro usuário = 404. **Escritas novas** (criar, começar, revisar erros, finalizar, marcar) têm limite por
  usuário (`RateLimiter`, `stackstudy.ai.quiz.writes-per-minute`, env `QUIZ_WRITES_PER_MINUTE`, padrão 60; 429) e o
  manual recusa `<` e `>` em título, enunciado, alternativas, explicação e tema (400, como Roadmaps e Salas). A lógica é a de `QuizService` (métodos `...For(userId, ...)`); `/api/ai/quiz/**`
  continua igual (404 com IA desligada) e `POST /api/ai/quiz/questions` agora também cria o questionário (título =
  `title` ou o nome do material) e devolve `quizId`.
- **Telas**: lista (números do mês; acerto médio escondido se não calculável; filtro por matéria; "Revisar erros (N)"),
  criar (IA: escolhe matéria, 5/10/20 e dificuldade, mostra custo e o que resta e segue para `/flashcards/ia` com
  `state.quizPreset`; à mão: formulário com reordenar/remover), responder (modo estudo: `radiogroup`, Confirmar trava e
  explica, Pular, Marcar para revisar, painel numerado, teclado A–D/1–4, Enter, setas, Esc; tentativa salva no
  servidor e retomada por `?attempt=`, ou pela em andamento), resultado (nota, comparação com a anterior, tempo,
  tema só se houver, ACERTOU/ERROU/EM BRANCO, refazer, refazer só os erros, flashcards dos erros).
- **Endereços antigos**: `/flashcards/quiz` → `/quizzes`; `/flashcards/quiz/:attemptId` → resultado ou responder
  (`LegacyQuizAttemptRedirect`). O cartão "Tópicos fracos" do Cockpit abre `/quizzes/:id/play?attempt=`.
- **Fora**: modo prova (tempo limite, resultado só no fim), editar/apagar questionário e questão.
- Testes: `QuizzesIntegrationTest` (fluxo, IDOR, exportação, origem IA, HTML recusado, limite de escrita), `QuizzesAiDisabledIntegrationTest` (manual funciona com IA desligada, `/api/ai/quiz/**` 404), `QuizBackfillMigrationTest`, `quizzesLogic.test.ts`, `QuizzesPage`,
  `QuizPlayPage`, `QuizResultPage`, `QuizNewPage` e `QuizzesFlow` (Vitest), `e2e/questionarios.spec.ts`.

## Timer de foco persistente (Fase 30)

Mapa em `docs/timer-mapa.md`. **Nenhum estado novo nem migration**: o timer deriva do que o Deep Work já tem (sessão do servidor + `deepWorkStore.breakState`/`completedFocus`) e das durações de `GET /api/deepwork/settings` (25/5/15, longa a cada 4).

- `features/deepwork/timerView.ts` (puro, testado): fase (`focus|paused|shortBreak|longBreak`), segundos, progresso, ciclo, `endsAt`, `overdue`; `chipLabel` (rótulo sem segundos). `useTimerClock`: 1 s só com a aba visível; oculta, um único `setTimeout` até o fim da fase.
- `DeepWorkChip` (no `Topbar`, à esquerda da busca): só com sessão ou pausa; bolinha (sem pulso com `prefers-reduced-motion`), fase e tempo; no celular só bolinha e tempo. Painel (`role="dialog"`; Esc fecha e devolve o foco; no celular, de baixo): matéria, tempo, barra, "Ciclo N de 4", Pausar/Retomar, Pular fase, Abrir Deep Work, Encerrar sessão. Só a MUDANÇA de fase é anunciada (`role="status"`).
- Encerrar usa o `complete` existente e mostra o resumo; falha mantém a sessão ativa (o tempo não se perde), mostra "Tentar de novo", e a conclusão automática tenta de novo a cada 15 s.
- `DeepWorkEngine` (AppShell): conclui o Pomodoro vencido (também ao reabrir), encerra a pausa, título da aba "FOCO 18:41 · StackStudy", sincroniza abas. Fim de fase = `usePhaseAnnouncer`: `claimPhaseEnd` (chave em `localStorage`, uma aba só) → `publishLocalNotice`, toast, som e aviso do navegador (`useAlert`: configurações do Deep Work ou Perfil › Avisos).
- Abas: `tabSync` reidrata o `deepWorkStore` e refaz a consulta da sessão ativa por `storage` (`broadcastSessionChange` em toda ação de sessão).
- Testes: `timerView.test.ts`, `DeepWorkChip.test.tsx`, `DeepWorkPage.test.tsx`.

## Sino de avisos (Fase 29)

Mapa antes/depois em `docs/notificacoes-mapa.md`. Pacote `notification` (JDBC), tudo do dono, sem job e sem websocket.

- **Dados (V25)**: `notifications` (tipo, `title_key`/`body_key` + `params` JSONB — nunca o texto pronto —, `link` interno, `read_at`, `deleted_at`, `dedupe_key`, único por usuário) e `notification_preferences` (4 booleanos, padrão ligados; sem linha = tudo ligado). Exportação `notifications` e `notificationPreferences`; cascata na exclusão da conta.
- **API** `/api/notifications`: `GET ?unread=&page=&size=` (aplica a retenção), `GET /unread-count`, `POST /{id}/read` (204), `POST /read-all`, `POST /clear`, `POST /undo-clear`, `POST /sync?tz=`, `POST /ready`, `GET|PUT /preferences`. Outro usuário = 404. Escritas (inclui `/sync` e `/ready`) com limite por usuário (120/min, 429).
- **Retenção sem job**: ao listar **e ao contar** (`unread-count`), apaga os avisos do próprio usuário com mais de 30 dias (a contagem nunca inclui vencidos). `POST /sync` também passa pelo limite de escrita (120/min por usuário). "Limpar todas" só marca `deleted_at` (a linha fica até a retenção, senão o aviso de prazo voltaria na próxima abertura); "Desfazer" restaura as limpas há ≤ 30 s.
- **Quem gera**: `GOAL_REACHED` em `SessionService` (concluir ou registrar sessão manual: soma da semana seg–dom no fuso do perfil ≥ meta; dedupe `goal:<segunda>`). `DUE_SOON` preguiçoso em `POST /sync` (tarefa não feita com prazo em < 24 h; dedupe `due:<tarefa>:<dia local>`, até 20 por chamada), chamado pelo frontend ao abrir o app e ao voltar à aba (máx. 1 vez a cada 10 min). `CARDS_READY`/`QUIZ_READY`: a geração por IA é **síncrona** e os rascunhos vivem na tela `/flashcards/ia`; o item só existe ao salvar (`/ai/material/cards`, `/ai/quiz/questions`). Se a pessoa já saiu da tela (ou a aba está oculta) quando o salvar termina, o frontend (`notifyReadyIfAway`, `onSuccess` do hook) chama `POST /ready` com tipo, id do item e quantidade; o servidor confere o dono (deck/questionário de outro usuário = 404), monta o link (`/flashcards/decks/:id`, `/quizzes/:id`) e respeita a preferência. Quem espera na tela não recebe aviso. O cliente só pode pedir esses dois tipos.
- **Preferências**: aplicadas na hora de gerar. "Avisos do navegador" (Notification API) fica só no navegador (`localStorage` `stackstudy.browserNotices`, desligado); a permissão só é pedida ao ligar em Perfil › Avisos (`#avisos`).
- **Atualização**: contagem ao carregar, ao voltar o foco (`staleTime` 0), após salvar item de IA e a cada 5 min **só com a aba visível** (`usePageVisible`; com a aba oculta nenhuma consulta). A lista só é lida com o painel aberto.
- **Fase 30 (feito, ver "Timer de foco")**: `publishLocalNotice('FOCUS' | 'SHORT_BREAK' | 'LONG_BREAK')` em `features/notifications/localNotices.ts` guarda o aviso só em memória (Zustand); o sino mostra e agrupa fases seguidas ("N mudanças de fase no Deep Work") e o contador soma 1 se houver fase não lida. O timer só precisa chamar essa função a cada mudança de fase.
- **Tela**: sino ao lado da busca (`aria-label` "Notificações, N não lidas", 99+), painel como diálogo não modal (Esc fecha e devolve o foco, setas percorrem os avisos, filtros Todas/Não lidas, marcar tudo, limpar/desfazer, rodapé "Os avisos ficam por 30 dias" e link para as preferências); no celular ocupa a largura da tela com rolagem interna. Toast discreto em região `aria-live="polite"` quando chega aviso novo com a pessoa no app.
- Testes: `NotificationIntegrationTest` (dedupe, dono, preferências, prazo preguiçoso, meta uma vez por semana, limpar/desfazer, retenção, IDOR, exportação), `noticeLogic.test.ts`, `NotificationBell.test.tsx`, `NotificationsHost.test.tsx`, `NotificationPreferences.test.tsx`, `e2e/notificacoes.spec.ts`.

## Deep Work (Fase 2)

API (`/api/deepwork`, tudo do usuário logado; de outro usuário = 404):

- `GET /sessions/active` (204 se não houver), `POST /sessions` (`SESSION_ALREADY_ACTIVE` 409),
  `POST /sessions/{id}/pause|resume` (idempotentes), `/complete` (`note` = commit message,
  `focusRating` 1–5), `/cancel` (descarta). Encerrada: `SESSION_NOT_ACTIVE` 409.
- `POST /sessions/manual`, `PUT /sessions/{id}` (só encerrada), `DELETE /sessions/{id}`,
  `GET /sessions` (histórico paginado). `GET/PUT /settings` (25/5/15, longa a cada 4, meta 10 h).
- `GET /heatmap?from=&to=&tz=` (padrão: últimos 12 meses; máx. 400 dias) e `GET /stats?tz=`.
  `tz` é nome IANA (offset solto é recusado); o frontend manda o fuso do navegador.

Tempo efetivo = (fim ou agora) − início − pausas (`paused_seconds` + pausa em aberto). Pomodoro
nunca passa do planejado; qualquer sessão no máximo 12 h. O frontend calcula o timer pelos
timestamps (+ diferença de relógio via `serverTime`); o `setInterval` só redesenha. Atalhos: Espaço
inicia/pausa na tela; Ctrl K "Iniciar foco em <matéria>".

## Grade Predictor (Fase 3)

API (tudo do usuário logado; matéria/falta de outro usuário = 404):

- `GET /api/grades/overview[?semesterId=]`: matérias do semestre (padrão: atual) com regra
  efetiva, avaliações, resultado e faltas, mais o CR por semestre e acumulado. 5 consultas fixas.
- `GET/PUT /api/grades/settings`: preferências (padrão das matérias + escala/peso do CR).
- `GET /api/subjects/{id}/grades`, `PUT /api/subjects/{id}/grading` (regra própria; campo null
  herda), `PUT /api/subjects/{id}/assessments` (substitui a lista: com `id` atualiza, sem cria,
  ausentes apaga; máx. 30).
- `GET/POST /api/subjects/{id}/absences`, `PUT/DELETE /api/absences/{id}`. Uma falta por matéria e
  dia (`ABSENCE_ALREADY_REGISTERED` 409); `count` = aulas perdidas (1–24).

Toda a conta fica em `grade.GradeCalculator` (puro, BigDecimal). O frontend tem o espelho em
`features/grades/calculator.ts` só para o simulador "e se" (nada é salvo). Os casos de
`backend/src/test/resources/grade-calculator-cases.json` rodam **nos dois lados** (JUnit e
Vitest): mudou a regra, mude o JSON e as duas implementações.

Regras de cálculo (conferir com a faculdade de cada um):

- Média ponderada = Σ(peso × nota) ÷ Σ(peso); pesos relativos (não precisam somar 100).
  Aritmética = todos os pesos 1. Padrões: ponderada, escala 0–10, mínima 6,0, faltas 25%.
- Média arredondada **uma vez**, 2 casas, meio para cima; a aprovação compara a média arredondada.
- Nota necessária = menor nota (2 casas, arredondada para cima) **igual em todas as avaliações sem
  nota** que leva a média a ≥ mínima. Acima da escala = não dá para passar direto.
- Exame final (opcional): tem direito quem fica abaixo da mínima e ≥ "média mínima do exame".
  Resultado = (p × média + (100 − p) × exame) ÷ 100, com p = peso da média (padrão 50, < 100);
  passa com resultado ≥ "mínima após o exame" (padrão 5,0). Com avaliações abertas, a nota de
  exame mostrada é a do melhor caso (nota máxima no que falta).
- Faltas: base = total de aulas da regra ou, sem ele, a carga horária. Limite =
  piso(base × limite% ÷ 100). Aviso a partir de 75% do limite (e no limite); erro acima dele.
  Faltas não alteram a situação das notas (o cartão mostra os dois).
- CR = Σ(nota final convertida × peso) ÷ Σ(peso), peso = créditos (ou carga horária). Conversão
  linear (nota × máx. do CR ÷ máx. da matéria), escala 0–10 ou 0–4.0. Entram matérias não
  trancadas com nota (parcial conta e é marcada como "parcial"); sem créditos/horas ficam de fora.
  O acumulado pondera todas as matérias juntas (não é a média dos semestres). Nota acima da
  escala (soma com bônus sem teto) entra como o máximo.

### Regra SUM (soma de pontos)

Regras de nota = enum `grade.GradingRule` (`WEIGHTED`, `ARITHMETIC`, `SUM`), gravado em
`subjects.grade_method` / `grade_settings.grade_method` (a coluna é da V4; a V6 só ampliou o
`CHECK`). Padrão das preferências continua `WEIGHTED` / 6,0 (nada existente muda); escolher SUM
nas preferências sugere mínima 7. O diálogo de matéria (The Stack) também escolhe a regra
(`gradingRule` em `POST/PUT /api/subjects`, null = herda).

- Avaliação na soma: `maxPoints` (vale quantos pontos, > 0, ≤ escala, obrigatório) e `score` de 0
  até `maxPoints`. Sem peso (o peso antigo fica guardado; trocar de regra não apaga nada).
- Total = Σ notas lançadas (exato). Aprova com total ≥ mínima comparando o valor **exato**
  (6,99 reprova com 7). `roundBeforeCompare` (padrão false) + `roundingScale` (0–2, padrão 1):
  arredonda o total meio para cima antes de comparar (6,95 → 7,0 aprova). Exibição: 2 casas.
- Faltam = limiar − total, para cima (2 casas). Pode ganhar = Σ `maxPoints` das sem nota.
  Já passou (`SECURED`) com pendentes; possível (`NOT_STARTED`/`ON_TRACK`/`AT_RISK`, em risco
  quando precisa de > mínima ÷ escala do que falta); impossível quando faltam > pode ganhar.
  Necessário por avaliação = faltam × vale ÷ pode ganhar (para cima), em `sum.requiredPerItem`.
- Σ `maxPoints` (sem bônus) ≠ escala: só aviso (`scaleMismatch`), nunca bloqueia.
- Bônus (`assessments.bonus`): soma ao total, fora do previsto. Teto opcional por matéria
  (`subjects.points_cap`, ≥ mínima). Padrão: sem bônus e sem teto.
- Exame: mesma regra das médias, com o total no lugar da média. Enquanto houver avaliação sem
  nota, `finalGrade` é null (pontos parciais não entram no CR).
- Nota acima de `maxPoints` gravada antes (matéria que era média) vira "sem vale quantos pontos"
  (`missingMaxPoints`), em vez de quebrar.

**Adicionar uma regra nova (um lugar só para a conta):** valor em `GradingRule`; ramo em
`GradeCalculator.evaluate` e no espelho `calculator.ts`; casos no JSON compartilhado; migration
ampliando os dois `CHECK`; textos `grades.method.*`, `grades.methodHint.*` e, se precisar, ramo em
`summary.ts` (`gradeHeadline`). Telas (cartão, Stack, simulador, Cockpit/radar futuros) **só leem**
o resultado e usam `gradeHeadline` para a mensagem; nenhuma refaz a conta.

### Tela do Grade Predictor (Fase 14)

- `GradeFocusCard`: abas de matéria (`tablist`, roving tabindex; setas, Home e End trocam e
  selecionam), seletor de regra (3 botões; **salva na hora** com `ruleInputWithMethod`: só o método
  muda, os valores próprios ficam), destaque compacto (número principal `.figure`, no máximo 44 px,
  mensagem de `gradeHeadline`, barra e situação), linhas de avaliação com "precisa X" no campo
  "e se", exame hipotético, cenários e os estados vazios (sem avaliações → convite; tudo lançado →
  "resultado final"). Região `Simulador`; dentro dela, `Sem simulação`/`Simulado`.
- Cenários (`scenariosOf`, em `simulation.ts`): 0%, 60% e 100% do máximo em cada avaliação sem nota,
  para baixo em centésimos, pela calculadora. Sem pendente, nenhum.
- Faixas dos cartões pequenos (`statusBucket`): Possível (NOT_STARTED, ON_TRACK), Em risco (AT_RISK,
  EXAM, IMPOSSIBLE), Aprovado (SECURED, PASSED), Reprovado (FAILED), Sem avaliações.
- Medidas: `--text-figure`/`--text-figure-sm` (`clamp`), `.grid-fit` (`auto-fill` +
  `minmax(min(100%, --fit-min), 1fr)`), `.grade-row`. Sem largura fixa que estoure a tela.

### Matérias na barra lateral (Fase 14)

`SidebarSubjects`: grade de 2 colunas (faixa da cor à esquerda, nome em até 2 linhas, nota/pontos
ou "—" por `sidebarValue`; nome completo em `title` e `aria-label`), altura máxima com rolagem
interna. Mais de 8: as 8 mais recentes primeiro (a API devolve em ordem de criação) e "Ver todas
(N)" → `/stack`. Clicar = filtro da matéria na The Stack (como antes). Dados: o mesmo
`GET /api/grades/overview` (5 consultas fixas, cache compartilhado com a Stack e o Grade Predictor),
na barra lateral com `staleTime` de 5 min e sem refazer ao focar a aba; salvar nota, regra ou falta
invalida na hora. No tablet (768–1023 px, `useMediaQuery`) a barra vira um menu recolhido: ícones,
matérias como uma coluna de pontos com tooltip e o avatar; o menu completo abre pelo botão do topo.

## Flashcards (Fase 4)

API (`/api/flashcards`, tudo do usuário logado; de outro usuário = 404):

- `GET /decks?tz=` (contagens total/novas/vencidas e quantas entram hoje), `POST /decks`,
  `PUT/DELETE /decks/{id}` (apaga as cartas), `GET /decks/{id}/export` (`{ fileName, content }`),
  `POST /decks/{id}/import` (`{ csv }` → `{ imported, errors: [{ line, code }] }`).
- `GET /cards?deckId=&q=&page=&size=` (busca em frente, verso e tags), `POST /cards`,
  `GET/PUT/DELETE /cards/{id}` (`deckId` diferente move a carta, com o progresso).
- `GET /queue?deckId=&tz=`, `POST /cards/{id}/review` (`{ rating, tz }` → `{ reviewId, card }`),
  `DELETE /reviews/{id}` (desfaz; só a última da carta, senão `REVIEW_NOT_LATEST` 409).
- `GET /stats?deckId=&tz=`, `GET/PUT /settings` (padrão 20 novas e 100 revisões por dia).

Regras (`flashcard.Sm2`, puro e testado):

- Botões → qualidade: Errei 2, Difícil 3, Bom 4, Fácil 5 (`q < 3` = falha).
- Acerto: 1 dia, 6 dias, depois intervalo × EF (o EF **de antes** da resposta), meio para cima.
  Falha: repetições 0, intervalo 1, lapso se já tinha sido aprendida. EF muda em toda resposta
  (EF + 0,1 − (5 − q)(0,08 + (5 − q)·0,02)), mínimo 1,3. "Errei" volta amanhã (sem repetir na
  mesma sessão).
- Próxima revisão = **data local** de hoje (fuso do navegador) + intervalo (`cards.due_on`).
  Nova = nunca revisada (`due_on` nulo). Madura = intervalo ≥ 21 dias.
- Fila: vencidas (mais antigas primeiro) e depois novas (ordem de criação), cortadas pelos
  limites menos o que já foi respondido hoje (dia local). Limite próprio do deck nunca passa do
  global. Até 2.000 candidatas por tipo (`DailyLimits` puro).
- CSV (`CardCsv`, RFC 4180): `frente,verso[,tags]`, cabeçalho opcional, até 1 MB e 2.000 linhas;
  linha inválida vira erro com código (o frontend traduz) e não derruba as outras.

## Cockpit (Fase 6)

`GET /api/cockpit?tz=` (fuso IANA; o frontend manda `useTimeZone()`), numa transação só leitura:

- Foco de hoje e da semana, meta do dia (semanal ÷ 7, para cima no minuto) e da semana,
  sequência atual e recorde, mini heatmap de 12 semanas (seg–dom). Só sessões encerradas.
- Prazos em aberto: atrasadas + próximos 7 dias (até 10 de cada; totais à parte) e próxima prova
  (`EXAM` em aberto, em qualquer data).
- Cartas de hoje: soma dos decks, cortada pelo limite global (`FlashcardService.todayCounts`).
- Em risco: passar direto já não dá (`IMPOSSIBLE`, `FAILED`, `EXAM`) ou faltas `WARNING`/`OVER`;
  trancadas ficam de fora. A matéria vem inteira e a mensagem sai de `gradeHeadline`.
- Primeiros passos: semestre, matéria, tarefa, sessão de foco (e deck), numa consulta `EXISTS`.

**18 consultas fixas** (a 17ª é o roadmap principal, Fase 9; a 18ª, as aulas de hoje, Fase 16), qualquer volume de dados (lista no javadoc de `CockpitService`);
`CockpitIntegrationTest` mede com as estatísticas do Hibernate e falha se o número mudar ou
crescer com os dados. Índices já existentes: tasks (user_id, status, due_date), study_sessions
(user_id, started_at), cards (user_id, due_on).

Frontend: próximo passo (sessão ativa > criar semestre/matéria > atrasada > prova em até 3 dias >
cartas > prazo em 24 h > meta de foco > tudo em dia). Sem semestre ou matéria, só o checklist
(nada de cartões zerados). Carregando: esqueleto com o desenho da tela, mais o aviso global
"Acordando o servidor…". Ctrl K: ações, foco, conta (preferências, dispositivos, exportar, sair)
e navegação para todas as telas, inclusive Perfil (com `#seção`).

## Auth (como funciona)

- `POST /api/auth/register|login` → `{ accessToken, tokenType, expiresIn, user }` + cookie
  `ss_refresh` (HttpOnly, Path=/api/auth; dev: SameSite=Strict e sem Secure; prod: SameSite=Lax e
  Secure, ambos por env).
- Access token JWT HMAC-SHA (HS256–HS512, o jjwt escolhe pelo tamanho do `JWT_SECRET`), 15 min, só em memória no frontend (Zustand), nunca em localStorage.
- Refresh token: 32 bytes aleatórios, guardado como SHA-256 no banco, **rotação** a cada
  `POST /api/auth/refresh`. Reuso de um token já rotacionado (numa sessão ainda ativa) encerra
  todas as sessões do usuário. Token de sessão já encerrada só dá 401 (não é reuso).
- **Sessões (V7)**: cada login cria uma `auth_sessions` (User-Agent cortado em 255, sem IP); os
  refresh tokens giram dentro dela (`refresh_tokens.session_id`). O access token leva o claim
  `sid`; o `JwtAuthenticationFilter` aceita só se a sessão não foi encerrada
  (`SessionStatusChecker` → `ActiveSessionCache`, 30 s em memória e evict ao encerrar). Token sem
  `sid` (antes da V7) é recusado e o frontend renova pelo refresh. Sessões encerradas/vencidas há
  30 dias são apagadas no login (sem job de fundo).
- `POST /api/auth/logout` revoga, encerra a sessão e limpa o cookie. `GET /api/me` devolve o perfil.

## Perfil e conta (Fase 5)

API (`/api/me`, sempre o usuário do token; sessão de outro usuário = 404):

- `PUT /profile` (nome de exibição, curso, instituição, período, bio ≤ 280, `avatarColor` da paleta
  das matérias; vazio = sem valor). Avatar = iniciais + cor (sem upload).
- `GET/PATCH /preferences`: idioma e fuso (no usuário; `timeZone: ""` = navegador) e os padrões das
  outras fases **gravados nos settings delas** (`grade_settings`, `deep_work_settings`,
  `flashcard_settings`), numa transação. Campo ausente = mantém. Não há cópia: as telas das fases
  continuam lendo os próprios settings.
- `PUT /email` e `PUT /password` exigem `currentPassword` (`INVALID_CURRENT_PASSWORD` **400**, não
  401, que o frontend usa para renovar a sessão). Senha nova encerra as outras sessões, gira o
  refresh desta e devolve tokens + cookie novos.
- `GET /sessions`, `DELETE /sessions/{id}`, `DELETE /sessions/others`, `DELETE /sessions` (todas,
  inclusive esta; limpa o cookie).
- `GET /export`: JSON com todas as tabelas do usuário (`DataExportService.QUERIES`), sem hash de
  senha nem de token. Tabela nova com `user_id` precisa entrar lá (o teste confere).
- `DELETE /` com `{ email, currentPassword }`: apaga o usuário; o banco apaga o resto em cascata.

Frontend: idioma da conta aplicado ao entrar (`syncUserLanguage`) e trocado também pela barra
lateral (grava na conta). Fuso por `useTimeZone()` nas consultas de heatmap, estatísticas e fila.
- Frontend: `apiRequest` intercepta 401, faz **um** refresh compartilhado (dedupe) e repete a
  requisição; se o refresh falhar, limpa a sessão e `RequireAuth` manda para `/login`.
  No carregamento, `useSessionBootstrap` tenta restaurar a sessão pelo cookie. Refresh recusado
  com a pessoa logada = `clear('expired')` e o login mostra "Sua sessão expirou"; sem rede ou 429
  no refresh, a sessão **não** cai. Destino pós-login passa por `safeRedirect` (só caminho interno).

## Cadastro em 3 passos (Fase 11)

`POST /api/auth/register` recebe tudo de uma vez (Conta, Perfil, Rotina + aceites) e
`RegistrationService` grava **numa transação**: usuário (nome, apelido, área em lista fechada,
curso, período, instituição, ritmo, lembretes, `rooms_visible`), aceite (`terms_version`,
`privacy_version`, `consent_at`, `age_confirmed`, `age_confirmed_min`), preferências do Deep
Work (ritmo 25/5, 50/10 ou tempo corrido → foco/pausa; meta 1–60 h) e o roadmap sugerido
(`RoadmapService.followForUser`; slug desconhecido é ignorado). Falha no meio = nada gravado
(teste com spy). Resposta: 201 + sessão (login automático); com verificação de e-mail, 202.

- **Senha**: `PasswordPolicy` (10–72, lista curta de senhas óbvias, poucos caracteres distintos,
  igual ao e-mail) vale no cadastro e na troca de senha. Frontend tem o espelho em
  `signupLogic.ts` e o indicador de força (4 níveis).
- **Aceite**: `acceptTerms` e `confirmAge` ("Tenho 18 anos ou mais") obrigatórios
  (`@AssertTrue`). Versões em `stackstudy.signup.*` (`TERMS_VERSION`, `PRIVACY_VERSION`, padrão
  `1.0`, iguais às dos `.md`); `MIN_AGE` padrão 18, gravado em `age_confirmed_min`. Área
  `HIGH_SCHOOL` não é oferecida nem aceita no cadastro (fica no enum/CHECK só para contas antigas).
  Contas anteriores à V13 ficam sem aceite gravado.
- **Enumeração**: verificação desligada = 409 `EMAIL_ALREADY_REGISTERED` com mensagem neutra, BCrypt
  sempre, limite por IP (`RateLimitFilter`) e por e-mail (mesma regra `register`). Verificação
  ligada = 202 idêntico para e-mail novo e existente (o dono recebe um aviso).
- `role` e campos desconhecidos são ignorados (Fase 8 continua: só ADMIN_EMAILS).
- **Flags (todas false)**: `EMAIL_VERIFICATION_ENABLED` (`email_verification_tokens`, SHA-256,
  uso único, 24 h; `EmailSender` com `LogEmailSender`; login de conta pendente = 403
  `EMAIL_NOT_VERIFIED` só depois da senha certa; prod recusa subir só com o log),
  `AUTH_GOOGLE_ENABLED` (refeito na Fase 21: ver "Login e cadastro com Google"),
  `PROFILE_PHOTO_ENABLED` (`ProfilePhotoProcessor`: tipo pelo conteúdo, regrava PNG ≤ 256 px
  sem metadados; WebP reconhecido mas recusado sem decodificador; exige `ProfilePhotoStorage`).
- Rotas públicas novas: `POST /api/auth/verify-email`, `GET /api/auth/config`,
  `GET /api/roadmaps/suggest` (rate limit por IP, `RoadmapMatcher`: palavras do curso pesam 2,
  área 1; sem pontos = 204), `GET /api/auth/google/{start,callback}`.
- **Salas**: `users.rooms_visible` (padrão false no cadastro; contas antigas true) vira
  `hide_from_ranking` ao entrar numa sala. O apelido do cadastro preenche o apelido da sala.

**Frontend** (`features/auth/signup/`): `SignupPage` (rascunho só em memória, nunca senha no
navegador; barra de etapas que só avança com os passos anteriores válidos; foco no título do passo
e no primeiro erro; erros só depois de tocar, ligados por `aria-describedby`), `SignupSteps`,
`SignupFields` (chips como radiogroup, switches, caixas de aceite), `SignupBrand` (painel e prévia
do perfil ao vivo; vira cabeçalho curto no celular). Links legais abrem em nova aba (sair apagaria
o rascunho). `/register` redireciona para `/signup`; `/verify-email` confirma o link.

## Planos e assinatura (Fase 22)

Pacote `billing` (+ `plan`). `PlanService.planOf` lê `subscriptions` (sem `BILLING_ENABLED` = sempre
FREE); IA (cota, provedor), material (tamanho, páginas), cadernos e plano de estudo perguntam a ele.
O front nunca decide o plano. Stripe sem SDK (`StripeClient`: formulário por HTTPS, `Stripe-Version`
fixa, Idempotency-Key, `StripeException` sem corpo).

- **Catálogo** (`stackstudy.billing.plans.*`, PROVISÓRIO): preço mensal/anual em centavos, espaço,
  histórico (0 = completo), nível do plano de estudo (`NONE|SIMPLE|FULL`, substitui a regra fixa da
  Fase 20; convidados da IA continuam com as duas), rótulo do modelo e acesso antecipado. Gerações e
  limites de arquivo vêm de `stackstudy.ai.plans.*`/`ai.material.*` (uma fonte só). `GET
  /api/billing/plans` é público.
- **Dados (V21)**: `subscriptions` (uma linha por usuário: cliente, assinatura, plano, periodicidade,
  status do Stripe, fim do período, cancelamento agendado, `grace_until`, troca pendente e
  `stripe_schedule_id` só para mostrar, `last_event_at`) e `billing_events (event_id PK, type,
  user_id SET NULL, processed_at)`.
- **Regras** (`BillingRules`, puro): active/trialing = plano; past_due/unpaid = plano até
  `grace_until` (`BILLING_GRACE_PERIOD`, padrão 7 dias, fixado no primeiro aviso); resto = FREE.
  Estados da tela: FREE, ACTIVE, CANCELING, PAST_DUE, GRACE_OVER. Upgrade imediato só para plano
  maior na mesma periodicidade (`always_invoice`); o resto vai para a renovação (Subscription
  Schedule). Cancelar = `cancel_at_period_end` (desfaz agendamento); retomar desfaz.
- **Rotas** (`/api/billing`, logado): `GET /subscription` (plano efetivo, estado, preço, datas,
  uso de IA e espaço, `readOnly` agora e `onFree` = o que ficaria só leitura), `POST /checkout
  {plan, interval}` (cria cliente na primeira vez; já assinante = 409), `/change`, `/cancel`,
  `/resume`, `/portal`. Público: `POST /webhook` (404 sem chaves; assinatura inválida = 400).
- **Webhook**: verifica (`StripeSignature`, HMAC + 5 min), ignora `event.id` já visto, relê a
  assinatura no Stripe (fora de transação; falha = 503 e o Stripe reenvia) e grava numa transação
  com o evento. Assinatura antiga não sobrescreve outra ativa; preço desconhecido = FREE com aviso.
  A ação do usuário só pede ao Stripe; quem muda o plano é o webhook.
- **Somente leitura** (`Entitlements`): espaço = bytes de título + corpo das notas (anexos entram
  quando existirem); acima do limite, criar/salvar nota = 409 `PLAN_LIMIT_READ_ONLY` (apagar e
  exportar continuam). Plano de estudo de versão acima do nível: editar e criar tarefas = 409.
  Só com a cobrança ligada.
- **Exclusão de conta**: `cancelForAccountDeletion` cancela no Stripe antes do DELETE; falhou = 503 e
  a conta fica. Exportação: `subscription`, `billingEvents`. Admin: `GET
  /api/admin/status/billing` (contagens por plano e status).
- Testes: `BillingIntegrationTest` (Stripe FALSO `FakeStripe`: servidor HTTP local; assina webhooks
  como o Stripe), `BillingUnitTest`, `BillingDisabledIntegrationTest`.

Frontend: `/planos` pública (cartões, Mensal|Anual, perguntas; escolher leva ao cadastro), `/plano`
no app (seu plano e uso, cartões, resumo com aceite obrigatório e "Continuar para o pagamento" pelo
`goTo`), `/plano/assinatura` (estados, uso, trocar com aviso "vale já/na renovação", cancelar com o
que fica só leitura e o texto de reembolso, retomar, portal; "processando" com polling de 3 s até o
webhook mudar a assinatura, também na volta do checkout). Cartão "Plano X" na barra lateral e
"Assinaturas" no Admin: Status.

## Login e cadastro com Google (Fase 21)

Pacotes `auth.google` (fluxo e regras) e `auth.identity` (`AuthIdentity`, formas de entrar no
Perfil). Desligado por padrão; ligado **e** com `GOOGLE_CLIENT_ID`/`_SECRET`/`_REDIRECT_URI`
(aceita os nomes antigos `AUTH_GOOGLE_*`) = `GoogleAuthService.enabled()`. Ligado sem elas: sobe,
`warn` no boot com os nomes que faltam, rotas 404, botão escondido. URLs do Google
(`auth-url`, `token-url`, `jwks-url`) são propriedades só para os testes apontarem ao `FakeGoogle`.

- **Dados (V20)**: `auth_identities (user_id, provider, subject, email do vínculo, created_at)`,
  únicos `(provider, subject)` e `(user_id, provider)`; `users.google_sub` migrou para lá e saiu;
  `users.password_hash` ficou nulo (conta só com Google; `User.hasPassword()`, `UserResponse.hasPassword`).
- **Fluxo** (`/api/auth/google`, públicas): `GET /start[?link=]` (state, nonce, verificador PKCE num
  JWT assinado com o `JWT_SECRET`, cookie `ss_google_flow`, Lax, 10 min) → Google → `GET /callback`
  (state, troca do código com o verificador, `GoogleIdTokenVerifier`: assinatura pelo JWKS em cache
  de 1 h, `iss`, `aud`, `exp`, `nonce`; `email_verified` obrigatório). Destinos: `/?login=google`,
  `/login?google=confirm|exists|unverified|cancelled|error`, `/signup/google`,
  `/profile?google=linked|conflict|error#conta`.
- **Regras** (`resolve`): `sub` vinculado entra; e-mail de conta **com senha** = pedido pendente
  `LINK` (cookie `ss_google_pending`, JWT de 10 min) e `POST /pending/confirm-link {password}` pelo
  `AuthService.checkPassword` (mesmo bloqueio por e-mail e custo de BCrypt do login); conta **sem**
  senha com outro `sub` = `exists`; e-mail novo = pedido `SIGNUP` e `POST /pending/complete-signup
  {name, acceptTerms, confirmAge, locale}` (`@AssertTrue` nos dois; grava aceite e
  `age_confirmed_min` como a Fase 11, e-mail verificado, fora do ranking das salas, sem senha).
  `GET /pending` mostra propósito, e-mail e nome; `POST /pending/cancel`. Tipos de JWT interno
  (`typ`) nunca se misturam.
- **Perfil** (`/api/me/identities`): `GET` (hasPassword, googleAvailable, identidades sem o `sub`),
  `POST /google/link` (convite de 2 min para `start?link=`; o vínculo vale para quem está logado,
  mesmo com outro e-mail no Google; `sub` de outra conta = `conflict`), `DELETE /{id}` (de outro
  usuário = 404; único método = 409 `LAST_SIGN_IN_METHOD`). `POST /api/me/password/initial`
  (só sem senha; 409 `PASSWORD_ALREADY_SET`). Ações que pedem a senha atual numa conta sem senha =
  409 `PASSWORD_NOT_SET`.
- **Segurança**: rate limit `google` por IP e rota (20/10 min) no `RateLimitFilter`; log só
  `google_auth action= user= result=` (nunca token, código, sub ou e-mail; teste confere). Nenhum
  token do Google guardado. Exportação `authIdentities`; perfil exporta `has_password`.
- Testes: `GoogleAuthIntegrationTest` (fluxo inteiro pelo `FakeGoogle`: servidor HTTP local com
  token, que confere o PKCE, e JWKS), `SignupUnitTest` (verificador e "ligado sem credenciais").

Frontend: `GoogleButton` (diretrizes de marca, tema escuro, tokens `--google-*`, "Abrindo o
Google…" com `aria-busy`; sai pelo `lib/navigation.goTo`) no login e no passo Conta do cadastro, só
com `googleEnabled` do `/api/auth/config`. Login: avisos pela `?google=` e `GoogleConfirmLink`
(senha da conta) no lugar do formulário. `/signup/google` (`GoogleSignupPage`): nome, aceite e
18+ antes de criar. Perfil › Conta: `SignInMethods` (vincular, desvincular em dois cliques,
bloqueado se for o único método, "Definir uma senha"); sem senha, "Alterar senha" some.

## Documentos legais (Termos de Uso e Política de Privacidade)

- Texto em `frontend/src/content/legal/termos.pt-BR.md` e `privacidade.pt-BR.md`, **exatamente**
  como aprovado (o `.prettierignore` deixa os dois de fora). Só pt-BR; em inglês a página avisa.
- `LegalPage` desenha com `legalMarkdown.ts` (título `#`, seções `##` com âncora, parágrafo, lista
  `-`, tabela, `**negrito**`): elementos React, nunca `innerHTML` (tag no texto vira texto).
  Índice "Nesta página" com âncoras, botão Imprimir e CSS de impressão (`@media print`).
- Rotas públicas `/termos` e `/privacidade`; `/terms` e `/privacy` redirecionam (com a âncora).
  `LegalLinks` (Termos, Privacidade, Contato `mailto:` com `CONTACT_EMAIL`) fica no login,
  cadastro, páginas públicas, barra lateral e Perfil › Privacidade e dados.
- Campos entre colchetes (`[NOME COMPLETO]`, `[CPF/CNPJ]`, `[CIDADE/UF]`) são do dono do projeto.
  `LegalPage.test.tsx` falha com `APP_ENV=production` enquanto houver colchetes.

**Publicar uma nova versão**: (1) edite o `.md`, a linha `**Versão X · Última atualização: …**` e o
"Registro de mudanças" (primeira seção); (2) troque `version` em `documents.ts`; (3) troque o padrão
de `TERMS_VERSION`/`PRIVACY_VERSION` no `application.yml`, no `.env.example`, no
`docker-compose.yml` e a variável no Render (um teste confere o yml com o `documents.ts`); (4) rode
`APP_ENV=production npm run build`. Versões são datas AAAA-MM-DD.

**Novo aceite (Fase 23)**: `UserResponse.legalUpdateRequired` = a versão aceita (em `users`) difere
da vigente (inclusive contas sem aceite). O `RequireAuth` mostra `LegalUpdatePage` no lugar do app:
o que mudou, links para o "Registro de mudanças" (nova aba), aceite + 18+, "Baixar meus dados" e
"Sair". `POST /api/me/legal/accept {termsVersion, privacyVersion, acceptTerms, confirmAge}` (versão
diferente da vigente = 409 `LEGAL_VERSION_OUTDATED`); `GET /api/me/legal` (vigentes, aceitas,
histórico). Histórico em `legal_acceptances` (V22, origem SIGNUP/GOOGLE_SIGNUP/REACCEPT; os aceites
antigos foram copiados), na exportação como `legalAcceptances`.
**Trava de produção**: `legalBuildGuard` (plugin do Vite) falha o build com `APP_ENV=production`
se houver qualquer `[...]` nos dois `.md` (`[NOME COMPLETO]`, `[CPF/CNPJ]`, `[CIDADE/UF]`,
`[PLACEHOLDER: ...]`). **Recursos novos**: `LegalVersionGuard` impede o boot com IA, cobrança ou
Google ligados e versões anteriores a `2026-11-30`. Pontos para o advogado: `docs/revisao-juridica.md`.

## Responsividade (Fase 26)

Medida antes/depois em `docs/qa-responsividade.md` (`frontend/scripts/qa-responsive.mjs`, Playwright
só como devDependency, com `isMobile`/`hasTouch` abaixo de 1024 px e a CSP do `vercel.json`).
Regras para telas novas:

- **Rolagem horizontal só por dentro** de um contêiner (`overflow-x-auto min-w-0 max-w-full`, e
  `relative` se tiver texto `sr-only` dentro); grades com trilha `minmax(0,1fr)`, nunca `auto`.
  `.sr-only` tem `left: 0` (absoluto sem ancestral posicionado alargava o documento).
- **Diálogos**: use o `footer` do `<Dialog>` para as ações; o painel tem altura máxima em `dvh`, o
  corpo rola e o rodapé fica fixo.
- **Menus soltos** (popover) em portal com `position: fixed` e `placeMenu` (`lib/popover.ts`): abre
  para cima sem espaço embaixo. Tab fecha e devolve o foco ao botão.
- **Campos** com `--text-input` (16 px; o iOS dá zoom abaixo disso). **Links soltos** com
  `.link-target` (44x44 sem mudar o texto); links no meio de frase ficam como estão (exceção da WCAG).
- **Barra lateral**: a coluna inteira rola; a seção de matérias não encolhe (`min-h-[9rem]`). A gaveta
  do celular foca ao abrir, prende o Tab e devolve o foco no Esc.
- **Fontes nunca embutidas** (`assetsInlineLimit` com `FONT_FILE` no `vite.config.ts`): a CSP é
  `font-src 'self'`.

## Tour guiado (Fase 28)

- **Estado (V23)**: `users.onboarding_tour_status` (PENDING | COMPLETED | SKIPPED); contas anteriores
  à migration = COMPLETED, novas = PENDING. Vem no perfil (`UserResponse.onboardingTourStatus`);
  `GET/PUT /api/me/onboarding-tour` (só COMPLETED ou SKIPPED; **COMPLETED nunca volta atrás**).
  Exportado no "profile"; sai com a conta.
- **Quando abre** (`TourGate`): PENDING ou "Refazer tour" (Perfil › Ajuda), só em `/`, dentro do
  `AppShell` (logo depois do aceite dos Termos). Não navega entre telas nem clica em nada.
- **Passos** (`tourSteps.ts`): Cockpit (menu + 4 blocos) e, para cada item do menu, "O que é" e "Na
  tela". Destaque por `data-tour="..."` (`nav-<slug>`, `cockpit-{today,deadlines,start,week}`);
  elemento ausente = passo pulado. Itens de IA só com `user.aiEnabled`. Textos em `tour.*`.
- **Conta nova**: enquanto o tour está aberto o Cockpit mostra também os blocos vazios.
- **Tela nova no menu**: acrescentar a seção em `SECTIONS` e os textos nos dois idiomas.
- Celular (< 768 px): painel no pé da tela; passo de menu abre a gaveta.

## Salas de estudo (Fase 10)

Estudar junto, vendo quem está ativo, **sem chat livre** (nem imagem, vídeo ou nome: só o apelido da
sala). Pacote `room`.

**Dados (V12)**: `study_rooms` (código de convite de 12 caracteres Crockford, 60 bits de
`SecureRandom`; PRIVATE por padrão; capacidade 2–50; meta semanal; modo padrão; ciclo Pomodoro
compartilhado com `cycle_started_at`), `study_room_members` (papel, apelido, `show_subject`,
`hide_from_ranking`, `muted`, `banned`), `room_reports` (motivo em lista fechada, foto do nome
da sala/apelido), `user_blocks`. **A sessão da sala é uma linha de `study_sessions`** (`source =
'ROOM'`, `room_id`, `counted_seconds`, `cycles_completed`, `last_heartbeat_at`, `ended_by`
USER|AUTO_PAUSE|TIMEOUT; `subject_id` opcional só nela): soma nas horas do Deep Work sem contar
duas vezes e o índice único parcial garante uma sessão ativa por pessoa. FREE (tempo corrido) é
gravado como `FLOW`.

**Tempo (servidor é a fonte da verdade, `LiveSession`, puro e testado)**: o cliente manda
start/heartbeat/pause/resume/stop/confirm, nunca duração. Cada heartbeat credita o intervalo desde o
anterior se ≤ 2 min (senão nada: ausente); relógio que volta não credita. Pausa e AUTO_PAUSE não
contam. Tempo corrido: "Ainda está estudando?" a cada 60 min; o tempo depois do pedido fica
pendente e só entra se confirmar em 5 min; sem resposta, AUTO_PAUSE e o pendente some. Pomodoro:
só conta tempo nas fases de foco do ciclo da sala (`RoomPomodoro.phaseAt`, pelo relógio, igual
para todos); foco que termina com a pessoa presente = ciclo concluído. Sem limite de duração (12 h
ou mais).

**Memória x banco**: `RoomPresence` (sessões e reações) e `RoomDirectory` (sala + membros +
bloqueios, invalidado em toda escrita) ficam em memória; heartbeat e presença não tocam no banco
(teste com spy no DataSource). Grava: começar, a cada 30 min, pausar/retomar/parar, TIMEOUT, e
`@PreDestroy`. Reinício: a sessão se reconstrói no próximo heartbeat a partir do salvo. Sem job:
TIMEOUT (15 min sem heartbeat) acontece ao ler a presença ou quando a pessoa volta
(`RoomSessionBridge.closeIfStale`, chamado pelo Deep Work).

**Deep Work**: `GET /sessions/active` mostra a sessão de sala (`roomId`, segundos da memória);
pause/resume/complete/cancel/delete nela = 409 `SESSION_IN_ROOM`. Com Deep Work ativo a sala não
começa (`SESSION_ALREADY_ACTIVE`); outra aba/sala = 409 `ROOM_SESSION_ACTIVE` ou `takeover`.

API (`/api/rooms`; **todo endpoint de sala confere pertencimento**: fora = 404; só o dono edita):

- `POST /`, `GET /mine`, `GET /public?q=` (só nome, contagens e meta), `GET /{id}?tz=`,
  `POST /join` (código, rate limit 10/10 min por usuário; inválido = 404 `INVALID_INVITE_CODE`),
  `POST /{id}/join` (pública), `POST /{id}/leave` (`deleteHistory`), `DELETE /{id}/history`,
  `PATCH /{id}`, `DELETE /{id}`, `POST /{id}/invite-code`, `DELETE|PATCH /{id}/members/{userId}`
  (remover = banned; silenciar), `PATCH /{id}/me`.
- `POST /{id}/session/start|heartbeat|pause|resume|stop|confirm-presence`, `GET /{id}/presence`,
  `GET /{id}/ranking?period=today|week&mode=&tz=` (FREE por tempo, POMODORO por ciclos; opt-out),
  `POST /{id}/reactions` (BORA/FOCO/BOA/FORCA; 1 a cada 10 s por par, 30/h), `POST /{id}/report`
  (5/dia). `GET /api/users/blocks`, `POST|DELETE /api/users/{id}/block` (esconde presença e
  reações nos dois sentidos). Admin: `GET /api/admin/status/reports` (só leitura, sem e-mail).
- Limites: 5 salas por dono, 10 por pessoa, 5 criações/h, capacidade da sala.

**Frontend**: `RoomEngine` no AppShell (heartbeat a cada 30 s, inclusive com a aba oculta; imediato
ao voltar; modal "Ainda está estudando?" com contagem regressiva e Enter). Cronômetro =
`countedSeconds` + tempo desde `serverTime` (com a diferença de relógio, teto de 2 min), nunca
ticks. Presença em polling de 30 s e ranking de 2 min **só com a aba visível**
(`usePageVisible`), com atualização imediata ao voltar.

## Roadmaps (Fase 9)

**Conteúdo estático** (V10 cria, V11 semeia 3 roadmaps **de exemplo**, `sample = true`: Ciência da
Computação, Direito e Medicina; 4 etapas e 15 nós cada, a última etapa PREMIUM). Mudou conteúdo =
migration nova. `RoadmapCatalog` lê tudo uma vez por instância (4 consultas) e serve da memória;
só roadmaps `active`. Recursos são links externos: `CHECK` no banco aceita só `http(s)://` sem
espaço, aspas ou `< >`.

- `roadmap_nodes`: `MAIN` (centro da trilha, sem pai nem lado) ou `SUB` (com `parent_id` e
  `side` LEFT/RIGHT), `optional` (fora do percentual), `estimated_hours`.
- Ordem da trilha: etapa → tópico → subtópicos dele (`StageContent.allNodes`).

**Acesso (regra única em `RoadmapAccessService`)**: `ROADMAPS_PREMIUM_ENABLED=false` (padrão)
abre tudo. Ligada: etapa (ou roadmap) PREMIUM só abre com `PremiumEntitlements.hasPremium`; hoje
só existe `NoPremiumEntitlements` (sempre false). **Ponto de extensão**: um bean novo com
`@Primary` lendo a assinatura. Bloqueada: `locked: true`, sem descrição nem materiais, e escrita
(progresso, sessão de foco ligada) responde 403 `ROADMAP_STAGE_LOCKED`. Nada de pagamento.

API (`/api/roadmaps`, tudo do usuário logado; sem rota pública):

- `GET /?area=&q=` (busca sem acento; `areas` para o filtro; `percent` de quem segue),
  `GET /{slug}` (etapas, nós, recursos, `locked`, progresso, `following`, `summary`).
- `POST|DELETE /{slug}/follow` (`{ primary }`; o primeiro seguido vira principal; parar de seguir
  o principal promove o mais antigo; o progresso fica guardado).
- `PUT /{slug}/nodes/{nodeId}/progress` (`status`, `manualHours` 0–500 com 2 casas; nó de outro
  roadmap = 404). Escrever segue o roadmap automaticamente.
- `PUT /{slug}/goal` (1–80 h/semana), `POST /suggestions` (texto puro, `< >` recusados,
  5/dia por usuário via `RateLimiter`, guardada para o admin; sem e-mail).

**Tópico atual** (`user_roadmaps.current_node_id`): ao seguir, o primeiro pendente aberto; DOING
num nó o torna atual; concluir o atual avança para o próximo não opcional, não concluído e aberto
(voltando ao início); sem nenhum, null. Na leitura, se o guardado já não vale, calcula o próximo.

**Resumo** (`RoadmapProgressCalculator`, puro, UTC): tópicos = não opcionais; % = concluídos ÷
tópicos (1 casa, para baixo; 0 tópicos = 0); horas feitas = todas (manual + Deep Work); restantes =
Σ max(0, estimado − gasto) dos não concluídos; estimativa = hoje + teto(restantes × 7 ÷ meta) dias
(sem meta ou concluído: nenhuma).

**Deep Work**: `study_sessions.roadmap_node_id` (opcional, em `POST /sessions` e manual).
`user_node_progress.focus_seconds` é **recalculado** da soma das sessões encerradas do tópico ao
concluir, criar manual, editar (o campo ausente mantém a ligação) e apagar; `hours_spent` é
coluna gerada (manual + foco). Foco num tópico a fazer o põe em andamento.

**Frontend**: mapa (CSS puro, linha pontilhada, subtópicos laterais que descem no mobile,
opcionais tracejados, estados com ícone + texto, roving tabindex com setas/Home/End) e lista
expansível; painel do nó (Dialog). "Tópico atual": criar tarefa (`stackStore` com `title`), iniciar
foco (`deepWorkStore.topic`, enviado no próximo start) e criar flashcard (`flashcardStore` com
`tags`). Cockpit mostra o cartão só para quem segue.

## Painel do admin (Fase 8)

**Papel**: `users.role` (USER/ADMIN, V9). Mapeado no JPA com `insertable = false, updatable =
false`: nenhuma rota ou DTO consegue gravar (campos desconhecidos no JSON são ignorados; teste em
`AdminIntegrationTest.noRouteCanChangeTheRole`). Só o `AdminBootstrap` grava, por SQL, na
inicialização: promove as contas **já existentes** de `ADMIN_EMAILS` e rebaixa quem saiu da lista.
Nunca no cadastro.

**Porta**: `/api/admin/**` pede token (401) e o `AdminAccessInterceptor` lê o papel **do banco** a
cada requisição (403 se não for ADMIN; rebaixar vale na hora). Toda tentativa (permitida ou não)
grava `admin_access_log` (quem, quando, rota-modelo). Rate limit próprio: 60/min por IP.

**Métricas** (sem dado pessoal novo, sem job de fundo):
- `users.last_seen_at` e `user_activity_daily (user_id, day UTC)`: `ActivityTracker`, chamado
  depois de requisição autenticada com sucesso; no máximo 1 escrita por usuário por minuto (trava
  em memória + condição no UPDATE).
- `error_events (rota-modelo, status, hora, contagem)`: `ErrorEventFilter` (antes da segurança,
  vê 401/403/429) + `ErrorEventRecorder` (agrega em memória, grava no máximo 1 vez por minuto, no
  desligamento e antes do painel ler). Só o padrão da rota; nunca caminho real, corpo ou parâmetro.
- `app_starts`: uma linha por boot ("starts nas últimas 24 h").
- Limpeza (`MaintenanceService`): junto de uma escrita, no máximo 1 vez por dia (trava na linha
  `maintenance_runs`). Retenção: erros e starts 7 dias, acessos ao painel 90, atividade 400.
- Funil e uso por função vêm das tabelas que já existiam (matérias, sessões, cartas, notas).

**API** (`/api/admin/status`, só leitura, números fixos de consultas):
- `GET /overview?range=24h|7d|30d`: total, novos (período e anterior), online (5 min), DAU (vs
  ontem), WAU (vs semana anterior), retenção D7 (coortes de 30 dias que já completaram 7; voltou
  em algum dos 7 dias seguintes), série diária (7 dias; 30 no 30d), funil dos cadastros de 30 dias,
  uso por módulo entre os ativos da semana, horas de foco por ativo no período.
- `GET /health`: ping e latência do banco, tamanho (`pg_database_size`), versão do Postgres,
  uptime e heap da JVM, versão e data do build (`build-info`), commit (`RENDER_GIT_COMMIT`),
  starts em 24 h e links `ADMIN_LINK_*` (só `https`). Nada que o app não meça.
- `GET /signups`: últimos 20, só e-mail mascarado (`EmailMask`: 2 letras + `***@` + domínio),
  curso e data. `GET /errors`: últimas 24 h por rota e status.

**Adicionar métrica nova**: use tabela que já existe ou agregada (nada por requisição sem
throttle), mantenha só números no DTO e confira o teste de vazamento
(`signupsAreMaskedAndNoResponseLeaksPersonalData`). Tabela nova com `user_id` entra também na
exportação LGPD (o teste de cobertura falha sem isso).

## Segurança e robustez (Fase 7)

- **Rotas públicas**: só `POST /api/auth/{register,login,refresh,logout}` (mais as do cadastro e do
  Google, Fases 11 e 21, todas 404 com as flags desligadas) e
  `GET /actuator/health/{liveness,readiness}`. Swagger só quando ligado (dev). O agregado
  `/actuator/health` pede login. `PublicEndpointsIntegrationTest` varre **todas** as rotas do
  `RequestMappingHandlerMapping` sem token e falha se alguma não der 401: rota pública nova
  precisa entrar na lista de lá e no `SecurityConfig`.
- **Rate limit** em memória (`RateLimiter`, janela fixa por chave, máx. 50 mil chaves): login 10/min,
  cadastro 5/10 min e refresh 30/min por IP (`RateLimitFilter`); 10 senhas erradas por e-mail em
  15 min bloqueiam o e-mail (até com a senha certa); 5 "senha atual" erradas por usuário em `/api/me`.
  Responde 429 `RATE_LIMITED` + `Retry-After`. Ajuste em `stackstudy.security.rate-limit.*`; no
  perfil `test` os limites são altos (o `RateLimitIntegrationTest` baixa só para ele).
- Login de e-mail inexistente roda BCrypt com um hash falso: mesma resposta e mesmo tempo.
- **Cabeçalhos**: API com CSP `default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy:
  no-referrer`, `Permissions-Policy`, COOP, mais os padrões do Spring (nosniff, DENY, no-store,
  HSTS em HTTPS). Frontend: CSP, HSTS e afins no `vercel.json` (`connect-src` libera
  `*.onrender.com` só por causa do `VITE_WAKE_URL`).
- **Boot recusa** CORS com `*`, SameSite fora de Strict/Lax/None (None sem Secure) e, em `prod`,
  cookie sem Secure ou rate limit desligado (`ProdSecurityGuard`).
- **Dependências**: CI roda `npm audit --omit=dev --audit-level=high`; Dependabot semanal (npm,
  maven, docker) e mensal (actions).
- **A11y**: "Pular para o conteúdo" (primeiro Tab, foca o `<main>`), `prefers-reduced-motion`
  global no CSS, contraste dos tokens testado (≥ 4,5:1; foco ≥ 3:1).
- **Erros**: `errorElement` na raiz (`RouteErrorPage`, distingue arquivo de tela que sumiu depois de
  um deploy), 404 dentro do app, aviso de offline (`OfflineNotice`) além do "Acordando o servidor…".
- **Desempenho**: ver `docs/performance.md` (EXPLAIN em `QueryPlanIntegrationTest`, bundle).
- **Backup**: `scripts/db-restore-drill.sh` ensaia backup + restauração local com os mesmos comandos
  do workflow; rode depois de cada migration nova.

## Variáveis de ambiente

Ver `.env.example`. Principais: `JWT_SECRET` (obrigatório, ≥ 32 chars), `DB_URL`, `DB_USERNAME`,
`DB_PASSWORD`, `JWT_ACCESS_TTL` (PT15M), `JWT_REFRESH_TTL` (P14D), `CORS_ALLOWED_ORIGINS`,
`REFRESH_COOKIE_SECURE`, `REFRESH_COOKIE_SAME_SITE`, `RATE_LIMIT_ENABLED`, `ADMIN_EMAILS`,
`ADMIN_LINK_*`, `ROADMAPS_PREMIUM_ENABLED` (padrão false), `TERMS_VERSION`, `PRIVACY_VERSION`,
`MIN_AGE`, `APP_URL`, `EMAIL_VERIFICATION_ENABLED`, `PROFILE_PHOTO_ENABLED`, `AUTH_GOOGLE_*` (todas
false por padrão), `VITE_API_PROXY_TARGET`,
`VITE_API_URL`
(padrão `/api`), `VITE_WAKE_URL`.
IA (Fases 18–20): `AI_ENABLED`, `AI_ALLOWED_EMAILS`, `AI_OPEN_TO_ALL`, `AI_KILL_SWITCH`, `AI_COST_UNITS`,
`AI_MATERIAL_*`, `AI_NOTES_{FREE,STUDENT,PRO}_MAX_CHARS`, `AI_WEAK_TOPICS_MIN_ANSWERS`,
`AI_STUDY_PLAN_SIMPLE_UNITS`, `AI_STUDY_PLAN_MAX_TASKS`, `NOTES_AI_ENABLED` (padrão true).
Cobrança (Fase 22): `BILLING_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_{STUDENT,PRO}_{MONTHLY,YEARLY}`, `BILLING_GRACE_PERIOD`.
Google (Fase 21): `AUTH_GOOGLE_ENABLED`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`.
Perfis Spring: `dev` (padrão, logs DEBUG), `prod` (ver abaixo), `test`.

Produção (`application-prod.yml`, lista completa com descrição em `DEPLOY.md`): `DATABASE_URL`
(pooled), `DATABASE_DIRECT_URL` (direta, Flyway), `DATABASE_USERNAME`/`DATABASE_PASSWORD`
(opcionais), `JWT_SECRET`, `ALLOWED_ORIGINS`, `SWAGGER_ENABLED`, `DB_POOL_MAX`, `JVM_MAX_HEAP`,
`JAVA_OPTS`, `JAVA_TOOL_OPTIONS`, `PORT` (injetada pelo Render).

## Deploy (Neon + Render + Vercel)

Passo a passo em `DEPLOY.md`. Resumo da arquitetura:

- **Neon** (Postgres free): URL *pooled* para a aplicação, URL *direta* para o Flyway e o backup.
  `PostgresUrl` + `DatabaseUrlEnvironmentPostProcessor` (só no perfil `prod`) aceitam a URL do
  Neon como ela vem (`postgresql://user:senha@host/db`) e convertem para JDBC.
- **Render** (Docker, free, 512 MB, ~0,1 CPU): `backend/Dockerfile`, estágio final `prod` =
  `eclipse-temurin:21-jre-alpine`, usuário não-root, jar extraído + **CDS** (`app.jsa`, gerado por
  uma execução de treino no build). JVM: `-Xmx${JVM_MAX_HEAP:-300m}`, SerialGC, C1 só.
  Hikari máx. 5, Tomcat máx. 20 threads, health sem detalhes, Swagger desligado.
- **Health**: `/actuator/health/liveness` (só `livenessState`, **não toca no banco**) é o que se
  pinga: `healthCheckPath` do Render, monitor externo (UptimeRobot/cron-job.org, 5–10 min) e
  `VITE_WAKE_URL`. `/actuator/health/readiness` (com `db`) é público, mas só para diagnóstico.
  O agregado `/actuator/health` e os componentes (`/actuator/health/db`) pedem login (Fase 7).
- **Vercel**: `frontend/vercel.json` faz rewrite de `/api/(.*)` para o Render (mesma origem, cookie
  sem CORS) e fallback de SPA. O build falha se o host ainda for o placeholder.
- **Cold start no frontend**: aviso "Acordando o servidor…" após 3 s (`ServerWakeNotice`),
  retry com backoff 1 s/2 s/4 s **só em GET** (rede, 502, 503, 504) e wake-up ping
  (`VITE_WAKE_URL`, direto no Render) antes do refresh inicial da sessão.
- **Backup**: `.github/workflows/db-backup.yml` (semanal + manual), `pg_dump -Fc` criptografado
  com GPG, como artifact. Repositório precisa ser privado.
- Teste local da imagem de produção: `docker compose --profile prod up --build backend-prod`
  (porta 8081, 512 MB). Para simular a CPU do Render: `docker run --cpus 0.1 --memory 512m ...`.

## Decisões

1. **Semestre mínimo na Fase 0**: `POST/GET /api/semesters` e `GET /api/semesters/{id}` existem só
   para provar (e testar) o isolamento entre usuários. Update, arquivar e delete ficam para a Fase 1.
2. **404 para recurso de outro usuário** (em vez de 403), para não revelar se o ID existe.
3. **Ownership por join**: seguindo o modelo aprovado, só `semesters` e `study_sessions` têm
   `user_id`; matérias, tarefas, decks e afins resolvem o dono via `subject → semester → user`.
4. **CSRF desabilitado**: a API é stateless (Bearer). O único cookie é o refresh, HttpOnly,
   SameSite=Strict e restrito a `/api/auth`.
5. **E-mail normalizado** (trim + minúsculas) antes de salvar e de buscar.
6. **Senha**: 10–72 caracteres (72 é o limite do BCrypt) e fora da lista de senhas óbvias
   (`PasswordPolicy`, Fase 11; antes eram 8). Senhas antigas continuam entrando.
7. `study_sessions` tem índice único parcial: **no máximo uma sessão ativa por usuário**
   (`ended_at IS NULL`). Também há `CHECK`s de domínio (enums, faixas, cor `#rrggbb`).
8. `tasks.due_date` é `TIMESTAMPTZ` (permite horário de entrega); `cards.tags` é `TEXT[]`;
   `subjects.grading_rule` (JSONB) e `min_attendance_pct` saíram na V4 sem nunca terem sido
   usados (ver Decisão 41).
9. **Fonte self-hosted** (`@fontsource-variable`) em vez de Google Fonts: sem dependência externa.
10. **Tailwind 3** com tokens via `color-mix(... <alpha-value>)` para manter modificadores de opacidade.
11. `/_design` é pública (não mostra dados), para conferência visual sem login.
12. **Testcontainers 1.21.4** (override no pom): versões anteriores falham com Docker Engine 29+
    (versão mínima de API).
13. Gráficos do app são SVG/CSS próprios (`<Heatmap>`, barras). O Recharts saiu na Fase 7 (sem
    uso) e voltou na Fase 8 só para o painel do admin (ver Decisão 75).
14. Idioma da interface: preferência salva em `localStorage` (`stackstudy.lang`), padrão pt-BR; o
    `locale` do usuário é enviado no cadastro.
15. Corrida entre abas: duas abas fazendo refresh ao mesmo tempo podem disparar a detecção de reuso
    e deslogar ambas. É aceitável por ora; se incomodar, sincronizar o refresh com BroadcastChannel.
16. **Deploy em Neon + Render + Vercel** (todos free). O Postgres do Render não é usado (o free
    expira em 30 dias).
17. **Mesma origem via rewrite da Vercel**: o navegador só fala com `<app>.vercel.app/api`, então o
    cookie de refresh funciona sem CORS. Em prod o cookie é `SameSite=Lax` + `Secure`.
18. **CORS vazio = nenhuma configuração registrada** (não "rejeitar tudo"): com o rewrite, o
    backend pode ver um `Origin` diferente do próprio host; registrar CORS vazio daria 403.
19. **Flyway com conexão própria** (`DATABASE_DIRECT_URL`); a aplicação usa a URL pooled, com
    `prepareThreshold=0` (seguro atrás do PgBouncer).
20. **URL do Neon aceita como vem** (`postgresql://user:senha@host/db`): o mesmo valor serve no
    Render e no backup (`pg_dump` só entende esse formato).
21. **`JWT_SECRET` < 32 bytes impede o boot** (validação em `SecurityProperties`, todos os perfis).
22. **Retry só em GET** (rede, 502/503/504; backoff 1/2/4 s). POST nunca repete, e o refresh menos
    ainda: um refresh repetido depois de um timeout dispararia a detecção de reuso e deslogaria.
    Por isso, com `VITE_WAKE_URL`, o refresh inicial **espera o wake-up ping** (até 150 s).
23. **CDS na imagem de produção**: com ~0,1 CPU o boot medido caiu de ~106 s para ~92 s e a
    memória de ~231 MB para ~182 MB. O resto do cold start é limite de CPU do plano free.
24. `README.md` estava em UTF-16 (herdado do primeiro commit); foi convertido para UTF-8.
25. **Pings frequentes usam só o liveness.** Um health com banco a cada poucos minutos impede o
    Neon de dormir (scale to zero) e gasta CU-horas 24 h por dia (~180 CU-h/mês a 0,25 CU),
    acima da cota free. Coberto por `HealthProbesIntegrationTest` (spy no `DataSource`).
26. **CI do backend usa o Maven do runner** (`mvn verify`), não o `./mvnw`: o wrapper
    `only-script` baixa a distribuição do Maven sem retry, e uma falha de rede pontual derrubou o
    job. O `setup-java` faz cache do `~/.m2` e o `MVN_FLAGS` liga retry nos downloads. O wrapper
    (Maven 3.9.11, LF, testado limpo) continua para uso local.
27. **Posicionamento neutro**: o produto é para estudantes de qualquer curso, não só Engenharia/STEM.
    Textos (tagline, `index.html`, README, Swagger) não citam área; dados de exemplo misturam
    matérias de áreas diferentes. Um campo "curso" no perfil, quando existir (Fase de Perfil), será
    texto livre, sem lista fixa de cursos.
28. **Tarefa com matéria opcional → `tasks.user_id`** (V2). Exceção à Decisão 3: sem matéria não há
    join até o dono. A V2 preenche `user_id` das tarefas existentes pelo join antes do `NOT NULL`.
29. **Prazo = instante + `due_all_day`.** Sem hora, o frontend manda o fim do dia local
    (23:59:59) e marca dia inteiro: a tarefa só atrasa quando o dia acaba. Agrupamento por dia é
    feito no navegador (fuso do usuário). Mudar de fuso pode deslocar a data de tarefas sem hora.
30. **Tipos de tarefa**: `EXAM`, `ASSIGNMENT`, `READING`, `PROJECT`, `EXERCISE_LIST`, `OTHER`.
    `LAB` (V1) virou `OTHER` na V2. Prioridade `LOW/MEDIUM/HIGH`; status `TODO/DOING/DONE`, com
    `completed_at` preenchido ao concluir (base para streaks na Fase 2).
31. **Um semestre atual por usuário** via índice único parcial (`WHERE is_current`) e `CHECK` que
    proíbe atual + arquivado. Corridas que violem restrições respondem `409 CONFLICT`.
32. **Matérias numa consulta só** no frontend (`GET /api/subjects`), filtradas pelo semestre atual
    no cliente: tarefas de semestres antigos ainda mostram nome e cor da matéria.
33. **Lista de tarefas paginada** (100 por página no front, "Carregar mais"); a busca só vai à
    API após 250 ms sem digitar. Índice `(user_id, status, due_date)` cobre o filtro padrão.
34. **Seed de demonstração** só em `@Profile("dev & !prod")` + `SEED_DEMO=true`; um teste garante
    que o bean não existe fora do dev.
35. **Sessão de foco vive no servidor; pausas do pomodoro (curta/longa) só no navegador.** A
    pausa é um timestamp no `deepWorkStore` (localStorage): sobrevive a recarregar, mas não
    sincroniza entre abas/aparelhos. Pausa não vira registro no banco.
36. **Dia da sessão = dia local em que ela começou** (`started_at AT TIME ZONE tz`). Uma sessão
    que cruza a meia-noite conta inteira no dia do início. Streak, "hoje", semana (seg–dom), mês
    e média (últimos 30 dias ÷ 30) usam o mesmo fuso. Sequência atual vale até o fim do dia
    seguinte ao último estudo.
37. **Fim do pomodoro com o app fechado**: ao reabrir, o `DeepWorkEngine` conclui sozinho e o
    servidor limita o efetivo ao planejado. Duas abas concluindo juntas: a segunda recebe 409 e
    só ressincroniza.
38. **Heatmap com faixas fixas** (0, ≤30 min, ≤1 h, ≤2 h, >2 h) em vez de relativas ao máximo:
    o mesmo dia não muda de cor quando surge um dia recorde.
39. `deep_work_settings` é criada sob demanda (sem linha = padrões). `sessionStore` saiu: a
    sessão ativa vem do TanStack Query (`useActiveSession`), inclusive na status bar.
40. Seed de demo (dev) inclui ~5 meses de sessões manuais determinísticas para o heatmap.
41. **Regra de nota em colunas tipadas (V4)** em vez do JSONB `grading_rule`: dá para ter `CHECK`
    e validação por campo. `grades` virou `assessments` (nota na escala da matéria, sem
    `max_value`, peso > 0) e `absences` ganhou índice único `(subject_id, date)`. Nada disso tinha
    API, então não havia dado real para migrar.
42. **Regra por matéria = só o que difere** (colunas null herdam de `grade_settings`). Mudar a
    preferência muda todas as matérias sem regra própria. `grade_settings` é criada sob demanda.
43. **Arredondamento único e consistente**: a média exibida é a que decide a aprovação, e a nota
    necessária é a menor que, com esse arredondamento, aprova (testado: necessária aprova,
    necessária − 0,01 reprova). Simulador e backend usam os mesmos casos de teste.
44. **Lista de avaliações salva de uma vez** (`PUT .../assessments`): o diálogo edita a tabela e
    manda tudo. Id de avaliação de outra matéria/usuário = 404.
45. **Escala não desce abaixo da maior nota lançada** (validação em `PUT .../grading`). Se a
    preferência mudar e deixar uma matéria herdada incoerente (ex.: mínima > escala), a
    calculadora não quebra: mostra "impossível".
46. **Faltas na Stack** vêm do mesmo `GET /api/grades/overview` (cache do TanStack Query); salvar
    matéria ou semestre invalida as notas.
47. **Cartas e revisões com `user_id`** (V5), como as tarefas: a fila usa o índice
    `(user_id, due_on)` sem join até o semestre. Deck também tem dono direto (matéria opcional);
    apagar a matéria deixa o deck solto (`ON DELETE SET NULL`) em vez de perder as cartas.
48. **Próxima revisão como `DATE` local**, não instante: "vence hoje" é comparado com a data do
    fuso enviado. Viajar de fuso pode adiantar/atrasar um dia, como no Deep Work.
49. **Desfazer guarda o estado anterior na própria revisão** (`prev_*` em `card_reviews`);
    desfazer apaga a revisão, então o limite do dia volta a contar certo.
50. **Markdown simples próprio** (`markdownParse.ts`), sem HTML cru nem dependência; KaTeX ficou
    de fora. Import/export de CSV trafegam como JSON (sem multipart nem mudar o cliente HTTP).
    Export não neutraliza fórmulas de planilha (`=...`): o arquivo é do próprio usuário.
51. A fila é lida uma vez por sessão de revisão (sem refetch); ao sair, decks e estatísticas são
    invalidados.
52. **Soma de pontos reaproveita `grade_method`** (V6) em vez de criar `grading_rule`: a coluna já
    era a regra por matéria (null = herda). Criar outra duplicaria a fonte da verdade.
53. **Soma compara o valor exato por padrão**; arredondar antes é opção (`roundBeforeCompare`).
    Médias continuam como antes (2 casas, comparação com a média arredondada).
54. **Soma parcial não entra no CR** (`finalGrade` null até tudo lançado): 3 de 10 pontos no começo
    do semestre não é nota 3. Médias seguem entrando como parciais.
55. **Trocar de regra preserva dados**: peso, `maxPoints` e bônus ausentes no PUT de avaliações
    mantêm o valor gravado; a conta usa só os campos da regra efetiva.
56. **Sessão como tabela própria** (`auth_sessions`) em vez de agrupar refresh tokens: os tokens
    giram a cada 15 min, a sessão é o que o usuário reconhece ("Chrome no Windows").
57. **Encerrar sessão corta o access token na hora** (claim `sid` + checagem no filtro com cache de
    30 s). Custa uma consulta por sessão a cada 30 s; com várias instâncias o corte pode levar 30 s.
58. **Preferências sem duplicar dados**: o Perfil é uma porta única (`PATCH /api/me/preferences`)
    para os settings que já existiam em cada fase. Os padrões continuam os mesmos (nada muda para
    quem nunca abriu o Perfil).
59. **Excluir conta pede e-mail digitado e senha** (o pedido era só o e-mail; a senha evita
    exclusão por quem pegou o computador desbloqueado). `DELETE` direto em `users` + cascade.
60. **Exportação genérica por SQL** (colunas viram camelCase): uma coluna nova aparece sozinha;
    hashes de senha/token são filtrados também por nome de coluna.
61. Sem limite de tentativas na senha atual (como no login). Se virar problema, rate limit por
    usuário nos endpoints de `/api/me` que pedem senha.
62. **Cockpit compõe os serviços das fases** (visão geral das notas, contagens dos decks) em vez de
    SQL próprio para tudo: risco e "cartas de hoje" são os mesmos das telas. Custo: 16 consultas.
63. **Sem índice novo na Fase 6**: as consultas do Cockpit caem nos índices da V2, V3 e V5.
64. `PlaceholderPage` ficou sem uso (o Cockpit era a última página provisória); mantida para
    módulos futuros.
65. **Rate limit em memória** (sem Redis): vale por instância. Com uma instância só (Render free)
    é exato; com várias, cada uma conta à parte. O IP vem do `X-Forwarded-For` que a Vercel
    preenche; quem chama o Render direto pode forjar esse cabeçalho, por isso existe também o
    bloqueio por e-mail. Preço: um atacante pode travar o login de uma vítima por 15 min.
66. **Cadastro ainda revela e-mail existente** (409 `EMAIL_ALREADY_REGISTERED`): esconder isso pede
    confirmação por e-mail, que o plano grátis não tem. Mitigado pelo limite de 5 cadastros/10 min
    por IP. O login não revela (mesma resposta e mesmo tempo).
67. **React Router fica no 6.30** (2 avisos moderados só corrigidos no 7): o de SSR não se aplica
    (SPA) e o de redirecionamento com `\` é coberto pelo `safeRedirect`. Migrar para o 7 depois.
68. **Vitest fica no 2.1** (ferramenta de dev com avisos de segurança corrigidos só no 5): não vai
    para o navegador; atualizar numa fase própria (mudanças grandes de API).
69. **Índice `idx_cards_user_deck` (V8)**: achado pelo EXPLAIN; as contagens por deck varriam a
    tabela `cards` inteira porque os índices existentes eram parciais.
70. **ADMIN_EMAILS sincroniza nos dois sentidos** (promove e rebaixa): tirar alguém da lista e
    reiniciar é o jeito de revogar. Lista vazia = nenhum admin (falha segura).
71. **Papel lido do banco a cada requisição de admin** (1 consulta) em vez de claim no JWT:
    rebaixar vale na hora, sem esperar o token expirar.
72. **Sem 2FA nesta fase** (o mockup menciona). O painel é só leitura e agregado; 2FA (TOTP) fica
    como melhoria antes de qualquer ação de escrita no admin.
73. **Online = `last_seen_at` nos últimos 5 min**; com o throttle de 1 min a precisão é de ±1 min.
    O "mini gráfico" do cartão usa os ativos por dia (não há histórico de "online").
74. **Erros 4xx também contam** (401 em refresh, 429, 404): são os sinais de abuso e de bug no
    frontend que o painel deve mostrar; 5xx aparece em vermelho.
75. **Recharts volta só para o painel**: fica no chunk lazy da rota (≈ 140 kB gzip) que só admin
    baixa; o resto do app continua com gráficos SVG próprios.
76. Healthcheck do `docker-compose.yml` passou para o liveness (o agregado responde 401 desde a
    Fase 7 e deixava o container de dev "unhealthy").
77. **Conteúdo dos roadmaps por migration** (não há editor): versionado no git, igual em todos os
    ambientes e cacheado em memória sem invalidação (só muda com deploy). Coluna `version` existe
    para cache do cliente e para migrações de progresso futuras.
78. **Premium só preparado**: `access` em roadmap e etapa + flag + `RoadmapAccessService`. Com a
    flag ligada sem assinatura, ninguém abre a última etapa; por isso o padrão é false.
79. **Etapa bloqueada mostra só os títulos** (vitrine) e esconde descrição e materiais.
80. **Horas do Deep Work recalculadas** (soma das sessões) em vez de somadas por incremento: editar
    ou apagar sessão não deixa o tópico com horas erradas. Horas manuais ficam numa coluna à parte.
81. **Escrever progresso ou meta segue o roadmap** automaticamente (menos atrito que exigir o
    "Seguir" antes); parar de seguir não apaga o progresso.
82. **Roadmaps exigem login** (como o resto da API), apesar do "se logado" do pedido: evita abrir
    rota pública nova (Fase 7) só para a vitrine. Dá para abrir `GET` depois, se for útil.
83. **Sugestões sem tela no admin**: ficam em `roadmap_suggestions` (texto livre do usuário); ler
    pelo banco por ora. Uma lista no painel exigiria revisar o teste de vazamento de dados pessoais.
84. **Sessão da sala dentro de `study_sessions`** (em vez de tabela própria): as horas entram no
    Deep Work, no Cockpit e no heatmap sem somar duas vezes, e o índice único parcial já impede sala
    e Deep Work ao mesmo tempo. `subject_id` ficou opcional só para `source = 'ROOM'` (CHECK).
85. **Presença em memória, por instância** (sem Redis nem WebSocket): uma instância só no plano
    grátis. Reiniciar zera a presença; a sessão se reconstrói do último salvamento (até 30 min de
    perda num desligamento brusco; no normal, `@PreDestroy` grava).
86. **Heartbeat continua com a aba oculta** (o pedido falava de polling só com a aba visível): sem
    ele o tempo pararia de contar em 2 min para quem estuda com outra aba aberta. O polling de
    presença e ranking é que para. A confirmação de 60 min cobre o "cronômetro esquecido".
87. **Sem resposta à confirmação, o tempo depois do pedido não conta** (fica pendente e some no
    AUTO_PAUSE); quem confirma em 5 min não perde nada.
88. **Ciclo Pomodoro sempre compartilhado** pela sala (o dono configura e pode reiniciar); não há
    Pomodoro individual dentro da sala (para isso existe o Deep Work).
89. **Fora da sala = 404** em todo endpoint (Decisão 2); membro comum em ação de dono = 403.
    Removido pelo dono fica `banned` e o mesmo código responde como inválido.
90. **Reações só em memória** (caixa por pessoa, 10 min, entregue uma vez pela presença); nenhum
    texto livre entre usuários existe na API.
91. **Denúncias com foto do nome da sala e do apelido** (a sala pode ser apagada depois); o admin lê
    em `/api/admin/status/reports`, sem e-mail de ninguém.
92. **Sem decisão jurídica sobre idade mínima** nesta fase: o produto não pede idade; o desenho evita
    dados de menores (apelido, sem chat, privada por padrão), mas termos de uso e idade mínima
    precisam de revisão jurídica antes de abrir salas públicas em escala.
93. **Cadastro num endpoint só** (os 3 passos montam um envio): uma transação, sem conta pela
    metade nem rascunho no servidor. O rascunho fica só na memória da tela (recarregar recomeça).
94. **Enumeração sem verificação de e-mail não some de todo** (Decisão 66 continua): o cadastro
    abre sessão, então o 409 é inevitável; mensagem neutra + BCrypt sempre + limite por IP e por
    e-mail. A verificação de e-mail (desligada) é o que fecha de vez (202 igual nos dois casos).
95. ~~Google só entra em conta existente~~ (substituída pela Decisão 144: a Fase 21 cria conta
    com aceite e 18+ e não vincula sozinho pelo e-mail). Credenciais só por variável.
96. **Foto desligada** (sem armazenamento no plano grátis): processador pronto (tipo pelo conteúdo,
    regravação sem EXIF), WebP recusado até haver decodificador; avatar = iniciais.
97. **"Aparecer nas salas" = aparecer no ranking** (a presença continua só para membros, com
    apelido). Padrão desligado para cadastros novos; contas antigas mantêm o comportamento.
98. **Idade mínima só confirmada** (`MIN_AGE` sem valor padrão): nenhuma data de nascimento é
    pedida; a regra para menores e o número dependem de decisão jurídica.
99. Tela de cadastro em chunk próprio (lazy), como as do app.
100. **Textos legais 1.0 em Markdown versionado** (antes ficavam no i18n, em pt-BR e en, como
    rascunho): o texto jurídico é um só, em pt-BR, revisado como arquivo. Serviço só para maiores
    de 18 (`MIN_AGE=18`), o que substitui as Decisões 92 e 98 quanto à idade.
101. **Grade lateral usa o overview de notas que já existia** (sem endpoint novo): 5 consultas
    fixas, sem N+1, cache dividido com a Stack e o Grade Predictor. Custo: uma chamada a mais ao
    abrir o app. O teste do Cockpit passou a aceitar no máximo 1 chamada de notas (vinda da barra
    lateral, não da home); tarefas e decks continuam proibidos.
102. **"Em risco" inclui IMPOSSIBLE** nos cartões pequenos: nem com nota máxima dá para passar
    direto, mas ainda não reprovou (exame, notas por lançar). "Reprovado" é só FAILED. O destaque
    continua mostrando a situação detalhada ("Impossível passar") e a mensagem clara.
103. **Trocar a regra pelos 3 botões salva na hora** (sem diálogo): trocar de regra não apaga pesos
    nem pontos (Decisão 55), então é reversível com um clique. O diálogo "Regra" continua para o
    resto (mínima, escala, exame, arredondamento, teto) e para voltar ao padrão.
104. **Menu recolhido só no tablet** e montado só nessa faixa (media query), para a navegação não
    aparecer duas vezes na árvore de acessibilidade. No celular continua o menu completo em gaveta.
105. **Posições espaçadas + reindexação da coluna** em vez de reescrever a coluna a cada movimento
    ou usar texto fracionário (LexoRank): inteiro simples, 1 UPDATE por movimento; a cada ~10
    movimentos no mesmo ponto, 1 UPDATE da coluna. Nulo = "ordena por prazo", então tarefas novas
    não precisam de posição.
106. **Trocar de coluna pelo teclado/menu põe no topo**: é o lugar que sempre aparece (inclusive na
    "Feita" paginada). Arrastando, vale onde soltar.
107. **Visão só no localStorage** (não nas preferências da conta): é uma conveniência do aparelho,
    sem migration nem endpoint novo.
108. **Clique no cartão filtra só no Quadro**; na Lista o clique continua só selecionando (a Lista
    não muda de comportamento). O filtro por matéria em si (URL, etiqueta, barra lateral) vale nas
    duas.
109. Sem virtualização: as colunas paginam (200 abertas, 20 feitas, "Ver mais"), o que já limita o
    DOM. Indicador de progresso no cartão ficou de fora (tarefa não tem progresso hoje).
110. **Horários como `TIME` + dia da semana** (não instantes): aula é hora de parede e o fuso entra só
    para saber "agora". Viajar de fuso muda o "agora", não a grade.
111. **Conflito avisa e não bloqueia** (há turmas e laboratórios que se sobrepõem de verdade); a
    grade mostra as aulas lado a lado.
112. **"Hoje" dentro do Cockpit** (+1 consulta, 18 no total) em vez de uma chamada à parte: a
    home continua numa chamada só. A tela Horários e o Deep Work usam `GET /api/schedule/today`.
113. **PDF pela impressão do navegador** (sem biblioteca). Lembretes antes da aula e exportar
    `.ics` ficaram para depois (precisam de e-mail/push ou de assinatura de calendário).
114. Vitest com `testTimeout` de 15 s: telas inteiras com `userEvent` levam 2–3 s sozinhas e
    passavam dos 5 s com todos os arquivos em paralelo.
115. **Texto das notas no Postgres**, nunca em disco (o Render free apaga o disco a cada deploy).
    Anexos ficam para quando houver armazenamento de objetos (flag + interface já prontas).
116. **Renderizador próprio** (como nos flashcards) em vez de biblioteca + sanitizador: sem HTML
    no caminho, a superfície de XSS é só o que o parser aceita, e o pacote não cresce.
117. **Busca com o texto sem acentos gravado pela aplicação** (tsvector por SQL a cada escrita) em
    vez da extensão `unaccent`: funciona no Neon sem permissão extra e mantém o índice GIN.
118. **Tags vivem no texto** (como no Obsidian): uma fonte só; "+ tag" escreve `#tag` no fim.
119. **Títulos podem repetir**; link resolve para a nota mais antiga com aquele título.
120. Apagar a matéria **não apaga as notas** (ficam em "Sem matéria"), como os decks.
121. Testes com pool Hikari de 4 conexões: o cache de contextos do Spring (um por combinação de
    propriedades) esgotava as 100 conexões do Postgres de teste.
122. **Duas credenciais do Gemini** (`gemini` gratuita, `gemini-paid` com faturamento) em vez de
    uma: com uma chave só, STUDENT/PRO não teriam modelo pago antes de o projeto inteiro ir para o
    nível pago. Não é para multiplicar cota (proibido); migrar o FREE = apontar para `gemini-paid`.
123. **Kill switch na tabela** além da variável: no Render, mudar variável reinicia o serviço; a
    linha `ai_settings` vale na hora (1 consulta por chamada de IA).
124. **`aiEnabled` no perfil** em vez de o frontend descobrir pelo 404: o 404 a cada abertura do app
    sujaria o painel de erros do admin e acordaria o servidor à toa.
125. **Cota em JDBC atômico** (sem entidade JPA): a reserva precisa ser uma instrução só, com a
    condição do limite dentro do UPDATE.
126. **Geração sem cartas no lugar = cobrada** (lista vazia é resposta válida). Fora do esquema,
    bloqueada ou provedor cheio = devolvida.
127. **Fuso da cota = o do perfil** (o `?tz=` só vale sem perfil), para trocar o fuso no navegador
    não adiantar a renovação.
128. **Material como corpo cru, não multipart**: o servidor confere o `Content-Length` contra o
    limite do plano antes de ler e recebe em fluxo para um temporário; o multipart global continua
    em 2 MB (foto). Custo: o nome vai num cabeçalho (`X-File-Name`, codificado como URL).
129. **Cobrança na leitura (etapa A), devolução na etapa B**: os tópicos já gastam IA, então a
    unidade é confirmada ali; a etapa B usa o ticket sem cobrar e, se falhar, devolve. Abandonar
    depois de ler os tópicos = unidade gasta (honesto: houve chamada). A tela mostra o custo nos
    dois botões.
130. **Arquivo reenviado na etapa B** (em vez de guardar o texto entre as etapas): é o que permite
    `AI_MATERIAL_RETENTION=none`. O hash liga as duas etapas ao mesmo arquivo.
131. **Geração do material usa o tipo `QUIZ`** do `AI_COST_UNITS` (sem tipo novo): acrescentar um
    tipo obrigaria mudar a variável já configurada no Render antes do deploy (o boot falharia).
132. **Um arquivo por geração** (o mockup mostra uma lista): mais simples e cabe na memória do
    Render Free; vários arquivos ficam para depois.
133. **Rotas do questionário também atrás da IA** (`/api/ai/quiz/**` = 404 com a IA desligada): o
    pedido era "tudo atrás de `AI_ENABLED`". Os dados continuam no banco e na exportação.
134. **Sem apagar questão do banco nesta fase**: a tentativa antiga precisa da questão para
    "revisar respostas e gabarito"; apagar viria com a tela do banco de questões.
135. **DOCX lido em fluxo (StAX)** em vez do XWPF: menos memória e página pelas quebras que o Word
    grava (aproximada em outros editores). PPTX usa o XSLF (slides são pequenos).
136. **IA da nota lê a nota salva** (versão + posições do trecho) em vez de receber o texto: o dono
    é conferido no banco e o texto nunca viaja duas vezes. A tela salva antes (autosave `flush`).
137. **Resumo como proposta na tela**, sem tabela: inserir/substituir é uma edição normal do editor
    (passa pelo autosave e pela versão). Nada da IA é gravado sem o clique.
138. **Itens da nota reaproveitam o `MaterialGenerationTask`** (fonte = seção) e a tela da Fase 19
    (navegação com `state`), em vez de uma tela nova: uma regra só de validação e salvamento.
139. **Tópicos fracos numa rota própria** (`/api/ai/quiz/weak-topics`), não dentro do
    `GET /api/cockpit`: a home continua com 18 consultas e o cartão só consulta com `aiEnabled`.
140. **Custo do plano por versão sem tipo novo**: completo usa `STUDY_PLAN` do `AI_COST_UNITS`
    (já no Render) e simples uma variável à parte; um tipo novo obrigaria mudar a variável antes do
    deploy (como na Decisão 131).
141. **Convite libera as funções pagas** (`AiAccess.invited`) enquanto não há assinatura;
    `AI_OPEN_TO_ALL` não libera (senão todo FREE ganharia o Pro).
142. **Datas só no servidor**: a IA devolve ordem e peso; o esquema recusa qualquer campo a mais
    (data incluída). Editar o plano é livre (dentro do período) e não usa IA.
143. **Tarefas com título vindo da tela** (já traduzido) e confirmação em dois cliques; o servidor
    só cria para blocos do plano do dono, até o limite por vez, sem duplicar.
144. **Google cria conta e nunca vincula sozinho pelo e-mail**: conta com senha exige a senha
    (quem controla um Google com o mesmo e-mail não toma a conta); a conta nova nasce só com 18+ e
    aceite. Substitui a Decisão 95.
145. **Confirmação por senha, não por e-mail**: o envio de e-mail não existe em produção (só o
    `LogEmailSender`); quando houver, um link de confirmação pode entrar como segunda opção.
146. **Pedidos pendentes e convite de vínculo em JWT assinado (cookie HttpOnly)**, sem tabela: nada
    no banco até a conta/vínculo existir e nada para limpar (sem job). Custo: o convite de 2 min não
    é de uso único (só serve para vincular à conta de quem o pediu).
147. **Ligado sem credenciais não derruba o boot** (antes derrubava): o botão some e o log avisa.
    Prefere um app no ar sem Google a um deploy quebrado por variável faltando.
148. **Conta só com Google precisa definir senha para trocar e-mail ou excluir a conta**: essas ações
    confirmam com a senha atual; reautenticar pelo Google fica para depois. A exclusão continua
    possível (definir a senha é imediato).
149. **`users.google_sub` saiu (V20)** em vez de conviver com `auth_identities`: uma fonte só. Os
    vínculos existentes migraram na mesma migration.
150. **Stripe sem SDK**: só 9 chamadas (formulário + JSON), versão da API fixa; o SDK oficial traria
    dependência pesada para o Render Free sem ganho aqui.
151. **Webhook relê a assinatura no Stripe** em vez de confiar no objeto do evento: com isso a ordem
    e a repetição dos eventos deixam de importar (o estado gravado é sempre o atual). Custo: 1 GET
    por evento novo.
152. **Uma linha de assinatura por usuário** (cópia do Stripe) em vez de histórico: faturas e
    recibos ficam no Stripe (Portal do Cliente); o mockup mostra um histórico de cobranças, que aqui
    é o do portal.
153. **Carência e queda calculadas na leitura** (sem job): `grace_until` é gravado no primeiro aviso
    de falha e o plano efetivo compara com o relógio a cada consulta.
154. **Gerações e limites de arquivo ficam na configuração da IA**; o catálogo da cobrança só junta
    para mostrar (evita dois números para a mesma coisa).
155. **"Espaço" = texto das notas** enquanto anexos não existem; o limite só vale com a cobrança
    ligada (contas atuais não passam a ser bloqueadas por uma regra nova sem plano para subir).
156. **Exclusão de conta não acontece se o Stripe não cancelar** a assinatura: evita cobrar uma conta
    que deixou de existir. Retenção fiscal (faturas no Stripe, nota fiscal) a confirmar com contador.
157. **Textos legais como minuta**: o que depende de advogado ou de fato do dono fica entre
    colchetes (`[PLACEHOLDER: ...]`), o que mantém a trava de produção ligada até a revisão.
158. **Versões dos documentos como datas** (AAAA-MM-DD): comparáveis como texto, o que permite a
    trava de boot ("recursos novos exigem versão ≥ 2026-11-30") sem tabela de versões.
159. **Novo aceite só na tela** (sem bloquear a API): o `RequireAuth` não deixa usar o app sem
    aceitar, mas a exportação continua acessível (direito do titular não depende do aceite).
160. **Trava de build no Vite, não só no teste**: o plugin falha o `vite build` com `APP_ENV=production`
    (a Vercel não roda os testes); o teste da Fase 13 continua como segunda linha.
161. **`.sr-only` com `left: 0`** em vez de corrigir cada contêiner: o texto oculto absoluto sem
    ancestral posicionado alargava o documento (623 px em 360 no quadro). Preso à esquerda do bloco
    que o contém, não cria rolagem; com `not-sr-only` a posição volta a static e nada muda.
162. **Campos com 16 px em todas as larguras** (não só abaixo de 768): o iPad também dá zoom, e 1 px
    a mais no desktop não muda o layout.
163. **Barra lateral inteira rolável** (em vez de só o miolo com rodapé fixo): em 1366x768 o rodapé
    fixo deixaria pouco espaço para navegação e matérias; rolando tudo, nada fica por baixo de nada.
164. **Colunas do quadro com pedaço da seguinte + scroll-snap**, sem abas de coluna: o pedaço visível
    é a pista no toque e o Tab já leva às outras colunas; abas seriam uma segunda navegação.
165. **Playwright só como ferramenta de medida** (script, não suíte no CI): precisa de backend com
    dados e navegador; os testes de componente guardam a estrutura que o script mede.
