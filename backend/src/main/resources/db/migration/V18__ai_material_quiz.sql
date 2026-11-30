-- Fase 19 (IA no material): ticket da geração em duas etapas, banco de questões, tentativas e
-- respostas. O arquivo enviado e o texto extraído NUNCA são guardados (AI_MATERIAL_RETENTION=none):
-- só o resultado que o estudante aprovou (questões aqui; flashcards na tabela cards).

-- Etapa A (tópicos) cobra 1 unidade e devolve este ticket; a etapa B (gerar) usa o ticket uma vez,
-- com o MESMO arquivo (conferido pelo SHA-256), sem cobrar de novo. Falha na etapa B devolve a
-- unidade. Sem conteúdo: só o hash, o número de páginas e os horários.
CREATE TABLE ai_material_tickets (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    usage_id    UUID        NOT NULL REFERENCES ai_usage (id) ON DELETE CASCADE,
    file_sha256 CHAR(64)    NOT NULL,
    page_count  INTEGER     NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    CONSTRAINT ck_ai_material_tickets_pages CHECK (page_count > 0)
);

CREATE INDEX idx_ai_material_tickets_user ON ai_material_tickets (user_id, created_at);

-- Banco de questões do usuário (múltipla escolha, 4 alternativas, uma correta).
CREATE TABLE quiz_questions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id    UUID         REFERENCES subjects (id) ON DELETE SET NULL,
    topic         VARCHAR(80)  NOT NULL,
    difficulty    VARCHAR(10)  NOT NULL,
    statement     VARCHAR(1000) NOT NULL,
    explanation   VARCHAR(1500) NOT NULL,
    -- Fonte: página (PDF/DOCX) ou slide (PPTX) do material e o nome do arquivo.
    source_kind   VARCHAR(10)  NOT NULL,
    source_number INTEGER      NOT NULL,
    material_name VARCHAR(160),
    -- "Questão com erro": o admin vê só a contagem (nunca o conteúdo).
    reported_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_quiz_questions_difficulty CHECK (difficulty IN ('BASIC', 'MEDIUM', 'HARD')),
    CONSTRAINT ck_quiz_questions_source CHECK (source_kind IN ('PAGE', 'SLIDE') AND source_number > 0)
);

CREATE INDEX idx_quiz_questions_user ON quiz_questions (user_id, created_at);
CREATE INDEX idx_quiz_questions_reported ON quiz_questions (reported_at) WHERE reported_at IS NOT NULL;

-- Alternativas: a correção usa o id, nunca a posição (a ordem mostrada é embaralhada).
CREATE TABLE quiz_options (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID         NOT NULL REFERENCES quiz_questions (id) ON DELETE CASCADE,
    position    SMALLINT     NOT NULL,
    text        VARCHAR(500) NOT NULL,
    correct     BOOLEAN      NOT NULL,
    CONSTRAINT uq_quiz_options_position UNIQUE (question_id, position),
    CONSTRAINT ck_quiz_options_position CHECK (position BETWEEN 0 AND 3)
);

-- No máximo uma alternativa correta por questão (a outra metade, "pelo menos uma", é do serviço).
CREATE UNIQUE INDEX uq_quiz_options_correct ON quiz_options (question_id) WHERE correct;

-- Uma tentativa (questionário). retry_of = "Refazer só as que errei" (mesmas questões, sem cota).
CREATE TABLE quiz_attempts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    retry_of    UUID        REFERENCES quiz_attempts (id) ON DELETE SET NULL,
    total       INTEGER     NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    CONSTRAINT ck_quiz_attempts_total CHECK (total > 0)
);

CREATE INDEX idx_quiz_attempts_user ON quiz_attempts (user_id, created_at DESC);

-- Uma questão dentro da tentativa: ordem das alternativas sorteada pelo servidor, resposta,
-- resultado e o tópico (copiado, para o desempenho por tópico).
CREATE TABLE quiz_attempt_items (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id       UUID        NOT NULL REFERENCES quiz_attempts (id) ON DELETE CASCADE,
    question_id      UUID        NOT NULL REFERENCES quiz_questions (id) ON DELETE CASCADE,
    position         INTEGER     NOT NULL,
    option_order     UUID[]      NOT NULL,
    topic            VARCHAR(80) NOT NULL,
    chosen_option_id UUID,
    correct          BOOLEAN,
    answered_at      TIMESTAMPTZ,
    CONSTRAINT uq_quiz_attempt_items_position UNIQUE (attempt_id, position),
    CONSTRAINT ck_quiz_attempt_items_answer CHECK (
        (chosen_option_id IS NULL AND correct IS NULL AND answered_at IS NULL)
        OR (chosen_option_id IS NOT NULL AND correct IS NOT NULL AND answered_at IS NOT NULL))
);

CREATE INDEX idx_quiz_attempt_items_question ON quiz_attempt_items (question_id);
