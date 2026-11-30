-- Fase 21: login e cadastro com Google. A identidade é o par (provedor, sub), nunca o e-mail.
-- Não guarda token do Google: só o sub e o e-mail no momento do vínculo.
CREATE TABLE auth_identities (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider   VARCHAR(20)  NOT NULL,
    subject    VARCHAR(255) NOT NULL,
    email      VARCHAR(254) NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_auth_identities_provider CHECK (provider IN ('GOOGLE')),
    CONSTRAINT uq_auth_identities_subject UNIQUE (provider, subject),
    -- Uma conta Google por conta do app (trocar = desvincular e vincular de novo).
    CONSTRAINT uq_auth_identities_user_provider UNIQUE (user_id, provider)
);

-- Vínculos da Fase 11 (users.google_sub, desligado em produção) passam para a tabela nova.
INSERT INTO auth_identities (user_id, provider, subject, email)
SELECT id, 'GOOGLE', google_sub, email FROM users WHERE google_sub IS NOT NULL;

ALTER TABLE users DROP CONSTRAINT uq_users_google_sub;
ALTER TABLE users DROP COLUMN google_sub;

-- Conta criada pelo Google pode não ter senha (definir depois é opcional).
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
