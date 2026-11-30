-- Fase 23: histórico dos aceites dos Termos de Uso e da Política de Privacidade. A versão vigente
-- continua em users (terms_version/privacy_version); aqui fica cada aceite, com a origem.
CREATE TABLE legal_acceptances (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    terms_version   VARCHAR(20) NOT NULL,
    privacy_version VARCHAR(20) NOT NULL,
    -- Confirmação de idade mínima feita junto do aceite (18+).
    age_confirmed_min SMALLINT,
    source          VARCHAR(16) NOT NULL,
    accepted_at     TIMESTAMPTZ NOT NULL,
    CONSTRAINT ck_legal_acceptances_source CHECK (source IN ('SIGNUP', 'GOOGLE_SIGNUP', 'REACCEPT'))
);

CREATE INDEX idx_legal_acceptances_user ON legal_acceptances (user_id, accepted_at);

-- Aceites anteriores (gravados só em users) entram no histórico.
INSERT INTO legal_acceptances (user_id, terms_version, privacy_version, age_confirmed_min, source,
                               accepted_at)
SELECT id, terms_version, privacy_version, age_confirmed_min, 'SIGNUP', consent_at
FROM users
WHERE terms_version IS NOT NULL AND privacy_version IS NOT NULL AND consent_at IS NOT NULL;
