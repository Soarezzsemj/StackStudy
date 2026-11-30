-- Fase 18 (camada de IA): uso, cota mensal, teto global, consentimento e interruptor.
-- Nenhuma tabela guarda o material enviado, o prompt nem a resposta: só metadados.

-- Uma linha por geração. RESERVED = unidades separadas antes de chamar o provedor;
-- SUCCEEDED = confirmada; REFUNDED = devolvida (falha, resposta fora do esquema, provedor cheio).
CREATE TABLE ai_usage (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind         VARCHAR(20) NOT NULL,
    units        INTEGER     NOT NULL,
    tokens_in    INTEGER     NOT NULL DEFAULT 0,
    tokens_out   INTEGER     NOT NULL DEFAULT 0,
    plan         VARCHAR(10) NOT NULL,
    provider     VARCHAR(20) NOT NULL,
    model        VARCHAR(80) NOT NULL,
    status       VARCHAR(10) NOT NULL,
    -- Mês da cota (dia 1º no fuso do usuário) e mês do teto global (dia 1º em UTC).
    period_start DATE        NOT NULL,
    global_period DATE       NOT NULL,
    -- Motivo da devolução (código fixo, nunca texto do provedor).
    error_code   VARCHAR(30),
    duration_ms  INTEGER,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT ck_ai_usage_kind CHECK (kind IN ('FLASHCARDS', 'QUIZ', 'NOTE_SUMMARY', 'STUDY_PLAN')),
    CONSTRAINT ck_ai_usage_units CHECK (units > 0),
    CONSTRAINT ck_ai_usage_tokens CHECK (tokens_in >= 0 AND tokens_out >= 0),
    CONSTRAINT ck_ai_usage_plan CHECK (plan IN ('FREE', 'STUDENT', 'PRO')),
    CONSTRAINT ck_ai_usage_status CHECK (status IN ('RESERVED', 'SUCCEEDED', 'REFUNDED'))
);

CREATE INDEX idx_ai_usage_user_created ON ai_usage (user_id, created_at);
-- Reservas presas (servidor caiu no meio da chamada) são devolvidas na próxima reserva do usuário.
CREATE INDEX idx_ai_usage_reserved ON ai_usage (user_id, created_at) WHERE status = 'RESERVED';
-- Agregados do painel do admin (por dia e por tipo).
CREATE INDEX idx_ai_usage_created ON ai_usage (created_at);

-- Contagem mensal por usuário: a reserva é um UPDATE atômico que só passa se couber no limite.
CREATE TABLE ai_usage_monthly (
    user_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    period_start DATE        NOT NULL,
    units_used   INTEGER     NOT NULL DEFAULT 0,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, period_start),
    CONSTRAINT ck_ai_usage_monthly_units CHECK (units_used >= 0)
);

-- Teto global do mês (todos os usuários juntos), em UTC.
CREATE TABLE ai_global_monthly (
    period_start DATE        PRIMARY KEY,
    units_used   INTEGER     NOT NULL DEFAULT 0,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_ai_global_monthly_units CHECK (units_used >= 0)
);

-- Aceites do uso de IA de terceiros. Revogar marca revoked_at (o histórico fica).
CREATE TABLE ai_consent (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    version     VARCHAR(20) NOT NULL,
    accepted_at TIMESTAMPTZ NOT NULL,
    revoked_at  TIMESTAMPTZ,
    CONSTRAINT ck_ai_consent_revoked CHECK (revoked_at IS NULL OR revoked_at >= accepted_at)
);

CREATE INDEX idx_ai_consent_user ON ai_consent (user_id, accepted_at DESC);

-- Interruptor de emergência lido a cada chamada (sem deploy):
--   UPDATE ai_settings SET kill_switch = true, updated_at = now();
CREATE TABLE ai_settings (
    id          SMALLINT PRIMARY KEY,
    kill_switch BOOLEAN     NOT NULL DEFAULT false,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_ai_settings_single CHECK (id = 1)
);

INSERT INTO ai_settings (id) VALUES (1);
