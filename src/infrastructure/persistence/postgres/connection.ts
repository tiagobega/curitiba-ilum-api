import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import type { Logger } from '../../../core/contracts/logger.js';
import type { ReadinessProbe } from '../../../core/contracts/readiness.js';
import type { ExecutionOptions, UnitOfWork } from '../../../core/contracts/unit-of-work.js';
import {
  runTransactionScope,
  withCancellation,
  currentExecutionSignal,
} from '../../transactions/transaction-scope.js';

export interface PostgresSettings {
  readonly connectionString: string;
  readonly poolMax: number;
}

/** O que o adapter usa para consultar: o cliente da transacao em andamento ou o pool. */
export type PostgresExecutor = Pick<Pool, 'query'>;

/**
 * Dono do pool e da transacao ambiente (ADR 0020).
 *
 * O adapter de um modulo consulta sempre por `executor()`: dentro de uma unidade de trabalho recebe o
 * cliente da transacao, fora dela recebe o pool. A porta do repositorio nao sabe que transacao existe.
 */
export class PostgresDatabase {
  private readonly pool: Pool;
  private readonly storage = new AsyncLocalStorage<PoolClient>();
  readonly unitOfWork: UnitOfWork;

  constructor(
    settings: PostgresSettings,
    private readonly logger: Logger,
  ) {
    this.pool = new Pool({
      connectionString: settings.connectionString,
      max: settings.poolMax,
      idleTimeoutMillis: 30_000,
    });
    // Conexao ociosa cortada pelo servidor: o pool ja a descarta. Sem tratador, o evento derruba o processo.
    this.pool.on('error', (error) => {
      this.logger.warn('postgres.idle_connection_lost', { errorName: error.name });
    });
    this.unitOfWork = { run: (work, options) => this.transaction(work, options) };
  }

  executor(): PostgresExecutor {
    return this.storage.getStore() ?? this.pool;
  }

  /** O pool, para o que precisa ficar fora da transacao em andamento (lock, relay). */
  standalone(): PostgresExecutor {
    return this.pool;
  }

  readinessProbe(): ReadinessProbe {
    return {
      name: 'postgres',
      check: async () => {
        await this.pool.query('SELECT 1');
      },
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private async transaction<T>(work: () => Promise<T>, options: ExecutionOptions = {}): Promise<T> {
    const signal = options.signal ?? currentExecutionSignal();
    signal?.throwIfAborted();
    if (this.storage.getStore() !== undefined) return withCancellation(work, signal);
    return runTransactionScope(
      async () => {
        const client = await this.pool.connect();
        // Cancelada a unidade (prazo do handler vencido), o cliente e descartado, nao devolvido: com
        // o banco pendurado, a consulta em andamento nunca responde, e o cliente prenderia uma vaga
        // do pool e a transacao aberta ate a rede cair. Descartar fecha o socket e rejeita a consulta.
        const state = { discarded: false };
        const discard = () => {
          if (state.discarded) return;
          state.discarded = true;
          client.release(new Error('unit of work cancelled'));
        };
        signal?.addEventListener('abort', discard, { once: true });
        try {
          await client.query('BEGIN');
          const result = await this.storage.run(client, () => withCancellation(work, signal));
          await client.query('COMMIT');
          return result;
        } catch (error) {
          if (!state.discarded) await client.query('ROLLBACK').catch(() => undefined);
          signal?.throwIfAborted();
          throw error;
        } finally {
          signal?.removeEventListener('abort', discard);
          if (!state.discarded) client.release();
        }
      },
      (error) => {
        this.logger.error('transaction.after_commit_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      },
    );
  }
}
