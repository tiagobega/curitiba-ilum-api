import { AsyncLocalStorage } from 'node:async_hooks';
import type { Logger } from '../../core/contracts/logger.js';
import type { ExecutionOptions, UnitOfWork } from '../../core/contracts/unit-of-work.js';
import {
  runTransactionScope,
  withCancellation,
  currentExecutionSignal,
} from '../transactions/transaction-scope.js';

type Write = () => void;

/**
 * Unidade de trabalho em memoria: para testes e para backends sem persistencia.
 *
 * As implementacoes em memoria que participam da transacao chamam `enlist` com a gravacao. Dentro de
 * uma unidade, a gravacao espera o commit e some no rollback; fora, acontece na hora. Assim um teste
 * de caso de uso prova a atomicidade sem banco.
 */
export class MemoryUnitOfWork implements UnitOfWork {
  private readonly storage = new AsyncLocalStorage<Write[]>();

  constructor(private readonly logger?: Logger) {}

  async run<T>(work: () => Promise<T>, options: ExecutionOptions = {}): Promise<T> {
    const signal = options.signal ?? currentExecutionSignal();
    signal?.throwIfAborted();
    if (this.storage.getStore() !== undefined) return withCancellation(work, signal);
    return runTransactionScope(
      async () => {
        const writes: Write[] = [];
        const result = await this.storage.run(writes, () => withCancellation(work, signal));
        for (const write of writes) write();
        return result;
      },
      (error) =>
        this.logger?.error('transaction.after_commit_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        }),
    );
  }

  /** Grava agora, ou no commit da unidade em andamento. */
  enlist(write: Write): void {
    const writes = this.storage.getStore();
    if (writes === undefined) {
      write();
      return;
    }
    writes.push(write);
  }
}
