# Sino de avisos (Fase 29): mapa

Escrito antes do código. Referência visual: board "Avisos e timer (rascunho)" do mockup.

## O que existe hoje (investigação)

| Pergunta | Resposta |
| --- | --- |
| Onde a geração por IA termina? | `AiService.generate` → `MaterialController /analyze` e `/generate` (`/api/ai/material`), `/api/ai/notes/{id}/{flashcards,quiz}`. **Síncrona**: a requisição só volta com os rascunhos. Não existe fila nem job. |
| O que fica salvo ao fim da geração? | Nada: os rascunhos vivem no estado da tela `/flashcards/ia` (`StudyAiPage`). O "item" só existe quando a pessoa clica "Adicionar cartas ao deck" (`POST /api/ai/material/cards`, deck) ou "Salvar questões" (`POST /api/ai/quiz/questions`, cria o questionário e devolve `quizId`). |
| Quem está esperando? | Quase sempre a pessoa, olhando a tela (aviso de lentidão). Só se ela sair da tela com a requisição em andamento o fim passa "fora da tela". |
| Prazos | `tasks.due_date` (TIMESTAMPTZ) + `status` (`DONE` = feita), com `user_id` direto (Decisão 28). |
| Deep Work e meta | `study_sessions` (`effective_seconds`, só encerradas contam); meta em `deep_work_settings.weekly_goal_minutes`; semana seg–dom no fuso do usuário (`DeepWorkStatsService`). Uma sessão vira "salva" em `SessionService.complete` e `createManual`. |
| Barra superior | `Topbar` (breadcrumb + busca Ctrl K). O sino entra ao lado da busca. |

## Decisões

- **Sem job, sem websocket.** Tudo é criado dentro de uma requisição que já existe.
- **CARDS_READY / QUIZ_READY**: como a geração é síncrona, o servidor não sabe se a pessoa esperou. Quem sabe é a tela: se o fim da operação acontece com a pessoa **fora** de `/flashcards/ia` (ou com a aba oculta), o frontend chama `POST /api/notifications/ready` com o tipo e o id do item **já salvo** (deck ou questionário). O servidor confere o dono (outro usuário = 404), monta o texto e o link (`/flashcards/decks/:id`, `/quizzes/:id`) e aplica a preferência. Quem espera na tela não recebe aviso.
- **DUE_SOON**: preguiçoso. `POST /api/notifications/sync?tz=` roda ao abrir o app e ao voltar o foco (máx. 1 vez a cada 10 min no cliente): tarefas não feitas com prazo nas próximas 24 h, `dedupe_key = due:<tarefa>:<dia local>`.
- **GOAL_REACHED**: `SessionService` chama `NotificationService.goalReached` ao salvar uma sessão (concluir ou manual). Se a semana (seg–dom, fuso do perfil) atingiu a meta, cria o aviso; `dedupe_key = goal:<segunda>`.
- **Pomodoro (Fase 30)**: nunca vai ao banco. `localNoticeStore` (Zustand, em memória) e `publishLocalNotice()` são o ponto de integração: o timer chama uma função, o sino mostra e agrupa fases seguidas ("N mudanças de fase").
- **Dedupe e limpar**: `UNIQUE (user_id, dedupe_key)`. "Limpar" só marca `deleted_at`; a linha continua (some da lista) até a retenção, senão o aviso de prazo voltaria na próxima abertura. "Desfazer" restaura as limpas há ≤ 30 s.
- **Retenção de 30 dias sem job**: ao listar e ao contar, apaga as do próprio usuário com `created_at` > 30 dias.
- **Consulta**: contagem ao carregar, ao voltar o foco e após ações que geram aviso; consulta lenta (5 min) só com a aba visível; nunca com a aba oculta.

## Dados (V25)

`notifications` (id, user_id, type, title_key, body_key, params JSONB, link, read_at, created_at, deleted_at, dedupe_key) e `notification_preferences` (user_id, 4 booleanos, padrão ligado). Exportação LGPD e cascata na exclusão da conta. "Avisos do navegador" fica só no navegador (`localStorage`, desligado), pois a permissão é por aparelho.

## API (`/api/notifications`, logado, tudo do dono)

`GET ?unread=&page=&size=`, `GET /unread-count`, `POST /{id}/read`, `POST /read-all`, `POST /clear`, `POST /undo-clear`, `POST /sync?tz=`, `POST /ready`, `GET|PUT /preferences`.

## Logout

Sair cancela as consultas em voo e limpa a sessão local **antes** de avisar o servidor, para nenhuma consulta (cockpit, sino) sair com o token antigo e dar 401 à toa.
