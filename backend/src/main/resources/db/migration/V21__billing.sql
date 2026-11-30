-- Fase 22: planos e assinatura (Stripe). Nenhum dado de cartão: o pagamento é na página do Stripe.
-- O plano de cada pessoa vem SÓ dos webhooks (esta linha é a cópia do que o Stripe disse).

-- Uma linha por usuário: o cliente no Stripe (criado no primeiro checkout) e o estado da assinatura.
CREATE TABLE subscriptions (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                UUID        NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    stripe_customer_id     VARCHAR(64) NOT NULL UNIQUE,
    stripe_subscription_id VARCHAR(64) UNIQUE,
    plan                   VARCHAR(10) NOT NULL DEFAULT 'FREE',
    interval               VARCHAR(10),
    -- Status do Stripe (active, trialing, past_due, unpaid, canceled, incomplete...); none = só cliente.
    status                 VARCHAR(24) NOT NULL DEFAULT 'none',
    current_period_end     TIMESTAMPTZ,
    cancel_at_period_end   BOOLEAN     NOT NULL DEFAULT false,
    -- Pagamento falho: o plano vale até aqui; depois, Grátis (sem job: calculado na leitura).
    grace_until            TIMESTAMPTZ,
    -- Troca agendada para a renovação (só para mostrar; quem muda o plano é o webhook).
    pending_plan           VARCHAR(10),
    pending_interval       VARCHAR(10),
    stripe_schedule_id     VARCHAR(64),
    -- Instante (do Stripe) do evento mais novo aplicado.
    last_event_at          TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_subscriptions_plan CHECK (plan IN ('FREE', 'STUDENT', 'PRO')),
    CONSTRAINT ck_subscriptions_interval CHECK (interval IS NULL OR interval IN ('MONTH', 'YEAR')),
    CONSTRAINT ck_subscriptions_pending_plan
        CHECK (pending_plan IS NULL OR pending_plan IN ('FREE', 'STUDENT', 'PRO')),
    CONSTRAINT ck_subscriptions_pending_interval
        CHECK (pending_interval IS NULL OR pending_interval IN ('MONTH', 'YEAR'))
);

-- Eventos do webhook já processados (idempotência por event.id). Sem o conteúdo do evento.
CREATE TABLE billing_events (
    event_id     VARCHAR(255) PRIMARY KEY,
    type         VARCHAR(80)  NOT NULL,
    user_id      UUID         REFERENCES users (id) ON DELETE SET NULL,
    processed_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_billing_events_user ON billing_events (user_id) WHERE user_id IS NOT NULL;
