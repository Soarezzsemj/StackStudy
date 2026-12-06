# Mapa de QA — StackStudy (Fase A: API simulada)

## 1. Rotas do aplicativo (`frontend/src/app/router.tsx`)

### Rotas públicas (sem login)
- `/login` — Login (`RedirectIfAuthenticated`: redireciona para `/` se autenticado)
- `/signup` (e `/register` → `/signup`) — Cadastro em 3 passos (`RedirectIfAuthenticated`)
- `/verify-email` — Confirmação de e-mail (`RedirectIfAuthenticated`)
- `/signup/google` — Cadastro via Google (`RedirectIfAuthenticated`)
- `/termos` (legado `/terms`) — Termos de Uso (`PublicPage`)
- `/privacidade` (legado `/privacy`) — Política de Privacidade (`PublicPage`)
- `/planos` — Planos públicos (`PublicPage`)
- `/_design` — Design system interno (`PublicPage`)

### Rotas protegidas (`RequireAuth` + `AppShell`)
Exigem usuário autenticado; sem sessão redirecionam para `/login` com `state.from`. Se `user.legalUpdateRequired === true`, exibem `LegalUpdatePage` antes de liberar o app.
- `/` — Cockpit (home agregada)
- `/stack` — The Stack (quadro kanban e lista de tarefas/matérias/semestres)
- `/schedule` — Horários (grade semanal e aulas de hoje)
- `/notebooks` e `/notebooks/:noteId` — Cadernos (notas Markdown)
- `/deep-work` — Deep Work (timer Pomodoro/Flow, heatmap, histórico)
- `/flashcards` — Flashcards (decks)
- `/flashcards/decks/:deckId` — Cartas de um deck
- `/flashcards/review` — Revisão de flashcards
- `/flashcards/ia` — Estudo com IA (requer `aiEnabled`)
- `/flashcards/quiz` e `/flashcards/quiz/:attemptId` — Questionários (requer `aiEnabled`)
- `/flashcards/plan` e `/flashcards/plan/:planId` — Plano de estudo (requer `aiEnabled`)
- `/plano` e `/plano/assinatura` — Planos e gerenciamento de assinatura
- `/grades` — Grade Predictor (avaliações, nota necessária, faltas, CR/GPA)
- `/roadmaps` e `/roadmaps/:slug` — Roadmaps de estudo
- `/rooms` e `/rooms/:id` — Salas de estudo
- `/profile` — Perfil e preferências (inclui idioma e tour)
- `/admin/status` — Painel administrativo (exige papel `ADMIN`)
- `*` — Página 404 (`NotFoundPage`)

## 2. Autenticação e refresh
- **Access token**: mantido apenas em memória no Zustand (`useAuthStore`), enviado no header `Authorization: Bearer <token>`.
- **Refresh token**: cookie `HttpOnly` (`ss_refresh`, path `/api/auth`), enviado automaticamente com `credentials: 'include'`.
- **Bootstrap (`authApi.bootstrap()`)**: ao carregar a página, o app chama `wakeServer()` (opcional via `VITE_WAKE_URL`) e em seguida `POST /api/auth/refresh`.
  - Se `POST /api/auth/refresh` retornar `200` com `{ accessToken, user }`, a sessão é restaurada.
  - Se retornar `401` (sem sessão), `useAuthStore.clear('expired')` marca o estado como `anonymous` e o usuário é direcionado a `/login`.
- **Login (`POST /api/auth/login`)**: recebe `{ email, password }`, retorna `{ accessToken, user }` e grava cookie `HttpOnly`.
- **Logout (`POST /api/auth/logout`)**: limpa o cookie no servidor e reseta o `useAuthStore`.

## 3. Comunicação com a API no dev server
- `frontend/src/lib/api/config.ts`: `API_URL` vem de `VITE_API_URL` (padrão `/api`).
- `frontend/vite.config.ts`: o dev server roda na porta `5173` (`strictPort: true`) e faz proxy de `/api` para `VITE_API_PROXY_TARGET` (padrão `http://localhost:8080`).
- **Atenção para interceptação no Playwright**: o glob `**/api/**` também casa com arquivos do código-fonte servidos pelo Vite em `/src/lib/api/*.ts`. Os mocks DEVEM filtrar pelo pathname começando com `/api/` (ex.: `new URL(url).pathname.startsWith('/api/')`).

## 4. Decisão de ambiente e o que a Fase A deixa de cobrir
- **Estado atual**: nenhum backend está escutando na porta `8080`. Sem mocks, `POST /api/auth/refresh` retorna `500` pelo proxy do Vite.
- **Fase A (atual)**: toda a suíte roda com API simulada via `page.route`, respondendo `401` em `POST /api/auth/refresh` quando sem sessão e mocks coerentes para usuário autenticado e módulos.
- **Criação de usuário local (para Fase B futura)**: o backend possui `DemoDataSeeder` (perfil `dev` com `SEED_DEMO=true`, usuário `demo@stackstudy.local` / `demo-password`) ou `POST /api/auth/register` contra um Postgres local descartável (Docker).
- **O que a Fase A NÃO cobre**:
  - Persistência real no Postgres, migrations Flyway, constraints e concorrência (ex.: reindexação do kanban, bloqueio otimista de notas).
  - Cookies `HttpOnly` reais (`ss_refresh`), expiração/rotação de JWT e rate limiting real.
  - Validações de servidor, isolamento entre usuários (IDOR 404) e contratos reais de erro/DTO se o backend divergir do mock.
  - Upload real de arquivos (`application/octet-stream`) e extração PDF/PPTX/DOCX.
