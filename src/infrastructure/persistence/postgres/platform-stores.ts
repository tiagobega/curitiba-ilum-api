import { randomUUID } from 'node:crypto';
import type { IdempotencyStore, IdempotentOutcome } from '../../../core/contracts/idempotency.js';
import type { Lock, LockOutcome } from '../../../core/contracts/lock.js';
import type { OutboxEvent, OutboxRecord, OutboxStore } from '../../../core/contracts/outbox.js';
import type { PostgresDatabase } from './connection.js';

interface OutboxRow {
  id: string;
  name: string;
  version: number;
  occurred_at: Date;
  correlation_id: string;
  causation_id: string | null;
  payload: Record<string, unknown>;
  attempts: number;
}

function toRecord(row: OutboxRow): OutboxRecord {
  return {
    attempts: row.attempts,
    event: {
      id: row.id,
      name: row.name,
      version: row.version,
      occurredAt: row.occurred_at.toISOString(),
      correlationId: row.correlation_id,
      ...(row.causation_id === null ? {} : { causationId: row.causation_id }),
      payload: row.payload,
    },
  };
}

/** Outbox em `platform_outbox` (migracao `0000_platform.sql`). */
export class PostgresOutboxStore implements OutboxStore {
  constructor(private readonly database: PostgresDatabase) {}

  async append(events: readonly OutboxEvent[]): Promise<void> {
    const executor = this.database.executor();
    for (const event of events) {
      await executor.query(
        `INSERT INTO platform_outbox
           (id, name, version, occurred_at, correlation_id, causation_id, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          event.id,
          event.name,
          event.version,
          event.occurredAt,
          event.correlationId,
          event.causationId ?? null,
          JSON.stringify(event.payload),
        ],
      );
    }
  }

  async claim(limit: number, leaseMs: number): Promise<readonly OutboxRecord[]> {
    // SKIP LOCKED: dois relays nunca reservam o mesmo evento, e nenhum espera pelo outro.
    const { rows } = await this.database.standalone().query<OutboxRow>(
      `UPDATE platform_outbox
          SET leased_until = now() + make_interval(secs => $2::double precision / 1000),
              attempts = attempts + 1
        WHERE id IN (
          SELECT id FROM platform_outbox
           WHERE published_at IS NULL
             AND available_at <= now()
             AND (leased_until IS NULL OR leased_until < now())
           ORDER BY available_at, id
           LIMIT $1
           FOR UPDATE SKIP LOCKED)
       RETURNING id, name, version, occurred_at, correlation_id, causation_id, payload, attempts`,
      [limit, leaseMs],
    );
    return rows.map(toRecord);
  }

  async markPublished(id: string): Promise<void> {
    await this.database
      .standalone()
      .query('UPDATE platform_outbox SET published_at = now(), leased_until = NULL WHERE id = $1', [
        id,
      ]);
  }

  async markFailed(id: string, retryAt: Date, reason: string): Promise<void> {
    await this.database
      .standalone()
      .query(
        'UPDATE platform_outbox SET available_at = $2, leased_until = NULL, last_error = $3 WHERE id = $1',
        [id, retryAt, reason.slice(0, 500)],
      );
  }

  async purgePublished(before: Date): Promise<number> {
    const result = await this.database
      .standalone()
      .query('DELETE FROM platform_outbox WHERE published_at < $1', [before]);
    return result.rowCount ?? 0;
  }
}

/** Idempotencia em `platform_idempotency`, dentro da transacao em andamento. */
export class PostgresIdempotencyStore implements IdempotencyStore {
  constructor(private readonly database: PostgresDatabase) {}

  async find(key: string): Promise<IdempotentOutcome | undefined> {
    const { rows } = await this.database
      .executor()
      .query<{ outcome: IdempotentOutcome }>(
        'SELECT outcome FROM platform_idempotency WHERE key = $1',
        [key],
      );
    return rows[0]?.outcome;
  }

  async remember(key: string, outcome: IdempotentOutcome): Promise<void> {
    await this.database
      .executor()
      .query(
        'INSERT INTO platform_idempotency (key, outcome) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [key, JSON.stringify(outcome)],
      );
  }
}

/**
 * Lock por concessao com prazo em `platform_locks`. Fica fora da transacao em andamento: o lock
 * precisa ser visivel a outros processos antes do trabalho terminar.
 */
export class PostgresLock implements Lock {
  constructor(private readonly database: PostgresDatabase) {}

  async runExclusive<T>(
    key: string,
    ttlMs: number,
    work: () => Promise<T>,
  ): Promise<LockOutcome<T>> {
    const owner = randomUUID();
    const executor = this.database.standalone();
    const { rows } = await executor.query<{ owner: string }>(
      `INSERT INTO platform_locks (key, owner, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3::double precision / 1000))
       ON CONFLICT (key) DO UPDATE
          SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at
        WHERE platform_locks.expires_at < now()
       RETURNING owner`,
      [key, owner, ttlMs],
    );
    if (rows[0]?.owner !== owner) return { acquired: false };
    try {
      return { acquired: true, value: await work() };
    } finally {
      await executor.query('DELETE FROM platform_locks WHERE key = $1 AND owner = $2', [
        key,
        owner,
      ]);
    }
  }
}
