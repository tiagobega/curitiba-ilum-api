import type { IdempotencyStore, IdempotentOutcome } from '../../core/contracts/idempotency.js';
import type { MemoryUnitOfWork } from './memory-unit-of-work.js';

/** Idempotencia em memoria; participa da unidade de trabalho como a gravacao que ela protege. */
export class MemoryIdempotencyStore implements IdempotencyStore {
  private readonly outcomes = new Map<string, IdempotentOutcome>();

  constructor(private readonly unitOfWork: MemoryUnitOfWork) {}

  find(key: string): Promise<IdempotentOutcome | undefined> {
    return Promise.resolve(this.outcomes.get(key));
  }

  remember(key: string, outcome: IdempotentOutcome): Promise<void> {
    this.unitOfWork.enlist(() => {
      if (!this.outcomes.has(key)) this.outcomes.set(key, outcome);
    });
    return Promise.resolve();
  }
}
