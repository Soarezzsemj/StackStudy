-- Fase 27: Questionários como área própria.
-- Nada existente é apagado nem muda de id: cada gravação antiga de questões vira um questionário.

CREATE TABLE quizzes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id UUID         REFERENCES subjects (id) ON DELETE SET NULL,
    -- Nulo = sem título (a tela mostra o texto traduzido).
    title      VARCHAR(160),
    origin     VARCHAR(10)  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_quizzes_origin CHECK (origin IN ('AI', 'MANUAL'))
);

CREATE INDEX idx_quizzes_user ON quizzes (user_id, created_at DESC);

ALTER TABLE quiz_questions ADD COLUMN quiz_id UUID REFERENCES quizzes (id) ON DELETE CASCADE;
-- Ordem das questões dentro do questionário (as antigas ficam todas em 0 e desempatam pelo id).
ALTER TABLE quiz_questions ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quiz_attempts ADD COLUMN quiz_id UUID REFERENCES quizzes (id) ON DELETE CASCADE;
-- Tempo gasto respondendo (soma entre retomadas, enviado pela tela junto das respostas).
ALTER TABLE quiz_attempts ADD COLUMN elapsed_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quiz_attempts ADD CONSTRAINT ck_quiz_attempts_elapsed CHECK (elapsed_seconds >= 0);
-- "Marcar para revisar" dentro da tentativa.
ALTER TABLE quiz_attempt_items ADD COLUMN flagged BOOLEAN NOT NULL DEFAULT false;

-- Questão escrita à mão não tem fonte nem material.
ALTER TABLE quiz_questions ALTER COLUMN source_kind DROP NOT NULL;
ALTER TABLE quiz_questions ALTER COLUMN source_number DROP NOT NULL;
ALTER TABLE quiz_questions DROP CONSTRAINT ck_quiz_questions_source;
ALTER TABLE quiz_questions ADD CONSTRAINT ck_quiz_questions_source CHECK (
    (source_kind IS NULL AND source_number IS NULL)
    OR (source_kind IN ('PAGE', 'SLIDE', 'SECTION') AND source_number > 0));

-- Tópico na questão manual é opcional: texto vazio = sem tema (as consultas de tópico ignoram).

-- Backfill: uma gravação antiga (mesmo usuário e mesmo instante) = um questionário de origem IA.
-- Os ids de questões, alternativas e tentativas ficam como estão.
-- Tabela comum e descartável (não TEMP ... ON COMMIT DROP): vale no Flyway (uma transação) e em quem
-- roda o arquivo com psql em autocommit (scripts/db-restore-drill.sh).
DROP TABLE IF EXISTS quiz_backfill;
CREATE TABLE quiz_backfill AS
SELECT gen_random_uuid() AS quiz_id, user_id, created_at
FROM quiz_questions
GROUP BY user_id, created_at;

INSERT INTO quizzes (id, user_id, subject_id, title, origin, created_at)
SELECT b.quiz_id, b.user_id,
       (SELECT q.subject_id FROM quiz_questions q
         WHERE q.user_id = b.user_id AND q.created_at = b.created_at LIMIT 1),
       (SELECT q.material_name FROM quiz_questions q
         WHERE q.user_id = b.user_id AND q.created_at = b.created_at LIMIT 1),
       'AI', b.created_at
FROM quiz_backfill b;

UPDATE quiz_questions q SET quiz_id = b.quiz_id
FROM quiz_backfill b
WHERE b.user_id = q.user_id AND b.created_at = q.created_at;

ALTER TABLE quiz_questions ALTER COLUMN quiz_id SET NOT NULL;
DROP TABLE quiz_backfill;

-- Cada tentativa liga ao questionário da primeira questão dela.
UPDATE quiz_attempts a SET quiz_id = f.quiz_id
FROM (SELECT DISTINCT ON (i.attempt_id) i.attempt_id, q.quiz_id
        FROM quiz_attempt_items i JOIN quiz_questions q ON q.id = i.question_id
       ORDER BY i.attempt_id, i.position) f
WHERE f.attempt_id = a.id;

CREATE INDEX idx_quiz_questions_quiz ON quiz_questions (quiz_id);
CREATE INDEX idx_quiz_attempts_quiz ON quiz_attempts (quiz_id, created_at DESC);
