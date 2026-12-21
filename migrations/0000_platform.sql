-- Tabelas da plataforma (ADR 0020 da factory). Vem do template: nao edite; mudanca aqui e uma
-- migracao nova da factory.
--
--   platform_outbox       eventos gravados na mesma transacao do estado, entregues pelo relay
--   platform_idempotency  chaves de pedidos e entregas ja processados
--   platform_locks        exclusao mutua entre execucoes (jobs), com prazo

CREATE TABLE IF NOT EXISTS platform_outbox (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    version         INTEGER NOT NULL,
    occurred_at     TIMESTAMPTZ NOT NULL,
    correlation_id  TEXT NOT NULL,
    causation_id    TEXT,
    payload         JSONB NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    available_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    leased_until    TIMESTAMPTZ,
    published_at    TIMESTAMPTZ,
    last_error      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_outbox_pending
    ON platform_outbox (available_at)
    WHERE published_at IS NULL;

CREATE INDEX IF NOT EXISTS platform_outbox_published
    ON platform_outbox (published_at)
    WHERE published_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS platform_idempotency (
    key         TEXT PRIMARY KEY,
    outcome     JSONB NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_locks (
    key         TEXT PRIMARY KEY,
    owner       TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL
);
