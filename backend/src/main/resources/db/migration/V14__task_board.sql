-- Fase 15 (The Stack em quadro): ordem manual das tarefas dentro de cada coluna (status).
-- A coluna position existe desde a V1 (NOT NULL DEFAULT 0) e nunca foi usada pela aplicação.
-- Ela passa a ser opcional: null = sem posição manual (a coluna ordena por prazo, ou pela
-- conclusão mais recente na coluna "Feita"). As posições são espaçadas (de 1024 em 1024) para
-- mover sem reescrever a coluna; quando o espaço acaba, a aplicação reindexa só aquela coluna.

ALTER TABLE tasks ALTER COLUMN position DROP DEFAULT;
ALTER TABLE tasks ALTER COLUMN position DROP NOT NULL;
UPDATE tasks SET position = NULL;

-- O quadro lê cada coluna por usuário e status, ordenando pela posição.
CREATE INDEX idx_tasks_user_status_position ON tasks (user_id, status, position);
