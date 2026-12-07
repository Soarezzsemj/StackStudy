-- Fase 29: sino de avisos. Guarda chave de tradução + parâmetros (não o texto pronto).
CREATE TABLE notifications (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type       VARCHAR(20)  NOT NULL,
    title_key  VARCHAR(80)  NOT NULL,
    body_key   VARCHAR(80)  NOT NULL,
    params     JSONB        NOT NULL DEFAULT '{}'::jsonb,
    link       VARCHAR(200) NOT NULL,
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- "Limpar todas" só marca; a linha segue até a retenção para o dedupe continuar valendo.
    deleted_at TIMESTAMPTZ,
    dedupe_key VARCHAR(120) NOT NULL,
    CONSTRAINT ck_notifications_type
        CHECK (type IN ('CARDS_READY', 'QUIZ_READY', 'DUE_SOON', 'GOAL_REACHED')),
    CONSTRAINT ck_notifications_link CHECK (link LIKE '/%' AND link NOT LIKE '//%'),
    CONSTRAINT uq_notifications_dedupe UNIQUE (user_id, dedupe_key)
);

CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);

CREATE TABLE notification_preferences (
    user_id       UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    cards_ready   BOOLEAN NOT NULL DEFAULT true,
    quiz_ready    BOOLEAN NOT NULL DEFAULT true,
    due_soon      BOOLEAN NOT NULL DEFAULT true,
    goal_reached  BOOLEAN NOT NULL DEFAULT true
);
