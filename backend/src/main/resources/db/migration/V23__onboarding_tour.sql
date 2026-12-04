-- Fase 28: tour guiado do primeiro acesso. Quem já usa o app entra como COMPLETED (não é
-- incomodado); só contas criadas depois desta migration começam em PENDING.
ALTER TABLE users
    ADD COLUMN onboarding_tour_status VARCHAR(10) NOT NULL DEFAULT 'COMPLETED';

ALTER TABLE users
    ALTER COLUMN onboarding_tour_status SET DEFAULT 'PENDING';

ALTER TABLE users
    ADD CONSTRAINT ck_users_onboarding_tour_status
        CHECK (onboarding_tour_status IN ('PENDING', 'COMPLETED', 'SKIPPED'));
