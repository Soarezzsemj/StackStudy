-- Fase 20: IA nos cadernos, tópicos fracos e plano de estudo.
-- Nada aqui guarda texto de nota enviado à IA nem a resposta da IA: o resumo é só uma proposta na
-- tela (o estudante insere na nota se quiser) e os itens gerados entram pelas tabelas da Fase 19.

-- Questões geradas de uma nota apontam para a SEÇÃO da nota (título de seção) como fonte.
ALTER TABLE quiz_questions DROP CONSTRAINT ck_quiz_questions_source;
ALTER TABLE quiz_questions ADD CONSTRAINT ck_quiz_questions_source
    CHECK (source_kind IN ('PAGE', 'SLIDE', 'SECTION') AND source_number > 0);

-- Tópicos fracos: acerto por (matéria, tópico) a partir das respostas do próprio usuário.
CREATE INDEX idx_quiz_questions_user_topic ON quiz_questions (user_id, lower(topic));

-- Plano de estudo. As datas são calculadas pelo servidor (a IA só devolve ordem e peso dos
-- tópicos). Dias da semana em máscara de bits: segunda = 1, terça = 2, ..., domingo = 64.
CREATE TABLE study_plans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id      UUID         REFERENCES subjects (id) ON DELETE SET NULL,
    title           VARCHAR(120) NOT NULL,
    version         VARCHAR(10)  NOT NULL,
    start_date      DATE         NOT NULL,
    exam_date       DATE         NOT NULL,
    minutes_per_day INTEGER      NOT NULL,
    weekdays        SMALLINT     NOT NULL,
    -- Início dos blocos do dia (versão completa).
    day_start       TIME,
    used_schedule   BOOLEAN      NOT NULL DEFAULT false,
    used_semester   BOOLEAN      NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_study_plans_version CHECK (version IN ('SIMPLE', 'FULL')),
    CONSTRAINT ck_study_plans_dates CHECK (exam_date > start_date),
    CONSTRAINT ck_study_plans_minutes CHECK (minutes_per_day BETWEEN 15 AND 720),
    CONSTRAINT ck_study_plans_weekdays CHECK (weekdays BETWEEN 1 AND 127)
);

CREATE INDEX idx_study_plans_user ON study_plans (user_id, created_at DESC);

-- Um bloco do plano num dia. task_id = tarefa criada na The Stack (só depois de confirmar).
CREATE TABLE study_plan_items (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id    UUID        NOT NULL REFERENCES study_plans (id) ON DELETE CASCADE,
    day        DATE        NOT NULL,
    position   SMALLINT    NOT NULL,
    kind       VARCHAR(12) NOT NULL,
    topic      VARCHAR(80) NOT NULL,
    minutes    INTEGER     NOT NULL,
    start_time TIME,
    weak       BOOLEAN     NOT NULL DEFAULT false,
    task_id    UUID        REFERENCES tasks (id) ON DELETE SET NULL,
    CONSTRAINT uq_study_plan_items_position UNIQUE (plan_id, day, position),
    CONSTRAINT ck_study_plan_items_kind CHECK (kind IN ('STUDY', 'REVIEW', 'FINAL_REVIEW')),
    CONSTRAINT ck_study_plan_items_minutes CHECK (minutes BETWEEN 5 AND 720)
);
