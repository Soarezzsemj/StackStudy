# Fase 27: Questionários como área própria (mapa)

Escrito **antes** de mexer no código. Mostra onde o banco de questões vive hoje, o que existe e o que
muda.

## Antes (Fases 19 e 20)

| Parte | Onde vive |
| --- | --- |
| Geração por IA | `/flashcards/ia` (`StudyAiPage`): ler material, gerar cartas e/ou questões (custa 1 unidade da cota, `AiService`), revisar |
| Salvar questões | `POST /api/ai/quiz/questions` → tabela `quiz_questions` (+ `quiz_options`); **não existe "questionário"**: as questões ficam soltas, por `user_id`, com `subject_id` e `material_name` |
| Responder | `POST /api/ai/quiz/attempts` (com ids de questões) → `quiz_attempts` + `quiz_attempt_items`; tela `/flashcards/quiz/:attemptId` (`QuizPage`) |
| Histórico | `GET /api/ai/quiz/attempts`; tela `/flashcards/quiz` (`QuizPage`) |
| Refazer erros, cartas dos erros | `POST /api/ai/quiz/attempts/{id}/retry` e `/flashcards` (já existem) |
| Tópicos fracos | `GET /api/ai/quiz/weak-topics`, `POST /api/ai/quiz/topics/retry` (cartão do Cockpit) |
| Visibilidade | **toda** rota `/api/ai/quiz/**` passa por `AiService.requireVisible` (IA desligada = 404) |
| Cota | só a geração (`AiService.generate`) gasta; salvar, responder e refazer não gastam |
| Exportação LGPD | `quizQuestions`, `quizOptions`, `quizAttempts`, `quizAnswers` (`DataExportService`) |
| Exclusão de conta | cascata por `users` (`quiz_questions.user_id`, `quiz_attempts.user_id`) |
| Entrada na interface | botão "Questionários" na tela de Flashcards; rotas `/flashcards/quiz[/:attemptId]` |

## Lacunas para a Fase 27

1. Sem entidade de questionário (título, matéria, origem IA/Manual, "última tentativa").
2. Questão manual impossível: `source_kind`/`source_number` são `NOT NULL`; e tudo exige IA ligada.
3. Tentativa não guarda tempo, "marcar para revisar" nem termina com questões em branco.
4. Tentativas **são** guardadas (respostas e acerto por questão, com dono): nada a criar nesse ponto.

## Depois

- **V24** (nova migration, nada antigo é editado): tabela `quizzes` (`user_id`, `subject_id`, `title`
  nulo = "sem título" traduzido na tela, `origin` AI|MANUAL); `quiz_questions.quiz_id` e
  `quiz_attempts.quiz_id`; fonte da questão passa a ser opcional; `quiz_attempts.elapsed_seconds`;
  `quiz_attempt_items.flagged`.
  **Backfill**: cada gravação antiga (mesmo `user_id` + `created_at`) vira um questionário de origem IA;
  cada tentativa antiga liga ao questionário da primeira questão. Os ids de questões, alternativas e
  tentativas **não mudam**; nada é apagado. O backfill usa uma tabela comum descartável (não `TEMP ... ON
  COMMIT DROP`), para rodar no Flyway e no `scripts/db-restore-drill.sh`; o upgrade é testado em
  `QuizBackfillMigrationTest`.
- **API nova** `/api/quizzes` (só login; **sem** exigir IA, para o questionário manual funcionar): lista
  com filtro, estatísticas, criar manual, detalhe, iniciar tentativa, responder, pular/finalizar, marcar,
  refazer erros, cartas dos erros, "revisar erros". Reaproveita `QuizService` (a lógica de tentativa,
  correção por id e cartas é a mesma; só muda quem confere o usuário).
- **API antiga** `/api/ai/quiz/**` continua igual (404 com IA desligada); salvar questões agora também
  cria o questionário (`title` opcional) e devolve `quizId`.
- **Telas** novas em `features/quizzes/`: lista `/quizzes`, criar `/quizzes/new`, detalhe
  `/quizzes/:id`, responder `/quizzes/:id/play`, resultado `/quizzes/:id/result` (`?attempt=<id>`).
  Item "Questionários" no menu/gaveta (entre Flashcards e Cadernos), Ctrl K e redirecionamentos
  `/flashcards/quiz` → `/quizzes` e `/flashcards/quiz/:attemptId` → `/quizzes/<id>/result|play`.
- **Telas antigas**: `QuizPage`, `QuizResult` e `QuizParts` saem; `/flashcards/ia` perde "Fazer
  questionário" inline e ganha o atalho "Gerar questionário" para `/quizzes/new`; o botão
  "Questionários" de Flashcards aponta para `/quizzes`.
- **Exportação e exclusão**: `quizzes` entra na exportação (tem `user_id`); cascata na exclusão.

## Fora desta fase

Modo prova (tempo limite, resultado só no fim), editar/apagar questionário e questões, importar de
outros formatos.
